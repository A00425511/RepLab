from django.db.models import Q
from rest_framework import viewsets, mixins
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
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
    profile_role,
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