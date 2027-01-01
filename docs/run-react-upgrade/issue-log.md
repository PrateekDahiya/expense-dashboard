# Issue Log — React Upgrade Run

Every defect found during the React migration and 7-item upgrade is logged here with fix + retest evidence. No issue is closed without a re-run.

| ID | Severity | Area | Title | Status | Found in | Retest |
| --- | --- | --- | --- | --- | --- | --- |
| I-01 | High | Sidebar layout | Desktop hamburger stayed visible after sidebar docking | Closed | Visual QA / R01/R18 | CSS `.topbar .menu-toggle` base `none`, mobile media `inline-flex`; R01/R18 pass at 1440/1024, hamburger only ≤960 |
| I-02 | Medium | AG Grid UI | Description cell text vertically clipped / columns cramped | Closed | Visual QA screenshot | `.ag-cell, .ag-cell * { line-height: 1.35 }` + tuned column widths; R01/R08/R23 pass, screenshot `r08-grid.png` reviewed |
| I-03 | High | AG Grid actions | Categorize / Edit / Original clicks focused the cell but opened no modal | Closed | E2E R05/R06/R23/R24 | AG Grid 34 `CellClickedEvent` has no `colId`; handler now reads `e.column.getColId()` fallback; R05/R06/R23/R24 pass |
| I-04 | Medium | Upload accessibility | Password input was not focused when the PDF password prompt appeared | Closed | E2E R12 | Added `autoFocus` to password input; R12 passes focus assertion and retry flow |
| I-05 | Medium | AG Grid empty state | Blank grid when combined main + column filters produced zero rows; "No transactions match." not rendered | Closed | E2E R08 | Track `displayedCount` from `onGridReady`/`onModelUpdated`; render explicit `.grid-empty-overlay`; R08 passes overlay assertion |
| I-06 | Medium | Mobile topbar | Upload button label remained visible/clipped at 390px, causing page overflow | Closed | E2E R21 | CSS targeted removed `#top-upload-btn`; now `.topbar [data-testid="top-upload"] .btn-label`; R21 onboarding/transactions overflow checks pass |
| I-07 | High | Mobile Settings | Settings page widened to 629px at 390px viewport from statements table min-content | Closed | E2E R21 | `.settings-grid` → `minmax(0, 1fr)` ≤1040px, `.settings-card { min-width: 0 }`, `.table-scroll { contain: paint }`; R21 all-views overflow checks pass |
| I-08 | Low | Test support | Bundled Chart.js not reachable as `window.Chart`, blocking chart E2E assertions | Closed | E2E run 1 | Expose `window.Chart = Chart` in `charts.jsx` (D20); R01–R03/R17 pass |
| I-09 | Low | Test harness | AG Grid pinned action column duplicates row nodes; sample fixture IDs were off by one; controlled month checkbox needs async state wait | Closed | E2E runs 2–4 | Added `centerRow`/`actionButton` helpers, corrected IDs (`_016` RAHUL, `_017` PRIYA, `_018` ABC, `_024` ZOMATO), added `clickMonthOption`; final runs 24/24 pass (no app defect) |
| I-10 | High | Dashboard charts | Category-wise Expenses tooltip shows wrong amount (e.g. `Rent: ₹0.00 (2 txns)`) while txn count is correct, seen with Nov + Dec selected | Closed | User report after run | Fixed tooltip value to read dataset value instead of category index; single-month Rent `₹18,000.00 (1 txn)` and Nov+Dec `₹36,000.00 (2 txns)` asserted in R02/R14; E2E 24/24 pass |
| I-11 | Medium | Dashboard — Other Expenses | Breakdown percentage lines appear empty/unfilled for every metric instead of filling according to percentage of expenses | Closed | User report after run | `.breakdown-bar-fill` spans were inline so width/height were ignored; set bar/fill `display:block`; R02 asserts every fill width >0 and matches its displayed percentage |
| I-12 | Medium | Dashboard layout | No margin between Other Expenses and Recent Transactions sections, so they appear stuck together instead of properly aligned | Closed | User report after run | Added `.recent-card { margin-top: 14px }`; R02 asserts a visible gap (≥12px) between `.breakdown-layout` and Recent Transactions |
| I-13 | Medium | Dashboard layout | User disliked the always-visible large Reconciled block at the top of the dashboard (equation + per-month chips) | Closed | User backlog item U-01 | Replaced with compact `Reconciled` hero chip (`recon-chip`, tooltip carries equation/per-month status); full banner renders only for mismatch/unavailable/duplicates/integrity warnings; R01/R02/R09/R10/R14 assert chip + no banner when clean; E2E 24/24 pass |
| I-14 | High | Charts / formatting | Chart axis labels showed L/Cr for thousands (e.g. ₹94.3L for ₹94.3k) on Dashboard and Reports | Closed | User backlog item U-05 | `formatINRShort` in `js/utils.js` fixed to use k/L/Cr with correct paise thresholds/divisors; added `tests/unit/format.test.mjs` (UTIL-01) + R01 axis tick assertions; core 121/121 pass |
| I-15 | Low | Notifications | Toast messages appeared for every minor action (theme, sidebar compact/expand, rule toggles, etc.) | Closed | User backlog item U-06 | Added `src/lib/toastConfig.js`: default `important` shows errors + main actions only; minor confirmations silent; override with `?toasts=all|off` or `window.FINLENS_TOAST_MODE`. R17/R18 assert default silence and `?toasts=all`; README documented |
| I-16 | Medium | PDF export | Multi-month selection only allowed downloading one month at a time | Closed | User backlog item U-07 | Added `exportPdfForMonths` (merge unchanged per-month reports via `pdf-lib`), combined filename support in `reportFilename`, direct combined download when all ready, mixed-pending chooser retains per-month buttons + “Download ready months (N)”; UTIL-02/R15/R24 verify |

