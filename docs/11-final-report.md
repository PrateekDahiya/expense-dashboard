# 11 — Final Report

**Project:** FinLens — Personal Finance & Bank Statement Analyzer
**Date:** 2026-12-31
**Status:** **READY FOR USE — local MySQL-backed app, all final test suites passing (139 tests), documented limitations below.**
**Plan revisions:** 1 approved plan → 2 parallel workstreams → 3 MySQL persistence (explicit user override of the original no-backend constraint) + website PDF password flow + SBI Statement Summary layout.

---

## 1. What was delivered

FinLens is a complete, working personal-finance dashboard for monthly bank statements, now running as a local web app with a local Node.js HTTP server and a local MySQL 8.0 database.

| Brief area | Delivered |
| --- | --- |
| Upload & extraction | PDF (text PDFs + password-protected PDFs), CSV, XLS, XLSX. CSV delimiter/header/metadata detection; Excel best-sheet selection; PDF column-header layout, date-first fallback and **SBI Statement Summary layout**; duplicate detection; preview with metadata editor, duplicate include/exclude, warnings and fail-closed errors; one statement = one report month |
| Categorization | 27 default definitions = 26 assignable categories (19 expense incl. Rent/Tiffin/Uber-Rapido/Personal Transfers; 7 income/credit) + system Uncategorized + excluded Internal Transfer kind. Ordered built-in cues, user rules (contains/equals/startsWith/regex), user override, "remember this choice" rule builder, custom categories (expense/income/excluded), rule CRUD/toggle/apply-now |
| Personal transfers | Transfer-like UPI/NEFT/IMPS/RTGS narrations with no explicit purpose become `needs_review` candidates with a suggestion only; family-relation cues suggest Family but stay unconfirmed; unknown non-transfer narrations are `uncategorized`. Dashboard "Needs your attention" lists them; final PDF is blocked until all are resolved |
| Dashboard | Reconciliation banner (reconciled / mismatch with difference + balance-chain breaks / unavailable + reasons + per-statement status), 8 summary cards, net-spending/internal-transfer strip, pending panel, 5 interactive Chart.js charts (Income vs Expenses bar, Expense Distribution doughnut, Monthly Cash Flow line, Category-wise Expenses horizontal bar, Debit vs Credit doughnut) with transaction drill-downs, dedicated Rent and Tiffin cards, expandable Other Expenses breakdown, Income & Refund Summary, recent transactions, complete transaction history with search/filter/sort/pagination |
| Transactions | Full month table with search, category, direction, status, date range, amount/date/balance sorts, active filter chips, clear, pagination, pending highlighting, edit/categorize modal with direction-aware **Quick pick** buttons (debit: Uber / Rapido, Food & Dining, Family, Groceries, Personal Transfers, Rent, Tiffin; credit: Salary, Freelance / Other Income, Refunds, Reimbursements, Personal Transfers Received, Bank Interest, Other Credits) that select/highlight a category without auto-saving |
| Categories & Rules | Usage-aware category cards, custom category add/edit/delete (unresolves affected transactions, removes its rules), saved rule table with enable toggle, add/edit/delete, apply-now, built-in reference |
| Monthly Reports | KPIs, Income vs Expenses by month, Net Cash Flow/Savings, Rent vs Tiffin, stacked Category-wise Spending Trends with click drill-down, Month-over-Month comparison table (income, expenses, refunds, net, rent, tiffin, other, MoM changes), category trend table, month switching |
| Settings | MySQL engine/database/host/size/last-saved display, light/dark/system theme, date order DMY/MDY, statement manager/delete, JSON backup export/import, type-CLEAR destructive reset, about/definitions |
| Exports | Gated landscape PDF report with all 8 required sections and embedded Poppins ₹ glyph; CSV transactions; Excel workbook (Summary, Rent & Tiffin, Other Expenses, Income & Refunds, Transactions); JSON backup |
| Persistence | **MySQL 8.0 via local Node server** (not localStorage): normalized tables (settings, statements, transactions, custom_categories, rules, meta JSON columns where appropriate), transactional validated replacement, backup/restore JSON |
| Password-protected PDFs | Password is requested **on the website** after upload, used only for the in-memory PDF.js unlock, never stored/sent to DB/logged/echoed; empty/wrong/correct retry flow; synthetic encrypted-PDF E2E coverage |
| Demo data | Optional "Explore with sample data": three labelled months Oct–Dec 2025, `isSample` flags, Dec has 3 deliberate pending items. Only loaded when the user clicks it |
| Tests | 95 core unit/integration/export + 23 real-MySQL backend + 21 browser E2E = **139 passing, 0 failed, 0 skipped** |

## 2. How to run

Prerequisites: Node.js 18+ (tested on v24.16), MySQL 8.0 installed locally (tested with MySQL Server 8.0.46 binaries at the default Windows path), Chrome/Edge for E2E only.

