# Important Decisions — React Upgrade Run (2027-01-01)

Only material decisions are recorded here. Minor implementation details live in the change log. Each decision was made autonomously during the overnight run, choosing the recommended path.

---

## D1 — Migrate the view layer to React 18 + Vite + AG Grid React, keep the core modules and MySQL backend
**Decision:** Build a React 18 single-page app with Vite, AG Grid React, Chart.js, lucide-react icons, and the existing npm libraries (`pdfjs-dist`, `xlsx`, `jspdf`, `jspdf-autotable`). Keep all financial/parser/categorization/export/storage-validation logic in the existing, unit-tested UMD modules loaded from `/js/**`; React replaces only the view/state layer.
**Why:** The user explicitly chose React after the vanilla plan, citing breaking HTML/CSS and better UX. Rewriting the financial core would add risk and invalidate 95 core tests; keeping it preserves proven paise-exact logic, SBI/PDF parsing and PDF export. Vite gives a clean React build while the existing Node server keeps serving the app and MySQL data.
**Alternatives rejected:** React via CDN/Babel (poor structure), full rewrite of core to ESM (risk/time), staying on vanilla (user override).
**Impact:** New `src/**`, `vite.config.js`, built `dist/**`, server static routes extended; legacy view files remain unreferenced. `npm run build` is required before serving (we will prebuild).

## D2 — Multi-month selection: aggregate Dashboard/Transactions/Categories; restrict Reports; PDF stays per month
**Decision:** `settings.selectedMonths` (array) is the global filter; at least one month stays selected. Dashboard, Transactions and Categories aggregate selected months additively (sums of independent month equations; combined reconciliation uses `reconcileMonth` over all selected statements with per-month status). Reports only include selected months. Cash-flow line still shows all imported months; clicking a point selects that single month. CSV/Excel pair combine selected months; filenames span range. When >1 month is selected, `Download PDF` opens a month chooser and exports one month at a time (months with pending items disabled). Importing selects only the new month.
**Why:** Users expect a global filter to filter all views. Aggregating additive totals keeps financial accuracy; a combined single closing narrative for multiple months would be misleading, so reconciliation remains the sum of statement equations with per-month visibility. Combining months in one PDF would violate the per-month report requirement and pending-gating logic.
**Alternatives rejected:** Multi-select only affecting Transactions/Reports (inconsistent global filter); combined single PDF (confusing, breaks pending semantics); latest-selected-month-only dashboard (user chose global multi-select).
**Recorded in:** core `summarizeSelection`, React views, docs/run-react-upgrade/plan.md §5.1.

## D3 — Persist only `selectedMonths` and `sidebarMode` additively in MySQL; active tab uses URL hash
**Decision:** Schema version stays 1. MySQL `settings` gains `selected_months JSON NULL` and `sidebar_mode VARCHAR(12) DEFAULT 'expanded'` via idempotent column checks + `ALTER TABLE`. `activeMonth` remains the newest selected month for backward compatibility and older backups. `validateState` accepts/normalizes optional new fields. The active tab is encoded in the URL hash (`#/transactions` etc.) using `history.replaceState`; no DB column or localStorage is used for routing.
**Why:** Additive columns preserve the existing `finlens` data with zero destructive migration. Hash routing is the simplest reliable way to survive refresh and enables deep links; React state alone would reset on refresh. Keeping `schemaVersion` 1 avoids breaking existing backups/DB meta and tests.
**Alternatives rejected:** Schema v2 bump (unnecessary breakage); localStorage for sidebar/tab (user previously chose MySQL over localStorage); storing tab only in memory (fails requirement 3).

## D4 — AG Grid scope and division of filtering work
**Decision:** Use AG Grid Community 34.3.1 + ag-grid-react (MIT) for two transaction grids: **Transactions page** and **Dashboard complete transaction history**. Main filters remain above the grid: Search, Category, Direction, Status, From/To dates, Clear, active chips. AG Grid handles sorting (header clicks), column filters (single-condition text/number/date — Community), pagination + page size, column resize/reorder, pinned Actions; the old sort select and custom pagination/footer are removed. Column filter on Description matches simplified name + original narration + reference. Upload preview, Settings statement list and Monthly Reports tables stay semantic HTML tables.
**Why:** AG Grid's value is highest on the large transaction tables; the preview needs custom editable Include controls and the report/settings tables are small/formal and already print/copy friendly. Keeping main filters at top preserves quick access while AG Grid replaces low-value top controls (sort, page navigation) and adds column filters. Community-only features avoid license issues.
**Alternatives rejected:** AG Grid everywhere (overkill/regression risk); Enterprise filters (no license).

