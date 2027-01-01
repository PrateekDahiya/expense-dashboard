# 15 — UI Upgrade Plan: Multi-Month Filter, Sidebar Modes, Tab Persistence, Theming, AG Grid and Simplified Descriptions

**Status:** PLAN — awaiting approval. No code has been changed for this pass.
**Date:** 2027-01-01
**Requested by user:** seven UI/UX changes plus a feasibility answer on whether the app must migrate to React.

---

## 0. Feasibility answer — React is not required

All seven items are feasible in the existing **HTML + CSS + vanilla JavaScript + local Node/MySQL** stack.

- **AG Grid Community 34.3.1** is MIT-licensed and ships a ready UMD build (`dist/ag-grid-community.min.js`, global `agGrid`) plus theme CSS. A feasibility probe confirmed the UMD file exists and exposes `agGrid`; it can be vendored under `js/vendor/` and used through the vanilla `createGrid()` API with no runtime build step, no CDN and no framework.
- The remaining six items are DOM/CSS/state changes in code we already own (one custom popover component, one icon-grid module, hash routing, CSS tokens, a pure text parser).
- **React migration is not recommended.** It would add a build toolchain, force a rewrite of every view, chart integration, upload flow and E2E suite, and provide no capability that is missing here. Revisit React only if the app grows substantially beyond this scope.

**AG Grid Community limits we will respect (no Enterprise features):** built-in single-condition text / number / date column filters, sorting, resizing, reordering, pinning and pagination are Community. Multi-condition column filters and Set Filter are Enterprise; those needs stay covered by the top-level main filters (multi-select Category / Status / direction / date range) plus the built-in column filters.

---

## 1. Requirement 1 — Global month filter becomes a multi-select filter

### 1.1 State and persistence

- Replace the single `settings.activeMonth` selection model with:
  - `settings.selectedMonths`: ordered array of `YYYY-MM` keys (all must exist in statements; newest first is the default order for display).
  - `settings.activeMonth` retained as the **primary month** = newest selected month (backward compatibility, PDF/legacy helpers and existing saved data).
- Default: latest month only. Migration: if `selectedMonths` is missing/invalid, use `[activeMonth || latestMonth]`; drop keys with no statements; always keep at least one month when statements exist.
- After import: selection becomes `[newMonth]` and `activeMonth = newMonth`. After deleting a statement: remove keys that no longer exist; if the selection is empty choose the newest remaining month (or none).
- Persistence: extend the existing MySQL `settings` row (schema stays v1, backward compatible):
  - `selected_months JSON NULL` — array of month keys.
  - `sidebar_mode VARCHAR(12) NOT NULL DEFAULT 'expanded'` — for requirement 5.
  - `server/db.mjs#ensureSchema` adds missing columns idempotently by checking `information_schema.COLUMNS` then `ALTER TABLE settings ADD COLUMN ...`.
  - `server/db.mjs` read/replace maps the new settings fields.
  - `js/storage.js#validateState` accepts optional `selectedMonths` (array of valid month keys; dedupe; normalize), and `sidebarMode` (`expanded` | `compact`); `defaultState()` includes defaults. Backups stay schema v1 and round-trip the fields.

### 1.2 New topbar control (custom multi-select, no native `<select>`)

`index.html` + new `js/monthFilter.js` (vanilla component):

- Trigger button `#month-filter-btn` in the topbar (replaces `#month-select`): calendar icon, label, chevron. Label:
  - 1 month → "December 2025"
  - 2 months → "Dec + Nov 2025"
  - 3+ months → "3 months"
  - selected range tooltip (`title`) lists all selected months.
  - Small pending dot/count when any selected month has pending items; the existing nav badge keeps showing all-month pending count.
- Popover panel `#month-filter-panel` below the trigger (right-aligned, width ~320px, max-height with scroll):
  - Header: "Months" + text buttons **Select all** and **Latest only**.
  - Rows: checkbox + month label + `N txns` + `N pending` amber pill; selected rows highlighted; newest first.
  - Ticking/unticking applies immediately (calls the app commit, UI updates everywhere). The popover stays open while ticking. Unchecking the last remaining month is blocked with a tooltip "Keep at least one month selected" and the checkbox disabled.
  - If a key is stale (month deleted), ignore it.
- Accessibility/keyboard: trigger has `aria-haspopup="dialog"` / `aria-expanded`; Enter/Space/ArrowDown opens and focuses first checkbox; Up/Down move between rows; Space toggles; Esc closes and returns focus; clicking outside closes; panel `role="dialog"` + `aria-label="Filter by month"`. Checkboxes are real `<input type="checkbox">` with labels.
- Responsive: on mobile the panel is fixed-width `min(320px, calc(100vw - 24px))` aligned under the topbar; trigger label compresses to "3 months" / short month ("Dec 2025").
- Visibility: hidden on Upload and Settings as today; hidden when there are no statements; loading/normalizing handled in `updateChrome`.
- Empty/all-states: with no statements, no popover. If one month selected, behaves exactly like today for single-month actions.

