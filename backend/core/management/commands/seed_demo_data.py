"""
RepLab demonstration data management command.

S1-T10 - Seed Demonstration Data

Usage:
    python manage.py seed_demo_data
    python manage.py seed_demo_data --dry-run
"""

import warnings

from getpass import getpass, GetPassWarning
from secrets import token_urlsafe

from django.apps import apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from core.demo_data.datasets import (
    USERS,
    EXPECTED_COUNTS,
    DATASET_VERSION,
)

from core.demo_data.safety import (
    RecordTracker,
    require_local_database,
    require_available_namespace,
    read_manifest,
    save_manifest,
    demo_email,
)

from core.demo_data.seeder import (
    seed_users,
    seed_organizations,
    seed_exercises,
    seed_workouts,
    seed_programs,
    seed_assignments,
    seed_workout_history,
    seed_payment_plans,
    seed_payments,
)


class Command(BaseCommand):

    help = (
        "Create the RepLab fictional demonstration dataset "
        "in the local development SQLite database."
    )

    requires_migrations_checks = True

    # ========================================================
    # 1. COMMAND ARGUMENTS
    # ========================================================

    def add_arguments(self, parser):

        parser.add_argument(
            "--dry-run",
            action="store_true",
            help=(
                "Generate and validate all demonstration "
                "records, then roll back the transaction."
            ),
        )

    # ========================================================
    # 2. SECURE PASSWORD INPUT
    # ========================================================

    def get_demo_password(self, dry_run):

        if dry_run:
            return token_urlsafe(24) + "Aa9!"

        self.stdout.write(
            "\nChoose a password for the demonstration accounts."
        )

        self.stdout.write(
            "Do not use your personal or production password."
        )

        try:

            with warnings.catch_warnings():

                warnings.simplefilter(
                    "error",
                    GetPassWarning,
                )

                password = getpass(
                    "Demonstration password: "
                )

                confirmation = getpass(
                    "Confirm password: "
                )

        except (EOFError, KeyboardInterrupt, GetPassWarning) as exc:

            raise CommandError(
                "Secure password input was cancelled "
                "or is unavailable."
            ) from exc

        if not password:
            raise CommandError(
                "Password cannot be empty."
            )

        if password != confirmation:
            raise CommandError(
                "Passwords do not match."
            )

        return password

    # ========================================================
    # 3. EXISTING MANIFEST VERIFICATION
    # ========================================================

    def verify_existing_manifest(self, manifest):

        User = get_user_model()

        for model_name, ids in manifest["records"].items():

            model = (
                User
                if model_name == "User"
                else apps.get_model("core", model_name)
            )

            existing_ids = set(
                model.objects.filter(
                    pk__in=ids
                ).values_list(
                    "pk",
                    flat=True,
                )
            )

            missing_ids = set(ids) - existing_ids

            if missing_ids:

                raise CommandError(
                    f"Existing demonstration dataset is incomplete. "
                    f"Missing {model_name} IDs: "
                    f"{sorted(missing_ids)}. "
                    "No records were modified."
                )

        expected_users = {
            (username, demo_email(username))
            for username, _, _, _ in USERS
        }

        actual_users = set(
            User.objects.filter(
                pk__in=manifest["records"]["User"]
            ).values_list(
                "username",
                "email",
            )
        )

        if actual_users != expected_users:

            raise CommandError(
                "Demonstration account identities do not "
                "match the expected dataset. "
                "No records were modified."
            )

    # ========================================================
    # 4. PROGRESS REPORTING
    # ========================================================

    def report_stage(self, stage, description, tracker):

        total = sum(
            tracker.counts().values()
        )

        target = sum(
            EXPECTED_COUNTS.values()
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"[{stage}/5] {description} "
                f"({total}/{target} records)"
            )
        )

    def print_summary(self, tracker, anchor_date):

        self.stdout.write(
            "\nDEMONSTRATION DATASET SUMMARY"
        )

        self.stdout.write("-" * 45)

        self.stdout.write(
            f"Dataset version: {DATASET_VERSION}"
        )

        self.stdout.write(
            f"Anchor date: {anchor_date}"
        )

        self.stdout.write("-" * 45)

        for model, count in tracker.counts().items():

            self.stdout.write(
                f"{model:<25} {count:>5}"
            )

        self.stdout.write("-" * 45)

        self.stdout.write(
            f"TOTAL RECORDS: "
            f"{sum(tracker.counts().values())}"
        )

        self.stdout.write("-" * 45)

    # ========================================================
    # 5. MAIN COMMAND
    # ========================================================

    def handle(self, *args, **options):

        dry_run = options["dry_run"]

        database_path = require_local_database()

        self.stdout.write("=" * 60)
        self.stdout.write(
            "REPLAB DEMONSTRATION DATA SEEDER"
        )
        self.stdout.write("=" * 60)

        self.stdout.write(
            f"Database: {database_path}"
        )

        self.stdout.write(
            f"Mode: {'DRY RUN' if dry_run else 'SEED'}"
        )

        # ----------------------------------------------------
        # 5.1 Prevent duplicate generation
        # ----------------------------------------------------

        manifest = read_manifest()

        if manifest is not None:

            self.verify_existing_manifest(manifest)

            self.stdout.write(
                self.style.WARNING(
                    "A demonstration dataset already exists."
                )
            )

            self.stdout.write(
                f"Original anchor date: "
                f"{manifest['anchor_date']}"
            )

            self.stdout.write(
                "All tracked record IDs exist and "
                "account identities match."
            )

            self.stdout.write(
                "No new records were created."
            )

            return

        require_available_namespace()

        # ----------------------------------------------------
        # 5.2 Initialize seed operation
        # ----------------------------------------------------

        password = self.get_demo_password(dry_run)

        tracker = RecordTracker()

        anchor_date = timezone.localdate()

        self.stdout.write(
            f"Anchor date: {anchor_date}"
        )

        self.stdout.write(
            "\nGenerating demonstration records...\n"
        )

        # ----------------------------------------------------
        # 5.3 Atomic seed transaction
        # ----------------------------------------------------

        with transaction.atomic():

            # Recheck before making database changes.

            if read_manifest() is not None:

                raise CommandError(
                    "A demonstration dataset was created "
                    "by another operation."
                )

            require_available_namespace()

            # Stage 1: Users and organizations

            users = seed_users(
                tracker,
                password,
            )

            organizations = seed_organizations(
                tracker,
                users,
            )

            self.report_stage(
                1,
                "Users and organizations generated",
                tracker,
            )

            # Stage 2: Exercises and workouts

            exercises = seed_exercises(
                tracker,
                users,
            )

            workouts = seed_workouts(
                tracker,
                organizations,
                exercises,
            )

            self.report_stage(
                2,
                "Exercises and workouts generated",
                tracker,
            )

            # Stage 3: Programs and assignments

            programs = seed_programs(
                tracker,
                organizations,
                workouts,
            )

            assignments = seed_assignments(
                tracker,
                users,
                organizations,
                programs,
                anchor_date,
            )

            self.report_stage(
                3,
                "Programs and assignments generated",
                tracker,
            )

            # Stage 4: Workout history

            seed_workout_history(
                tracker,
                assignments,
                anchor_date,
            )

            self.report_stage(
                4,
                "Workout logs and personal records generated",
                tracker,
            )

            # Stage 5: Payment data

            plans = seed_payment_plans(
                tracker,
                organizations,
            )

            seed_payments(
                tracker,
                users,
                plans,
                anchor_date,
            )

            self.report_stage(
                5,
                "Fictional payment data generated",
                tracker,
            )

            # ------------------------------------------------
            # 5.4 Verify and store the manifest
            # ------------------------------------------------

            tracker.verify_counts()

            manifest = save_manifest(
                tracker,
                anchor_date,
            )

            if read_manifest() != manifest:

                raise CommandError(
                    "Manifest verification failed."
                )

            self.verify_existing_manifest(manifest)

            self.print_summary(
                tracker,
                anchor_date,
            )

            if dry_run:

                transaction.set_rollback(True)

        # ----------------------------------------------------
        # 5.5 Final execution result
        # ----------------------------------------------------

        if dry_run:

            if read_manifest() is not None:

                raise CommandError(
                    "Dry-run manifest was not rolled back."
                )

            self.stdout.write(
                self.style.SUCCESS(
                    "\nDRY RUN COMPLETED SUCCESSFULLY"
                )
            )

            self.stdout.write(
                "All 618 generated records and the "
                "manifest were rolled back."
            )

            self.stdout.write(
                "No demonstration records were persisted."
            )

        else:

            self.stdout.write(
                self.style.SUCCESS(
                    "\nDEMONSTRATION DATA SEEDED SUCCESSFULLY"
                )
            )

            self.stdout.write(
                "All 618 demonstration records "
                "have been committed."
            )

            self.stdout.write(
                "\nDEMONSTRATION LOGIN ACCOUNTS"
            )

            self.stdout.write(
                "Administrator: demo_admin"
            )

            self.stdout.write(
                "Coach:         demo_coach_01"
            )

            self.stdout.write(
                "Athlete:       demo_athlete_01"
            )

            self.stdout.write(
                "Password: The password you entered."
            )

        self.stdout.write("=" * 60)
