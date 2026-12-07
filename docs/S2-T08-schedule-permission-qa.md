# S2-T08 — Schedule and Role-Based Permission QA

| Item | Details |
|---|---|
| Project | RepLab — Strength & Conditioning Web & E-Commerce Platform |
| Task | S2-T08 |
| Feature branch | `feature/schedule-permission-qa` |
| Starting commit | `08a3f62d0f002d372d5bd3c2fa910346d830a39a` |
| Verification date | December 6, 2026 |
| Status | Implementation and local testing completed; team review, merge and post-merge verification pending |

## 1. Objective and scope

Verify and strengthen schedule generation, individual/group program assignments, training eligibility, role-based access, and ownership enforcement. Preserve the existing React design and the Django data model. This work is independent of the demonstration data PR (#12); no seed commands are required for automated tests.

## 2. Architecture and implementation

The React client uses the existing session-authenticated API and CSRF flow. Django REST Framework enforces permissions, scopes querysets and validates proposed changes before saving. The centralized `training_access.py` module provides reusable organization, athlete, assignment, program, workout and session-eligibility queries. UI controls improve usability but are not relied on as a security boundary.

| File | Change |
|---|---|
| `backend/core/training_access.py` | Centralized training authorization, visible-resource queries and scheduled workout eligibility |
| `backend/core/permissions.py` | Role checks, scoped object access, membership/group authorization and exercise write ownership |
| `backend/core/serializers.py` | Validate assignment scope, dates, duplicates, workout eligibility, membership roles, group members and training relationships |
| `backend/core/views.py` | Scoped generic management APIs and role enforcement |
| `backend/core/coach_athlete_views.py` | Scoped aggregate endpoints, schedule validation, group assignments and workout initiation |
| `backend/core/test_schedule_permissions.py` | 30 schedule, assignment and permission tests |
| `backend/core/test_training_access_bypasses.py` | 16 additional management API authorization tests |
| `src/hooks/useApi.js` | Opt-in clearing of outdated data on request key or reload changes |
| `src/pages/Schedule.jsx` | Optional assignment end date, submission guards, feedback, filter retry and calendar selection synchronization |

No schema migration was introduced. Existing authentication and profile provisioning tests were preserved.

## 3. Authorization and business rules

| Operation | Guest | Athlete | Coach | Administrator |
|---|---|---|---|---|
| Training schedule | Denied | Own | Scoped athletes/assignments | Denied |
| Program assignments | Denied | Own read | Authorized read/write | Denied |
| Programs and workouts | Denied | Assigned read | Owned read/write | No implicit training access |
| Today/history | Denied | Own | Denied | Denied |
| Start workout | Denied | Own session scheduled today | Denied | Denied |
| Group management | Denied | Denied | Authorized organizations | Denied |
| Exercise library | Denied | Read | Read; creator-only write | Read |

The table describes the intended application-level policy, not a blanket guarantee about all endpoints or Django's administrative interface. Coaches must manage the relevant organization and the athlete must have an active athlete membership. Program ownership is required for assignment. Group members must be active athletes within the group organization. Membership organization/user and group organization cannot be reassigned through the generic update API. Membership roles are limited to matching athlete/coach account roles; only organization owners may manage coach memberships. These policies should be confirmed in team review.

Schedule dates and IDs must be valid, and reversed date ranges are rejected. The schedule endpoint retains its maximum date-span check (100 days). Start/end equality is allowed. Assignment start dates may be historical; an optional end date must not precede the start date. Duplicate assignment prevention uses athlete, program and start date. Different programs may overlap. Historical assignments are allowed intentionally under the working policy; initiating a workout requires eligibility for today's derived session, regardless of whether an older assignment exists. Existing workout logs cannot be retargeted to a different workout. Unauthorized requests should return a controlled 4xx response without modifying protected records.

## 4. Defect register and automated QA

The tests use independent fictional fixtures in an isolated in-memory SQLite test database. Negative write tests check protected database state. All listed cases passed in the final 68-test regression run.

| ID | Test scenario | Baseline | Final |
|---|---|---|---|
| QA-01 | Athlete sees own schedule | Pass | Pass |
| QA-02 | Coach sees authorized athletes | Pass | Pass |
| QA-03 | Guest denied protected access | Pass | Pass |
| QA-04 | Valid assignment creation | Pass | Pass |
| QA-05 | Valid workout start | Pass | Pass |
| QA-06 | Athlete cannot create assignment | Pass | Pass |
| QA-07 | Athlete cannot read another assignment | Pass | Pass |
| QA-08 | Maximum schedule date span | Pass | Pass |
| QA-09 | Coach assignment list scoped | Fail | Pass |
| QA-10 | Foreign assignment read denied | Fail | Pass |
| QA-11 | Foreign assignment update denied | Fail | Pass |
| QA-12 | Foreign assignment deletion denied | Fail | Pass |
| QA-13 | Outsider assignment denied | Fail | Pass |
| QA-14 | Foreign program assignment denied | Fail | Pass |
| QA-15 | Invited athlete assignment denied | Fail | Pass |
| QA-16 | Administrator assignment denied | Fail | Pass |
| QA-17 | Unauthorized assignment retarget denied | Fail | Pass |
| QA-18 | Group assignment rejects foreign program | Fail | Pass |
| QA-19 | Foreign group filter rejected | Fail | Pass |
| QA-20 | Invited athlete excluded from coach list | Fail | Pass |
| QA-21 | Invalid schedule date rejected | Fail | Pass |
| QA-22 | Reversed schedule range rejected | Fail | Pass |
| QA-23 | Malformed filter IDs return 400 | Fail | Pass |
| QA-24 | Reversed assignment dates rejected | Fail | Pass |
| QA-25 | Exact duplicate assignment prevented | Fail | Pass |
| QA-26 | Future workout initiation denied | Fail | Pass |
| QA-27 | Expired assignment workout initiation denied | Fail | Pass |
| QA-28 | Generic log endpoint enforces eligibility | Fail | Pass |
| QA-29 | Non-athlete denied athlete APIs | Fail | Pass |
| QA-30 | Administrator denied training schedule | Fail | Pass |
| QA-31 | Athlete cannot create group | Fail | Pass |
| QA-32 | Coach cannot create foreign organization group | Fail | Pass |
| QA-33 | Group cannot move to foreign organization | Fail | Pass |
| QA-34 | Group members must be active athletes in that organization | Fail | Pass |
| QA-35 | Membership cannot move to foreign organization | Fail | Pass |
| QA-36 | Membership role matches account role | Fail | Pass |
| QA-37 | Foreign program write denied | Fail | Pass |
| QA-38 | Foreign workout write denied | Fail | Pass |
| QA-39 | Program day rejects unauthorized program/workout | Fail | Pass |
| QA-40 | Workout exercise rejects foreign workout | Fail | Pass |
| QA-41 | Foreign full program detail denied | Fail | Pass |
| QA-42 | Group assignment with invalid member is atomic | Pass | Pass |
| QA-43 | Valid group creation and membership | Pass | Pass |
| QA-44 | Valid owned training writes | Pass | Pass |
| QA-45 | Assigned athlete and owner can read full program | Pass | Pass |
| QA-46 | Valid coach membership creation | Pass | Pass |

### Test progression

| Stage | Result | Notes |
|---|---|---|
| Original baseline | 22/22 | Existing tests passed before implementation |
| Schedule QA baseline | 8/30 | 22 failing methods; 26 failure reports including subtests |
| First authorization pass | 22/30 | 14 more methods passed; eight failing methods remained |
| Schedule validation | 30/30 | Full suite 52/52 |
| Additional bypass baseline | 5/16 | 11 failing methods; 19 failure reports including subtests |
| Bypass corrections | 16/16 | Full suite 68/68 in 15.867 s |
| Final regression | 68/68 | 15.923 s; exit code 0; test database destroyed |

The two new suites initially reproduced 33 failing test methods at their respective baselines. Their baseline runs occurred at different implementation stages. Failure reports including subtests are not equivalent to distinct defects.

## 5. Frontend and live integration verification

ESLint, Vite production build (60 modules, 129 ms) and npm audit passed with exit code 0; npm reported zero known vulnerabilities. This is a dependency audit, not a comprehensive security certification.

A 24-case live checklist was proposed for coach, athlete, administrator and guest flows, including scoped filters, calendar navigation, assignment controls, duplicate rejection and role-protected navigation. The developer reported: “All works! Coach can assign for past dates.” Overall live smoke testing is therefore recorded as user-reported successful. Individual case results, browser screenshots, network traces and timings were not supplied; no claim of independently verified 24/24 browser cases is made. Past-date assignment creation is permitted under the current working business rule; the report does not establish whether an additional record was created during the browser session.

## 6. Database and repository safety

Prior to live testing, the local SQLite database contained 17 users and 624 application records. `PRAGMA integrity_check` returned `ok`, `PRAGMA foreign_key_check` returned no violations, and its file hash matched the pre-task backup exactly. This establishes preservation through automated testing only. Browser logins and any subsequent assignment changes may alter the database. The local database and `.env` were ignored and not tracked at final pre-live verification. No shared database modification was performed by the supplied test workflow.

The original migration set remains unchanged. `manage.py check` and `makemigrations --check --dry-run` passed. Git diff whitespace validation passed with nonblocking LF/CRLF warnings on two frontend files.

## 7. Reproduction commands

Run from the repository root in PowerShell. Do not point tests at the shared Supabase database.

```powershell
cd backend
$env:DJANGO_DB = "sqlite"
uv sync --locked
uv run --no-env-file python manage.py check
uv run --no-env-file python manage.py makemigrations --check --dry-run
uv run --no-env-file python manage.py test core.test_schedule_permissions core.test_training_access_bypasses --verbosity 2
uv run --no-env-file python manage.py test --verbosity 2
cd ..
npm ci
npm run lint
npm run build
npm audit
git diff --check
```

Expected before integration with PR #12: 46 new tests and 68 total backend tests. The combined suite may contain 81 tests after merging the 13 demonstration-data tests, provided no other test changes are introduced. That combined count and result have not yet been verified.

## 8. Known limitations and follow-up

- Duplicate prevention is enforced at the application level; no database uniqueness constraint was added. Concurrent assignment creation and workout-log creation should be tested and hardened on PostgreSQL before production.
- Tests were executed on SQLite, not the shared Supabase PostgreSQL instance. PostgreSQL behavior, concurrency, migration/deployment validation and timezone boundary behavior remain to be verified in an authorized staging environment.
- The 68 passing tests establish the covered behaviors, not exhaustive security. Review indirect cascade effects, existing legacy cross-owner relationships, membership revocation, and any other API not covered by the test suites.
- The current application does not implement a complete invitation/consent workflow for coach-athlete relationships. Confirm the intended membership management and privacy policies with the team.
- Per-case browser evidence and automated frontend tests were not supplied. Production build success is not proof of complete UI behavior.
- Checkout validation and broader deployment hardening remain separate tasks. No real payment operation was tested here.
- Historical assignment creation is permitted. If the product owner requires future-only assignments, add explicit backend and UI rules with regression tests.

## 9. Release readiness and handoff

Ready for a feature-branch commit and pull request after reviewing the final diff, confirming the nine source/test files plus this document, and scanning staged files for unintended secrets. Do not include the local database, environment files, or external patch scripts. Team approval is required before merging. Re-run the complete suite after integration with other pull requests, review the combined diff, and confirm deployment settings separately. Local passing tests do not establish production readiness.
