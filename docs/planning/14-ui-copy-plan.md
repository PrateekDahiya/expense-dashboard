# 14 — UI Copy Reduction Plan (Copy Deck)

**Status:** APPROVED & IMPLEMENTED — all copy changes applied, tests updated, final `npm run test:all` green (95 core + 23 DB + 21 E2E). See §6 for the implementation record. The copy deck below is kept as the approved specification.
**Date:** 2027-01-01
**Request:** "next make the ui better, currently there is too much text everywhere, try to reduce it, optimize the english wording, etc. first make a proper plan with what to write where only then start developing"

## 1. Goal

Cut visible copy by roughly **40–55% on the dashboard and upload flow** and **25–40% elsewhere** while making every screen faster to scan. Numbers, statuses, warnings and financial definitions must stay accurate. No calculation, parser, persistence or reconciliation logic changes in this pass.

Current inventory (captured from the live app, sample December 2025):

| Surface | Visible words today | Main problem |
| --- | --- | --- |
| Onboarding | ~110 | Three-line paragraph + three two-line feature blurbs + long sample note |
| Upload landing | ~170 | Four two-line steps + three long format notes + two-line intro |
| Dashboard | ~420 (excluding table rows) | Every card explains itself; chart subtitles repeat titles; rent/tiffin note duplicated; pending panel repeats "not applied"/"Pending confirmation" per item; income summary has a four-line note |
| Transactions | ~90 chrome + options | Two-sentence page intro; long status/sort option labels; redundant filtered count phrase |
| Categories & Rules | ~150 chrome | Long page/section intros; every one of 26 category cards carries a full-sentence description; long modal hints and callouts |
| Monthly Reports | ~150 chrome | Two-line page/table intros; chart subtitles and click hints; KPI formula notes |
| Settings | ~230 | Long descriptive paragraphs, theme row duplicates theme radios, four long definition paragraphs |
| Modals / toasts / dialogs | ~60 per edit modal; long toasts | Helper sentences repeat what radios/buttons already say; toast messages read like log lines |

## 2. Voice and rules

- **Plain, calm, short.** Sentence case. No exclamation marks, no hype, no filler ("simply", "actually", "in order to").
- **One idea per line.** Card headings carry the meaning; only add a helper when it prevents a real misunderstanding.
- **No repeating the obvious.** If the title says "Income & Refunds", the subtitle does not list income and refunds again.
- **Verbs on buttons.** `Upload statement`, `Save category`, `Categorize`, `Try again`, `Add rule`.
- **Keep accuracy-critical terms.** `Total Credits`, `Total Debits`, `Total Income`, `Total Expenses`, `Other Expenses`, `Net Cash Flow`, `Reconciled`, `Mismatch`, `Suggested`, `Auto`, `Rule`, `Confirmed`, `Needs review`, `Uncategorized` stay as they are.
- **Suggestions are still clearly suggestions.** "Suggested: X" never appears without surrounding "not applied" context in the modal; in the pending panel the section heading and the "Save category" step carry that meaning and the chip keeps a title tooltip "Suggestion only — not applied".
- **One shared vocabulary.**

| Old wording | New wording (UI only) |
| --- | --- |
| "N clarifications pending" (chips/panels) | "N to confirm" |
| "Needs your attention" | "N to confirm" |
| "Unidentified Personal Transfers" | "Personal transfers" |
| "Other uncategorized transactions" | "Uncategorized" |
| "Pending confirmation" (per pending row) | removed — the panel and button already say it |
| "Pending clarification" (bucket display) | "Pending" (UI display label only; internal/PDF/Excel name unchanged) |
| "Not applied" repeated per row | shown once as "Suggested: X" + tooltip; modal says "Suggestion only: X" |
| "Dedicated rent section" / "Dedicated tiffin section" | removed |
| "Click a bar / slice / point / month" per chart | removed as visible text; kept as `title`/aria on canvas, charts get pointer cursor |
| "FinLens" repeated in helper copy | dropped where the page already establishes context |
| "statement(s)" in counts | properly pluralised short forms ("1 statement", "3 statements") |

**Out of scope for this pass:** PDF report copy/layout (formal report, already reviewed), parser error/warning diagnostics, finance/reconciliation messages, category keywords, MySQL/backend messages, and the data model. The visible wrapper copy around errors and preview rows is in scope.

## 3. Copy deck — what to write where

Legend: `—` = remove the element; `(dynamic)` = template with data; file paths are repo-relative; selectors are current hooks used by tests.

### 3.1 Global shell — `index.html`, `js/app.js`

| Where | Current | New copy |
| --- | --- | --- |
| Sidebar privacy title `.privacy-card strong` | Private by design | **Local only** |
| Sidebar privacy body `.privacy-card p` | Your statements and rules are stored in a local MySQL database through the local Node server. Nothing leaves this computer. | **Data stays in MySQL on this computer.** |
| Sidebar nav labels `index.html` | Upload Statement / Monthly Reports | **Upload** / **Reports** (other four unchanged; topbar titles stay "Upload Statement" / "Monthly Reports") |
| Topbar subtitles `VIEW_META` in `app.js` | Six descriptive subtitles (e.g. "Built-in categories, custom categories and saved rules") | **—** (remove all six; page content supplies context. Topbar keeps the view title, month picker, theme, Upload.) |
| Theme toast (`setTheme`) | Theme set to Dark and saved to MySQL. | **Theme: Dark** |
| PDF/CSV/Excel toasts (`exportPdf/exportCsv/exportExcel`) | PDF report downloaded: file (6 pages, landscape). / CSV downloaded: file (28 transactions). / Excel workbook downloaded: file. | **Report downloaded · 6 pages** / **CSV downloaded · 28 rows** / **Excel downloaded** |
| Backup export toast | Backup JSON downloaded. Keep it private - it contains your statements. | **Backup downloaded · keep it private** |
| Sample load toast | Sample data loaded: Oct–Dec 2025, clearly labelled. December has 3 pending clarifications to try. | **Sample data loaded · Oct–Dec 2025** |
| Statement delete / clear / backup import toasts | Statement deleted. / All data cleared. You are starting fresh. / Backup imported: 3 statement(s) restored. | **Statement deleted** / **All data cleared** / **Backup restored · 3 statements** |
| Date order toast | Date order set to Day first (DD/MM/YYYY). Applies to future uploads. | **Date order: Day first** (or **Month first**) |
| Rule toggle toasts (`categoriesView.js`) | Rule enabled. It will apply to future matching transactions. / Rule disabled. It will no longer be applied. | **Rule enabled** / **Rule disabled** |
| Chart boxes `css/dashboard.css` | default cursor | `cursor: pointer` on `.chart-box canvas` (not on `.chart-empty`) |

