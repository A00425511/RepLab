from django.db.models import Q
from rest_framework import viewsets, mixins
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from .models import (
    AthleteGroup, Exercise, LogSet, Membership, Organization,
    Payment, PaymentMethod, PaymentPlan, PersonalRecord, Profile,
    Program, ProgramAssignment, ProgramDay, Workout, WorkoutExercise,
    WorkoutLog,
)
from .serializers import (
    AthleteGroupSerializer, ExerciseSerializer, LogSetSerializer,
    MembershipSerializer, OrganizationSerializer, PaymentMethodSerializer,
    PaymentPlanSerializer, PaymentSerializer, PersonalRecordSerializer,
    ProfileSerializer, ProgramAssignmentSerializer, ProgramDaySerializer,
    ProgramSerializer, WorkoutExerciseSerializer, WorkoutLogSerializer,
    WorkoutSerializer,
)
from .permissions import (
    AthleteGroupAccess, ExerciseWriteAccess, IsAdminOrReadOnly, IsAthlete, IsCoachOrReadOnly,
    IsOwner, MembershipAccess, OrganizationAccess, ProgramAssignmentAccess,
    is_org_member, profile_role,
)

from .training_access import (
    coach_assignments, coach_groups, visible_programs, visible_workouts,
)


class ProfileViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Profile.objects.all()
    serializer_class = ProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Profile.objects.filter(user=self.request.user)

    @action(detail=False, methods=['get'])
    def me(self, request):
        profile = self.get_queryset().first()

        if profile is None:
            return Response(
                {'detail': 'User profile not found.'},
                status=404
            )

        serializer = self.get_serializer(profile)
        return Response(serializer.data)


class ExerciseViewSet(viewsets.ModelViewSet):
    queryset = Exercise.objects.all()
    serializer_class = ExerciseSerializer
    permission_classes = [ExerciseWriteAccess]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class PersonalRecordViewSet(viewsets.ModelViewSet):
    serializer_class = PersonalRecordSerializer
    permission_classes = [IsAuthenticated, IsAthlete, IsOwner]

    def get_queryset(self):
        # athletes only ever see their own PRs
        return PersonalRecord.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class WorkoutViewSet(viewsets.ModelViewSet):
    queryset = Workout.objects.all()
    serializer_class = WorkoutSerializer
    permission_classes = [IsCoachOrReadOnly]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def get_queryset(self):
        return visible_workouts(self.request.user)


class WorkoutExerciseViewSet(viewsets.ModelViewSet):
    queryset = WorkoutExercise.objects.all()
    serializer_class = WorkoutExerciseSerializer
    permission_classes = [IsCoachOrReadOnly]

    def get_queryset(self):
        return WorkoutExercise.objects.filter(workout__in=visible_workouts(self.request.user))


class ProgramViewSet(viewsets.ModelViewSet):
    queryset = Program.objects.all()
    serializer_class = ProgramSerializer
    permission_classes = [IsCoachOrReadOnly]

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def get_queryset(self):
        return visible_programs(self.request.user)


class PaymentPlanViewSet(viewsets.ModelViewSet):
    queryset = PaymentPlan.objects.all()
    serializer_class = PaymentPlanSerializer
    permission_classes = [IsAdminOrReadOnly]

