# FinLens UX Review — Issue List

Issues found during the 2026-01-01 UX review. Status values: **Open** (not started), **In progress**, **Closed** (fixed + verified). Pick from the top unless the user marks a priority. Evidence screenshots live under git-ignored `test-results/ux-review/`.

| ID | Severity | Area | Issue | Evidence | Suggested fix | Status |
| --- | --- | --- | --- | --- | --- | --- |
| UX-01 | Medium | Transactions — AG Grid | Category column is too narrow: long pending suggestion (`Suggested: Personal Transfers Received`) is clipped, and long category names truncate (`Reimburseme…`) | Automated clipped-text diagnostic; `03-transactions-light.png` | Increase Category column `minWidth`/flex or allow the suggestion line to wrap with title; ensure full category name visible or has tooltip | **Closed** — col `minWidth:210`, `.cat-badge`/`.cat-text` wrap with `overflow-wrap:anywhere`, suggestion `.small` wraps; R08 asserts no horizontal clipping |
| UX-02 | Low | Grid & toasts — touch/click targets | Inline `Original` buttons in Description cells and toast dismiss button are below 24×24px hit area | Automated small-control diagnostic | Add padding/min-height/hit area (e.g. 24–28px) without making rows taller; enlarge toast close target | **Closed** — `.cell-orig` min-height 24px + horizontal padding; `.toast-close` 24×24 target; R08 asserts `Original` height ≥22px viewport |
| UX-03 | Medium | Transactions — mobile filters | Filter panel (search/category/direction/status/from/to) consumes roughly half the mobile viewport before the grid | `22-mobile-transactions.png` | Collapse status/from-to into a “More filters” toggle or bottom sheet on phones; keep search/category/direction visible | **Closed** — mobile shows search/category/direction + “More filters” toggle; status/from-to reveal on tap; R21 asserts collapsed by default and toggle behavior |
| UX-04 | Medium | Reports — mobile tables | Month-over-Month and category trend tables clip columns horizontally inside cards without an obvious scroll cue | `24-mobile-reports.png` | Use stacked cards/list rows on ≤640px, or add a sticky first column and visible horizontal-scroll hint/scrollbar | **Closed** — added mobile-only “Scroll sideways…” hints, keyboard-focusable scroll regions, and sticky first column for report tables; R21 asserts both hints visible |
| UX-05 | Low | Settings — mobile statements | Statements table clips Period/Imported columns inside the card; horizontal scrolling is not obvious | `25-mobile-settings.png` | Render statements as compact cards on phones or show a clear scroll affordance | **Closed** — added mobile-only scroll hint + sticky first column to statements table; R21 asserts hint visible |
| UX-06 | Low | Global topbar — mobile | Page title truncates heavily on mobile (`Transactions…`, `Monthly Re…`, `Categories…`) because month filter + theme + upload buttons take width | `22-mobile-transactions.png`, `23-mobile-categories.png`, `24-mobile-reports.png` | Shorten month label on phones (e.g. `Dec 2025`), or hide the theme icon under a menu, or allow title min-width/wrap | **Closed** — mobile trigger shows short label (`Dec 2025` / `2 mo`) and max-width 126px; R21 asserts short label visible and long label hidden |
| UX-07 | Low | Categories & Rules | Long 26-card list has no search/filter/jump; hard to find a category, especially on mobile | `07-categories-light.png`, `23-mobile-categories.png` | Add search/filter or group into Built-in expenses / Income / Excluded, with custom categories first | **Closed** — added category search box + result count + clear button + no-match state; R06 asserts filtering and clear |
| UX-08 | Low | Reports — single month | Duplicate “Add a second month to unlock comparisons.” message (At a Glance + bottom callout) and large empty At a Glance card area | `08-reports-light.png`, `24-mobile-reports.png` | Show the message once near the header; reduce/empty-state At a Glance height or pair it better in the grid | **Closed** — removed duplicate bottom callout and set report chart grid `align-items:start`; R19 asserts the hint appears once |
| UX-09 | Low | Notifications | Main toast stack still overlays bottom-right pagination/actions/rows (seen covering pager in Transactions/Dashboard and upload action bar). Minor toasts were reduced by default in U-06, but important toasts can still overlap content | `03-transactions-light.png`, `02-dashboard-light-full.png`, `06-upload-preview.png` | Add bottom offset while sticky bars are present, or move to top-center / auto-dismiss sooner | **Closed** — toasts moved to top-right below the floating topbar (mobile top 78px), so they no longer cover pagination, sticky upload actions or table rows |
| UX-10 | Low | Reports — category trend chart | ~15-category legend wraps into dense multi-line rows on mobile | `24-mobile-reports.png` | Show top categories + Other, collapse legend behind a toggle, or make legend scrollable on small screens | **Closed** — on ≤640px the legend filters to the top 7 categories plus Pending; subtitle notes mobile legend behavior; all segments remain hoverable/clickable |

## Closed issues

- **UX-01** — Category column widened to min 210px; category badges/suggestions wrap instead of clipping (`src/components/TransactionGrid.jsx`, `src/theme.css`); R08 regression assertion added.
- **UX-02** — `Original` button target increased (min-height 24px) and toast dismiss target enlarged to 24×24px; R08 checks height.
- **UX-06** — Mobile month trigger now uses short label (`Dec 2025` / `2 mo`, max-width 126px) leaving more width for the topbar title; R21 asserts short/long label visibility.
- **UX-08** — Removed duplicate single-month reports hint; report chart grid aligns items to start; R19 asserts hint appears once.
- **UX-03** — Mobile transactions: status/from-to collapsed behind a `More filters` toggle (`TransactionPanel.jsx`, mobile CSS); search/category/direction stay visible; R21 asserts collapse/expand.
- **UX-04** — Mobile reports tables: scroll hints + sticky first column + focusable scroll region; R21 checks hints.
- **UX-05** — Mobile settings statements: scroll hint + sticky first column; R21 checks hint.
- **UX-07** — Categories: search box (`category-search`) filters cards and shows count/clear/no-match state; R06 covers filtering/clearing.
- **UX-09** — Toast stack moved to top-right below the topbar (mobile top 78px) instead of bottom-right over pagination/actions.
- **UX-10** — Reports category trend legend on phones filters to top 7 categories + Pending (all segments still interactive); subtitle updated.
- **All 10 UX review issues are now closed.**

## Picking an issue

1. Reproduce it on the current app (sample data is fine).
2. Fix in `src/**`; add/update a React E2E assertion in `tests/react-e2e/` when behavior is testable.
3. Re-capture/inspect relevant desktop + mobile + dark screenshots if visual.
4. Run `npm run test:e2e` (or `npm run test:all`), update this row to **Closed** with a short fix/retest note, and append to `docs/run-react-upgrade/change-log.md`.
