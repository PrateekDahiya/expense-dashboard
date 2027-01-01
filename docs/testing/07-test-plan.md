# 07 — Test Plan

Test layers:

1. **Core unit/integration/export tests (Node, no DOM, no DB)** for `utils`, parsers (tabular/CSV/Excel/PDF), categorization, duplicates, reconciliation, calculations, exports and pure storage helpers.
2. **Backend DB tests (Node, real local MySQL)** for the local server API, normalized persistence, validation, static serving, locking/concurrency and admin status, against database `finlens_test` on the managed instance.
3. **Browser E2E** (Playwright driving the real app served by `server/app.mjs` against real MySQL `finlens_e2e`) covering every control, MySQL persistence across reloads, password-protected PDF flow, connection-error/retry, responsive layout and console cleanliness. The DB state is reset before each scenario.

**Scripts (package.json):**

| Script | Command | Purpose |
| --- | --- | --- |
| `npm start` / `npm run serve` | `node server/server.mjs` | Ensure managed MySQL + schema, serve app at `http://127.0.0.1:4173` |
| `npm run db:init` / `db:start` / `db:stop` / `db:status` | `node server/admin.mjs init\|start\|stop\|status` | Managed MySQL lifecycle/provisioning/status (no secrets) |
| `npm run db:reset` | `node server/admin.mjs reset` | Destructive managed data-dir reset; requires `-- --yes` |
| `npm run setup-external` | `node server/admin.mjs setup-external` | Validate external MySQL settings (`FINLENS_DB_EXTERNAL=1`) and ensure schema |
| `npm test` | `node tests/run-tests.mjs` | Core unit/integration/export tests, **no DB required** |
| `npm run test:db` | `node tests/server/run-db-tests.mjs` | Backend API/persistence tests against **real MySQL** `finlens_test` |
| `npm run test:e2e` | `node tests/e2e.mjs` | Browser E2E against **real server + MySQL** `finlens_e2e` (ephemeral loopback port; `tests/serve.mjs` starts the real backend via `server/app.mjs`) |
| `npm run test:all` | chain of `test`, `test:db`, `test:e2e` | Everything |

Playwright uses installed Chrome/Edge (`playwright-core`). Machine-generated results live in `test-results/` (`unit-summary.json`, `db-summary.json`, `e2e-summary.json`, screenshots under `test-results/e2e/`, DB artifacts under `test-results/db/`). This plan is the verification spec only — runs and outcomes are recorded in [10-test-results.md](10-test-results.md), issues in [08-issue-log.md](08-issue-log.md), ownership/handoff in [12-parallel-workstreams.md](12-parallel-workstreams.md), backend contract in [13-mysql-backend.md](13-mysql-backend.md).

**Ownership:** Wave 1 WS-A/WS-B authored `tests/run-tests.mjs`, `tests/unit/**`, `tests/helpers/**` and `tests/e2e.mjs`, `tests/e2e/**`; Wave 4 WS-D owns `server/**` + `tests/server/**`; WS-E owns the browser E2E migration and `tests/serve.mjs`; the orchestrator owns `package.json`, the storage block of `tests/unit/exports.test.mjs`, final retest and reporting; WS-F owns docs 00–07/README only. Final verification evidence (core 95, DB 23, E2E 21, all passing) is recorded in [10-test-results.md](10-test-results.md); machine-readable summaries are in `test-results/unit-summary.json`, `test-results/db-summary.json` and `test-results/e2e-summary.json`.

---

## A. Extraction tests

