"""S2-T08: schedule and training authorization regression tests.

Run with Django's isolated SQLite test database. No demo seed required.
The initial run against the unchanged implementation is a red baseline.
"""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import (
    AthleteGroup, Membership, Organization, Program, ProgramAssignment,
    ProgramDay, Workout, WorkoutLog,
)

User = get_user_model()


@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class SchedulePermissionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        # Never create QA fixtures in a persistent or shared database.
        name = str(connection.settings_dict['NAME'])
        if connection.vendor != 'sqlite' or not (
            name == ':memory:' or (name.startswith('file:') and 'mode=memory' in name)
        ):
            raise RuntimeError('S2-T08 tests require an isolated in-memory SQLite database.')

        def make_user(name, role):
            user = User.objects.create_user(username=name, email=f'{name}@example.invalid')
            user.profile.role = role
            user.profile.save()
            return user

        cls.coach_a = make_user('qa_coach_a', 'coach')
        cls.coach_b = make_user('qa_coach_b', 'coach')
        cls.athlete_a = make_user('qa_athlete_a', 'athlete')
        cls.athlete_b = make_user('qa_athlete_b', 'athlete')
        cls.invited = make_user('qa_invited', 'athlete')
        cls.outsider = make_user('qa_outsider', 'athlete')
        cls.admin = make_user('qa_admin', 'admin')
        cls.org_a = Organization.objects.create(name='QA Team A', owner=cls.coach_a)
        cls.org_b = Organization.objects.create(name='QA Team B', owner=cls.coach_b)
        for athlete, org, status in [
            (cls.athlete_a, cls.org_a, 'active'),
            (cls.athlete_b, cls.org_b, 'active'),
            (cls.invited, cls.org_a, 'invited'),
        ]:
            Membership.objects.create(user=athlete, organization=org,
                                      role_in_org='athlete', status=status)
        cls.group_a = AthleteGroup.objects.create(name='QA Group A', organization=cls.org_a, coach=cls.coach_a)
        cls.group_b = AthleteGroup.objects.create(name='QA Group B', organization=cls.org_b, coach=cls.coach_b)
        cls.group_a.members.add(cls.athlete_a)
        cls.group_b.members.add(cls.athlete_b)
        cls.today = timezone.localdate()
        cls.program_a = Program.objects.create(name='QA Strength A', created_by=cls.coach_a)
        cls.program_b = Program.objects.create(name='QA Strength B', created_by=cls.coach_b)
        cls.workout_a = Workout.objects.create(name='QA Day 1', created_by=cls.coach_a)
        cls.workout_future = Workout.objects.create(name='QA Day 2', created_by=cls.coach_a)
        cls.workout_b = Workout.objects.create(name='QA Other workout', created_by=cls.coach_b)
        ProgramDay.objects.create(program=cls.program_a, workout=cls.workout_a, day_number=1, order=0)
        ProgramDay.objects.create(program=cls.program_a, workout=cls.workout_future, day_number=2, order=1)
        ProgramDay.objects.create(program=cls.program_b, workout=cls.workout_b, day_number=1, order=0)
        cls.assignment_a = ProgramAssignment.objects.create(program=cls.program_a, athlete=cls.athlete_a,
            assigned_by=cls.coach_a, start_date=cls.today, end_date=cls.today + timedelta(days=1))
        cls.assignment_b = ProgramAssignment.objects.create(program=cls.program_b, athlete=cls.athlete_b,
            assigned_by=cls.coach_b, start_date=cls.today, end_date=cls.today)

    def setUp(self):
        self.client = APIClient(raise_request_exception=False)

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def assignment_snapshot(self):
        return list(ProgramAssignment.objects.order_by('pk').values())

    def payload(self, **changes):
        data = {'program': self.program_a.pk, 'athlete': self.athlete_a.pk,
                'start_date': str(self.today + timedelta(days=7)),
                'end_date': str(self.today + timedelta(days=8))}
        data.update(changes)
        return data

    def schedule(self, **params):
        data = {'start': str(self.today), 'end': str(self.today + timedelta(days=1))}
        data.update(params)
        return self.client.get('/api/schedule/', data)

    def assert_status(self, response, *allowed):
        self.assertIn(response.status_code, allowed,
                      f'Expected {allowed}; received {response.status_code}: '
                      f'{response.content[:300].decode(errors="replace")}')

    def assert_assignment_rejected(self, data):
        before = self.assignment_snapshot()
        response = self.client.post('/api/program-assignments/', data, format='json')
        self.assertEqual(self.assignment_snapshot(), before, 'Rejected request changed assignments')
        self.assert_status(response, 400, 403, 404)

    # Positive controls and existing security behavior.
    def test_01_athlete_sees_own_schedule(self):
        self.as_user(self.athlete_a)
        response = self.schedule()
        self.assert_status(response, 200)
        self.assertEqual([e['workout_id'] for e in response.json()['events']],
                         [self.workout_a.pk, self.workout_future.pk])
        self.assertEqual({e['athlete_id'] for e in response.json()['events']}, {self.athlete_a.pk})

    def test_02_coach_sees_own_athletes(self):
        self.as_user(self.coach_a)
        response = self.schedule()
        self.assert_status(response, 200)
        self.assertEqual(len(response.json()['events']), 2)
        self.assertEqual({e['athlete_id'] for e in response.json()['events']}, {self.athlete_a.pk})

    def test_03_guest_denied(self):
        for path in ('/api/schedule/', '/api/program-assignments/', '/api/today/', '/api/history/'):
            with self.subTest(path=path):
                self.assert_status(self.client.get(path), 401, 403)

    def test_04_valid_assignment_creation(self):
        self.as_user(self.coach_a)
        response = self.client.post('/api/program-assignments/', self.payload(), format='json')
        self.assert_status(response, 201)
        self.assertEqual(ProgramAssignment.objects.count(), 3)
        self.assertEqual(ProgramAssignment.objects.get(pk=response.json()['id']).assigned_by_id, self.coach_a.pk)

    def test_05_valid_workout_start(self):
        self.as_user(self.athlete_a)
        response = self.client.post('/api/today/start/', {'workout': self.workout_a.pk}, format='json')
        self.assert_status(response, 200, 201)
        self.assertEqual(WorkoutLog.objects.filter(user=self.athlete_a, workout=self.workout_a).count(), 1)

    def test_06_athlete_cannot_create_assignment(self):
        self.as_user(self.athlete_a)
        self.assert_assignment_rejected(self.payload())

    def test_07_athlete_cannot_read_other_assignment(self):
        response = self.as_user(self.athlete_a).get(f'/api/program-assignments/{self.assignment_b.pk}/')
        self.assert_status(response, 403, 404)

    def test_08_schedule_maximum_range(self):
        self.as_user(self.athlete_a)
        response = self.schedule(end=str(self.today + timedelta(days=101)))
        self.assert_status(response, 400)

    # Authorization gaps: individual assignment endpoints.
    def test_09_coach_assignment_list_is_scoped(self):
        response = self.as_user(self.coach_a).get('/api/program-assignments/')
        self.assert_status(response, 200)
        body = response.json()
        rows = body['results'] if isinstance(body, dict) else body
        self.assertEqual({row['id'] for row in rows}, {self.assignment_a.pk})

    def test_10_coach_cannot_read_foreign_assignment(self):
        response = self.as_user(self.coach_a).get(f'/api/program-assignments/{self.assignment_b.pk}/')
        self.assert_status(response, 403, 404)

    def test_11_coach_cannot_update_foreign_assignment(self):
        before = self.assignment_snapshot()
        response = self.as_user(self.coach_a).patch(f'/api/program-assignments/{self.assignment_b.pk}/',
            {'end_date': str(self.today + timedelta(days=7))}, format='json')
        self.assertEqual(self.assignment_snapshot(), before)
        self.assert_status(response, 403, 404)

    def test_12_coach_cannot_delete_foreign_assignment(self):
        before = self.assignment_snapshot()
        response = self.as_user(self.coach_a).delete(f'/api/program-assignments/{self.assignment_b.pk}/')
        self.assertEqual(self.assignment_snapshot(), before)
        self.assert_status(response, 403, 404)

    def test_13_coach_cannot_assign_outsider(self):
        self.as_user(self.coach_a)
        self.assert_assignment_rejected(self.payload(athlete=self.outsider.pk))

    def test_14_coach_cannot_assign_foreign_program(self):
        self.as_user(self.coach_a)
        self.assert_assignment_rejected(self.payload(program=self.program_b.pk))

    def test_15_coach_cannot_assign_invited_athlete(self):
        self.as_user(self.coach_a)
        self.assert_assignment_rejected(self.payload(athlete=self.invited.pk))

    def test_16_coach_cannot_assign_admin(self):
        self.as_user(self.coach_a)
        self.assert_assignment_rejected(self.payload(athlete=self.admin.pk))

    def test_17_coach_cannot_retarget_assignment(self):
        before = self.assignment_snapshot()
        response = self.as_user(self.coach_a).patch(f'/api/program-assignments/{self.assignment_a.pk}/',
            {'athlete': self.athlete_b.pk}, format='json')
        self.assertEqual(self.assignment_snapshot(), before)
        self.assert_status(response, 400, 403, 404)

    # Group assignment and schedule validation.
    def test_18_group_assignment_rejects_foreign_program(self):
        before = self.assignment_snapshot()
        response = self.as_user(self.coach_a).post('/api/program-assignments/assign-group/',
            {'group': self.group_a.pk, 'program': self.program_b.pk,
             'start_date': str(self.today + timedelta(days=7))}, format='json')
        self.assertEqual(self.assignment_snapshot(), before)
        self.assert_status(response, 400, 403, 404)

    def test_19_group_filter_rejects_foreign_group(self):
        # A shared athlete must not make another organization's group accessible.
        Membership.objects.create(user=self.athlete_a, organization=self.org_b,
                                  role_in_org='athlete', status='active')
        self.group_b.members.add(self.athlete_a)
        self.as_user(self.coach_a)
        self.assert_status(self.schedule(group=self.group_b.pk), 400, 403, 404)

    def test_20_invited_athlete_excluded_from_coach_list(self):
        response = self.as_user(self.coach_a).get('/api/athletes/')
        self.assert_status(response, 200)
        body = response.json()
        rows = body['athletes'] if isinstance(body, dict) and 'athletes' in body else body
        if isinstance(rows, dict):
            rows = rows['results']
        self.assertEqual({row['id'] for row in rows}, {self.athlete_a.pk})

    def test_21_invalid_schedule_date(self):
        self.as_user(self.athlete_a)
        self.assert_status(self.schedule(start='not-a-date'), 400)

    def test_22_reversed_schedule_range(self):
        self.as_user(self.athlete_a)
        self.assert_status(self.schedule(end=str(self.today - timedelta(days=1))), 400)

    def test_23_malformed_filter_ids(self):
        self.as_user(self.coach_a)
        for field in ('athlete', 'group'):
            with self.subTest(field=field):
                self.assert_status(self.schedule(**{field: 'not-an-id'}), 400)

    def test_24_reversed_assignment_dates(self):
        self.as_user(self.coach_a)
        self.assert_assignment_rejected(self.payload(end_date=str(self.today)))

    def test_25_exact_duplicate_assignment(self):
        self.as_user(self.coach_a)
        before = self.assignment_snapshot()
        response = self.client.post('/api/program-assignments/', self.payload(
            start_date=str(self.assignment_a.start_date), end_date=str(self.assignment_a.end_date)), format='json')
        self.assertEqual(self.assignment_snapshot(), before, 'Duplicate assignment created')
        self.assert_status(response, 200, 400, 409)

    # Workout eligibility and role checks.
    def test_26_future_workout_cannot_start_today(self):
        self.as_user(self.athlete_a)
        response = self.client.post('/api/today/start/', {'workout': self.workout_future.pk}, format='json')
        self.assertEqual(WorkoutLog.objects.count(), 0)
        self.assert_status(response, 400, 403, 404)

    def test_27_expired_assignment_cannot_start_workout(self):
        ProgramAssignment.objects.filter(pk=self.assignment_a.pk).update(
            start_date=self.today - timedelta(days=3), end_date=self.today - timedelta(days=2))
        self.as_user(self.athlete_a)
        response = self.client.post('/api/today/start/', {'workout': self.workout_a.pk}, format='json')
        self.assertEqual(WorkoutLog.objects.count(), 0)
        self.assert_status(response, 400, 403, 404)

    def test_28_generic_log_endpoint_cannot_bypass_eligibility(self):
        self.as_user(self.athlete_a)
        response = self.client.post('/api/workout-logs/', {'workout': self.workout_b.pk,
                                    'completed': False, 'notes': ''}, format='json')
        self.assertEqual(WorkoutLog.objects.count(), 0)
        self.assert_status(response, 400, 403, 404)

    def test_29_non_athlete_denied_athlete_apis(self):
        for user in (self.coach_a, self.admin):
            self.as_user(user)
            for path in ('/api/today/', '/api/history/'):
                with self.subTest(role=user.profile.role, path=path):
                    self.assert_status(self.client.get(path), 403)

    def test_30_admin_denied_training_schedule(self):
        self.as_user(self.admin)
        self.assert_status(self.schedule(), 403)
