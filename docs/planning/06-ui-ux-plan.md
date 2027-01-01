# 06 — UI / UX Plan

## 1. Design direction

Modern personal-fintech: calm neutral surfaces, a deep navy sidebar, indigo primary actions, emerald for credits/income, rose-red for debits/expenses, amber for items needing attention. Generous spacing, 8–22px radii, subtle borders and light elevation; Poppins (bundled 400/500/600/700) is the UI font with `system-ui` fallback. Transitions are short (~150–240ms); `prefers-reduced-motion` disables animation.

### Core tokens (actual `css/style.css` variables)

| Token | Light | Dark |
| --- | --- | --- |
| `--bg` | `#f4f6fb` | `#080d18` |
| `--surface` | `#ffffff` | `#101827` |
| `--surface-2` | `#f8fafc` | `#131d31` |
| `--surface-3` | `#eef2f8` | `#1a2740` |
| `--ink` | `#101828` | `#e9eef8` |
| `--ink-2` | `#344054` | `#cbd5e1` |
| `--muted` | `#667085` | `#94a3b8` |
| `--border` | `#e4e7ec` | `#223049` |
| `--primary` | `#4f46e5` | `#818cf8` |
| `--primary-ink` | `#ffffff` | `#0b1020` |
| `--positive` | `#067647` | `#34d399` |
| `--positive-bright` | `#12b76a` | `#34d399` |
| `--positive-bg` | `#ecfdf3` | `rgba(52,211,153,0.12)` |
| `--negative` | `#b42318` | `#fb7185` |
| `--negative-bright` | `#f04438` | `#fb7185` |
| `--negative-bg` | `#fef3f2` | `rgba(251,113,133,0.12)` |
| `--warning` | `#b54708` | `#fbbf24` |
| `--warning-bright` | `#f79009` | `#fbbf24` |
| `--warning-bg` | `#fffaeb` | `rgba(251,191,36,0.12)` |
| `--info` | `#175cd3` | `#7dd3fc` |
| `--sidebar` | `#0b1220` | `#060a13` |
| `--sidebar-ink` | `#cbd5e1` | `#cbd5e1` |

Also present: `--primary-soft`, `--chart-grid`, `--chart-ticks`, `--focus`, pending/uncat row tints, shadows/radii. Theme setting is `system` (resolved via `matchMedia`), `light` or `dark`; charts are destroyed and rebuilt on theme change or data change and read computed CSS variables (`--ink`, `--ink-2`, `--muted`, `--chart-grid`, `--surface`, `--primary`, `--positive-bright`, `--negative-bright`, `--warning-bright`). Category colours come from `rules.js` (`PALETTE` has 24 colours; built-in categories have fixed colours) and are used consistently in chips, charts and the PDF report (brand/status colours, not per-category colours in PDF tables). Fonts: Poppins 400/500/600/700 bundled.

## 2. App shell

- **Sidebar (desktop, 252px fixed; 228px at ≤1100px):** FinLens brand mark "F" + name/tag, nav items: Dashboard, Upload Statement, Transactions (pending-count badge across all months), Categories, Monthly Reports, Settings. Footer: privacy card ("Private by design — Your statements and rules are stored in a local MySQL database through the local Node server. Nothing leaves this computer.") and `FinLens v1.0 · Local MySQL`.
- **Top bar:** current view title + subtitle on the left; on the right: month selector (only on views with `month: true` — dashboard, transactions, categories, reports; hidden on upload/settings), theme toggle (cycles system → light → dark, icon shows monitor/sun/moon), primary "Upload" button (label hidden <640px). Below 900px a hamburger button opens the sidebar as an overlay drawer with backdrop and close button; resizing above 900px closes the drawer.
- **Connection states (init/async persistence):** `app.js` `init()` is async and first renders a "Connecting to local FinLens server & MySQL…" panel (`#connection-connecting`) with header "Connecting". While `connectionStatus !== 'ready'`, the dashboard/onboarding is not rendered, the month picker is hidden, and commits are rejected with an error toast ("Not connected to the local FinLens server. Start it with \"npm start\", then retry."). On load failure the view shows `#connection-error` with heading "Cannot connect to the local FinLens server", the specific error message, a callout with the setup hint (`npm start` → `http://127.0.0.1:4173`), a note that data goes to local MySQL through the local Node server and never to the internet, and `#retry-connect` ("Retry connection") which re-runs `loadState`, then loads the dashboard on success. `file://` therefore shows this connection error instead of working.
- **Saving behavior:** all state changes go through async `app.commit(mutator)` (serialized queue): the save happens before the in-memory state swaps, so a failed server/DB save shows an error toast and leaves the UI data unchanged. Action buttons (save, import, toggle, clear confirm, theme/date radios, month selector) are disabled while their save is in flight to prevent double submits; toasts confirm success (e.g. "Theme set to … and saved to MySQL.").
- **Month selector:** populated from months with statements, newest first; each option `"Month YYYY · N txns"` plus `" · M pending"` when pending > 0; hidden when the view has no month context or no months exist. Changing it persists `settings.activeMonth`, resets transaction table filters and re-renders the current view.
- **Empty app state:** dashboard shows an onboarding panel with eyebrow "Local-first personal finance", heading, explanatory paragraph, two buttons — "Upload a statement" and "Explore with sample data" — three feature cards (accurate extraction, you confirm unclear transfers, reconciled not forced) and a sample-data note (three demo months Oct–Dec 2025, including pending transfers to resolve).

