# 09 — Change Log

Chronological record of every step taken on the project.

## 2026-12-31 — Pre-flight (before plan request)

- Read the source brief (`PROMPT.md`).
- Verified Node v24.16.0 / npm 11.13.0 / Python 3.12.10 available; workspace `D:\Documents\Projects\Expenses` was empty.
- Downloaded vendored libraries into `js/vendor/` (not wired to any app code):
  - Chart.js 4.6.4 (`chart.umd.min.js`)
  - PDF.js 3.11.174 (`pdf.min.js`, `pdf.worker.min.js`)
  - SheetJS 0.18.5 (`xlsx.full.min.js`)
  - jsPDF 2.5.2 (`jspdf.umd.min.js`)
  - jsPDF-AutoTable 3.8.4 (`jspdf.plugin.autotable.min.js`)
- Downloaded Poppins TTF files (Regular, Medium, SemiBold, Bold) into `js/vendor/fonts/`.
- Created empty `assets/` directory (may be removed or used for sample assets).

## 2026-12-31 — Planning (this step)

- Created `docs/` with:
  - `README.md` (index + status)
  - `00-plan.md` (scope, decisions, phases, risks, approval checklist)
  - `01-architecture.md`
  - `02-data-model.md`
  - `03-parsing-strategy.md`
  - `04-categorization.md`
  - `05-financial-logic.md`
  - `06-ui-ux-plan.md`
  - `07-test-plan.md`
  - `08-issue-log.md` (empty, template)
  - `09-change-log.md` (this file)
  - `10-test-results.md` (template)
  - `11-final-report.md` (template)
- **No application code written. Plan awaiting user approval.**

## 2026-12-31 — User approved plan; implementation begins

- User replied "approved".
- Kept todo list of phases 1–10.
- Generated `js/vendor/fonts/poppins-embed.js` (base64 Poppins Regular/SemiBold/Bold for jsPDF VFS).

### Phase 1 — Shell & design system (built)

- Created `index.html` shell: SVG icon sprite, dark sidebar navigation (Dashboard, Upload Statement, Transactions, Categories, Monthly Reports, Settings), top bar with month selector/theme toggle/Upload, modal + toast hosts, script load order. Removed no files.
- Created `css/style.css` (design tokens incl. light/dark variables, shell, buttons, inputs, badges, cards, tables, modal, toast, responsive) and `css/dashboard.css` (dashboard, charts, spotlights, pending panel, breakdowns, upload/preview, categories, reports, settings, onboarding, responsive).
- No formal tests run in this phase; later preliminary browser smoke confirmed shell rendering.

### Phase 2 — Parsers & utilities (built)

- `js/utils.js`: UMD helpers — paise-exact money parsing/formatting (`₹` Indian grouping), flexible date parsing (DMY/MDY, named months, Excel serials), text normalization, HTML/CSV escaping, ids, month helpers.
- `js/parser/tabular.js`: shared matrix parser — header detection/mapping, metadata extraction (bank/account/period/opening/closing), row validation, Dr/Cr handling, carry-forward/continuation rows, derived balances, fail-closed error contract, draft finalization.
- `js/parser/csvParser.js`: encoding fallback, delimiter sniffing, RFC-4180 tokenizer → tabular.
- `js/parser/excelParser.js`: SheetJS workbook reader, best-sheet selection, diagnostics → tabular.
- `js/parser/pdfParser.js`: PDF.js text-geometry extraction, line clustering, repeated header detection, nested metadata regexes, modular layouts `column-header-v1` + `date-first-v1`, scanned/password/error handling.
- `js/parser/index.js`: extension routing, size/empty guards, typed failure wrapping.
- Manual Node probes confirmed CSV parsing + ₹ formatting; PDF parsing probe against a generated text PDF succeeded (`pdf/column-header-v1`, 4 rows, metadata). Found and fixed a `parseAmount` ₹ issue that was only a PowerShell stdin encoding artifact, not a file bug.

