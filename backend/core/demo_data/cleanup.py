"""
RepLab safe demonstration data cleanup.

S1-T10 - Seed Demonstration Data

Only records explicitly tracked by the local demonstration
manifest are eligible for deletion.
"""

from collections import Counter

from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.admin.models import LogEntry
from django.contrib.contenttypes.models import ContentType
from django.core.management.base import CommandError
from django.db import connection
from django.db.models import Q

from core.models import AthleteGroup

from .datasets import (
    USERS,
    ORGANIZATIONS,
    PAYMENT_PLANS,
    EXPECTED_COUNTS,
)

from .safety import (
    MANIFEST_TABLE,
    demo_email,
    require_local_database,
    require_atomic_transaction,
    read_manifest,
    validate_manifest,
)


# ============================================================
# 1. EXPLICIT DELETION ORDER
# ============================================================

# Dependent records must be removed before parent records.

DELETION_ORDER = (
    "LogSet",
    "PersonalRecord",
    "WorkoutLog",
    "ProgramAssignment",
    "ProgramDay",
    "WorkoutExercise",
    "AthleteGroup",
    "Membership",
    "Organization",
    "Payment",
    "PaymentMethod",
    "PaymentPlan",
    "Program",
    "Workout",
    "Exercise",
    "Profile",
    "User",
)


def get_demo_models():

    models = {
        name: apps.get_model("core", name)
        for name in EXPECTED_COUNTS
        if name != "User"
    }

    models["User"] = get_user_model()

    return models


def quote(identifier):
    """Safely quote an SQLite identifier."""

    return '"' + identifier.replace('"', '""') + '"'


def placeholders(values):

    return ", ".join(["%s"] * len(values))


# ============================================================
# 2. VERIFY TRACKED RECORD IDENTITIES
# ============================================================

def verify_record_identities(manifest):

    validate_manifest(manifest)

    models = get_demo_models()

    records = manifest["records"]

    for name, model in models.items():

        expected_ids = set(records[name])

        actual_ids = set(
            model.objects.filter(
                pk__in=expected_ids
            ).values_list("pk", flat=True)
        )

        if actual_ids != expected_ids:

            raise CommandError(
                f"Missing or invalid tracked {name} records. "
                "Cleanup refused."
            )

    # Verify the expected fictional account identities.

    expected_users = {
        (
            username,
            demo_email(username),
            role,
        )
        for username, _, _, role in USERS
    }

    actual_users = set(
        models["User"].objects.filter(
            pk__in=records["User"]
        ).values_list(
            "username",
            "email",
            "profile__role",
        )
    )

    if actual_users != expected_users:

        raise CommandError(
            "Demonstration account identity mismatch. "
            "Cleanup refused."
        )

    # Verify organization names and ownership.

    expected_organizations = {
        (
            definition["name"],
            definition["coach"],
        )
        for definition in ORGANIZATIONS
    }

    actual_organizations = set(
        models["Organization"].objects.filter(
            pk__in=records["Organization"]
        ).values_list(
            "name",
            "owner__username",
        )
    )

    if actual_organizations != expected_organizations:

        raise CommandError(
            "Demonstration organization identity mismatch. "
            "Cleanup refused."
        )

    # Verify standalone payment plan identities.

    expected_plans = {
        definition[0]
        for definition in PAYMENT_PLANS
    }

    actual_plans = set(
        models["PaymentPlan"].objects.filter(
            pk__in=records["PaymentPlan"]
        ).values_list("name", flat=True)
    )

    if actual_plans != expected_plans:

        raise CommandError(
            "Demonstration payment plan identity mismatch. "
            "Cleanup refused."
        )

    # Verify that tracked application records only reference
    # other tracked records through their foreign keys.

    tracked_models = {
        model: set(records[name])
        for name, model in models.items()
    }

    for name, model in models.items():

        queryset = model.objects.filter(
            pk__in=records[name]
        )

        for field in model._meta.concrete_fields:

            if not (field.many_to_one or field.one_to_one):
                continue

            related_model = field.related_model

            if related_model not in tracked_models:
                continue

            referenced_ids = set(
                queryset.values_list(
                    field.attname,
                    flat=True,
                )
            )

            referenced_ids.discard(None)

            if not referenced_ids <= tracked_models[related_model]:

                raise CommandError(
                    f"Tracked {name}.{field.name} references "
                    "an unrelated record. Cleanup refused."
                )

    return models


# ============================================================
# 3. VERIFY MANY-TO-MANY RELATIONSHIPS
# ============================================================

def get_group_relationship_ids(manifest):

    records = manifest["records"]

    group_ids = set(records["AthleteGroup"])
    user_ids = set(records["User"])

    through = AthleteGroup.members.through

    relationships = through.objects.filter(
        Q(athletegroup_id__in=group_ids)
        | Q(user_id__in=user_ids)
    ).values_list(
        "pk",
        "athletegroup_id",
        "user_id",
    )

    approved_ids = []

    for pk, group_id, user_id in relationships:

        if group_id not in group_ids or user_id not in user_ids:

            raise CommandError(
                "A group membership connects demonstration "
                "and unrelated records. Cleanup refused."
            )

        approved_ids.append(pk)

    return through, approved_ids


# ============================================================
# 4. BUILD EXPLICIT DELETION PLAN
# ============================================================