```powershell
cd D:\Documents\Projects\Expenses
npm install          # already installed in this workspace
npm start            # one-command run: ensures managed MySQL + schema, starts http://127.0.0.1:4173
```

Open `http://127.0.0.1:4173`. Do not open `index.html` via `file://` — persistence requires the local HTTP server; direct file open shows a connection-error screen with retry guidance.

How `npm start` works:

- Uses the installed MySQL 8.0 binaries to run a **FinLens-managed local MySQL instance** on `127.0.0.1:3307` with data directory `server/mysql-data/` (the existing MySQL80 service on 3306 is not touched because its root credential was not available).
- Creates databases `finlens`, `finlens_test`, `finlens_e2e` and app user `finlens` (generated password in git-ignored `server/.env`); ensures schema; starts the loopback-only Node server on port 4173.
- The managed mysqld stays running after the web server stops for fast restarts; stop it with `npm run db:stop`. A web server stop/start does not lose data.
- Other DB commands: `npm run db:status`, `npm run db:start`, `npm run db:init`, `npm run db:reset` (destructive; requires `-- --yes` non-interactively: `node server/admin.mjs reset --yes`).
- External/other MySQL: set `FINLENS_DB_EXTERNAL=1` and `FINLENS_DB_HOST/PORT/USER/PASSWORD/NAME` (process env or `server/.env`), then `npm run setup-external` and `npm start`. Schemas/tables are created but databases must exist or the user must have creation rights.

Test commands:

| Command | Scope | Final result |
| --- | --- | --- |
| `npm test` | Core unit/integration/export (no DB needed) | 95 passed |
| `npm run test:db` | Real MySQL `finlens_test` backend API/persistence/security/concurrency | 23 passed |
| `npm run test:e2e` | Real server + MySQL `finlens_e2e`, headless Chrome, 21 scenarios | 21 passed |
| `npm run test:all` | All three suites | **139 passed, 0 failed, 0 skipped** (exit 0) |

Backups: Settings → Export JSON backup downloads the same schema-v1 state JSON; import restores after confirmation. A backup contains all narrations and amounts and is not encrypted. MySQL data directory `server/mysql-data` holds the live database; `server/.env` holds the local DB password and is git-ignored.

## 3. Architecture as built

```text
index.html, css/**, js/**
  browser app (vanilla JS, classic UMD-style modules, vendored libs local)
  js/storage.js      async HTTP backend adapter; pure validate/backup helpers
  js/app.js          async init, connection-error/retry, serialized save-first commit queue, routing, modals, theme, settings
  js/parser/**       CSV, Excel, PDF (column-header, date-first, sbi-summary-v1) → tabular normalizer → statement draft
  js/categorization/** rules registry + engine (user rules → built-in cues → candidates → unresolved)
  js/finance/**      calculations, reconciliation, duplicates (integer paise)
  js/dashboard.js, js/transactions.js, js/categoriesView.js, js/uploadView.js, js/exports.js, js/demo.js
server/
  config.mjs   env/.env loading + managed MySQL detection/defaults
  admin.mjs    managed MySQL instance lifecycle, DB/user provisioning, schema, reset, external setup CLI
  db.mjs       mysql2 pool, schema, validated transactional read/replace/reset state
  app.mjs      HTTP API + safe allowlisted static serving; createFinLensServer()
  server.mjs   npm start entry
tests/
  run-tests.mjs, unit/**, helpers/**         core suite
  server/**                                   real-MySQL backend suite
  e2e.mjs, e2e/**, serve.mjs                  browser E2E + real backend launcher
docs/                                        planning, architecture, contracts, test evidence, issue log, this report
```

- **API:** `GET /api/health`; `GET /api/state`; `PUT /api/state` (body `{state}`); `DELETE /api/state` (reset); 10 MB JSON limit; static serving limited to `/`, `/index.html`, `/css/**`, `/js/**` with MIME, traversal/sensitive-path denial and no-store/no-cache headers. Loopback only, no CORS, no credentials in responses/logs.
- **Schema:** `settings` (single row), `statements` (`meta`/`extraction` JSON, order), `transactions` (paise BIGINTs, `raw` JSON, categorization/audit fields, `balance_for` provenance, order, FK cascade), `custom_categories` (order), `rules` (`match_type`, order/enabled), `meta` (`schema_version=1`). State is validated server-side with the same `validateState` used by the browser before a transactional replace under a MySQL named lock.
- **Frontend storage/commit:** app boots asynchronously ("Connecting to local FinLens server & MySQL…"), loads state from `/api/state`, shows a connection-error panel with Retry + `npm start` guidance on failure. Saves go through an async serialized queue: deep-clone current state → apply mutation → `PUT /api/state` → only on success replace in-memory state; errors toast and leave state untouched. All mutating handlers await this; buttons disable while saving.
- See [01-architecture.md](01-architecture.md), [02-data-model.md](02-data-model.md), [13-mysql-backend.md](13-mysql-backend.md) for full details.

