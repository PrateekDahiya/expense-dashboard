# React Upgrade Plan

## 1. Why this run exists

The user requested a React migration because the vanilla HTML/CSS UI is becoming hard to maintain, then re-submitted seven UI requirements. Earlier feasibility work showed vanilla JS could implement them; the user explicitly decided on React for better UX and maintainability. This plan supersedes the earlier vanilla feasibility plan (kept for history under `docs/planning/15-ui-upgrade-plan.md`).

## 2. What stays and what changes

### Stays (authoritative, tested core — minimal additive changes only)
- MySQL schema/backend `server/**` with existing runtime database `finlens` and data preserved.
- Core UMD modules: `js/utils.js`, `js/parser/**`, `js/categorization/**`, `js/finance/**`, `js/storage.js`, `js/exports.js`, `js/demo.js` plus their unit tests.
- Local Node server, API contract (`GET/PUT/DELETE /api/state`, `/api/health`), managed MySQL setup, backup/import, PDF password handling, SBI PDF layout.
- Formal PDF report content and original-narration fidelity.

### Changes
- **View layer moves to React 18 + Vite + AG Grid React**, bundled locally into `dist/` and served by the existing Node server.
- New pure module `js/description.js` for simplified display names; core exports add simplified columns to CSV/Excel.
- Additive settings/DB fields: `selectedMonths`, `sidebarMode`.
- New React app source under `src/`, new React E2E suite replacing legacy vanilla-UI E2E tests.
- Legacy UI files (`js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/categoriesView.js`, `js/uploadView.js`, old CSS) and legacy `tests/e2e*` were removed during repository cleanup; only the shared core modules remain in `js/`.

## 3. Target architecture

```
index.html                      Vite entry: root div + classic core scripts + module src/main.jsx
src/
  main.jsx                      React root, global FinLens init (pdfjs worker, AG Grid modules)
  App.jsx                       providers, shell, hash routing, connection gate, view switch
  api.js                        /api/state HTTP load/save wrappers
  store.jsx                     state context, normalize/migrate, serialized async commit queue, theme, toasts, confirm dialog
  theme.css                     tokens (light/dark), base layout, sidebar, topbar, cards, forms, modals, AG Grid overrides
  icons.jsx                     lucide-react icon wrappers
  lib/
    format.js                   wrappers around window.FinLens.utils
    finance.js                  selection summaries/trends helpers around FinLens.calculations
    export.js                   PDF/CSV/Excel/backup downloads using FinLens.exports + jsPDF/autotable/XLSX
    hashRoute.js                active tab <-> location.hash
  components/
    Sidebar.jsx                 expanded/compact desktop + mobile drawer, theme tokens, no desktop hamburger
    Topbar.jsx                  month multi-select trigger, theme toggle, upload button
    MonthFilter.jsx             custom multi-select popover
    Modal.jsx                   accessible modal + confirm wrapper
    Toasts.jsx
    charts.jsx                  Chart.js React wrappers (bar/doughnut/line) + theme-aware options
    TransactionFilters.jsx      main top filters (search/category/direction/status/date range/chips)
    TransactionGrid.jsx         AG Grid React transaction table (sort, column filters, pagination, custom cells)
    EditCategoryModal.jsx       categorize/edit + quick picks + remember rule
    NarrationModal.jsx          original narration viewer + copy
  views/
    DashboardView.jsx           combined-selection summary, charts, pending, rent/tiffin, other, income, recent, history grid
    UploadView.jsx              dropzone, PDF password, preview, metadata, duplicates, import
    TransactionsView.jsx        main filters + AG Grid + export buttons
    CategoriesView.jsx          category cards, custom category modal, rules CRUD, built-in rules
    ReportsView.jsx             selected-month trends, charts, comparison + category tables
    SettingsView.jsx            theme/date order/sidebar mode, MySQL info, backup/import/clear, statements
server/app.mjs                  serve dist/index.html + /assets/** + existing /js/** (core/fonts/worker)
vite.config.js                  React plugin, build to dist
```

