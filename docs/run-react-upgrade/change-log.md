# Change Log — React Upgrade Run

## 2027-01-01 — Run started
- Created `docs/run-react-upgrade/` with README, plan, decisions, test plan, logs.
- Feasibility probe: AG Grid Community 34.3.1 MIT ships UMD bundle; React + Vite + ag-grid-react selected for the React migration (user override of earlier vanilla feasibility plan).
- Chosen approach: React view layer + Vite build + AG Grid React, existing core UMD modules + Node/MySQL backend retained; additive DB columns `selected_months`, `sidebar_mode`; hash routing; description simplification module.

## 2027-01-01 — Core agent (financial/parser/export/storage)
- Added `js/description.js` + `tests/unit/description.test.mjs` (deterministic simplified display name/channel, original preserved).
- Extended `js/finance/calculations.js` with `normalizeSelectedMonths`, `summarizeSelection`, selection-aware `computeMonthlyTrends`, `categoryUsage`; added `tests/unit/selection.test.mjs`.
- Extended `js/exports.js`: multi-month CSV/Excel, `Simplified Name`/`Channel` columns after `Description`, multi-month filenames, per-month PDF unchanged; tests extended.
- Extended `js/storage.js` validation/defaults for `selectedMonths`/`sidebarMode`; core/backup round-trip tests.
- MySQL `server/db.mjs`: additive `selected_months JSON NULL`, `sidebar_mode VARCHAR(12) DEFAULT 'expanded'` columns with idempotent migration; DB tests 26.
- Core result: 120 tests pass; DB 26 pass. `tests/helpers/load-core.mjs` exports `description`.

## 2027-01-01 — React migration (main)
- Installed React 18.3.1, Vite, `ag-grid-community`/`ag-grid-react` 34.3.1, Chart.js, lucide-react, jsPDF/autotable, pdfjs-dist, xlsx.
- Added `vite.config.mjs`, replaced root `index.html` with Vite entry preserving classic `/js/**` core scripts; updated `server/app.mjs` to serve `dist/index.html`, `dist/assets/**` and existing `/js/**`.
- Added `src/` application: `main.jsx`, `App.jsx`, `store.jsx` (normalize, serialized save-first commit queue, theme, toasts, connection screen), `api.js`, `theme.css`, `icons.jsx`.
- Added `src/lib/`: `format.js`, `hashRoute.js` (hash tabs + normalization), `download.js` (CSV/Excel/PDF/backup using core builders), `txFilters.js` (top filters, chips, source helpers).
- Added components: `Sidebar.jsx` (theme-aware, desktop expanded/compact, mobile labelled drawer), `Topbar.jsx` + month multi-select popover, `Modal.jsx`/ConfirmDialog, `charts.jsx` (Chart.js React wrappers, theme rebuild), `TransactionGrid.jsx` (AG Grid), `TransactionPanel.jsx`, `DrillModal.jsx`, `NarrationModal.jsx`, `EditCategoryModal.jsx` (quick picks, remember rule, original narration).
- Added views: `DashboardView.jsx` (combined selection, stats, recon, pending, charts, spotlights, breakdown, income, recent, AG Grid history, export menu/PDF chooser), `UploadView.jsx` (dropzone, password prompt, preview/metadata/duplicates/import), `TransactionsView.jsx`, `CategoriesView.jsx` (custom categories + rules CRUD), `ReportsView.jsx`, `SettingsView.jsx` (appearance, MySQL info, backup/import, delete/clear).
- Updated default category colors and palette in `js/categorization/rules.js` to blue/teal/green/slate tokens; core tests re-run 120 pass.

## 2027-01-01 — Visual QA and stabilization
- Visual smoke against built app: onboarding, sample dashboard 8 stats/5 charts/AG Grid, navigation, compact rail, month multi-select, dark theme. Fixed desktop hamburger specificity, AG Grid cell line-height/widths, selection title formatting.
- Added React E2E suite `tests/react-e2e.mjs` + `tests/react-e2e/{harness,scenarios-core,scenarios-grid,scenarios-upload,scenarios-months-theme,scenarios-settings-mobile}.mjs` covering R01–R24 (original core flows + all 7 requirements), real backend + MySQL `finlens_e2e`.
- Iterative E2E runs found and fixed:
  - AG Grid v34 `CellClickedEvent.colId` removed → actions/original modal clicks fixed via `column.getColId()` (I-03).
  - Password input autofocus added (I-04).
  - Empty grid overlay for combined filters (I-05).
  - Mobile upload label selector fix (I-06).
  - Mobile settings overflow from statements table min-content (I-07).
  - Exposed bundled Chart as `window.Chart` for chart E2E assertions (D20/I-08).
  - Harness row/ID/month helpers corrected (I-09).