## 4. Financial definitions & accuracy guarantees

All money is integer paise. `Opening + Total Credits − Total Debits = Calculated Closing`, compared to statement closing; differences are shown, never forced; missing opening/closing → reconciliation unavailable. Balance-chain breaks localize expected vs actual balance differences without changing rows.

- **Total Income** = Salary + Freelance/Other Income + Bank Interest + Other Credits (confirmed income categories only).
- **Total Expenses** = all expense-kind debits + pending/unresolved debits (includes Rent, Tiffin). **Other Expenses** = Total Expenses − Rent − Tiffin. Rent/Tiffin appear separately and once in Total Expenses.
- **Refunds**, **Reimbursements**, **Personal Transfers Received**, **Internal Transfers** and **pending credits** are never income. Refunds + Reimbursements reduce Net Spending; `Net Cash Flow = Total Credits − Total Debits`.
- **Internal transfers** (own accounts / custom excluded categories) stay in Total Credits/Debits (so the statement equation holds) but are excluded from income/expenses.
- Pending debits/credits stay unassigned until the user confirms; suggestions are never applied automatically. Final PDF is blocked while any transaction is unresolved.
- Original description, date, amounts, balance and reference are immutable after extraction; categorization only changes category/audit fields.
- **SBI layout cross-check:** extracted debit/credit totals and row counts are compared with the printed Statement Summary; any mismatch blocks import (`row_errors`) with details and imports nothing.

## 5. PDF password flow (website-only)

- After uploading a protected PDF, the Upload view shows "This PDF needs a password" with a password field (`type=password`, no autocomplete/spellcheck, focused, empty), an "Unlock PDF" button, and a note that the password is used only in memory and never saved to the database, browser storage, backups or logs.
- Empty submit is blocked inline; a wrong password returns the prompt with an error and an empty field (attempted value never echoed); the correct password unlocks the file and reuses the in-memory file bytes without reselecting.
- The password is passed only to PDF.js for that unlock attempt (`pdf_password_required` / `pdf_password_incorrect` typed errors). It is not part of statement/transaction/raw/extraction state, not written to MySQL, localStorage/sessionStorage, URLs, DOM after submit, toasts or errors. E2E-21 verifies this with a synthetic encrypted PDF; the real statement check also confirmed it.
- PDF.js copies the input buffer before decoding because PDF.js detaches its buffer; retry bytes remain intact.

## 6. Test summary

- **Final `npm run test:all`: 139 passed, 0 failed, 0 skipped** (`test-results/unit-summary.json` 95, `test-results/db-summary.json` 23, `test-results/e2e-summary.json` 21). See [10-test-results.md](10-test-results.md) for coverage detail and run history.
- Unit/integration/export: EXT-01..25 (incl. EXT-24 password PDF, EXT-25 synthetic SBI), DUP-01..08, CAT-01..26, FIN-01..24, EXP-01..09, STOR-01, INT-01.
- Real MySQL backend: API status/shape, rich deep-equal round-trip, normalized table contents/order, cascade, validation/error statuses, static security/traversal denial, restart persistence, lock contention, overlapping writes, admin info.
- Browser E2E: E2E-01..21 covering every view/control, real chart clicks, uploads (CSV/Excel/PDF), error/failure paths, duplicate override, multi-month reports, downloads, theme persistence, settings/backup/clear, mobile, server-required/offline retry, PDF gating, encrypted-PDF password prompt/privacy.
- **Real user-provided SBI statement (manual, aggregate facts only):** 6-page password-protected PDF; prompt → unlock → preview **56 transactions**, period 01–31 Dec 2026, opening **₹94,316.12**, closing **₹1,50,423.84**, debits **₹46,670.28**, credits **₹1,02,778.00**, zero warnings; imports to MySQL; reconciled difference **₹0.00**; **31** transfer-like items left pending for user confirmation; password not retained anywhere and test DB reset afterward.
- **PDF visual inspection:** finalized sample report pages rendered offscreen and reviewed; all 8 sections, ₹ amounts, landscape history tables, page numbers, reconciliation table, no overflow. Two layout defects found and fixed (ISS-020) with regression EXP-09.
- Browser E2E runs against real server + MySQL with each scenario resetting `finlens_e2e`; screenshots under `test-results/e2e/`.

## 7. Issue summary

