# 08 — Issue Log

Every defect found during smoke checks, subagent verification, the MySQL migration, PDF inspection or the final retest is recorded here. An issue is closed only after a passing retest. Fix plans were written before fixes; none of the fixes altered transaction values, descriptions or statement totals.

## Status legend

- **Open** — reproduced, not fixed
- **Fix planned** — root cause + approach written, fix not verified
- **Closed** — fixed and retested (evidence in the retest column)
- **Accepted limitation** — documented product limitation, not a defect

## Summary

| ID | Severity | Area | Title | Status | Found by / test | Retest evidence |
| --- | --- | --- | --- | --- | --- | --- |
| ISS-001 | High | Categorization | Empty category array disabled all built-in rules | Closed | Main Node probe | `CAT-*` tests, core 95 pass |
| ISS-002 | High | Extraction/Amounts | Parentheses amount parsed positive | Closed | WS-A / EXT-08 | `EXT-08` pass |
| ISS-003 | High | Excel extraction | Excel date cells could shift by one day in non-UTC zones | Closed | WS-A / EXT-09, EXT-10 | `EXT-09`, `EXT-10` pass |
| ISS-004 | Medium | Extraction/Reference | Narration reference (UTR/Ref/12-digit) not extracted when no reference column | Closed | WS-A / EXT-22 | `EXT-22`, `EXT-12` pass |
| ISS-005 | Medium | PDF extraction | Fallback layout rejected positive amounts on explicit credit-word narrations | Closed | WS-A / EXT-12 | `EXT-12` pass |
| ISS-006 | Medium | UI/CSS | `hidden` overridden by component display rules (month picker on Settings/Upload, empty chart overlays) | Closed | Main visual smoke | `E2E-01` pass |
| ISS-007 | Low | UI/CSS | Desktop sidebar close “X” visible | Closed | Main visual smoke | `E2E-01`, `E2E-18` pass |
| ISS-008 | Low | UI/Charts | Horizontal category chart skipped y-axis ticks / stayed too short | Closed | Main visual smoke | `E2E-01` pass |
| ISS-009 | High | UI/Responsive | Mobile horizontal page overflow on dashboard/transactions/settings | Closed | WS-B / E2E-18 | `E2E-18` pass |
| ISS-010 | High | UI/Charts | Month-switch chart click caused re-entrant Chart.js pageerror | Closed | WS-B / E2E-03, E2E-13 | `E2E-03`, `E2E-13` pass |
| ISS-011 | Medium | Upload preview | Duplicate override checkbox did not update row badge | Closed | WS-B / E2E-12 | `E2E-12` pass |
| ISS-012 | High | Upload preview | Editing metadata caused recursive re-render `NotFoundError` | Closed | WS-B / E2E-09 | `E2E-09` pass |
| ISS-013 | Low | Extraction/Excel | Numeric Excel amounts emitted spurious “more than 2 decimals” warnings | Closed | WS-C audit | Assertion added in `EXT-09`; core 95 pass |
| ISS-014 | Low | Exports cleanup | Dead malformed `totalCreditCount` expression in PDF builder | Closed | WS-C audit | Removed; PDF export tests pass |
| ISS-015 | Low | Documentation | Excel `cellDates` wording and FIN-15 wording inconsistent with docs/implementation | Closed | WS-A/W-C | Docs 03/07 updated (WS-C/WS-F) |
| ISS-016 | Critical | MySQL backend | `dbInfo` alias `database` (reserved word) broke server startup | Closed | WS-E; fixed by WS-D | DB 23 pass; E2E 21 pass |
| ISS-017 | High | MySQL admin | Windows `db:reset` failed EPERM removing datadir before mysqld fully exited | Closed | WS-D | DB 23 pass; reset smoke re-provisioned DBs |
| ISS-018 | Medium | E2E harness | Reload race after async init (navigation before app ready) | Closed | WS-E | `E2E-16` pass; E2E 21 pass |
| ISS-019 | Medium | Core tests | Storage unit test used removed synchronous localStorage adapter | Closed | WS-F audit / main | Storage block rewritten; `STOR-01` added; core 95 pass |
| ISS-020 | Medium | PDF report layout | Status-card text truncated; section 7 heading orphaned from its table | Closed | Main rendered-PDF inspection | Short status copy + `ensure()`; `EXP-09` pass; pages re-rendered visually |
| ISS-021 | Medium | PDF/SBI layout | Synthetic SBI header text in date band falsely flagged as malformed row | Closed | Main while adding `EXT-25` | Date band requires digits; `EXT-25` pass; real statement verified |
| ISS-022 | Medium | SBI summary resilience | Printed summary cross-check could be skipped silently if summary layout unreadable | Closed | WS-F audit | Warning added when summary unparseable; `EXT-25` pass; zero warnings on real statement |
| ISS-023 | Low | MySQL API metadata | `storage.updatedAt` was `null` for reset/empty DB instead of ISO timestamp | Closed | WS-E observation | Server returns read-time ISO when empty; DB 23 pass; E2E 21 pass |
| ISS-024 | Low | Docs | Docs/00–07 and README stale after MySQL, password prompt and SBI layout | Closed | Main / WS-F | WS-F rewrite + main patches (EXT-25/final status) |
| ISS-025 | Low | Core/API test coverage | No automated tests for HTTP storage adapter, password PDFs or SBI layout | Closed | Main | `STOR-01`, `EXT-24`, `EXT-25` added; core 95 pass |