### 1.3 What each page shows with multiple months selected

New pure function `calculations.summarizeSelection(state, monthKeys)` aggregates monthly summaries **additively**; financial rules are unchanged (sum of independent month equations). A new helper `calculations.normalizeSelectedMonths(state, rawSelection)` handles validation/defaults.

| Surface | Single month selected | Multiple months selected |
| --- | --- | --- |
| Dashboard hero | Same as today ("December 2025", `01–31 Dec 2025 · 28 transactions`) | Title `Oct – Dec 2025` (or `3 months` when non-contiguous) + sub `01 Oct – 31 Dec 2025 · 79 transactions · 3 statements`; chips unchanged |
| Stat cards, strip, pending panel, recent, complete history | Same as today | Sums/counts/buckets across all selected months; pending list and recent combined sorted newest first; period from earliest to latest |
| Reconciliation banner | Same as today | Combined equation over all selected statements: sum of opening balances + total credits − total debits = calculated closing vs sum of statement closings; status mismatch if any statement mismatches, unavailable if none mismatch but one lacks balances, otherwise reconciled. Per-month status chips (`Dec 2025 · Reconciled`, etc.) shown under the banner. Label copy: "Combined · N months". Never fabricates a single-month closing |
| Charts | Same as today; cash-flow line shows all imported months | Income/Expense, expense distribution, category bars use combined selected data; **Monthly Cash Flow continues to show all imported months** (it is the cross-month view); clicking a point selects only that month |
| Rent / Tiffin spotlights, Other Expenses, Income & Refunds | Same as today | Combined totals/lists across selection; card notes add "Combined · N months" via hero context; same exclusion rules |
| Reports | Selected months only (one-month callout applies) | Charts/tables/KPIs/MoM use **only the selected months**; MoM compares consecutive selected months; snapshot and trends restricted to selection |
| Transactions | Same as today | Transactions from all selected months combined. Page intro: `Dec 2025 – Oct 2025 · 79 transactions · 5 pending` (or `3 months · 79 transactions · 5 pending`); the Month column/export keeps each row's month |
| Categories | Selected month total in cards | Card right-side total = combined selected months, label `${N} months` instead of `Dec 2025` |
| CSV / Excel export | Same filename as today (`FinLens_Transactions_2025-12.csv`) | Combined selected-month rows; filename `FinLens_Transactions_2025-10_to_2025-12.csv`; existing `Month` column identifies each row |
| PDF | Direct download, disabled while pending (same as today) | `Download PDF` opens a **Choose month for PDF** dialog listing selected months; months with pending items are disabled with "N to confirm"; clicking a ready month exports that month's existing PDF. Nothing is combined into a single PDF |
| Charts drill-down "Open in Transactions" | Same | Applies the category/direction main filter to the combined selection |

- `calculations.computeMonthlyTrends(state, monthKeys)` gains an optional selection parameter; `categoryUsage` accepts an array of month keys for the selected-month totals.
- `ctx` passed to views changes from `{monthKey, summary, months}` to `{selectedMonths, primaryMonth, summary, months, allMonths}` (legacy `monthKey` kept as `primaryMonth` where single-month code still needs it, e.g. helper titles).
- Cash-flow chart currently opens a month on click; it now calls `selectOnlyMonth(monthKey)`.

### 1.4 Tests for requirement 1

- Unit: `summarizeSelection` additive tie-outs; combined reconciliation (reconciled/mismatch/unavailable/per-month chips data); `normalizeSelectedMonths`; multi-month `computeMonthlyTrends`; multi-month `categoryUsage`; CSV/Excel export columns/filenames across months; `validateState`/backup with new settings.
- DB: `selected_months` + `sidebar_mode` round-trip, defaults on old rows, column auto-migration on an existing table, DELETE reset defaults.
- E2E-22 (new): popover UI (not a native select), select 2 and 3 months, dashboard aggregates, Reports restricted to selection, Transactions combined, CSV/Excel multi-month export, PDF month chooser with pending-disabled month, last-month guard, "Select all"/"Latest only", persistence after reload, keyboard Esc/Enter, mobile layout.

---

## 2. Requirement 2 — No menu toggle when the sidebar is docked

- Bug: `.menu-toggle { display:none }` is overridden by the later `.icon-btn { display:inline-flex }` at desktop, so the hamburger is visible even when the sidebar is docked (visible in the current topbar screenshots).
- Fix: scope the rules as `.topbar .menu-toggle { display:none; }`; inside `@media (max-width: 900px)` use `.topbar .menu-toggle { display:inline-flex; }` (the drawer breakpoint). Hide the toggle also in compact sidebar mode on desktop.
- Keyboard/AT: only rendered/visible in drawer mode; hidden via CSS `display:none` so it is not focusable on desktop.
- E2E-23 checks: at 1440px and 1024px hamburger hidden, sidebar docked; at 900px and 390px hamburger visible and opens drawer; after resizing back to desktop the drawer closes and hamburger hides.

---

## 3. Requirement 3 — Refresh keeps the current tab

