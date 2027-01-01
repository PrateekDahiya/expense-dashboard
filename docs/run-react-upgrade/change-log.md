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

## 2027-01-01 — Backlog item U-01: persistent Reconciled banner
- User added backlog item disliking the always-visible large Reconciled block at the top of the Dashboard.
- `src/views/DashboardView.jsx`: added `reconEquation`/`reconChipTooltip`; replaced the reconciled-state banner with a compact green `Reconciled` chip in the hero meta row whose tooltip carries the equation and per-month statuses. `ReconBanner` now renders only for mismatch/unavailable or when duplicate/integrity warnings exist. Added `.chip.good` style.
- Updated React E2E assertions (helper `assertReconciled`) across R01/R02/R09/R10/R14 to expect the chip and no persistent banner; E2E 24/24 pass. BACKLOG item moved to Done.

## 2027-01-01 — Backlog U-02/U-03/U-04: hover polish, themed scrollbars, UX review
- **U-02 hover effects:** added subtle lift + border/shadow transitions to stat/chart/spotlight/category/step/KPI/builtin/settings cards and upload notes; `.card` gets hover border/shadow; pending/drill items get hover backgrounds. Added R01 hover-lift assertion.
- **U-03 themed scrollbars:** added thin theme-token scrollbars globally (`*`, webkit pseudo-elements) and targeted AG Grid horizontal/vertical scroll viewports (8px, rounded, hover accent) so light/dark themes apply.
- **U-04 UX review:** captured desktop light/dark/compact + mobile screenshots of all six views, filter popup, month popover and edit modal; ran overflow/clipped-text/button-size diagnostics. Created separate `docs/ux-review/` with `README.md`, `CONTEXT.md`, `review.md` and `issues.md` (10 open UX findings UX-01…UX-10). No page overflow or console errors found; functional E2E remains 24/24.
- README/docs updated with UX review links; BACKLOG updated.

## 2027-01-01 — Backlog U-05/U-06: chart axis units + toast verbosity
- **U-05 chart markers:** fixed `formatINRShort` in `js/utils.js` so paise values format as k (<1L), L (<1Cr), Cr (≥1Cr) with correct thresholds/divisors (previously ₹94.3k displayed as ₹94.3L). Applies to Dashboard and Reports axes. Added `tests/unit/format.test.mjs` and R01 axis tick assertions.
- **U-06 toast spam:** added `src/lib/toastConfig.js` (`important` default / `all` / `off`; override by `?toasts=` or `window.FINLENS_TOAST_MODE`). `store.showToast` now suppresses minor notifications and allows errors + `priority='main'` calls (imports, exports/PDF, backup/restore, statement delete, clear, sample load, data-changing rule/delete warnings). R17/R18 verify theme/compact are silent by default and `?toasts=all` re-enables them; README documents the config.

## 2027-01-01 — UX review fixes (UX-01, UX-02, UX-06, UX-08)
- UX-01: AG Grid Category column minWidth 210; `.ag-theme-finlens .cell-cat` badge/text/suggestion wrap with `overflow-wrap:anywhere`; R08 asserts no horizontal clipping.
- UX-02: `.cell-orig` min-height 24px + padding; `.toast-close` 24×24 target; R08 asserts button height ≥22px.
- UX-06: mobile month filter trigger shows short label (`Dec 2025` / `2 mo`) with max-width 126px; long label hidden only at phone breakpoint; R21 asserts it.
- UX-08: removed duplicate single-month reports callout; `.report-chart-grid` `align-items:start`; R19 asserts the hint appears once.
- E2E 24/24 pass; UX issue list updated (6 open issues remain).

## 2027-01-01 — UX review fix UX-03: mobile transaction filters
- `src/components/TransactionPanel.jsx`: added `More filters` toggle on phones; status select and From/To row marked `.tx-advanced`, hidden by default at ≤640px and revealed when expanded. Search, category and direction remain visible.
- `src/theme.css`: mobile-only toggle/expansion styles; desktop layout unchanged.
- R21 asserts advanced filters collapsed by default, revealed on toggle, collapsed again. E2E 24/24 pass; UX issue list updated (5 open).

## 2027-01-01 — UX review fixes UX-04, UX-05, UX-07
- UX-04/UX-05: added `.table-scroll-hint` mobile-only “Scroll sideways…” hints, focusable `table-scroll` regions with aria-labels, and sticky first-column styling for report + statements tables; R21 asserts hints.
- UX-07: `CategoriesView` now has a search box (`category-search`) filtering cards by name/description/kind with result count, clear button and no-match state; `.category-toolbar`/`.category-search` styles; R06 verifies search/clear.
- E2E 24/24 pass; UX issue list now has 2 remaining open items (UX-09 toast overlay, UX-10 mobile legend).

