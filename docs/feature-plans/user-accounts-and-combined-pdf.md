# Feature Plan — User Accounts + Truly Combined Multi-Month PDF

Status: **Implemented & verified** (backlog items U-09, U-10; see final report/test results)
Date: 2026-01-01

## 1. Selected backlog items

| ID | Backlog request |
| --- | --- |
| U-09 | Users with their own transactions; login, registration, authentication; an admin role that can manage users but cannot access any user's transactions. |
| U-10 | Multi-month PDF currently concatenates separate monthly reports; the report itself should be one integrated combined report. |

## 2. Product decisions / assumptions

### U-09 accounts & auth
1. **Roles:** `user` (normal workspace with transactions) and `admin` (user management only).
2. **Admin data isolation is server-enforced:** role `admin` gets `403 forbidden` on `/api/state` (GET/PUT/DELETE). Admin UI never calls state APIs and shows no amounts, statements, categories or transactions. Admin endpoints never return financial data or counts/amounts.
3. **Bootstrap admin:** when no admin exists, a one-time setup form creates the first admin (`POST /api/auth/setup-admin`). After an admin exists the endpoint is permanently rejected (409). Admin setup does not grant transaction access.
4. **Registration:** public `POST /api/auth/register` always creates role `user` (never admin); logs the user in immediately. Email is unique/case-insensitive; passwords are 8+ chars (max 128).
5. **Admins manage users:** list (safe fields only), create user/admin, edit name/email/role/status, reset password, enable/disable, delete user. Safety: cannot demote/disable/delete self, cannot remove/demote/disable the last active admin. Deleting a user deletes that user's workspace data (clear confirmation in UI). Registration can be left open; admin can disable accounts.
6. **Passwords:** Node built-in `crypto.scrypt` + random 16-byte salt, stored as `scrypt$N$r$p$salt$hash`; timing-safe compare; never logged/returned.
7. **Sessions:** opaque random 32-byte token, only SHA-256 hash stored in `user_sessions`; cookie `finlens_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=7 days`, no `Secure` because local HTTP); expiry checked on every request; logout deletes session; disabled users cannot login/use existing sessions.
8. **Existing data preservation (runtime `finlens`):** state tables get nullable `user_id`; legacy rows keep `user_id = NULL` until the account with email **`dahiyaprateek27@gmail.com`** is created (registration or admin-created; normalized case-insensitive match), which atomically claims all legacy rows plus legacy `settings` values into that user's workspace. No other user claims legacy data; admins never claim data. If legacy data exists and that account does not exist yet, it stays untouched (not visible to admin/other users). This preserves the current 2 statements / 122 transactions / 6 rules and moves them to `dahiyaprateek27@gmail.com`.
9. **Workspace isolation:** every state read/write/reset filters by `user_id`; new user gets default empty state. All state table IDs remain globally unique; user_id is always included in queries/inserts.

### U-10 integrated multi-month PDF
1. **One report, not N reports:** multi-month selection produces one `FinLens_Report_<oldest>_to_<newest>.pdf` built by a new core builder `buildCombinedPdfReport` (or `buildPdfReport` with `monthKeys`). Do **not** merge separate monthly PDFs with `pdf-lib`; remove `pdf-lib` from runtime download and dependency (or keep only for tests if needed).
2. **Combined sections:**
   - Cover/header: “Combined Financial Report”, selected range/month count, generated time, sample badge.
   - Combined Financial Overview: additive totals from `summarizeSelection` (opening, credits, debits, income, refunds, expenses, closing, net cash flow), reconciliation status across selected statements.
   - Month-by-Month Summary: one table row per month (opening, credits, debits, income, refunds, expenses, net cash flow, closing, reconciliation status) + combined totals row.
   - Spending by Category (combined): columns per month + Total, matching Reports trend data.
   - Rent, Tiffin & Income/Refunds combined summary (counts/totals), plus combined Balance Reconciliation table.
   - Complete Combined Transaction History: all selected months chronologically, with Month column, original narration, debit, credit, category, balance, ref/UTR.
   - No repeated per-month section blocks; per-month detail remains only in the month summary table/transactions.
3. **Pending gate unchanged:** combined download only for months with zero pending items. Mixed-pending chooser can directly download combined PDF for all ready months; per-month chooser buttons still use the existing single-month report.
4. **Single-month PDF stays unchanged** (existing `buildPdfReport({ monthKey })` output/tests).

## 3. Database changes (additive, idempotent migration)

