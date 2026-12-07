"""
RepLab demonstration data automated regression tests.

S1-T10 - Seed Demonstration Data

Run:
    python manage.py test core.test_demo_data --verbosity 2

All data-generating tests require an isolated in-memory
SQLite test database.
"""

from contextlib import ExitStack
from copy import deepcopy
from io import StringIO
from pathlib import Path
from secrets import token_urlsafe
from unittest.mock import patch

from django.apps import apps
from django.contrib.auth import get_user_model
from django.contrib.admin.models import LogEntry, CHANGE
from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection, connections, transaction
from django.test import TestCase, override_settings

from rest_framework.test import APIClient

from core.models import (
    Profile,
    Exercise,
    PersonalRecord,
    Workout,
    WorkoutLog,
    AthleteGroup,
    PaymentPlan,
    Payment,
    Program,
)

from core.demo_data.datasets import EXPECTED_COUNTS

from core.demo_data.safety import (
    MANIFEST_TABLE,
    require_local_database,
    read_manifest,
    validate_manifest,
)


User = get_user_model()


# ============================================================
# 1. REAL DATABASE SAFETY GUARD TESTS
# ============================================================

class DemoDatabaseSafetyTests(TestCase):

    @override_settings(DEBUG=True)
    def test_sd01_reject_postgresql(self):

        with patch.object(
            connections["default"],
            "vendor",
            "postgresql",
        ):

            with self.assertRaises(CommandError):
                require_local_database()

    @override_settings(DEBUG=False)
    def test_sd02_reject_non_development_mode(self):

        with self.assertRaises(CommandError):
            require_local_database()

    @override_settings(DEBUG=True)
    def test_sd03_reject_in_memory_database(self):

        name = str(connection.settings_dict["NAME"])

        self.assertEqual(connection.vendor, "sqlite")

        self.assertTrue(
            name == ":memory:"
            or (
                name.startswith("file:")
                and "mode=memory" in name
            )
        )

        with self.assertRaises(CommandError):
            require_local_database()


# ============================================================
# 2. ISOLATED INTEGRATION TEST CONFIGURATION
# ============================================================