| ID | Scenario | Expected |
| --- | --- | --- |
| EXT-01 | Standard CSV: Date, Narration, Debit, Credit, Balance | All rows parsed; dates ISO; paise exact; balances intact; reference mapped if column present |
| EXT-02 | CSV with metadata rows (opening/closing/period/account) | Metadata detected, balances sourced `statement`, report month derived |
| EXT-03 | Single Amount column + Dr/Cr indicator | Directions correct; both columns positive; no zero-amount rows |
| EXT-04 | Amount column with `Dr`/`Cr` suffix | Directions correct |
| EXT-05 | Single signed Amount column without indicator | Negative → debit; positive rejected as ambiguous (never guessed) |
| EXT-06 | Withdrawal/Deposit column names + DD-MMM-YYYY dates | Mapped and parsed; `dateRaw` preserved |
| EXT-07 | Semicolon and tab delimiters; quoted fields with commas, escaped quotes, embedded newline | Correct tokenization; description preserves exact text |
| EXT-08 | Currency formatting: `₹ 1,23,456.78`, `(500.00)`, `1,234.50 Cr`, spaces | Correct magnitudes/directions; warning for parentheses |
| EXT-09 | XLSX with cover sheet + transaction sheet, real date cells, numeric amounts | Correct sheet chosen; dates normalized; metadata found |
| EXT-10 | XLS workbook (if fixture generation supports) | Same as XLSX |
| EXT-11 | PDF column-header layout generated with jsPDF (multi-page) | Rows extracted from both pages; continuation lines attached; metadata detected |
| EXT-12 | PDF with fallback date-first layout | Rows extracted with fallback warning |
| EXT-13 | Blank/image-only PDF (no text layer) | `ok:false`, code `pdf_scanned_or_no_text`, clear message, no import |
| EXT-14 | Unsupported extension / empty file / random text CSV | Typed failure; no crash |
| EXT-15 | Headerless CSV | Typed failure explaining no transaction table found |
| EXT-16 | CSV with one malformed amount row among good rows | Entire parse fails with `row_errors`; row issue details shown; no import (fail closed) |
| EXT-17 | Blank/continuation date rows; footer totals rows ignored | Blank date + no amount appends description continuation; blank date + amount carries previous date forward with warning; footer/total rows not imported |
| EXT-18 | Negative value within Debit/Credit column; zero-amount row | Warning + positive magnitude for negative; zero row skipped with warning; opposite Dr/Cr suffix in a Debit/Credit column flips direction with warning |
| EXT-19 | Multi-month statement period | `multiMonth:true`, warning, whole file assigned to suggested report month, editable in preview |
| EXT-20 | Opening/closing derived from running balances when metadata absent | `derived` sources and values correct (opening = first balance − credit + debit; closing = last balance); otherwise null |
| EXT-21 | Same-day multiple transactions; identical amounts with different balances | All kept, no dedupe by amount/date alone (different balances make rows distinct) |
| EXT-22 | Reference column mapping (Ref/UTR/Chq/Txn ID) and narration containing `UTR`/`Ref`/12-digit token with no reference column | Reference captured only from a mapped column; narration is not scanned and is never altered; reference null when no column mapped |
| EXT-23 | Date formats matrix (DD/MM, DD-MM, DD MMM YYYY, YYYY-MM-DD, 2-digit year, DMY vs MDY setting, Excel serial/Date) | Correct ISO output or row issue for invalid date (e.g., 31/02); 2-digit year 70+ → 1900+, else 2000+ |
| EXT-24 | Password-protected PDF: no password supplied → `pdf_password_required` with `requiresPassword:true` and prompt; wrong password → `pdf_password_incorrect` with `requiresPassword:true`; correct password → normal draft; re-parse without password fails again | Typed password errors; draft contains no password anywhere (state/meta/raw/extraction/error); password never echoed in error message; subsequent parse without password requires it again. Fixture: synthetic encrypted PDF only (`tests/e2e/fixtures/statement_apr_2026_encrypted.pdf`), never a real statement/password |
| EXT-25 | SBI `sbi-summary-v1` layout: Statement Summary + Brought Forward detection; x-band mapping (date/narration/reference/debit/credit/balance, value date ignored); multi-line narration continuation appended with `\n`; page headers (`Balance`, `Page no. N`, repeated headers) skipped; stops at `Statement Summary`; multi-page continuation; metadata period from "Statement From", opening/closing + printed totals/counts; "Clear Balance" closing fallback; extracted debit/credit totals + row counts cross-checked against printed summary with any mismatch becoming a blocking row issue (`row_errors`, nothing imported, no adjustment); description keeps all narration-band text incl. bank-printed trailing lines | Exact rows/amounts/metadata for the synthetic SBI-style fixture (`makeSbiSummaryPdf`); continuation across a page break; deliberate summary mismatch and count mismatch fail closed with blocking `row_errors`. Also verified manually by the orchestrator against a user-provided password-protected SBI PDF via the real browser UI: 56 transactions extracted, debit/credit totals and ending balance matched the printed Statement Summary, reconciliation exact, 31 pending items kept for user confirmation, PDF export gated (aggregate facts only; no statement PII in docs) |

