import re
from collections.abc import Mapping

from django.utils import timezone
from rest_framework import serializers
from dj_rest_auth.registration.serializers import RegisterSerializer as BaseRegisterSerializer
from .permissions import profile_role
from .training_access import (
    active_athletes_in_orgs, coach_athletes, coach_orgs, workout_is_scheduled,
)
from .models import (
    AthleteGroup, Exercise, LogSet, Membership, Organization,
    Payment, PaymentMethod, PaymentPlan, PersonalRecord, Profile,
    Program, ProgramAssignment, ProgramDay, Workout, WorkoutExercise,
    WorkoutLog,
)

class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ['id', 'user', 'role', 'bio']
        read_only_fields = ['user', 'role']


class ExerciseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Exercise
        fields = ['id', 'name', 'muscle_group', 'description', 'laterality', 'contraction_type', 'created_by']
        read_only_fields = ['created_by']


class PersonalRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonalRecord
        fields = ['id', 'user', 'exercise', 'weight', 'reps', 'date']
        read_only_fields = ['user', 'date']


class WorkoutSerializer(serializers.ModelSerializer):
    class Meta:
        model = Workout
        fields = ['id', 'name', 'description', 'created_by']
        read_only_fields = ['created_by']


class WorkoutExerciseSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkoutExercise
        fields = ['id', 'workout', 'exercise', 'sets', 'reps', 'order', 'target_weight', 'rest_seconds', 'notes']

    def validate(self, attrs):
        request = self.context.get('request')
        actor = request.user if request is not None else None
        workout = attrs.get('workout', getattr(self.instance, 'workout', None))
        if profile_role(actor) != 'coach' or workout is None or workout.created_by_id != actor.pk:
            raise serializers.ValidationError({'workout': 'Choose one of your own workouts.'})
        return attrs


class ProgramSerializer(serializers.ModelSerializer):
    class Meta:
        model = Program
        fields = ['id', 'name', 'description', 'created_by']
        read_only_fields = ['created_by']


class PaymentPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentPlan
        fields = ['id', 'name', 'price', 'duration_days', 'billing_period', 'visible_to_organizations']

    def validate_price(self, value):
        if value <= 0:
            raise serializers.ValidationError('Plan price must be greater than zero.')
        return value

    def validate_duration_days(self, value):
        if value <= 0:
            raise serializers.ValidationError('Plan duration must be greater than zero.')
        return value

class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = ['id', 'name', 'owner', 'subscription_plan', 'athlete_fee', 'is_hidden_in_search', 'created_at']
        read_only_fields = ['owner', 'created_at']

class MembershipSerializer(serializers.ModelSerializer):
    user_email = serializers.ReadOnlyField(source='user.email')
    username = serializers.ReadOnlyField(source='user.username')
    organization_name = serializers.ReadOnlyField(source='organization.name')

    class Meta:
        model = Membership
        fields = ['id', 'user', 'user_email', 'username', 'organization', 'organization_name', 'role_in_org', 'status', 'joined_at']
        read_only_fields = ['joined_at']

    def validate(self, attrs):
        request = self.context.get('request')
        actor = request.user if request is not None else None
        org = attrs.get('organization', getattr(self.instance, 'organization', None))
        member = attrs.get('user', getattr(self.instance, 'user', None))
        role = attrs.get('role_in_org', getattr(self.instance, 'role_in_org', None))
        if profile_role(actor) != 'coach' or org is None or not coach_orgs(actor).filter(pk=org.pk).exists():
            raise serializers.ValidationError({'organization': 'Choose an organization you manage.'})
        if self.instance is not None:
            if org.pk != self.instance.organization_id or member is None or member.pk != self.instance.user_id:
                raise serializers.ValidationError('Membership organization and user cannot be changed.')
            if self.instance.role_in_org != 'athlete' and org.owner_id != actor.pk:
                raise serializers.ValidationError('Only the organization owner may manage coach memberships.')
        # The current application supports athlete and coach account roles only for memberships.
        if member is None or not member.is_active or role not in ('athlete', 'coach') or profile_role(member) != role:
            raise serializers.ValidationError({'role_in_org': 'Membership role must match an active athlete or coach account.'})
        if role == 'coach' and org.owner_id != actor.pk:
            raise serializers.ValidationError({'role_in_org': 'Only the organization owner may add coach memberships.'})
        return attrs

class AthleteGroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = AthleteGroup
        fields = ['id', 'organization', 'name', 'sport', 'gender_category', 'coach', 'members']
        read_only_fields = ['coach']

    def validate(self, attrs):
        request = self.context.get('request')
        actor = request.user if request is not None else None
        org = attrs.get('organization', getattr(self.instance, 'organization', None))
        if profile_role(actor) != 'coach' or org is None or not coach_orgs(actor).filter(pk=org.pk).exists():
            raise serializers.ValidationError({'organization': 'Choose an organization you manage.'})
        if self.instance is not None and org.pk != self.instance.organization_id:
            raise serializers.ValidationError({'organization': 'A group cannot be moved to another organization.'})
        members = attrs.get('members')
        if members is None:
            members = self.instance.members.all() if self.instance is not None else []
        ids = {member.pk for member in members}
        eligible = set(active_athletes_in_orgs([org.pk]).filter(pk__in=ids).values_list('pk', flat=True))
        if ids != eligible:
            raise serializers.ValidationError({'members': 'All members must be active athletes in this organization.'})
        return attrs

class ProgramDaySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProgramDay
        fields = ['id', 'program', 'workout', 'day_number', 'order']

    def validate(self, attrs):
        request = self.context.get('request')
        actor = request.user if request is not None else None
        program = attrs.get('program', getattr(self.instance, 'program', None))
        workout = attrs.get('workout', getattr(self.instance, 'workout', None))
        if profile_role(actor) != 'coach':
            raise serializers.ValidationError('Only coaches can manage program days.')
        if program is None or program.created_by_id != actor.pk:
            raise serializers.ValidationError({'program': 'Choose one of your own programs.'})
        if workout is None or workout.created_by_id != actor.pk:
            raise serializers.ValidationError({'workout': 'Choose one of your own workouts.'})
        if attrs.get('day_number', getattr(self.instance, 'day_number', 0)) < 1:
            raise serializers.ValidationError({'day_number': 'Day number must be 1 or greater.'})
        return attrs

class ProgramAssignmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProgramAssignment
        fields = ['id', 'program', 'athlete', 'assigned_by', 'start_date', 'end_date']
        read_only_fields = ['assigned_by']

    def validate(self, attrs):
        request = self.context.get('request')
        user = request.user if request is not None else None
        program = attrs.get('program', getattr(self.instance, 'program', None))
        athlete = attrs.get('athlete', getattr(self.instance, 'athlete', None))
        if profile_role(user) != 'coach':
            raise serializers.ValidationError('Only coaches can assign programs.')
        if program is None or program.created_by_id != user.pk:
            raise serializers.ValidationError({'program': 'Choose one of your own programs.'})
        if athlete is None or not coach_athletes(user).filter(pk=athlete.pk).exists():
            raise serializers.ValidationError({'athlete': 'Choose an active athlete you coach.'})
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start is None:
            raise serializers.ValidationError({'start_date': 'A start date is required.'})
        if end is not None and end < start:
            raise serializers.ValidationError({'end_date': 'End date cannot be before start date.'})
        duplicates = ProgramAssignment.objects.filter(
            program=program, athlete=athlete, start_date=start,
        )
        if self.instance is not None:
            duplicates = duplicates.exclude(pk=self.instance.pk)
        if duplicates.exists():
            raise serializers.ValidationError({'start_date': 'This program is already assigned to this athlete for that start date.'})
        return attrs

class WorkoutLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkoutLog
        fields = ['id', 'user', 'workout', 'date', 'completed', 'notes', 'started_at', 'completed_at']
        read_only_fields = ['user', 'date', 'started_at', 'completed_at']

    def validate(self, attrs):
        request = self.context.get('request')
        user = request.user if request is not None else None
        if profile_role(user) != 'athlete':
            raise serializers.ValidationError('Only athletes can manage workout logs.')
        workout = attrs.get('workout', getattr(self.instance, 'workout', None))
        if self.instance is not None:
            if workout is None or workout.pk != self.instance.workout_id:
                raise serializers.ValidationError({'workout': 'An existing log cannot be reassigned to a different workout.'})
            return attrs
        today = timezone.localdate()
        if workout is None or not workout_is_scheduled(user, workout.pk, today):
            raise serializers.ValidationError({'workout': 'This workout is not scheduled for you today.'})
        if WorkoutLog.objects.filter(user=user, workout=workout, date=today).exists():
            raise serializers.ValidationError({'workout': 'A log for this workout already exists today.'})
        return attrs