New tables:
- `users`: `id VARCHAR(40) PK`, `name VARCHAR(120)`, `email VARCHAR(191) UNIQUE`, `email_normalized VARCHAR(191) UNIQUE`, `password_hash VARCHAR(255)`, `role VARCHAR(16) DEFAULT 'user'`, `status VARCHAR(16) DEFAULT 'active'`, `created_at DATETIME(3)`, `updated_at DATETIME(3)`, `last_login_at DATETIME(3) NULL`.
- `user_sessions`: `token_hash CHAR(64) PK`, `user_id VARCHAR(40)`, `created_at DATETIME(3)`, `expires_at DATETIME(3)`, `last_seen_at DATETIME(3) NULL`, index `(user_id, expires_at)`, FK `user_id → users(id) ON DELETE CASCADE`.
- `user_settings`: `user_id VARCHAR(40) PK`, `theme`, `date_order`, `active_month`, `account_label`, `selected_months JSON`, `sidebar_mode`, `updated_at DATETIME(3)`, FK to users ON DELETE CASCADE.

State tables (`statements`, `transactions`, `custom_categories`, `rules`):
- Add nullable `user_id VARCHAR(40) NULL` + index `(user_id, ...)`; additive migration checks information_schema (same pattern as existing settings columns). FK `user_id → users(id) ON DELETE CASCADE` where feasible, or explicit delete queries (safer for nullable legacy rows).
- Keep legacy `settings` table for migration source; read/write uses `user_settings` per user. Legacy `settings` row is copied to `dahiyaprateek27@gmail.com`'s `user_settings` during claim.
- `server/auth.mjs` defines `LEGACY_OWNER_EMAIL = 'dahiyaprateek27@gmail.com'`; `claimLegacyState(pool, userId, email)` runs inside the user-creation/registration transaction only when normalized email matches and `user_id IS NULL` rows exist. Idempotent (updates where `user_id IS NULL`, then copies legacy settings only if user has no `user_settings` row yet).

Migration order in `ensureSchema`:
1. Create `users`, `user_sessions`, `user_settings`.
2. Add nullable `user_id` + indexes to state tables if missing.
3. Keep existing `selected_months`/`sidebar_mode` additive columns (legacy settings compatibility).
4. Schema version stays `1` (additive) or bump `meta` only if needed; do not reset existing tables.

## 4. Server module / API plan

New `server/auth.mjs`:
- Password helpers (`hashPassword`, `verifyPassword`), session token/hash helpers, cookie parse/serialize.
- `getAuthStatus(pool)`: `{ hasUsers, hasAdmin }`.
- `createAdmin(pool, input)` (only if no admin), `registerUser(pool, input)` (creates user and claims legacy rows only for `dahiyaprateek27@gmail.com` in a transaction), `adminCreateUser(pool, input)` (same claim rule when email matches), `authenticate(pool, email, password)`, `createSession(pool, userId)`, `getSessionUser(pool, req)`, `deleteSession(pool, token)`, `touchSession`.
- Admin user management: `listUsers`, `createUser`, `updateUser`, `resetUserPassword`, `deleteUser`, with validation and last-admin/self guards.
- Helpers return safe public user shape only: `{ id, name, email, role, status, createdAt, updatedAt, lastLoginAt }` (never password/session).

`server/app.mjs`:
| Endpoint | Auth | Behaviour |
| --- | --- | --- |
| `GET /api/health` | public | unchanged (no auth/session details) |
| `GET /api/auth/status` | public | `{ ok, hasUsers, hasAdmin }` |
| `POST /api/auth/setup-admin` | public, only if no admin | create admin + session cookie; 409 if admin exists |
| `POST /api/auth/register` | public | create `user` + session cookie; 409 duplicate email; claims legacy rows only when email is `dahiyaprateek27@gmail.com` |
| `POST /api/auth/login` | public | validate + create session cookie; generic 401 on bad credentials; 403 disabled |
| `POST /api/auth/logout` | session (or public) | delete session + clear cookie |
| `GET /api/auth/me` | session | current safe user or 401 |
| `GET/POST /api/admin/users` | admin | list/create users (safe fields only); creation claims legacy rows only for `dahiyaprateek27@gmail.com` |
| `PATCH/DELETE /api/admin/users/:id` | admin | update name/email/role/status/password-reset; delete user + data; self/last-admin guards |
| `GET/PUT/DELETE /api/state` | active `user` role | 401 unauthenticated, 403 admin, otherwise scoped by `req.user.id` |

