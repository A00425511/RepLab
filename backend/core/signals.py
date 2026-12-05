from django.conf import settings
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Profile


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_user_profile(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        Profile.objects.get_or_create(
            user=instance,
            defaults={'role': 'athlete'},
        )


from .models import LogSet, PersonalRecord  # noqa: E402


@receiver(post_save, sender=LogSet)
def record_personal_record(sender, instance, raw=False, **kwargs):
    """Create a PersonalRecord when a completed, weighted set beats the user's best."""
    if raw or not instance.completed or not instance.weight or instance.weight <= 0:
        return
    user = instance.workout_log.user
    exercise = instance.workout_exercise.exercise
    best = (
        PersonalRecord.objects.filter(user=user, exercise=exercise)
        .order_by('-weight', '-reps')
        .first()
    )
    if best is None or instance.weight > best.weight or (
        instance.weight == best.weight and instance.reps > best.reps
    ):
        PersonalRecord.objects.create(
            user=user, exercise=exercise, weight=instance.weight, reps=instance.reps
        )