## Details

### ISS-001 — Empty category array disabled all built-in rules
- **Severity/Area:** High / categorization. **Found in:** main Node probe before tests.
- **Reproduction:** call `categoryEngine.categorizeTransaction(txn, [], [])`; `getCategories([])` returned `[]` instead of default categories, so `SWIGGY INSTAMART` / `SALARY` fell through to transfer candidates.
- **Root cause:** array argument treated as the complete category list; probe/tests reasonably passed `[]`.
- **Fix plan:** treat an empty array as “no custom categories” and return default categories. **Fix applied:** `getCategories` in `js/categorization/categoryEngine.js`.
- **Retest:** all `CAT-*` tests (26 categories/rules) pass; final core suite 95 pass.

### ISS-002 — Parentheses amount parsed positive
- **Severity/Area:** High / money parsing. **Found by:** WS-A (`EXT-08`).
- **Reproduction:** `utils.parseAmount('(500.00)')` returned `paise=50000, negative=false` with a warning.
- **Root cause:** parentheses branch set the warning but never `negative = true`.
- **Fix plan:** mark parentheses negative and add regression coverage for debit/credit-column use. **Fix applied:** `js/utils.js#parseAmount`.
- **Retest:** `EXT-08` asserts `negative === true`, warnings and positive magnitudes in columns; core 95 pass.

### ISS-003 — Excel dates off by one day in non-UTC timezones
- **Severity/Area:** High / Excel extraction. **Found by:** WS-A (`EXT-09`, `EXT-10`).
- **Reproduction:** SheetJS `cellDates:true` returned Excel serial `45965` as local `2025-11-03 23:59:59` in Asia/Calcutta, producing `2025-11-03` instead of `2025-11-04`.
- **Root cause:** local calendar getters on SheetJS-created Date objects near midnight.
- **Fix plan:** read workbooks with `cellDates:false` so numeric serials go through the existing UTC Excel serial conversion in `utils.parseDateValue`. **Fix applied:** `js/parser/excelParser.js`.
- **Retest:** `EXT-09` (XLSX) and `EXT-10` (XLS) assert correct dates and metadata; core 95 pass.

### ISS-004 — Narration reference not extracted
- **Severity/Area:** Medium / extraction. **Found by:** WS-A (`EXT-22`).
- **Reproduction:** CSV/PDF rows with no reference column but narrations like `UTR 412345678901` or UPI tokens with a 12-digit number produced `reference: null`.
- **Root cause:** parsers only read a mapped reference column.
- **Fix plan:** add a shared narration-reference extractor (labelled `UTR`/`REF`/`RRN`/`TXN ID` or 12-digit token adjacent to UPI/NEFT/IMPS/RTGS tokens), never altering the description; use as fallback in tabular and PDF layouts. **Fix applied:** `js/parser/tabular.js#extractReferenceFromNarration`, used in tabular + PDF column/fallback layouts.
- **Retest:** `EXT-22` (CSV) and `EXT-12` (PDF fallback) pass; core 95 pass.