Notes:
- All mutating endpoints require `Content-Type: application/json`, body limit/validation consistent with existing API; map auth errors to 400/401/403/409/413/415.
- `readState(pool, userId)`, `replaceState(pool, userId, state)`, `resetState(pool, userId)` scoped queries; write lock remains global to protect settings/state writes (acceptable local scale).
- `server/serve.mjs`/test server reset hook: add test-only full reset (`resetAll`) used by DB/E2E suites on `finlens_test`/`finlens_e2e` only; never runtime `finlens`.
- Logout/session expiry cleanup: delete expired sessions opportunistically on auth calls.

## 5. Frontend plan

- `src/api.js`: add `getAuthStatus`, `setupAdmin`, `register`, `login`, `logout`, `getMe`, `listUsers`, `createUser`, `updateUser`, `deleteUser`; make state calls distinguish 401/403/network errors using `FinLens.storage` error shape or direct fetch.
- `src/store.jsx`:
  - Add `authUser`, `authStatus`, `authLoading`, `authBusy` plus `refreshAuthStatus`, `setupAdmin`, `register`, `login`, `logout`.
  - Startup: load `/api/auth/me`; if 401 show `AuthScreen` (fetch `/api/auth/status`); if admin user, finalize auth-only mode (do NOT call `/api/state`); if normal user, load state as today.
  - Logout clears state/user/storageInfo and returns to auth screen.
  - Expose `window.FinLens.react.getUser()` for tests (state hook unchanged).
- New `src/views/AuthView.jsx`:
  - Modern split/card layout consistent with refreshed UI.
  - Modes: login, register, setup-admin (when `!hasAdmin`); mode switch links; validation errors; loading states.
  - Setup admin copy explicitly says admins manage accounts and cannot access transaction data.
  - Registration fields name (optional), email, password (min 8), confirm password; no role selector.
- New `src/views/AdminView.jsx` + small admin shell (`AdminApp.jsx` or in `App.jsx`):
  - Accessible only to admin; no month filter, upload, dashboard, transactions, categories, reports, settings financial data.
  - User table/cards (name, email, role, status, created, last login) with Add user / Edit / Reset password / Enable-Disable / Delete actions and confirm dialogs; no financial fields.
  - Show signed-in admin name/email and Sign out; keep theme light/dark optional.
- Normal user shell:
  - Sidebar adds user card (name/email/role `User`, Sign out button) above privacy/footer; compact rail shows initial avatar with title/aria. Existing `.privacy-compact` remains for tests.
  - Topbar unchanged; optional user menu not required.
- `src/App.jsx`: render `AuthView` when no user, `<AdminApp>` when `user.role === 'admin'`, otherwise existing shell; hash routing admin `#/users`; normal user hash views unchanged. `getState` remains user state only.

## 6. Combined PDF implementation plan

- Refactor shared PDF styling/helpers in `js/exports.js` into a factory (`createPdfReportContext`) reused by single and combined builders, or add helpers once; keep single-month builder output identical.
- Add `buildCombinedPdfReport({ state, monthKeys, jsPDF, autoTable, fonts, generatedAt })`:
  - Validate keys (unique, available months, data present, zero pending per month); error shape matches existing builder.
  - Use `calculations.summarizeSelection(state, keys)` for combined metrics, `computeMonthlyTrends(state, keys)` for category/month matrix, `summarizeMonth` for per-month rows.
  - Render sections listed in §2; footer says “FinLens · Combined Financial Report · <months> · Page x of y”.
  - Return `{ ok, bytes, filename: reportFilename(keys,'pdf'), pageCount, summary, monthKeys, generatedAt }`.
- `src/lib/download.js`: `exportPdfForMonths` calls `buildCombinedPdfReport` once and triggers download; single `exportPdfForMonth` stays on `buildPdfReport`; remove `pdf-lib` import/dependency if unused at runtime.
- `DashboardView`: existing multi-month gating/chooser behavior stays; combined filename/toast/page count come from new result.
- Tests:
  - Unit `exports.test.mjs`: combined PDF valid `%PDF`, filename, page count > 0, contains combined title/month labels/combined total in extracted text (pdfjs helper), no duplicate full monthly section headers; core selection totals match; pending/invalid month errors.
  - E2E R15: combined PDF filename, `%PDF`, EOF, page count, toast; optionally extract text to confirm “Combined Financial Report” and both month labels; R24 mixed-pending chooser unchanged; R14 chooser unchanged.

