# 00 — Project Plan

**Project:** FinLens — Personal Finance & Bank Statement Analyzer
**Source brief:** `PROMPT.md`
**Status:** COMPLETE - implementation built through Phase 8; persistence migrated to local MySQL (plan revision 3); PDF password prompt + SBI Summary layout verified; parallel workstreams executed; UI copy reduction pass (plan 14) applied; final verification 139 tests passed (see docs/11-final-report.md and docs/14-ui-copy-plan.md).
**Date:** 2026-12-31
**Plan revision:** 3 — (a) verification phase re-organized into parallel subagent workstreams at the user's request after the single-agent run was interrupted; (b) persistence replaced by a local Node.js + MySQL backend per explicit user override ([13-mysql-backend.md](13-mysql-backend.md)), superseding the earlier localStorage/no-backend constraint. Build scope, data rules and financial definitions below are otherwise unchanged.

---

## 1. Goal and success criteria

Build a complete, working local web app that lets a user upload monthly bank statements (PDF, CSV, XLS/XLSX), verify extracted transactions, categorize them with user assistance for ambiguous cases, explore an accurate monthly dashboard, compare months, and export CSV / Excel / PDF reports.

Success means:

- Every number on screen and in reports is derived from statement values and reconciles to the statement.
- Original narrations and amounts are preserved; nothing is silently changed or invented.
- Unclear personal transfers and unknown credits/debits are never guessed into a category.
- A final PDF can be generated only after every pending clarification is resolved.
- Every control in the UI works: upload, preview, import, categorize, rules, charts, filters, month switching, exports, settings.
- The app runs locally with `npm start`: a local Node.js server (`http://127.0.0.1:4173`, loopback only) serving the static app and a JSON API backed by a local MySQL 8.0 database; nothing leaves the computer, and no external network call is made.

## 2. Key decisions

| Area | Decision | Why |
| --- | --- | --- |
| App name / namespace | **FinLens**, global namespace `window.FinLens` | Clean product identity; modules attach to one namespace. |
| Module format | Classic scripts with UMD-style wrappers (browser global + `module.exports`); server modules are ESM `.mjs` | Shared core modules are unit-tested in Node and used in the browser; server code runs under Node. |
| Runtime | Static HTML/CSS/JS served by a local Node.js HTTP server (no framework, no build step). `npm start` is the only supported run path; `file://` is unsupported | API persistence and safe static serving require HTTP; still fully local and offline (loopback only). |
| Money representation | Integer **paise** everywhere (`*Paise` fields) | Eliminates floating-point drift. 1 rupee = 100 paise. |
| Persistence | **Local MySQL 8.0** (via `mysql2`) managed by the local Node server: normalization into relational tables (`meta`, `settings`, `statements`, `transactions`, `custom_categories`, `rules`) with JSON columns for metadata/extraction/raw. Default managed instance on `127.0.0.1:3307` (`server/mysql-data`, app user `finlens`, DBs `finlens`/`finlens_test`/`finlens_e2e`); external MySQL override via env (`FINLENS_DB_EXTERNAL=1`, `npm run setup-external`). JSON backup/restore in Settings kept | Explicit user override ("Replace localStorage with MySQL") supersedes the original no-backend/localStorage decision; see [13-mysql-backend.md](13-mysql-backend.md). The existing MySQL80 service on 3306 is not touched by default (root password unknown), hence the managed instance. |
| PDF reading | PDF.js 3.11.174 (local bundle), coordinate-based text extraction, modular layout registry (`sbi-summary-v1`, `column-header-v1`, `date-first-v1`); optional in-memory password unlock | Handles text PDFs including password-protected PDFs (password entered on the website, never stored); OCR is out of scope but detection and extension point are included. |
| Tabular reading | Custom robust CSV parser + SheetJS 0.18.5 for XLS/XLSX, both feeding one shared tabular normalizer | One place for date/amount/metadata logic; new banks handled by synonyms, not a new parser. |
| Charts | Chart.js 4.6.4 (local bundle) | Required; click handlers wired to transaction drill-down. |
| Report PDF | jsPDF 2.5.2 + jsPDF-AutoTable 3.8.4 (local bundles) + embedded Poppins TTF for the ₹ glyph | Client-side PDF with correct INR symbol and landscape tables. |
| Excel export | SheetJS | Already vendored; supports styled-enough workbook with Summary + Transactions sheets. |
| Icons / fonts | Inline SVG icon set; bundled Poppins files served via `@font-face` | No runtime network dependency. |
| Theme | Light + dark + system, CSS variables, persisted | Required "if practical"; low cost with a token system. |
| Demo data | In-app "Load sample data" action; every sample statement/transaction flagged `isSample` and visibly badged | Optional, clearly labelled. |

