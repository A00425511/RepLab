"""
RepLab demonstration data seeder.

S1-T10 - Seed Demonstration Data

Creates connected fictional records for local development,
functional testing and application demonstrations.
"""

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import CommandError
from django.utils import timezone
from datetime import datetime, time, timedelta


from core.models import (
    Profile,
    Organization,
    Membership,
    AthleteGroup,
    Exercise,
    Workout,
    WorkoutExercise,
    Program,
    ProgramDay,
    ProgramAssignment,
    WorkoutLog,
    LogSet,
    PersonalRecord,
    PaymentPlan,
    PaymentMethod,
    Payment,
)

from .datasets import (
    USERS,
    ORGANIZATIONS,
    EXERCISES,
    PROGRAMS,
    ASSIGNMENTS,
    PAYMENT_PLANS,
)

from .safety import (
    require_local_database,
    require_atomic_transaction,
    require_available_namespace,
    demo_email,
)

from core.coach_athlete_views import sessions_for

# ============================================================
# 1. USER AND PROFILE SEEDING
# ============================================================

def seed_users(tracker, password):
    """
    Create fictional users and assign their application roles.

    Existing users are never updated or reused.
    """

    require_local_database()
    require_atomic_transaction()
    require_available_namespace()

    User = get_user_model()

    users = {}

    # Validate the password for every planned account
    # before creating any records.

    for username, first_name, last_name, role in USERS:

        candidate = User(
            username=username,
            email=demo_email(username),
            first_name=first_name,
            last_name=last_name,
        )

        try:
            validate_password(password, user=candidate)

        except ValidationError as exc:
            raise CommandError(
                f"Invalid demonstration password: "
                f"{'; '.join(exc.messages)}"
            ) from exc

    # Create new users.

    for username, first_name, last_name, role in USERS:

        user = User.objects.create_user(
            username=username,
            email=demo_email(username),
            password=password,
            first_name=first_name,
            last_name=last_name,
            is_active=True,
            is_staff=False,
            is_superuser=False,
        )

        tracker.add(user)

        # The existing Django signal automatically
        # creates a profile when a user is registered.

        try:
            profile = Profile.objects.get(user=user)

        except Profile.DoesNotExist as exc:
            raise CommandError(
                f"Profile provisioning failed for {username}."
            ) from exc

        profile.role = role
        profile.bio = (
            f"Fictional RepLab demonstration "
            f"{role} account."
        )

        profile.full_clean()

        profile.save(
            update_fields=["role", "bio"]
        )

        tracker.add(profile)

        # Clear cached ORM relationships after updating
        # the automatically provisioned profile.
        user.refresh_from_db()

        # Verify that the assigned role is accessible
        # through the refreshed user object.
        if user.profile.role != role:
            raise CommandError(
                f"Role verification failed for {username}. "
                f"Expected: {role}. "
                f"Actual: {user.profile.role}."
            )

        users[username] = user

    return users


# ============================================================
# 2. ORGANIZATION SEEDING
# ============================================================

def seed_organizations(tracker, users):
    """
    Create fictional organizations, memberships
    and athlete groups.
    """

    require_local_database()
    require_atomic_transaction()

    organizations = {}

    for definition in ORGANIZATIONS:

        organization_key = definition["key"]

        coach = users[definition["coach"]]

        if coach.profile.role != "coach":
            raise CommandError(
                "Organization owner must have the coach role."
            )

        organization = Organization(
            name=definition["name"],
            owner=coach,
            subscription_plan=None,
            is_hidden_in_search=False,
        )

        organization.full_clean()
        organization.save(force_insert=True)

        tracker.add(organization)

        organizations[organization_key] = organization

        # ----------------------------------------------------
        # 2.1 Coach membership
        # ----------------------------------------------------

        coach_membership = Membership(
            user=coach,
            organization=organization,
            role_in_org="coach",
            status="active",
            joined_at=timezone.now(),
        )

        coach_membership.full_clean()
        coach_membership.save(force_insert=True)

        tracker.add(coach_membership)

        # ----------------------------------------------------
        # 2.2 Athlete memberships
        # ----------------------------------------------------

        for athlete_username in definition["athletes"]:

            athlete = users[athlete_username]

            if athlete.profile.role != "athlete":
                raise CommandError(
                    f"{athlete_username} is not an athlete."
                )

            membership = Membership(
                user=athlete,
                organization=organization,
                role_in_org="athlete",
                status="active",
                joined_at=timezone.now(),
            )

            membership.full_clean()
            membership.save(force_insert=True)

            tracker.add(membership)

        # ----------------------------------------------------
        # 2.3 Athlete groups
        # ----------------------------------------------------

        for group_definition in definition["groups"]:

            group = AthleteGroup(
                organization=organization,
                name=group_definition["name"],
                sport=definition["sport"],
                gender_category="",
                coach=coach,
            )

            group.full_clean()
            group.save(force_insert=True)

            tracker.add(group)

            members = []

            for username in group_definition["members"]:

                if username not in definition["athletes"]:
                    raise CommandError(
                        f"Invalid organization member: "
                        f"{username}"
                    )

                members.append(users[username])

            group.members.set(members)

    return organizations


