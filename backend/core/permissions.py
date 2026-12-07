from rest_framework.permissions import BasePermission, SAFE_METHODS


def profile_role(user):
    if not user or not user.is_authenticated:
        return None
    try:
        return user.profile.role
    except Exception:
        return None


def org_of(obj):
    if obj is None:
        return None
    from .models import Organization
    if isinstance(obj, Organization):
        return obj
    org = getattr(obj, 'organization', None)
    if org is not None:
        return org
    return None


def is_org_member(user, organization, role_in_org=None):
    if organization is None or not user.is_authenticated:
        return False
    qs = organization.memberships.filter(user=user, status='active')
    if role_in_org:
        qs = qs.filter(role_in_org=role_in_org)
    return qs.exists()


def owner_of(obj):
    if obj is None:
        return None
    for attr in ('user', 'owner'):
        u = getattr(obj, attr, None)
        if u is not None:
            return u
    wl = getattr(obj, 'workout_log', None)
    if wl is not None:
        return getattr(wl, 'user', None)
    return None


class IsCoach(BasePermission):
    def has_permission(self, request, view):
        return profile_role(request.user) == 'coach'


class IsAthlete(BasePermission):
    def has_permission(self, request, view):
        return profile_role(request.user) == 'athlete'


class IsTrainingRole(BasePermission):
    def has_permission(self, request, view):
        return profile_role(request.user) in ('athlete', 'coach')


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return profile_role(request.user) == 'admin'


class IsCoachOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return profile_role(request.user) == 'coach'


class IsAdminOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.method in SAFE_METHODS:
            return True
        return profile_role(request.user) == 'admin'


class IsOwner(BasePermission):
    def has_object_permission(self, request, view, obj):
        return owner_of(obj) == request.user


class OrganizationAccess(BasePermission):
    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return org_of(obj).owner == request.user or is_org_member(request.user, org_of(obj))
        return org_of(obj).owner == request.user


class MembershipAccess(BasePermission):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return request.user.is_authenticated
        return profile_role(request.user) == 'coach'

    def has_object_permission(self, request, view, obj):
        from .training_access import coach_orgs
        user = request.user
        if request.method in SAFE_METHODS and obj.user_id == user.pk:
            return True
        if profile_role(user) != 'coach' or not coach_orgs(user).filter(pk=obj.organization_id).exists():
            return False
        # Only the organization owner may manage coach memberships.
        return (request.method in SAFE_METHODS or obj.role_in_org == 'athlete'
                or obj.organization.owner_id == user.pk)


class AthleteGroupAccess(BasePermission):
    def has_permission(self, request, view):
        return profile_role(request.user) == 'coach'

    def has_object_permission(self, request, view, obj):
        from .training_access import coach_groups
        return coach_groups(request.user).filter(pk=obj.pk).exists()


class ProgramAssignmentAccess(BasePermission):
    def has_permission(self, request, view):
        role = profile_role(request.user)
        if request.method in SAFE_METHODS:
            return role in ('athlete', 'coach')
        return role == 'coach'

    def has_object_permission(self, request, view, obj):
        role = profile_role(request.user)
        if role == 'coach':
            from .training_access import coach_assignments
            return coach_assignments(request.user).filter(pk=obj.pk).exists()
        return (role == 'athlete' and request.method in SAFE_METHODS
                and obj.athlete_id == request.user.pk)


class ExerciseWriteAccess(IsCoachOrReadOnly):
    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return profile_role(request.user) == 'coach' and obj.created_by_id == request.user.pk
