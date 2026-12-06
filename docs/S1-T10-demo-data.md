# S1-T10 — Demonstration Data Seeder

**Project:** RepLab — Strength & Conditioning Web & E-Commerce Platform  
**Branch:** `feature/seed-demo-data`  
**Developer:** Mohammad Alalouh  
**Dataset version:** 1  
**Verification date:** December 6, 2026

## 1. Purpose

Provide a repeatable fictional dataset for local development, demonstrations, quality assurance and regression testing. Developers can explore the coach, athlete and administrator workflows without manually creating accounts, exercise libraries, programs, assignments, workout history or subscription records.

The implementation is restricted to the project's local development SQLite database. It is not a production data migration or a shared Supabase seeding utility.

## 2. Prerequisites and setup

Use the repository's existing Python/uv and Node.js/npm environments. Run the following PowerShell commands from the project root:

```powershell
cd backend
$env:DJANGO_DB = "sqlite"
uv sync --locked
uv run --no-env-file python manage.py migrate
uv run --no-env-file python manage.py check
```

The local database must be `backend/db.sqlite3`, and Django must be in development mode (`DEBUG=True`). Check the actual database before running the commands. Stop the development server and make a consistent SQLite backup before permanent seeding or cleanup. Store backups outside the repository and protect them as local database files.

```powershell
uv run --no-env-file python manage.py shell -c "from core.demo_data.safety import require_local_database; print(require_local_database())"
```

## 3. Management commands

Run all commands from `backend` with `DJANGO_DB` set to `sqlite` in the current terminal.

| Command (after `uv run --no-env-file python manage.py`) | Purpose |
| --- | --- |
| `seed_demo_data --dry-run` | Generate and validate the entire dataset in a transaction, then roll it back. No password prompt. |
| `seed_demo_data` | Seed the database permanently after interactive password entry and confirmation. |
| `clear_demo_data --dry-run` | Validate dependencies, simulate deletion and roll back all changes. |
| `clear_demo_data` | Delete eligible demonstration records after explicit confirmation. |

### Seed the database

```powershell
uv run --no-env-file python manage.py seed_demo_data --dry-run
uv run --no-env-file python manage.py seed_demo_data
```

Choose a strong, local-only demonstration password when prompted. All 14 demo users share this password for testing convenience. The password is not printed or committed. Django validates and hashes it. Do not use a personal or production password.

If a valid tracked dataset already exists, repeated seeding returns without generating duplicates or changing passwords. If records are missing, identities do not match, or the reserved namespace is occupied without a manifest, resolve the conflict before retrying. Do not manually delete the manifest to bypass these checks.

### Remove the dataset

```powershell
uv run --no-env-file python manage.py clear_demo_data --dry-run
uv run --no-env-file python manage.py clear_demo_data
```

For permanent deletion, enter `CLEAR DEMO DATA` exactly when prompted. Any other response cancels the operation. If no tracked dataset exists and there are no reserved namespace conflicts, repeated cleanup does nothing.

After successful cleanup, run the seed command again to recreate the dataset with a new anchor date and locally selected password.

## 4. Dataset inventory

| Model | Seeded records |
| --- | ---: |
| User | 14 |
| Profile | 14 |
| Organization | 3 |
| Membership | 13 |
| AthleteGroup | 6 |
| Exercise | 30 |
| Workout | 18 |
| WorkoutExercise | 90 |
| Program | 6 |
| ProgramDay | 18 |
| ProgramAssignment | 10 |
| WorkoutLog | 20 |
| LogSet | 300 |
| PersonalRecord | 50 |
| PaymentPlan | 6 |
| PaymentMethod | 10 |
| Payment | 10 |
| **Total** | **618** |

The total excludes framework records, ten initial athlete-group many-to-many relationship rows and one local manifest row. The initial cleanup therefore affects 629 rows. The number of relationship rows may change if group membership is edited.

### Demonstration accounts and organizations

