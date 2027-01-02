# FinLens Feature Audit — Personal Finance Platform Enhancement

Date: 2026-01-01
Scope: Audit only (no feature code changed). Input: 12 requested enhancement areas.
Current baseline: React 18 + Vite UI, AG Grid, Chart.js, core UMD finance/parser/categorization modules, local Node + MySQL, multi-user auth/admin, 125 core + 35 DB + 28 React E2E tests passing (188 total).

## 1. Existing platform capabilities (reuse, do not rebuild)

| Area | Already implemented |
| --- | --- |
| Accounts & isolation | `users`, `user_sessions`, `user_settings`, nullable `user_id` scoping; role `user` vs `admin`; admin blocked from `/api/state`; scrypt passwords; HttpOnly sessions; first-admin setup; admin user CRUD; existing data reserved for `dahiyaprateek27@gmail.com` |
| Import & extraction | CSV/XLS/XLSX and text PDF parsing (common column layouts + SBI Statement Summary), PDF passwords, preview/metadata editing, duplicate detection/override, fail-closed typed errors, no OCR |
| Core finance | Integer-paise monthly/selection summaries (`summarizeMonth`, `summarizeSelection`), reconciliation, income/expense/refund/reimbursement/transfer classification, pending clarifications, `computeMonthlyTrends`, `categoryUsage`, `momChange`, duplicate matching (`js/finance/*`) |
| Categorization | Built-in categories + keyword rules, custom categories, saved rules CRUD, direction rules, quick picks, apply-now, suggestion-only for unclear transfers, manual recategorization (`js/categorization/*`) |
| Narration intelligence | `js/description.js` simplified display/channel extraction (merchant-like names, UPI/NEFT/POS/ATM channels), original narration preserved; Original narration modal/copy |
| Reporting/UI | Dashboard stats/charts/drill modals/Other Expenses/Recent/Complete History, Monthly Reports (MoM table, trends, stacked category chart), Transactions AG Grid (sort/filter/pagination/column filters/density), Categories, Upload, Settings, light/dark, responsive; CSV/Excel exports, single + integrated combined multi-month PDF |
| Persistence | Per-user normalized MySQL state (`statements`, `transactions`, `custom_categories`, `rules`, `user_settings`), additive schema migrations, user-scoped `/api/state`, JSON backup/import, test reset hooks only on test DBs |
| UX/testing | Modern UI refresh, profile menu, admin user management, UX review fixes, 188 tests (core/DB/E2E), `BACKLOG.md`, per-directory `CONTEXT.md` |

## 2. Feature-by-feature status vs request

Status legend: **Done** = fully present; **Partial** = building blocks exist, requested feature not complete; **Missing** = no implementation.

### 1. Spending Insights — **Partial**
- **Exists:** Reports has month-over-month comparison (expense/net deltas), category trend chart/table, average monthly expenses/net cash flow; Dashboard/Reports compute income, expenses, refunds, net cash flow, category buckets; parity tests cover exact paise.
- **Missing:** Deterministic insight engine (month-over-month comparisons as plain-language insights), unusual spending detection (z-score/threshold vs baseline), category trend callouts, actionable recommendations, severities, manual dismiss/settings, dedicated Insights UI. No insight data model/overrides.

### 2. Recurring Payments — **Missing**
- **Exists:** `subscriptions` built-in category/rules; rent/tiffin categories; dates/references on transactions; simplified merchant/channel display can aid grouping.
- **Missing:** Detection algorithm (same merchant/amount cadence, monthly/weekly/yearly frequency), recurring payment model (frequency, expected amount, next due date, confidence, active/paused), manual edit/confirm/override, upcoming payments UI/notifications. No tables/state fields or UI.

### 3. Budget Management — **Missing**
- **Exists:** Category taxonomy/kinds; paise summaries per category/month (`categoryUsage`, expense breakdown); progress-bar visual pattern from Other Expenses breakdown; select months UI.
- **Missing:** Budget entities (monthly category budgets + overall limit), budget vs actual calculations, rollover/unique per user/month/category, 70%/90%/100% alert state + UI, edit/copy budgets, alerts surface. No schema/validation/backups/UI.

