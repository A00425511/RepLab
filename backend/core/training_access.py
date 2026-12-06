"""Shared authorization scope for training and schedule operations."""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Q

from .models import AthleteGroup, Membership, Organization, ProgramAssignment

User = get_user_model()


def coach_orgs(user):
    """Organizations owned by the coach or where they actively coach."""
    return Organization.objects.filter(
        Q(owner=user) | Q(memberships__user=user,
                          memberships__role_in_org='coach',
                          memberships__status='active')
    ).distinct()


def coach_groups(user):
    return AthleteGroup.objects.filter(organization__in=coach_orgs(user))


def active_athletes_in_orgs(orgs):
    """Require an active athlete membership; group membership alone is insufficient."""
    member_ids = Membership.objects.filter(
        organization__in=orgs, role_in_org='athlete', status='active'
    ).values('user_id')
    return User.objects.filter(
        pk__in=member_ids, profile__role='athlete', is_active=True
    ).order_by('username')


def coach_athletes(user):
    return active_athletes_in_orgs(coach_orgs(user))


def coach_assignments(user):
    """Only own programs assigned to currently authorized athletes."""
    return ProgramAssignment.objects.filter(
        program__created_by=user, athlete__in=coach_athletes(user)
    )


def sessions_for(assignment):
    """Yield actual scheduled days within the assignment's date bounds."""
    for pd in assignment.program.days.select_related('workout').order_by('day_number', 'order'):
        try:
            day = assignment.start_date + timedelta(days=max(pd.day_number - 1, 0))
        except OverflowError:
            continue
        if assignment.end_date and day > assignment.end_date:
            continue
        yield day, pd


def workout_is_scheduled(user, workout_id, target_date):
    """Check the same derived session dates used by Today and Schedule."""
    assignments = ProgramAssignment.objects.filter(
        athlete=user, start_date__lte=target_date,
        program__days__workout_id=workout_id,
    ).filter(Q(end_date__isnull=True) | Q(end_date__gte=target_date)).distinct()
    return any(
        day == target_date and pd.workout_id == workout_id
        for assignment in assignments
        for day, pd in sessions_for(assignment)
    )


def visible_programs(user):
    """Coaches own programs; athletes may read their assigned programs."""
    from .permissions import profile_role
    from .models import Program
    role = profile_role(user)
    if role == 'coach':
        return Program.objects.filter(created_by=user)
    if role == 'athlete':
        return Program.objects.filter(assignments__athlete=user).distinct()
    return Program.objects.none()


def visible_workouts(user):
    from .permissions import profile_role
    from .models import ProgramDay, Workout
    role = profile_role(user)
    if role == 'coach':
        return Workout.objects.filter(created_by=user)
    if role == 'athlete':
        return Workout.objects.filter(pk__in=ProgramDay.objects.filter(
            program__in=visible_programs(user)
        ).values('workout_id'))
    return Workout.objects.none()