## B. Duplicate tests

Rule being verified (doc 05 §6): equal fingerprint `date|direction|amount|normalized description`; strong = equal non-empty reference (trimmed/case-insensitive) OR equal non-null balance on equal fingerprint; a candidate with both non-empty references that differ or both non-null balances that differ is **distinct** (not a duplicate); weak only when no strong or distinct evidence. Weak duplicates start included and import flagged `duplicateSuspect`/`duplicateOf`.

| ID | Scenario | Expected |
| --- | --- | --- |
| DUP-01 | Incoming row matches existing by reference + amount + date + direction (equal fingerprint) | Strong duplicate, excluded by default |
| DUP-02 | Incoming row matches existing by date+amount+normalized description+balance | Strong duplicate, excluded by default |
| DUP-03 | Same date/direction/amount/description, no refs/balances (or blank on one side) | Weak duplicate, included by default, flagged suspect on import |
| DUP-04 | Identical amount same date, different non-empty reference or different non-null balance | Distinct — not a duplicate (both kept, no suspect flag) |
| DUP-05 | Same-day identical amount/balance rows inside one incoming file | Second strong duplicate, excluded by default |
| DUP-06 | Re-upload of entire statement | Every row strong duplicate; zero included; import disabled with message |
| DUP-07 | Different date, same everything else | Not duplicate |
| DUP-08 | User force-includes strong duplicate | Imported, `duplicateSuspect:false`, `raw.duplicateOverride:true` + `duplicateReason`, preview notes override |
| DUP-09 | Incoming row has non-empty reference A, existing candidate has non-empty reference B (different), same fingerprint, no balance conflict | Distinct — not flagged weak or strong |
| DUP-10 | Three identical rows in one file with no confirming reference/balance, none existing | First is new; later rows flagged weak (incoming index includes weak rows) and included with suspect flags |

## C. Categorization tests