## D5 — Simplified descriptions are presentation-only; original data untouched
**Decision:** New `js/description.js` deterministically derives `{display, channel, confident}` from the original narration. It strips channel tokens, UPI/NEFT codes, handles, bank/network codes, trailing SBI boilerplate (`AT … BUS STAND ROAD… WDL TFR`) and trailing truncated fragments; extracts merchant/payee segments; title-cases ALL-CAPS; falls back to a cleaned/truncated original with `confident:false` when uncertain. It never invents purposes or hardcodes individual names. Stored `description`, parser output, categorization input, reconciliation and PDF report narration stay original. UI shows simplified primary + "View original" modal/tooltip/context; Edit modal shows both. CSV/Excel keep original `Description` and add `Simplified Name`, `Channel` columns. PDF stays unchanged.
**Why:** The brief mandates preserving original narrations and never inventing details. A pure derived field satisfies the user's readability request without compromising auditability or breaking categorization/export tests.
**Alternatives rejected:** Mutating stored descriptions (violates accuracy requirements); simplifying only by CSS truncation (still hides meaning); including simplification in PDF (formal report must show original narration; tests depend on it).

## D6 — Visual palette and sidebar theming
**Decision:** Adopt a strict token palette: light blue, black/near-black navy, grey, white, dark blue, green (plus red for negative amounts and amber for warnings as required by the original finance UI). Light theme: light blue-grey app background, white surfaces, near-black text, grey secondary, dark-blue primary, green income/positive, light-blue highlights, **white/light-blue sidebar** with dark text and dark-blue active pill. Dark theme: near-black/dark-blue background, dark-navy surfaces, white/light text, grey secondary, light-blue primary/highlights, green positive, **deep-navy sidebar** with light text. Sidebar fully follows theme tokens (requirement 4). Compact sidebar uses the same tokens.
**Why:** User explicitly set the palette and requested theme-aware sidebar. Removing fixed navy from light mode makes theme switching visible and keeps the app coherent. Keeping red for debits preserves financial semantics from the original brief.
**Alternatives rejected:** Keeping navy sidebar in both themes (fails requirement 4); dropping red (breaks debit/credit color convention).

## D7 — Compact sidebar is desktop-only; mobile drawer is always expanded
**Decision:** `settings.sidebarMode` (`expanded` | `compact`) affects the docked sidebar above 960px only. Compact = 76px icon-only rail with tooltips/aria labels, icon pending badge, shield-only footer, collapse/expand toggle. On ≤960px the off-canvas drawer always shows labels and the compact toggle is hidden. Desktop never shows the hamburger toggle; mobile always does.
**Why:** Icon-only navigation in a mobile overlay would be poor UX and tooltips don't exist on touch. Requirement 2 (no menu button when docked) and requirement 5 (compact version) are both satisfied cleanly.
**Measured widths:** desktop expanded 252px, compact 76px, mobile drawer 268px (existing mobile CSS width retained), mobile compact preference never hides labels.

## D8 — Breakpoint and responsive behavior
**Decision:** Docked sidebar above 960px, off-canvas mobile drawer at ≤960px. At 900px the hamburger is hidden because the sidebar is docked; the toggle appears only ≤960px. (The old app used 900px; React uses 960px to reduce cramped docked layouts.)
**Why:** Gives the expanded sidebar + content more room and aligns with typical tablet breakpoints. No user requirement fixed the breakpoint.
**Note:** E2E tests assert 1440/1024 docked, 900 mobile drawer (since 900 ≤ 960). Requirement 2 says larger screens; 900px is within drawer mode by this decision.

