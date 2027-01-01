# 10 — Test Results

Runs are recorded newest-last. Every failure found during the build is tracked in [08-issue-log.md](08-issue-log.md) with fix and retest evidence. Final machine-readable summaries live in `test-results/`.

## Final verification — 2026-12-31 — `npm run test:all` (exit 0)

| Suite | Command | Passed | Failed | Skipped | Evidence |
| --- | --- | --- | --- | --- | --- |
| Core unit / integration / export (no DB) | `npm test` → `node tests/run-tests.mjs` | **95** | 0 | 0 | `test-results/unit-summary.json` |
| MySQL backend (real MySQL 8.0.46, `finlens_test`) | `npm run test:db` → `node tests/server/run-db-tests.mjs` | **23** | 0 | 0 | `test-results/db-summary.json`, `test-results/db/report.json` |
| Browser E2E (real Node server + MySQL `finlens_e2e`, headless Chrome) | `npm run test:e2e` → `node tests/e2e.mjs` | **21** | 0 | 0 | `test-results/e2e-summary.json`, 17 screenshots in `test-results/e2e/` |
| **Total** | `npm run test:all` | **139** | **0** | **0** | all three summaries overwritten by the final run |

Additional final runtime smoke (separate from test suites):

- `npm run db:status`: managed MySQL 8.0.46 running at 127.0.0.1:3307; `finlens`, `finlens_test`, `finlens_e2e` present; app user `finlens`; schema initialized; no secrets printed.
- `node server/server.mjs` on `127.0.0.1:4173` against runtime DB `finlens`: `GET /api/health` → `ok=true, database=mysql, serverVersion=8.0.46, schemaVersion=1`; `GET /` → 200 (`FinLens — Personal Finance Analyzer`); `GET /api/state` → `ok=true, statements=0, storage.engine=mysql, database=finlens`. Web server stopped after the smoke; managed mysqld intentionally left running (stop with `npm run db:stop`).

## Core suite coverage (95 tests, 10 files)

`tests/run-tests.mjs` loads `tests/unit/*.test.mjs`: `categorization`, `duplicates`, `exports`, `extraction-csv`, `extraction-pdf`, `finance`, `reconciliation`, `integration` (plus storage tests inside exports).

- **Extraction (CSV/Excel/PDF) — EXT-01..25:** CSV layouts/headers/delimiters/metadata; single amount + Dr/Cr and suffix directions; signed amounts; date formats and DMY/MDY; negative/zero; ambiguous direction rejection; malformed row fail-closed; continuation/carried-forward dates; derived balances; multi-month; narration reference extraction; XLSX + XLS with real date cells and cover-sheet selection; multi-page column-header PDF; fallback date-first PDF; scanned/blank PDF rejection; encrypted PDF (required/wrong/correct, no password leakage) = **EXT-24**; synthetic SBI Statement Summary PDF (multi-page continuation, metadata, categories/reconciliation, summary mismatch fail-closed) = **EXT-25**.
- **Duplicates — DUP-01..08:** strong/weak matching, distinct references/balances not duplicates, in-file duplicates, force include decision contract.
- **Categorization — CAT-01..26:** groceries vs food, Uber/Rapido vs travel, rent/tiffin edge words, salary/interest/refunds/reimbursements/internal transfer, mobile vs utilities, subscriptions precedence, user rules overrides/match types/direction/regex/disabled, candidates/family cues/unknown, category coverage and no personal names.
- **Finance/reconciliation — FIN-01..24:** worked example, all tie-outs, refunds, internal transfers, personal received, pending debit/credit, rent/tiffin vs other expenses, zero month, multi-statement, multi-month isolation, custom categories, crores/paise, reconciled/mismatch/unavailable, chain breaks, missing balances, metadata-only mismatch, combined status, MoM zero/negative, immutability.
- **Exports & persistence — EXP-01..09, STOR-01, INT-01:** landscape PDF all 8 sections with ₹, gating, long/many rows, mismatch rendering, CSV (BOM/escaping/columns), Excel 5 sheets, sample labels, JSON backup roundtrip + invalid backup rejection, async backend load/save/reset, HTTP adapter GET/PUT/DELETE/invalid state/offline errors (`STOR-01`), CSV→categorize→summarize→reconcile→exports integration. **EXP-09** added for PDF layout polish (status copy, section heading+table same page, page bounds).
- Not covered here: browser DOM/flows (E2E suite), real MySQL persistence (DB suite), visual PDF rendering (manual render inspection below), OCR/scanned encrypted PDFs (unsupported by design).