### ISS-005 — PDF fallback rejected positive credit-word amounts
- **Severity/Area:** Medium / PDF extraction. **Found by:** WS-A (`EXT-12`).
- **Reproduction:** date-first fallback line `03/11/2025 NEFT CR REIMBURSEMENT 1000.00 175755.00` failed with “Amount direction is ambiguous”.
- **Root cause:** fallback only accepted Dr/Cr suffix or negative sign despite docs specifying explicit credit-word cues.
- **Fix plan:** accept unsuffixed positive amounts as credit only when explicit credit words (`CR`, `CREDIT`, `DEPOSIT`, etc.) appear in the narration; otherwise remain ambiguous and fail. **Fix applied:** `js/parser/pdfParser.js#parseDateFirstLayout`.
- **Retest:** `EXT-12` passes; ambiguous unsuffixed cases remain blocked; core 95 pass.

### ISS-006 — `hidden` attribute overridden by CSS
- **Severity/Area:** Medium / UI. **Found in:** main visual smoke (screenshots of Settings/Upload/dashboard).
- **Reproduction:** empty month-picker visible on Settings and Upload; chart-empty overlays could remain visible because `.month-picker{display:flex}` / `.chart-empty{display:grid}` outranked the UA `[hidden]` rule.
- **Root cause:** author CSS display rules override the user-agent `[hidden]{display:none}` rule.
- **Fix plan:** add a global `[hidden]{display:none !important}` rule and verify hidden toggles. **Fix applied:** `css/style.css`.
- **Retest:** `E2E-01` verifies month picker visibility/absence per view and chart rendering; E2E 21 pass.

### ISS-007 — Desktop sidebar close button visible
- **Severity/Area:** Low / UI. **Found in:** main visual smoke.
- **Reproduction:** the “X” close button appeared in the desktop sidebar at 1440px.
- **Root cause:** `.icon-btn { display:inline-flex }` was defined later with equal specificity and overrode `.sidebar-close { display:none }`.
- **Fix plan:** scope the hidden/visible rules as `.sidebar .sidebar-close`. **Fix applied:** `css/style.css` (desktop hidden; shown only in ≤900px drawer media query).
- **Retest:** `E2E-01` asserts desktop close button is hidden; `E2E-18` opens/closes drawer via it; E2E 21 pass.

### ISS-008 — Horizontal category chart tick skipping / short height
- **Severity/Area:** Low / charts. **Found in:** main visual smoke.
- **Reproduction:** `Category-wise Expenses` at 15 categories showed only alternate y-axis labels and felt cramped at 270px.
- **Root cause:** Chart.js `autoSkip` default with fixed box height.
- **Fix plan:** size the chart box from category count (max 260 vs `count*28+44` px) and set y ticks `autoSkip:false`. **Fix applied:** `js/dashboard.js`.
- **Retest:** `E2E-01` verifies one y tick per category label after chart creation; screenshot `test-results/e2e/e2e-01-dashboard.png`; E2E 21 pass.

### ISS-009 — Mobile horizontal overflow
- **Severity/Area:** High / responsive UI. **Found by:** WS-B (`E2E-18`).
- **Reproduction:** at 390×844, dashboard/transactions/settings document `scrollWidth` exceeded viewport because (a) `.sr-only` table header labels were absolutely positioned relative to the document, and (b) `.settings-grid` used `1fr` (min-content constrained by wide tables).
- **Root cause:** missing positioning context on `.table-wrap`; grid min-width defaults.
- **Fix plan:** `.table-wrap{position:relative}`, `minmax(0,1fr)` grid columns + `min-width:0` on children. **Fix applied:** `css/style.css`, `css/dashboard.css`.
- **Retest:** `E2E-18` asserts no horizontal overflow on all six views and usable modal; E2E 21 pass.