| ID | Scenario | Expected |
| --- | --- | --- |
| CAT-01 | `UPI/DR/.../SWIGGY INSTAMART` | Groceries (not Food & Dining) |
| CAT-02 | `UPI/DR/.../SWIGGY` / `ZOMATO` | Food & Dining |
| CAT-03 | `UBER INDIA` / `RAPIDO` | Uber / Rapido (not Travel) |
| CAT-04 | `IRCTC`, `INDIGO`, `MAKEMYTRIP`, fuel | Travel |
| CAT-05 | `RENT`, `HOUSE RENT`, `RENT@OKAXIS` | Rent; words like `CURRENT`, `PARENT` not Rent |
| CAT-06 | `TIFFIN SERVICE`, `MESS BILL` | Tiffin |
| CAT-07 | `NEFT CR ... SALARY ...` | Salary |
| CAT-08 | `INT.PD:...` credit; interest debit narration | Credit → Bank Interest; debit → not Bank Interest |
| CAT-09 | `REFUND`, `REVERSAL`, `FAILED TXN` credits | Refunds; not income |
| CAT-10 | `REIMBURSEMENT`, `CLAIM SETTLED` credits | Reimbursements |
| CAT-11 | `SELF TRANSFER`, `OWN ACCOUNT`, `SWEEP TO` | Internal transfer (excluded, categorized) |
| CAT-12 | Unknown UPI debit with no merchant match | needs_review, suggestion Personal Transfers, categoryId null, clarification personal-transfer |
| CAT-13 | Unknown UPI credit | needs_review, suggestion Personal Transfers Received |
| CAT-14 | Unknown NEFT/IMPS debit | needs_review candidate |
| CAT-15 | Unknown card POS debit | uncategorized, no suggestion, no auto category |
| CAT-16 | Family cue in transfer-like narration (`UPI/.../MOTHER`) | needs_review, suggestion Family, not auto-assigned |
| CAT-17 | UPI to a known merchant keyword (e.g., `UPI/DR/.../BLINKIT`) | Groceries auto, not candidate |
| CAT-18 | JIO FIBER vs JIO RECHARGE vs Airtel broadband | Bills & Utilities vs Mobile Recharge vs Bills & Utilities |
| CAT-19 | User rule overrides built-in (e.g., contains `SWIGGY` → Other Expenses) | Rule wins, source rule; rules evaluated in array order (new rules unshifted/newest first) |
| CAT-20 | Rule match types contains/equals/startsWith/regex + direction filters | Correct matches (contains = whole-word phrase after normalization; startsWith/equals normalized; regex tested `'i'` on raw description); invalid regex rejected at save / skipped safely |
| CAT-21 | Rule for debit category applied to credit and vice versa | Rejected by `validateRule` at save; skipped by matcher if present in data |
| CAT-22 | Disabled rule | Not applied; toggling enabled/disabled does not retroactively apply/change transactions |
| CAT-23 | Manual resolution | status categorized, source/categorySource user, amounts/description unchanged, clarificationType and suggestedCategoryId retained (suggestion hidden once categorized) |
| CAT-24 | Built-in keyword arrays contain no individual personal names (e.g., common first names) | Static audit passes (only merchant/brand/institution cues and generic relation words) |
| CAT-25 | Categories coverage | All 26 required names exist + internal transfer + `uncategorized` system bucket = 27 defaults (18 expense + 4 income + 3 credit-special + 1 excluded + 1 system); `uncategorized` excluded from assignable lists |
| CAT-26 | Custom category assignment and direction compatibility | Allowed; incompatible direction has no selectable option; custom kinds limited to expense/income/excluded; delete unresolves txns and removes rules |

## D. Finance & reconciliation tests

| ID | Scenario | Expected |
| --- | --- | --- |
| FIN-01 | Worked example from doc 05 | All summary fields, tie-outs and percentages exact to the paise |
| FIN-02 | Refunds vs income | Refund credits only in Refunds; not in Total Income; reduce net spending |
| FIN-03 | Internal transfers (debit + credit) | Excluded from income and expenses; included in Total Credits/Debits and Net Cash Flow |
| FIN-04 | Personal transfer received | In Personal Transfers Received and Total Credits, not Total Income |
| FIN-05 | Pending debit | In Total Debits and Total Expenses and Pending bucket of Other Expenses; not in any confirmed category; blocks PDF |
| FIN-06 | Pending credit | In Total Credits and pendingCredits tie-out; not in Total Income |
| FIN-07 | Rent and Tiffin | In Total Expenses once; dedicated totals; excluded from Other Expenses breakdown; sum tie-out holds |
| FIN-08 | Zero transactions month | All totals 0; percentages 0; no NaN/Infinity |
| FIN-09 | Multiple statements same month | Totals summed; opening/closing summed only if all available; per-statement reconciliation preserved |
| FIN-10 | Multiple months | Monthly summaries computed only from that month's transactions; global history not mixed |
| FIN-11 | Custom expense/income/excluded categories | Bucketed by kind; tie-outs hold |
| FIN-12 | Large values (crores) and paise fractions | Exact integer arithmetic, correct Indian grouping |
| FIN-13 | Reconciliation ties exactly | status reconciled, difference 0 |
| FIN-14 | Closing differs by ₹1,200 | status mismatch, difference computed (`computedClosing − closing`), no values changed, diagnostics banner |
| FIN-15 | Opening missing | status unavailable, missing `opening`, `computedClosing` null even if closing exists |
| FIN-16 | Closing missing | status unavailable, missing `closing`, `computedClosing` reported for information; last txn balance hint only |
| FIN-17 | Both missing | unavailable, no divide/NaN |
| FIN-18 | Balance chain break after a missing transaction | Chain break localized at the correct transaction with expected vs actual and `differencePaise = actual − expected` |
| FIN-19 | Missing running balance on some txns | `balancesMissingCount` reported; amounts of balance-less txns accumulate into the next checked balance without false breaks |
| FIN-20 | Mismatch but internally consistent chain | note explains metadata inconsistency, not a missing transaction |
| FIN-21 | Combined month with one reconciled + one mismatch statement | overall mismatch, per-statement list keeps both statuses |
| FIN-22 | MoM changes incl. previous value 0 and negative net cash flow | correct absolute / percentage or null (`pct:null` when previous 0) shown as "—" / percentage omitted |
| FIN-23 | Category percentages | sum to 100% within rounding (otherBreakdown pct of otherExpenses; expenseDistribution pct of totalExpenses); count/totals match |
| FIN-24 | Mutability guard | Financial functions do not mutate input transactions/statements |