# ============================================================
# 3. EXERCISE LIBRARY SEEDING
# ============================================================

def seed_exercises(tracker, users):
    """
    Create the shared fictional exercise library.

    Exercise authorship is distributed across the three
    demonstration coaches.
    """

    require_local_database()
    require_atomic_transaction()

    exercises = {}

    coaches = [
        users["demo_coach_01"],
        users["demo_coach_02"],
        users["demo_coach_03"],
    ]

    for index, definition in enumerate(EXERCISES):

        (
            name,
            muscle_group,
            laterality,
            contraction_type,
            description,
        ) = definition

        coach = coaches[index % len(coaches)]

        if coach.profile.role != "coach":
            raise CommandError(
                "Exercise creator must have the coach role."
            )

        exercise = Exercise(
            name=name,
            muscle_group=muscle_group,
            description=description,
            laterality=laterality,
            contraction_type=contraction_type,
            created_by=coach,
        )

        exercise.full_clean()
        exercise.save(force_insert=True)

        tracker.add(exercise)

        exercises[name] = exercise

    return exercises


# ============================================================
# 4. DEMONSTRATION WORKOUT CONFIGURATION
# ============================================================

BODYWEIGHT_EXERCISES = {
    "Push-Up",
    "Pull-Up",
    "Plank",
    "Side Plank",
    "Hanging Leg Raise",
}

TARGET_WEIGHTS = {
    "Bench Press": 60.0,
    "Incline Dumbbell Press": 20.0,
    "Cable Fly": 15.0,
    "Chest Press": 45.0,

    "Deadlift": 100.0,
    "Lat Pulldown": 45.0,
    "Barbell Row": 50.0,
    "Seated Cable Row": 40.0,

    "Back Squat": 80.0,
    "Leg Press": 120.0,
    "Romanian Deadlift": 60.0,
    "Walking Lunge": 15.0,
    "Leg Curl": 30.0,

    "Overhead Press": 35.0,
    "Lateral Raise": 8.0,
    "Front Raise": 8.0,
    "Face Pull": 20.0,
    "Reverse Fly": 10.0,

    "Bicep Curl": 12.0,
    "Hammer Curl": 12.0,
    "Triceps Pushdown": 20.0,
    "Skull Crusher": 20.0,
    "Triceps Extension": 10.0,

    "Russian Twist": 5.0,
    "Cable Crunch": 25.0,
}

COMPOUND_EXERCISES = {
    "Bench Press",
    "Deadlift",
    "Back Squat",
    "Leg Press",
    "Romanian Deadlift",
    "Overhead Press",
    "Barbell Row",
}


def get_workout_prescription(exercise, program_key):
    """
    Return fictional workout parameters.

    These values are for software demonstration only,
    not personalized exercise recommendations.
    """

    is_conditioning = "conditioning" in program_key

    sets = 3

    if exercise.name in COMPOUND_EXERCISES:

        reps = 12 if is_conditioning else 6
        rest_seconds = 60 if is_conditioning else 120

    else:

        reps = 15 if is_conditioning else 10
        rest_seconds = 45 if is_conditioning else 60

    if exercise.name in BODYWEIGHT_EXERCISES:

        target_weight = None

        notes = (
            "Bodyweight exercise. "
            "Demonstration training parameters."
        )

    else:

        target_weight = TARGET_WEIGHTS[exercise.name]

        if is_conditioning:
            target_weight = round(target_weight * 0.75, 2)

        notes = (
            "Maintain controlled movement "
            "and consistent technique."
        )

    if exercise.contraction_type == "isometric":

        reps = 1
        rest_seconds = 45

        notes = (
            "Static hold for 30 seconds. "
            "Each repetition represents one hold."
        )

    return {
        "sets": sets,
        "reps": reps,
        "target_weight": target_weight,
        "rest_seconds": rest_seconds,
        "notes": notes,
    }


