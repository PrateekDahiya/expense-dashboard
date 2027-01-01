# FinLens UX Review — Issue List

Issues found during the 2026-01-01 UX review. Status values: **Open** (not started), **In progress**, **Closed** (fixed + verified). Pick from the top unless the user marks a priority. Evidence screenshots live under git-ignored `test-results/ux-review/`.

| ID | Severity | Area | Issue | Evidence | Suggested fix | Status |
| --- | --- | --- | --- | --- | --- | --- |
| UX-01 | Medium | Transactions — AG Grid | Category column is too narrow: long pending suggestion (`Suggested: Personal Transfers Received`) is clipped, and long category names truncate (`Reimburseme…`) | Automated clipped-text diagnostic; `03-transactions-light.png` | Increase Category column `minWidth`/flex or allow the suggestion line to wrap with title; ensure full category name visible or has tooltip | Open |
| UX-02 | Low | Grid & toasts — touch/click targets | Inline `Original` buttons in Description cells and toast dismiss button are below 24×24px hit area | Automated small-control diagnostic | Add padding/min-height/hit area (e.g. 24–28px) without making rows taller; enlarge toast close target | Open |
| UX-03 | Medium | Transactions — mobile filters | Filter panel (search/category/direction/status/from/to) consumes roughly half the mobile viewport before the grid | `22-mobile-transactions.png` | Collapse status/from-to into a “More filters” toggle or bottom sheet on phones; keep search/category/direction visible | Open |
| UX-04 | Medium | Reports — mobile tables | Month-over-Month and category trend tables clip columns horizontally inside cards without an obvious scroll cue | `24-mobile-reports.png` | Use stacked cards/list rows on ≤640px, or add a sticky first column and visible horizontal-scroll hint/scrollbar | Open |
| UX-05 | Low | Settings — mobile statements | Statements table clips Period/Imported columns inside the card; horizontal scrolling is not obvious | `25-mobile-settings.png` | Render statements as compact cards on phones or show a clear scroll affordance | Open |
| UX-06 | Low | Global topbar — mobile | Page title truncates heavily on mobile (`Transactions…`, `Monthly Re…`, `Categories…`) because month filter + theme + upload buttons take width | `22-mobile-transactions.png`, `23-mobile-categories.png`, `24-mobile-reports.png` | Shorten month label on phones (e.g. `Dec 2025`), or hide the theme icon under a menu, or allow title min-width/wrap | Open |
| UX-07 | Low | Categories & Rules | Long 26-card list has no search/filter/jump; hard to find a category, especially on mobile | `07-categories-light.png`, `23-mobile-categories.png` | Add search/filter or group into Built-in expenses / Income / Excluded, with custom categories first | Open |
| UX-08 | Low | Reports — single month | Duplicate “Add a second month to unlock comparisons.” message (At a Glance + bottom callout) and large empty At a Glance card area | `08-reports-light.png`, `24-mobile-reports.png` | Show the message once near the header; reduce/empty-state At a Glance height or pair it better in the grid | Open |
| UX-09 | Low | Notifications | Main toast stack still overlays bottom-right pagination/actions/rows (seen covering pager in Transactions/Dashboard and upload action bar). Minor toasts were reduced by default in U-06, but important toasts can still overlap content | `03-transactions-light.png`, `02-dashboard-light-full.png`, `06-upload-preview.png` | Add bottom offset while sticky bars are present, or move to top-center / auto-dismiss sooner | Open |
| UX-10 | Low | Reports — category trend chart | ~15-category legend wraps into dense multi-line rows on mobile | `24-mobile-reports.png` | Show top categories + Other, collapse legend behind a toggle, or make legend scrollable on small screens | Open |

## Closed issues

_None yet._

## Picking an issue

1. Reproduce it on the current app (sample data is fine).
2. Fix in `src/**`; add/update a React E2E assertion in `tests/react-e2e/` when behavior is testable.
3. Re-capture/inspect relevant desktop + mobile + dark screenshots if visual.
4. Run `npm run test:e2e` (or `npm run test:all`), update this row to **Closed** with a short fix/retest note, and append to `docs/run-react-upgrade/change-log.md`.