## D9 — Preserve runtime data; tests use separate databases; core schema additive only
**Decision:** Never reset or rewrite the runtime `finlens` database during this run. Schema migration only adds two nullable/defaulted settings columns. DB tests use `finlens_test`; React E2E resets only `finlens_e2e`. Existing backups remain importable (missing new settings fields are defaulted client-side).
**Why:** User explicitly required keeping current local SQL data. Additive migration + separate test DBs guarantees safety.

## D10 — Keep existing MySQL/backend API and storage models; no backend framework migration
**Decision:** Keep `server/*.mjs` (http + mysql2, managed MySQL 8.0.46 instance on 127.0.0.1:3307), `/api/state` full-state GET/PUT/DELETE, the normalized schema, and `js/storage.js` async HTTP backend. React uses `loadState`/`saveState` from `FinLens.storage` plus a serialized save-first commit queue in the store. Extend `server/app.mjs` static serving to deliver built `dist/` assets alongside existing `/js/**` core files.
**Why:** Preserves all existing data and the validated transactional persistence layer, and limits risk. A new backend was not requested.

## D11 — Legacy E2E suite is replaced by a new React E2E suite; core/DB suites remain authoritative
**Decision:** The 21 legacy DOM-bound Playwright scenarios target the old vanilla UI and are superseded. We will keep the old files archived under `tests/legacy-e2e/` (optional, or leave unreferenced) and create a new React E2E suite (`tests/react-e2e.mjs` + helpers/scenarios) that covers the original core flows plus all seven new requirements, using stable `data-testid`s and AG Grid API helpers. `npm run test:e2e` runs the React suite. Core unit tests (with added description/selection/export tests) and MySQL DB tests (extended) remain.
**Why:** Patching 21 selector-heavy legacy tests against a new React DOM would cost more than rewriting them around stable hooks; the new suite can cover the same functionality and the 7 changes. Financial logic is still verified by the core suite.

## D12 — AG Grid theme via Theming API with computed CSS tokens; Community modules only
**Decision:** Register `AllCommunityModule`; build grid theme per render using `themeQuartz.withParams()` populated from computed CSS variables (surface, ink, border, primary, green, muted, hover, fonts), and supplement row/cell layout with our CSS. No AG Grid Enterprise modules, Set Filter, or multi-condition filters. If a specific theme param name differs in 34.3.1, use the closest supported param + CSS variable overrides (verified by visual tests).
**Why:** Keeps light/dark consistent with the custom palette, avoids extra AG Grid CSS theme downloads, and stays license-clean.

## D13 — Build and serve model
**Decision:** Vite outputs to `dist/`. `index.html` (Vite entry) loads classic core scripts from `/js/**` and `/src/main.jsx`; built index references `/assets/**`. The Node server serves `/` and `/index.html` from `dist/index.html`, `/assets/**` from `dist/assets/**`, and keeps serving `/js/**` from the repo root (core modules, worker, fonts). `npm start` requires a build (we build before finishing and check dist presence with a clear error). `npm run test:e2e` triggers a fresh build.
**Why:** React/Bundler is required for JSX/npm imports; keeping core UMD scripts avoids rewriting tested logic; the existing server can expose both without moving files.

## D14 — No React Router dependency; tiny hash hook
**Decision:** Use a ~30-line hash routing hook instead of React Router. Views are a fixed six-tab enum, so a router library adds weight without benefit.
**Why:** Simpler, fewer dependencies, deterministic refresh/deep-link behavior.

## D15 — Keep original PDF report content; new exports column order fixed
**Decision:** PDF report remains untouched. CSV/Excel transactions exports insert `Simplified Name` and `Channel` immediately after `Description` (original `Description` unchanged), before `Debit`. Multi-month exports add rows with existing `Month` column; filenames use `YYYY-MM_to_YYYY-MM` for non-contiguous or multi-month selection (single range when contiguous; dates ordered oldest→newest or selection order sorted ascending for filename). `exports.buildTransactionsCsv`/`buildTransactionsWorkbook` accept string or string[] for month selection.
**Why:** Preserves formal reporting requirements; gives users the simplified names where data is exported without losing original narration; additive columns keep downstream parsing predictable.