# ============================================================
# 5. WORKOUT SEEDING
# ============================================================

def seed_workouts(tracker, organizations, exercises):
    """
    Create three workouts for each of the six planned programs.

    Each workout contains five ordered exercises.

    Returns a dictionary mapping program keys to their
    corresponding workout objects.
    """

    require_local_database()
    require_atomic_transaction()

    workouts = {}

    for definition in PROGRAMS:

        program_key = definition["key"]

        organization = organizations[
            definition["organization"]
        ]

        coach = organization.owner

        if coach.profile.role != "coach":
            raise CommandError(
                "Workout creator must have the coach role."
            )

        workouts[program_key] = []

        for day_number, workout_definition in enumerate(
            definition["workouts"],
            start=1,
        ):

            workout_name, exercise_names = workout_definition

            workout = Workout(
                name=workout_name,
                description=(
                    f"Day {day_number} of "
                    f"{definition['name']}. "
                    f"Demonstration workout for "
                    f"{organization.name}."
                ),
                created_by=coach,
            )

            workout.full_clean()
            workout.save(force_insert=True)

            tracker.add(workout)

            workouts[program_key].append(workout)

            # Create ordered workout exercise records.

            for position, exercise_name in enumerate(
                exercise_names
            ):

                if exercise_name not in exercises:
                    raise CommandError(
                        f"Unknown exercise: {exercise_name}"
                    )

                exercise = exercises[exercise_name]

                prescription = get_workout_prescription(
                    exercise,
                    program_key,
                )

                workout_exercise = WorkoutExercise(
                    workout=workout,
                    exercise=exercise,
                    order=position,
                    **prescription,
                )

                workout_exercise.full_clean()
                workout_exercise.save(force_insert=True)

                tracker.add(workout_exercise)

    return workouts


# ============================================================
# 6. PROGRAM AND PROGRAM DAY SEEDING
# ============================================================

def seed_programs(tracker, organizations, workouts):
    """
    Create six training programs and eighteen program days.

    Each program belongs to a demonstration coach and
    contains three previously created workouts.
    """

    require_local_database()
    require_atomic_transaction()

    programs = {}

    for definition in PROGRAMS:

        program_key = definition["key"]

        organization = organizations[
            definition["organization"]
        ]

        coach = organization.owner

        if coach.profile.role != "coach":
            raise CommandError(
                "Program creator must have the coach role."
            )

        program_workouts = workouts[program_key]

        if len(program_workouts) != 3:
            raise CommandError(
                f"Invalid workout count for {program_key}."
            )

        program = Program(
            name=definition["name"],
            description=definition["description"],
            created_by=coach,
        )

        program.full_clean()
        program.save(force_insert=True)

        tracker.add(program)

        programs[program_key] = program

        for position, workout in enumerate(program_workouts):

            if workout.created_by_id != coach.pk:
                raise CommandError(
                    "Workout and program ownership mismatch."
                )

            program_day = ProgramDay(
                program=program,
                workout=workout,
                day_number=position + 1,
                order=position,
            )

            program_day.full_clean()
            program_day.save(force_insert=True)

            tracker.add(program_day)

    return programs


# ============================================================
# 7. PROGRAM ASSIGNMENT SEEDING
# ============================================================