## MySQL backend suite coverage (23 tests, real MySQL 8.0.46, `finlens_test`)

See `test-results/db-summary.json` coverage map. Areas: API (health, empty, GET/PUT/DELETE, 405/404/invalid JSON/415/413/validation 400), persistence (rich sample + custom categories/rules/unicode/₹/newlines/nulls/large values/order, normalized table row counts & sort indexes, update/reorder/cascade, restore/default, restart across server+pool), schema (InnoDB/utf8mb4, constraints), static serving (MIME, security headers, HEAD, sensitive path denial, traversal variants), concurrency (named-lock 503 `db_busy`, GET not blocked, rollback/consistency, overlapping PUTs), admin status/non-secret, DB-unavailable mapping. Not covered: live network drop/deadlock simulation, non-local external server, real Ctrl+C termination on Windows (kill used), browser flows.

## Browser E2E coverage (21 scenarios, real server + MySQL, headless system Chrome, 17 screenshots)

`E2E-01` onboarding/sample/dashboard/8 stat cards/5 charts/pending panel/visual regressions; `E2E-02` exact December 2025 numbers/reconciliation/tie-outs; `E2E-03` chart drill-downs + cash-flow month switch; `E2E-04` pending resolution + remember rule + reload persistence; `E2E-05` transaction edit/save-as-rule; `E2E-06` custom category add/assign/edit/delete; `E2E-07` rules CRUD/toggle/apply-now; `E2E-08` filters/search/date/status/sort/chips/pagination; `E2E-09` CSV upload/preview/metadata edit/import; `E2E-10` XLSX + text PDF upload/import; `E2E-11` failing uploads (malformed CSV/random CSV/scanned PDF); `E2E-12` duplicate re-upload/override; `E2E-13` month switching/reports/trends; `E2E-14` PDF gating + download; `E2E-15` CSV/Excel downloads; `E2E-16` themes + reload persistence + chart rebuild; `E2E-17` settings date order, backup export/import, statement delete, clear-all type-confirm (MySQL copy asserted); `E2E-18` mobile 390×844 drawer/no overflow/modal; `E2E-19` server required (file:// connection error), offline `/api/state` Retry recovery, save-failure leaves data intact; `E2E-20` programmatic PDF guard no download; **`E2E-21`** encrypted synthetic PDF password prompt (empty/wrong/correct retry), import, password absent from MySQL state/storage/DOM/requests/console/toasts. Every scenario starts from a reset `finlens_e2e` DB. Not automated: OS-native file dialogs/drag-drop gesture, other browsers, real bank PDFs (manual below).

## Manual real-statement verification (user-provided SBI PDF, aggregate facts only)

Performed by the orchestrator in local headless Chrome against the real Node server + MySQL (`finlens_e2e`), with the temp script deleted and the test DB reset afterwards. No statement content, account identifiers or password were saved to the repo, docs, tests or artifacts.

- Upload of the password-protected 6-page SBI PDF showed the website password prompt (`type=password`, empty, focused, no echo). Correct password unlocked to preview: **56 transactions**, period **01–31 Dec 2026**, bank State Bank of India, opening **₹94,316.12**, closing **₹1,50,423.84**, debits **₹46,670.28**, credits **₹1,02,778.00**, zero extraction warnings, 56 included rows.
- Import to MySQL succeeded; monthly summary: closing computed **₹1,50,423.84**, difference **₹0.00**, status **reconciled**, integrity warnings **0**; pending **31** (26 debit + 5 credit transfer-like narrations) left for user confirmation; PDF export disabled while pending. All DB accounts/amounts matched the printed Statement Summary before import (parser cross-check).
- Privacy checks: password not in DOM after submit, app state, `/api/state` response/MySQL state or localStorage/sessionStorage; no console/page errors.
- After the check, `resetState()` cleared the E2E DB so the real statement data does not remain in the test database.

## PDF visual inspection (rendered sample report, offscreen tooling outside repo)

- Rendered all pages of the finalized sample December 2025 PDF to images. Initial inspection found truncated status-card copy and an orphaned section 7 heading on page 3 (ISS-020); both fixed in `js/exports.js`.
- After fix (`report2-p*.png` temp artifacts): page 1 status strip text complete (“Equation matches statement closing.”), 8 metric cards, rent table; page 2 Tiffin + Other Expenses with totals/percentages; page 3 Personal Transfers + Income & Refund Summary; **page 4 Balance Reconciliation heading + full table + per-statement line on one page**; pages 5–6 Complete Transaction History in landscape with repeated header and all 28 transactions inside page bounds; ₹ glyph rendered correctly with embedded Poppins. Automated checks for these properties are in `EXP-09` and pass.

## Run history (summary)

| Run | Date | Command / scope | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-31 | Main preliminary probes (Node/browser smoke) | Pass (manual) | Caught ISS-001, ISS-006–008; no formal counts |
| 2 | 2026-12-31 | Wave 1 `npm test` after WS-A | 91 passed, 0 failed | Fixed ISS-002–005 |
| 3 | 2026-12-31 | Wave 1 `npm run test:e2e` after WS-B | 20 passed, 0 failed | Fixed ISS-009–012 |
| 4 | 2026-12-31 | MySQL migration baseline `npm test` | 90 passed, 1 failed | EXP-08 old storage adapter (ISS-019) |
| 5 | 2026-12-31 | WS-D `npm run test:db` | 23 passed, 0 failed | Real MySQL `finlens_test`; fixed ISS-016/017 |
| 6 | 2026-12-31 | WS-G `npm run test:e2e` incl. E2E-21 | 21 passed, 0 failed | Synthetic encrypted PDF/privacy |
| 7 | 2026-12-31 | `npm run test:all` (after core test updates, before PDF polish) | 94 core + 23 DB + 21 E2E pass | EXP-09 not yet added |
| 8 | 2026-12-31 | `npm run test:all` (final, after PDF polish/tests/docs/server metadata fix) | **95 core + 23 DB + 21 E2E = 139 passed, 0 failed, 0 skipped, exit 0** | Final evidence; summaries in `test-results/` |

## Skipped / unverified / limitations

- No tests skipped in any final suite.
- Scanned/image PDFs (OCR) are rejected by design and not tested for OCR.
- SBI layout is verified against the user's SBI template and a synthetic fixture; other banks'/SBI templates may fall back to column-header/date-first or fail closed with diagnostics.
- Browser automation is Chrome on Windows; security-prompt handling beyond HTML password form, other browsers and real bank-export PDF variety are not automatically verified.
- External MySQL server mode was exercised only via env overrides pointing at the local managed server, not a second remote MySQL host.
- `file://` is intentionally unsupported; E2E-19 verifies the connection-error/retry path instead.

## Follow-up verification - 2027-01-01 - Quick categorize buttons

- Feature: direction-aware Quick pick buttons in the edit/categorize modal (debit: Uber / Rapido, Food & Dining, Family, Groceries, Personal Transfers, Rent, Tiffin; credit: Salary, Freelance / Other Income, Refunds, Reimbursements, Personal Transfers Received, Bank Interest, Other Credits). Picks select + highlight the category without auto-saving; manual select clears highlight; rule preview updates if Remember is checked.
- E2E-05 (extended): verifies debit quick-pick list/active state, clicking Uber / Rapido, Family and Food & Dining updates the select and aria-pressed state, manual selection clears highlight, pending POS row is categorized through the Groceries quick pick, credit modal exposes only credit-appropriate picks, selecting Salary works, and Cancel leaves the original category and MySQL state unchanged.
- Command: `npm run test:all` (exit 0) - core **95 passed**, DB **23 passed**, E2E **21 passed** (E2E-05 extended, scenario count unchanged); 0 failed, 0 skipped. Machine-readable summaries rewritten under `test-results/`.
- Visual check: modal screenshot confirmed the Quick pick row, colored dots, active Family highlight and the Remember helper text now rendering below its title.

## Final verification after UI copy reduction - 2027-01-01

- Command: `npm run test:all` (exit 0) - core **95 passed**, DB **23 passed**, E2E **21 passed**; 0 failed, 0 skipped. Machine-readable summaries rewritten under `test-results/`.
- E2E copy assertions updated for plan 14 across E2E-01/02/03/04/05/07/08/09/10/11/12/14/17/19/21; no functional assertions weakened. New checks confirm removed verbose copy is gone and tooltips/canvas titles retain hidden detail.
- Fresh screenshots (onboarding, upload landing, dashboard full page, transactions, categories, reports, settings, edit modal) reviewed with no console/page errors. Measured innerText word counts: onboarding 145 -> 68, upload 220 -> 94, dashboard 950 -> 650, categories 608 -> 430, reports 404 -> 273, settings 491 -> 282, edit modal 252 -> 174 (counts include table rows/select options).
- Running app at http://127.0.0.1:4173 verified to serve updated files (`server ok=True`, quick UI JS/CSS present).