### 4. Expense Calendar — **Missing**
- **Exists:** ISO dates/date formatting (`js/utils.js`), transaction date filters, daily/period transaction data in state.
- **Missing:** Calendar view (month grid/week start), daily spending totals, spending heatmap, click day → filtered transactions/drill modal, mobile calendar UX. No view/components/tests.

### 5. Merchant Analytics — **Missing** (basic primitives only)
- **Exists:** `FinLens.description.simplify` yields merchant-like display name + channel; categories/rules; transaction amounts/frequency data.
- **Missing:** Merchant identity/aggregation (canonical merchant key/alias, optional manual rename/merge), merchant-wise spend totals/counts/average, historical comparisons/trends, top merchants UI, link merchants to transactions/categories. No merchant model/analytics module/view.

### 6. Transaction Intelligence — **Partial**
- **Exists:** Internal transfer detection/category (`internal-transfer`) + personal transfer pending confirmation/rules; refunds category/rules; `atm-withdrawals` category (cash withdrawals); duplicate detection; manual categorization, rules, narration viewer; transaction grid filters.
- **Missing:** Refund matching (credit paired with original debit, partial/full, manual confirm/override), split transactions (multi-category allocation without breaking reconciliation/totals), custom tags, per-transaction notes, dedicated cash-withdrawal tracking, audit/override for automated matches. No transaction metadata/split schema or UI.

### 7. Financial Health — **Partial**
- **Exists:** Income/expense/refund/net cash flow/net spending calculations per month and selection; annual/period aggregations possible via `computeMonthlyTrends`; Reports KPIs/averages; exact paise math.
- **Missing:** Explicit savings rate, net savings, income stability metric, monthly expenditure health scoring, manually managed net worth (accounts/assets/liabilities snapshots + history), health dashboard/trends. No net-worth schema/UI.

### 8. Financial Goals — **Missing**
- **Exists:** Per-user persistence/settings infrastructure, modal/form patterns, paise formatting/progress UI patterns.
- **Missing:** Goal entities (name, target paise, target date, linked account/category optional, contributions/manual progress), progress calculation, status/archiving, over-contribution handling, goals UI and persistence. No schema/validation/UI.

### 9. Expense Prediction — **Missing**
- **Exists:** Monthly and category totals/trends (`computeMonthlyTrends`, categoryUsage, `summarizeSelection`); deterministic core math conventions.
- **Missing:** Forecast model (e.g., trailing average / weighted trend / current-month run-rate blend), monthly total + category-wise predictions, confidence/range, handling sparse history, prediction UI + tests. No module/UI.

### 10. What-if Simulator — **Missing**
- **Exists:** Finance summary engine and category buckets; expense/income classification; currency/paise utilities.
- **Missing:** Simulator inputs (hypothetical income change, category/expense cuts/additions, one-off or monthly), deterministic scenario calculator, potential monthly/annual savings, comparison vs baseline, save/reset scenarios UI. No module/UI.

### 11. Advanced Visualizations — **Partial**
- **Exists:** Chart.js bar, doughnut, line, stacked category bar charts with gradients, theme tokens, drill modals, dark/light charts; Dashboard + Reports + cash flow/debits credits/category charts.
- **Missing:** Money-flow diagram (income → categories/savings/transfers flow), expense treemap, calendar/daily spending heatmap, weekday vs weekend comparison, financial timeline/timeline events. No chart components/views beyond existing basic charts.

### 12. Annual Financial Wrapped — **Missing**
- **Exists:** Per-month/per-selection totals, category/merchant-like narration data, transactions, months/years; PDF/export styling/helpers.
- **Missing:** Year aggregation module (total income/expenses/savings, biggest purchases, top merchants/categories, month-by-month highlights, best/worst months), wrapped UI/cards/shareable/export view, handling incomplete years. No model/view.

## 3. Cross-cutting gaps to address first