- Add **hash routing** as the source of truth for the active view: `#/dashboard`, `#/upload`, `#/transactions`, `#/categories`, `#/reports`, `#/settings`.
- Boot: `readViewFromHash()` → valid view or `dashboard`. On invalid/empty hash, use dashboard and replace the hash.
- `navigate(view, opts)`: render, then update URL with `history.replaceState(null, '', '#/' + view)` (no history-stack growth; refresh keeps the tab; deep links work). `openMonth`, `openTransactionsWithFilter`, settings-triggered navigations all go through `navigate`.
- Listen to `hashchange` (manual hash edits / browser back-forward) and route through the same validation; ignore if already current.
- Refreshing `#/upload` shows a clean upload landing (pending preview is in-memory only). Refreshing `#/transactions` restores the tab and keeps the persisted main-filter state only if it was persisted; main-filter state remains in-memory (resets on refresh, documented) while selected months/tab persist. Connection-error screen preserves the hash; Retry renders the same tab.
- Modal state, chart instances and upload preview are not persisted (out of scope).
- No DB column needed for the active tab; the hash carries it across refresh/deep links.
- E2E-24 (new): navigate to each tab, reload, assert tab title + content persist; direct open `#/reports`; invalid hash falls back to dashboard and normalizes hash; hash updates on navigation; `openMonth` from Reports leaves `#/dashboard`; `#/upload` refresh lands on clean dropzone.

---

## 4. Requirement 4 — Theme applied to the left menu

- Replace fixed navy sidebar colors with theme tokens in `css/style.css`:

| Token | Light | Dark |
| --- | --- | --- |
| `--sidebar-bg` | `#ffffff` | current navy gradient (`#060a13` → `#0c1424`) |
| `--sidebar-surface` | `#f8fafc` | `rgba(255,255,255,0.045)` |
| `--sidebar-border` | `#e4e7ec` | `rgba(255,255,255,0.07)` |
| `--sidebar-ink` | `#344054` | `#cbd5e1` |
| `--sidebar-strong` | `#101828` | `#ffffff` |
| `--sidebar-muted` | `#667085` | `#7c8ba5` |
| `--sidebar-hover` | `#f2f4f7` | `rgba(255,255,255,0.06)` |
| `--sidebar-active-bg` | `#eef2ff` | `rgba(129,140,248,0.18)` |
| `--sidebar-active-ink` | `#3730a3` | `#ffffff` |
| `--sidebar-active-bar` | `#4f46e5` | `#818cf8` |
| `--sidebar-shadow` | `none` | subtle | 

- Replace hard-coded `#fff` / rgba in `.sidebar`, `.brand-name`, `.nav-item`, `.privacy-card`, `.sidebar-version` with these tokens. Brand mark gradient stays. Body background already adapts to theme via existing tokens.
- Light sidebar becomes a clean white/soft panel with a border and indigo active pill; dark stays the current navy look. Works with compact mode and mobile drawer.
- PDF output is unaffected (it is always light/print).
- E2E-16 extended: computed sidebar background/color differs between light and dark; light sidebar is not the navy color; toggle system/light/dark and screenshots in both themes; compact mode in both themes.

---

## 5. Requirement 5 — Compact icon-only left menu version

- New preference `settings.sidebarMode: 'expanded' | 'compact'` (default `expanded`), persisted in MySQL (`sidebar_mode` column) and backup JSON.
- Mode switch button `#sidebar-toggle` at the brand row (desktop only): expanded shows collapse icon at right; compact shows expand icon centered under the brand mark. New inline SVG symbols `i-sidebar-collapse` and `i-sidebar-expand`; `aria-label` + `title` ("Collapse sidebar" / "Expand sidebar"), `aria-expanded`.
- Desktop expanded: current 252/228px sidebar with labels, privacy card, version.
- Desktop compact (`>900px` + `.app-shell.sidebar-compact`):
  - Width `76px`; main content margin-left `76px`; smooth width/margin transition ~0.18s (disabled under reduced-motion).
  - Brand: logo mark only, centered; brand text hidden.
  - Nav: icon-only 44×44 centered buttons with `title` tooltips and `aria-label` (e.g., "Transactions, 3 pending"); label spans visually hidden. Active state uses a rounded square/pill tint + active bar; hover token applies.
  - Pending badge: compact count/dot bubble at the icon's top-right; still shows the number when it fits (1–99), otherwise `99+`; hidden when zero.
  - Sidebar footer: privacy card collapses to a shield icon with tooltip ("Local only — data stays in MySQL on this computer."); version hidden.
  - Toggle button remains reachable at top.
- Mobile (`≤900px`): the off-canvas drawer always renders **expanded with labels** regardless of the compact preference; compact toggle hidden; closing/reopening drawer restores the desktop preference after resize. No hamburger on desktop.
- Persistence: toggle calls async `commit` on `settings.sidebarMode`; class/aria update immediately; on save failure revert class and show toast.
- E2E-23: toggle compact on desktop → width, hidden labels, visible icons/tooltips, content margin, pending badge, navigate via icon; reload → compact persists; expand back; light/dark; mobile drawer shows labels and no compact toggle.

