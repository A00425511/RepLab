# S3-T05: nullable idempotency metadata preserves existing payments.
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('core', '0004_workout_targets_and_log_times')]

    operations = [
        migrations.AddField(
            model_name='payment', name='checkout_request_id',
            field=models.UUIDField(blank=True, null=True, editable=False),
        ),
        migrations.AddField(
            model_name='payment', name='checkout_fingerprint',
            field=models.CharField(max_length=64, blank=True, default='', editable=False),
        ),
        migrations.AddField(
            model_name='payment', name='checkout_receipt',
            field=models.JSONField(default=dict, blank=True, editable=False),
        ),
        migrations.AddConstraint(
            model_name='payment',
            constraint=models.UniqueConstraint(fields=('user', 'checkout_request_id'),
                                               name='unique_user_checkout_request'),
        ),
    ]