### Dependency pre-flight already performed before this plan was requested

Downloaded and staged in `js/vendor/` (no application code yet): Chart.js 4.6.4, PDF.js 3.11.174 (`pdf.min.js`, `pdf.worker.min.js`), SheetJS 0.18.5 (`xlsx.full.min.js`), jsPDF 2.5.2, jsPDF-AutoTable 3.8.4, and Poppins Regular/Medium/SemiBold/Bold TTF files. Nothing has been wired into HTML or JS yet.

## 3. Scope

### In scope

- Upload via file picker and drag-and-drop for `.pdf`, `.csv`, `.xls`, `.xlsx`.
- Extraction with automatic column/date/amount/metadata detection, preview with editable statement metadata, warnings, duplicate review and explicit "fail closed" errors.
- Full default category set (18 expense categories including Rent/Tiffin, 7 income/credit categories, internal transfer, plus the non-assignable system `uncategorized` bucket — 27 default definitions in total), custom categories, category editing and persistent user rules.
- Personal-transfer candidate detection and clarification workflow, including a "remember this rule" step.
- Monthly dashboard with all required summary figures, 5 charts with click drill-down, Rent, Tiffin, Other Expenses, Income & Refunds, pending clarifications, reconciliation, recent transactions and complete history.
- Transactions view with search, filters, sorting, inline editing and "remember rule".
- Multiple months, saved statements, month switching, monthly reports with comparisons and trends.
- PDF report (gated by clarification completion), CSV export, Excel export, JSON backup/restore.
- Settings: theme, date order, statement management, data reset.
- Optional sample data describing two/three coherent months.
- Automated unit tests, integration tests, export tests and browser E2E tests.

### Explicitly out of scope / limitations to surface in the UI

- **OCR for scanned/image-only PDFs.** Such PDFs are detected and rejected with a clear message. The PDF parser exposes a layout/provider extension point so OCR can be added later.
- **Bank API / live sync / remote or cloud databases / multi-user accounts.** (Persistence is local MySQL on the same computer only.)
- **Editing transaction date/amount/balance.** Only categorization and statement metadata (before import) are editable; original transaction values are immutable by design.
- **Splitting one statement across multiple report months.** One uploaded statement maps to one report month. If the detected period spans multiple months, the app warns and lets the user choose the report month in preview.
- **Credit-card-specific reconciliation / investment tracking.**

## 4. Architecture at a glance

```text
index.html
css/
  style.css              design tokens, layout, shell, components, responsive
  dashboard.css          dashboard, charts, report and table-specific styles
js/                     (actual load order is in 01-architecture.md §3)
  utils.js               money/date/text formatting, DOM-free helpers, CSV escape, ids, month maths
  parser/
    tabular.js           shared table → normalized statement (header detection, mapping, metadata)
    csvParser.js         robust delimited-text → matrix → tabular.js
    excelParser.js       SheetJS workbook → best sheet matrix → tabular.js
    pdfParser.js         PDF.js text items → layout registry (sbi-summary-v1, column-header-v1, date-first-v1), optional in-memory password unlock → normalized statement + metadata
    index.js             format dispatch + failure contract
  categorization/
    rules.js             default category definitions + built-in ordered rules
    categoryEngine.js    rule matching, candidate detection, clarification classification
  finance/
    calculations.js      statement/month summaries, buckets, percentages, trends
    reconciliation.js    equation checks, balance-chain diagnostics
    duplicates.js        strong/weak duplicate detection
  storage.js             schema v1 defaults/validation, backup/import, async HTTP persistence adapter (createHttpBackend, loadState/saveState/clearState) for /api/state
  exports.js             PDF report, CSV, Excel, backup/download wrappers
  demo.js                three sample months (flagged as sample)
  transactions.js        transaction table, filters, edit hooks
  dashboard.js           dashboard + monthly reports rendering and charts
  categoriesView.js      category + rules management UI (async commit)
  uploadView.js          upload, preview, password prompt, duplicate review, import UI (async commit)
  app.js                 async bootstrap/connection state, routing, global state, serialized async commit queue, month selector, theme, modals, toasts, Settings view (MySQL storage info), exports actions
server/
  server.mjs             npm start entry: ensure managed MySQL + schema, start HTTP server (loopback 4173), graceful shutdown
  app.mjs                createFinLensServer(): HTTP API (/api/health, /api/state GET/PUT/DELETE) + safe static serving of /, /index.html, /css/**, /js/**
  db.mjs                 mysql2 pool, schema DDL, validation via js/storage.js validateState, transactional replace with named lock, state read/reset
  config.mjs             env + server/.env loading, managed-instance defaults, MySQL binary detection
  admin.mjs              managed-instance lifecycle, DB/user provisioning (finlens, finlens_test, finlens_e2e), schema setup, external setup, reset
  .env.example           committed placeholder config; server/.env is generated and git-ignored
js/vendor/               local third-party bundles and fonts (including fonts/poppins-embed.js)
samples/                 NOT generated; sample data is produced at runtime by js/demo.js (Oct–Dec 2025)
tests/                   Node core tests (no DB), backend DB tests (real MySQL finlens_test), browser E2E (real server + MySQL finlens_e2e) + fixtures
docs/                    this documentation set
```