### ISS-010 — Chart-month switch re-entrancy pageerror
- **Severity/Area:** High / chart interaction. **Found by:** WS-B (`E2E-03`, `E2E-13`).
- **Reproduction:** clicking the cash-flow line point or a report chart bar that switches months threw `Cannot read properties of null (reading 'save')` because `openMonth` destroyed the active Chart.js instance during its own onClick.
- **Root cause:** synchronous view re-render inside Chart.js event handling.
- **Fix plan:** defer month-switch navigation/callback with `setTimeout(..., 0)` so the chart event completes first. **Fix applied:** `js/dashboard.js` in both dashboard and report chart click handlers.
- **Retest:** `E2E-03` (real canvas click switches to Oct 2025, 5 charts rebuilt, no page errors) and `E2E-13` pass.

### ISS-011 — Duplicate override badge stale
- **Severity/Area:** Medium / upload preview. **Found by:** WS-B (`E2E-12`).
- **Reproduction:** ticking Include on an excluded duplicate updated counts but the status badge still read “Duplicate — excluded”.
- **Root cause:** include change handler updated counts/row class only.
- **Fix plan:** update the status cell via `duplicateBadge()` using current flags when a checkbox changes. **Fix applied:** `js/uploadView.js`.
- **Retest:** `E2E-12` asserts override enables import, updates badge and audit note; E2E 21 pass.

### ISS-012 — Metadata edit recursive re-render error
- **Severity/Area:** High / upload preview. **Found by:** WS-B (`E2E-09`).
- **Reproduction:** changing opening/closing balance or month re-rendered and removed the focused input, firing a native `change` recursively and throwing `NotFoundError`.
- **Root cause:** rendering inside an input's own change event without blur/re-entrancy guard.
- **Fix plan:** guard re-render via `rerenderFrom(input)` that blurs before rendering and ignores re-entrant calls. **Fix applied:** `js/uploadView.js`.
- **Retest:** `E2E-09` edits opening balance and account label, imports with corrected totals, no page errors; E2E 21 pass.

### ISS-013 — Spurious Excel numeric rounding warnings
- **Severity/Area:** Low / extraction UX. **Found by:** WS-C audit.
- **Reproduction:** every numeric Excel amount was converted via `toFixed(6)`, producing a “more than 2 decimals and was rounded” warning even for 245.5.
- **Root cause:** numeric values routed through the over-precise text branch.
- **Fix plan:** round numeric inputs once to paise without warnings; keep warnings for over-precise text. **Fix applied:** `js/utils.js#parseAmount` numeric branch. **Regression:** assertion added in `EXT-09` that no such warning appears.
- **Retest:** core 95 pass.

### ISS-014 — Dead expression in PDF builder
- **Severity/Area:** Low / cleanup. **Found by:** WS-C audit.
- **Reproduction:** unused `totalCreditCount` expression with a malformed ternary in `js/exports.js`; harmless but confusing.
- **Fix plan/action:** remove the dead expression and rely on the direct credit-transaction count already used for the Total Credits row. **Retest:** all export tests and PDF text checks pass (core 95; E2E 21).

### ISS-015 — Documentation inconsistencies (pre-MySQL docs)
- **Severity/Area:** Low / docs. **Found by:** WS-A (FIN-15 wording, Excel `cellDates:false`) and WS-C.
- **Fix/retest:** WS-C and WS-F rewrote docs/00–07 for actual implementation and MySQL; `EXT-25` fixture note patched by main. No code impact.

### ISS-016 — MySQL `database` reserved alias broke startup
- **Severity/Area:** Critical / backend. **Found by:** WS-E while starting the real backend; fixed concurrently by WS-D.
- **Reproduction:** `createFinLensServer()` / `startServer()` failed with `ER_PARSE_ERROR` from `db.mjs` `dbInfo` query `SELECT DATABASE() AS database`.
- **Root cause:** `DATABASE` is a reserved word as a bare alias in MySQL 8.
- **Fix plan/action:** alias as `dbName` and read that field. **Retest:** server starts, health/state succeed; DB 23 pass; E2E 21 pass.