---

## 6. Requirement 6 — Transaction tables move to AG Grid

### 6.1 Vendoring and licensing

- Add `ag-grid-community@34.3.1` (MIT) locally:
  - `js/vendor/ag-grid-community.min.js` (UMD, global `agGrid`), and either its bundled style build or `min.noStyle.js` + `styles/ag-grid.min.css` + `styles/ag-theme-quartz.min.css` — choose whichever renders correctly offline with no font/network requests.
  - `js/vendor/ag-grid-LICENSE.txt` (MIT license text), README/architecture note entry.
  - `<script src="js/vendor/ag-grid-community.min.js"></script>` and theme CSS in `index.html`. No CDN, no runtime packaging; works from the local Node server. No React.
- Verify the grid's license/watermark rules: Community edition has no watermark; no Enterprise modules imported.

### 6.2 Scope

- **AG Grid** replaces the HTML tables on:
  1. Transactions page (`#transactions-section` grid).
  2. Dashboard **Complete Transaction History** card.
- **Remain semantic HTML tables** (unchanged, not AG Grid): upload preview (editable Include checkboxes, needs its compact review layout), Settings statements list, Monthly Reports comparison/trend tables (report parity, print/copy friendliness, and they are not transaction grids).
- The dashboard **Recent transactions** card stays a compact list (not a grid).

### 6.3 Main filters kept at top vs. AG Grid responsibilities

- **Keep at top (main filters):** Search descriptions, Category (select), Direction (All/Debit/Credit), Status (All / Auto / By rule / Confirmed / All pending / Needs review / Uncategorized), From/To date range, Clear filters, active filter chips. These stay outside the grid and filter rows by updating grid `rowData`.
- **Remove from top:** the Sort select and the custom Prev/Next pagination + "Showing X–Y of Z · Page" footer.
- **Handled by AG Grid:**
  - Header-click sorting on all data columns (Date, Description/payee, Debit, Credit, Category, Balance, Ref/UTR); default sort Date descending (tie-break by original statement order); Shift-click multi-sort supported by AG Grid.
  - Per-column filters (Community single-condition): Description (text contains; matches simplified name + original narration + reference), Category (text contains over category name + source/status), Debit/Credit/Balance (number filters, values in rupees for intuitive comparisons), Date (date condition), Ref/UTR (text). No filter/sort on the Actions column.
  - Pagination inside the grid: page size selector `[10, 25, 50, 100]` (Transactions default 25, dashboard history default 10), first/prev/next/last controls, row count "1–25 of N"; page resets to 1 only when top main filters change (column filter/sort preserve page where AG Grid decides).
  - Column resizing and reordering; Actions column pinned right; horizontal scroll on narrow screens.
- Top meta line remains outside the grid: `Showing X of Y` (X = rows after top main filters + AG Grid column filters, Y = rows after top main filters; updated from grid `onModelUpdated`), plus active chips.
- Empty state: AG Grid overlay `No transactions match.` (or "No transactions in this month yet." when the selection has none).
- Export buttons (Transactions page and Dashboard Export menu) keep exporting **all transactions of the selected months**, not the current main-filter/column-filter subset (unchanged behavior; label/tooltip clarifies "All transactions in selected months"). No silent change to exported data.

### 6.4 Module and grid definition — new `js/transactionsGrid.js`

```js
FinLens.transactionsGrid.mount(container, {
  tableId, rows,               // rows already filtered by top main filters (not sorted/paginated)
  pageSize, height,
  onEditCategory(txnId), onCountsChange(visible, total)
});
FinLens.transactionsGrid.getApi(tableId);   // tests/debug
FinLens.transactionsGrid.destroy(tableId);
FinLens.transactionsGrid.destroyAll();
```

- Column definitions (vanilla JS, no framework):

| colId | Header | Behaviour / renderer |
| --- | --- | --- |
| `date` | Date | Sort by ISO date; displayed `29 Dec 2025`; raw date tooltip; date filter |
| `description` | Description | Primary = simplified name (requirement 7) in medium weight; second line = channel meta (`UPI · Debit`, plus badges: Sample, Possible duplicate, `Ref …`); "View original" icon/button opens the narration viewer; tooltip has full original; filter value combines simplified name + original narration + reference; flex width, wrap/ellipsis with tooltip |
| `debit` | Debit | Number in rupees; formatted `₹…`; red; blank when zero; right aligned; number filter; sort numeric |
| `credit` | Credit | Same, green |
| `category` | Category | Color dot + name + source tag (Auto/Rule/Confirmed); pending: "Needs review" + `Suggested: X`, or "Uncategorized"; filter text includes category/status/source |
| `balance` | Balance | Number in rupees, formatted; "—" when null; right aligned; number filter |
| `reference` | Ref / UTR | Text or "—"; text filter; hidden on narrow screens? Keep column with horizontal scroll |
| `actions` | (empty header) | Pinned right, not filterable/sortable: `Categorize` button for pending, edit icon for categorized; calls `openEditCategoryModal` |