- Added final polish: mobile modal screenshot waits for animation, `grid-empty-overlay` CSS, `.table-scroll { contain: paint }`.

## 2027-01-01 — Final verification
- `npm run test:all` (fresh Vite build + core + DB + React E2E): **120 core + 26 DB + 24 React E2E = 170 passed, 0 failed, 0 skipped**.
- Production build present in `dist/`; runtime server at `http://127.0.0.1:4173` serves latest hashed assets (`dist/index.html` verified via HTTP). Runtime `finlens` DB preserved (2 statements, 122 transactions, 6 rules; additive settings normalize on first React load per D17).
- Docs completed: decisions D20/D21, issue log I-01..I-09, test results, final report.

## 2027-01-01 — User-reported follow-ups (held, not fixed)
- User reported dashboard issues during review:
  - **I-10:** Category-wise Expenses tooltip shows wrong amount (`Rent: ₹0.00 (2 txns)` while count is correct) with Nov + Dec selected.
  - **I-11:** Other Expenses breakdown percentage lines appear empty/unfilled for every metric instead of filling according to percentage of expenses.
  - **I-12:** No margin between Other Expenses and Recent Transactions, so they appear stuck together instead of properly aligned.
- User instruction: only note issues for now and revert the change related to the proposed issues. Only the attempted I-10 tooltip fix (`src/components/charts.jsx`) and its temporary E2E assertion existed in code; both are fully reverted and `dist/` rebuilt from reverted source. No code changes were made for I-11 or I-12. All three issues logged as Open in `issue-log.md`; awaiting user go-ahead before any investigation/fix.
- Revert verification: reverted tooltip code restored to original `parsed` logic, temporary E2E assertion removed, runtime bundle rebuilt and served; no source changes for I-11/I-12 exist. (An interrupted test re-run after revert is not used as evidence; baseline `test:all` green remains valid because source matches the pre-tooltip-fix passing tree.)

## 2027-01-01 — Repository cleanup and documentation pass
- Removed unused legacy code/artifacts: vanilla UI modules (`js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/categoriesView.js`, `js/uploadView.js`), old `css/`, legacy `tests/e2e*` suite, unused vendor JS bundles, `PROMPT.md`; old E2E fixture generator moved to `tests/react-e2e/fixtures.mjs` with generated fixtures git-ignored.
- Kept historical docs, reorganized into `docs/planning/` (00–06, 12–15), `docs/testing/` (07, 08, 10) and `docs/records/` (09, 11); current React record remains `docs/run-react-upgrade/`; `docs/README.md` now indexes current + historical docs separately.
- `dist/` and `tests/react-e2e/fixtures/` are now git-ignored; removed `/css/` static serving, updated DB static/security tests for current assets; README updated; added root + per-directory `CONTEXT.md` guides.
- Verification after cleanup: `npm run test:all` = core 120 passed, DB 26 passed, React E2E 24 passed (170 total), 0 failed.

## 2027-01-01 — Dashboard follow-up fixes (I-10, I-11, I-12)
- **I-10 tooltip amount:** `src/components/charts.jsx` `baseTooltip` now prefers numeric `c.raw` (dataset value), then numeric `parsed`, `parsed.x`, `parsed.y`; horizontal Category-wise Expenses bars no longer read the category index (`Rent` = `₹18,000.00` Dec / `₹36,000.00 (2 txns)` Nov+Dec).
- **I-11 Other Expenses progress lines:** CSS spans `.breakdown-bar` and `.breakdown-bar-fill` set to `display:block` so percentage widths/heights render; all rows now fill according to their displayed percentage.
- **I-12 section spacing:** added `.recent-card { margin-top: 14px; }` to separate Recent Transactions from the Other Expenses/Income row.
- Added harness helper `chartTooltipLines` and regression assertions in R02 (single-month tooltip, fill widths/percentages, ≥12px gap) and R14 (multi-month tooltip).
- Verification: `npm run test:e2e` 24/24 passed; final `npm run test:all` (see test-results) 170/170 passed. Issue log I-01…I-12 all closed.

(End of run log.)
