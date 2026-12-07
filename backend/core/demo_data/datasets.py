"""
RepLab deterministic demonstration dataset.

S1-T10 - Seed Demonstration Data

All identities, organizations, prices and financial records
are fictional and intended for development and demonstration.
"""

from decimal import Decimal


DEMO_PREFIX = "demo_"
DATASET_VERSION = 1


# ============================================================
# 1. USER ACCOUNTS
# ============================================================

# username, first_name, last_name, role

USERS = (
    ("demo_admin", "Alex", "Morgan", "admin"),

    ("demo_coach_01", "Daniel", "Brooks", "coach"),
    ("demo_coach_02", "Sarah", "Mitchell", "coach"),
    ("demo_coach_03", "James", "Wilson", "coach"),

    ("demo_athlete_01", "Liam", "Anderson", "athlete"),
    ("demo_athlete_02", "Emma", "Taylor", "athlete"),
    ("demo_athlete_03", "Noah", "Thomas", "athlete"),
    ("demo_athlete_04", "Olivia", "Martin", "athlete"),
    ("demo_athlete_05", "Lucas", "White", "athlete"),
    ("demo_athlete_06", "Sophia", "Clark", "athlete"),
    ("demo_athlete_07", "Ethan", "Lewis", "athlete"),
    ("demo_athlete_08", "Mia", "Walker", "athlete"),
    ("demo_athlete_09", "Benjamin", "Hall", "athlete"),
    ("demo_athlete_10", "Charlotte", "Young", "athlete"),
)


# ============================================================
# 2. ORGANIZATIONS AND ATHLETE GROUPS
# ============================================================

ORGANIZATIONS = (
    {
        "key": "atlantic",
        "name": "Demo Atlantic Strength Academy",
        "coach": "demo_coach_01",
        "sport": "Basketball",
        "athletes": (
            "demo_athlete_01",
            "demo_athlete_02",
            "demo_athlete_03",
            "demo_athlete_04",
        ),
        "groups": (
            {
                "name": "Performance Squad",
                "members": (
                    "demo_athlete_01",
                    "demo_athlete_02",
                ),
            },
            {
                "name": "Development Squad",
                "members": (
                    "demo_athlete_03",
                    "demo_athlete_04",
                ),
            },
        ),
    },
    {
        "key": "halifax",
        "name": "Demo Halifax Performance Centre",
        "coach": "demo_coach_02",
        "sport": "Volleyball",
        "athletes": (
            "demo_athlete_05",
            "demo_athlete_06",
            "demo_athlete_07",
        ),
        "groups": (
            {
                "name": "Competitive Squad",
                "members": (
                    "demo_athlete_05",
                    "demo_athlete_06",
                ),
            },
            {
                "name": "Foundation Squad",
                "members": ("demo_athlete_07",),
            },
        ),
    },
    {
        "key": "maritime",
        "name": "Demo Maritime Athletics Club",
        "coach": "demo_coach_03",
        "sport": "Football",
        "athletes": (
            "demo_athlete_08",
            "demo_athlete_09",
            "demo_athlete_10",
        ),
        "groups": (
            {
                "name": "Senior Squad",
                "members": (
                    "demo_athlete_08",
                    "demo_athlete_09",
                ),
            },
            {
                "name": "Junior Squad",
                "members": ("demo_athlete_10",),
            },
        ),
    },
)


# ============================================================
# 3. EXERCISE LIBRARY
# ============================================================

# name, muscle_group, laterality, contraction_type, description