| Username | Name | Role |
| --- | --- | --- |
| `demo_admin` | Alex Morgan | Application administrator |
| `demo_coach_01` | Daniel Brooks | Coach |
| `demo_coach_02` | Sarah Mitchell | Coach |
| `demo_coach_03` | James Wilson | Coach |
| `demo_athlete_01` | Liam Anderson | Athlete |
| `demo_athlete_02` | Emma Taylor | Athlete |
| `demo_athlete_03` | Noah Thomas | Athlete |
| `demo_athlete_04` | Olivia Martin | Athlete |
| `demo_athlete_05` | Lucas White | Athlete |
| `demo_athlete_06` | Sophia Clark | Athlete |
| `demo_athlete_07` | Ethan Lewis | Athlete |
| `demo_athlete_08` | Mia Walker | Athlete |
| `demo_athlete_09` | Benjamin Hall | Athlete |
| `demo_athlete_10` | Charlotte Young | Athlete |

Demo email addresses use `example.invalid`. The application administrator has the `admin` profile role but is not a Django staff user or superuser.

| Organization | Coach | Athletes | Programs |
| --- | --- | --- | --- |
| Demo Atlantic Strength Academy | 01 | 01–04 | Explosive Strength; Basketball Conditioning |
| Demo Halifax Performance Centre | 02 | 05–07 | Vertical Jump Development; Upper Body Strength |
| Demo Maritime Athletics Club | 03 | 08–10 | Football Power Training; Full Body Conditioning |

Each organization has two groups. Each program contains three workout days, and each workout contains five exercises with three prescribed sets each. The exercise library contains five exercises in each of six muscle groups.

### Scheduling and performance

The dataset uses Django's current local date as its anchor. The existing scheduling implementation derives session dates from the assignment start date and program day number. On the anchor date, the 30 scheduled sessions consist of 14 historical, ten current-day and six upcoming sessions. Eight historical workouts are completed; six historical sessions are missed (four have incomplete logs); eight current-day workouts have incomplete logs; two current-day workouts have not started.

The existing `LogSet` post-save signal automatically generates personal records from completed weighted sets. The seed service tracks those records and aligns their dates with the associated sessions. For example, athlete 01 has Deadlift records of 100 kg and 102.5 kg, with the latter displayed as the personal best.

Dates and calendar statuses change as time passes; repeated seeding does not shift an existing dataset's anchor. Cleanup and reseeding create a fresh dataset.

### Fictional subscription data

| Plan | Price | Duration |
| --- | ---: | ---: |
| Demo Weekly Trial | 9.99 | 7 days |
| Demo Basic Monthly | 29.99 | 30 days |
| Demo Athlete Monthly | 49.99 | 30 days |
| Demo Performance Monthly | 79.99 | 30 days |
| Demo Quarterly Training | 199.99 | 90 days |
| Demo Annual Performance | 599.99 | 365 days |

Ten simulated transactions include six completed, two pending and two failed payments. Only fictional payment-method metadata is stored; no full card number, CVV or real payment-provider call is involved.

## 5. Implementation structure

```text
backend/core/
  demo_data/
    __init__.py
    datasets.py
    safety.py
    seeder.py
    cleanup.py
  management/
    __init__.py
    commands/
      __init__.py
      seed_demo_data.py
      clear_demo_data.py
  test_demo_data.py
```

- `datasets.py`: fictional records, relationships, reserved namespace and expected counts.
- `safety.py`: database guard, namespace validation, record tracking and local manifest storage/validation.
- `seeder.py`: staged creation of accounts, training data, schedules, logs and payment data.
- `cleanup.py`: identity validation, deletion plan, SQLite foreign-key inspection, external dependency checks and integrity verification.
- Management commands: transaction boundaries, interactive confirmation, dry runs and terminal reporting.
- `test_demo_data.py`: automated safety and lifecycle regression tests.

