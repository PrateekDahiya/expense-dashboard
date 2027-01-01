# CONTEXT — `tests/react-e2e/`

React browser E2E suite internals. The entry point is `tests/react-e2e.mjs` (`npm run test:e2e` / `npm run test:all`); scenarios run in headless system Chrome/Edge against the real Node server and MySQL `finlens_e2e`.

## Files

| File | What it does |
| --- | --- |
| `harness.mjs` | Assertions, constants (Dec/Nov/Oct/Jan/Feb/Mar/Apr stats), app helpers (`openApp`, `loadSample`, dashboard/grid waits, nav, upload/export/download, modal/close, AG Grid `gridInfo`/filters, month filter helpers, sidebar width/row helpers), theme snapshot/overflow helpers, scenario registry and runner (fresh DB reset per scenario, screenshot + console/page error checks, summary results) |
| `fixtures.mjs` | Synthetic fixture generator (`ensureFixtures`) and constants: Jan CSV, Feb XLSX, Mar text PDF, Apr encrypted PDF (`TEST_PDF_PASSWORD` / wrong password), blank scanned PDF, malformed CSV, random text CSV. Writes into git-ignored `fixtures/` directory next to it |
| `scenarios-core.mjs` | R01–R07: onboarding/sample dashboard, Dec stats/reconciliation, chart drill/cash-flow, pending resolve + remembered rule, AG Grid edit/quick picks/original narration, custom categories CRUD, rules CRUD |
| `scenarios-grid.mjs` | R08, R23, R24: AG Grid sorting/filters/pagination/page size/empty state, simplified names/original modal/search/CSV+Excel columns, combined multi-month + grid + PDF chooser |
| `scenarios-upload.mjs` | R09–R13: CSV/XLSX/PDF upload/import, failing uploads, encrypted PDF password privacy checks, duplicate re-upload override/cancel |
| `scenarios-months-theme.mjs` | R14–R19: multi-month popover/aggregation/reports/exports/persistence, PDF gating + multi-month chooser, CSV/Excel exports, theme/sidebar/compact persistence, sidebar responsive, hash routing/back-forward |
| `scenarios-settings-mobile.mjs` | R20–R22: settings/backup/delete/clear, mobile 390×844 layout/grid scroll/month filter/modal, connection panel/Retry and failed-save retry |
| `scenarios-auth.mjs` | R25–R28 (`noAuth:true`): first-run admin setup + admin-only shell + `/api/state` 403 + logout/login; user A/B workspace isolation; admin user CRUD/reset/disable/enable/delete + self/last-admin guards; mobile auth/admin overflow |
| `fixtures/` (generated) | Git-ignored runtime-generated CSV/XLSX/PDF files created by `ensureFixtures()` each E2E run |

## Conventions

- Keep `data-testid` selectors stable when editing `src/**`; prefer API/state assertions (`window.FinLens.grids[tableId]`, `window.FinLens.react.getState()`) for grid state and persisted data.
- Tests must not depend on runtime `finlens`; `tests/react-e2e.mjs` starts an ephemeral server on `finlens_e2e` and calls full test-only `resetState()` per scenario (wipes users + state on `finlens_e2e`).
- Harness auto-registers a regular test user (`e2e-user@finlens.test`) via `context.request` after creating the browser context so R01–R24 run authenticated; scenarios needing signed-out/first-run state pass `{ noAuth: true }` (R25–R28).
- Screenshots/summaries write under `test-results/react-e2e/` and `test-results/react-e2e-summary.json` (both git-ignored).
- Any scenario failure logs a screenshot; unexpected console/page errors fail the scenario except explicitly allowed aborted-network entries in R22 and expected 401/409 bootstrap/guard responses in auth scenarios.
- R15 expects the integrated combined multi-month PDF (filename, title, both months, footer, page count); R24 keeps mixed-pending chooser/“Download ready months” coverage.

## Related docs

- `tests/CONTEXT.md`
- `docs/run-react-upgrade/test-plan.md` (R01–R24 descriptions)
- `docs/run-react-upgrade/test-results.md`, `issue-log.md`