EXERCISES = (
    # Chest
    (
        "Bench Press", "Chest", "bilateral", "concentric",
        "Barbell pressing exercise for upper body strength."
    ),
    (
        "Incline Dumbbell Press", "Chest", "bilateral", "concentric",
        "Inclined pressing movement targeting the upper chest."
    ),
    (
        "Push-Up", "Chest", "bilateral", "concentric",
        "Bodyweight pressing exercise for chest and triceps."
    ),
    (
        "Cable Fly", "Chest", "bilateral", "concentric",
        "Controlled chest isolation movement using cables."
    ),
    (
        "Chest Press", "Chest", "bilateral", "concentric",
        "Machine-based horizontal pressing exercise."
    ),

    # Back
    (
        "Deadlift", "Back", "bilateral", "concentric",
        "Compound lifting exercise for posterior-chain strength."
    ),
    (
        "Pull-Up", "Back", "bilateral", "concentric",
        "Bodyweight vertical pulling exercise."
    ),
    (
        "Lat Pulldown", "Back", "bilateral", "concentric",
        "Cable-based vertical pulling movement."
    ),
    (
        "Barbell Row", "Back", "bilateral", "concentric",
        "Horizontal pulling exercise for back strength."
    ),
    (
        "Seated Cable Row", "Back", "bilateral", "concentric",
        "Seated horizontal pulling exercise."
    ),

    # Legs
    (
        "Back Squat", "Legs", "bilateral", "concentric",
        "Compound lower-body strength exercise."
    ),
    (
        "Leg Press", "Legs", "bilateral", "concentric",
        "Machine-based lower-body pressing exercise."
    ),
    (
        "Romanian Deadlift", "Legs", "bilateral", "eccentric",
        "Hip-hinge movement emphasizing controlled lowering."
    ),
    (
        "Walking Lunge", "Legs", "unilateral", "concentric",
        "Alternating single-leg strength and stability exercise."
    ),
    (
        "Leg Curl", "Legs", "bilateral", "concentric",
        "Isolation exercise targeting the hamstrings."
    ),

    # Shoulders
    (
        "Overhead Press", "Shoulders", "bilateral", "concentric",
        "Vertical pressing movement for shoulder strength."
    ),
    (
        "Lateral Raise", "Shoulders", "bilateral", "concentric",
        "Shoulder isolation exercise targeting lateral deltoids."
    ),
    (
        "Front Raise", "Shoulders", "bilateral", "concentric",
        "Controlled shoulder flexion exercise."
    ),
    (
        "Face Pull", "Shoulders", "bilateral", "concentric",
        "Cable pulling exercise for rear shoulders."
    ),
    (
        "Reverse Fly", "Shoulders", "bilateral", "concentric",
        "Rear deltoid isolation exercise."
    ),

    # Arms
    (
        "Bicep Curl", "Arms", "bilateral", "concentric",
        "Elbow flexion exercise for the biceps."
    ),
    (
        "Hammer Curl", "Arms", "unilateral", "concentric",
        "Neutral-grip curl targeting the arms."
    ),
    (
        "Triceps Pushdown", "Arms", "bilateral", "concentric",
        "Cable elbow extension exercise."
    ),
    (
        "Skull Crusher", "Arms", "bilateral", "concentric",
        "Lying triceps extension exercise."
    ),
    (
        "Triceps Extension", "Arms", "unilateral", "concentric",
        "Single-arm elbow extension movement."
    ),

    # Core
    (
        "Plank", "Core", "bilateral", "isometric",
        "Static core stability exercise."
    ),
    (
        "Side Plank", "Core", "unilateral", "isometric",
        "Static lateral core stability exercise."
    ),
    (
        "Russian Twist", "Core", "bilateral", "concentric",
        "Rotational core training exercise."
    ),
    (
        "Hanging Leg Raise", "Core", "bilateral", "concentric",
        "Bodyweight abdominal training exercise."
    ),
    (
        "Cable Crunch", "Core", "bilateral", "concentric",
        "Resisted abdominal flexion exercise."
    ),
)


# ============================================================
# 4. TRAINING PROGRAMS
# ============================================================

# Each program contains three workouts.
# Each workout contains five exercises.