### 3.2 Onboarding — `js/dashboard.js#renderOnboarding`

| Where | Current | New copy |
| --- | --- | --- |
| Eyebrow `.onboard-eyebrow` | LOCAL-FIRST PERSONAL FINANCE | **—** (remove element) |
| Headline `h2` | Turn your bank statement into a clear month of money. | **See your month at a glance.** |
| Paragraph | Upload a PDF, CSV or Excel statement. FinLens extracts every transaction, separates income from credits, flags unclear personal transfers for you to confirm, and reconciles the totals against your statement — all on this computer with your local FinLens server and MySQL database. | **Upload a PDF, CSV or Excel statement. FinLens extracts every transaction, sorts it, and checks the totals against your statement.** |
| Primary button `#onboard-upload` | Upload a statement | **Upload a statement** (unchanged) |
| Secondary button `#onboard-sample` | Explore with sample data | **Try sample data** |
| Feature 1 | Accurate extraction — CSV, Excel and text PDFs are normalized to paise-exact values. Original narrations are never rewritten. | **Exact extraction** — Every row kept as written. |
| Feature 2 | You confirm unclear transfers — UPI and bank transfers with no explicit purpose are suggested, never auto-assigned. Final reports wait for you. | **You confirm transfers** — Unclear UPI transfers wait for you. |
| Feature 3 | Reconciled, not forced — Opening + Credits − Debits is checked against your closing balance. Differences are shown, never hidden. | **Checked against your bank** — Opening + credits − debits must equal closing. |
| Sample note `.onboard-sample` | Sample data is optional and clearly labelled. It adds three demo months (Oct–Dec 2025) so you can try every feature, including pending transfers to resolve. | **Optional demo data: Oct–Dec 2025, labelled as sample.** |

### 3.3 Dashboard — `js/dashboard.js`, `js/transactions.js`

#### Header and reconciliation

| Where | Current | New copy |
| --- | --- | --- |
| Eyebrow `.dash-eyebrow` | MONTHLY OVERVIEW | **—** (remove element) |
| Month heading `h2` | December 2025 | unchanged |
| Sub line `.dash-sub` | 01 Dec 2025 – 31 Dec 2025 · 28 transactions · 1 statement | **01–31 Dec 2025 · 28 transactions** (same-month period compressed; append **· 2 statements** only when multiple; fallback to full date range across months) |
| Hero meta chips | Sample data chip + account label chips + "1 statements combined" | Sample chip + account label chips only (drop "combined" chip; sub line covers multi-statement count) |
| Readiness chip `.ready-chip` pending | 3 clarifications pending | **3 to confirm** (1 → **1 to confirm**) |
| Readiness chip `.ready-chip` ready | Ready for report | unchanged |
| PDF disabled title (`#dash-pdf` wrapper) | Resolve 3 pending clarifications to unlock the final PDF report. | **Resolve 3 pending items to unlock the report.** (singular: item) |
| Export button `#export-toggle` | Export CSV / Excel | **Export** |
| Export menu items | Transactions as CSV / Workbook as Excel (.xlsx) | **Transactions (CSV)** / **Workbook (Excel)** |
| Reconciled title | Reconciled · all 2 statements | **Reconciled** (append **· 2 statements** only when multiple) |
| Reconciled detail | Opening ₹1,56,256.00 + Credits ₹97,889.00 − Debits ₹45,045.00 = ₹2,09,100.00, matching the statement closing balance. | **Opening ₹1,56,256.00 + Credits ₹97,889.00 − Debits ₹45,045.00 = ₹2,09,100.00** |
| Mismatch title | Balance mismatch — review needed | **Mismatch** |
| Mismatch detail | Opening … + Credits … − Debits … = …, but the statement closing balance is …. Nothing was adjusted automatically. | **Calculated closing ₹… vs statement ₹…. Nothing was adjusted.** |
| Mismatch side badge | Difference +₹1,200.00 | unchanged |
| Unavailable title | Full reconciliation unavailable | **Reconciliation unavailable** |
| Unavailable detail | The opening and closing balances are not available in the statement or the preview. … No transaction was adjusted. | **Opening and closing balances are missing.** / **Opening balance is missing.** / **Closing balance is missing.** + (if available) **Calculated closing: ₹…** |
| Balance-chain break (each) | Running-balance break at 17 Dec… Expected ₹… after this transaction, statement shows ₹… (difference …). A transaction may be missing, duplicated or out of order. | One shared lead line above breaks: **A transaction may be missing, duplicated, or out of order.** Each break: **Possible break · 17 Dec 2025** + narration + **Expected ₹…, statement ₹… (difference …).** |
| Duplicate-suspect callout | 2 possible duplicate transaction(s) were kept because they carried no reference or balance that proved duplication. Check the highlighted rows in the transaction history. | **2 possible duplicates kept for review.** |

#### Summary cards and strip

| Where | Current | New copy |
| --- | --- | --- |
| Opening Balance help | Start of December 2025 / Statement opening balance missing | **Statement opening** / **Not in statement** |
| Total Credits help | All credits incl. refunds, transfers & internal | **All money in** |
| Total Debits help | All debits incl. transfers to own accounts | **All money out** |
| Total Income help | Salary, other income, interest & other credits | **Excludes refunds & transfers** |
| Total Refunds help | Not income · reduces net spending | **Not income** |
| Total Expenses help | Spending incl. Rent & Tiffin, excl. own transfers | **Spending, excl. own transfers** |
| Closing Balance help | End of December 2025 / Statement closing balance missing | **Statement closing** / **Not in statement** |
| Net Cash Flow help | Total credits − total debits | **Credits − debits** |
| Strip — net spending | Net spending after refunds & reimbursements: +₹42,696.00 | **Net spending +₹42,696.00** (title: "Total Expenses − refunds − reimbursements") |
| Strip — internal transfers | Internal transfers: ₹0.00 out · ₹0.00 in (excluded from income & expenses) | **— when both are zero**; otherwise **Own-account transfers ₹A out · ₹B in** (title: "Excluded from income and expenses") |
| Strip — duplicates | 2 possible duplicate(s) kept for review | **2 possible duplicates** |

#### Pending panel

