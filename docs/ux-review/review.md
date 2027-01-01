# FinLens UX Review — Findings

Date: 2026-01-01
Scope: React app in `src/` with core modules `js/**`, against real local server/MySQL using sample data (Oct–Dec 2025) and a synthetic CSV upload preview.
Viewports: desktop 1440×950 (light + dark + compact sidebar) and mobile 390×844 (light).
Screenshots (local, git-ignored): `test-results/ux-review/01…26-*.png`.

## Method

1. Seeded sample data through onboarding, then captured full-page screenshots of every tab (Dashboard, Upload landing + CSV preview, Transactions, Categories, Reports, Settings) in light desktop.
2. Repeated key views in dark theme (Dashboard, Transactions, Settings) and compact desktop sidebar (Dashboard).
3. Captured mobile views of Dashboard, drawer, Transactions, Categories, Reports, Settings and Upload; also opened the month filter popover, AG Grid column filter popup and Edit Category modal.
4. Ran automated layout diagnostics on every captured page: document/body horizontal overflow, clipped/unclipped descendant text, visible buttons without accessible names, and buttons smaller than 24×24px. Tracked console/page errors.
5. Cross-checked functional flows against the 24 React E2E scenarios (`npm run test:e2e` — all pass) for uploads, filters, edits, exports, themes, routing and mobile drawer/modal behavior.
6. Manually reviewed screenshots for hierarchy, spacing, truncation, contrast, density, redundant copy and visual polish (hover effects and AG Grid scrollbar styling were also added during this pass).

## Automated diagnostics summary

| Check | Result |
| --- | --- |
| Horizontal page overflow at 1440 and 390 (all six views) | Pass — `scrollWidth <= innerWidth` everywhere (mobile drawer closed) |
| Console/page errors during capture | None |
| Buttons with no accessible name (visible) | None |
| Touched/opened interactions | Sample load, month popover, AG Grid header filter popup, Edit modal, dark theme, compact sidebar, mobile drawer navigation — all worked |
| Clipped text detected | Transactions grid Category cells for long suggestions (`Suggested: Personal Transfers Received`) — logged UX-01 |
| Small controls detected | Grid `Original` buttons and toast dismiss (~<24px high) — logged UX-02 |

## Page-by-page checklist and observations

### Global shell / navigation
- Sidebar, topbar, theme toggle, Upload shortcut, month filter and mobile drawer render correctly in light/dark; compact rail shows tooltips/aria labels and keeps the pending badge.
- Active nav styling and hover feedback are clear. No page-level overflow on mobile.
- **Needs improvement:** on mobile the page title truncates heavily when the month filter + theme + upload buttons share the row (`Transactions…`, `Monthly Re…`, `Categories…`) — UX-06.
- **Needs improvement:** toasts appear bottom-right and can overlap pagination, sticky upload actions or table rows for a few seconds — UX-09.

### Dashboard
- Compact `Reconciled` chip sits cleanly in the hero meta row; full reconciliation banner now only appears on mismatch/unavailable/warnings (verified in R01/R02/R09/R10/R14).
- 8 stat cards, charts, pending panel, spotlights, Other Expenses breakdown with proportional filled progress lines, Income & Refunds, Recent Transactions and Complete History all display correctly; no text clipping at 1440.
- Chart tooltips now show correct dataset values for horizontal bars; category drill-downs and cash-flow month clicks work.
- Cards have subtle hover lift/shadow now; reduced-motion still respected by existing media rule.
- **Minor:** on desktop the shorter Income & Refunds card leaves a large blank area beside the taller Other Expenses card (layout acceptable, but a future masonry/rebalanced layout could look tighter) — noted for polish, not logged as a defect.

### Transactions (AG Grid)
- Sorting, filters, number filters, pagination/page size, main filters, pending row styling, empty overlay and edit/original actions all work (R05/R08/R23/R24).
- The themed thin scrollbar styles now apply to AG Grid viewports and other scroll areas in both themes.
- **Issue UX-01:** Category column is too narrow for long pending suggestions (`Suggested: Personal Transfers Received` is clipped) and truncates some category badges (`Reimburseme…`).
- **Issue UX-02:** `Original` inline buttons are very small targets; toast close button is also tiny.
- **Mobile UX-03:** the filter panel (search, category, All/Debit/Credit, status, from, to) takes most of the first viewport before the grid starts; consider collapsing status/date range behind an expandable “More filters” section or sheet.

### Upload
- Landing, dropzone, steps and format notes are clear and balanced; preview metadata form, counts, duplicate/include table, status badges and sticky actions work in light/mobile (R09–R13).
- Sticky preview action bar is usable while scrolling; toast overlap noted in UX-09 (covers part of action bar when a previous toast is still visible).
- No clipped text or overflow detected in preview at 1440 or 390.

### Categories & Rules
- 26 built-in category cards, usage totals, saved rules empty state and built-in rules accordion render cleanly; custom category/rule modals work (R06/R07).
- **Issue UX-07:** no search/filter/jump for the long 26-card list (especially long on mobile); consider grouping built-in expense/income/excluded categories or adding a search box and moving custom categories to the top.

### Reports
- KPI cards, four charts, comparison table and category trend table render at desktop/mobile; selected-month restriction and month links work (R14).
- **Issue UX-04:** on mobile the comparison and trend tables overflow horizontally inside their cards with clipped columns and no obvious affordance; consider card rows on mobile or a visible scroll hint/sticky first column.
- **Issue UX-08:** single-month mode shows the same “Add a second month to unlock comparisons” message twice (At a Glance + bottom callout) and At a Glance leaves a large blank area matching the taller chart row.
- **Issue UX-10:** the stacked category-trend chart’s legend has ~15 entries and wraps into dense rows on mobile; consider showing top categories + “Other”, collapsing the legend, or making it scrollable.

### Settings
- Appearance radios, storage info, backup actions, danger zone, totals explainer and statements list all render correctly in light/dark/desktop/mobile; date order/clear/delete/backup flows work (R20).
- **Issue UX-05:** on mobile the Statements table clips the Period/Imported columns inside the card with no strong visual cue that it scrolls horizontally; consider responsive statement cards or a subtle “scroll” affordance.

### Dark theme & compact sidebar
- Dark theme tokens apply to body, cards, sidebar, charts, AG Grid and filter controls; contrast is generally strong and text is readable.
- Compact sidebar rail shows icon-only nav with title/aria labels, pending badge and shield footer; labels return in mobile drawer regardless of compact preference.

## Notes / not logged as defects
- Full-page screenshots can show sticky elements (upload preview action bar) mid-page because they are captured at the expanded viewport; in live scrolling the bar stays docked at the bottom as intended.
- Report charts and dashboard charts use abbreviated axis ticks (`₹L`, `₹Cr`) by design; full values are in tooltips/tables.
- A deeper WCAG contrast/axe audit was not automated in this pass; colors are tokenized and no obvious low-contrast failures were observed, but a dedicated accessibility audit is recommended as follow-up.