def seed_assignments(
    tracker,
    users,
    organizations,
    programs,
    anchor_date,
):
    """
    Assign training programs to ten fictional athletes.

    Dates are relative to the original seed date.
    Assignments remain inside the athlete's organization.
    """

    require_local_database()
    require_atomic_transaction()

    assignments = {}

    program_organizations = {
        definition["key"]: definition["organization"]
        for definition in PROGRAMS
    }

    for index, definition in enumerate(ASSIGNMENTS):

        athlete_username, program_key = definition

        athlete = users[athlete_username]

        program = programs[program_key]

        organization_key = program_organizations[
            program_key
        ]

        organization = organizations[
            organization_key
        ]

        coach = organization.owner

        # ----------------------------------------------------
        # 7.1 Validate roles and ownership
        # ----------------------------------------------------

        if athlete.profile.role != "athlete":
            raise CommandError(
                f"{athlete_username} is not an athlete."
            )

        if coach.profile.role != "coach":
            raise CommandError(
                "Program assigner must have the coach role."
            )

        if program.created_by_id != coach.pk:
            raise CommandError(
                "Program does not belong to the coach."
            )

        # ----------------------------------------------------
        # 7.2 Validate organization membership
        # ----------------------------------------------------

        if not Membership.objects.filter(
            user=athlete,
            organization=organization,
            role_in_org="athlete",
            status="active",
        ).exists():

            raise CommandError(
                f"{athlete_username} is not an active "
                f"member of {organization.name}."
            )

        # ----------------------------------------------------
        # 7.3 Generate relative scheduling dates
        # ----------------------------------------------------

        if index < 4:

            # First four athletes:
            # two historical sessions and one today.
            start_date = anchor_date - timedelta(days=2)

        else:

            # Remaining six athletes:
            # one historical, one today and one upcoming.
            start_date = anchor_date - timedelta(days=1)

        last_day = (
            program.days.order_by("-day_number")
            .first()
        )

        if last_day is None:
            raise CommandError(
                "Cannot assign an empty program."
            )

        end_date = start_date + timedelta(
            days=last_day.day_number - 1
        )

        if end_date < start_date:
            raise CommandError(
                "Invalid assignment date range."
            )

        # ----------------------------------------------------
        # 7.4 Create program assignment
        # ----------------------------------------------------

        assignment = ProgramAssignment(
            program=program,
            athlete=athlete,
            assigned_by=coach,
            start_date=start_date,
            end_date=end_date,
        )

        assignment.full_clean()
        assignment.save(force_insert=True)

        tracker.add(assignment)

        assignments[athlete_username] = assignment

    return assignments


# ============================================================
# 8. WORKOUT LOG CONFIGURATION
# ============================================================

def get_demo_session_state(
    athlete_index,
    session_date,
    assignment,
    anchor_date,
):
    """
    Determine which demonstration sessions have logs.

    Returns:
        completed: completed historical workout
        incomplete: started but unfinished workout
        None: no workout log
    """

    if session_date > anchor_date:
        return None

    if session_date == anchor_date:

        if athlete_index < 8:
            return "incomplete"

        return None

    if session_date == assignment.start_date:

        if athlete_index < 8:
            return "completed"

        return "incomplete"

    if athlete_index in (0, 2):
        return "incomplete"

    return None


# ============================================================
# 9. WORKOUT LOGS AND PERSONAL RECORDS
# ============================================================