1. **Extend per-user state/schema for persisted feature data.** Existing state has only `statements`, `customCategories`, `rules`, `settings`; MySQL has those normalized tables. New persisted entities needed:
   - transaction metadata: `tags`, `notes`, `refundMatch`/links, `splits` (or `transaction_splits` table) with manual overrides;
   - `budgets`, `goals` (+ optional contributions), `recurringPayments` (detected rules/overrides/status), `netWorthEntries`, optional merchant aliases;
   - settings for insights/alerts/simulator assumptions?
   - Additive DB migrations + `js/storage.js` validation/default/normalize/backup round-trip (legacy backups default empty), preserved user scoping; all calculations in `js/` paise integers.
2. **Shared deterministic analytics core.** Create pure UMD modules under `js/finance/` or `js/analytics/` so results are unit-testable in Node and reused by React: period helpers, recurring detection, budgets/alerts, goals progress, insight generation, predictions, what-if, health metrics, merchant aggregation, wrapped aggregation, refund/split-aware transaction summaries. No duplicate formulas in React; avoid external AI/deps.
3. **Transaction metadata interaction with existing math.** Splits/refunds/tags/notes must not corrupt reconciliation (`opening+credits-debits=closing`) or double count; summaries need explicit allocation rules. All automated detections (recurring, refund matches, merchant aliases, transfers) must be manually editable/confirmable/pausable/reversible.
4. **Navigation/UI information architecture.** Current 6 tabs; adding 8+ new views directly would overload sidebar. Proposed grouping (to confirm in planning): keep Dashboard/Upload/Transactions/Categories/Reports; add **Insights** (insights, health, prediction, what-if, advanced visualizations), **Plan** (budgets, goals, recurring), **Calendar** (expense calendar/heatmap), **Merchants**, and **Wrapped** (annual year selector); or fold selected analytics into Reports/Dashboard sub-sections. Need responsive light/dark consistent with UI system.
5. **Exports/backups.** Existing JSON backup must include new data (and import older backups with defaults); CSV/Excel/PDF exports remain original-narration based; combined PDF should not silently change unless requested.
6. **Multi-user isolation & permissions.** All new entities/endpoints/queries must be scoped by `user_id`; admin remains blocked from financial data; no transaction data in admin endpoints.
7. **Tests:** per feature, core unit tests (paise/determinism/boundaries), DB round-trip/migration/isolation tests, React E2E flows (manual edits, empty/sparse data, light/dark/mobile).

## 4. Suggested incremental phases (not yet implemented)

| Phase | Scope | Why first |
| --- | --- | --- |
| **A. Data foundation + transaction intelligence** | Schema/state extension for tags, notes, refund links, splits; add core summary support for split/refund-aware totals; transaction metadata UI (notes/tags/splits/refund match confirm/undo); cash-withdrawal tracking view/filter | Many later features depend on trustworthy transaction metadata; highest cross-cutting risk (reconciliation math, migrations) |
| **B. Planning modules** | Budgets (monthly category + overall, 70/90/100 alerts), Goals, Recurring Payment detection/overrides/upcoming list | Directly uses foundation + existing categories/months; user-facing daily value |
| **C. Analytics/intelligence modules** | Spending Insights (MoM/unusual/trends/actionable), Financial Health (savings rate, net savings, income stability, expenditure, manual net worth), Expense Prediction, What-if Simulator | Deterministic pure-core engines reusing summaries/trends; tests first, then grouped Insights/Health UI |
| **D. Exploration & storytelling** | Expense Calendar/heatmap, Merchant Analytics, Advanced Visualizations (money flow, treemap, weekday/weekend, timeline), Annual Wrapped | More UI/visualization-heavy; leverages foundations and merchant/insight modules; calendar overlaps transaction-filter drilldowns |
| **E. Docs/exports/QA** | Update docs/CONTEXT/README/backups/exports tests, full regression + migration checks | Each phase should already include tests/docs; final pass ensures no regressions |

## 5. Immediate recommendation

1. Confirm the **navigation grouping** and which phase to start first (recommend **Phase A: data foundation + transaction intelligence**, then Phase B planning).
2. For Phase A, write a detailed schema/state/migration + UI plan before coding; keep all current 188 tests green and add new tests per feature.
3. Update `BACKLOG.md` with phased feature items once plan approved; implement incrementally, one phase per cycle.