## 7. Test & migration plan

1. **DB tests (`finlens_test`):** adapt existing DB-01…DB-26 to authenticated `/api/state` (create regular user + cookie helper); add auth tests: register/login/logout/me, password hash not plaintext, session cookie HttpOnly/expiry, admin setup only once, admin `/api/state` forbidden, second user empty state, isolation across two users, admin user CRUD/self+last-admin guards, disabled login/session rejection, legacy NULL state claimed only by `dahiyaprateek27@gmail.com` (settings copy too; other emails do not claim), schema migration idempotence.
2. **Core tests:** no change except combined PDF builder tests (`tests/unit/exports.test.mjs` or new `combined-pdf.test.mjs`); keep all existing export/parser/finance tests green.
3. **React E2E (`finlens_e2e`):** harness auto-registers a regular test user via context request after DB reset unless `noAuth:true`; existing R01–R24 should pass with auth injected. Add scenarios:
   - Auth first-run: setup admin screen, admin login/logout, admin sees users only and no finance nav/state, API `/api/state` 403.
   - Register second user, isolated empty workspace; upload/import/edit in user A invisible to user B; logout/login switching.
   - Admin creates user, resets password, disables/enables, deletes user (data removed, self/last-admin guards shown).
   - Combined PDF content checks.
4. **Docs/cleanup:** update README (auth setup, roles, first admin, multi-user DB, combined PDF), `server/CONTEXT.md`, `src/CONTEXT.md`, `src/views/CONTEXT.md`, `docs/run-react-upgrade/decisions.md` (D25 accounts/auth, D26 combined PDF), change-log/issue-log/tests; BACKLOG items moved to Done; commit/push.

## 8. Implementation order

1. **U-10 combined PDF first** (isolated to exports/download/tests, no DB risk).
2. **U-09 schema + auth module + scoped DB state + API + DB tests.**
3. **U-09 frontend Auth/Admin/user shell + store/API integration.**
4. **Update React E2E harness + existing scenarios + new auth/PDF scenarios.**
5. **Docs, visual check, `npm run test:all`, commit/push.**

## 10. Implementation record

- **U-09 backend:** `server/auth.mjs` (scrypt passwords, hashed session tokens, cookie, users/sessions/user-settings/admin CRUD, legacy claim for `dahiyaprateek27@gmail.com`), additive schema in `server/db.mjs` (`users`, `user_sessions`, `user_settings`, nullable `user_id` + indexes), scoped state APIs + auth/admin routes in `server/app.mjs`, test reset hooks in `tests/serve.mjs`/`server/db.mjs` (`resetAll` on test DBs only). DB-27…DB-35 added; total DB tests 35.
- **U-09 frontend:** `src/api.js` auth/admin helpers; `src/store.jsx` auth state/bootstrap/logout/role routing; `src/views/AuthView.jsx` (setup-admin, login, register); `src/views/AdminView.jsx` + admin shell (users only, no financial UI/APIs); sidebar user card + sign out; styling in `src/theme.css`. React E2E R25–R28 added; harness auto-registers a normal test user for R01–R24 (opt out via `noAuth:true`).
- **U-10:** `js/exports.js` `buildCombinedPdfReport` (one integrated combined report: combined overview, month-by-month summary, spending matrix, rent/tiffin/income/reconciliation and combined transaction history); `src/lib/download.js` calls it once and no longer merges with `pdf-lib`; `pdf-lib` dependency removed; `tests/unit/combined-pdf.test.mjs` (CPDF-01…03) + updated R15 E2E.
- **Verification:** `npm run test:all` = core 125 + DB 35 + React E2E 28 = **188 passed, 0 failed**. Existing runtime `finlens` state preserved with nullable owner; assigned to `dahiyaprateek27@gmail.com` when that account is created.

## 9. Risks & mitigations

- Existing runtime DB migration: additive columns/tables only; legacy rows claimed atomically only by `dahiyaprateek27@gmail.com`; verify counts before/after on `finlens` (no reset).
- Existing E2E/DB tests unauthenticated: central helper adds regular user/session; scenarios that specifically test auth opt out of auto-auth.
- Admin data leakage: deny `/api/state` for admin server-side + no financial fields in admin APIs/UI; test explicitly.
- Session/password security: scrypt + hashed opaque session tokens + HttpOnly cookie; no secrets in logs/state.
- PDF regressions: keep single-month builder path/output unchanged; combined builder shares helpers via refactor + tests compare single-month output still valid.