| Where | Current | New copy |
| --- | --- | --- |
| Panel title `h3` | Needs your attention | **(dynamic) 3 to confirm** |
| Panel subtitle | 3 transactions need a category before the final PDF report can be generated. The engine does not guess. | **Pick a category for each — FinLens doesn't guess.** |
| Panel count badge | 3 pending | **—** (remove; count is in title) |
| Group label personal | UNIDENTIFIED PERSONAL TRANSFERS · 2 | **Personal transfers · 2** |
| Group label other | OTHER UNCATEGORIZED TRANSACTIONS · 1 | **Uncategorized · 1** |
| Suggested chip | Suggested: Personal Transfers · not applied | **Suggested: Personal Transfers** (title: "Suggestion only — not applied") |
| No-suggestion pill | No suggestion — choose manually | **No suggestion** |
| Per-item status badge | Pending confirmation | **—** (remove) |
| Amount sub-label | DEBIT / CREDIT under amount | **—** visually removed; keep `<span class="sr-only">Debit/Credit</span>` for accessibility |
| Action button | Categorize | unchanged |

#### Charts

| Chart | Current title / subtitle / hint | New title / subtitle / hint (visible) | Canvas title (hover) |
| --- | --- | --- | --- |
| 1 | Income vs Expenses / "Actual income (not all credits) against total expenses (not all debits)." / "Click a bar" | **Income vs Expenses** / **—** / **—** | Click a bar to view transactions |
| 2 | Expense Distribution / "Share of Total Expenses by category, including Rent, Tiffin and pending items." / "Click a slice" | **Expense Distribution** / **Share of spending** / **—** | Click a slice to view transactions |
| 3 | Monthly Cash Flow / "Credits, debits and net cash flow across your imported months." / "Click a point to switch month" | **Monthly Cash Flow** / **Across imported months** / **—** | Click a month to open it |
| 4 | Debit vs Credit Distribution / "Every rupee out against every rupee in for the selected month." / "Click a slice" | **Debits vs Credits** / **Money out vs in** / **—** | Click a slice to view transactions |
| 5 | Category-wise Expenses / "Total Expenses split by category, sorted from highest to lowest spend. Rent and Tiffin appear here once, as their own categories." / "Click a bar" | **Category-wise Expenses** / **Largest first** / **—** | Click a bar to view transactions |

- The pending slice/bucket is shown as **Pending** in chart labels, legends, tooltips, breakdown rows and drill titles (UI-only display mapping; stored/PDF/Excel name "Pending clarification" stays for compatibility).
- Chart tooltips, legend labels and amounts stay unchanged.

#### Rent / Tiffin spotlights

| Where | Current | New copy |
| --- | --- | --- |
| Titles `h3` | Rent Expense / Tiffin Expense | **Rent** / **Tiffin** |
| Subtitle under title | Dedicated rent section / Dedicated tiffin section | **—** (remove) |
| Badge | 1 payment | **1 payment** (keep; pluralised) |
| Line under total | Total rent paid this month / Total tiffin spend this month | **—** (remove; badge already gives the count) |
| Note | Included once in Total Expenses. Excluded from the Other Expenses breakdown to prevent double-counting. (repeated in both cards) | **In Total Expenses, not in Other Expenses.** |
| Empty state | No rent payments recorded in December 2025. | **No rent this month.** / **No tiffin this month.** |

#### Other Expenses + Income & Refunds

| Where | Current | New copy |
| --- | --- | --- |
| Card title | Other Expenses Breakdown | **Other Expenses** |
| Card subtitle | Expenses excluding Rent and Tiffin, so nothing is counted twice. | **Excludes Rent & Tiffin.** |
| Head badge | ₹24,045.00 (duplicates the big total) | **—** (remove) |
| Summary line | ₹24,045.00 · across 13 categories · Total Expenses ₹45,045.00 − Rent − Tiffin | **₹24,045.00** + **13 categories** |
| Pending row name | Pending clarification | **Pending** (UI display) |
| Bottom note | Rent and Tiffin are not part of this breakdown. They are included once in Total Expenses and shown in their own sections above. | **—** (remove; card subtitle covers it) |
| Empty state | No other expenses / Rent and Tiffin are reported separately above. Any other spending will appear here by category. | **No other expenses** / **Rent and Tiffin are shown above.** |
| Income card title | Income & Refund Summary | **Income & Refunds** |
| Income card subtitle | What actually came in, separated from refunds, reimbursements and transfers. | **What counts as income — and what doesn't.** |
| Income rows | All income categories and all credit groups shown, including zero-count rows | Show only rows with **count > 0**, plus **Total Income** and **Total Credits** always. (Zero rows removed.) |
| Excluded-credits row label | Excluded credits / internal transfers | **Internal / excluded credits** (UI display) |
| Bottom note | Refunds, reimbursements and personal transfers received are credits, not income. Internal transfers between your own accounts are excluded from income and expenses, so Total Credits can be higher than income plus refunds. | **Only the Total Income group counts as income.** |

#### Recent, history, drill-down

| Where | Current | New copy |
| --- | --- | --- |
| Recent subtitle | Latest 6 transactions by date for December 2025. | **Latest 6** |
| Recent link `#recent-view-all` | View all transactions → | **View all →** |
| History section subtitle | Every transaction for December 2025. Pending items are highlighted; search, filter, sort or categorize below. | **(dynamic) All 28 transactions · December 2025** |
| History footer right hint | Use Categorize / edit to change a category. Original narrations and amounts never change. | **—** (remove) |
| Drill subtitle — income | Credits counted as Total Income for December 2025. Refunds, reimbursements and personal transfers received are shown separately. | **Counts toward Total Income · December 2025** |
| Drill subtitle — expenses | Debits counted as Total Expenses for December 2025 (includes Rent, Tiffin and any pending debits; excludes transfers between own accounts). | **Counts toward Total Expenses · December 2025** |
| Drill subtitle — category | ₹X across N transactions in December 2025. Share of Total Expenses: Y%. | **₹X · N transactions · Y% of Total Expenses** |
| Drill subtitle — pending category | ₹X across N transactions in December 2025. These debits are still awaiting a category. | **₹X · N transactions · still pending** |
| Drill subtitle — debit/credit | ₹X in N transaction(s) · December 2025. | **₹X · N transactions · December 2025** |

### 3.4 Transactions view and shared table — `js/transactions.js`

| Where | Current | New copy |
| --- | --- | --- |
| Page intro | December 2025 · 28 transactions · 3 pending. Search, filter, sort and categorize. Amounts and narrations are never modified. | **December 2025 · 28 transactions · 3 pending** (drop the two sentences) |
| Search placeholder | Search description or merchant… | **Search transactions** |
| Category filter pending option | ⏳ Pending / uncategorized | **Pending / uncategorized** (remove hourglass) |
| Status options | Auto-categorized / Matched a saved rule / Confirmed by you | **Auto** / **By rule** / **Confirmed** (All statuses, All pending, Needs review, Uncategorized unchanged) |
| Sort options | Date · newest first / Date · oldest first / Amount · high to low / Amount · low to high / Balance · high to low / Balance · low to high | **Newest first** / **Oldest first** / **Amount: high to low** / **Amount: low to high** / **Balance: high to low** / **Balance: low to high** |
| Result meta | Showing 10 of 28 transactions (filtered from 28) | **Showing 10 of 28** |
| Chip — direction | Debits only / Credits only | **Debits** / **Credits** |
| Chip — status | Status: Auto-categorized etc. | **Auto**, **By rule**, **Confirmed**, **Pending**, **Needs review**, **Uncategorized** |
| Chip — sort | Sorted | **Custom sort** |
| Empty filter state | No transactions match these filters. Try clearing search or filters. | **No transactions match.** |
| One-page table footer right hint | Use Categorize / edit to change a category. Original narrations and amounts never change. | **—** (remove; footer keeps "28 transactions") |
| Search no-result etc. | unchanged structurally | — |

