# CONTEXT — `tests/server/`

MySQL backend, API, static-serving and security test suite (`run-db-tests.mjs`, run via `npm run test:db`). Starts a real FinLens server against the MySQL database `finlens_test` and verifies end-to-end persistence.

## File

| File | What it does |
| --- | --- |
| `run-db-tests.mjs` | Self-contained Node test runner; provisions/reset `finlens_test`, starts server on an ephemeral port, runs DB-01…DB-35, writes `test-results/db-summary.json`. Covers health/auth-protected state round-trips, normalized tables, validation errors, HTTP semantics, static serving/security, restart persistence, lock contention, DB admin/status, additive schema/migration, plus auth: first-admin setup once, register/login/logout/me, cookie attributes, hashed passwords/sessions, admin `/api/state` forbidden, admin user CRUD/self+last-admin guards, disabled users, two-user isolation, legacy claim only by `dahiyaprateek27@gmail.com` |

## Rules

- **Only `finlens_test` may be reset here** (scoped user `DELETE /api/state` + test-only `resetAllData`); never point this suite at runtime `finlens` or `finlens_e2e`.
- DB tests authenticate with a regular test user/session cookie for `/api/state`; admin-only routes are tested with an admin session. Do not weaken auth checks in tests.
- Static tests assert the current asset model: dist index/assets plus `/js/**` core modules, worker and fonts; old `/css/` and legacy vanilla files are intentionally gone, so do not reintroduce references to them.
- Keep security tests for path traversal, dotfiles, `.env`, server/docs/tests/node_modules and wrong methods when changing `server/app.mjs`.
- Tests must not depend on external network access or real statements; synthetic values only.

## Related docs

- `server/CONTEXT.md` (backend contract)
- `tests/CONTEXT.md`
- `tests/serve.mjs` (server launcher used by other browser suites)
- `docs/run-react-upgrade/test-plan.md` DB section