## DB. Backend / MySQL tests (`npm run test:db`, real MySQL `finlens_test`)

Runs against the managed local instance (`127.0.0.1:3307`, user `finlens`) using `server/app.mjs`/`server/db.mjs`/`server/admin.mjs`; each run starts from a reset schema and writes `test-results/db-summary.json`. Modeled on docs/13 §8; current suite has 23 tests (DB-01…DB-23):

| ID | Area | Scenario / expected |
| --- | --- | --- |
| DB-01 | API | `GET /api/health` reports service `finlens`, database `mysql`, dbName, serverVersion, schemaVersion and no secrets |
| DB-02 | Persistence | Empty DB → default state, `empty:true`, valid storage metadata (engine mysql, bytes, updatedAt, schemaVersion 1) |
| DB-03 | Persistence | PUT/GET rich state round-trips deep-equal (custom categories/rules order, statements/transactions order, special characters/newlines/Unicode/₹, null balances, large values) |
| DB-04 | Schema | Normalized tables hold expected rows/values/order; `meta.schema_version`, settings row, JSON columns (`meta`/`extraction`/`raw`), `balance_for` values, InnoDB/utf8mb4_unicode_ci, FK `transactions.statement_id → statements.id ON DELETE CASCADE` |
| DB-05 | Persistence | Updates, reordering and deletions round-trip through normalized tables; settings upsert |
| DB-06 | API | `DELETE /api/state` resets tables and returns default state + storage |
| DB-07 | Validation | Transactions with both debit and credit (or neither) rejected `400 invalid_state` with whitespace-normalised message |
| DB-08 | Validation | Unsupported schemaVersion / malformed settings rejected `400` |
| DB-09 | Validation | Bad rules and bad custom categories rejected `400` |
| DB-10 | API | Malformed JSON body → `400 invalid_json`; missing `state` → invalid_state |
| DB-11 | API | Body over 10 MB → `413 payload_too_large`, state unchanged |
| DB-12 | API | Wrong Content-Type → `415`, state unchanged |
| DB-13 | API | Unsupported methods → `405` with `Allow` |
| DB-14 | API | Unknown `/api/*` → JSON 404 |
| DB-15 | Static | `/` and `/index.html` served with HTML MIME, `no-cache`, security headers (GET/HEAD) |
| DB-16 | Static | CSS/JS/vendor/font assets served with correct MIME types |
| DB-17 | Security | Static serving denies `/server/**`, `/docs/**`, `/tests/**`, `/node_modules/**`, package files, `.env`, dotfiles, `test-results/**`, `PROMPT.md` |
| DB-18 | Security | Static traversal attempts (plain and URL-encoded, null bytes, backslash) rejected |
| DB-19 | Persistence | State persists across server/pool restart |
| DB-20 | Concurrency | Lock contention → `503 db_busy`; concurrent GET not blocked; writes succeed after lock release |
| DB-21 | Concurrency | Sequential/overlapping PUTs leave one complete consistent final state |
| DB-22 | Admin | `admin status` reports non-secret managed instance/database info (no password keys) |
| DB-23 | API | DB unavailable → `503 db_unavailable` for health/state with no credential leak |

Additional backend checks from docs/13 §8 (may be folded into the above or orchestrator verification): managed-instance lifecycle (`db:init/start/stop/status/reset --yes`), external mode (`setup-external` validation errors), schema ensure idempotence.

## E. Export tests

