# S3-T05 — Checkout Validation and QA

**Project:** RepLab — Strength & Conditioning Web & E-Commerce Platform  
**Contributor:** Mohammad Alalouh  
**Date:** December 6, 2026  
**Branch:** `feature/checkout-validation-qa`  
**Base commit:** `08a3f62d0f002d372d5bd3c2fa910346d830a39a`  
**Status:** Implementation and local automated regression complete; live testing reported successful by the contributor; pending pull request and team review.

## 1. Objective and scope

Strengthen the existing demonstration checkout so that valid subscription purchases can be submitted through the React interface, invalid input is rejected, payment records cannot be manipulated through the public payment API, and retries cannot create duplicate records for the same checkout request. This is a simulated authorization flow, not a real payment gateway or recurring billing implementation. All testing and migration execution occurred against local SQLite or an isolated Django test database; no shared PostgreSQL/Supabase migration was performed.

## 2. Baseline and findings

The original backend suite passed 22 tests. The new checkout baseline exposed 26 failing backend test methods (57 individual failure reports, including subtests) and eight failing frontend tests. The missing checkout endpoint accounted for 14 failing backend methods; 12 other methods exposed existing endpoint defects.

| Area | Finding | Resolution |
|---|---|---|
| HTTP integration | Missing CSRF argument and double JSON serialization | Obtain CSRF token and pass an object to the shared API client |
| Payment creation | Browser supplied price and status | Dedicated authenticated checkout endpoint determines both values |
| Payment ownership | Direct creation could reference another user's payment method | Disable public payment writes; create method for the authenticated user inside checkout |
| Payment history | Owners could modify/delete payment records through generic API | Read-only payment viewset and serializer |
| Card metadata | Invalid last four, expiry and names accepted | Strict serializer validation, including effective PATCH values |
| Sensitive fields | Unexpected card-number/CVV fields silently ignored | Reject unexpected writable input fields without echoing their values |
| Plan validation | Nonpositive price/duration accepted | Positive price and duration validation; recheck plan at checkout |
| Transaction consistency | Separate method/payment requests could leave an orphan method | Single atomic database transaction |
| Duplicate submissions | No request-level idempotency | User-scoped unique UUID, payload fingerprint, immutable confirmation snapshot |
| Browser validation | Letters stripped silently from card/phone numbers; invalid countries and plan IDs not consistently rejected | Explicit allowed-character, country and plan checks |
| Confirmation | Hardcoded status and client price; sensitive form state retained | Confirm using server receipt; clear form after success; mask CVV |

## 3. Implementation files

| Path | Change |
|---|---|
| `backend/core/models.py` | Add checkout request ID, fingerprint, receipt and unique constraint |
| `backend/core/serializers.py` | Strict payment metadata and plan validation; read-only payment serializer |
| `backend/core/views.py` | Read-only payment viewset; retain owner-scoped reads |
| `backend/core/urls.py` | Register checkout endpoint |
| `backend/core/checkout_service.py` | Input serializer, transactional checkout, receipt replay, conflict and database error handling |
| `backend/core/migrations/0005_checkout_idempotency.py` | Add nullable request ID, fingerprint, receipt and uniqueness constraint |
| `backend/core/test_checkout.py` | 35 backend checkout QA tests |
| `src/utils/checkoutValidation.js` | Stronger client input validation |
| `src/utils/checkoutValidation.test.js` | 30 frontend unit and mocked service tests |
| `src/services/checkoutService.js` | Build safe payload and submit with CSRF using shared API client |
| `src/pages/CheckoutPage.jsx` | Single checkout request, submission lock, retry IDs, server receipt, safe errors, input state clearing |
| `package.json` | Add frontend test command |

## 4. Architecture and API contract

```mermaid
flowchart TD
    A[React checkout form] --> B[Validate form and select available plan]
    B --> C[Build safe metadata and request UUID]
    C --> D[GET /api/auth/csrf/]
    D --> E[POST /api/checkout/]
    E --> F[Authentication, CSRF and strict serializer validation]
    F --> G{Existing user/request ID?}
    G -- Yes --> H{Fingerprint matches?}
    H -- Yes --> I[200: original receipt]
    H -- No --> J[409: conflict]
    G -- No --> K[Atomic transaction: lock and validate plan]
    K --> L[Create owned payment method]
    L --> M[Create payment and receipt]
    M --> N[201: new receipt]
    K -. database failure .-> O[Rollback and safe retry response]
    M -. database failure .-> O
```

### Endpoint

`POST /api/checkout/` requires an authenticated session and CSRF protection. JSON is the supported request format. All authenticated application roles can use the demonstration checkout. The selected plan ID is resolved server-side. Only card metadata, not the full card number or CVV, is transmitted by the browser.