@override_settings(
    ALLOWED_HOSTS=["testserver", "localhost"],
    PASSWORD_HASHERS=[
        "django.contrib.auth.hashers.MD5PasswordHasher"
    ]
)
class DemoDataIntegrationTests(TestCase):

    def setUp(self):

        # ----------------------------------------------------
        # Never bypass the safety guard unless Django is using
        # an isolated in-memory SQLite database.
        # ----------------------------------------------------

        self.assertEqual(
            connection.vendor,
            "sqlite",
            "Demo tests require SQLite.",
        )

        name = str(connection.settings_dict["NAME"])

        self.assertTrue(
            name == ":memory:"
            or (
                name.startswith("file:")
                and "mode=memory" in name
            ),
            "Demo tests must not use a persistent database.",
        )

        # ----------------------------------------------------
        # Replace only the local-path guard during these tests.
        # The real guard is tested separately above.
        # ----------------------------------------------------

        stack = ExitStack()

        self.addCleanup(stack.close)

        guard_modules = (
            "core.demo_data.safety",
            "core.demo_data.seeder",
            "core.demo_data.cleanup",
            "core.management.commands.seed_demo_data",
            "core.management.commands.clear_demo_data",
        )

        for module in guard_modules:

            stack.enter_context(
                patch(
                    f"{module}.require_local_database",
                    return_value=Path(
                        "isolated-test-database"
                    ),
                )
            )

        self.password = token_urlsafe(24) + "Aa9!"

        self.original_user = User.objects.create_user(
            username="original_test_athlete",
            email="original@example.invalid",
            password=self.password,
        )

        self.original_profile = Profile.objects.get(
            user=self.original_user
        )

        self.assertIsNone(read_manifest())

        self.models = [User] + list(
            apps.get_app_config("core").get_models()
        )

    # ========================================================
    # 3. REUSABLE TEST HELPERS
    # ========================================================

    def snapshot(self):

        records = {
            model.__name__: list(
                model.objects.order_by("pk").values()
            )
            for model in self.models
        }

        group_members = list(
            AthleteGroup.members.through.objects
            .order_by("pk").values()
        )

        admin_history = list(
            LogEntry.objects.order_by("pk").values()
        )

        return (
            records,
            group_members,
            admin_history,
            read_manifest(),
        )

    def seed(self):

        output = StringIO()

        with patch(
            "core.management.commands.seed_demo_data"
            ".Command.get_demo_password",
            return_value=self.password,
        ):

            call_command(
                "seed_demo_data",
                stdout=output,
            )

        return output.getvalue()

    def cleanup(self):

        output = StringIO()

        with patch(
            "builtins.input",
            return_value="CLEAR DEMO DATA",
        ):

            call_command(
                "clear_demo_data",
                stdout=output,
            )

        return output.getvalue()

    def assert_complete_dataset(self):

        manifest = read_manifest()

        self.assertIsNotNone(manifest)

        validate_manifest(manifest)

        total = 0

        for model in self.models:

            name = model.__name__

            ids = manifest["records"][name]

            actual = model.objects.filter(
                pk__in=ids
            ).count()

            self.assertEqual(
                actual,
                EXPECTED_COUNTS[name],
                name,
            )

            total += actual

        self.assertEqual(total, 618)

        self.assertEqual(
            AthleteGroup.members.through.objects.count(),
            10,
        )

        with connection.cursor() as cursor:

            cursor.execute("PRAGMA foreign_key_check")

            self.assertEqual(
                cursor.fetchall(),
                [],
            )

    # ========================================================
    # SD-04: SEED DRY RUN
    # ========================================================

    def test_sd04_seed_dry_run_rolls_back(self):

        before = self.snapshot()

        output = StringIO()

        with patch(
            "core.management.commands.seed_demo_data.getpass",
            side_effect=AssertionError(
                "Dry run must not prompt for a password."
            ),
        ):

            call_command(
                "seed_demo_data",
                dry_run=True,
                stdout=output,
            )

        self.assertIn(
            "DRY RUN COMPLETED SUCCESSFULLY",
            output.getvalue(),
        )

        self.assertEqual(before, self.snapshot())

        self.assertIsNone(read_manifest())

        self.assertNotIn(
            MANIFEST_TABLE,
            connection.introspection.table_names(),
        )

    # ========================================================
    # SD-05: COMPLETE DATASET AND API INTEGRATION
    # ========================================================

    def test_sd05_complete_dataset_and_apis(self):

        self.seed()

        self.assert_complete_dataset()

        self.assertEqual(User.objects.count(), 15)

        athlete = User.objects.get(
            username="demo_athlete_01"
        )

        coach = User.objects.get(
            username="demo_coach_01"
        )

        admin = User.objects.get(
            username="demo_admin"
        )

        self.assertEqual(
            athlete.profile.role,
            "athlete",
        )

        self.assertEqual(
            coach.profile.role,
            "coach",
        )

        self.assertEqual(
            admin.profile.role,
            "admin",
        )

        self.assertTrue(
            athlete.check_password(self.password)
        )

        self.assertFalse(admin.is_superuser)
        self.assertFalse(admin.is_staff)

        client = APIClient()

        client.force_authenticate(user=athlete)

        response = client.get(
            "/api/today/",
            HTTP_HOST="localhost",
        )

        self.assertEqual(
            response.status_code,
            200,
            response.content.decode(errors="replace")[:1000],
        )

        sessions = response.json()["sessions"]

        self.assertEqual(len(sessions), 1)

        self.assertIsNotNone(sessions[0]["log"])

        self.assertFalse(
            sessions[0]["log"]["completed"]
        )

        response = client.get(
            "/api/history/",
            HTTP_HOST="localhost",
        )

        self.assertEqual(response.status_code, 200)

        history = response.json()

        self.assertEqual(len(history["logs"]), 3)

        deadlift = next(
            record
            for record in history["records"]
            if record["exercise"] == "Deadlift"
        )

        self.assertEqual(deadlift["weight"], 102.5)

        response = client.get(
            "/api/payment-methods/",
            HTTP_HOST="localhost",
        )

        self.assertEqual(response.status_code, 200)

        body = response.json()

        methods = (
            body["results"]
            if isinstance(body, dict)
            else body
        )

        self.assertEqual(len(methods), 1)

        self.assertEqual(
            methods[0]["id"],
            athlete.payment_methods.get().pk,
        )

    # ========================================================
    # SD-06: SEED IDEMPOTENCY
    # ========================================================

    def test_sd06_seed_idempotency(self):

        self.seed()

        before = self.snapshot()

        output = StringIO()

        with patch(
            "core.management.commands.seed_demo_data"
            ".Command.get_demo_password",
            side_effect=AssertionError(
                "Existing dataset must not prompt."
            ),
        ):

            call_command(
                "seed_demo_data",
                stdout=output,
            )

        self.assertIn(
            "already exists",
            output.getvalue(),
        )

        self.assertEqual(before, self.snapshot())

    # ========================================================
    # SD-07: NAMESPACE COLLISION
    # ========================================================

    def test_sd07_namespace_collision(self):

        User.objects.create_user(
            username="demo_untracked_user",
            password=self.password,
        )

        before = self.snapshot()

        with self.assertRaises(CommandError):
            self.seed()

        self.assertEqual(before, self.snapshot())

        self.assertIsNone(read_manifest())

    # ========================================================
    # SD-08: FAILURE ROLLBACK
    # ========================================================

    def test_sd08_seed_failure_rolls_back(self):

        before = self.snapshot()

        with patch(
            "core.management.commands.seed_demo_data"
            ".seed_payments",
            side_effect=CommandError(
                "Injected payment seeding failure."
            ),
        ):

            with self.assertRaisesMessage(
                CommandError,
                "Injected payment seeding failure",
            ):

                self.seed()

        self.assertEqual(before, self.snapshot())

        self.assertIsNone(read_manifest())

    # ========================================================
    # SD-09: CLEANUP DRY RUN
    # ========================================================

    def test_sd09_cleanup_dry_run_rolls_back(self):

        self.seed()

        before = self.snapshot()

        output = StringIO()

        with patch(
            "builtins.input",
            side_effect=AssertionError(
                "Dry run must not prompt."
            ),
        ):

            call_command(
                "clear_demo_data",
                dry_run=True,
                stdout=output,
            )

        self.assertIn(
            "CLEANUP DRY RUN COMPLETED SUCCESSFULLY",
            output.getvalue(),
        )

        self.assertEqual(before, self.snapshot())

    # ========================================================
    # SD-10: CLEANUP CANCELLATION
    # ========================================================

    def test_sd10_cleanup_cancellation(self):

        self.seed()

        before = self.snapshot()

        output = StringIO()

        with patch(
            "builtins.input",
            return_value="CANCEL",
        ):

            call_command(
                "clear_demo_data",
                stdout=output,
            )

        self.assertIn(
            "Cleanup cancelled",
            output.getvalue(),
        )

        self.assertEqual(before, self.snapshot())

    # ========================================================
    # SD-11: EXTERNAL DEPENDENCY AND IDENTITY PROTECTION
    # ========================================================

    def test_sd11_cleanup_safety(self):

        self.seed()

        baseline = self.snapshot()

        manifest = read_manifest()

        demo_athlete = User.objects.get(
            username="demo_athlete_01"
        )

        demo_exercise = Exercise.objects.get(
            pk=manifest["records"]["Exercise"][0]
        )

        demo_workout = Workout.objects.get(
            pk=manifest["records"]["Workout"][0]
        )

        demo_group = AthleteGroup.objects.get(
            pk=manifest["records"]["AthleteGroup"][0]
        )

        demo_plan = PaymentPlan.objects.get(
            pk=manifest["records"]["PaymentPlan"][0]
        )

        demo_program = Program.objects.get(
            pk=manifest["records"]["Program"][0]
        )

        scenarios = [

            (
                "External personal record",
                lambda: PersonalRecord.objects.create(
                    user=self.original_user,
                    exercise=demo_exercise,
                    weight=55,
                    reps=8,
                ),
                "External dependency detected",
            ),

            (
                "External payment",
                lambda: Payment.objects.create(
                    user=self.original_user,
                    payment_method=None,
                    payment_plan=demo_plan,
                    amount=demo_plan.price,
                    status="pending",
                ),
                "External dependency detected",
            ),

            (
                "Untracked workout",
                lambda: WorkoutLog.objects.create(
                    user=demo_athlete,
                    workout=demo_workout,
                    completed=False,
                ),
                "External dependency detected",
            ),

            (
                "External group member",
                lambda: demo_group.members.add(
                    self.original_user
                ),
                "group membership connects",
            ),

            (
                "Admin history",
                lambda: LogEntry.objects.create(
                    user=self.original_user,
                    content_type=ContentType.objects
                    .get_for_model(Program),
                    object_id=str(demo_program.pk),
                    object_repr="Safety test",
                    action_flag=CHANGE,
                ),
                "Django admin history references",
            ),

            (
                "Changed role",
                lambda: Profile.objects.filter(
                    user=demo_athlete
                ).update(role="coach"),
                "account identity mismatch",
            ),

            (
                "Missing tracked payment",
                lambda: Payment.objects.filter(
                    pk=manifest["records"]["Payment"][0]
                ).delete(),
                "Missing or invalid tracked Payment records",
            ),

        ]

        for description, setup, message in scenarios:

            with self.subTest(scenario=description):

                with transaction.atomic():

                    setup()

                    before = self.snapshot()

                    with self.assertRaisesMessage(
                        CommandError,
                        message,
                    ):

                        call_command(
                            "clear_demo_data",
                            dry_run=True,
                            stdout=StringIO(),
                        )

                    self.assertEqual(
                        before,
                        self.snapshot(),
                    )

                    transaction.set_rollback(True)

                self.assertEqual(
                    baseline,
                    self.snapshot(),
                )

        # Reject malformed manifest counts.

        invalid_manifest = deepcopy(manifest)

        invalid_manifest["records"]["Payment"].pop()

        with self.assertRaises(CommandError):
            validate_manifest(invalid_manifest)

    # ========================================================
    # SD-12: COMPLETE DATASET LIFECYCLE
    # ========================================================

    def test_sd12_cleanup_and_reseed(self):

        self.seed()

        original_user_before = User.objects.values().get(
            pk=self.original_user.pk
        )

        original_profile_before = (
            Profile.objects.values().get(
                user=self.original_user
            )
        )

        independent_plan = PaymentPlan.objects.create(
            name="Independent Test Plan",
            price="19.99",
            duration_days=30,
        )

        independent_payment = Payment.objects.create(
            user=self.original_user,
            payment_method=None,
            payment_plan=independent_plan,
            amount=independent_plan.price,
            status="pending",
        )

        output = self.cleanup()

        self.assertIn(
            "DEMONSTRATION DATA CLEARED SUCCESSFULLY",
            output,
        )

        self.assertIsNone(read_manifest())

        self.assertEqual(User.objects.count(), 1)

        self.assertEqual(
            original_user_before,
            User.objects.values().get(
                pk=self.original_user.pk
            ),
        )

        self.assertEqual(
            original_profile_before,
            Profile.objects.values().get(
                user=self.original_user
            ),
        )

        self.assertTrue(
            PaymentPlan.objects.filter(
                pk=independent_plan.pk
            ).exists()
        )

        self.assertTrue(
            Payment.objects.filter(
                pk=independent_payment.pk
            ).exists()
        )

        # Only the original user, profile, independent
        # payment plan and independent payment remain.

        self.assertEqual(
            sum(
                model.objects.count()
                for model in self.models
            ),
            4,
        )

        self.seed()

        self.assert_complete_dataset()

        self.assertEqual(
            sum(
                model.objects.count()
                for model in self.models
            ),
            622,
        )

    # ========================================================
    # SD-13: CLEANUP WITHOUT MANIFEST
    # ========================================================

    def test_sd13_cleanup_without_manifest(self):

        before = self.snapshot()

        output = StringIO()

        with patch(
            "builtins.input",
            side_effect=AssertionError(
                "Empty cleanup must not prompt."
            ),
        ):

            call_command(
                "clear_demo_data",
                stdout=output,
            )

        self.assertIn(
            "No tracked demonstration dataset exists",
            output.getvalue(),
        )

        self.assertEqual(before, self.snapshot())
