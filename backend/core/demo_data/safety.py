"""
Database safety and demonstration record tracking.

S1-T10 - Seed Demonstration Data
"""

import json

from datetime import date
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import CommandError
from django.db import connection

from .datasets import (
    DATASET_VERSION,
    DEMO_PREFIX,
    EXPECTED_COUNTS,
    USERS,
    ORGANIZATIONS,
    PAYMENT_PLANS,
)

from core.models import Organization, PaymentPlan


MANIFEST_TABLE = "replab_local_demo_manifest"
DEMO_EMAIL_DOMAIN = "example.invalid"


# ============================================================
# 1. DATABASE SAFETY
# ============================================================

def require_local_database():
    """Allow only the project's local development SQLite database."""

    if connection.vendor != "sqlite":
        raise CommandError(
            "Demo operations are restricted to local SQLite."
        )

    if not settings.DEBUG:
        raise CommandError(
            "Demo operations require development mode."
        )

    actual_path = Path(
        connection.settings_dict["NAME"]
    ).resolve()

    expected_path = (
        Path(settings.BASE_DIR) / "db.sqlite3"
    ).resolve()

    if actual_path != expected_path:
        raise CommandError(
            f"Unexpected database path: {actual_path}"
        )

    if not actual_path.is_file():
        raise CommandError(
            "Local database does not exist. Run migrations first."
        )

    return actual_path


def require_atomic_transaction():
    """Require database writes to occur inside a transaction."""

    if not connection.in_atomic_block:
        raise CommandError(
            "Demo database writes require transaction.atomic()."
        )


# ============================================================
# 2. DEMONSTRATION ACCOUNT IDENTIFICATION
# ============================================================

def demo_email(username):
    """Generate a fictional, non-deliverable email address."""

    return f"{username}@{DEMO_EMAIL_DOMAIN}"


def require_available_namespace():
    """Reject collisions without modifying existing records."""

    require_local_database()

    User = get_user_model()

    if User.objects.filter(
        username__istartswith=DEMO_PREFIX
    ).exists():
        raise CommandError(
            "Demo usernames already exist without a verified "
            "seed operation. Existing accounts will not be modified."
        )

    for username, _, _, _ in USERS:
        if User.objects.filter(
            email__iexact=demo_email(username)
        ).exists():
            raise CommandError(
                f"Email collision for {username}."
            )

    for organization in ORGANIZATIONS:
        if Organization.objects.filter(
            name__iexact=organization["name"]
        ).exists():
            raise CommandError(
                f"Organization collision: {organization['name']}"
            )

    for name, _, _ in PAYMENT_PLANS:
        if PaymentPlan.objects.filter(
            name__iexact=name
        ).exists():
            raise CommandError(
                f"Payment plan collision: {name}"
            )


# ============================================================
# 3. RECORD TRACKER
# ============================================================

class RecordTracker:
    """Track primary keys of explicitly generated demo records."""

    def __init__(self):
        self.records = {
            model: []
            for model in EXPECTED_COUNTS
        }

    def add(self, instance):
        """Register a newly created and saved model instance."""

        model_name = instance._meta.object_name

        expected_label = (
            get_user_model()._meta.label_lower
            if model_name == "User"
            else f"core.{model_name.lower()}"
        )

        if (
            model_name not in self.records
            or instance._meta.label_lower != expected_label
        ):
            raise CommandError(
                f"Unsupported demo model: {model_name}"
            )

        if (
            instance._state.adding
            or instance._state.db != "default"
            or type(instance.pk) is not int
            or instance.pk <= 0
        ):
            raise CommandError(
                f"Invalid saved instance: {model_name}"
            )

        if instance.pk in self.records[model_name]:
            raise CommandError(
                f"Duplicate tracked record: "
                f"{model_name} {instance.pk}"
            )

        self.records[model_name].append(instance.pk)

        return instance

    def counts(self):
        """Return the number of tracked records per model."""

        return {
            model: len(ids)
            for model, ids in self.records.items()
        }

    def verify_counts(self):
        """Require the complete expected dataset."""

        actual = self.counts()

        if actual != EXPECTED_COUNTS:
            differences = {
                model: {
                    "expected": EXPECTED_COUNTS[model],
                    "actual": actual[model],
                }
                for model in EXPECTED_COUNTS
                if actual[model] != EXPECTED_COUNTS[model]
            }

            raise CommandError(
                f"Unexpected demo record counts: {differences}"
            )


# ============================================================
# 4. MANIFEST VALIDATION
# ============================================================

def validate_manifest(manifest):
    """Reject incomplete, corrupted or incompatible manifests."""

    if not isinstance(manifest, dict):
        raise CommandError("Invalid demo manifest.")

    if set(manifest) != {
        "dataset_version",
        "anchor_date",
        "records",
    }:
        raise CommandError("Invalid manifest structure.")

    if manifest["dataset_version"] != DATASET_VERSION:
        raise CommandError(
            "Incompatible demonstration dataset version."
        )

    try:
        date.fromisoformat(manifest["anchor_date"])
    except (TypeError, ValueError) as exc:
        raise CommandError(
            "Invalid manifest anchor date."
        ) from exc

    records = manifest["records"]

    if (
        not isinstance(records, dict)
        or set(records) != set(EXPECTED_COUNTS)
    ):
        raise CommandError(
            "Invalid manifest model definitions."
        )

    for model, ids in records.items():
        if not isinstance(ids, list):
            raise CommandError(
                f"Invalid record list for {model}."
            )

        if any(type(pk) is not int or pk <= 0 for pk in ids):
            raise CommandError(
                f"Invalid primary key for {model}."
            )

        if len(ids) != len(set(ids)):
            raise CommandError(
                f"Duplicate primary keys for {model}."
            )

        if len(ids) != EXPECTED_COUNTS[model]:
            raise CommandError(
                f"Unexpected record count for {model}."
            )

    return manifest


# ============================================================
# 5. MANIFEST STORAGE
# ============================================================

def read_manifest():
    """Read existing tracking data without creating a table."""

    require_local_database()

    if MANIFEST_TABLE not in connection.introspection.table_names():
        return None

    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT payload "
            "FROM replab_local_demo_manifest "
            "WHERE id = %s",
            [1],
        )

        row = cursor.fetchone()

    if row is None:
        return None

    try:
        manifest = json.loads(row[0])
    except (TypeError, ValueError) as exc:
        raise CommandError(
            "Demo manifest contains invalid JSON."
        ) from exc

    return validate_manifest(manifest)


def save_manifest(tracker, anchor_date):
    """Save tracking data in the same transaction as demo records."""

    require_local_database()
    require_atomic_transaction()

    if read_manifest() is not None:
        raise CommandError(
            "A demonstration manifest already exists."
        )

    tracker.verify_counts()

    manifest = {
        "dataset_version": DATASET_VERSION,
        "anchor_date": anchor_date.isoformat(),
        "records": tracker.records,
    }

    validate_manifest(manifest)

    with connection.cursor() as cursor:
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS replab_local_demo_manifest (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                payload TEXT NOT NULL
            )
            """
        )

        cursor.execute(
            """
            INSERT INTO replab_local_demo_manifest (id, payload)
            VALUES (%s, %s)
            """,
            [1, json.dumps(manifest, sort_keys=True)],
        )

    return manifest