### Phase 3 — Categorization (built)

- `js/categorization/rules.js`: 27 default categories (19 expenses incl. Rent/Tiffin, 7 income/credit, 1 excluded internal transfer, 1 system) + ordered built-in cue rules, family cues, transfer tokens/phrases, palette.
- `js/categorization/categoryEngine.js`: user-rule precedence, built-in matching, personal-transfer/family candidate detection (never auto-assigned), unknown handling, apply decision/category, unresolve, rule validation/creation/apply-to-unresolved, custom category validation.
- Manual Node probes confirmed `SWIGGY INSTAMART → groceries`, `SALARY → salary`, UPI candidate detection. Found and fixed `getCategories([])` returning no defaults (empty array now means defaults).

### Phase 4 — Finance, reconciliation, duplicates (built)

- `js/finance/duplicates.js`: fingerprint + strong/weak duplicate matching vs existing and earlier incoming rows; distinct ref/balance evidence prevents false duplicate flags.
- `js/finance/reconciliation.js`: statement equation, balance-chain break diagnostics, combined month reconciliation, never mutates.
- `js/finance/calculations.js`: bucket allocation, month summary, tie-outs, income/expense breakdowns, pending classification, monthly trends, category usage, MoM helper. Categories resolved through `categoryEngine.getCategories(state)`.
- Manual probes on sample data confirmed reconciled Oct/Nov/Dec summaries and pending classification in December.

### Phase 5 — Storage & upload workflow (built)

- `js/storage.js`: versioned schema, validation, load/save/quota errors, backup export/import, clear, storage estimate.
- `js/uploadView.js`: dropzone/keyboard/drag-drop, parsing state, typed error panel, preview summary, metadata editor with source labels, duplicate include/exclude checkboxes, row badges, import with categorization and audit raw fields.
- Later preliminary browser smoke verified uploads via the E2E subagent; formal tests in WS-B.

### Phase 6 — Dashboard (built)

- `js/dashboard.js`: full dashboard rendering — hero, readiness chip, reconciliation banner (mismatch breaks/notes/multi-statement badges), 8 stat cards + strip, pending clarification panel (personal vs other), 5 Chart.js charts with click drill-downs, Rent/Tiffin spotlight cards, expandable Other Expenses breakdown, Income & Refund summary, recent transactions, complete transaction history table.
- `js/dashboard.js`: Monthly Reports — KPI strip, 4 charts + stacked category trends with click drill-down, comparison table, category trend table.
- `js/transactions.js`: shared transaction table (filters/search/date/direction/status/sort/chips/pagination), pending highlighting, edit buttons, recent list renderer, Transactions view with CSV/Excel buttons.
- Preliminary smoke: onboarding → sample data → 5 canvases, zero console errors. Visual review found two UI issues fixed pre-parallel: `[hidden]` being overridden by component display rules (empty month picker showed on Settings/Upload; chart-empty overlays), sidebar close button visible on desktop, horizontal category chart tick skipping/height, comparison table density. Logged for final issue register as found during initial smoke.

### Phase 7 — Transactions, Categories, Reports, Settings (built)

- `js/categoriesView.js`: category cards with usage, custom category add/edit/delete (with unresolve), saved rule table, add/edit/toggle/delete rules with apply-now, built-in rule reference.
- `js/app.js`: boot, state commit/validation, theme cycle/system listener, month switching, routing, modal/focus handling, toasts, edit-category modal with remember-rule builder, exports, sample data, backup/import, clear-data type-confirm, statement delete, Settings view. (Settings implemented inside `app.js` rather than a separate module; recorded as implementation deviation for docs alignment.)
- Manual smoke navigated all six views with zero console errors. This smoke found and fixed: uploadView referencing `U.X` instead of `U().X`; missing `chart-cashflow` credits/debits data in trends (added fields to `calculations.js` + dataset cleanup).

