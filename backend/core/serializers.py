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

class PaymentMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethod
        fields = ['id', 'user', 'card_type', 'last_four', 'expiry_month', 'expiry_year', 'cardholder_name']
        read_only_fields = ['user']

class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ['id', 'user', 'payment_method', 'payment_plan', 'amount', 'status', 'payment_date']
        read_only_fields = ['user', 'payment_date']