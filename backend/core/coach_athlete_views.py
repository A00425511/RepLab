"""Aggregate endpoints for the Today, History, Coach, Program Builder and
Schedule pages. They compose the existing models; the only new data is the
columns added in migration 0004.
"""
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    AthleteGroup, Exercise, LogSet, Membership, Organization,
    PersonalRecord, Program, ProgramAssignment, ProgramDay, Workout,
    WorkoutExercise, WorkoutLog,
)
from .permissions import IsAthlete, IsCoach, IsTrainingRole, profile_role
from .training_access import (
    active_athletes_in_orgs, coach_assignments, coach_athletes,
    coach_groups, coach_orgs, sessions_for, visible_programs, workout_is_scheduled,
)

User = get_user_model()


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def parse_date(value, default=None):
    """Omitted/blank optional dates keep the previous default behavior."""
    if value is None or value == '':
        return default
    try:
        return serializers.DateField().run_validation(value)
    except serializers.ValidationError:
        raise serializers.ValidationError({'date': 'Use a valid date in YYYY-MM-DD format.'})


def parse_id(value, field, required=False):
    if value is None or value == '':
        if required:
            raise serializers.ValidationError({field: 'This field is required.'})
        return None
    # Reject booleans and non-integers before constructing ORM queries.
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        raise serializers.ValidationError({field: 'Enter a positive integer ID.'})
    if isinstance(value, str) and (not value.isascii() or not value.isdecimal() or len(value) > 19):
        raise serializers.ValidationError({field: 'Enter a positive integer ID.'})
    try:
        return serializers.IntegerField(min_value=1, max_value=9223372036854775807).run_validation(value)
    except serializers.ValidationError:
        raise serializers.ValidationError({field: 'Enter a positive integer ID.'})


def display_name(u):
    return (u.get_full_name() or '').strip() or u.username


def user_payload(u):
    return {'id': u.id, 'username': u.username, 'name': display_name(u), 'email': u.email}


def workout_exercise_payload(we):
    ex = we.exercise
    return {
        'id': we.id,
        'order': we.order,
        'sets': we.sets,
        'reps': we.reps,
        'target_weight': we.target_weight,
        'rest_seconds': we.rest_seconds,
        'notes': we.notes,
        'exercise': {
            'id': ex.id, 'name': ex.name, 'description': ex.description,
            'muscle_group': ex.muscle_group,
        },
    }


def workout_payload(w):
    wes = w.workoutexercise_set.select_related('exercise').order_by('order', 'id')
    return {
        'id': w.id, 'name': w.name, 'description': w.description,
        'exercises': [workout_exercise_payload(we) for we in wes],
    }


def log_payload(log):
    return {
        'id': log.id, 'workout': log.workout_id, 'date': log.date,
        'completed': log.completed, 'notes': log.notes,
        'started_at': log.started_at, 'completed_at': log.completed_at,
        'sets': [
            {'id': s.id, 'workout_exercise': s.workout_exercise_id,
             'set_number': s.set_number, 'reps': s.reps, 'weight': s.weight,
             'completed': s.completed}
            for s in log.sets.order_by('workout_exercise_id', 'set_number')
        ],
    }


def session_status(d, logs, today):
    log = logs.get(d)
    if log is not None and log.completed:
        return 'completed'
    if d < today:
        return 'missed'
    return 'scheduled'


# --------------------------------------------------------------------------
# athlete: today / start / finish / history
# --------------------------------------------------------------------------

class TodayView(APIView):
    permission_classes = [IsAuthenticated, IsAthlete]

    def get(self, request):
        target = parse_date(request.query_params.get('date'), timezone.localdate())
        assignments = ProgramAssignment.objects.filter(
            athlete=request.user, start_date__lte=target,
        ).filter(Q(end_date__isnull=True) | Q(end_date__gte=target)).select_related('program')
        sessions = []
        for a in assignments:
            for d, pd in sessions_for(a):
                if d != target:
                    continue
                log = WorkoutLog.objects.filter(
                    user=request.user, workout=pd.workout, date=target
                ).order_by('-id').first()
                sessions.append({
                    'assignment_id': a.id,
                    'program': {'id': a.program_id, 'name': a.program.name},
                    'date': d,
                    'workout': workout_payload(pd.workout),
                    'log': log_payload(log) if log else None,
                })
        return Response({'date': target, 'sessions': sessions})


