"""Seed the standard subscription plans available to every organization.

Empty visible_to_organizations = offered to all orgs. Runs on every
database that migrates (local + Supabase), so the Subscribe page is
never empty on a fresh deploy. get_or_create keeps it idempotent and
won't overwrite prices an admin later edits.

Discounted plans are NOT seeded — those are special offers an admin
creates and restricts to specific organizations.
"""
from django.db import migrations

BASIC_PLANS = [
    # name, price, duration_days, billing_period
    ('Standard Monthly', '175.00', 30, 'monthly'),
    ('Standard Annualy', '1900.00', 365, 'yearly'),
]


def create_basic_plans(apps, schema_editor):
    PaymentPlan = apps.get_model('core', 'PaymentPlan')
    for name, price, duration_days, billing_period in BASIC_PLANS:
        PaymentPlan.objects.get_or_create(
            name=name,
            defaults={
                'price': price,
                'duration_days': duration_days,
                'billing_period': billing_period,
            },
        )


def remove_basic_plans(apps, schema_editor):
    PaymentPlan = apps.get_model('core', 'PaymentPlan')
    PaymentPlan.objects.filter(
        name__in=[plan[0] for plan in BASIC_PLANS]
    ).delete()


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0008_merge_20261208_1729'),
    ]

    operations = [
        migrations.RunPython(create_basic_plans, remove_basic_plans),
    ]
