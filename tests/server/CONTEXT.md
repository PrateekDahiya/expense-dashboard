# CONTEXT — `tests/server/`

MySQL backend, API, static-serving and security test suite (`run-db-tests.mjs`, run via `npm run test:db`). Starts a real FinLens server against the MySQL database `finlens_test` and verifies end-to-end persistence.

## File

| File | What it does |
| --- | --- |
| `run-db-tests.mjs` | Self-contained Node test runner with its own assertions; provisions/reset `finlens_test`, starts server on an ephemeral port, runs DB-01…DB-26, writes `test-results/db-summary.json`. Covers health/state round-trips, normalized tables, validation errors, HTTP semantics (405/413/415/404), static serving/MIME/no-cache/security headers, denied sensitive paths and traversal attacks, restart persistence, DB lock contention/503 behavior, admin status with no secrets, unavailable DB handling, additive `selected_months`/`sidebar_mode` schema/migration/round-trip/defaults |

## Rules

- **Only `finlens_test` may be reset here** (via `DELETE /api/state` / test provisioning helpers); never point this suite at runtime `finlens` or `finlens_e2e`.
- Static tests assert the current asset model: dist index/assets plus `/js/**` core modules, worker and fonts; old `/css/` and legacy vanilla files are intentionally gone, so do not reintroduce references to them.
- Keep security tests for path traversal, dotfiles, `.env`, server/docs/tests/node_modules and wrong methods when changing `server/app.mjs`.
- Tests must not depend on external network access or real statements; synthetic values only.

## Related docs

- `server/CONTEXT.md` (backend contract)
- `tests/CONTEXT.md`
- `tests/serve.mjs` (server launcher used by other browser suites)
- `docs/run-react-upgrade/test-plan.md` DB section