### Phase 8 — Exports & sample data (built)

- `js/demo.js`: three coherent sample months (Oct–Dec 2025), HDFC-style narrations, continuous opening/closing balances, `isSample` flags, resolved candidates in Oct/Nov, three deliberate pending items in Dec (personal transfer, personal receipt, unknown POS). Manual probe confirmed reconciliation and income/expense tie-outs.
- `js/exports.js`: CSV builder, Excel workbook builder (Summary, Rent & Tiffin, Other Expenses, Income & Refunds, Transactions), gated PDF report (all 8 sections, landscape A4, metric cards, tables, auto-pagination, footers/page x of y, embedded Poppins for ₹, sample ribbon, reconciliation diagnostics), browser download wrappers.
- Manual Node probe built a 6-page PDF for finalized sample December; PDF.js text extraction confirmed all 8 section titles, `₹` (114 occurrences), page size landscape (841.89 × 595.28 pt).
- Manual browser probe resolved the 3 pending items through the modal, downloaded `FinLens_Report_2025-12.pdf` (6 pages), no console errors. Added `package.json` with devDependencies and test scripts; ran `npm install` (33 packages, 0 vulnerabilities reported by npm).

## 2026-12-31 — User interrupt and plan revision 2 (parallel subagents)

- User stopped the single-agent run and requested independent work be split across subagents in parallel, and that plan/docs be updated for this.
- Created `docs/12-parallel-workstreams.md`: baseline, Wave-1 workstreams WS-A (core verification & core fixes), WS-B (browser E2E & UI fixes), WS-C (documentation alignment), main orchestrator (issue log, integration, fix wave, final docs); strict file-ownership rules, handoff contract, Wave-2 fix/retest plan, Wave-3 final report, updated definition of done.
- Updated `docs/00-plan.md` (status, plan revision 2, approval record, execution status), `docs/README.md` (statuses + parallel working rule).
- `package.json`/`package-lock.json` frozen for Wave 1; shared deps installed.
- Planning artifacts already in place, partial previous work preserved (no rewrite).
- **Wave 1 launched next:** three parallel subagents as defined above, while the main agent concurrently inspects PDF report visuals. Formal test results, issue log and final report are owned by the main agent and will be appended after Wave 1 returns.

## Wave logs after the pending placeholders below (final status)

### Phase 9 — Test → issue log → fix plan → fix → retest
_In progress via Wave 1 (WS-A, WS-B) and Wave 2 (orchestrator)._

### Phase 10 — Final documentation & report
_Pending Wave 3._


## 2026-12-31 - Wave 1 results (localStorage build, before user chose MySQL)

- WS-A (core verification and core fixes) completed: wrote `tests/run-tests.mjs`, `tests/helpers/**`, `tests/unit/**` (8 test files). Final Wave 1 core run: 91 passed, 0 failed, 0 skipped. Fixed 4 real core defects: parentheses amount negative flag (ISS-002), Excel date off-by-one (ISS-003), narration reference extraction (ISS-004), fallback credit-word direction (ISS-005). Wrote `test-results/unit-summary.json`.
- WS-B (browser E2E and UI fixes) completed: wrote `tests/e2e.mjs`, `tests/e2e/**`, `tests/serve.mjs`; 20 passed, 0 failed, 0 skipped. Fixed 4 UI defects: chart month-switch re-entrancy pageerror (ISS-010), mobile horizontal overflow (ISS-009), duplicate override badge (ISS-011), metadata edit re-entrant re-render (ISS-012). Screenshots under `test-results/e2e/`.
- WS-C (docs alignment) completed: docs 00-07 + README aligned to the as-built localStorage app; flagged noisy Excel numeric warnings (ISS-013), dead exports expression (ISS-014), PDF.js worker observation and stale docs. Recorded in `docs/08-issue-log.md`.
- Main fixed pre-existing visual smoke issues: `[hidden]` override (ISS-006), desktop sidebar close X (ISS-007), horizontal chart tick skipping/height (ISS-008).