- Row identity: `getRowId: row => row.txn.id`; row classes: `row-pending` (needs review), `row-uncat` (uncategorized), `row-duplicate`; CSS custom row backgrounds using theme tokens, not AG Grid's default selection colors.
- Theming: build grid theme from `agGrid.themeQuartz.withParams({...})` using computed CSS variables for font (Poppins), background, foreground, border, header background/text, accent, hover/odd row colors, border radius; recreate the grid on theme change (app already rerenders Dashboard/Reports on theme change; Transactions rerenders via `render()`), verify both light and dark and compact sidebar widths.
- CSS imported from vendor theme; add overrides in `css/dashboard.css` for `.ag-root-wrapper` radius/border, pending row backgrounds, custom cell layouts, compact paddings, mobile height, and accessible focus rings. Ensure no AG Grid icon font network request (use bundled CSS; if it references remote fonts, strip/replace; probe at implementation time).
- Grid height: Transactions `min(620px, 68vh)` desktop / `~540px` mobile; Dashboard history `~460px`; `domLayout: 'normal'` so pagination stays inside the wrapper.
- Lifecycle:
  - Mount once per view render; destroy on rerender (`FL.transactionsGrid.destroyAll()` at start of `render`).
  - Top main filter input/select changes → recompute filtered rows via existing `filteredTransactions` (now without sort/paging) → `api.setGridOption('rowData', mapped)` + `paginationGoToFirstPage()`; chips/meta update; grid instance and column state survive.
  - Search input keeps focus and caret (existing refresh pattern) while grid updates in place.
  - Edit action opens the same Edit/Category modal; save triggers `render()` → grid rebuilds with saved category, pending highlights/count updated; current main filters persist in `Filter state`.
  - Clicking a chip/clear updates top filters and grid rows.
  - Recent list/other dashboard sections unchanged.
  - Dashboard history grid uses the same module (`pageSize: 10`, `height: 460`) inside the `#dashboard-history-section` container.

### 6.5 Code changes

- `js/transactions.js`: remove old table/pager rendering and sort state; keep `filteredTransactions` (no sort), `renderRecent`, main filter toolbar, chips, summary; `renderSection` now returns toolbar + meta + grid mount container `<div id="{tableId}-grid" class="ag-theme-finlens">`; `bindSection` updates grid via `FL.transactionsGrid` instead of table refresh; `renderView` keeps Export CSV/Excel buttons.
- `js/dashboard.js`: history section uses the same section renderer (now AG Grid); no custom table code; remove table footer hint references; `initDashboardCharts` unaffected.
- `js/app.js`: call `FL.transactionsGrid.destroyAll()` before each view render; include vendor script.
- `index.html`: vendor script/style includes; new `js/transactionsGrid.js`; script order before `transactions.js`.
- `css/dashboard.css`: AG Grid theme overrides, cell renderer classes, mobile, pending rows, original-viewer popover/modal.

### 6.6 Tests for requirement 6

- Existing E2E scenarios that read transaction table DOM need migration from `tbody tr[data-txn-id]`, `.table-empty`, `.table-foot`, `#transactions-sort` to AG Grid helpers:
  - Add harness helpers: `gridRows(page, tableId)` via `getApi(tableId).forEachNodeAfterFilterAndSort` or `.ag-center-cols-container .ag-row`, `gridDisplayedCount`, `clickHeader(page, tableId, colId)` to sort, `openColumnFilter(page, tableId, colId)` + fill `.ag-filter` input / select operator, `setGridPageSize`, `gotoGridPage`, `waitGridRows`.
  - Update E2E-02 (dashboard history page 1 rows 10, paging), E2E-03 (drill "Open in Transactions" 1 row), E2E-05 (edit/categorize via grid actions, row content), E2E-06 (custom category assign via grid), E2E-07 (apply-now pending count; no grid row text needed?), E2E-08 (rewrite to test top main filters + AG Grid sorting, column filters, pagination, page size, chips, empty state), E2E-09/10/12/13/14/15 (row counts/queries where they inspect DOM; use grid helpers), E2E-21 (counts).
  - Keep functional assertions identical (counts, state, totals, badges, pending highlights, edit).
- E2E-25 (new) AG Grid specific: sort by clicking Debit header (amount order), column filter on Description and Category, numeric filter on Debit, combine top Status filter + column filter, pagination next/last and page size 10/25/50, pending row styled, Categorize/edit works from grid, dashboard history grid uses page size 10, search highlight? none, empty-column-filter overlay text, theme toggle rebuilds grid with dark theme (check computed background), mobile horizontal scroll/no page overflow, columns resizable (drag handle optional) and actions pinned right.
- Unit tests: no DOM grid unit tests; exports tests updated for Simplified Name column (req 7) only.
- DB tests unchanged except settings fields (req 1).

---

## 7. Requirement 7 — Simplified transaction names

### 7.1 Principle