25 logged issues, all **Closed**; details and retest evidence in [08-issue-log.md](08-issue-log.md). Highlights: 4 core parser/categorization defects (parentheses sign, Excel date shift, narration references, fallback direction), 4 pre-MySQL UI defects (mobile overflow, chart re-entrancy, duplicate badge, metadata re-render) plus 3 visual smoke fixes, 2 MySQL backend/admin defects (reserved alias startup, Windows reset EPERM), 2 PDF visual defects (status text truncation, orphan reconciliation heading), SBI layout fixture/header/cross-check hardening, async storage test migration, and docs alignment. Accepted limitations/notes are listed separately; no open defects remain.

## 8. Known limitations and things not verified

- **MySQL setup is project-managed on port 3307:** the existing MySQL80 service on 3306 was not modified because its root password was unavailable. External MySQL is supported via env (`FINLENS_DB_EXTERNAL=1`, `FINLENS_DB_*`, `npm run setup-external`), but was only exercised against the local managed server, not a separate remote host.
- **No OCR:** scanned/image-only PDFs are rejected with a clear message; encrypted scanned PDFs would unlock and then fail as scanned. CSV/XLSX is the fallback.
- **PDF layout coverage:** text PDFs with recognizable column headers, the date-first fallback, and the measured SBI Statement Summary template are supported. Other banks' layouts may fail closed with diagnostics; new bank layouts can be added in the parser registry (`js/parser/pdfParser.js`) without touching finance/dashboard code. SBI narrations truncated/wrapped by the bank PDF itself (e.g., “Refu” for a refund) remain pending for user confirmation rather than being guessed.
- **Browser coverage:** E2E runs on system Chrome on Windows only; OS-native file dialogs/drag-drop gestures and other browsers/engines are not automated. Drag/drop handlers exist but are untested by automation.
- **`file://` unsupported by design** now that persistence is server-backed; the UI shows a connection error and retry guidance if opened directly.
- **Server must be running:** if `npm start`/MySQL is stopped mid-session, saves fail with an error toast and in-memory state stays at the last saved version; after reload the connection-error screen appears. Data is only as available as the local MySQL instance/data dir (back up via JSON export; `server/.env` holds the generated DB password).
- **No authentication/multi-user:** loopback-only single-user local app; anyone with access to the machine/browser can use the local server. Backups are unencrypted.
- **Preview-only field:** transaction `included` is not persisted; imported transactions are always included. `balance_for` is persisted for exact round-trip.
- **PDF.js worker:** no explicit `workerSrc`; PDFs load through PDF.js fallback in tested Chrome. Maintainer note documented; revisit if a browser/version breaks PDF loading.
- **Test suite scope:** 95 + 23 + 21 plus manual real-statement and PDF visual checks; no claims are made for scenarios outside those listed (e.g., real deadlocks/network drops, remote MySQL, OCR, non-Chrome browsers).

## 9. Sample-data disclosure

Sample data is optional and only appears when the user clicks "Explore with sample data" (clean state) or confirms replacement. It inserts three coherent HDFC-style sample months Oct–Dec 2025 flagged `isSample` on statements and transactions; December has deliberate pending personal transfer, personal receipt and unknown POS items. It is labelled with "Sample" badges throughout UI and PDF/CSV/Excel exports (PDF retains and displays SAMPLE DATA on every page). It is not real bank data and is stored in the same MySQL database like any other state until cleared.

## 10. Go / no-go

**Go.** All 139 automated tests pass on the final code; the real user-provided password-protected SBI statement was parsed, previewed, imported, reconciled exactly and confirmed to leave 31 items for deliberate user confirmation; the PDF report was visually inspected and all required sections/exports work; no open issues remain. Limitations in section 8 are explicit and do not block the brief's core workflows. The original localStorage/no-backend design was replaced by local MySQL at the user's explicit direction and all docs reflect the MySQL architecture.

**Run it now:** `npm start` → open `http://127.0.0.1:4173`.

## Addendum (2027-01-01) - UI copy reduction pass

After the initial go-live, the UI copy was shortened and tightened across every view, modal, toast and dialog per the approved plan in [14-ui-copy-plan.md](14-ui-copy-plan.md) (for example onboarding "See your month at a glance.", pending panel "3 to confirm", chart hints moved into tooltips, compact category descriptions, condensed Settings definitions, "Income & Refunds", "Other Expenses"). No financial, parser, storage or reconciliation logic changed. Copy-sensitive E2E assertions were updated and negative assertions added for removed verbose text. Final `npm run test:all`: **95 core + 23 DB + 21 E2E = 139 passed, 0 failed, 0 skipped**. Fresh screenshots were reviewed; measured innerText words fell 53% on onboarding, 57% on upload landing, 32% on the dashboard (including table data), 29% on Categories, 32% on Reports, 43% on Settings and 31% in the edit modal. The go/no-go conclusion remains **Go**; run `npm start` and refresh http://127.0.0.1:4173 to use the updated UI.