### 3.5 Upload Statement — `js/uploadView.js`, `css/dashboard.css`

#### Landing, steps, notes, parsing

| Where | Current | New copy |
| --- | --- | --- |
| Page intro | Add a monthly bank statement. FinLens extracts every transaction, lets you check the result, flags duplicates, then categorizes what it can — and asks you about the rest. | **Import a statement. Check the preview, then categorize.** |
| Dropzone heading | Drop your bank statement here | **Drop your statement here** |
| Dropzone paragraph | or click to browse. The file is read on this device. Imported data is stored in your local MySQL database through the local Node server — nothing leaves this computer. | **or click to browse. Processed on this computer.** |
| Format pills | PDF / CSV / XLS / XLSX / up to 25 MB | unchanged |
| Step 1 title / text | Upload / Choose a statement for one month. One statement = one report month. | **Upload** / **One statement per month.** |
| Step 2 title / text | Preview & verify / Check dates, amounts, balances, duplicates and metadata before importing. | **Preview** / **Check rows, balances and duplicates.** |
| Step 3 title / text | Categorize together / Confident matches are automatic. Unclear transfers wait for your confirmation. | **Categorize** / **Confirm unclear transfers.** |
| Step 4 title / text | Review & export / Explore the dashboard, reconcile totals and download the final PDF report. | **Export** / **Download the PDF report.** |
| Notes card title | What to expect from each format | **Format notes** |
| Notes card subtitle | Extraction is built to fail clearly rather than guess. | **When unsure, FinLens stops instead of guessing.** |
| CSV & Excel note | Most reliable. Column headings such as Date, Narration/Particulars, Debit/Withdrawal, Credit/Deposit, Balance and Reference are detected automatically across bank layouts and delimiters. | **CSV & Excel** — Most reliable. Column headings are detected automatically. |
| Text PDFs note | Text-based PDFs / Read using text positions. Column-header statements are preferred; a date-first fallback is used with a warning. Always verify every row in the preview. | **Text PDFs** — Supports common column layouts. Always check the preview. |
| Scanned PDFs note | Scanned PDFs / Image-only or scanned statements have no text layer. OCR is not included, so FinLens will stop and ask you to export CSV/Excel from your bank instead. | **Scanned PDFs** — Not supported (no OCR). Export CSV or Excel instead. |
| Parsing title | Reading file… | **Reading file…** (unchanged) |
| Parsing text | Extracting text and rows on this device, then checking for duplicates. This can take a few seconds for PDFs. | **Extracting transactions and checking duplicates…** |

#### Error panel and PDF password

| Where | Current | New copy |
| --- | --- | --- |
| Generic error heading | Could not read this statement reliably | **Couldn't read this statement** |
| Generic error body | {parser message} Nothing was imported and your existing data was not changed. | **{parser message}** plus one small line **No data was changed.** (avoid repeating "nothing was imported" when the parser message already says it; the fixed line remains) |
| Password-required heading | This PDF needs a password | unchanged |
| Password-incorrect heading | Could not unlock this PDF | unchanged |
| Password form note | Entered only on this page and used only to unlock this PDF in memory. It is never saved to the database, browser storage, backups or logs. | **Used only to unlock this PDF. Never saved to the database, browser or logs.** |
| Password placeholder | Enter statement PDF password | **PDF password** (label already says it; placeholder can be "Enter password") → use **Enter password** |
| Section labels | What happened / What you can do | **Details** / **Try this** |
| Buttons | Choose another file / Check date-order setting | **Choose another file** / **Date settings** |

#### Preview

| Where | Current | New copy |
| --- | --- | --- |
| File meta | 63.1 KB · pdf/sbi-summary-v1 · 6 page(s) · extracted 56 transactions | **63.1 KB · PDF · 6 pages** (parser id removed from visible line; kept in `title` if desired) |
| File badge | Preview · not imported yet | **Preview** |
| File button | Choose another file | **Change file** |
| Stat chips | Extracted 56 / Included to import 56 / Included debits … / Included credits … / Duplicate rows N / Rows skipped N | **Extracted 56** / **Selected 56** / **Selected debits …** / **Selected credits …** / **Duplicates N** / **Skipped N** |
| Multi-month warning | This statement period spans more than one month. FinLens treats the whole file as one statement for the report month you choose below. For month-by-month reports, upload one monthly statement per file. | **This period spans multiple months. All rows go into the report month you choose.** |
| Duplicate banner | N row(s) may duplicate an existing transaction or another row in this file. Strong duplicates (same reference or running balance) are excluded by default. Possible duplicates without a confirming reference/balance are kept and flagged for review. Use the Include checkboxes to override; your choice is reflected in the import count. | **N duplicate rows found. Strong matches (same reference or balance) are unticked; possible duplicates stay ticked for review. Use Include to override.** |
| Metadata subtitle | Check these before importing. The report month decides which month this statement belongs to and can be changed here. Editing a balance marks it as Manual. Balances are in rupees. | **Check the details. Editing a balance marks it Manual.** |
| Month hint | All 56 extracted transactions will be assigned to this month as one statement. | **All 56 transactions go into this month.** |
| Section head | Extracted transactions + long helper + "56 rows" badge | **Extracted transactions** + **Check rows before importing. Nothing is saved yet.** (remove "56 rows" badge; Extracted chip already shows it) |
| Row status badge — new | New | unchanged |
| Row status badge — strong excluded | Duplicate — excluded | **Duplicate · excluded** |
| Row status badge — strong included | Duplicate — included by override | **Duplicate · included** |
| Row status badge — weak kept | Possible duplicate — kept for review | **Possible duplicate** |
| Row status badge — weak excluded | Possible duplicate — excluded | **Possible duplicate · excluded** |
| Row reason line under description | Full duplicate reason text shown under every duplicate row | **—** visually removed; full reason moves to the badge `title` and checkbox `title` (existing) |
| Preview footer left | All extracted rows are selected for import. / N of M rows selected for import. | **All rows selected.** / **N of M rows selected.** |
| Preview footer right | Included strong duplicate(s): N override(s) will be recorded in the audit trail. / Nothing is saved until you click Import. | **N strong duplicate(s) included by override.** / **Nothing is saved yet.** |
| Sticky action info | Importing 56 transactions into December 2025 · after import, unclear transfers will ask for your confirmation. | **56 transactions into December 2025** |
| Import button | Import 56 transactions | unchanged |
| Import toast | Imported 56 transactions for December 2025. 31 need your confirmation on the dashboard. / All transactions were categorized automatically. | **Imported 56 transactions · 31 to confirm** / **Imported 56 transactions** |