**Implementation notes (as built):** Settings is rendered inside `js/app.js` (no separate settings module). The three core domains — **extraction**, **categorization**, **finance** — have no DOM dependencies and are independently testable in Node. The local server (Node built-in `http`, no framework) stores state in MySQL and serves only the app shell/assets; it is required at runtime (`npm start`). See [01-architecture.md](01-architecture.md) §7 and [13-mysql-backend.md](13-mysql-backend.md).

## 5. Delivery phases

Each phase ends with a self-check and a change-log entry. Development starts only after approval.

| Phase | Deliverable | Definition of done |
| --- | --- | --- |
| 0 | This plan + docs skeleton | User approves |
| 1 | App shell, design system, navigation, theme, responsive sidebar, modal/toast infrastructure, icons | Shell renders cleanly light/dark desktop/mobile; no console errors |
| 2 | `utils`, CSV/Excel/PDF parsers, tabular normalizer, parser orchestrator, sample CSVs/XLSX/PDF | Parser fixtures parse; failures fail closed with messages; PDF text-layout extraction working |
| 3 | Category definitions, built-in rules, category engine, clarification classification | Unit tests for all rule groups and candidate behavior pass |
| 4 | Finance calculations, reconciliation, duplicate detection | Formula tests and reconciliation/diagnostic tests pass |
| 5 | Storage, app state, upload/dropzone, preview, metadata editor, duplicate include/exclude, import | CSV/XLSX/PDF upload → preview → import → categorized month works in browser |
| 6 | Dashboard, 5 charts with drill-down, Rent/Tiffin/Other/Income/Reconciliation/Recent/pending | All required dashboard elements live and data-driven |
| 7 | Transactions, Categories & Rules, Monthly Reports, Settings | Search/filter/sort/edit, custom categories, rule CRUD, month comparison, backup/restore all work |
| 8 | PDF report, CSV, Excel exports, sample data generator | Gated PDF works and contains all 8 sections; exports validated by parsers |
| 9 | Automated Node tests + browser E2E, issue log, fix plan, fixes, full retest | All tests pass or exceptions are documented; every issue closed with retest evidence |
| 10 | Final documentation and report | Final report lists delivered features, test evidence, known limitations, run instructions |

## 6. Non-negotiable correctness rules (encoded in code + tests)

1. Amounts are stored as paise integers; no calculation uses floating point rupees.
2. `Opening + Total Credits − Total Debits = Closing`; mismatch is shown, never forced.
3. If opening or closing is unavailable, full reconciliation is reported as unavailable.
4. Rent and Tiffin are subsets of Total Expenses for reconciliation, and are excluded from the Other Expenses breakdown that shows the remainder.
5. Refunds, reimbursements, personal transfers received, internal transfers and pending credits are never counted as income.
6. Personal transfer candidates and unknown transactions have `categoryId = null` until the user (or a user-created rule) resolves them. A suggestion is displayed, not assigned.
7. Re-importing or importing duplicate rows never silently doubles the month: strong duplicates are excluded by default, weak duplicates stay included but flagged for review, and the preview exposes the outcome.
8. Final PDF generation is blocked while any transaction in the month has status `needs_review` or `uncategorized`.
9. Original `description`, parsed `raw` values and amounts are immutable after extraction; category edits create new audit fields (`categorySource`, `categorizedAt`) only.
10. Internal account transfers are excluded from income and expenses but remain in Total Credits/Total Debits so the statement equation still balances.

