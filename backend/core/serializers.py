import re
from collections.abc import Mapping

from django.utils import timezone
from rest_framework import serializers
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


class ProgramSerializer(serializers.ModelSerializer):
    class Meta:
        model = Program
        fields = ['id', 'name', 'description', 'created_by']
        read_only_fields = ['created_by']


class PaymentPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentPlan
        fields = ['id', 'name', 'price', 'duration_days']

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
        fields = ['id', 'name', 'owner', 'subscription_plan', 'is_hidden_in_search', 'created_at']
        read_only_fields = ['owner', 'created_at']

class MembershipSerializer(serializers.ModelSerializer):
    class Meta:
        model = Membership
        fields = ['id', 'user', 'organization', 'role_in_org', 'status', 'joined_at']
        read_only_fields = ['joined_at']

class AthleteGroupSerializer(serializers.ModelSerializer):
    class Meta:
        model = AthleteGroup
        fields = ['id', 'organization', 'name', 'sport', 'gender_category', 'coach', 'members']
        read_only_fields = ['coach']

class ProgramDaySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProgramDay
        fields = ['id', 'program', 'workout', 'day_number', 'order']

class ProgramAssignmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProgramAssignment
        fields = ['id', 'program', 'athlete', 'assigned_by', 'start_date', 'end_date']
        read_only_fields = ['assigned_by']

class WorkoutLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkoutLog
        fields = ['id', 'user', 'workout', 'date', 'completed', 'notes', 'started_at', 'completed_at']
        read_only_fields = ['user', 'date', 'started_at', 'completed_at']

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
        fields = ['id', 'user', 'payment_method', 'payment_plan', 'amount', 'status', 'payment_date']
        read_only_fields = fields
