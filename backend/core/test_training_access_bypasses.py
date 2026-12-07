"""S2-T08 step 7A: indirect authorization regression tests.

Uses independent fixtures and an isolated in-memory SQLite test database.
No persistent data, demo commands, credentials, or network access required.
"""
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import (
    AthleteGroup, Exercise, Membership, Organization, Program,
    ProgramAssignment, ProgramDay, Workout, WorkoutExercise, WorkoutLog,
)

User = get_user_model()


@override_settings(
    PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'],
    ALLOWED_HOSTS=['testserver', 'localhost'],
)
class TrainingAccessBypassTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        name = str(connection.settings_dict['NAME'])
        if connection.vendor != 'sqlite' or not (
            name == ':memory:' or (name.startswith('file:') and 'mode=memory' in name)
        ):
            raise RuntimeError('QA requires an isolated in-memory SQLite test database.')

        def user(name, role):
            u = User.objects.create_user(username=name, email=f'{name}@example.invalid')
            u.profile.role = role
            u.profile.save(update_fields=['role'])
            return u

        cls.coach_a = user('bypass_coach_a', 'coach')
        cls.coach_b = user('bypass_coach_b', 'coach')
        cls.athlete_a = user('bypass_athlete_a', 'athlete')
        cls.athlete_b = user('bypass_athlete_b', 'athlete')
        cls.invited = user('bypass_invited', 'athlete')
        cls.admin = user('bypass_admin', 'admin')
        cls.new_athlete = user('bypass_new_athlete', 'athlete')
        cls.org_a = Organization.objects.create(name='Bypass Team A', owner=cls.coach_a)
        cls.org_b = Organization.objects.create(name='Bypass Team B', owner=cls.coach_b)
        cls.membership_a = Membership.objects.create(user=cls.athlete_a, organization=cls.org_a,
            role_in_org='athlete', status='active')
        Membership.objects.create(user=cls.athlete_b, organization=cls.org_b,
            role_in_org='athlete', status='active')
        Membership.objects.create(user=cls.invited, organization=cls.org_a,
            role_in_org='athlete', status='invited')
        cls.group_a = AthleteGroup.objects.create(name='Bypass Group A', organization=cls.org_a, coach=cls.coach_a)
        cls.group_b = AthleteGroup.objects.create(name='Bypass Group B', organization=cls.org_b, coach=cls.coach_b)
        cls.group_a.members.add(cls.athlete_a)
        cls.group_b.members.add(cls.athlete_b)
        cls.program_a = Program.objects.create(name='Bypass Program A', created_by=cls.coach_a)
        cls.program_b = Program.objects.create(name='Bypass Program B', created_by=cls.coach_b)
        cls.workout_a = Workout.objects.create(name='Bypass Workout A', created_by=cls.coach_a)
        cls.workout_b = Workout.objects.create(name='Bypass Workout B', created_by=cls.coach_b)
        cls.day_a = ProgramDay.objects.create(program=cls.program_a, workout=cls.workout_a, day_number=1, order=0)
        cls.day_b = ProgramDay.objects.create(program=cls.program_b, workout=cls.workout_b, day_number=1, order=0)
        cls.exercise = Exercise.objects.create(name='QA Shared Exercise', muscle_group='legs', created_by=cls.coach_a)
        cls.we_a = WorkoutExercise.objects.create(workout=cls.workout_a, exercise=cls.exercise, sets=3, reps=5, order=0)
        cls.we_b = WorkoutExercise.objects.create(workout=cls.workout_b, exercise=cls.exercise, sets=3, reps=5, order=0)
        cls.today = timezone.localdate()
        for program, athlete, coach in [(cls.program_a, cls.athlete_a, cls.coach_a),
                                        (cls.program_b, cls.athlete_b, cls.coach_b)]:
            ProgramAssignment.objects.create(program=program, athlete=athlete, assigned_by=coach,
                start_date=cls.today, end_date=cls.today)

    def setUp(self):
        self.client = APIClient(raise_request_exception=False)

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def assert_status(self, response, *allowed):
        self.assertIn(response.status_code, allowed,
            f'Expected {allowed}; got {response.status_code}: {response.content[:350].decode(errors="replace")}')

    def snapshot(self):
        models = [Organization, Membership, AthleteGroup, AthleteGroup.members.through,
                  Program, ProgramDay, Workout, WorkoutExercise, ProgramAssignment, WorkoutLog]
        return {m._meta.label: list(m.objects.order_by('pk').values()) for m in models}

    def assert_write_rejected(self, method, path, data=None, allowed=(400, 403, 404)):
        # Savepoint isolates each subtest even if the original code accepts a write.
        with transaction.atomic():
            try:
                before = self.snapshot()
                response = getattr(self.client, method)(path, data=data, format='json')
                self.assertEqual(self.snapshot(), before, f'{method.upper()} {path} changed protected data')
                self.assert_status(response, *allowed)
            finally:
                transaction.set_rollback(True)

    def test_31_athlete_cannot_create_group(self):
        self.as_user(self.athlete_a)
        self.assert_write_rejected('post', '/api/athlete-groups/',
            {'organization': self.org_a.pk, 'name': 'Unauthorized group'})

    def test_32_coach_cannot_create_group_in_foreign_org(self):
        self.as_user(self.coach_a)
        self.assert_write_rejected('post', '/api/athlete-groups/',
            {'organization': self.org_b.pk, 'name': 'Unauthorized group'})

    def test_33_coach_cannot_move_group_to_foreign_org(self):
        self.as_user(self.coach_a)
        self.assert_write_rejected('patch', f'/api/athlete-groups/{self.group_a.pk}/',
            {'organization': self.org_b.pk})

    def test_34_group_members_must_be_active_athletes_in_that_org(self):
        self.as_user(self.coach_a)
        for member in (self.athlete_b, self.invited, self.admin):
            with self.subTest(member=member.username):
                self.assert_write_rejected('patch', f'/api/athlete-groups/{self.group_a.pk}/',
                    {'members': [self.athlete_a.pk, member.pk]})

    def test_35_membership_cannot_be_moved_to_foreign_org(self):
        self.as_user(self.coach_a)
        self.assert_write_rejected('patch', f'/api/memberships/{self.membership_a.pk}/',
            {'organization': self.org_b.pk})

    def test_36_membership_role_must_match_account_role(self):
        self.as_user(self.coach_a)
        self.assert_write_rejected('patch', f'/api/memberships/{self.membership_a.pk}/',
            {'role_in_org': 'coach'})

    def test_37_foreign_program_write_denied(self):
        self.as_user(self.coach_a)
        path = f'/api/programs/{self.program_b.pk}/'
        for method, data in [('patch', {'name': 'Unauthorized rename'}), ('delete', None)]:
            with self.subTest(method=method):
                self.assert_write_rejected(method, path, data, allowed=(403, 404))

    def test_38_foreign_workout_write_denied(self):
        self.as_user(self.coach_a)
        path = f'/api/workouts/{self.workout_b.pk}/'
        for method, data in [('patch', {'name': 'Unauthorized rename'}), ('delete', None)]:
            with self.subTest(method=method):
                self.assert_write_rejected(method, path, data, allowed=(403, 404))

    def test_39_program_day_rejects_foreign_program_or_workout(self):
        self.as_user(self.coach_a)
        for program, workout in [(self.program_b, self.workout_a), (self.program_a, self.workout_b)]:
            with self.subTest(program=program.pk, workout=workout.pk):
                self.assert_write_rejected('post', '/api/program-days/',
                    {'program': program.pk, 'workout': workout.pk, 'day_number': 2, 'order': 1})
        self.assert_write_rejected('patch', f'/api/program-days/{self.day_a.pk}/',
            {'workout': self.workout_b.pk})
        self.assert_write_rejected('patch', f'/api/program-days/{self.day_b.pk}/',
            {'day_number': 2}, allowed=(403, 404))

    def test_40_workout_exercise_rejects_foreign_workout(self):
        self.as_user(self.coach_a)
        self.assert_write_rejected('post', '/api/workout-exercises/',
            {'workout': self.workout_b.pk, 'exercise': self.exercise.pk, 'sets': 3, 'reps': 5, 'order': 1})
        self.assert_write_rejected('patch', f'/api/workout-exercises/{self.we_a.pk}/',
            {'workout': self.workout_b.pk})
        self.assert_write_rejected('patch', f'/api/workout-exercises/{self.we_b.pk}/',
            {'sets': 9}, allowed=(403, 404))

    def test_41_foreign_full_program_detail_denied(self):
        for user in (self.coach_a, self.athlete_a, self.admin):
            with self.subTest(user=user.username):
                response = self.as_user(user).get(f'/api/programs/{self.program_b.pk}/full/')
                self.assert_status(response, 403, 404)

    def test_42_group_assignment_invalid_member_is_atomic(self):
        self.group_a.members.add(self.athlete_b)
        self.as_user(self.coach_a)
        self.assert_write_rejected('post', '/api/program-assignments/assign-group/',
            {'group': self.group_a.pk, 'program': self.program_a.pk, 'start_date': str(self.today)})

    def test_43_valid_group_creation_and_membership(self):
        self.as_user(self.coach_a)
        r = self.client.post('/api/athlete-groups/',
            {'organization': self.org_a.pk, 'name': 'Allowed group', 'members': [self.athlete_a.pk]}, format='json')
        self.assert_status(r, 201)
        group = AthleteGroup.objects.get(pk=r.json()['id'])
        self.assertEqual(group.organization_id, self.org_a.pk)
        self.assertEqual(group.coach_id, self.coach_a.pk)
        self.assertEqual(set(group.members.values_list('pk', flat=True)), {self.athlete_a.pk})

    def test_44_valid_owned_training_writes(self):
        self.as_user(self.coach_a)
        r = self.client.patch(f'/api/programs/{self.program_a.pk}/', {'name': 'Allowed program'}, format='json')
        self.assert_status(r, 200)
        r = self.client.patch(f'/api/workouts/{self.workout_a.pk}/', {'name': 'Allowed workout'}, format='json')
        self.assert_status(r, 200)
        r = self.client.patch(f'/api/workout-exercises/{self.we_a.pk}/', {'sets': 4}, format='json')
        self.assert_status(r, 200)
        self.we_a.refresh_from_db()
        self.assertEqual(self.we_a.sets, 4)

    def test_45_assigned_athlete_and_owner_can_read_full_program(self):
        for user in (self.coach_a, self.athlete_a):
            with self.subTest(user=user.username):
                response = self.as_user(user).get(f'/api/programs/{self.program_a.pk}/full/')
                self.assert_status(response, 200)
                self.assertEqual(response.json()['id'], self.program_a.pk)

    def test_46_valid_coach_membership_creation(self):
        self.as_user(self.coach_a)
        r = self.client.post('/api/memberships/', {'organization': self.org_a.pk,
            'user': self.new_athlete.pk, 'role_in_org': 'athlete', 'status': 'active'}, format='json')
        self.assert_status(r, 201)
        self.assertTrue(Membership.objects.filter(organization=self.org_a, user=self.new_athlete,
            role_in_org='athlete', status='active').exists())