## 7. Main risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Real bank PDFs vary widely in layout | Extraction failure or wrong rows | Header-driven coordinate layout + date-first fallback; strict row validation; fail with diagnostics rather than import garbage; preview lets user see every row; CSV/XLSX fallback recommended in UI. |
| Password-protected bank PDFs | Upload blocked unless the user can unlock the file | Parser accepts an optional in-memory password; the website shows a password prompt, retries with the same in-memory file bytes, and never stores the password; wrong/missing password gives typed errors and no import. |
| Local server or local MySQL not running | App cannot load or save | `npm start` starts both; the UI shows a connection-error panel with Retry (`#retry-connect`) and setup hint; no onboarding/commits until connected; no localStorage fallback. |
| Managed MySQL port/binary conflict | Server fails to start | Managed instance defaults to `127.0.0.1:3307` (existing MySQL80 service on 3306 is not touched); actionable errors for missing binaries/port conflicts; external MySQL supported via env (`FINLENS_DB_EXTERNAL=1`, `npm run setup-external`); `npm run db:reset -- --yes` recreates the managed data dir. |
| Ambiguous dates (`01/02/2025`) | Wrong month | Default day-first (India), configurable date order in Settings, raw date shown in preview. |
| Identical legitimate transactions mis-flagged | User confusion | Strong vs weak duplicate rules; weak duplicates included by default with a badge; preview allows override. |
| Save failure or concurrent writes | Lost or partial state | `commit` is async and serialized; state validated locally and again server-side (`validateState`); PUT replaces all rows inside one transaction under a named lock; in-memory state changes only after a successful save; buttons disabled while saving; JSON backup and clear-data tools kept. |
| ₹ glyph missing in PDF | Broken currency symbol | Embed Poppins TTF via jsPDF VFS; export test extracts text and asserts `₹`. |
| Scope too large for one pass | Unfinished controls | Phase gates, shared table/export renderers, tests after each phase; final E2E clicks every control. |

## 8. Approval record (approved) and revised execution

The user approved the plan. Confirmed decisions:

- [x] App name **FinLens** and visual direction (clean fintech, dark sidebar, indigo/emerald palette, light + dark themes).
- [x] ~~`localStorage` persistence (not IndexedDB)~~ — superseded by plan revision 3: **local MySQL persistence via the local Node server** + JSON backup/restore.
- [x] OCR excluded, with scanned-PDF detection and a clear unsupported message.
- [x] One statement = one report month; multi-month PDFs require choosing a report month.
- [x] The income/expense definitions in [05-financial-logic.md](05-financial-logic.md) (notably: refunds, reimbursements, personal transfers received are not "income"; refunds + reimbursements reduce net spending; net cash flow = all credits − all debits; internal transfers excluded from income/expense).
- [x] Delivery phases and test gates above.
- [x] **Plan revision 2:** verification, fixes and documentation split into parallel subagent workstreams per [12-parallel-workstreams.md](12-parallel-workstreams.md).
- [x] **Plan revision 3 (explicit user override):** persistence replaced with a local Node.js + MySQL backend per [13-mysql-backend.md](13-mysql-backend.md); the backend is now mandatory (`npm start`, local MySQL 8.0, loopback only). `file://` is unsupported. The original "no mandatory backend" constraint is intentionally superseded; the app remains local-only and offline-capable.

**Execution status after plan revision 3:** Phases 1–8 (shell, design system, parsers, categorization, finance, storage, upload workflow, dashboard, all views, exports and sample data) were implemented and smoke-checked by the main agent before the run was interrupted. Wave 1 (WS-A core tests, WS-B browser E2E, WS-C docs alignment) completed. Wave 4/Wave 5 changes as built: **WS-D** MySQL backend (`server/**`) and DB tests, **WS-E** async frontend persistence + browser E2E against real server/MySQL, **WS-G** website PDF password prompt UI, and **WS-F** documentation alignment (this document set) are implemented; the orchestrator owns the final retest (`npm test`, `npm run test:db`, `npm run test:e2e`, `npm run test:all`), issue log and final report. Machine-readable run summaries live in `test-results/`; this plan does not assert final pass/fail. The original next-action sequence below is kept as historical record.

**Original next action after approval (historical):** Phase 1 (shell + design system) and Phase 2 (parsers), with change-log entries, followed by continuous build → test → issue log → fix → retest until the final report.
