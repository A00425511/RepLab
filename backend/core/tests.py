from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import (
    AthleteGroup, Exercise, Membership, Organization, PersonalRecord,
    ProgramAssignment,
)

User = get_user_model()


def make_user(name, role):
    u = User.objects.create_user(username=name, email=f'{name}@example.com', password='x-Pass-1234')
    u.profile.role = role
    u.profile.save()
    return u


class PagesApiTests(TestCase):
    def setUp(self):
        self.coach = make_user('coach1', 'coach')
        self.other_coach = make_user('coach2', 'coach')
        self.ath = make_user('ath1', 'athlete')
        self.ath2 = make_user('ath2', 'athlete')
        self.outsider = make_user('outsider', 'athlete')
        self.org = Organization.objects.create(name='Team', owner=self.coach)
        for a in (self.ath, self.ath2):
            Membership.objects.create(user=a, organization=self.org, role_in_org='athlete', status='active')
        self.ex = Exercise.objects.create(name='Squat', muscle_group='legs', created_by=self.coach)
        self.c = APIClient(); self.c.force_authenticate(self.coach)
        self.a = APIClient(); self.a.force_authenticate(self.ath)

    def program_payload(self):
        return {'name': 'Strength', 'description': 'd', 'days': [{
            'day_number': 1, 'name': 'Day A', 'description': '',
            'exercises': [{'exercise': self.ex.id, 'sets': 3, 'reps': 5,
                           'target_weight': 100, 'rest_seconds': 90, 'notes': 'brace'}]}]}

    def build_and_assign(self, start=None):
        r = self.c.post('/api/programs/full/', self.program_payload(), format='json')
        self.assertEqual(r.status_code, 200, r.content)
        pid = r.json()['id']
        start = start or timezone.localdate()
        r = self.c.post('/api/program-assignments/', {
            'program': pid, 'athlete': self.ath.id, 'start_date': str(start)}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    # --- programs
    def test_program_save_validates_and_persists(self):
        bad = self.program_payload(); bad['name'] = ''; bad['days'][0]['exercises'][0]['sets'] = 0
        r = self.c.post('/api/programs/full/', bad, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertIn('name', r.json())
        r = self.c.post('/api/programs/full/', self.program_payload(), format='json')
        self.assertEqual(r.status_code, 200)
        day = r.json()['days'][0]
        self.assertEqual(day['exercises'][0]['target_weight'], 100)
        # update in place: ids preserved, removed exercise deleted
        body = r.json(); body['name'] = 'Renamed'; body['days'][0]['exercises'] = []
        r = self.c.put(f"/api/programs/{body['id']}/full/", body, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()['name'], 'Renamed')
        self.assertEqual(r.json()['days'][0]['exercises'], [])

    def test_athlete_and_other_coach_cannot_edit_program(self):
        pid = self.c.post('/api/programs/full/', self.program_payload(), format='json').json()['id']
        self.assertEqual(self.a.post('/api/programs/full/', self.program_payload(), format='json').status_code, 403)
        oc = APIClient(); oc.force_authenticate(self.other_coach)
        self.assertEqual(oc.put(f'/api/programs/{pid}/full/', self.program_payload(), format='json').status_code, 403)

    # --- today / logging / PR
    def test_today_log_finish_and_pr(self):
        self.build_and_assign()
        t = self.a.get('/api/today/').json()
        self.assertEqual(len(t['sessions']), 1)
        s = t['sessions'][0]
        self.assertIsNone(s['log'])
        we_id = s['workout']['exercises'][0]['id']
        log = self.a.post('/api/today/start/', {'workout': s['workout']['id']}, format='json').json()
        again = self.a.post('/api/today/start/', {'workout': s['workout']['id']}, format='json').json()
        self.assertEqual(log['id'], again['id'])
        r = self.a.post('/api/log-sets/', {'workout_log': log['id'], 'workout_exercise': we_id,
                                           'set_number': 1, 'reps': 5, 'weight': 110, 'completed': True}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(PersonalRecord.objects.filter(user=self.ath).count(), 1)
        self.assertEqual(self.a.post(f"/api/today/finish/{log['id']}/", {}, format='json').json()['completed'], True)
        h = self.a.get('/api/history/').json()
        self.assertEqual(len(h['logs']), 1)
        self.assertTrue(h['records'][0]['is_new'])
        self.assertEqual(h['records'][0]['weight'], 110)
        self.assertEqual(self.a.get(f"/api/history/?exercise={self.ex.id}&start=2000-01-01").json()['logs'][0]['sets'][0]['reps'], 5)

    def test_cannot_log_into_other_users_log_or_unassigned_workout(self):
        self.build_and_assign()
        s = self.a.get('/api/today/').json()['sessions'][0]
        log = self.a.post('/api/today/start/', {'workout': s['workout']['id']}, format='json').json()
        we_id = s['workout']['exercises'][0]['id']
        o = APIClient(); o.force_authenticate(self.outsider)
        self.assertEqual(o.post('/api/today/start/', {'workout': s['workout']['id']}, format='json').status_code, 403)
        r = o.post('/api/log-sets/', {'workout_log': log['id'], 'workout_exercise': we_id,
                                      'set_number': 1, 'reps': 5}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_today_empty(self):
        self.assertEqual(self.a.get('/api/today/').json()['sessions'], [])

    # --- coach
    def test_athletes_scoped_to_coach(self):
        r = self.c.get('/api/athletes/').json()
        self.assertEqual({a['username'] for a in r['athletes']}, {'ath1', 'ath2'})
        self.assertEqual(r['stats']['total_athletes'], 2)
        oc = APIClient(); oc.force_authenticate(self.other_coach)
        self.assertEqual(oc.get('/api/athletes/').json()['athletes'], [])
        self.assertEqual(oc.get(f'/api/athletes/{self.ath.id}/').status_code, 404)
        self.assertEqual(self.a.get('/api/athletes/').status_code, 403)

    def test_add_athlete_by_email(self):
        r = self.c.post('/api/athletes/', {'identifier': 'OUTSIDER@example.com', 'organization': self.org.id}, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.c.post('/api/athletes/', {'identifier': 'coach2', 'organization': self.org.id}, format='json').status_code, 404)

    def test_group_crud_and_assign_group(self):
        r = self.c.post('/api/athlete-groups/', {'organization': self.org.id, 'name': 'Squad'}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        gid = r.json()['id']
        r = self.c.patch(f'/api/athlete-groups/{gid}/', {'members': [self.ath.id, self.ath2.id]}, format='json')
        self.assertEqual(r.status_code, 200)
        pid = self.c.post('/api/programs/full/', self.program_payload(), format='json').json()['id']
        body = {'program': pid, 'group': gid, 'start_date': str(timezone.localdate())}
        self.assertEqual(self.c.post('/api/program-assignments/assign-group/', body, format='json').json()['created'], 2)
        self.assertEqual(self.c.post('/api/program-assignments/assign-group/', body, format='json').json()['created'], 0)
        self.assertEqual(ProgramAssignment.objects.count(), 2)
        self.assertEqual(self.c.patch(f'/api/athlete-groups/{gid}/', {'members': [self.ath.id]}, format='json').status_code, 200)
        self.assertEqual(AthleteGroup.objects.get(pk=gid).members.count(), 1)

    def test_coach_context_creates_org(self):
        oc = APIClient(); oc.force_authenticate(self.other_coach)
        self.assertEqual(oc.get('/api/coach/context/').json()['organizations'], [])
        self.assertEqual(oc.post('/api/coach/context/', {}, format='json').status_code, 201)
        self.assertEqual(oc.post('/api/coach/context/', {}, format='json').status_code, 200)

    # --- schedule
    def test_schedule_statuses_and_scoping(self):
        yesterday = timezone.localdate() - timedelta(days=1)
        self.build_and_assign(start=yesterday)  # day 1 -> yesterday -> missed
        today = timezone.localdate()
        r = self.a.get(f'/api/schedule/?start={yesterday}&end={today}').json()
        self.assertEqual([e['status'] for e in r['events']], ['missed'])
        r = self.c.get(f'/api/schedule/?start={yesterday}&end={today}&athlete={self.ath.id}').json()
        self.assertEqual(len(r['events']), 1)
        r = self.c.get(f'/api/schedule/?start={yesterday}&end={today}&athlete={self.ath2.id}').json()
        self.assertEqual(r['events'], [])
        oc = APIClient(); oc.force_authenticate(self.other_coach)
        self.assertEqual(oc.get(f'/api/schedule/?start={yesterday}&end={today}').json()['events'], [])