## 2026-12-31 - User chooses "Replace localStorage with MySQL"; plan revision 3; Wave 4

- User made local MySQL available and selected "Replace localStorage with MySQL" when asked. This explicitly supersedes the original no-backend/no-network constraint; the app remains loopback-only/local.
- MySQL80 service on 3306 was left untouched (root password unavailable; no credential guessing). Created `docs/13-mysql-backend.md` contract: managed local MySQL 8.0.46 instance from installed binaries on `127.0.0.1:3307` with project data dir `server/mysql-data`, app user `finlens`, databases `finlens`, `finlens_test`, `finlens_e2e`; external MySQL override via `FINLENS_DB_EXTERNAL=1`/`FINLENS_DB_*` and `npm run setup-external`.
- `package.json`: added `mysql2@3.11.5` dependency and scripts start/serve/db:init/db:start/db:stop/db:status/db:reset/test/test:db/test:e2e/test:all; added `.gitignore` entries for `server/.env`, `server/mysql-data/`, logs and `docs/AccountStatement_*.pdf`.
- Updated `docs/12-parallel-workstreams.md` with Wave 4 (MySQL migration) ownership, rules and definition of done.
- WS-D (MySQL backend and DB tests) completed: `server/config.mjs`, `db.mjs`, `admin.mjs`, `app.mjs`, `server.mjs`, `.env.example`, generated `server/.env`; normalized schema (meta, settings, statements, transactions incl. `balance_for`, custom_categories, rules); transactional validated state replace with named lock; HTTP API `/api/health` + GET/PUT/DELETE `/api/state`; safe static serving. `npm run test:db` = 23 passed, 0 failed, 0 skipped; wrote `test-results/db-summary.json`, `test-results/db/report.json`. Defects fixed: reserved alias startup failure (ISS-016, concurrently with WS-E observation) and Windows datadir EPERM on reset (ISS-017).
- WS-E (async frontend and E2E migration) completed: `js/storage.js` now async HTTP backend + pure helpers; `js/app.js` async init/connecting/connection-error/retry, async serialized queue commit, save-first; all commit call sites awaited in app.js/categoriesView.js/uploadView.js with busy guards; Settings shows MySQL metadata; UI copy updated; `file://` unsupported; E2E harness now starts real backend against `finlens_e2e` and resets DB per scenario; E2E-19 rewritten for connection error/retry; `npm run test:e2e` = 21 passed after WS-G.
- Main updated core storage tests to async API and added `STOR-01`; fixed spurious Excel numeric warnings (ISS-013) and removed dead exports expression (ISS-014); added tests for HTTP storage adapter (ISS-019/025).
- Main documented the earlier visual issues and Wave 1 findings in `docs/08-issue-log.md` and prepared final test/run verification.

## 2026-12-31 - User provides password-protected SBI statement; PDF password prompt + SBI layout (WS-G + main)