## D16 — API compatibility and test fixtures
**Decision:** Existing `page.evaluate(() => FinLens.app....)` test hooks from the old UI are not preserved as a public contract; React tests use DOM `data-testid` and HTTP API. However `/api/state` contract and `window.FinLens` core utilities remain available. Runtime export helpers use the same pure builders as core tests.
**Why:** Avoids building a fake legacy bridge; tests should verify real user-facing behavior and stable attributes.

## D17 — Migration of old React state during load
**Decision:** `normalizeState` runs on load and before every save: validates `selectedMonths` against statements, defaults from `activeMonth`/latest, enforces at least one month when statements exist, sets `activeMonth = selectedMonths[0]`, defaults `sidebarMode` to `expanded`, `theme`/`dateOrder` defaults. This also upgrades pre-existing MySQL state without a manual migration.
**Why:** Ensures backward compatibility and prevents invalid month selections.

## D18 — Original narration viewer is a modal, not a browser alert/tooltip only
**Decision:** Grid/cells have an inline "View original" button opening a modal with the exact original narration (monospace, copy button), and tooltips/cell titles also contain the original. Pending/recent/spotlight/breakdown/drill items expose the same viewer or title tooltip. Edit modal displays both simplified name and full original.
**Why:** Accessible on touch (no hover tooltips), copyable for support/disputes, and precise.

## D19 — Tests and final verification are blocking
**Decision:** Do not finish until: unit tests, MySQL DB tests and React E2E suite all pass after a fresh production build; visual screenshots reviewed for light/dark/compact/mobile/multi-select/AG Grid/original viewer; docs in this folder complete. Any failure found is logged and fixed/retested; no limitations hidden.
**Why:** User asked for a complete overnight run and will read the decisions file in the morning.

## D20 — Test/observability hooks: expose the bundled Chart class alongside React/grid handles
**Decision:** `src/components/charts.jsx` assigns `window.Chart = Chart` so Chart.js instances created by the bundled app can be inspected (`Chart.getChart(canvas)`) by the React E2E suite and debugging scripts. This sits beside `window.FinLens.react.getState()` and `window.FinLens.grids[tableId]`; no legacy `window.FinLens.app` bridge was added (D16 still holds).
**Why:** Vite bundles Chart.js as an ES module rather than loading the UMD global; E2E chart drill clicks, cash-flow month clicks and theme rebuild assertions need the actual chart instance and geometry. Exposing the already-loaded class is a one-line hook with no runtime cost.

## D21 — Built SPA requires the local HTTP server; `file://` is not a supported runtime
**Decision:** The Vite production build keeps root-absolute `/assets/**`, `/js/**` and font paths and is served by the local Node server as decided in D10/D13. Opening the built `index.html` directly via `file://` is unsupported. The server-required path (R22) is verified by aborting `/api/state` requests, asserting the connection panel and Retry recovery, and separately aborting a PUT to verify failed saves keep state/modal intact.
**Why:** MySQL persistence and the existing API are authoritative; rewriting asset paths for `file://` would add fragility and still leave persistence unavailable. Original app already required the local server. Recorded as a tested limitation rather than pretending `file://` works.

## D25 — Multi-user accounts, auth and admin role separation
**Decision:** Add local accounts with roles `user` and `admin`. Users register with email + password (8–128 chars) stored as `crypto.scrypt` hashes and receive HttpOnly, SameSite=Lax session cookies whose opaque tokens are stored SHA-256-hashed with 7-day expiry. `/api/auth/*` covers status/setup-admin/register/login/logout/me; public registration only creates `user`, first admin is created once via `/api/auth/setup-admin`. All financial state tables gain nullable `user_id`; `user_settings` holds per-user preferences; `/api/state` is scoped by session user and returns 401 unauthenticated / 403 for admins. Admins get `/api/admin/users*` user-management only (safe fields, self/last-admin guards) and never receive transaction data/counts. Existing unowned rows/settings are claimed atomically only when account `dahiyaprateek27@gmail.com` is created (registration or admin create); admin accounts never claim, other users see empty workspaces.
**Why:** User requested per-user data isolation, login/register/auth, and an admin who manages accounts but cannot access any transactions. Additive nullable `user_id` migration preserves runtime `finlens` data; email-scoped claim moves current data to the requested owner without resetting DB. Server-side 403 enforcement prevents admin leakage regardless of UI.
**Verification:** DB-27…DB-35 + R25–R28; full suite green.