def build_cleanup_plan(manifest):

    require_local_database()
    require_atomic_transaction()

    models = verify_record_identities(manifest)

    through, relationship_ids = (
        get_group_relationship_ids(manifest)
    )

    records = manifest["records"]

    plan = []

    # Remove the approved athlete-group relationship rows first.

    plan.append(
        (
            through._meta.db_table,
            through._meta.pk.column,
            relationship_ids,
        )
    )

    # Remove only explicitly tracked application records.

    for name in DELETION_ORDER:

        model = models[name]

        plan.append(
            (
                model._meta.db_table,
                model._meta.pk.column,
                list(records[name]),
            )
        )

    # The manifest row is removed last.

    plan.append(
        (
            MANIFEST_TABLE,
            "id",
            [1],
        )
    )

    return plan


# ============================================================
# 5. DATABASE INTEGRITY CHECKS
# ============================================================

def verify_database_integrity():

    with connection.cursor() as cursor:

        cursor.execute("PRAGMA foreign_keys")

        if cursor.fetchone()[0] != 1:

            raise CommandError(
                "SQLite foreign key enforcement is disabled."
            )

        cursor.execute("PRAGMA integrity_check")

        if cursor.fetchall() != [("ok",)]:

            raise CommandError(
                "SQLite database integrity check failed."
            )

        cursor.execute("PRAGMA foreign_key_check")

        if cursor.fetchall():

            raise CommandError(
                "Existing foreign key violations detected."
            )


# ============================================================
# 6. PROTECT EXTERNAL DEPENDENCIES
# ============================================================

def verify_external_dependencies(plan):

    require_local_database()
    require_atomic_transaction()

    targets = {
        table.lower(): (pk_column, ids)
        for table, pk_column, ids in plan
    }

    tables = connection.introspection.table_names()

    with connection.cursor() as cursor:

        # Reject unexpected triggers on deletion targets.
        # This prevents unreviewed trigger side effects.

        cursor.execute(
            """
            SELECT name, tbl_name
            FROM sqlite_master
            WHERE type = 'trigger'
            """
        )

        for trigger_name, table_name in cursor.fetchall():

            if table_name.lower() in targets:

                raise CommandError(
                    f"Unexpected database trigger: "
                    f"{trigger_name}. Cleanup refused."
                )

        # Inspect actual SQLite foreign key definitions,
        # including tables outside the core application.

        for table in tables:

            cursor.execute(
                f"PRAGMA foreign_key_list({quote(table)})"
            )

            foreign_keys = cursor.fetchall()

            constraint_counts = Counter(
                row[0] for row in foreign_keys
            )

            for row in foreign_keys:

                constraint_id = row[0]
                parent_table = row[2]
                child_column = row[3]
                parent_column = row[4]

                if parent_table.lower() not in targets:
                    continue

                parent_pk, parent_ids = targets[
                    parent_table.lower()
                ]

                if not parent_ids:
                    continue

                if constraint_counts[constraint_id] != 1:

                    raise CommandError(
                        "Unsupported composite foreign key. "
                        "Cleanup refused."
                    )

                if parent_column not in (None, parent_pk):

                    raise CommandError(
                        "Unsupported foreign key target. "
                        "Cleanup refused."
                    )

                sql = (
                    f"SELECT 1 FROM {quote(table)} "
                    f"WHERE {quote(child_column)} "
                    f"IN ({placeholders(parent_ids)})"
                )

                params = list(parent_ids)

                # References are permitted only when their
                # child records are also approved for deletion.

                if table.lower() in targets:

                    child_pk, child_ids = targets[
                        table.lower()
                    ]

                    if child_ids:

                        sql += (
                            f" AND {quote(child_pk)} "
                            f"NOT IN ({placeholders(child_ids)})"
                        )

                        params.extend(child_ids)

                sql += " LIMIT 1"

                cursor.execute(sql, params)

                if cursor.fetchone() is not None:

                    raise CommandError(
                        f"External dependency detected: "
                        f"{table}.{child_column} references "
                        f"{parent_table}. "
                        "Cleanup refused. No records removed."
                    )


# ============================================================
# 7. PROTECT DJANGO ADMIN HISTORY
# ============================================================

def verify_admin_history(manifest):

    models = get_demo_models()

    for name, model in models.items():

        content_type = ContentType.objects.filter(
            app_label=model._meta.app_label,
            model=model._meta.model_name,
        ).first()

        if content_type is None:
            continue

        object_ids = [
            str(pk)
            for pk in manifest["records"][name]
        ]

        if LogEntry.objects.filter(
            content_type=content_type,
            object_id__in=object_ids,
        ).exists():

            raise CommandError(
                f"Django admin history references "
                f"demonstration {name} records. "
                "Cleanup refused."
            )


# ============================================================
# 8. EXECUTE SAFE CLEANUP
# ============================================================

def clear_demo_records(manifest):

    require_local_database()
    require_atomic_transaction()

    if read_manifest() != manifest:

        raise CommandError(
            "The demonstration manifest has changed."
        )

    verify_database_integrity()

    plan = build_cleanup_plan(manifest)

    verify_external_dependencies(plan)

    verify_admin_history(manifest)

    deleted = {}

    with connection.cursor() as cursor:

        for table, pk_column, ids in plan:

            if not ids:

                deleted[table] = 0
                continue

            # Deliberately delete exact IDs without invoking
            # Django's automatic cascade collector.

            cursor.execute(
                f"DELETE FROM {quote(table)} "
                f"WHERE {quote(pk_column)} "
                f"IN ({placeholders(ids)})",
                ids,
            )

            if cursor.rowcount != len(ids):

                raise CommandError(
                    f"Unexpected deletion count for {table}. "
                    "The transaction will be rolled back."
                )

            deleted[table] = cursor.rowcount

    verify_database_integrity()

    if read_manifest() is not None:

        raise CommandError(
            "Manifest removal verification failed."
        )

    return deleted