class LogSetSerializer(serializers.ModelSerializer):
    class Meta:
        model = LogSet
        fields = ['id', 'workout_log', 'workout_exercise', 'set_number', 'reps', 'weight', 'completed']

    def validate(self, attrs):
        log = attrs.get('workout_log') or getattr(self.instance, 'workout_log', None)
        we = attrs.get('workout_exercise') or getattr(self.instance, 'workout_exercise', None)
        request = self.context.get('request')
        if request is not None and log is not None and log.user_id != request.user.id:
            raise serializers.ValidationError({'workout_log': 'You can only log sets on your own workout logs.'})
        if log is not None and we is not None and we.workout_id != log.workout_id:
            raise serializers.ValidationError({'workout_exercise': 'Exercise does not belong to this workout.'})
        return attrs

class StrictPaymentInputMixin:
    """Allow only declared writable fields; never echo unexpected input."""

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            allowed = {name for name, field in self.fields.items() if not field.read_only}
            if set(data) - allowed:
                raise serializers.ValidationError({'non_field_errors': ['Unexpected payment input fields.']})
        return super().to_internal_value(data)


class PaymentMethodSerializer(StrictPaymentInputMixin, serializers.ModelSerializer):
    last_four = serializers.CharField(min_length=4, max_length=4, trim_whitespace=False)

    class Meta:
        model = PaymentMethod
        fields = ['id', 'user', 'card_type', 'last_four', 'expiry_month', 'expiry_year', 'cardholder_name']
        read_only_fields = ['user']

    def to_internal_value(self, data):
        if isinstance(data, Mapping) and 'last_four' in data and not isinstance(data['last_four'], str):
            raise serializers.ValidationError({'last_four': 'Enter exactly four ASCII digits as text.'})
        return super().to_internal_value(data)

    def validate(self, attrs):
        # Validate the effective record for both create and partial updates.
        def effective(name):
            return attrs.get(name, getattr(self.instance, name, None))

        errors = {}
        last_four = effective('last_four')
        month = effective('expiry_month')
        year = effective('expiry_year')
        name = effective('cardholder_name')
        if not isinstance(last_four, str) or not re.fullmatch(r'[0-9]{4}', last_four):
            errors['last_four'] = 'Enter exactly four ASCII digits.'
        if not isinstance(month, int) or not 1 <= month <= 12:
            errors['expiry_month'] = 'Expiry month must be 1–12.'
        if not isinstance(year, int) or not 2016 <= year <= 2031:
            errors['expiry_year'] = 'Expiry year must be 2016–2031.'
        if 'expiry_month' not in errors and 'expiry_year' not in errors:
            today = timezone.localdate()
            if (year, month) < (today.year, today.month):
                errors['expiry_year'] = 'This card is expired.'
        if not isinstance(name, str) or len(name) > 100 or not re.fullmatch(r"[A-Za-z][A-Za-z'’ -]*", name):
            errors['cardholder_name'] = 'Enter a valid cardholder name.'
        if effective('card_type') not in dict(PaymentMethod.CARD_TYPE_CHOICES):
            errors['card_type'] = 'Unsupported card type.'
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ['id', 'user', 'payment_method', 'payment_plan', 'amount', 'status', 'payment_date', 'recipient', 'organization', 'payment_type']
        read_only_fields = ['user', 'payment_date']

class RegisterSerializer(BaseRegisterSerializer):
    """Registration with a coach/athlete role choice.

    Admin is deliberately not a choice — site admins are created by hand,
    never self-registered. The post_save signal creates the Profile as an
    athlete; custom_signup then sets the role the user picked.
    """
    role = serializers.ChoiceField(
        choices=['coach', 'athlete'], default='athlete', required=False,
    )

    def custom_signup(self, request, user):
        role = self.validated_data.get('role', 'athlete')
        Profile.objects.update_or_create(user=user, defaults={'role': role})