### Core module loading
Core UMD modules (parser/categorization/finance/storage/exports/demo) are loaded as classic scripts from `/js/**` (still served by Node). Vite production build leaves those absolute script tags and bundles only `src/` + npm dependencies (React, AG Grid React, Chart.js? Chart.js can be imported or use existing global; React code imports chart.js directly, pdfjs-dist, xlsx, jspdf, jspdf-autotable, lucide-react). PDF worker uses `/js/vendor/pdf.worker.min.js`. Poppins fonts and PDF font base64 script stay under `/js/vendor/fonts/`.

### Build & serve
- `npm run build` → `vite build` → `dist/` with hashed assets.
- `server/app.mjs`: `/` and `/index.html` serve `dist/index.html`; `/assets/**` serve `dist/assets/**`; `/js/**` and `/favicon.ico` behavior preserved from repo root; all previous sensitive-path denials remain. `/api/**` unchanged.
- `npm start` starts server using built `dist/` (error message if `dist/index.html` is missing and instructions to run `npm run build`). We will build before finishing. Final running app uses the built bundle. `test:e2e` runs a build first so tests always exercise current source.

## 4. Data and settings migration

Existing state JSON (schema v1) remains valid. Additive settings:
- `selectedMonths: string[]` — default derived from `activeMonth`/latest month; always ≥1 when statements exist; `activeMonth = selectedMonths[0]`.
- `sidebarMode: 'expanded' | 'compact'` — default `expanded`.
- MySQL `settings`: add `selected_months JSON NULL`, `sidebar_mode VARCHAR(12) NOT NULL DEFAULT 'expanded'` via idempotent column check in `ensureSchema`; no data loss, no reset of `finlens`.
- `validateState`/`defaultState` updated (optional fields accepted and normalized); backup/import carries them.
- Active tab persists in the URL hash (`#/transactions` etc.) with `history.replaceState`; no DB column.

## 5. Feature designs (summary — full copy/behavior in sections below)

### 5.1 Multi-select month filter
- Custom `MonthFilter` popover: trigger label ("December 2025", "Dec + Nov 2025", "3 months"), panel with checkboxes, txn counts, pending pills, "Select all", "Latest only", last-month guard, Esc/outside click, keyboard support, mobile width.
- Aggregation: `summarizeSelection(state, monthKeys)` sums monthly summaries; combined reconciliation = `reconcileMonth` over all selected statements (sum of equations), mismatch if any statement mismatches, unavailable if any lacks balances; per-month status chips.
- Dashboard/Transactions/Categories use combined selected months. Reports show only selected months. Cash-flow chart shows all imported months; clicking a point selects that single month. CSV/Excel combine selected months; filenames span range. PDF opens a month-chooser dialog when >1 month selected (pending months disabled) and exports one month per PDF. Import selects only the new month.

### 5.2 Sidebar dock/hamburger
- Desktop (>960px): sidebar always docked, no hamburger/menu toggle rendered/visible. Mobile (≤960px): hamburger opens expanded drawer overlay, close button/backdrop/Esc closes.

### 5.3 Tab persistence
- Hash routes `#/dashboard`, `#/upload`, `#/transactions`, `#/categories`, `#/reports`, `#/settings`; boot from hash; invalid → dashboard + normalized hash; `hashchange` supported; `history.replaceState` on navigate.

### 5.4 Sidebar theming
- CSS tokens for sidebar in both themes. Light theme: white/light-blue-tinted sidebar, dark navy/black text, dark-blue active pill, grey borders. Dark theme: deep navy/near-black sidebar, light text, light-blue active accents. No fixed navy sidebar in light mode. Brand mark uses dark-blue/light-blue gradient.
- Palette: light blue, black/near-black navy, grey, white, dark blue, green (+ red for negative financial values, amber for warnings) — tokens defined separately for light and dark.