### 3.6 Categories & Rules — `js/categoriesView.js`, `js/categorization/rules.js`

| Where | Current | New copy |
| --- | --- | --- |
| Page intro | FinLens starts with a complete set of built-in categories and cue rules. Add your own categories, and save rules so next month's statements are categorized your way. Your rules always run before built-in cues. | **Manage categories and rules for automatic sorting.** |
| Categories section subtitle | 26 assignable categories · 0 custom. Built-in categories are read-only; custom categories can be renamed, recolored or deleted. | **26 categories · built-in categories are read-only.** |
| Category descriptions (cards) — `rules.js` | Full sentences (e.g. "Grocery stores, supermarkets, quick-commerce groceries, dairy and produce.") | Short phrases (below) |
| Category usage | All time 7 txns / Dec 2025 ₹6,540.00 | **7 txns total** / **Dec 2025 ₹6,540.00** |
| Saved rules subtitle | 0 rules · applied to future statements and, when you choose, to unresolved transactions now. | **0 rules · run before built-in rules.** |
| Saved rules empty state | No saved rules yet. Confirm a pending transaction and tick “Remember this choice” to create one, or add a rule here. | **No saved rules yet. Confirm a pending transaction to create one.** |
| Built-in `<summary>` | Built-in rule reference (read-only) · 21 rule groups | **Built-in rules · 21** |
| Built-in info callout | How to read this: a built-in rule only applies in its listed direction. Your saved rules run first. Unclear transfer-like narrations are never auto-assigned — they are sent to you for confirmation. No individual person's name is hardcoded. | **Saved rules run first. Unclear transfers are never auto-assigned.** |
| Category modal subtitle | Custom categories work in rules and reports exactly like built-in ones. | **Available in rules and reports.** |
| Category name hint | Choose a clear name. Duplicate names are not allowed. | **Names must be unique.** |
| Type hints `KIND_HELP` | Long sentences (e.g. "Kept in Total Credits/Debits but excluded from income and expenses (for example, transfers between your own accounts).") | **Counts as spending.** / **Counts as income.** / **Not income or spending.** (+ **Type can't be changed later.** when editing) |
| Category modal save toast | Category updated. / Custom category “X” added. | **Category updated** / **Category added** |
| Delete category modal subtitle | This cannot be undone. Transactions and narrations themselves are not deleted — only their category assignment. | **Transactions are kept and become Uncategorized.** |
| Delete category warning | N transactions currently use this category. They will become Uncategorized and the final report will be blocked until they are categorized again. M saved rules targeting this category will also be deleted. | **N transactions will become Uncategorized.** **M rules will be deleted.** (only the parts that apply) |
| Delete toast | Category deleted. N transaction(s) now need a category. | **Category deleted · N to review** (or **Category deleted**) |
| Rule modal subtitle | Rules run on future imports first, before built-in cues. | **Runs before built-in rules.** |
| Rule pattern label / hint | If the transaction description… / Matched against the original narration. Contains / starts with / equals ignore case, punctuation and spacing; regex is tested directly on the narration. | **When description matches** / **Matches the original narration. “Contains”, “Equals” and “Starts with” ignore case and punctuation.** |
| Rule direction hint | “Any” still applies only when the chosen category fits the transaction direction. | **“Any” only applies where the category fits.** |
| Rule category label | Then assign category | **Assign category** |
| Apply-now checkbox | Apply to matching unresolved transactions now + "Changes transactions that are still pending/unresolved across all months. Already-categorized transactions, including ones you confirmed, are never changed." | **Apply to other pending matches now** + **Only unresolved transactions change.** |
| Rule info callout | Saved rules run before built-in rules and are checked newest first. A rule targets one category; create one rule per category you want to remember. | **Rules run newest first and target one category each.** |
| Rule save toast | Rule saved. Applied to 2 pending transactions. / It will apply to future matching transactions. / Rule updated. … | **Rule saved · 2 pending updated** / **Rule saved** / **Rule updated · 2 pending updated** / **Rule updated** |
| Delete rule subtitle | Transactions it already categorized stay as they are; future imports will no longer use the rule. | **Existing categories stay as they are.** |
| Delete toast | Rule deleted. | **Rule deleted** |

**Short category descriptions (`js/categorization/rules.js`, used on cards only):**

| Category | New description |
| --- | --- |
| Groceries | Supermarkets & quick commerce |
| Family | Support for family |
| Food & Dining | Restaurants & food delivery |
| Rent | House rent |
| Tiffin | Tiffin & mess services |
| Travel | Trains, flights, fuel & stays |
| Uber / Rapido | Uber & Rapido rides |
| Shopping | Online & retail shopping |
| Entertainment | Movies, events & games |
| Bills & Utilities | Utilities, broadband & insurance |
| Mobile Recharge | Mobile plans & recharge |
| Healthcare | Pharmacy & medical care |
| Personal Care | Salon, beauty & fitness |
| Education | Fees & courses |
| Subscriptions | Streaming & software plans |
| ATM Withdrawals | Cash withdrawals |
| Personal Transfers | Money sent to people |
| Other Expenses | Miscellaneous spending |
| Salary | Salary & wages |
| Freelance / Other Income | Freelance & side income |
| Bank Interest | Interest credited by the bank |
| Other Credits | Other income you confirm |
| Refunds | Money back — not income |
| Reimbursements | Expense claims — not income |
| Personal Transfers Received | Money from people — not income |
| Transfer Between Own Accounts | Your own-account transfers |
| Uncategorized | System status (not assignable) |

### 3.7 Edit / Categorize dialog (incl. quick picks) — `js/app.js#openEditCategoryModal`

| Where | Current | New copy |
| --- | --- | --- |
| Modal subtitle (editing existing) | Changing the category marks it as confirmed by you. Amounts and narration are never modified. | **Marks this category as confirmed by you.** |
| Modal subtitle (pending) | Confirm the right category. Unclear transfers are never auto-assigned. | **Pick a category. Unclear transfers are never auto-assigned.** |
| Suggestion callout | Suggested category: Personal Transfers — not applied. Nothing has been assigned to this debit. Choose the category you want below; the suggested one is only a hint. | **Suggestion only: Personal Transfers.** Nothing is assigned until you save. |
| Unknown callout | FinLens could not reliably identify a category from this narration, so it did not guess. Choose the category you want below. | **No category matched this narration. Choose one below.** |
| Quick pick helper | Quick pick — selects the category below; Save category confirms it | **Quick pick** (the buttons + Save button make the flow clear; accessible `aria-label` keeps "Quick category picks") |
| Quick pick buttons | Uber / Rapido, Food & Dining, Family, … | unchanged labels |
| Field label | Category for this transaction | **Category** |
| Field hint | Only categories valid for debit transactions are listed. The original narration, amount, balance and date never change. | **Debit categories only. Original details never change.** (Credit variant: **Credit categories only.**) |
| Remember checkbox | Remember this choice as a rule for future statements | **Remember as a rule** |
| Remember helper | Creates a saved rule using a keyword from this narration. You can edit the keyword and match type before saving. | **Uses a keyword from this narration. Edit it below.** |
| Rule builder title | Saved rule preview | **Rule preview** |
| Rule pattern label | If description contains / matches | **When description matches** |
| Apply-now helper | Only unresolved transactions are changed across all months. Auto-categorized and previously confirmed transactions are untouched. | **Only unresolved transactions change.** |
| Rule preview messages | Choose a category above to validate the rule. / Pattern X → Y. Matches N other pending transactions right now. / … No other pending transactions match right now; the rule will apply to future imports. | **Choose a category first.** / **X → Y · N other pending match(es).** / **X → Y · no other pending matches.** |
| Save toast | Category saved as “Family”. Rule saved and applied to 2 other pending transactions. / Rule saved for future matching transactions. | **Saved as Family · rule added · 2 pending updated** / **Saved as Family · rule added** / **Saved as Family** |
| Buttons | Cancel / Save category | unchanged |

### 3.8 Monthly Reports — `js/dashboard.js#renderReports`

| Where | Current | New copy |
| --- | --- | --- |
| Page intro | Income, expenses, Rent, Tiffin, savings and category trends across your imported months. Each month is calculated only from its own statements. | **Income, spending and savings by month.** |
| Button `#reports-upload` | Add another month | **Add month** |
| KPI — months note | Oct 2025 – Dec 2025 · never mixed within a month | **Oct 2025 – Dec 2025** |
| KPI — avg expenses note | Total Expenses ÷ 3 months | **Per month** |
| KPI — avg net note | Total credits − total debits per month | **Credits − debits** |
| KPI — rent+tiffin note | Rent ₹54,000.00 · Tiffin ₹9,000.00 | unchanged |
| Chart 1 title/sub/hint | Monthly Income vs Expenses / Income (not all credits) against Total Expenses, with Refunds shown separately. / Click a month to open it | **Income vs Expenses** / **Income, expenses and refunds by month.** / **—** (title on canvas) |
| Chart 2 title/sub/hint | Net Cash Flow / Savings / Total Credits − Total Debits for each month. Green means money came in net. / Click a month to open it | **Net Cash Flow** / **Credits − debits per month.** / **—** |
| Chart 3 title/sub/hint | Rent vs Tiffin / Dedicated housing and tiffin costs, side by side across months. / Click a month to open it | **Rent vs Tiffin** / **Monthly totals.** / **—** |
| Snapshot title/sub | Spending Trend Snapshot / Month-over-month movement in Total Expenses and Net Cash Flow. | **At a Glance** / **—** |
| Snapshot bottom note | Values come only from statements assigned to each month. Internal transfers affect net cash flow but not income or expenses. | **—** (remove) |
| Snapshot rows | December 2025 — Net +₹52,844.00 | unchanged values; label can stay "Net +₹…" |
| Trends title/sub/hint | Category-wise Spending Trends / Stacked monthly expenses by category (including Rent and Tiffin). Click a segment to see its transactions. / Click a segment | **Spending by Category** / **Stacked monthly totals. Click a segment for details.** / **—** |
| Month-over-month card subtitle | Absolute changes and percentages are against the previous imported month. "—" means there is no prior-month base. | **Change vs the previous month. “—” means no prior month.** |
| Category table subtitle | Each cell is the amount spent in that category during that month, from that month's statements only. | **Spending per category, by month.** |
| One-month callout | Only one month is imported so far. Month-over-month changes and trends will fill in as you add more monthly statements. You can switch months any time from the top bar without re-uploading. | **Add a second month to unlock comparisons.** |
| Empty state | No months to compare yet / Import at least one bank statement to see your monthly report. Add a second month to unlock month-over-month comparisons and spending trends. | **No months to compare yet** / **Import a statement to start tracking months.** (buttons unchanged) |

### 3.9 Settings — `js/app.js#renderSettings`

| Where | Current | New copy |
| --- | --- | --- |
| Page intro | Appearance, statement management, backup and privacy. Data is stored in a local MySQL database through the local Node server — nothing leaves this computer. | **Appearance, data and storage.** |
| Appearance subtitle | Theme and how ambiguous numeric dates are read on future uploads. | **Theme and date handling.** |
| Theme cards | Follow your device appearance / Bright surfaces for daytime / Low-light, easy on the eyes | **Match your device** / **Bright** / **Dim** |
| Date order label | Date order for ambiguous dates | **Date order** |
| Date hint | Only affects numeric dates where day and month could swap, like 01/02/2025. Dates with month names, ISO dates and existing statements are unchanged. | **For numeric dates like 01/02/2025.** |
| Date cards | Default for Indian bank statements / For US-style statements | **DD/MM/YYYY · most statements** / **MM/DD/YYYY · US style** |
| "Theme choice" row | Theme choice / Saved in the local MySQL database with your other settings. / Current: System | **—** (remove entire row; duplicates theme radios) |
| Storage card title | Local MySQL data & backup | **Storage & backup** |
| Storage card subtitle | Stored in a local MySQL database through the local Node server. Nothing leaves this computer. | **Saved in local MySQL. Nothing leaves this computer.** |
| Storage summary line | 3 statement(s) · 0 rule(s) · 0 custom categories. All data lives in the local MySQL database; export a backup before importing many months. | **3 statements · 0 rules · 0 custom categories** |
| Button | Export JSON backup | **Export backup** |
| Backup callout | Backups are not encrypted. A JSON backup contains every transaction narration and amount. Store it somewhere private. Importing a backup replaces the data in the local MySQL database after confirmation. | **Backups aren't encrypted and include every transaction. Keep them private.** |
| Danger zone | Remove all statements, custom categories, rules and settings from the local MySQL database. | **Delete all statements, categories, rules and settings.** |
| About — Processing | In your browser, saved to local MySQL through the local Node server | **Browser + local server** |
| About — Network | Local server only (127.0.0.1) — nothing leaves this computer | **Local only (127.0.0.1)** |
| About — Storage / Version | Storage · MySQL database … (schema v1) / Version · FinLens 1.0 | unchanged |
| Definitions title | How FinLens defines your totals | **How totals work** |
| Definitions subtitle | These definitions keep Total Credits different from income and Total Debits different from expenses. | **What counts as income, spending and transfers.** |
| Definition — Income | Total Income = Salary + Freelance / Other Income + Bank Interest + Other Credits. Refunds, reimbursements, personal transfers received and internal transfers are credits, but not income. | **Total Income** = Salary + Freelance / Other Income + Bank Interest + Other Credits. |
| Definition — Expenses | Total Expenses = all non-transfer debits, including Rent, Tiffin and any pending debits. Other Expenses = Total Expenses − Rent − Tiffin, so Rent and Tiffin are never double-counted. | **Total Expenses** = all non-transfer debits, including Rent and Tiffin. **Other Expenses** = Total Expenses − Rent − Tiffin. |
| Definition — Cash flow | Net Cash Flow = Total Credits − Total Debits. Net Spending = Total Expenses − Refunds − Reimbursements. Internal transfers stay in Total Credits/Debits (so reconciliation holds) but are excluded from income and expenses. | **Net Cash Flow** = Total Credits − Total Debits. **Net Spending** = Total Expenses − Refunds − Reimbursements. |
| Definition — Accuracy / group 4 | Accuracy rules — Opening + Credits − Debits is compared with the closing balance in the statement. Differences are shown, never forced. Pending clarifications block the final PDF until you confirm them. | **Not income** — Refunds, reimbursements, transfers received and own-account transfers never count as income. Pending items block the PDF. |
| Statements card subtitle | 3 statements stored across 3 months. Deleting a statement removes its transactions but keeps your categories and rules. | **Deleting a statement also deletes its transactions. Categories and rules stay.** |

### 3.10 Confirmation dialogs and connection states — `js/app.js`

| Where | Current | New copy |
| --- | --- | --- |
| Sample replace title / confirm | Replace current data with sample data? / Replace with sample data | **Replace data with sample data?** / **Use sample data** |
| Sample replace message | Long paragraph quoting counts + backup advice | **Replaces your N statements, R rules and C custom categories with three demo months (Oct–Dec 2025).** |
| Delete statement title / message / confirm | Delete this statement? / The statement and all N of its transactions will be removed from FinLens. Saved rules and custom categories are not deleted. This cannot be undone. If this is the only statement in December 2025, that month disappears from the selector. / Delete statement | **Delete this statement?** / **Removes the statement and its N transactions. Categories and rules stay.** / **Delete statement** |
| Clear data title / subtitle | Clear all FinLens data? / Statements, transactions, categories, rules and settings stored in the local MySQL database will be removed. | **Clear all data?** / **Removes everything from MySQL. This cannot be undone.** |
| Clear data callout | This cannot be undone. Export a JSON backup first if you may need this data later. The page reloads as a fresh workspace after clearing. | **Export a backup first if you might need this data.** |
| Backup import title / confirm | Import backup and replace current data? / Replace with backup | **Replace data with this backup?** / **Use this backup** |
| Connection error heading/body | (current long connection panel copy) | Heading **Can't reach the local server**; body: **Start FinLens with `npm start`, then retry.** (keep technical detail small/secondary and the Retry button) |

## 4. Implementation plan (after approval)

1. **Copy first, no behavior changes** — edit strings in this order:
   - `index.html` (sidebar privacy, nav labels)
   - `js/app.js` (VIEW_META, toasts, edit modal, settings renderer, confirm dialogs, connection panels, clear/delete/import dialogs)
   - `js/dashboard.js` (onboarding, dashboard, charts labels/tooltips/empty states, drill subtitles, reports)
   - `js/transactions.js` (page intro, toolbar options, sort labels, chips, meta, footer, empty)
   - `js/uploadView.js` (landing, steps, notes, parsing, error/password, preview, duplicate banner/badges)
   - `js/categoriesView.js` (page/sections/rules/built-in copy, modals, toasts, KIND_HELP)
   - `js/categorization/rules.js` (short category `description` values only; no id/name/kind/keyword changes)
   - small CSS: chart canvas cursor pointer, modal checkbox helper spacing if needed, topbar title alignment with subtitle removed. No layout redesign.
2. **UI-only display mapping** — pending bucket label "Pending" in dashboard chart/breakdown/drill displays; income summary hides zero-count rows except Total Income/Total Credits; dim sum? no. All finance functions, totals and PDF/Excel exports stay untouched.
3. **Accessibility kept or improved** — removed visible hints move to `title`/`aria-label`; removed DR/CR text gets `sr-only`; shortened button text keeps clear labels; quick-pick roles/aria remain.
4. **Test updates (expected, not weakening)** — copy assertions only:
   - `tests/e2e/scenarios-core.mjs`: E2E-01/02 (ready chip "3 to confirm", rent/Tiffin note/title, pending panel headings/suggested chip, breakdown title, income note, chart subtitles), E2E-04/05/07 (modal subtitles/labels, rule preview/toast), E2E-06 (category modal copy), E2E-08 (placeholder/status/sort/chip labels).
   - `tests/e2e/scenarios-upload.mjs`: E2E-09/10/11/12/14 (dropzone heading, preview copy/badges/banner, PDF disabled title, toasts), E2E-21 (password helper/placeholder).
   - `tests/e2e/scenarios-misc.mjs`: E2E-13 (reports titles), E2E-16/17 (settings copy, clear dialog), E2E-19 (connection heading), E2E-20 guard unchanged.
   - Re-verify no unit tests depend on changed strings (category descriptions, UI copy); parser/finance/duplicate messages untouched, so core suite should stay at 95 and DB suite at 23.
5. **Verification** — run `npm run test:all` (core, MySQL backend, E2E); capture fresh screenshots of onboarding, upload landing, dashboard (light + dark), edit modal, categories, reports, settings, mobile; inspect word counts/visual density; ensure the running app on 4173 serves updated files on refresh.
6. **Docs** — update `06-ui-ux-plan.md` (copy/behavior, zero-row hiding, UI pending label), `07-test-plan.md` (affected E2E wording), `09-change-log.md`, `10-test-results.md`, `11-final-report.md`; no issue-log entry unless a defect is found.

## 5. Success check

- Dashboard helper text drops from ~420 words to about **~190–220** without losing a single number, status, or accuracy caveat (definitions move to short stat help + Settings).
- Onboarding ~110 → **~45 words**; upload landing ~170 → **~75 words**.
- Categories cards show one short phrase instead of a sentence; rules/modals/callouts no longer repeat their own labels.
- Reports and Settings each lose their repeated formula/long paragraphs while keeping every required definition somewhere obvious.
- All financial labels and disclaimers that prevent misreading (income vs credits, expenses vs debits, refunds not income, suggestions not applied, pending blocks PDF, reconciliation never forced) remain visible in concise form.
- Final test run remains **139 passed, 0 failed** (counts may change only if scenarios are added; existing 21 scenarios stay).

## 6. Implementation record (2027-01-01)

**Outcome:** Approved and fully implemented as specified. No financial, parser, persistence or reconciliation logic changed. No new defects were found; the only test failures were intentional copy assertions in the E2E suite, which were updated to the new copy without weakening any functional assertion.

### Files changed

- `index.html`: sidebar privacy card ("Local only" / "Data stays in MySQL on this computer."), nav labels "Upload" and "Reports".
- `js/app.js`: VIEW_META subtitles removed; export/sample/backup/theme/date/statement/clear toasts shortened; edit-category modal copy (suggestion-only callout, unknown callout, quick-pick label, field hint, Remember helper, Rule preview labels, preview strings, save toast; modal title for editing existing transaction is now "Edit category"); Settings view rebuilt with shorter Appearance / Storage & backup / How totals work / Statements copy (removed redundant Theme choice row); confirmation dialogs for sample replace, statement delete, clear data and backup import shortened; connection states shortened ("Connecting...", "Can't reach the local server", "Retry").
- `js/dashboard.js`: onboarding rewritten (eyebrow removed, shorter headline/paragraph/features/note); dashboard hero eyebrow removed, compressed same-month period ("01-31 Dec 2025"), "N to confirm" chip, shorter PDF title, "Export" menu, concise reconciliation banner, short stat-card help, conditional stat strip (own-account transfers only when non-zero; internal-transfer duplicate removed), pending panel ("N to confirm", "Personal transfers"/"Uncategorized" groups, suggested chip without repeated "not applied", removed per-row "Pending confirmation" and visible DR/CR), chart hints removed and moved to canvas `title`, chart subtitles trimmed/titles updated ("Debits vs Credits"), UI display of pending bucket as "Pending" in charts/breakdowns/drill-downs, short spotlight cards ("Rent"/"Tiffin", short note), compact Other Expenses / Income & Refunds cards (zero-count income rows hidden, long footer notes removed/shortened), Recent/History titles, shortened drill subtitles; Monthly Reports page, KPIs, charts, one-month callout, table subtitles shortened and snapshot note removed.
- `js/transactions.js`: page intros shortened; search placeholder "Search transactions"; pending category option hourglass removed; status options Auto / By rule / Confirmed; sort options shortened; meta "Showing X of Y"; chips Debits/Credits and un-prefixed statuses; "Custom sort"; empty filter "No transactions match."; per-page footer hint removed.
- `js/uploadView.js`: page intro, dropzone, steps, Format notes, parsing text, error panel heading/labels/buttons, duplicate banner, preview file meta (format + pages instead of parser id/sheet/extracted count), badge "Preview", "Change file", stat chips "Selected ..." , metadata hint, section helper, duplicate badges shortened with full reason now in `title`, visible duplicate reason lines removed, preview footer/sticky action copy, import toast, password helper/placeholder.
- `js/categoriesView.js`: page/section/built-in copy, rules empty state, category usage ("N txns total"), modal hints/subtitles/toasts, delete-category warning and subtitle, rule modal labels/hints/apply-now copy/info callout, rule toasts, delete-rule subtitle; MATCH_LABEL now Contains / Equals / Starts with / Regular expression.
- `js/categorization/rules.js`: 27 category descriptions replaced with short phrases (only `description`; ids, names, kinds, colors, orders and all cue keywords unchanged).
- `css/dashboard.css`: pointer cursor on chart canvases.
- `tests/e2e/scenarios-core.mjs`, `tests/e2e/scenarios-upload.mjs`, `tests/e2e/scenarios-misc.mjs`: copy expectations updated to the approved wording; new negative assertions confirm removed verbose copy is gone and tooltips preserve hidden detail (e.g., duplicate reason, "Suggestion only - not applied"). Functional assertions (totals, state, status, gating, persistence, privacy) unchanged.
- Docs `06`, `07`, `09`, `10`, `11`, `README.md` updated for this pass (dated note).

### Measured copy reduction (live app innerText word counts, sample December 2025)

These counts include table rows, select options and chart/menu data present in the DOM, so they understate the reduction in explanatory prose.

| Surface | Before | After | Change |
| --- | --- | --- | --- |
| Onboarding | 145 | 68 | -53% |
| Upload landing | 220 | 94 | -57% |
| Dashboard (hero through complete history) | 950 | 650 | -32% |
| Transactions view | 493 | 454 | -8% (mostly table data + option lists) |
| Categories & Rules | 608 | 430 | -29% |
| Monthly Reports | 404 | 273 | -32% |
| Settings | 491 | 282 | -43% |
| Edit/Categorize dialog | 252 | 174 | -31% |

### Verification

- `npm run test:e2e`: 21 passed, 0 failed, 0 skipped (after updating copy-sensitive assertions; E2E-05 still covers quick picks and credit-only picks).
- `npm test`: 95 passed, 0 failed, 0 skipped.
- `npm run test:all`: see 10-test-results.md for the final consolidated run.
- Fresh screenshots captured for onboarding (light), upload landing, dashboard (full page), transactions, categories, reports, settings and edit modal; visual review confirmed the lower text density, intact layouts, hidden verbose labels and readable hierarchy. No console/page errors.
- Live app at http://127.0.0.1:4173 serves the updated static files; refresh to see the new copy.

### Notes / small deviations from the deck

- Edit-existing modal title was shortened to "Edit category" (deck table listed titles under "Modal titles/subtitles"; pending title remains "Categorize transaction").
- Income & Refunds zero-count rows are hidden; Total Income and Total Credits always render. Internal finance rows/labels are unchanged (UI-only filtering/display).
- Pending bucket is shown as "Pending" in dashboard charts/breakdowns/drill-downs/table views; the stored bucket name and PDF/Excel wording remain "Pending clarification" for backward compatibility.
- `<small>` helper markup inside checkbox labels (Remember / Apply now) now matches the CSS and renders helper text on its own line; this also fixed cramped helper text observed in the modal.
- Backup and clear copy was shortened, removing explicit "local MySQL database" wording from confirmation dialogs; Settings still shows MySQL engine/database/server explicitly, and E2E assertions were updated accordingly.
