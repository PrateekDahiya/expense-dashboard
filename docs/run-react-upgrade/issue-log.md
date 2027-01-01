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
| I-10 | High | Dashboard charts | Category-wise Expenses tooltip shows wrong amount (e.g. `Rent: ₹0.00 (2 txns)`) while txn count is correct, seen with Nov + Dec selected | **Open** | User report after run | A tooltip value fix was prepared and verified, then **reverted at user request**; awaiting instruction to implement |
| I-11 | Medium | Dashboard — Other Expenses | Breakdown percentage lines appear empty/unfilled for every metric instead of filling according to percentage of expenses | **Open** | User report after run | Logged only per user instruction; not investigated/fixed yet |
| I-12 | Medium | Dashboard layout | No margin between Other Expenses and Recent Transactions sections, so they appear stuck together instead of properly aligned | **Open** | User report after run | Logged only per user instruction; not investigated/fixed yet |

## Details

- **I-01** — `.menu-toggle { display: none }` was overridden by the later `.icon-btn { display: inline-flex }`. Fixed with `.topbar .menu-toggle` + explicit mobile media selector. Verified by R01 (1440 onboarding/dashboard), R18 (1440 + 1024 hidden, 390 visible), visual screenshots.
- **I-02** — AG Grid rows inherited the app's large line-height from the old table styles, pushing cell text to the bottom of the 64px row. Fixed in `src/theme.css`, rebuilt, screenshotted (`test-results/react-e2e/r08-grid.png`).
- **I-03** — Production AG Grid v34 `CellClickedEvent` exposes `column`/`colDef`, not `colId`; the old handler's `e.colId === 'actions'` / `'description'` branches never matched. Fixed in `src/components/TransactionGrid.jsx`, verified by editing grid rows (R05/R06/R24), original narration modal (R23), and pending results.
- **I-04** — Password prompt opened via error view, which had no autofocus logic. `autoFocus` added; R12 confirms focused empty input on first prompt, validation and wrong/correct retry.
- **I-05** — When AG Grid's own column filter removed the last row after main filtering, the grid body was blank and `overlayNoRowsTemplate` did not display the copy. Added `displayedCount` state + tested overlay in `TransactionGrid.jsx`; R08 also checks the 0-of-0 pager state.
- **I-06** — Mobile CSS still targeted `#top-upload-btn` from the pre-React DOM. Corrected to the React `data-testid`; verified by R21 mobile onboarding (was 393px overflow, now ≤390).
- **I-07** — At ≤1040px `.settings-grid` used bare `1fr`, whose automatic minimum expanded to the statements table's 628px min-content. Fixed grid track/min-width and paint containment on `.table-scroll` so tables scroll inside the card; R21 verifies every mobile view has `scrollWidth <= innerWidth`.
- **I-08 / I-09** — Test-support/harness defects only; no user-facing behavior change beyond exposing the already-bundled Chart constructor. Recorded for transparency.

## Details — open follow-ups (held pending user instruction)

- **I-10 — Category-wise Expenses tooltip amount** — User reports: with Nov + Dec selected, hovering the Category-wise Expenses bar shows `Rent: ₹0.00 (2 txns)`; transaction count is right, amount is wrong. Earlier attempt (horizontal bar tooltip value read from dataset value rather than the category index; with Nov+Dec Rent should show `₹36,000.00 (2 txns)`) was tested and then reverted per user instruction. Issue remains open in the reverted build; no further work until user says so.
- **I-11 — Other Expenses breakdown lines** — User reports all metric progress lines in the Dashboard "Other Expenses" breakdown appear empty/unfilled instead of filling according to the percentage of expenses. Logged only; no code was ever changed for this.
- **I-12 — Dashboard section spacing** — User reports there is no margin between the Dashboard "Other Expenses" card and the "Recent Transactions" card, so they appear stuck together instead of properly aligned. Logged only; no code has been changed for this.

## Revert status
Only the attempted tooltip fix (I-10) existed in code: `src/components/charts.jsx` tooltip value logic and a temporary E2E assertion in `tests/react-e2e/scenarios-months-theme.mjs`. Both are reverted; no code changes for I-11 or I-12 were made. `dist/` was rebuilt from reverted source and the runtime server is serving that bundle.

## Final status
React migration / 7 requested changes: complete with `npm run test:all` green (core 120/120, DB 26/26, React E2E 24/24) for the baseline after revert.
**Open user-reported follow-ups:** I-10, I-11 and I-12, logged and intentionally not worked on yet per user instruction.