PROGRAMS = (
    {
        "key": "basketball_strength",
        "organization": "atlantic",
        "name": "Explosive Strength",
        "description": "Strength development for basketball athletes.",
        "workouts": (
            (
                "Lower Body Strength",
                (
                    "Back Squat", "Romanian Deadlift",
                    "Walking Lunge", "Leg Curl", "Cable Crunch",
                ),
            ),
            (
                "Upper Body Strength",
                (
                    "Bench Press", "Barbell Row",
                    "Overhead Press", "Pull-Up", "Face Pull",
                ),
            ),
            (
                "Full Body Strength",
                (
                    "Deadlift", "Leg Press",
                    "Chest Press", "Lat Pulldown", "Russian Twist",
                ),
            ),
        ),
    },
    {
        "key": "basketball_conditioning",
        "organization": "atlantic",
        "name": "Basketball Conditioning",
        "description": "General conditioning and muscular endurance.",
        "workouts": (
            (
                "Lower Body Conditioning",
                (
                    "Walking Lunge", "Leg Press",
                    "Back Squat", "Leg Curl", "Cable Crunch",
                ),
            ),
            (
                "Upper Body Conditioning",
                (
                    "Push-Up", "Seated Cable Row",
                    "Lateral Raise", "Hammer Curl", "Triceps Pushdown",
                ),
            ),
            (
                "Core and Stability",
                (
                    "Romanian Deadlift", "Russian Twist",
                    "Hanging Leg Raise", "Face Pull", "Reverse Fly",
                ),
            ),
        ),
    },
    {
        "key": "volleyball_jump",
        "organization": "halifax",
        "name": "Vertical Jump Development",
        "description": "Lower-body strength for volleyball performance.",
        "workouts": (
            (
                "Leg Strength",
                (
                    "Back Squat", "Leg Press",
                    "Romanian Deadlift", "Walking Lunge", "Leg Curl",
                ),
            ),
            (
                "Shoulder Stability",
                (
                    "Overhead Press", "Face Pull",
                    "Reverse Fly", "Lateral Raise", "Front Raise",
                ),
            ),
            (
                "Total Body Development",
                (
                    "Deadlift", "Walking Lunge",
                    "Barbell Row", "Push-Up", "Cable Crunch",
                ),
            ),
        ),
    },
    {
        "key": "volleyball_upper",
        "organization": "halifax",
        "name": "Upper Body Strength",
        "description": "Upper-body strength and shoulder conditioning.",
        "workouts": (
            (
                "Push Day",
                (
                    "Bench Press", "Incline Dumbbell Press",
                    "Chest Press", "Triceps Pushdown", "Skull Crusher",
                ),
            ),
            (
                "Pull Day",
                (
                    "Pull-Up", "Lat Pulldown",
                    "Barbell Row", "Bicep Curl", "Hammer Curl",
                ),
            ),
            (
                "Shoulders and Arms",
                (
                    "Overhead Press", "Lateral Raise",
                    "Front Raise", "Reverse Fly", "Triceps Extension",
                ),
            ),
        ),
    },
    {
        "key": "football_power",
        "organization": "maritime",
        "name": "Football Power Training",
        "description": "Compound strength training for football athletes.",
        "workouts": (
            (
                "Lower Body Power",
                (
                    "Back Squat", "Deadlift",
                    "Leg Press", "Leg Curl", "Walking Lunge",
                ),
            ),
            (
                "Upper Body Power",
                (
                    "Bench Press", "Overhead Press",
                    "Barbell Row", "Chest Press", "Pull-Up",
                ),
            ),
            (
                "Posterior Chain Strength",
                (
                    "Romanian Deadlift", "Seated Cable Row",
                    "Lat Pulldown", "Face Pull", "Cable Crunch",
                ),
            ),
        ),
    },
    {
        "key": "football_conditioning",
        "organization": "maritime",
        "name": "Full Body Conditioning",
        "description": "Full-body muscular endurance and conditioning.",
        "workouts": (
            (
                "Full Body Circuit A",
                (
                    "Push-Up", "Back Squat",
                    "Barbell Row", "Walking Lunge", "Russian Twist",
                ),
            ),
            (
                "Full Body Circuit B",
                (
                    "Leg Press", "Chest Press",
                    "Seated Cable Row", "Lateral Raise", "Cable Crunch",
                ),
            ),
            (
                "Accessory Training",
                (
                    "Cable Fly", "Hammer Curl",
                    "Triceps Extension", "Reverse Fly", "Hanging Leg Raise",
                ),
            ),
        ),
    },
)


# ============================================================
# 5. PROGRAM ASSIGNMENTS
# ============================================================

# athlete username, program key

ASSIGNMENTS = (
    ("demo_athlete_01", "basketball_strength"),
    ("demo_athlete_02", "basketball_strength"),
    ("demo_athlete_03", "basketball_conditioning"),
    ("demo_athlete_04", "basketball_conditioning"),

    ("demo_athlete_05", "volleyball_jump"),
    ("demo_athlete_06", "volleyball_jump"),
    ("demo_athlete_07", "volleyball_upper"),

    ("demo_athlete_08", "football_power"),
    ("demo_athlete_09", "football_power"),
    ("demo_athlete_10", "football_conditioning"),
)


# ============================================================
# 6. SUBSCRIPTION PLANS
# ============================================================

# name, price, duration_days

PAYMENT_PLANS = (
    ("Demo Weekly Trial", Decimal("9.99"), 7),
    ("Demo Basic Monthly", Decimal("29.99"), 30),
    ("Demo Athlete Monthly", Decimal("49.99"), 30),
    ("Demo Performance Monthly", Decimal("79.99"), 30),
    ("Demo Quarterly Training", Decimal("199.99"), 90),
    ("Demo Annual Performance", Decimal("599.99"), 365),
)


# ============================================================
# 7. EXPECTED RECORD COUNTS
# ============================================================

EXPECTED_COUNTS = {
    "User": 14,
    "Profile": 14,
    "Organization": 3,
    "Membership": 13,
    "AthleteGroup": 6,
    "Exercise": 30,
    "Workout": 18,
    "WorkoutExercise": 90,
    "Program": 6,
    "ProgramDay": 18,
    "ProgramAssignment": 10,
    "WorkoutLog": 20,
    "LogSet": 300,
    "PersonalRecord": 50,
    "PaymentPlan": 6,
    "PaymentMethod": 10,
    "Payment": 10,
}