No application model migration is required by this feature. The local SQLite manifest table `replab_local_demo_manifest` records the dataset version, anchor date and tracked primary keys. Its row is removed during cleanup; the empty table is intentionally retained. Primary-key sequences are not reset.

## 6. Safety and limitations

- Both commands require SQLite, `DEBUG=True` and the expected local database path; shared PostgreSQL/Supabase is rejected.
- Seeding and cleanup are atomic. Dry runs roll back application data and manifest changes.
- Cleanup verifies tracked IDs, expected account identities/roles, organization identities, plan names, relevant relationships, database integrity and external references before deleting exact approved rows.
- Cleanup refuses unrelated foreign-key dependencies, cross-boundary group membership and relevant Django admin history. It does not automatically delete untracked workout logs, personal records or payments created during UI testing. Resolve conflicts deliberately or use a disposable local database for write-heavy testing.
- The manifest is trusted local metadata, not a tamper-proof audit log. Identity checks are not a complete fingerprint of every seeded field or record. Generic references and arbitrary future schema changes require further review. Cleanup intentionally bypasses Django's cascade collector using explicit SQL for the current schema.
- Demo accounts share a password and must never be used in production or seeded into a shared deployment. Local database files, `.env` and backups must not be committed.
- The administrator dashboard currently includes placeholder features. Payment records demonstrate UI and data behavior, not real payment processing or complete checkout security.
- The automated safety tests mock the local-path guard only after confirming an isolated in-memory SQLite database. Separate tests exercise the real guard. CI must select SQLite explicitly; no CI workflow is introduced by this task.

## 7. Automated testing

From `backend`:

```powershell
$env:DJANGO_DB = "sqlite"
uv run --no-env-file python manage.py test core.test_demo_data --verbosity 2
uv run --no-env-file python manage.py test --verbosity 2
```

| Suite | Passed | Failed | Recorded duration |
| --- | ---: | ---: | ---: |
| Demonstration data regression suite | 13 | 0 | 3.474 s |
| Full backend regression suite (includes the 13 new tests) | 35 | 0 | 19.097 s |

The full suite includes eight authentication/permission tests, four profile provisioning tests, ten existing API tests and thirteen new demonstration data tests. Both runs used isolated in-memory SQLite and exited with code 0.

The new suite covers database safety guards, dry runs, complete seed/API integration, duplicate prevention, namespace collision, failure rollback, cleanup cancellation, external dependency and identity checks, independent record preservation, cleanup/reseed and repeated cleanup. Nine additional manual cleanup safety scenarios passed. Permanent seeding and cleanup were verified against the local database; the three pre-existing user records and profiles were preserved, with no foreign-key violations. The reseeded local dataset contained 624 application records (618 demo and six original).

## 8. Live application verification

Start the backend from `backend`:

```powershell
$env:DJANGO_DB = "sqlite"
uv run --no-env-file python manage.py runserver 127.0.0.1:8000
```

In another terminal, from the project root:

```powershell
npm ci
npm run dev
```

Open `http://localhost:5173` (or the port printed by Vite). Use the demo usernames and your locally chosen password. Vite forwards `/api` requests to the local Django backend.

| Role | Pages to verify |
| --- | --- |
| Coach | `/coach/dashboard`, `/coach/athletes`, `/coach/programs`, `/schedule` |
| Athlete | `/athlete/dashboard`, `/athlete/today`, `/athlete/history`, `/schedule`, `/exercises`, `/checkout` |
| Administrator | `/admin/dashboard`, `/profile` |

Also check logout, guest redirection and role-restricted routes. Read-only inspection is recommended for preserving the original dataset.

**Recorded result:** The developer reported that the live application was working. Individual UI case outcomes and screenshots were not supplied, so no detailed UI pass count is claimed.

## 9. Handoff and acceptance

The local seed/cleanup implementation and automated regression testing are complete. Review the source, documentation and Git diff before committing. The task still requires pull request review, team approval/merge and post-merge verification. Cross-coach backend authorization and checkout write-endpoint security remain separate tasks.