Stored `description`, parser output, categorization input, reconciliation and PDF narration stay **exactly the original**. Simplification is a deterministic presentation layer computed from the original narration; it never invents a purpose, person or merchant. When the heuristics are not confident, the UI falls back to a cleaned, trimmed version of the original and marks it as unparsed; the original is always one click/hover away.

### 7.2 New pure module `js/description.js`

```js
FinLens.description.simplify(rawDescription) -> {
  display: "Zomato",          // short human-friendly label (never empty)
  channel: "UPI",             // "UPI" | "NEFT" | "IMPS" | "RTGS" | "Card" | "ATM" | "Cash" | "Cheque" | "Bank" | null
  meta: "UPI · Debit"?        // channel is shown with transaction direction from the txn itself, not parsed here
  confident: true|false,
  original: "UPI/DR/..."      // unchanged input for convenience
}
```

Algorithm (generic, data-driven; no individual personal names hard-coded):

1. **Channel detection** from leading tokens/patterns: `UPI` (`UPI/DR`, `UPI/CR`, `UPI-`), `NEFT` (`NEFT CR`, `NEFT DR`, `NEFT*...`), `IMPS`, `RTGS`, `POS`/card (`POS/`, `VISA`, `MASTERCARD`, `RUPAY`), `ATM`/`CWDR`/cash withdrawal, cheque/CHQ, bank interest/charges, mandate/SI/ECS/ACH/NACH. Unknown → `channel: null`.
2. **Boilerplate stripping** (only for the derived display, not stored data):
   - SBI trailing block: `AT <digits> <branch address...>` through `WDL TFR` / `DEP TFR` (e.g. "AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR").
   - `WDL TFR`, `DEP TFR`, `BY TRANSFER`, `TO TRANSFER`, `PAYMENT FROM`, `UPI`, direction tokens `DR`/`CR`.
   - Pure reference numbers (6+ digits), UPI VPAs/handles containing `@`, `.pay`, `.ref`, or long alphanumeric IDs, IFSC-like tokens, bank/network codes (HDFC, ICIC, UTIB, SBIN, YESB, KKBK, INDB, FDRL, CNRB, PNB, BARB, IDFB, AUBL, PAYTM, PHONEPE, GPAY, etc.).
   - Registration/boilerplate tokens such as `NEFT*ICIC0SF...*IN...` (keep any meaningful words after `*`).
3. **UPI merchant/person extraction** from segments split on `/`, `*`, `|`, newline, repeated spaces:
   - Take the first informative name-like segment after the direction/reference (e.g. `ZOMATO L`, `ZEPTO MA`, `RAHUL SHARMA`, `Crib`, `Piyush .`, `BOTTLE`).
   - Trim trailing truncated fragments: single letters (`L`), 2-letter state/bank fragments when attached to a longer word (`MA`, `MH`, `IN`), trailing punctuation/dots, `Ltd`/`Limited` optional? Keep recognized suffixes only if a full word; general rule: drop trailing tokens of length ≤2 after the main token; collapse spaces.
   - Segments like `0097690162095` or handles never become the title unless nothing else exists.
   - If no name-like segment survives (e.g. only numeric IDs), fall back to cleaned original, `confident:false`.
4. **NEFT/IMPS/RTGS**: remove channel/direction tokens, bank codes, numeric IDs, `NEFT*...*...` wrappers; keep the remaining alphabetic description (title-cased), truncated at ~48 chars on a word boundary. Examples: `NEFT CR SALARY DEC 2025 ACME CORP ...` → `Salary Dec 2025 Acme Corp`; `NEFT CR FREELANCE PROJECT PAYMENT` → `Freelance Project Payment`.
5. **Card/POS**: segment after `POS/<ref>/` → cleaned merchant (e.g. `ABC Local Store`).
6. **ATM/cash**: "ATM withdrawal" / "Cash withdrawal" (channel ATM/Cash) rather than raw `ATM WDL/CASH WITHDRAWAL/HDFC ATM`.
7. **Bank-generated lines**: interest credit → "Bank interest"; charges/fees → "Bank charges"; cheque → "Cheque" (+ last 4 digits of cheque number if present); these only apply when the channel words are explicit.
8. **Casing**: if source segment has intentional mixed case (`Airtel`, `Piyush`), preserve cleaned casing; if ALL CAPS, title-case words except acronyms (UPI, ATM, SBI, HDFC, KYC, etc.) and codes. Collapse whitespace, strip trailing punctuation, cap display length at ~48 characters with an ellipsis.
9. **Confidence**: `true` when a channel-specific name/purpose was extracted; `false` for fallback cleaned originals. Fallback never empty: cleaned original trimmed to ~60 chars; if cleaning removes everything, use the original.
10. Determinism/purity: no randomness, no locale dependence beyond ASCII casing, input not mutated. Uses the same module in browser and Node tests (UMD like `utils.js`).