## 3. Views

### 3.1 Dashboard

Header (`dash-hero`): month title, period range (`from – to` or "Period not available"), transaction count, statement count, account/bank chips (deduplicated by accountLabel/bankName/fileName), "Sample data" badge when any statement is sample, "N statements combined" badge when >1; readiness chip ("Ready for report" or "N clarifications pending" — there is no separate "Reconciliation issue" chip; reconciliation has its own banner); actions: `Download PDF` (disabled with tooltip when pending clarifications exist; no dashboard is shown when there is no data — onboarding appears instead) and `Export CSV / Excel` dropdown menu (Transactions as CSV, Workbook as Excel (.xlsx)).

Order of content (as rendered):
1. **Reconciliation banner** — green "Reconciled · all N statements" with `Opening + Credits − Debits = Closing` detail; red mismatch "Balance mismatch — review needed" with detail, signed difference chip, chain-break callouts and notes; amber "Full reconciliation unavailable" with missing-balance explanation, optional computed closing note and notes. Multi-statement months also show per-statement status chips (`fileName · Reconciled / Mismatch +₹… / Unavailable`). A warning shows when `duplicateSuspects` exist. Running-balance break callouts appear on mismatch.
2. **Summary cards (8)** + **stat strip**: Opening Balance, Total Credits, Total Debits, Total Income, Total Refunds, Total Expenses, Closing Balance, Net Cash Flow (green/red); helper captions under each; missing opening/closing show "Not available" with a missing-balance caption. The strip below shows "Net spending after refunds & reimbursements", "Internal transfers: ₹… out · ₹… in (excluded from income & expenses)" and, when present, "N possible duplicate(s) kept for review".
3. **Data-integrity callout** when `integrityWarnings` exist (e.g., missing category, incompatible kind, tie-out failure).
4. **Pending clarifications panel** (`#pending-panel`) when `pendingCount > 0`, placed **above the charts**: heading "Needs your attention", message that N transactions need a category before the final PDF, badge "N pending". Groups: "Unidentified Personal Transfers · N" (`clarificationType === 'personal-transfer'`) and "Other uncategorized transactions · N". Each item: date, original description, badges (`Suggested: <name> · not applied` for needs_review; `No suggestion — choose manually` for uncategorized; `Pending confirmation`), signed amount + Dr/Cr, and `Categorize` button opening the shared Edit-Category modal. Resolved items disappear on re-render and counts update.
5. **Charts grid (5 charts):** Row 1: Income vs Expenses bar (labels Income/Expenses) + Expense Distribution doughnut (all expense categories incl. Rent/Tiffin + pending slice, pct of Total Expenses). Row 2: Monthly Cash Flow line (all months; datasets Credits, Debits, Net cash flow) + Debit vs Credit doughnut. Row 3: Category-wise Expenses horizontal bar (spanning two columns; all `expenseDistribution` slices sorted desc, no top-10 rollup). Every card has title, one-line explanation, a "Click …" hint and drill-down behaviour (see §4); empty charts show a message instead.
6. **Rent and Tiffin spotlight cards** side by side: large total, count badge, note "Included once in Total Expenses. Excluded from the Other Expenses breakdown…", and up to 4 recent payments (date ascending) with "+ N more payment(s)" when truncated; empty state "No rent/tiffin payments recorded in <Month>."
7. **Breakdowns row:** **Other Expenses Breakdown** card (total other expenses; rows per category with icon, name, count, total, percentage bar/percent, chevron; rows expand inline to list that category's transactions sorted date-ascending; "Pending clarification" group last if any; excludes Rent/Tiffin and notes this; empty state "No other expenses") and **Income & Refund Summary** card (income categories individually, Total Income subtotal, Refunds, Reimbursements, Personal Transfers Received, Pending credits / Excluded credits rows only when present, Total Credits tie-out; zero rows dimmed; note on credits vs income).
8. **Recent Transactions** card: latest 6 by date (ties: later list order first) with category/pending meta, amount and "View all transactions →" (navigates to Transactions).
9. **Complete Transaction History:** shared transaction table (`tableId: 'dashboard-history'`) with search, category, direction, status, date range, sort, chips, row actions, page size 10; pending rows highlighted (`row-pending`/`row-uncat`).

If the selected month includes multiple statements, the reconciliation banner lists each statement chip as described above.

### 3.2 Upload Statement

- **Landing:** dropzone card (dashed border, upload icon, "Drop your bank statement here", browse/click + keyboard Enter/Space + drag-and-drop, format pills PDF/CSV/XLS/XLSX, "up to 25 MB", note that the file is read on this device and imported data is stored in the local MySQL database through the local Node server — nothing leaves this computer); four step cards (Upload → Preview & verify → Categorize together → Review & export); "What to expect from each format" card with CSV & Excel, text-based PDFs, scanned PDFs notes.
- **Parsing state:** card with spinner "Reading <file>…" and detail about extracting text/rows on this device and checking duplicates.
- **Error state:** red-tinted panel titled "Could not read this statement reliably" (password errors use "This PDF needs a password" or "Could not unlock this PDF"), parser message + "Nothing was imported and your existing data was not changed.", "What happened" detail list, "What you can do" suggestion list, error code badge, buttons `Choose another file` and `Check date-order setting` (navigates to Settings). Parser row issues are blocking errors so they appear here in details, not in preview.
- **PDF password prompt (inside the error panel):** for `pdf_password_required` / `pdf_password_incorrect`, the panel includes `#pdf-password-form`: label "PDF password", `#pdf-password` (`type="password"`, `autocomplete="off"`, `autocapitalize="off"`, `spellcheck="false"`, auto-focused), submit button `Unlock PDF`, helper note "This password is entered only on this page and used only to unlock this PDF in memory. It is never saved to the database, browser storage, backups or logs.", and inline error region `#pdf-password-error`. Empty submit shows "Enter the PDF password before unlocking." inline without parsing. A wrong password re-renders the prompt with an empty input and message "That password did not unlock this PDF. Check it and try again."; a correct password parses the retained in-memory file bytes and shows the preview with the password form gone. "Choose another file" resets the prompt/buffer and forgets any typed password. The password is never displayed, stored in app state/MySQL/browser storage/backups/logs/requests, or auto-retried. The earlier "remove the password and re-upload" guidance no longer applies.
- **Preview state:**
  - File summary header: file name, size, `draft.parser`, sheet name (Excel), page count (PDF), "extracted N transactions", badge "Preview · not imported yet", `Choose another file`.
  - Warning callouts: multi-month period callout ("This statement period spans more than one month…"), each parser warning, and duplicate banner when any duplicate row exists ("N row(s) may duplicate an existing transaction or another row in this file. Strong duplicates (same reference or running balance) are excluded by default. Possible duplicates without a confirming reference/balance are kept and flagged for review…").
  - Preview stat row: Extracted, Included to import, Included debits, Included credits, Duplicate rows (if any), Rows skipped (if any).
  - **Statement details card:** Report month (`month` input, validated as YYYY-MM; change updates draft and re-renders), Period from/to (`date` inputs), Bank (text), Account label (text), Opening balance ₹ and Closing balance ₹ with source labels (`Statement`, `Derived`, `Manual`, `Not available`). Editing a balance parses with `parseAmount`; invalid input shows an inline error and is not saved; valid input sets the value in paise and `source = "manual"` (clearing the field sets null + source null). Bank/account/period edits update the draft (bank/account do not change a source label).
  - **Preview table:** columns Include checkbox (all rows toggleable, including strong duplicates; default off for strong, on for weak/new), #, Date (formatted, raw date beneath), Description (full, wraps, duplicate reason shown beneath), Debit, Credit, Balance, Ref/UTR, Status badge (`New`, `Duplicate — excluded`, `Duplicate — included by override`, `Possible duplicate — kept for review`, `Possible duplicate — excluded`). No category column — categorization happens at import.
  - Footer actions bar: "Importing N transactions into <Month>…", `Cancel`, `Import N transactions` (disabled when N = 0).
- After import: `categorizeAll` runs with saved user rules + built-ins over included rows (respecting `status` separately from preview), the statement (new id; transactions get `statementId`/`monthKey`/`raw.importedFrom/statementParser/statementLayout`) and active month are saved through `await app.commit(...)` to MySQL; on save failure the preview stays open with the error toast and Import re-enabled, and nothing changes; on success the preview resets, toast "Imported N transactions for <Month>. M need your confirmation on the dashboard." (or all-categorized success), navigate to Dashboard; if pending, scrolls to `#pending-panel`.

### 3.3 Transactions

- Header + `Export CSV` / `Export Excel` buttons.
- Shared toolbar (used here and in dashboard history): search (description), category select (All categories, ⏳ Pending / uncategorized, grouped Expenses / Income & credits / Excluded from income/expense), direction segmented All / Debit / Credit, status select (All statuses, Auto-categorized, Matched a saved rule, Confirmed by you, All pending, Needs review, Uncategorized), date from/to, sort select (Date newest, Date oldest, Amount high→low, Amount low→high, Balance high→low, Balance low→high), Clear filters button when active, visible count, active filter chips with individual remove.
- Table columns: Date, Description (original, wraps; meta badges Sample / Possible duplicate / `Ref <reference>`), Debit, Credit, Category (color dot + name + source tag Auto/Rule/Confirmed; pending rows show "Needs review" badge + "Suggested: X" or "Uncategorized" badge), Balance, Actions (pending: `Categorize` button; categorized: edit icon).
- Pending rows highlight with `row-pending` (needs review, amber) or `row-uncat` (uncategorized, red).
- **Edit Category / Categorize modal** (opened from table or pending panel): transaction context (date, description, direction badge, amount, Sample/Possible duplicate badges), suggestion callout when a suggestion exists ("Suggested category: X — not applied") or an info callout for unknown, direction-aware **Quick pick** buttons (debit: Uber / Rapido, Food & Dining, Family, Groceries, Personal Transfers, Rent, Tiffin; credit: Salary, Freelance / Other Income, Refunds, Reimbursements, Personal Transfers Received, Bank Interest, Other Credits) that only select the matching category and highlight as active (never auto-save; Save category still confirms), category select limited by direction with kind labels, "Remember this choice as a rule for future statements" checkbox (default off) revealing pattern (prefilled by `suggestRulePattern`), match type, direction (default = transaction direction), live validation/preview ("Matches N other pending transactions right now"), and "Also apply this rule to other pending matching transactions now" (default on); inline error callout; Save. Saving sets user confirmation and optionally saves + applies the rule.
- Empty states: no data for month → "No transactions for this month" + Upload Statement button; no filter results → "No transactions match these filters…".
- **Pagination:** Transactions view uses page size **50**; Prev/Next controls and "Showing a–b of total · Page x of y" appear when there is more than one page. Dashboard history uses page size 10. Filters/search reset to page 1.

### 3.4 Categories & Rules

- Page head actions: `Add rule`, `Add category`.
- **Categories:** grid of the 26 assignable built-in categories plus custom ones (`uncategorized` system bucket is excluded). Each card: category icon, name, `<Kind> · Built-in/Custom`, description, all-time txn count, selected-month total. Custom cards have Edit and Delete icon buttons; built-in cards are read-only. `Add category` / Edit modal: name (≤40 chars, unique case-insensitive), Type select (Expense / Income / Excluded; disabled when editing — kind cannot change after creation), colour swatches from the 24-colour palette plus native color input; validation errors inline. Delete confirm modal warns how many transactions and rules use the category; on confirm rules targeting it are deleted and affected transactions become Uncategorized.
- **Saved rules:** table columns Pattern + match label, Direction, Then category, Status (pill toggle + Enabled/Disabled), Created, Edit/Delete actions. `Add rule` / Edit modal: pattern (≤200), match type (Contains / Equals / Starts with / Regex), direction (Any / Debit only / Credit only), category select filtered by direction compatibility, "Apply to matching unresolved transactions now" (default on), validation error callout, info note that rules run before built-ins newest-first. Saving new rule prepends it (`unshift`); apply-now runs `applyRuleToTransactions` across all statements touching only unresolved (`status !== "categorized"`). Toggle flips `enabled` only (future matching; no retroactive apply). Delete confirms and leaves already-categorized transactions unchanged.
- **Built-in rule reference:** collapsible `<details>` listing the 21 rule groups in execution order with category name, label, direction and all cue keywords; read-only note that user rules run first and unclear transfers are never auto-assigned.

### 3.5 Monthly Reports

- Empty state when no months with Upload Statement / Go to Dashboard buttons.
- KPI strip: Months tracked, Average monthly expenses, Average net cash flow, Rent + Tiffin paid (combined, note shows split). One-month note appears both in the trend snapshot card and at the bottom.
- Charts (grid): Monthly Income vs Expenses (grouped bars Income / Expenses / Refunds), Net Cash Flow / Savings (bar, green/red), Rent vs Tiffin (grouped bars), and a non-chart **Spending Trend Snapshot** card (monthly net list or one-month callout), plus Category-wise Spending Trends (stacked bars of active categories incl. Rent/Tiffin and pending if present; click a segment for a drill-down modal). Clicking a month on the other report charts opens that month's dashboard.
- **Month-over-Month Comparison** table (after charts): newest first; columns Month (button opens that month's dashboard, Sample badge) | Income | Expenses | Refunds | Net Cash Flow | Rent | Tiffin | Other Expenses | MoM Expense Change | MoM Net Cash Flow Change. Changes show signed amount + percentage, "No change", or "—" for no prior month.
- **Category-wise Spending Table:** rows = categories with any spend across months (including pending clarification if present), columns = imported months + Total, cells show amount or "—", footer row Total Expenses per month and grand total. No colour intensity or MoM arrows.
- Page action `Add another month` navigates to Upload. The global month selector is visible on this view too (changing it re-renders reports; reports always show all months).

### 3.6 Settings (implemented in `js/app.js`)

- Page intro: "Appearance, statement management, backup and privacy. Data is stored in a local MySQL database through the local Node server — nothing leaves this computer."
- **Appearance:** Theme radio cards (System / Light / Dark; change saves through `commit` and disables controls while saving) + `Current: <theme>` cycle button; Date order radio cards (Day first DD/MM/YYYY, Month first MM/DD/YYYY) with note that it only affects ambiguous future uploads and existing statements are unchanged; both settings are saved to MySQL ("saved in the local MySQL database with your other settings").
- **Local MySQL data & backup** card (heading "Local MySQL data & backup", subtitle "Stored in a local MySQL database through the local Node server. Nothing leaves this computer.", status chip `MySQL connected` when storage info is present): storage info rows `#settings-storage-info` — Engine (`#storage-engine` → MySQL), Database (`#storage-database`), Server (`#storage-server` → host:port), Storage used by FinLens (`#storage-bytes`, bytes of the stored state formatted), Last saved (`#storage-updated`), Schema (`#storage-schema` → schema v1); counts summary (statements · rules · custom categories) noting all data lives in the local MySQL database; `Export JSON backup`, `Import backup` (hidden JSON file input; schema validation; confirm modal stating the import replaces data in the local MySQL database), unencrypted-backup warning callout (also mentions replacing data in the local MySQL database); Danger zone `Clear all data` (type `CLEAR` confirm modal; subtitle/body say statements, transactions, categories, rules and settings stored in the local MySQL database will be removed; commit resets the workspace keeping theme/dateOrder, failing leaves data and modal intact); about list — Processing: In your browser, saved to local MySQL through the local Node server; Network requests: Local server only (127.0.0.1) — nothing leaves this computer; Storage: MySQL database `<name>` (schema v1); Version: FinLens 1.0.
- **How FinLens defines your totals** card: Income/Expenses/Cash flow/Accuracy rules explanations.
- **Statements** table across all months (sorted report month desc, then imported desc): columns Report month, File (Sample / N pending / format badges), Period, Txns, Imported, Delete. Delete confirms ("…removed from FinLens and the local MySQL database…") and removes statement + its transactions (rules/custom categories untouched); active month adjusts if the last statement of that month was deleted. Empty state links to Upload. Sample-data replace confirmation also states current data is removed from the local MySQL database.

## 4. Chart interactions

All chart `onClick` handlers receive Chart.js `elements` and fall back to `chart.getElementsAtEventForMode(evt, 'nearest', {intersect:true}, true)` (the boolean is `useFinalPosition`, not a `'single'` mode string). Clicking opens a drill-down modal (built by `openDrillModal`) listing the contributing transactions sorted date-ascending with date, description, category badge, reference, Sample badge, signed amount, plus total + count summary; footer `Close` and, when a filter patch exists, `Open in Transactions` which navigates with filters applied. Esc/legend unaffected.

| Chart | Click target | Behaviour |
| --- | --- | --- |
| Dashboard · Income vs Expenses | `Income` bar | Drill modal: credits contributing to Total Income |
| Dashboard · Income vs Expenses | `Expenses` bar | Drill modal: debits contributing to Total Expenses (incl. Rent/Tiffin/pending, excl. internal) |
| Dashboard · Expense Distribution doughnut | Slice | Drill modal for that bucket (incl. pending slice); `Open in Transactions` with category/direction (or pending) filter |
| Dashboard · Monthly Cash Flow line | Point | Switches active month and opens that month's dashboard (no modal) |
| Dashboard · Category-wise Expenses bar | Bar | Drill modal for that category/pending slice + `Open in Transactions` |
| Dashboard · Debit vs Credit doughnut | Slice | Drill modal: all debit or all credit transactions + `Open in Transactions` direction filter |
| Reports · Income vs Expenses / Net Cash Flow / Rent vs Tiffin | Bar | Opens that month's dashboard |
| Reports · Category-wise Spending Trends stacked bar | Segment | Drill modal for category/month transactions (no `Open in Transactions` filter patch) |

There is no Refunds bar on the dashboard Income vs Expenses chart (Refunds appear in the Reports chart). Charts render zero/empty gracefully with per-chart messages ("No income or expenses recorded for this month.", "No expenses recorded for this month.", "No months imported yet.", "No debits or credits recorded for this month.", "No categorized expenses across these months yet.").

## 5. Shared components

- **Transaction table renderer** (`FL.transactions.renderSection(ctx)` / `bindSection`) used by Dashboard history and Transactions view with options `{tableId, summary, state, monthKey, showFilters, showActions, pageSize, limit, tableLabel}`; `renderRecent(ctx)` renders the compact 6-item list.
- **Category badge** (color dot + name + source tag), **status pill/badge**, **sample badge**, **duplicate badge**, **callout** variants (info/warning/danger).
- **Modals:** Edit/Categorize Category (+remember rule builder), Confirm (`confirmDialog`), Add/Edit Category, Add/Edit Rule, Delete Category/Rule confirm, Chart Drill-down, Backup import confirm, Clear data type-confirm, Delete statement confirm. Single modal host — opening a modal closes any currently open modal.
- **Formatters:** `formatINR(paise, {signed})` → `₹1,23,456.78` (Indian grouping via `Intl.NumberFormat('en-IN')`; prefix `+` when `signed` is true and value non-negative; `-₹…` for negative); `formatINRShort(paise)` for axes (`₹1.2Cr`, `₹45k`, `₹1.2L`); `formatDate(iso)` → `04 Nov 2025` (style `long` → `4 November 2025`, `iso` → `YYYY-MM-DD`); `formatDateTime(iso)` → `4 Nov 2025, 10:15`; `monthLabel(monthKey[, short])` → `November 2025` / `Nov 2025`.

## 6. Responsive and accessibility

- **Breakpoints (actual):** `style.css`: ≤1100px sidebar narrows to 228px and paddings shrink; ≤900px sidebar becomes an off-canvas drawer (270px) with hamburger + backdrop, topbar/title compact; ≤640px mobile topbar (subtitle hidden, Upload button becomes icon-only), form grids single-column, modals align to bottom with near-full width, toasts span bottom width. `dashboard.css`: ≤1200px stat grid 4-up, category grid 2-up, preview meta 2-up, KPI 4-up; ≤1020px breakdown layout / settings / chart-split single-column, upload steps 2-up, KPI 2-up; ≤820px stat grid 2-up, chart grids / spotlights / built-in grid / onboarding features / category grid single-column, chart boxes 240px; ≤560px stat grid 1-up, KPI 2-up, upload steps 1-up, preview meta 1-up, radio cards 1-up, hero actions full width.
- **Accessibility:** semantic landmarks (`aside`, `header`, `main`, `nav`), buttons for actions, labels/aria-labels for inputs, `aria-current="page"` on active nav, `role="dialog"`/`aria-modal`/`aria-labelledby` on modal, focus trap on Tab, Escape closes modal then drawer, focus restored after modal close, visible focus rings (`--focus`), `role="alert"` on error toasts/panels, `aria-live` toast host, `prefers-reduced-motion` support, color accompanied by text/icons.
- Modals and toolbar controls are sized for touch; tables scroll horizontally inside `.table-wrap`; filter toolbar wraps; charts are responsive canvases with `role="img"` and aria-labels.

## 7. Copy and tone

Clear, factual, no hype. Numbers always labelled with period. Empty/error copy tells the user what happened and the next step. Helper captions under summary cards explicitly separate credits from income and debits from expenses.

## 2027-01-01 — UI copy reduction pass (plan 14, approved and implemented)

- Plan: `docs/14-ui-copy-plan.md` (copy deck with before/after strings per surface); approved by user via in-session confirmation; implemented as specified. No parser, finance, persistence or reconciliation logic changed.
- Applied shorter copy across `index.html`, `js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/uploadView.js`, `js/categoriesView.js`, `js/categorization/rules.js` (short category descriptions only), `css/dashboard.css` (chart pointer cursor).
- Behavior/display notes: topbar subtitles removed; nav "Upload"/"Reports"; onboarding eyebrow removed; chart click hints moved to canvas title/aria; stat strip hides zero own-account transfers and the old internal-transfer line; pending panel uses "N to confirm", "Personal transfers"/"Uncategorized" groups and one "Suggested: X" chip (tooltip explains not applied); zero-count income rows hidden while Total Income/Total Credits always render; pending bucket displayed as "Pending" in dashboard UI while stored/PDF/Excel wording stays "Pending clarification"; editing an existing category opens "Edit category"; Settings "Theme choice" row removed and definitions condensed into "How totals work".
- Copy-sensitive E2E assertions in `tests/e2e/scenarios-core.mjs`, `scenarios-upload.mjs`, `scenarios-misc.mjs` updated; negative assertions added for removed verbose copy; functional assertions unchanged. No new issue-log entries (only intentional copy expectation updates, no defects).
- Verification: `npm run test:all` exit 0 — core 95 passed, DB 23 passed, E2E 21 passed, 0 failed, 0 skipped (E2E-05 extended earlier for quick picks still included). Fresh screenshots captured for onboarding, upload landing, dashboard, transactions, categories, reports, settings and the edit modal; no console/page errors.
- Measured innerText word counts (includes table rows/options): onboarding 145 -> 68, upload 220 -> 94, dashboard 950 -> 650, categories 608 -> 430, reports 404 -> 273, settings 491 -> 282, edit modal 252 -> 174. See docs/14 section 6 for details.
- Running app on http://127.0.0.1:4173 serves the updated static files; refresh to load.