### 5.5 Compact sidebar
- `sidebarMode` persisted. Desktop toggle button (collapse/expand icons) at brand row; compact width 76px, icon-only nav with `title` + `aria-label` tooltips, pending badge bubble, shield-only footer tooltip, hidden brand text/version. Content margin follows. Mobile drawer always expanded with labels; compact toggle hidden on mobile.

### 5.6 AG Grid tables
- AG Grid Community 34.3.1 + ag-grid-react (MIT, bundled by Vite locally) for Transactions page and Dashboard complete history only (upload preview, settings, report tables remain HTML).
- Main filters stay above grid: Search, Category, Direction, Status, From/To dates, Clear + active chips.
- AG Grid handles: sorting, per-column filters (text/number/date; single condition — Community), pagination + page size [10,25,50,100], column resize/reorder, pinned Actions, row classes, theme via `themeQuartz.withParams` reading CSS tokens.
- Columns: Date, Description (simplified name primary, channel/badges meta, View original action, original tooltip; filter matches both), Debit, Credit, Category (dot, source tag, pending/suggestion), Balance, Ref/UTR, Actions (Categorize/Edit). Default sort date desc.
- Top main filter changes update grid `rowData` in place (preserve column sort/filter), reset to page 1, update "Showing X of Y" via `onModelUpdated`. Exports still export all selected-month transactions.

### 5.7 Simplified descriptions
- `js/description.js` pure UMD parser → `{display, channel, confident, original}`. Channel detection + boilerplate/ref/bank-code/handle stripping + UPI/NEFT/POS/ATM/cheque extraction + casing + fallback cleaned original. Never invents purpose; raw stored description/categorization/PDF unchanged.
- Examples: UPI/DR/.../ZOMATO L/... SBI footer → "Zomato"; ZEPTO MA → "Zepto"; NEFT salary footer → "Salary Dec 2025 Acme Corp"; POS ABC LOCAL STORE → "ABC Local Store"; ATM cash → "ATM withdrawal".
- UI: grids/pending/recent/spotlights/breakdown/drill show simplified name + "original" viewer/tooltip; edit modal shows simplified heading + original narration; export CSV/Excel add `Simplified Name`, `Channel` columns while keeping original `Description`; PDF unchanged.
- Full requirements mapping documented in these run docs and the root `README.md` §7 (rules retained, with React UI delivery).

## 6. Phases and parallel work

| Phase | Work | Owner |
| --- | --- | --- |
| 0 | Create run docs, decisions, plan, test plan | Main |
| 1 | Core additive work: `js/description.js` + unit tests; `calculations.summarizeSelection`/multi-month trends/categoryUsage; `exports` multi-month + simplified columns; `storage` settings; `server/db.mjs` columns/migration; DB/core tests | Agent Core + Main review |
| 2 | React scaffold: deps, Vite config, index.html, api/store/theme/icons/hashRoute; server static serving dist/assets | Main |
| 3 | React shell: sidebar (expanded/compact/theme/mobile), topbar, MonthFilter, modal/toast, hash routing, settings API | Main |
| 4 | React views: Dashboard, Transactions (AG Grid), Upload, Categories, Reports, Settings | Main (Agent UI-help for independent views if parallelizable) |
| 5 | React E2E suite: new browser scenarios for core flows + all 7 items; helpers for AG Grid, month filter, sidebar, hash, simplified names | Agent E2E + Main |
| 6 | Build, run all tests, fix failures, log issues, retest; visual QA screenshots light/dark/compact/mobile/multi-month/AG Grid | Main |
| 7 | Final docs and report | Main |

The main agent owns `src/**`, `index.html`, `server/app.mjs` static serving, E2E harness unless delegated. Agents have explicit file ownership to avoid conflicts (detailed in change-log / prompts).

## 7. Test strategy