### ISS-017 — Windows `db:reset` EPERM
- **Severity/Area:** High / admin tooling. **Found by:** WS-D.
- **Reproduction:** `node server/admin.mjs reset --yes` failed to remove `server/mysql-data` with EPERM because shutdown only waited for TCP port release while `mysqld` was still exiting.
- **Root cause:** incomplete stop wait and immediate recursive delete.
- **Fix plan/action:** wait for the PID/mysqld process exit (pid file/process check) plus retry deletion. **Retest:** reset smoke re-provisioned all three databases/schemas; DB 23 pass.

### ISS-018 — E2E reload race after async init
- **Severity/Area:** Medium / test harness. **Found by:** WS-E.
- **Reproduction:** after reload, `navTo` clicked navigation before async MySQL load completed; test failed intermittently/timed out.
- **Root cause:** app init became async; old harness assumed synchronous ready.
- **Fix plan/action:** add `waitAppReady` before navigation/reload interactions in harness. **Retest:** `E2E-16` and full E2E 21 pass repeatedly.

### ISS-019 — Core storage unit test used removed adapter
- **Severity/Area:** Medium / test migration. **Found by:** WS-F audit + main baseline run (`EXP-08` failure, 90/1).
- **Reproduction:** `npm test` after MySQL frontend migration: old EXP-08 storage block called sync `saveState` with localStorage-style backend and got `undefined`.
- **Root cause:** storage API intentionally changed to async HTTP backend per docs/13.
- **Fix plan/action:** rewrite storage portion of `EXP-08` for async backend contract + error paths; add `STOR-01` for `createHttpBackend` GET/PUT/DELETE, invalid server state and offline errors. **Retest:** core suite 95 passed, 0 failed.

### ISS-020 — PDF status text truncation and orphan section heading
- **Severity/Area:** Medium / report layout. **Found in:** main rendered-PDF inspection (`report-p1.png`, `report-p2.png` before fix).
- **Reproduction:** page 1 status card detail was cut at the card edge; page 3 ended with “7 Balance Reconciliation” heading while its table started on page 4.
- **Root cause:** status detail was a long single line drawn with only the first split line; section 7 only ensured room for the heading, not the table.
- **Fix plan/action:** shorten status card details to fit one line; add `ensure(...)` space checks before sections 2–7 (with 92pt for reconciliation) and extra gap after overview note; keep section 8 starting on a fresh landscape page. **Regression:** `EXP-09` asserts heading+table share a page, status copy is non-truncated, and history text stays inside page bounds. **Retest:** `EXP-09` passes; regenerated PDF pages rendered and visually checked (page 1 status text complete; page 4 has heading + full reconciliation table); core 95 pass; E2E PDF download passes.

### ISS-021 — SBI synthetic fixture header text in date band
- **Severity/Area:** Medium / PDF SBI layout. **Found in:** main when adding `EXT-25` (test initially failed with `Could not read transaction date "State Bank of India"`).
- **Reproduction:** a synthetic header line had non-date text in the date band plus numeric items in amount bands; parser treated any non-empty invalid date text + amounts as a malformed transaction.
- **Root cause:** malformed-row condition did not distinguish date-looking text from header text.
- **Fix plan/action:** require the date-band text to contain a digit before flagging a malformed dated row; move the fixture's account label to its own line to match the real template. **Retest:** `EXT-25` passes (4 rows, continuation across pages, summary cross-check, mismatch fails closed); final core 95 pass. Real SBI statement had already parsed cleanly and was re-verified.

### ISS-022 — SBI summary cross-check could be skipped silently
- **Severity/Area:** Medium / parser transparency. **Found by:** WS-F audit.
- **Reproduction:** if the SBI summary label/value rows did not match the expected pattern, `extractSbiMeta.summary` stayed `null` and no warning was emitted while opening/closing came from derived values.
- **Root cause:** only the parsed-summary path added information; unparseable summary was silent.
- **Fix plan/action:** emit an explicit extraction warning when the printed Statement Summary cannot be read for cross-checking (opening/closing then come from account summary/derived values and preview must be verified); the summary cross-check still blocks import whenever it can be parsed and disagrees. **Retest:** `EXT-25` asserts no such warning for the valid synthetic fixture; real statement had zero warnings and matched summary; core 95 pass.