def seed_workout_history(
    tracker,
    assignments,
    anchor_date,
):
    """
    Generate workout history, logged sets and personal records.

    Personal records are generated by the existing LogSet
    post_save signal, not created independently.
    """

    require_local_database()
    require_atomic_transaction()

    if anchor_date > timezone.localdate():
        raise CommandError(
            "The demonstration anchor date cannot be in the future."
        )

    logs = []

    for athlete_index, definition in enumerate(ASSIGNMENTS):

        athlete_username, _ = definition

        assignment = assignments[athlete_username]

        athlete = assignment.athlete

        if athlete.profile.role != "athlete":
            raise CommandError(
                "Workout logs require an athlete account."
            )

        # Process sessions chronologically so that personal
        # record improvements occur in the correct order.

        sessions = sorted(
            sessions_for(assignment),
            key=lambda session: (
                session[0],
                session[1].order,
            ),
        )

        for session_date, program_day in sessions:

            state = get_demo_session_state(
                athlete_index,
                session_date,
                assignment,
                anchor_date,
            )

            if state is None:
                continue

            workout = program_day.workout

            is_completed = state == "completed"

            # ------------------------------------------------
            # 9.1 Workout log timestamps
            # ------------------------------------------------

            if session_date == timezone.localdate():

                started_at = timezone.now()

            else:

                started_at = timezone.make_aware(
                    datetime.combine(
                        session_date,
                        time(9, 0),
                    )
                )

            completed_at = (
                started_at + timedelta(minutes=45)
                if is_completed
                else None
            )

            log = WorkoutLog(
                user=athlete,
                workout=workout,
                completed=is_completed,
                notes=(
                    "Completed demonstration workout."
                    if is_completed
                    else "Started demonstration workout."
                ),
                started_at=started_at,
                completed_at=completed_at,
            )

            # WorkoutLog.date uses auto_now_add.
            # Saving initially assigns today's date.
            log.date = session_date

            log.full_clean()
            log.save(force_insert=True)

            # Explicitly set the historical session date.
            WorkoutLog.objects.filter(
                pk=log.pk
            ).update(
                date=session_date
            )

            log.refresh_from_db()

            tracker.add(log)
            logs.append(log)

            # ------------------------------------------------
            # 9.2 Generate workout sets
            # ------------------------------------------------

            workout_exercises = list(
                WorkoutExercise.objects.filter(
                    workout=workout
                ).select_related(
                    "exercise"
                ).order_by(
                    "order",
                    "id",
                )
            )

            if len(workout_exercises) != 5:
                raise CommandError(
                    "Expected five exercises per workout."
                )

            for exercise_index, item in enumerate(
                workout_exercises
            ):

                for set_number in range(
                    1,
                    item.sets + 1,
                ):

                    set_completed = is_completed

                    # Incomplete workouts contain at least
                    # one completed set for demonstration.

                    if (
                        not is_completed
                        and exercise_index == 0
                        and set_number == 1
                    ):
                        set_completed = True

                    # Athlete 01 demonstrates a personal
                    # record improvement during today's workout.

                    improvement = (
                        athlete_index == 0
                        and session_date == anchor_date
                        and exercise_index == 0
                        and set_number == 2
                    )

                    if improvement:
                        set_completed = True

                    weight = item.target_weight

                    if improvement:

                        if weight is None:
                            raise CommandError(
                                "PR improvement requires "
                                "a weighted exercise."
                            )

                        weight += 2.5

                    if not set_completed:
                        weight = None

                    log_set = LogSet(
                        workout_log=log,
                        workout_exercise=item,
                        set_number=set_number,
                        reps=item.reps,
                        weight=weight,
                        completed=set_completed,
                    )

                    log_set.full_clean()

                    # Saving individually is intentional:
                    # bulk_create would bypass post_save.
                    log_set.save(force_insert=True)

                    tracker.add(log_set)

            # ------------------------------------------------
            # 9.3 Track automatically generated PR records
            # ------------------------------------------------

            new_records = list(
                PersonalRecord.objects.filter(
                    user=athlete
                ).exclude(
                    pk__in=tracker.records["PersonalRecord"]
                ).order_by("pk")
            )

            for record in new_records:

                # PersonalRecord.date also uses auto_now_add.
                # Align its date with the historical session.

                PersonalRecord.objects.filter(
                    pk=record.pk
                ).update(
                    date=session_date
                )

                record.refresh_from_db()

                tracker.add(record)

    # --------------------------------------------------------
    # 9.4 Validate generated record counts
    # --------------------------------------------------------

    counts = tracker.counts()

    expected = {
        "WorkoutLog": 20,
        "LogSet": 300,
        "PersonalRecord": 50,
    }

    for model_name, expected_count in expected.items():

        actual_count = counts[model_name]

        if actual_count != expected_count:
            raise CommandError(
                f"Unexpected {model_name} count. "
                f"Expected: {expected_count}. "
                f"Actual: {actual_count}."
            )

    return logs


# ============================================================
# 10. SUBSCRIPTION PLAN SEEDING
# ============================================================

def seed_payment_plans(tracker, organizations):
    """
    Create six fictional subscription plans and associate
    demonstration organizations with selected plans.
    """

    require_local_database()
    require_atomic_transaction()

    plans = {}

    for name, price, duration_days in PAYMENT_PLANS:

        if price <= 0:
            raise CommandError(
                f"Invalid payment plan price: {name}"
            )

        if duration_days <= 0:
            raise CommandError(
                f"Invalid payment plan duration: {name}"
            )

        if PaymentPlan.objects.filter(
            name__iexact=name
        ).exists():

            raise CommandError(
                f"Payment plan already exists: {name}"
            )

        plan = PaymentPlan(
            name=name,
            price=price,
            duration_days=duration_days,
        )

        plan.full_clean()
        plan.save(force_insert=True)

        tracker.add(plan)

        plans[name] = plan

    # --------------------------------------------------------
    # 10.1 Organization subscription relationships
    # --------------------------------------------------------

    organization_plans = {
        "atlantic": "Demo Athlete Monthly",
        "halifax": "Demo Performance Monthly",
        "maritime": "Demo Quarterly Training",
    }

    for organization_key, plan_name in (
        organization_plans.items()
    ):

        organization = organizations[
            organization_key
        ]

        # Never modify an organization that was not
        # created by the current demonstration operation.

        if organization.pk not in (
            tracker.records["Organization"]
        ):
            raise CommandError(
                "Cannot modify a non-demo organization."
            )

        organization.subscription_plan = plans[
            plan_name
        ]

        organization.full_clean()

        organization.save(
            update_fields=["subscription_plan"]
        )

    return plans