- User placed a password-protected SBI PDF in `docs/` and supplied its password directly in chat, asking that the password be requested on the website only and used for testing. Privacy handling: the real statement and password were never copied into tests, source, docs, config, logs or screenshots; `docs/AccountStatement_*.pdf` is git-ignored; all automated fixtures are synthetic. The real file was used only in a temporary headless-Chrome check (deleted afterwards) against the `finlens_e2e` DB, which was reset afterward. Aggregate results only are recorded.
- Parser: `js/parser/pdfParser.js` accepts an in-memory `password` for PDF.js; returns typed errors `pdf_password_required` / `pdf_password_incorrect` with `requiresPassword: true`; never echoes or stores the password. `js/parser/index.js` passes optional password through.
- WS-G completed website password prompt: `js/uploadView.js` error panel renders `#pdf-password-form` with password input (`autocomplete=off`, no spellcheck), on-page-only helper note, empty-submit validation, wrong-password retry with cleared input, correct unlock to normal preview; transient password and file buffer cleared after success/reset; copy stored nowhere. Synthetic encrypted fixture `tests/e2e/fixtures/statement_apr_2026_encrypted.pdf`; new E2E-21 verifies prompt, wrong/empty/correct attempts, import, and that the password is absent from MySQL state, localStorage/sessionStorage, DOM, requests, console and toasts. `npm run test:e2e` = 21 passed, 0 failed, 0 skipped.
- Main added SBI `sbi-summary-v1` layout (first in nested registry; authoritative when detected): template detection, scaled x-position bands, multi-page continuation, skips repeated page headers/footers, stops at Statement Summary, extracts period/bank/account and opening/closing from printed Statement Summary (Clear Balance fallback), cross-checks extracted debit/credit totals and counts against the printed summary and blocks import on mismatch. Added warning when printed summary cannot be read (ISS-022). Unit tests: `EXT-24` encrypted PDF, `EXT-25` synthetic SBI fixture incl. multi-page continuation, categories/reconciliation and fail-closed mismatch (ISS-021 fixed while adding the fixture).
- Real-statement manual browser test (headless Chrome, real server + MySQL): password prompt shown (type=password, empty, focused, no echo); correct password -> preview with 56 transactions for Dec 2026, 1-31 Dec 2026, State Bank of India, opening 94,316.12, closing 1,50,423.84, debits 46,670.28, credits 1,02,778.00, zero warnings; import -> reconciled (opening + credits - debits = closing, difference 0), 31 items pending (26 personal-transfer debits, 5 personal-transfer credits) awaiting user confirmation, PDF export gated; password absent from DOM/state/API/MySQL; test DB reset afterward. No statement contents or credentials are recorded in docs.

## 2026-12-31 - Fix wave: PDF visual polish, docs, final tests