Example request (fictional data; plan ID is illustrative):

```json
{
  "payment_plan": 8,
  "request_id": "4b5f8e6e-6fcb-47da-8131-df8d045c1b9e",
  "payment_method": {
    "card_type": "visa",
    "last_four": "4242",
    "expiry_month": 12,
    "expiry_year": 2028,
    "cardholder_name": "Demo User"
  }
}
```

Example response (`201 Created`, illustrative payment ID):

```json
{
  "payment_id": 11,
  "plan_name": "Demo Basic Monthly",
  "amount": "29.99",
  "status": "completed",
  "card_type": "visa",
  "last_four": "4242",
  "demo": true
}
```

| Status | Behavior |
|---|---|
| 201 | New demonstration payment created |
| 200 | Same user/request ID and validated payload: original receipt |
| 400 | Invalid plan, request ID, metadata or unexpected input |
| 401/403 | Unauthenticated request or failed permission/CSRF check, depending on authentication configuration |
| 409 | Same user/request ID but different valid payload fingerprint |
| 503 | Database error without a recoverable existing receipt; retry the same request ID |

The generic `/api/payments/` endpoint remains available for owner-scoped reads only; mutation methods are disabled. `/api/payment-methods/` remains owner-scoped with stricter validation. Plan administration remains restricted to the existing admin permission policy.

## 5. Database migration and transaction design

`Payment.checkout_request_id` is a nullable UUID field to preserve legacy rows. `checkout_fingerprint` contains a SHA-256 digest of canonical validated plan ID and allowed card metadata, not PAN or CVV. `checkout_receipt` retains the original server-confirmed plan name, amount, status, card brand, last four and demo flag. `unique_user_checkout_request` enforces uniqueness of `(user_id, checkout_request_id)`; multiple legacy NULL request IDs are permitted.

The checkout service validates the input before entering a transaction. It checks existing request identity, locks the plan where supported, validates the plan price and duration, and creates both records in the same transaction. On an integrity error the transaction rolls back before looking up a possible winning request. A successful identical replay returns the saved receipt. A conflicting payload returns HTTP 409. SQLite does not provide PostgreSQL-style row locks; SQLite database contention may produce a retryable 503. The unique constraint protects the request identity, but real concurrent PostgreSQL execution has not been verified.

### Local migration evidence

The new migration applied successfully after 35/35 targeted backend tests passed. The pre-migration database matched its backup. After migration, six plans, ten methods and ten payments remained; all ten were legacy payments with NULL checkout IDs. The subsequent full regression run confirmed 17 users, 626 application records, SQLite integrity `ok`, no foreign-key violations, and the actual unique constraint on the expected two columns. The database hash matched the post-migration backup after automated tests.

## 6. Validation and security policy

- Supported demonstration cards: Visa (prefix 4, 16 digits), Mastercard (51–55, 16 digits), Amex (34/37, 15 digits). These are course-specific format rules, not comprehensive payment-network validation or actual authorization.
- Browser validation allows spaces/hyphens in card input but rejects other characters. CVV length is three digits for Visa/Mastercard and four for Amex.
- Expiry month is 1–12, year 2016–2031, and month/year must not be in the past. The current expiry month is accepted.
- Backend metadata requires exactly four ASCII digits as text, supported card brand, valid expiry and a valid cardholder name. Partial updates validate the combined existing and submitted values.
- Canada/US contact and billing fields are validated in the browser; they are not submitted or persisted by this checkout service.
- Payment amount and status are not accepted as checkout input. Identity is derived from the authenticated session. Price is fetched from the database; completed status represents simulated authorization only.
- Unknown payment input is rejected. The frontend does not submit the full card number or CVV. Do not enter real card information, use real payment credentials in logs, or collect authentication cookies in screenshots.
- The UI disables submission during a pending request and uses a synchronous in-flight guard. Same validated metadata reuses the request ID within the page session until successful confirmation. No PAN/CVV is retained in the request-ID map. The form is cleared on success.

## 7. Automated QA evidence

| Stage | Original backend | Checkout backend | Frontend | Notes |
|---|---:|---:|---:|---|
| Baseline | 22/22 | 9/35 | 22/30 | 34 failing methods across new suites |
| Step 5 | 22/22 | 21/35 | 22/30 (prior result) | 12 backend validation/security fixes |
| Step 6 | 22/22 (prior result) | 21/35 (prior result) | 30/30 | All eight frontend failures resolved |
| Step 7 | 22/22 (prior result) | 35/35 | 30/30 (prior result) | Atomic checkout implemented |
| Step 8 | 22/22 | 35/35 | 30/30 | Full rerun: 87/87, zero failures |