class OrganizationViewSet(viewsets.ModelViewSet):
    queryset = Organization.objects.all()
    serializer_class = OrganizationSerializer
    permission_classes = [IsAuthenticated, OrganizationAccess]

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=['get'])
    def athlete_payments(self, request, pk=None):
        """Per-athlete fee + paid status for one org. Org owner / org coaches only.
        PaymentViewSet stays owner-only (IsOwner) — this is the admin's read view."""
        org = self.get_object()
        if not (org.owner_id == request.user.pk or is_org_member(request.user, org, 'coach')):
            return Response(
                {'detail': 'Only the organization owner or its coaches can see athlete payments.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        athletes = Membership.objects.filter(
            organization=org, role_in_org='athlete', status='active',
        ).select_related('user')
        rows = []
        for m in athletes:
            payment = Payment.objects.filter(
                user=m.user, recipient=org.owner, organization=org, status='completed',
            ).order_by('-payment_date').first()
            rows.append({
                'athlete_id': m.user_id,
                'username': m.user.username,
                'email': m.user.email,
                'fee': str(org.athlete_fee),
                'paid': payment is not None,
                'payment_id': payment.id if payment else None,
                'amount': str(payment.amount) if payment else None,
                'payment_date': payment.payment_date if payment else None,
            })
        return Response(rows)

class MembershipViewSet(viewsets.ModelViewSet):
    queryset = Membership.objects.all()
    serializer_class = MembershipSerializer
    permission_classes = [IsAuthenticated, MembershipAccess]

    def get_queryset(self):
        user = self.request.user
        return Membership.objects.filter(
            Q(user=user)
            | Q(organization__owner=user)
            | Q(organization__memberships__user=user,
                organization__memberships__role_in_org='coach',
                organization__memberships__status='active')
        ).distinct()

    def get_permissions(self):
        # The accept action is for the invited athlete themself, not a coach,
        # so it only needs an authenticated user. Everything else keeps the
        # normal MembershipAccess rules (non-safe methods require a coach).
        if self.action == 'accept':
            return [IsAuthenticated()]
        return super().get_permissions()

    @action(detail=False, methods=['post'])
    def invite(self, request):
        """Invite a user (by email) to an organization. Coach of the org only.
        Creates a Membership with status='invited'."""
        email = (request.data.get('email') or '').strip()
        organization_id = request.data.get('organization')
        role_in_org = request.data.get('role_in_org', 'athlete')
        if not email or not organization_id:
            return Response({'detail': 'Email and organization are required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            org = Organization.objects.get(pk=organization_id)
        except Organization.DoesNotExist:
            return Response({'detail': 'Organization not found.'}, status=status.HTTP_404_NOT_FOUND)
        # Requester must coach (or own) this org — same rule MembershipAccess uses.
        from .training_access import coach_orgs
        if not coach_orgs(request.user).filter(pk=org.pk).exists():
            return Response({'detail': 'You do not manage this organization.'}, status=status.HTTP_403_FORBIDDEN)
        User = get_user_model()
        member = User.objects.filter(email__iexact=email).first()
        if member is None:
            return Response(
                {'detail': 'No account with that email — ask them to sign up first.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        if role_in_org not in ('athlete', 'coach'):
            return Response({'detail': "role_in_org must be 'athlete' or 'coach'."}, status=status.HTTP_400_BAD_REQUEST)
        if Membership.objects.filter(user=member, organization=org).exists():
            return Response({'detail': 'This person is already a member of (or invited to) this organization.'}, status=status.HTTP_400_BAD_REQUEST)
        # Runs MembershipSerializer.validate: coach role, org managed by the
        # requester, member active with a matching profile role.
        serializer = self.get_serializer(data={
            'user': member.pk,
            'organization': org.pk,
            'role_in_org': role_in_org,
            'status': 'invited',
        })
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        """Let the invited user themself accept their invite (invited -> active)."""
        membership = self.get_object()
        if membership.user_id != request.user.pk:
            return Response({'detail': 'This invite is not for you.'}, status=status.HTTP_403_FORBIDDEN)
        if membership.status != 'invited':
            return Response({'detail': 'This invite has already been handled.'}, status=status.HTTP_400_BAD_REQUEST)
        membership.status = 'active'
        membership.joined_at = timezone.now()
        membership.save()
        return Response(self.get_serializer(membership).data)

class AthleteGroupViewSet(viewsets.ModelViewSet):
    queryset = AthleteGroup.objects.all()
    serializer_class = AthleteGroupSerializer
    permission_classes = [IsAuthenticated, AthleteGroupAccess]

    def perform_create(self, serializer):
        serializer.save(coach=self.request.user)

    def get_queryset(self):
        return coach_groups(self.request.user)

class ProgramDayViewSet(viewsets.ModelViewSet):
    queryset = ProgramDay.objects.all()
    serializer_class = ProgramDaySerializer
    permission_classes = [IsCoachOrReadOnly]

    def get_queryset(self):
        return ProgramDay.objects.filter(program__in=visible_programs(self.request.user), workout__in=visible_workouts(self.request.user))

class ProgramAssignmentViewSet(viewsets.ModelViewSet):
    queryset = ProgramAssignment.objects.all()
    serializer_class = ProgramAssignmentSerializer
    permission_classes = [IsAuthenticated, ProgramAssignmentAccess]

    def perform_create(self, serializer):
        serializer.save(assigned_by=self.request.user)

    def get_queryset(self):
        user = self.request.user
        role = profile_role(user)
        if role == 'coach':
            return coach_assignments(user)
        if role == 'athlete':
            return ProgramAssignment.objects.filter(athlete=user)
        return ProgramAssignment.objects.none()


class WorkoutLogViewSet(viewsets.ModelViewSet):
    queryset = WorkoutLog.objects.all()
    serializer_class = WorkoutLogSerializer
    permission_classes = [IsAuthenticated, IsAthlete, IsOwner]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def get_queryset(self):
        return WorkoutLog.objects.filter(user=self.request.user)

class LogSetViewSet(viewsets.ModelViewSet):
    queryset = LogSet.objects.all()
    serializer_class = LogSetSerializer
    permission_classes = [IsAuthenticated, IsAthlete, IsOwner]

    def get_queryset(self):
        return LogSet.objects.filter(workout_log__user=self.request.user)

class PaymentMethodViewSet(viewsets.ModelViewSet):
    queryset = PaymentMethod.objects.all()
    serializer_class = PaymentMethodSerializer
    permission_classes = [IsAuthenticated, IsOwner]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def get_queryset(self):
        return PaymentMethod.objects.filter(user=self.request.user)

class PaymentViewSet(viewsets.ModelViewSet):
    queryset = Payment.objects.all()
    serializer_class = PaymentSerializer
    permission_classes = [IsAuthenticated, IsOwner]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def get_queryset(self):
        return Payment.objects.filter(user=self.request.user)