## 2027-01-01 — Backlog U-07: combined multi-month PDF download
- Added `pdf-lib` dependency and `exportPdfForMonths` in `src/lib/download.js`: builds each month with the unchanged core `buildPdfReport`, merges pages chronologically, downloads one `FinLens_Report_<oldest>_to_<newest>.pdf`.
- `js/exports.js` `reportFilename` accepts month arrays (UTIL-02 tests added).
- `DashboardView`: all-ready multi-month selection now downloads directly (no chooser); mixed pending opens chooser with per-month buttons + “Download ready months (N)”+ `pdfBusy` guard; titles/toasts updated.
- R15 verifies combined PDF filename, `%PDF`, EOF, merged page count > single month and toast; R24 verifies mixed pending chooser “Download ready months”; core 122 pass, E2E 24/24 pass.

## 2027-01-01 — Backlog U-08: modern finance-platform UI refresh
- Refreshed tokens/presentation in `src/theme.css`: neutral canvas with soft radial accents, floating rounded topbar, gradient dashboard hero, uppercase stat labels with larger bold figures, softer 18–24px cards/buttons, refined light/dark palettes and sidebar; removed left stat accent bars in favor of tinted icon tiles.
- Preserved all data-testids/layout behavior and full functionality; re-ran UX capture (no overflow/clipped text, zero console errors) and `npm run test:all` (122 core + 26 DB + 24 E2E = 172 pass).

## 2027-01-01 — UX review fixes UX-09, UX-10 (all UX issues closed)
- UX-09: moved `.toast-root` from bottom-right to top-right below the floating topbar (`top:84px`, mobile `top:78px`) so important toasts no longer cover pagination/sticky actions/rows.
- UX-10: Reports category-trend legend on ≤640px filters to top 7 categories + Pending (all bars still hoverable/clickable); subtitle updated. E2E 24/24 pass.

## 2027-01-01 — Backlog U-09/U-10: multi-user auth/admin accounts + integrated combined PDF
- Planned first in `docs/feature-plans/user-accounts-and-combined-pdf.md` (revised to reserve/claim existing runtime data specifically for `dahiyaprateek27@gmail.com`).
- **U-09 backend:** new `server/auth.mjs` (scrypt password hashing, hashed opaque sessions + HttpOnly cookie, auth/admin APIs, user management, legacy claim), additive `users`/`user_sessions`/`user_settings` + nullable `user_id` schema migration in `server/db.mjs`, user-scoped state functions and auth-gated `/api/state` + `/api/auth/*` + `/api/admin/users*` in `server/app.mjs`, test reset hooks in `server/db.mjs`/`tests/serve.mjs`; DB tests extended to 35.
- **U-09 frontend:** `src/api.js`, `src/store.jsx` auth lifecycle, new `AuthView.jsx` (setup-admin/login/register) and `AdminView.jsx` admin-only shell, sidebar user card/sign out, responsive light/dark styling, React E2E auth scenarios R25–R28 + auto-registered test user in harness.
- **U-10:** new `buildCombinedPdfReport` integrated multi-month PDF + download wiring, removed `pdf-lib` merge/dependency, CPDF unit tests + updated R15.
- **Verification:** `npm run test:all` → core 125, DB 35, React E2E 28 (188 passed, 0 failed). Runtime `finlens` data preserved; existing rows remain unowned until `dahiyaprateek27@gmail.com` is created.

## 2027-01-01 — UI improvements UI-01…UI-16 (user: "do all")
- Planned in `docs/feature-plans/ui-improvements-plan.md` after the UI review proposals in `docs/ux-review/ui-improvements.md`; all 16 implemented:
  - Sidebar profile popover (UI-01); admin mobile cards + desktop summary/action layout (UI-02/03); top-center toasts (UI-04); dashboard jump chips/balanced columns (UI-05); gradient charts/soft dark palette/single-month compact charts (UI-06); grouped 8 stat cards (UI-07); top-8 + Other category chart with Show all + multi-category drill filter (UI-08); compact Transactions toolbar with inline meta/totals (UI-09/11); grid density toggle via `src/lib/gridDensity.js` (UI-10); compact single-month Reports + KPI icons (UI-12); grouped collapsible Categories sections (UI-13); centered Settings with section chips (UI-14); password show/hide + strength + sticky admin modal footer (UI-15); typography/transitions/skeleton/focus polish (UI-16).
- E2E tests updated for new interactions (profile menu logout, admin mobile cards, balanced dashboard layout, density/show-all/compact UI assertions); `npm run test:all` → core 125, DB 35, E2E 28 (188 passed). Screenshots re-reviewed for desktop light/dark and mobile auth/admin.

(End of run log.)