Worked examples (synthetic references, structure from the user's examples):

| Original narration | Simplified display | Channel |
| --- | --- | --- |
| `UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR` | `Zomato` | UPI |
| `UPI/DR/672880221208/ZEPTO MA/UTIB/zeptopgonl/Paym 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR` | `Zepto` | UPI |
| `UPI/DR/636340118580/ZOMATO/ HDFC/payzomato@/UPI 0097691162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH` | `Zomato` | UPI |
| `UPI/DR/410014/RAHUL SHARMA/HDFC/PAYMENT` | `Rahul Sharma` | UPI |
| `NEFT CR SALARY DEC 2025 ACME CORP 0097690162095 AT ... WDL TFR` | `Salary Dec 2025 Acme Corp` | NEFT |
| `POS/412017/ABC LOCAL STORE` | `ABC Local Store` | Card |
| `ATM WDL/CASH WITHDRAWAL/HDFC ATM` | `ATM withdrawal` | ATM |
| `UPI/CR/412018/AMAZON REFUND` | `Amazon Refund` | UPI |
| `NEFT CR INTEREST CREDIT` | `Bank interest` | NEFT |

### 7.3 Where simplified names appear

| Location | Display |
| --- | --- |
| AG Grid Description column (Transactions + Dashboard history) | Simplified `display` as primary line; channel meta line + badges (Sample, duplicate, source); original narration available via "View original" button/popover/modal and cell tooltip; grid text filter searches both simplified and original |
| Pending panel | Simplified primary; "View original" icon; suggestion chip unchanged |
| Recent transactions / Rent & Tiffin list / Other Expenses expanded rows / drill-down modal items | Simplified primary; original in `title` and the existing Edit modal; drill-down list also gets a small original reveal |
| Edit/Categorize modal context | Simplified name as heading + full original narration labeled "Original narration" (monospace, wraps, copyable); amount/direction unchanged |
| Narration viewer popover/modal | Full original in monospace with Copy button; used by "View original" |
| CSV export | Existing `Description` (original) unchanged + new columns `Simplified Name`, `Channel` (inserted after Description, before Debit) |
| Excel export | Transactions sheet: existing `Description` unchanged + new `Simplified Name`, `Channel` columns in the same position; Summary/sheets unchanged |
| PDF report | Unchanged: formal report continues to show original narrations (and sample note/columns remain as tested) |
| Stored state / categorization engine | Unchanged: `description` stays original; rules still match original narration |

- A small `FinLens.description` cache (Map by raw string) may be used inside grid mapping for speed with hundreds of rows.
- No names/persons are hardcoded; only channel words, bank codes and boilerplate phrases are.

### 7.4 Tests for requirement 7

- New `tests/unit/description.test.mjs` (loaded by `tests/run-tests.mjs`): the table above; SBI boilerplate variants; all-caps vs mixed-case; trailing truncations (`L`, `MA`); handles-only fallback; digit-only fallback; empty/whitespace; very long narration truncation; input immutability; channel detection for UPI/NEFT/IMPS/RTGS/POS/ATM/CHEQUE; ambiguous/unknown keeps cleaned original with `confident:false`.
- Exports tests updated: CSV header list and row values include `Simplified Name` + `Channel`; original Description assertion unchanged; Excel Transactions header/row columns updated; PDF tests unchanged (original narrations still present).
- E2E-26 (new): sample transactions appear simplified in grid/pending/recent/drill/edit modal; `View original` shows exact raw; search by raw reference still finds row; column filter matches simplified name; categorization from grid still works; CSV/Excel downloads contain both original and simplified columns; no original narration is altered in MySQL state; screenshot of grid/pending/original viewer.
- Existing E2E updates: rows previously located/asserted by raw narration text (RAHUL SHARMA, RENT/HOUSE OWNER, ZEPTO, ZOMATO, AMAZON REFUND, etc.) now use simplified text where visible or original inside the viewer/tooltip; state assertions (`description === 'UPI/...'`) remain original and untouched. Affected: E2E-02, 03, 04, 05, 06, 08, 09, 10, 12, 13, 14, 21 and new grid tests.

---

## 8. Data/backend changes summary

| Change | File(s) | Notes |
| --- | --- | --- |
| `settings.selectedMonths: string[]` | `js/storage.js`, `js/app.js`, `server/db.mjs`, `server/schema` (in code) | JSON column `selected_months`; normalize/migrate from `activeMonth` |
| `settings.sidebarMode: 'expanded'\|'compact'` | same | Column `sidebar_mode VARCHAR(12) DEFAULT 'expanded'` |
| Idempotent column migration | `server/db.mjs#ensureSchema` | `information_schema.COLUMNS` check + `ALTER TABLE`; fresh DB still gets full CREATE TABLE |
| AG Grid vendor | `js/vendor/ag-grid-community.min.js`, optional CSS, license notice | MIT, local, no network |
| Simplified descriptions | `js/description.js`, exports builders | presentation + export extra columns only; raw state/PDF unchanged |
| Hash routing + UI modules | `js/app.js`, `js/monthFilter.js`, `js/transactionsGrid.js` | no DB changes |
| New SVG icons | `index.html` sprite | sidebar collapse/expand, panel, external/original-view icons as needed |

Existing data remains valid; backups from before this pass load with defaults (latest month selected, expanded sidebar). MySQL `schema_version` stays 1 because changes are additive and backward-compatible; docs/13 gets an addendum.

---

## 9. Implementation phases

1. **Phase A — Foundations & settings**: extend settings state/validation/DB columns/migration; normalize selection; hash routing + invalid-hash fallback; global shell fixes (hamburger, theme tokens, sidebar light/dark); test updates. Deliver: req 2, 3, 4 + data plumbing for 1/5.
2. **Phase B — Multi-select month filter + aggregation**: `monthFilter.js` popover; `summarizeSelection`/trends/category usage; adapt Dashboard, Transactions toolbar/data, Categories, Reports, CSV/Excel exports, PDF month chooser, upload behavior; tests. Deliver: req 1.
3. **Phase C — Compact sidebar**: tokens/CSS for compact mode, toggle button/icons, persistence, responsive/mobile rules, tests. Deliver: req 5.
4. **Phase D — AG Grid**: vendor files/license; `transactionsGrid.js`; integrate into Transactions + Dashboard history; theme sync; remove old sort/pager code; migrate E2E table helpers/tests; add AG Grid E2E. Deliver: req 6.
5. **Phase E — Simplified names**: `description.js` + unit tests; narration viewer; integrate grid cell, pending/recent/spotlights/breakdown/drill/edit modal; add export columns + tests; update affected E2E. Deliver: req 7.
6. **Phase F — Verification & docs**: `npm run test:all`; targeted visual QA screenshots (light/dark, compact, multi-select open, AG Grid with column filter, original viewer, mobile); update docs 00, 01, 02, 06, 07, 09, 10, 11, 12, 13 addendum, 14 as historical, this doc 15 → implemented; issue log entries for any defects found with fix/retest.

Dependencies: A → B/C/D; E is largely independent of B/C and touches shared UI points with D (grid description cell) so D's cell renderer should call `FinLens.description.simplify` once available; recommended order A then B and C in parallel with E core module, then D integrating E's renderer, then F.

---

## 10. Test plan summary (additions and updates)

- **Unit:** descriptions (new file), selection normalization/aggregation/trends/category usage, settings validation/backup, CSV/Excel exports columns and multi-month filenames; existing 95 keep passing after expected export header updates.
- **DB:** new settings columns round-trip/defaults, old-row normalization, idempotent column migration; existing 23 adapted/extended.
- **E2E:** existing 21 scenarios updated for AG Grid/simplified names/multi-select where selectors or visible text change; new E2E-22 (month multi-select + aggregates + PDF chooser + exports), E2E-23 (sidebar hamburger/theme/compact/persistence/mobile), E2E-24 (tab/hash persistence), E2E-25 (AG Grid sorting/filtering/pagination/theming/mobile), E2E-26 (simplified names, original viewer, search by original, exports). Expected final E2E count ~26 scenarios; core and DB counts grow accordingly. Every suite run recorded in 10-test-results.md; any failure logged/fixed/retested in 08-issue-log.md.

---

## 11. Acceptance checklist

- [ ] Month filter is a custom multi-select popover (no native single select) with checkboxes, select all/latest only, at least one month enforced, keyboard/Esc/outside-click, mobile layout, persistence through MySQL, and aggregates on Dashboard/Transactions/Categories/Reports; CSV/Excel cover selected months; PDF chooser handles pending months.
- [ ] Hamburger/menu toggle hidden on desktop docked sidebar; visible only in mobile drawer mode.
- [ ] Refreshing any tab keeps that tab via hash routing; deep links work; invalid hash falls back to dashboard.
- [ ] Sidebar fully themed in light and dark (not always navy); contrast acceptable in both.
- [ ] Compact desktop sidebar shows icons only + tooltips/aria labels + pending badge, toggles and persists; mobile drawer stays labeled; light/dark supported.
- [ ] AG Grid Community vendored locally (no network), powers Transactions + Dashboard complete history; top main filters remain; sort/column filters/pagination/page size/resizing handled by AG Grid; pending/edit actions/theming/mobile work; upload preview/settings/report tables remain HTML.
- [ ] Simplified names appear in transaction-facing UI with original narration always accessible; raw stored data, parser output, categorization input and PDF narration unchanged; CSV/Excel add Simplified Name + Channel while keeping original Description.
- [ ] `npm run test:all` green (or only explicitly accepted limitations), screenshots reviewed, all docs updated.

---

## 12. Explicitly out of scope / non-goals

- React (or any framework) migration.
- AG Grid Enterprise features (Set Filter, multi-condition column filters, advanced filter, server-side row model).
- Converting upload preview, Settings statement list, or Monthly Reports tables to AG Grid.
- Changing stored narrations, parser output, categorization rules or the PDF report's original-narration presentation.
- Persisting the active tab in MySQL (hash is the source of truth); persisting upload preview/in-progress modal state across refresh.
- Cross-month single PDF (PDF remains per month).
- OCR or new bank PDF layouts.
