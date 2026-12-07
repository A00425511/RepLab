"""
RepLab demonstration data cleanup command.

Usage:
    python manage.py clear_demo_data --dry-run
    python manage.py clear_demo_data
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from core.demo_data.safety import (
    require_local_database,
    require_available_namespace,
    read_manifest,
)

from core.demo_data.cleanup import (
    clear_demo_records,
)


class Command(BaseCommand):

    help = (
        "Safely remove the tracked RepLab demonstration "
        "dataset from the local development database."
    )

    requires_migrations_checks = True

    def add_arguments(self, parser):

        parser.add_argument(
            "--dry-run",
            action="store_true",
            help=(
                "Validate and simulate cleanup, "
                "then roll back all database changes."
            ),
        )

    def handle(self, *args, **options):

        dry_run = options["dry_run"]

        database_path = require_local_database()

        self.stdout.write("=" * 60)

        self.stdout.write(
            "REPLAB DEMONSTRATION DATA CLEANUP"
        )

        self.stdout.write("=" * 60)

        self.stdout.write(
            f"Database: {database_path}"
        )

        self.stdout.write(
            f"Mode: {'DRY RUN' if dry_run else 'CLEANUP'}"
        )

        manifest = read_manifest()

        if manifest is None:

            # Reject untracked demonstration-like records.

            require_available_namespace()

            self.stdout.write(
                self.style.WARNING(
                    "No tracked demonstration dataset exists."
                )
            )

            self.stdout.write(
                "No records were removed."
            )

            return

        expected_total = sum(
            len(ids)
            for ids in manifest["records"].values()
        )

        self.stdout.write(
            f"Dataset anchor date: {manifest['anchor_date']}"
        )

        self.stdout.write(
            f"Tracked application records: {expected_total}"
        )

        # Require explicit confirmation for permanent deletion.

        if not dry_run:

            self.stdout.write(
                self.style.WARNING(
                    "\nThis operation will permanently remove "
                    "the tracked demonstration dataset."
                )
            )

            try:

                confirmation = input(
                    "Type CLEAR DEMO DATA to continue: "
                )

            except (EOFError, KeyboardInterrupt) as exc:

                raise CommandError(
                    "Cleanup confirmation cancelled."
                ) from exc

            if confirmation != "CLEAR DEMO DATA":

                self.stdout.write(
                    "Cleanup cancelled. No records removed."
                )

                return

        with transaction.atomic():

            deleted = clear_demo_records(manifest)

            self.stdout.write(
                "\nCLEANUP RECORD SUMMARY"
            )

            self.stdout.write("-" * 50)

            for table, count in deleted.items():

                self.stdout.write(
                    f"{table:<42} {count:>5}"
                )

            self.stdout.write("-" * 50)

            self.stdout.write(
                f"Application records: {expected_total}"
            )

            self.stdout.write(
                f"Total affected rows: {sum(deleted.values())}"
            )

            if dry_run:

                transaction.set_rollback(True)

        if dry_run:

            self.stdout.write(
                self.style.SUCCESS(
                    "\nCLEANUP DRY RUN COMPLETED SUCCESSFULLY"
                )
            )

            self.stdout.write(
                "All cleanup changes were rolled back."
            )

            self.stdout.write(
                "No demonstration records were "
                "permanently removed."
            )

        else:

            self.stdout.write(
                self.style.SUCCESS(
                    "\nDEMONSTRATION DATA CLEARED SUCCESSFULLY"
                )
            )

            self.stdout.write(
                f"{expected_total} tracked application "
                "records removed."
            )

        self.stdout.write("=" * 60)