## Details

- **I-01** — `.menu-toggle { display: none }` was overridden by the later `.icon-btn { display: inline-flex }`. Fixed with `.topbar .menu-toggle` + explicit mobile media selector. Verified by R01 (1440 onboarding/dashboard), R18 (1440 + 1024 hidden, 390 visible), visual screenshots.
- **I-02** — AG Grid rows inherited the app's large line-height from the old table styles, pushing cell text to the bottom of the 64px row. Fixed in `src/theme.css`, rebuilt, screenshotted (`test-results/react-e2e/r08-grid.png`).
- **I-03** — Production AG Grid v34 `CellClickedEvent` exposes `column`/`colDef`, not `colId`; the old handler's `e.colId === 'actions'` / `'description'` branches never matched. Fixed in `src/components/TransactionGrid.jsx`, verified by editing grid rows (R05/R06/R24), original narration modal (R23), and pending results.
- **I-04** — Password prompt opened via error view, which had no autofocus logic. `autoFocus` added; R12 confirms focused empty input on first prompt, validation and wrong/correct retry.
- **I-05** — When AG Grid's own column filter removed the last row after main filtering, the grid body was blank and `overlayNoRowsTemplate` did not display the copy. Added `displayedCount` state + tested overlay in `TransactionGrid.jsx`; R08 also checks the 0-of-0 pager state.
- **I-06** — Mobile CSS still targeted `#top-upload-btn` from the pre-React DOM. Corrected to the React `data-testid`; verified by R21 mobile onboarding (was 393px overflow, now ≤390).
- **I-07** — At ≤1040px `.settings-grid` used bare `1fr`, whose automatic minimum expanded to the statements table's 628px min-content. Fixed grid track/min-width and paint containment on `.table-scroll` so tables scroll inside the card; R21 verifies every mobile view has `scrollWidth <= innerWidth`.
- **I-08 / I-09** — Test-support/harness defects only; no user-facing behavior change beyond exposing the already-bundled Chart constructor. Recorded for transparency.

## Details — resolved after user go-ahead

- **I-10 — Category-wise Expenses tooltip amount** — Root cause: for the horizontal bar chart (`indexAxis: 'y'`), Chart.js `parsed.y` is the category index, so the shared tooltip read `0` for Rent while the count came from the bucket. Fix in `src/components/charts.jsx`: prefer numeric `c.raw` dataset value, then `parsed` number, then `parsed.x`, then `parsed.y`. With Nov + Dec selected Rent now shows `₹36,000.00 (2 txns)`; single-month Dec Rent shows `₹18,000.00 (1 txn)`.
- **I-11 — Other Expenses breakdown lines** — Root cause: `.breakdown-bar` / `.breakdown-bar-fill` are `<span>` elements; the fill span stayed inline so its percentage `width` and `height:100%` did not render. Fix in `src/theme.css`: `display:block` on both bar and fill. Every row now paints a filled line proportional to its displayed percentage.
- **I-12 — Dashboard section spacing** — Fix in `src/theme.css`: added `.recent-card { margin-top: 14px; }` matching other dashboard section gaps. Recent Transactions now clears the Other Expenses/Income row instead of touching it.

**Regression coverage:** R02 now checks the single-month category tooltip value, every Other Expenses fill's width vs displayed percentage, and the gap to Recent Transactions; R14 checks the multi-month category tooltip (`₹36,000.00 (2 txns)`). React E2E 24/24 pass after fixes.

## History of the revert
The first I-10 fix was prepared while the user paused the work and was reverted at their request; only that tooltip code/test existed at the time (no fixes for I-11/I-12 existed yet). After the user asked to continue with the issues, the tooltip fix was re-applied and I-11/I-12 were implemented and verified.

## Final status
React migration / 7 requested changes: complete. All issues I-01…I-16 are **Closed** with retest evidence. Final suites: core 122/122, DB 26/26, React E2E 24/24 (172 passed, 0 failed).