class StartWorkoutView(APIView):
    """Get-or-create today's log for a workout assigned to the athlete."""
    permission_classes = [IsAuthenticated, IsAthlete]

    def post(self, request):
        workout_id = parse_id(request.data.get('workout'), 'workout', required=True)
        today = timezone.localdate()
        if not workout_is_scheduled(request.user, workout_id, today):
            return Response({'detail': 'This workout is not scheduled for you today.'}, status=403)
        log = WorkoutLog.objects.filter(
            user=request.user, workout_id=workout_id, date=today
        ).first()
        if log is None:
            log = WorkoutLog.objects.create(
                user=request.user, workout_id=workout_id, started_at=timezone.now()
            )
        return Response(log_payload(log), status=201)


class FinishWorkoutView(APIView):
    permission_classes = [IsAuthenticated, IsAthlete]

    def post(self, request, pk):
        try:
            log = WorkoutLog.objects.get(pk=pk, user=request.user)
        except WorkoutLog.DoesNotExist:
            return Response({'detail': 'Not found.'}, status=404)
        log.completed = True
        log.completed_at = log.completed_at or timezone.now()
        if 'notes' in request.data:
            log.notes = str(request.data['notes'])[:5000]
        log.save()
        return Response(log_payload(log))


class HistoryView(APIView):
    """Athlete history (logs with sets) and personal records."""
    permission_classes = [IsAuthenticated, IsAthlete]

    def get(self, request):
        start = parse_date(request.query_params.get('start'))
        end = parse_date(request.query_params.get('end'))
        exercise = parse_id(request.query_params.get('exercise'), 'exercise')
        if start and end and end < start:
            return Response({'detail': 'End date cannot be before start date.'}, status=400)

        logs = WorkoutLog.objects.filter(user=request.user).select_related('workout')
        if start:
            logs = logs.filter(date__gte=start)
        if end:
            logs = logs.filter(date__lte=end)
        if exercise:
            logs = logs.filter(sets__workout_exercise__exercise_id=exercise).distinct()
        logs = logs.order_by('-date', '-id')

        out = []
        for log in logs:
            sets = log.sets.select_related('workout_exercise__exercise').order_by(
                'workout_exercise__order', 'set_number')
            if exercise:
                sets = sets.filter(workout_exercise__exercise_id=exercise)
            duration = None
            if log.started_at and log.completed_at:
                duration = int((log.completed_at - log.started_at).total_seconds() // 60)
            out.append({
                'id': log.id, 'date': log.date, 'workout': log.workout.name,
                'completed': log.completed, 'duration_minutes': duration,
                'notes': log.notes,
                'sets': [{
                    'id': s.id, 'exercise_id': s.workout_exercise.exercise_id,
                    'exercise': s.workout_exercise.exercise.name,
                    'set_number': s.set_number, 'reps': s.reps,
                    'weight': s.weight, 'completed': s.completed,
                } for s in sets],
            })

        prs = PersonalRecord.objects.filter(user=request.user).select_related('exercise')
        best = {}
        for pr in prs.order_by('exercise_id', '-weight', '-reps', '-id'):
            best.setdefault(pr.exercise_id, pr)
        week_ago = timezone.localdate() - timedelta(days=7)
        records = [{
            'id': pr.id, 'exercise_id': pr.exercise_id, 'exercise': pr.exercise.name,
            'weight': pr.weight, 'reps': pr.reps, 'date': pr.date,
            'is_new': pr.date >= week_ago,
        } for pr in best.values()]
        records.sort(key=lambda r: r['exercise'].lower())

        exercises = Exercise.objects.filter(
            workoutexercise__log_sets__workout_log__user=request.user
        ).distinct().order_by('name')
        return Response({
            'logs': out,
            'records': records,
            'exercises': [{'id': e.id, 'name': e.name} for e in exercises],
        })


# --------------------------------------------------------------------------
# coach: context, athletes, groups helpers
# --------------------------------------------------------------------------

class CoachContextView(APIView):
    permission_classes = [IsAuthenticated, IsCoach]

    def get(self, request):
        orgs = coach_orgs(request.user)
        return Response({'organizations': [{'id': o.id, 'name': o.name} for o in orgs]})

    def post(self, request):
        """Create a default organization for a coach that has none."""
        org = coach_orgs(request.user).first()
        created = False
        if org is None:
            name = (request.data.get('name') or f"{request.user.username}'s Team").strip()[:100]
            org = Organization.objects.create(name=name, owner=request.user)
            created = True
        return Response({'id': org.id, 'name': org.name},
                        status=201 if created else 200)


class AthleteListView(APIView):
    permission_classes = [IsAuthenticated, IsCoach]

    def get(self, request):
        today = timezone.localdate()
        athletes = coach_athletes(request.user)
        groups = coach_groups(request.user).prefetch_related('members')
        group_map = {}
        for g in groups:
            for m in g.members.all():
                group_map.setdefault(m.id, []).append({'id': g.id, 'name': g.name})
        out = []
        for u in athletes:
            a = (coach_assignments(request.user).filter(athlete=u, start_date__lte=today)
                 .filter(Q(end_date__isnull=True) | Q(end_date__gte=today))
                 .select_related('program').order_by('-start_date').first())
            last = (WorkoutLog.objects.filter(user=u, completed=True)
                    .order_by('-date').values_list('date', flat=True).first())
            out.append({
                **user_payload(u),
                'groups': group_map.get(u.id, []),
                'program': ({'id': a.program_id, 'name': a.program.name} if a else None),
                'last_workout': last,
            })
        week_ago = today - timedelta(days=7)
        return Response({
            'athletes': out,
            'stats': {
                'total_athletes': len(out),
                'total_groups': groups.count(),
                'active_programs': coach_assignments(request.user).filter(
                    athlete__in=athletes, start_date__lte=today
                ).filter(Q(end_date__isnull=True) | Q(end_date__gte=today))
                 .values('program').distinct().count(),
                'workouts_last_7_days': WorkoutLog.objects.filter(
                    user__in=athletes, completed=True, date__gte=week_ago).count(),
            },
        })

    def post(self, request):
        """Add an existing athlete (by email or username) to a coach organization."""
        ident = (request.data.get('identifier') or '').strip()
        org = coach_orgs(request.user).filter(pk=request.data.get('organization')).first()
        if org is None:
            return Response({'organization': 'Choose one of your organizations.'}, status=400)
        if not ident:
            return Response({'identifier': 'Enter an athlete email or username.'}, status=400)
        user = User.objects.filter(Q(email__iexact=ident) | Q(username__iexact=ident)).first()
        if user is None or profile_role(user) != 'athlete':
            return Response({'identifier': 'No athlete account found with that email or username.'}, status=404)
        membership, created = Membership.objects.get_or_create(
            user=user, organization=org,
            defaults={'role_in_org': 'athlete', 'status': 'active',
                      'joined_at': timezone.now()},
        )
        return Response(user_payload(user), status=201 if created else 200)


class AthleteDetailView(APIView):
    permission_classes = [IsAuthenticated, IsCoach]

    def get(self, request, pk):
        u = coach_athletes(request.user).filter(pk=pk).first()
        if u is None:
            return Response({'detail': 'Not found.'}, status=404)
        logs = WorkoutLog.objects.filter(user=u).select_related('workout').order_by('-date', '-id')[:10]
        prs = PersonalRecord.objects.filter(user=u).select_related('exercise').order_by('-date', '-id')[:5]
        assignments = coach_assignments(request.user).filter(athlete=u).select_related('program').order_by('-start_date')
        return Response({
            **user_payload(u),
            'groups': [{'id': g.id, 'name': g.name} for g in coach_groups(request.user).filter(members=u)],
            'assignments': [{'id': a.id, 'program': a.program.name, 'program_id': a.program_id,
                             'start_date': a.start_date, 'end_date': a.end_date} for a in assignments],
            'recent_logs': [{'id': l.id, 'date': l.date, 'workout': l.workout.name,
                             'completed': l.completed} for l in logs],
            'recent_records': [{'exercise': p.exercise.name, 'weight': p.weight,
                                'reps': p.reps, 'date': p.date} for p in prs],
        })


# --------------------------------------------------------------------------
# programs
# --------------------------------------------------------------------------

def program_full(program):
    days = []
    for pd in program.days.select_related('workout').order_by('day_number', 'order'):
        days.append({
            'id': pd.id, 'day_number': pd.day_number, 'workout_id': pd.workout_id,
            'name': pd.workout.name, 'description': pd.workout.description,
            'exercises': [workout_exercise_payload(we)
                          for we in pd.workout.workoutexercise_set
                          .select_related('exercise').order_by('order', 'id')],
        })
    return {'id': program.id, 'name': program.name, 'description': program.description,
            'created_by': program.created_by_id, 'days': days}


class ProgramFullListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response([program_full(p) for p in visible_programs(request.user).order_by('-id')])

    def post(self, request):
        if profile_role(request.user) != 'coach':
            return Response({'detail': 'Only coaches can create programs.'}, status=403)
        return _save_program(request, None)


class ProgramFullDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        p = visible_programs(request.user).filter(pk=pk).first()
        if p is None:
            return Response({'detail': 'Not found.'}, status=404)
        return Response(program_full(p))

    def put(self, request, pk):
        p = Program.objects.filter(pk=pk).first()
        if p is None:
            return Response({'detail': 'Not found.'}, status=404)
        if profile_role(request.user) != 'coach' or p.created_by_id != request.user.id:
            return Response({'detail': 'Only the coach who created this program can edit it.'}, status=403)
        if p.days.exclude(workout__created_by=request.user).exists():
            return Response({'detail': 'Program contains a workout owned by another coach.'}, status=403)
        return _save_program(request, p)

    def delete(self, request, pk):
        p = Program.objects.filter(pk=pk).first()
        if p is None:
            return Response({'detail': 'Not found.'}, status=404)
        if profile_role(request.user) != 'coach' or p.created_by_id != request.user.id:
            return Response({'detail': 'Only the coach who created this program can delete it.'}, status=403)
        p.delete()
        return Response(status=204)


def _validate_program(data):
    errors = {}
    if not str(data.get('name') or '').strip():
        errors['name'] = 'Program name is required.'
    days = data.get('days')
    if not isinstance(days, list):
        errors['days'] = 'days must be a list.'
        return errors
    numbers = set()
    for i, d in enumerate(days):
        if not str(d.get('name') or '').strip():
            errors[f'days.{i}.name'] = 'Day name is required.'
        n = d.get('day_number')
        if not isinstance(n, int) or n < 1:
            errors[f'days.{i}.day_number'] = 'Day number must be 1 or greater.'
        elif n in numbers:
            errors[f'days.{i}.day_number'] = 'Day numbers must be unique.'
        else:
            numbers.add(n)
        for j, e in enumerate(d.get('exercises') or []):
            if not Exercise.objects.filter(pk=e.get('exercise')).exists():
                errors[f'days.{i}.exercises.{j}.exercise'] = 'Choose an exercise.'
            for f in ('sets', 'reps'):
                if not isinstance(e.get(f), int) or e[f] < 1:
                    errors[f'days.{i}.exercises.{j}.{f}'] = f'{f} must be 1 or greater.'
            w = e.get('target_weight')
            if w not in (None, '') and (not isinstance(w, (int, float)) or w < 0):
                errors[f'days.{i}.exercises.{j}.target_weight'] = 'Weight must be 0 or greater.'
            r = e.get('rest_seconds')
            if r not in (None, '') and (not isinstance(r, int) or r < 0):
                errors[f'days.{i}.exercises.{j}.rest_seconds'] = 'Rest must be 0 or greater.'
    return errors


@transaction.atomic
def _save_program(request, program):
    data = request.data
    errors = _validate_program(data)
    if errors:
        return Response(errors, status=400)
    if program is None:
        program = Program.objects.create(created_by=request.user, name='')
    program.name = data['name'].strip()[:100]
    program.description = data.get('description') or ''
    program.save()

    existing_days = {pd.id: pd for pd in program.days.select_related('workout')}
    kept_day_ids = set()
    for d in data['days']:
        pd = existing_days.get(d.get('id'))
        if pd is not None:
            w = pd.workout
        else:
            w = Workout.objects.create(created_by=request.user, name='x')
            pd = ProgramDay(program=program, workout=w)
        w.name = d['name'].strip()[:100]
        w.description = d.get('description') or ''
        w.save()
        pd.day_number = d['day_number']
        pd.order = d['day_number']
        pd.save()
        kept_day_ids.add(pd.id)

        existing_wes = {we.id: we for we in w.workoutexercise_set.all()}
        kept = set()
        for order, e in enumerate(d.get('exercises') or []):
            we = existing_wes.get(e.get('id')) or WorkoutExercise(workout=w)
            we.exercise_id = e['exercise']
            we.sets, we.reps, we.order = e['sets'], e['reps'], order
            we.target_weight = e.get('target_weight') if e.get('target_weight') != '' else None
            we.rest_seconds = e.get('rest_seconds') if e.get('rest_seconds') != '' else None
            we.notes = e.get('notes') or ''
            we.save()
            kept.add(we.id)
        for we_id, we in existing_wes.items():
            if we_id not in kept:
                we.delete()

    for pd_id, pd in existing_days.items():
        if pd_id not in kept_day_ids:
            workout = pd.workout
            pd.delete()
            if not workout.logs.exists() and not workout.program_days.exists():
                workout.delete()
    return Response(program_full(program), status=status.HTTP_200_OK)


# --------------------------------------------------------------------------
# assignments
# --------------------------------------------------------------------------

def assignment_payload(a):
    return {
        'id': a.id, 'program': a.program_id, 'program_name': a.program.name,
        'athlete': a.athlete_id, 'athlete_name': display_name(a.athlete),
        'start_date': a.start_date, 'end_date': a.end_date,
    }


class CoachAssignmentListView(APIView):
    permission_classes = [IsAuthenticated, IsCoach]

    def get(self, request):
        qs = coach_assignments(request.user).select_related(
            'program', 'athlete'
        ).order_by('-start_date', '-id')
        return Response([assignment_payload(a) for a in qs])


class AssignGroupView(APIView):
    permission_classes = [IsAuthenticated, IsCoach]

    @transaction.atomic
    def post(self, request):
        group_id = parse_id(request.data.get('group'), 'group', required=True)
        program_id = parse_id(request.data.get('program'), 'program', required=True)
        group = coach_groups(request.user).filter(pk=group_id).first()
        program = Program.objects.filter(pk=program_id, created_by=request.user).first()
        start = parse_date(request.data.get('start_date'))
        end = parse_date(request.data.get('end_date'))
        errors = {}
        if group is None:
            errors['group'] = 'Choose one of your groups.'
        if program is None:
            errors['program'] = 'Choose a program.'
        if start is None:
            errors['start_date'] = 'A valid start date is required.'
        if end and start and end < start:
            errors['end_date'] = 'End date cannot be before the start date.'
        if errors:
            return Response(errors, status=400)
        members = group.members.all()
        eligible = active_athletes_in_orgs([group.organization_id])
        if members.exclude(pk__in=eligible).exists():
            return Response({'group': 'All group members must be active athletes in this organization.'}, status=400)
        created = []
        for member in members:
            if ProgramAssignment.objects.filter(program=program, athlete=member, start_date=start).exists():
                continue
            created.append(ProgramAssignment.objects.create(
                program=program, athlete=member, start_date=start,
                assigned_by=request.user, end_date=end,
            ))
        return Response({
            'created': len(created),
            'skipped': group.members.count() - len(created),
        }, status=201)


# --------------------------------------------------------------------------
# schedule
# --------------------------------------------------------------------------

class ScheduleView(APIView):
    permission_classes = [IsAuthenticated, IsTrainingRole]

    def get(self, request):
        today = timezone.localdate()
        start = parse_date(request.query_params.get('start'), today.replace(day=1))
        default_end = start + timedelta(days=min(41, (date.max - start).days))
        end = parse_date(request.query_params.get('end'), default_end)
        if end < start:
            return Response({'detail': 'End date cannot be before start date.'}, status=400)
        if (end - start).days > 100:
            return Response({'detail': 'Date range too large.'}, status=400)

        if profile_role(request.user) == 'coach':
            athletes = coach_athletes(request.user)
            athlete_id = parse_id(request.query_params.get('athlete'), 'athlete')
            group_id = parse_id(request.query_params.get('group'), 'group')
            if athlete_id:
                athletes = athletes.filter(pk=athlete_id)
            if group_id:
                if not coach_groups(request.user).filter(pk=group_id).exists():
                    return Response({'detail': 'Group not found.'}, status=404)
                athletes = athletes.filter(athlete_groups__pk=group_id)
        else:
            athletes = User.objects.filter(pk=request.user.pk)

        assignments = ProgramAssignment.objects.filter(
            athlete__in=athletes, start_date__lte=end,
        ).filter(Q(end_date__isnull=True) | Q(end_date__gte=start)).select_related('program', 'athlete')

        if profile_role(request.user) == 'coach':
            assignments = assignments.filter(program__created_by=request.user)

        logs = {}
        for l in WorkoutLog.objects.filter(user__in=athletes, date__gte=start, date__lte=end):
            logs.setdefault((l.user_id, l.workout_id), {})
            prev = logs[(l.user_id, l.workout_id)].get(l.date)
            if prev is None or (l.completed and not prev.completed):
                logs[(l.user_id, l.workout_id)][l.date] = l

        events = []
        for a in assignments:
            for d, pd in sessions_for(a):
                if d < start or d > end:
                    continue
                user_logs = logs.get((a.athlete_id, pd.workout_id), {})
                events.append({
                    'date': d,
                    'workout_id': pd.workout_id, 'workout': pd.workout.name,
                    'program_id': a.program_id, 'program': a.program.name,
                    'assignment_id': a.id,
                    'athlete_id': a.athlete_id, 'athlete': display_name(a.athlete),
                    'status': session_status(d, user_logs, today),
                })
        events.sort(key=lambda e: (e['date'], e['athlete'], e['workout']))
        return Response({'start': start, 'end': end, 'events': events})
