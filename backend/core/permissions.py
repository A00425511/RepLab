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
        if request.method == 'POST':
            org_id = request.data.get('organization')
            if not org_id:
                return False
            from .models import Organization
            try:
                org = Organization.objects.get(pk=org_id)
            except Organization.DoesNotExist:
                return False
            return org.owner == request.user or is_org_member(request.user, org, role_in_org='coach')
        return request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        org = org_of(obj)
        if request.method in SAFE_METHODS:
            return org.owner == request.user or is_org_member(request.user, org)
        return org.owner == request.user or is_org_member(request.user, org, role_in_org='coach')


class AthleteGroupAccess(BasePermission):
    def has_object_permission(self, request, view, obj):
        org = org_of(obj)
        if request.method in SAFE_METHODS:
            return org.owner == request.user or is_org_member(request.user, org)
        return org.owner == request.user or is_org_member(request.user, org, role_in_org='coach')


class ProgramAssignmentAccess(BasePermission):
    def has_permission(self, request, view):
        if request.method == 'POST':
            return profile_role(request.user) == 'coach'
        return request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return obj.athlete == request.user or profile_role(request.user) == 'coach'
        return profile_role(request.user) == 'coach'