## D26 — Integrated combined multi-month PDF (supersedes D23 implementation)
**Decision:** Multi-month PDF is built as ONE integrated report by new core `buildCombinedPdfReport` (cover, combined overview, month-by-month summary with totals, spending-by-category matrix, combined rent/tiffin/income/reconciliation and combined transaction history with Month column). `exportPdfForMonths` calls it once; `pdf-lib` merge of separate monthly PDFs and the dependency were removed. Single-month `buildPdfReport` output is unchanged. Pending gating and mixed-pending chooser (“Download ready months”) remain.
**Why:** User clarified concatenated monthly reports are not acceptable; one combined report is more useful and avoids repeated sections. Reusing core PDF helpers keeps styles/accuracy consistent and preserves existing single-month behavior/tests.
**Verification:** CPDF-01…03 + updated R15 combined content assertions; full suite green.

## D24 — Modern finance-platform UI refresh (visual direction)
**Decision:** In response to user backlog U-08 (“don't like the UI, take reference from other finance platforms”), refresh the visual system using common modern personal-finance dashboard conventions: neutral off-white/dark canvas with subtle radial accent glow, floating translucent topbar with rounded corners, gradient hero summary card on Dashboard, refined white/navy cards with soft shadows/rounded 18–24px corners, uppercase small stat labels with larger tabular figures, pill-like buttons/month trigger, cleaner light/dark color tokens and sidebar. Existing layout structure, data-testid attributes, calculations and flows remain unchanged.
**Why:** User did not name a specific product; safest interpretation is a palette/spacing/hierarchy modernization aligned with popular finance apps without altering information architecture or breaking workflows/tests.
**Verification:** Re-captured UX screenshots (no horizontal overflow/clipped text), diagnostics no console errors, R17 theme tokens/brightness checks pass, R21 mobile checks pass, full suite green.

## D23 — Multi-month PDF downloads merge per-month reports into one PDF
**Decision:** When multiple selected months are all ready (no pending items), `Download PDF` now directly downloads one combined PDF named `FinLens_Report_<oldest>_to_<newest>.pdf`. Implementation: each month is still rendered by the unchanged core `buildPdfReport` (so per-month report content/original narrations stay identical), then `src/lib/download.js` merges the PDFs in chronological order with `pdf-lib`. When some selected months have pending items, the existing chooser still opens with pending months disabled and per-month buttons, plus a “Download ready months (N)” action that merges all ready months. `reportFilename` in `js/exports.js` now accepts a month array (same oldest→newest naming convention as transaction exports).
**Why:** User asked to allow downloading PDFs for multiple months, not only one month at a time. Reusing the tested per-month builder preserves report layout/accuracy while merging gives a single convenient file; blocking pending months preserves the existing clarification gate.
**Alternatives rejected:** Combining months into one financial equation inside the report (misleading; months have separate statements); zip of PDFs (extra step for users); disabling multi-month until all pending resolved even when some months are ready (worse mixed-state UX).

## D22 — User-directed hold on newly reported dashboard issues
**Decision:** When the user reported the Category-wise Expenses tooltip amount bug, the Other Expenses progress-line bug, and the missing margin between Other Expenses and Recent Transactions, they instructed us to note issues only, not work on them yet, and revert the issue-related change. Only the attempted I-10 tooltip fix existed in code (plus its temporary E2E assertion); it was fully reverted in source and `dist/` rebuilt. No code was ever changed for I-11 or I-12. All three issues are logged as Open in `issue-log.md` (I-10, I-11, I-12). No investigation or fix will proceed until the user says so.
**Why:** User explicitly requested a freeze and revert during review.
**Update:** Hold lifted — user asked to continue with the issues. I-10/I-11/I-12 were fixed, regression-covered (R02/R14) and closed in `issue-log.md`.