| ID | Scenario | Expected |
| --- | --- | --- |
| EXP-01 | PDF generated for finalized month | Valid PDF, landscape A4, all 8 sections present (Overview, Rent, Tiffin, Other Expenses, Personal Transfer Categorization, Income & Refund Summary, Balance Reconciliation, Complete Transaction History), month/period, INR values with ₹, reconciliation status, all transactions (no chart images) |
| EXP-02 | PDF while pending clarifications exist | Rejected by export guard (`unresolved_clarifications`); UI button disabled with explanation |
| EXP-03 | PDF with long descriptions and 100+ transactions | Text wraps within cells; rows do not overflow page bounds; repeated table header on every page; page numbers |
| EXP-04 | PDF with unreconciled statement | Reconciliation section shows mismatch/unavailable and difference; does not claim reconciled |
| EXP-05 | CSV export | Header (Date, Description, Debit/Credit (INR), Category, Suggested Category, Balance (INR), Reference, Status, Category Source, Statement, Month, Sample Data) + all rows, exact descriptions with commas/quotes/newlines escaped, amounts 2 decimals, status label Auto/Rule/Confirmed/Needs review/Uncategorized; parseable round-trip |
| EXP-06 | Excel export | Workbook has 5 sheets: Summary, Rent & Tiffin, Other Expenses, Income & Refunds, Transactions; row count/values correct; description preserved; pending-clarification note on Summary |
| EXP-07 | Sample data in report | Sample notice/badge included in PDF, CSV/Excel rows flag sample |
| EXP-08 | JSON backup → import roundtrip | State restored equal; schema v1 validated; invalid backup rejected with message |

## F. Browser E2E scenarios

| ID | Flow |
| --- | --- |
All scenarios run against the real local server + MySQL `finlens_e2e`; the backend state is reset before each scenario (fresh browser context no longer guarantees clean data — DB reset does). IDs below match `tests/e2e/**` and `test-results/e2e-summary.json`.