- Rendered the sample PDF report pages to images (temp tooling outside repo) and inspected: found truncated status-card detail and an orphaned section 7 heading (ISS-020). Fixed in `js/exports.js`: shortened status-strip copy, added `ensure()` spacing before sections 2-7, extra gap after overview note; regenerated PDF and visually checked pages 1-6. Added regression `EXP-09` (status text, heading+reconciliation table on one page, history text within page bounds) and `EXT-09` no-spurious-rounding assertion.
- Docs WS-F completed MySQL/password/SBI alignment for docs/README + 00-07 (ISS-024); main patched 03/07 for synthetic SBI fixture and final evidence; updated README statuses; updated docs/13 for `balance_for` and read-time `updatedAt` (ISS-023 fixed in server/db.mjs).
- Final verification `npm run test:all` (exit 0): core 95 passed / 0 failed / 0 skipped; DB 23 passed / 0 failed / 0 skipped; E2E 21 passed / 0 failed / 0 skipped. Total 139 tests passing. Summaries rewritten: `test-results/unit-summary.json`, `test-results/db-summary.json`, `test-results/e2e-summary.json`.
- Runtime smoke (`node server/server.mjs` on 127.0.0.1:4173 with managed MySQL `finlens`): `/api/health` ok (MySQL 8.0.46, schema 1), `/` served (200), `/api/state` ok (engine mysql, 0 statements). Web server stopped afterwards; managed mysqld left running.
- Final report written in `docs/11-final-report.md`; docs/08 issue log closed; docs/10 test results recorded. Ready for user review with documented limitations (no OCR; PDF layouts limited to column-header, date-first and SBI Summary template; file:// unsupported; E2E automated on Chrome/Windows).

## 2027-01-01 - Follow-up feature: quick categorize buttons in the categorize dialog

- User request: "provide some quick categorize buttons like for uber/rapido, food and family in categorize dialog box".
- `js/app.js` (openEditCategoryModal): added a direction-aware Quick pick row of pill buttons, each with its category color dot, selecting the category and highlighting the active pick (and clearing highlight on manual select / updating rule preview if Remember is checked). It does not auto-save; the user still clicks "Save category" (so Cancel leaves data unchanged and unresolved items stay explicit).
  - Debit picks: Uber / Rapido, Food & Dining, Family, Groceries, Personal Transfers, Rent, Tiffin.
  - Credit picks: Salary, Freelance / Other Income, Refunds, Reimbursements, Personal Transfers Received, Bank Interest, Other Credits.
  - Picks are intersected with the categories allowed for the transaction direction; custom/absent categories are safely ignored.
- Also wrapped the modal's Remember/Apply helper copy in `<small>` so it renders on its own line (CSS expected `.checkbox-row span small`), fixing cramped label text noticed in the modal screenshot.
- `css/style.css`: `.quick-cats`, `.quick-cats-label`, `.quick-cats-list`, `.quick-cat-btn` (+ active/hover/focus/dark-token-aware styles).
- `tests/e2e/scenarios-core.mjs` E2E-05 extended: asserts debit quick-pick IDs and active state, clicks Uber / Rapido, Family, Food & Dining and checks select value/active toggling; manual selection clears highlight; categorizes pending POS row via Groceries quick pick; opens a credit (AMAZON REFUND) modal and verifies credit-only picks, Salary selection, and that Cancel leaves the category unchanged.
- Docs updated: 06 (modal behavior), 07 (E2E-05 wording), 10 (run history), 11 (delivered feature), this log. No new defect found; no issue-log entry required.
- Retest: `npm run test:all` after the change (see 10-test-results.md) - core 95 passed, DB 23 passed, E2E 21 passed (E2E-05 extended, count unchanged). Visual check of the modal confirmed the quick-pick row, active Family highlight and helper text line break.

## 2027-01-01 - UI copy reduction pass (plan 14, approved and implemented)

- Plan: `docs/14-ui-copy-plan.md` (copy deck with before/after strings per surface); approved by user via in-session confirmation; implemented as specified. No parser, finance, persistence or reconciliation logic changed.
- Applied shorter copy across `index.html`, `js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/uploadView.js`, `js/categoriesView.js`, `js/categorization/rules.js` (short category descriptions only), `css/dashboard.css` (chart pointer cursor).
- Behavior/display notes: topbar subtitles removed; nav "Upload"/"Reports"; onboarding eyebrow removed; chart click hints moved to canvas title/aria; stat strip hides zero own-account transfers and the old internal-transfer line; pending panel uses "N to confirm", "Personal transfers"/"Uncategorized" groups and one "Suggested: X" chip (tooltip explains not applied); zero-count income rows hidden while Total Income/Total Credits always render; pending bucket displayed as "Pending" in dashboard UI while stored/PDF/Excel wording stays "Pending clarification"; editing an existing category opens "Edit category"; Settings "Theme choice" row removed and definitions condensed into "How totals work".
- Copy-sensitive E2E assertions in `tests/e2e/scenarios-core.mjs`, `scenarios-upload.mjs`, `scenarios-misc.mjs` updated; negative assertions added for removed verbose copy; functional assertions unchanged. No new issue-log entries (only intentional copy expectation updates, no defects).
- Verification: `npm run test:all` exit 0 - core 95 passed, DB 23 passed, E2E 21 passed, 0 failed, 0 skipped (E2E-05 extended earlier for quick picks still included). Fresh screenshots captured for onboarding, upload landing, dashboard, transactions, categories, reports, settings and the edit modal; no console/page errors.
- Measured innerText word counts (includes table rows/options): onboarding 145 -> 68, upload 220 -> 94, dashboard 950 -> 650, categories 608 -> 430, reports 404 -> 273, settings 491 -> 282, edit modal 252 -> 174. See docs/14 section 6 for details.
- Running app on http://127.0.0.1:4173 serves the updated static files; refresh to load.