### ISS-023 — `updatedAt` null on empty database
- **Severity/Area:** Low / API metadata. **Found by:** WS-E observation during E2E.
- **Reproduction:** `GET /api/state` on a reset DB returned `storage.updatedAt: null`, contrary to docs/13 (ISO timestamp of last write/read).
- **Fix plan/action:** when no stored settings timestamp exists, return the read time as ISO timestamp. **Retest:** DB 23 pass, E2E 21 pass after change.

### ISS-024 — Stale product documentation
- **Severity/Area:** Low / docs. **Found by:** main after MySQL, password prompt and SBI layout.
- **Reproduction:** docs 00–07 still described localStorage, file:// support, remove-password guidance and the old test counts.
- **Fix plan/action:** WS-F rewrote owned docs against code; main patched 03/07 for the synthetic SBI fixture/final evidence and updated README statuses. **Retest:** doc review; no stale “localStorage persistence / no backend / file:// supported” claims remain in 00–07/README.

### ISS-025 — Missing tests for new persistence and PDF features
- **Severity/Area:** Low / coverage. **Found by:** main.
- **Reproduction:** no tests covered the HTTP storage adapter, encrypted PDFs or SBI layout until added.
- **Fix plan/action:** added `STOR-01` (HTTP adapter contract), `EXT-24` (encrypted PDF required/wrong/correct, no password leakage), `EXT-25` (SBI layout, continuation, cross-check, fail-closed), plus E2E-21 (password prompt UI/privacy, synthetic fixture). **Retest:** core 95 pass; E2E 21 pass.

## Accepted limitations / notes (not defects)

- **PDF.js worker not explicitly configured:** `GlobalWorkerOptions.workerSrc` is not set; Chrome E2E (HTTP and the earlier file:// probe) loaded PDFs through PDF.js fallback. Works in tested browsers; real-bank PDF layouts beyond column-header, date-first and SBI Summary templates are not claimed.
- **OCR is out of scope:** scanned/image-only PDFs are detected and rejected with `pdf_scanned_or_no_text`.
- **Password-protected PDFs:** supported for text PDFs; passwords are never stored. OCR/scanned encrypted PDFs still fail with the scanned-PDF message after unlock.
- **SBI template scope:** `sbi-summary-v1` targets the measured 595pt Statement Summary template (multi-page, two date columns, narration, ref/debit/credit/balance, printed summary). Other SBI statement designs or materially different templates will fall back or fail closed with diagnostics; no silent guessing. In the user-provided statement, some UPI narrations wrap/truncate words (e.g. “Refu” for refund) in the PDF itself, so those rows remain pending for user confirmation rather than being force-matched.
- **`file://` no longer supported:** persistence requires the local HTTP server (`npm start`); opening the file directly shows the connection-error screen with retry guidance (verified by E2E-19).
- **`included` is preview-only:** not persisted in MySQL; imported transactions are always included. `transactions.balance_for` is persisted for round-trip fidelity (recorded in 02/13).
- **MySQL 3306 service untouched:** default setup uses the managed instance on 3307 because the existing MySQL80 root credential was not available; external MySQL can be configured via env and `npm run setup-external`.
- **Not automated:** drag-and-drop OS gesture, native file picker, OS-level browser password prompts, real external bank APIs, and other browser engines. Real bank PDF flow was exercised manually in local headless Chrome with a synthetic and a user-provided statement; no real statement content or password is stored in the repo/test artifacts.

## Copy-pass note (2027-01-01)

The UI copy reduction pass (plan 14) introduced no new defects. E2E copy expectations were updated in place for the approved wording; functional assertions, state checks, totals and privacy checks were unchanged and all 139 tests pass. The 25 logged issues above remain Closed; the accepted limitations are unchanged.