| ID | Flow |
| --- | --- |
| E2E-01 | First load from local server: no console errors; empty onboarding; "Explore with sample data" loads Oct–Dec 2025 into MySQL; dashboard populated with recon banner, 8 stat cards, 5 chart canvases; December has 3 pending items and pending panel visible |
| E2E-02 | Reconciliation cards show expected status; numbers checked against fixture expectations |
| E2E-03 | Click dashboard chart bars/slices (income/expense, expense distribution, category bar, debit/credit) → drill-down modal lists expected transactions; cash-flow line click switches month; reports category-trend segment opens drill; other report chart bar opens month dashboard |
| E2E-04 | Resolve pending transfer from dashboard with "remember rule"; pending count decreases; badge/source tag changes; reload keeps state (via MySQL `/api/state`) |
| E2E-05 | Edit category from Transactions table; Auto/Rule/Confirmed tags update; save rule from edit modal and verify rule in Categories. Also verify direction-aware Quick pick buttons (Uber / Rapido, Food & Dining, Family, etc. for debits; income/refund picks for credits) only select/highlight the category (Cancel leaves state unchanged), and use a quick pick to categorize a pending row |
| E2E-06 | Categories: add custom category, use it, edit name/color, delete with confirmation → rules removed and transactions return unresolved (Uncategorized) |
| E2E-07 | Rules: add (newest first), toggle off/on, edit, delete; apply-now behavior on unresolved only; toggle does not retroactively apply |
| E2E-08 | Transactions filters: search, direction, status (incl. pending/needs_review/uncategorized), category, date range, sorting by amount/date/balance, clear filters/chips, empty state, pagination (page size 50) |
| E2E-09 | Upload CSV via file input → preview → metadata editing (balances set Manual) → duplicate include toggles → import → dashboard; check row counts and totals |
| E2E-10 | Upload XLSX and text PDF → preview → import works (PDF extraction through PDF.js without explicit worker setup) |
| E2E-11 | Upload scanned/failing PDF or malformed CSV → clear error panel with code/suggestions, no import, state unchanged |
| E2E-12 | Re-upload same CSV → all strong duplicates excluded by default, Import disabled, clear message |
| E2E-13 | Upload another month → month selector switches without re-upload; dashboard values differ per month; Monthly Reports shows KPIs, 4 charts + snapshot, comparison and category tables |
| E2E-14 | PDF button disabled with reason while pending; after resolving all pending, PDF downloads; file non-empty PDF |
| E2E-15 | CSV and Excel download from dashboard/transactions produce files |
| E2E-16 | Theme toggle (system/light/dark) and Settings radio cards persist after reload (MySQL); charts legible (no canvas errors) |
| E2E-17 | Settings: MySQL assertions (`Local MySQL data & backup` card, `MySQL connected` chip, `#storage-engine`=MySQL, `#storage-database`=finlens_e2e, `#storage-server`=127.0.0.1:port, storage used/last saved, about notes), date order toggle (future uploads), statement delete, export/import backup (confirm copy mentions local MySQL database), clear all data with CLEAR confirmation (MySQL wording; workspace cleared in DB) |
| E2E-18 | Mobile viewport (390×844): drawer nav opens/closes, cards stack, no horizontal page overflow, modals usable |
| E2E-19 | Server required / connection error + retry: opening `file://` shows `#connection-error` (mentions local server/MySQL/`npm start`, `#retry-connect` visible, no onboarding/dashboard, retry stays on error); with the server, aborting `/api/state` and reloading shows the offline connection error and Retry recovers to ready state with `engine: mysql`; a failing clear (aborted PUT) shows the error toast, keeps the modal open and leaves MySQL data unchanged, and retry clears through MySQL and persists after reload. (Server/DB unavailability-and-retry is folded into this scenario; no separate E2E-22 is required.) |
| E2E-20 | Complete month with pending unresolved → attempt keyboard/scripted PDF export guarded; no download created |
| E2E-21 | Password-protected PDF flow (synthetic encrypted fixture only; `TEST_PDF_PASSWORD`/`TEST_PDF_WRONG_PASSWORD` from `tests/e2e/fixtures.mjs` — never a real statement or password): upload shows `#pdf-password-form` with heading "This PDF needs a password" and code `pdf_password_required`, no preview/import/dropzone; password input is `type=password` with autocomplete/autocapitalize off, spellcheck false, empty and focused, with helper note; empty submit shows inline validation and keeps the prompt/focus; wrong password shows "Could not unlock this PDF"/`pdf_password_incorrect`, empties/refocuses input, no preview, attempted password absent from DOM/state; correct password shows the April 2026 preview (`pdf/column-header-v1`) and removes the password form; import persists to MySQL; privacy assertions: neither password appears in preview DOM/text, toasts, `/api/state` payloads, MySQL state before/after reload, localStorage/sessionStorage, page HTML, recorded request URLs/bodies, or console output; "Choose another file" resets buffer/prompt, a fresh upload re-prompts with an empty input and no remembered password/auto-parse |

## G. Reporting

- Each run is recorded by the orchestrator in [10-test-results.md](10-test-results.md): date, command, pass/fail/skip counts, failures, link to issue IDs. E2E artifacts/screenshots are written under `test-results/` (not `docs/`).
- Each failure becomes an issue in [08-issue-log.md](08-issue-log.md), gets a fix plan before code changes, then a retest entry.
- Workstream ownership and handoff format follow [12-parallel-workstreams.md](12-parallel-workstreams.md). WS-F only aligns this spec to the MySQL/password/SBI changes and claims no outcomes; the orchestrator owns the final `npm test` / `npm run test:db` / `npm run test:e2e` / `npm run test:all` retest and the final report.

## Copy-reduction note (2027-01-01)

The UI copy reduction in [14-ui-copy-plan.md](14-ui-copy-plan.md) changed visible labels, helper text, toasts and modal copy but no data or behavior logic. E2E copy assertions were updated accordingly (E2E-01/02/03/04/05/07/08/09/10/11/12/14/17/19/21); scenario IDs and counts are unchanged (21). Where copy moved to tooltips or canvas titles, tests assert the `title`/`aria-label` value instead of visible text. Final results after the copy pass are in 10-test-results.md (139 passed).