Final backend runtime: 15.965 seconds for 57 tests. Frontend runtime: 79.3299 ms for 30 tests. ESLint and production build passed; Vite build completed in 129 ms. npm audit reported zero vulnerabilities at the time of testing. Django system check passed, migration check detected no changes, and migration plan was empty.

### Backend coverage (35 methods, all passed)

| Test IDs | Coverage |
|---|---|
| BE-01–08 | Plan access, guest denial, ownership, admin restrictions, valid method creation |
| BE-09–15 | Last four, expiry month/year, expiration, name, brand and unknown sensitive fields |
| BE-16–17 | Positive plan price and duration |
| BE-18–20 | Disabled direct payment creation, modification and deletion |
| BE-21–26 | Checkout auth, authoritative response, plan and metadata validation, client-controlled fields and sensitive fields |
| BE-27–29 | Identical replay, conflicting replay, distinct purchases |
| BE-30 | Forced payment write failure rolls back new method |
| BE-31–32 | Request ID scoped to authenticated user, malformed/missing IDs |
| BE-33–35 | Role access, partial-update validation, session CSRF |

### Frontend coverage (30 tests, all passed)

| Test IDs | Coverage |
|---|---|
| FE-01–07 | Card brand, number length, supported prefixes, invalid characters |
| FE-08–11 | Expiry format, month/year limits, current month and expired month |
| FE-12–15 | CVV length and characters; name validation |
| FE-16–21 | Email, phone, postal/ZIP and required address |
| FE-22–26 | Complete forms, required fields, country, plan IDs, Amex-specific CVV |
| FE-27–30 | Mocked CSRF and safe JSON request, missing token, error propagation, retry ID |

### Live testing status

The contributor reported that live testing was successful after receiving the checkout test cases and isolated-database instructions. The detailed browser checklist, screenshots, network replay status output, post-live payment counts and post-live database hash were not supplied. Therefore individual manual cases are not independently recorded as passed, and the automated 87/87 result must not be represented as 40/40 manual passes. Live QA covered a planned set of valid and invalid card inputs, contact and billing validation, UI behavior, network payload inspection, replay/conflict checks and persistence. Retain the temporary QA database until those final counts and the original hash are recorded.

## 8. Reproduce verification (Windows PowerShell)

From the repository root, with servers stopped:

```powershell
cd backend
$env:DJANGO_DB = "sqlite"
uv run --no-env-file python manage.py check
uv run --no-env-file python manage.py makemigrations --check --dry-run
uv run --no-env-file python manage.py migrate --plan
uv run --no-env-file python manage.py test --verbosity 2
cd ..
npm test
npm run lint
npm run build
npm audit
git diff --check
git ls-files backend/.env backend/db.sqlite3
git check-ignore backend/.env backend/db.sqlite3
```

Expected on this branch before combining other task branches: 57 backend tests and 30 frontend tests pass. Full test counts will change when other QA branches are merged. The original local database and `.env` must remain untracked. For live testing use a separate copy of SQLite, not the original dataset. Never run shared database migrations without team approval and an appropriate backup.

## 9. Known limitations and follow-up

- This is a demonstration payment record flow. There is no processor authorization, capture, refund, payment tokenization, recurring billing, or subscription entitlement activation in this task.
- Course-specific card prefix, length, name and year rules are not universal payment-industry rules. The expiry-year ceiling will require revision over time.
- Request IDs are retained in memory during the current checkout page session; reloads or separate sessions may generate new IDs. The same metadata can also represent a legitimate separate purchase. Idempotency is per user and request ID, not a global ban on duplicate purchases.
- Replays still pass current metadata validation before receipt lookup, so expiry changes over time may prevent replay. Valid same-ID retry is covered; replay after expiry is not.
- Existing payment-method editing/deletion and plan deletion behavior are retained; the receipt snapshot preserves confirmation details for new checkout records, but linked records may still change or become NULL. Administrative/database access is not made immutable by the API restriction.
- Concurrent PostgreSQL requests, migration behavior on shared PostgreSQL, deployed browser security settings and production gateway compliance remain unverified.
- The frontend mock tests do not independently prove browser rendering, network behavior or UI double-click handling. Individual live evidence is pending as noted above.

## 10. Pull request and handoff

Proposed title: `S3-T05: Strengthen checkout validation and implement atomic demo payments`.

Review the 12 implementation/test files plus this document. Check migration compatibility with other branches, preserve unrelated changes during merges, and rerun all combined backend and frontend tests after integration. Coordinate the shared database migration with the team before deploying any code that expects the new columns. Do not commit `.env`, SQLite backups, temporary QA databases, local credentials, or raw sensitive request logs. No merge or CI result is claimed in this report.

**Definition of done:** implementation and local automated QA complete; contributor reports successful live testing. Detailed live evidence, pull request review, team-approved merge, shared-environment migration and post-merge verification remain outstanding.