# ============================================================
# 11. FICTIONAL PAYMENT CONFIGURATION
# ============================================================

DEMO_CARD_TYPES = (
    "visa",
    "mastercard",
    "amex",
)

DEMO_PAYMENT_STATUSES = (
    "completed",
    "completed",
    "completed",
    "completed",
    "completed",
    "completed",
    "pending",
    "pending",
    "failed",
    "failed",
)


# ============================================================
# 12. PAYMENT METHOD AND TRANSACTION SEEDING
# ============================================================

def seed_payments(
    tracker,
    users,
    plans,
    anchor_date,
):
    """
    Create ten fictional payment methods and ten
    simulated payment transactions.

    No real payment provider is contacted.
    No full card numbers or CVVs are stored.
    """

    require_local_database()
    require_atomic_transaction()

    payment_methods = {}
    payments = {}

    plan_names = [
        definition[0]
        for definition in PAYMENT_PLANS
    ]

    for index, definition in enumerate(ASSIGNMENTS):

        athlete_username, _ = definition

        athlete = users[athlete_username]

        if athlete.pk not in tracker.records["User"]:
            raise CommandError(
                "Payments require a tracked demo user."
            )

        if athlete.profile.role != "athlete":
            raise CommandError(
                "Payment owner must have the athlete role."
            )

        # ----------------------------------------------------
        # 12.1 Generate fictional payment method
        # ----------------------------------------------------

        card_type = DEMO_CARD_TYPES[
            index % len(DEMO_CARD_TYPES)
        ]

        # Synthetic identifiers only.
        # Examples: 0001, 0002, 0003.

        last_four = f"{index + 1:04d}"

        payment_method = PaymentMethod(
            user=athlete,
            card_type=card_type,
            last_four=last_four,
            expiry_month=12,
            expiry_year=anchor_date.year + 2,
            cardholder_name=athlete.get_full_name(),
        )

        payment_method.full_clean()
        payment_method.save(force_insert=True)

        tracker.add(payment_method)

        payment_methods[athlete_username] = (
            payment_method
        )

        # ----------------------------------------------------
        # 12.2 Select subscription plan
        # ----------------------------------------------------

        plan_name = plan_names[
            index % len(plan_names)
        ]

        plan = plans[plan_name]

        if plan.pk not in tracker.records["PaymentPlan"]:
            raise CommandError(
                "Payment requires a tracked demo plan."
            )

        # ----------------------------------------------------
        # 12.3 Create simulated transaction
        # ----------------------------------------------------

        payment = Payment(
            user=athlete,
            payment_method=payment_method,
            payment_plan=plan,
            amount=plan.price,
            status=DEMO_PAYMENT_STATUSES[index],
        )

        if payment.payment_method.user_id != athlete.pk:
            raise CommandError(
                "Payment method ownership mismatch."
            )

        if payment.amount != plan.price:
            raise CommandError(
                "Payment amount does not match plan price."
            )

        payment.full_clean()
        payment.save(force_insert=True)

        tracker.add(payment)

        payments[athlete_username] = payment

    # --------------------------------------------------------
    # 12.4 Verify generated counts
    # --------------------------------------------------------

    expected = {
        "PaymentPlan": 6,
        "PaymentMethod": 10,
        "Payment": 10,
    }

    counts = tracker.counts()

    for model_name, expected_count in expected.items():

        if counts[model_name] != expected_count:

            raise CommandError(
                f"Unexpected {model_name} count. "
                f"Expected: {expected_count}. "
                f"Actual: {counts[model_name]}."
            )

    return payment_methods, payments
