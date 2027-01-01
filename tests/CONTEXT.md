# CONTEXT — `tests/`

Test suites and runners for FinLens. Tests are authoritative proof for core finance/categorization/parsing, MySQL persistence/API/static security, and React browser workflows.

## Top-level files

| File | What it does |
| --- | --- |
| `run-tests.mjs` | Core suite entry (`npm test`): loads `tests/unit/*.test.mjs`, runs each test, writes `test-results/unit-summary.json`, exits non-zero on failure |
| `serve.mjs` | Starts the real Node server against a real MySQL database for browser tests (`startServer`/`startTestServer`, default `finlens_e2e`, port 0); used programmatically by `react-e2e.mjs` and `test:db` helpers |
| `react-e2e.mjs` | React browser E2E entry (`npm run test:e2e`): ensures generated fixtures, launches system Chrome/Edge, runs scenarios R01–R28 against real server + MySQL `finlens_e2e`, resets all E2E data per scenario (auto-registers a regular test user unless `noAuth:true`), writes `test-results/react-e2e-summary.json` and screenshots |

## Subdirectories

| Directory | What lives there |
| --- | --- |
| `unit/` | Core Node tests for parsers, categorization, finance/reconciliation, duplicates, exports, description simplification, selection/multi-month and integration (`unit/CONTEXT.md`) |
| `server/` | MySQL/backend/API/static/security test suite (`server/CONTEXT.md`) |
| `react-e2e/` | React E2E harness, scenario modules (core, grid, upload, months/theme, settings/mobile, auth/admin R25–R28), synthetic fixture generator (`react-e2e/CONTEXT.md`) |
| `helpers/` | Shared test helpers: UMD core loader and in-memory unit fixtures (`helpers/CONTEXT.md`) |

## Database safety

- `npm test` is pure Node/no database.
- `npm run test:db` resets/uses `finlens_test` only.
- `npm run test:e2e` resets/uses `finlens_e2e` only; it never touches runtime `finlens`.
- Generated E2E fixtures under `tests/react-e2e/fixtures/` and results under `test-results/` are git-ignored.

## Related docs

- Root `README.md` (Testing)
- `docs/run-react-upgrade/test-plan.md`, `test-results.md`, `issue-log.md`
- `tests/unit/CONTEXT.md`, `tests/server/CONTEXT.md`, `tests/react-e2e/CONTEXT.md`, `tests/helpers/CONTEXT.md`