- Keep core unit suite green; add `tests/unit/description.test.mjs`, selection/summary tests, exports multi-month/simplified header tests; update expected CSV/Excel headers.
- DB suite: extend for `selected_months`, `sidebar_mode`, defaults/migration, keep existing 23 tests (adapt as needed).
- Replace legacy DOM E2E suite with a React E2E suite (Playwright, headless Chrome, real server + MySQL `finlens_e2e`, reset per scenario) covering the original features + new scenarios:
  - E2E-R01 shell/onboarding/sample/dashboard/charts/pending
  - E2E-R02 reconciliation/numbers
  - E2E-R03 chart drill-down/month selection
  - E2E-R04 pending resolve + remember rule + persistence
  - E2E-R05 categorize/edit from AG Grid + quick picks
  - E2E-R06 custom categories CRUD
  - E2E-R07 rules CRUD/apply-now/toggle
  - E2E-R08 main filters + AG Grid sort/column filter/pagination/page size/empty state
  - E2E-R09 CSV upload/preview/metadata/import
  - E2E-R10 XLSX + text PDF upload/import
  - E2E-R11 failing uploads + PDF password prompt (wrong/correct/privacy) [may split R11/R12]
  - E2E-R12 duplicate re-upload/override
  - E2E-R13 multi-month reports
  - E2E-R14 PDF gating/download + multi-month PDF chooser
  - E2E-R15 exports CSV/Excel (incl. simplified columns/multi-month)
  - E2E-R16 theme light/dark/system applies to sidebar + grid, persists
  - E2E-R17 settings/date order/backup/delete/clear
  - E2E-R18 mobile (drawer expanded, no overflow, modal)
  - E2E-R19 server-required/offline retry
  - E2E-R20 hash tab persistence/deep links
  - E2E-R21 multi-select month filter combined views + last guard + persistence
  - E2E-R22 sidebar compact mode/tooltips/pending badge/persistence
  - E2E-R23 simplified transaction names/original viewer/search by original
- `npm run test:all` runs build + core + DB + React E2E; all must be green before finishing.
- Visual QA screenshots: light/dark dashboard, light/dark sidebar, compact sidebar, multi-select popover open, AG Grid with column filter, original narration modal, upload preview, reports, settings, mobile.

## 8. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| Big-bang React rewrite breaks features | Port view-by-view against existing core modules + E2E flows; keep old core tests; verify every requirement with browser tests |
| Vite bundle + classic core scripts path issues | Explicit server routes for dist + `/js/**`; test built app through real server in E2E; production build checked manually |
| AG Grid theming/API version differences | Pin ag-grid-community/ag-grid-react 34.3.1; theme via `themeQuartz.withParams` and CSS overrides; visual checks light/dark |
| Multi-month semantics ambiguities | Decisions file records aggregation rules, PDF chooser, exports; unit tests encode them |
| MySQL schema change corrupts data | Additive columns only with idempotent migration; never drop tables; runtime `finlens` untouched by tests; backups remain |
| PDF/worker/bundle import issues | Keep vendored worker path; test PDF upload (text + password) and PDF export in E2E |
| E2E selectors | Add stable `data-testid` attributes in React + AG Grid API helpers; no reliance on legacy DOM |
| Time | Parallelize independent core/description/E2E work with agents; keep code concise, shared components; no unrelated refactors |

## 9. Definition of done

1. React app served at http://127.0.0.1:4173 with existing MySQL data preserved and the new settings persisted.
2. All 7 requested changes work in the browser on desktop + mobile, in light + dark themes, and are visibly polished with the light-blue/black/grey/white/dark-blue/green palette.
3. All unit, DB and React E2E suites pass (`npm run test:all`, exit 0); issue log has no open defects.
4. Docs in this folder (plan, decisions, test plan, change log, issue log, test results, final report) are complete and accurate, including any limitations.
5. App left running (or clear `npm start` instructions) and final report gives go/no-go.
