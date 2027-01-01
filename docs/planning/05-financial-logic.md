# 05 — Financial Calculations, Reconciliation & Duplicates

All functions are pure and integer-paise based. `formatINR(paise, {signed})` is display-only. `summarizeMonth(state, monthKey)` resolves categories via `categoryEngine.getCategories(state)`; only transactions with `status === "categorized"` and an existing non-system category are treated as categorized. A categorized row whose category is missing or `system` is treated as unresolved and a warning is added to `integrityWarnings` (`pending` / `pendingAll` includes it).

## 1. Bucket allocation

For every transaction (direction = debit/credit; pending = `status !== "categorized"`):

**Debits**
- pending (`status` `needs_review`/`uncategorized`) → `pendingDebits` bucket, and included in **Total Expenses**.
- categorized + kind `expense` → expenses (and if categoryId `rent` → rent bucket; `tiffin` → tiffin bucket; otherwise category bucket).
- categorized + kind `excluded` → `excludedDebits` (e.g., internal transfer, custom excluded).
- Any other categorized kind on a debit is a data-integrity violation; it is reported in `integrityWarnings` and counted in `excludedDebits` so it is never silently treated as income or expense. UI prevents this state.

**Credits**
- pending → `pendingCredits` (not income).
- category kind `income` → income category bucket → **Total Income**.
- kind `refund` → refund bucket → **Total Refunds**.
- kind `reimbursement` → reimbursement bucket → **Total Reimbursements**.
- kind `transfer-in` → **Personal Transfers Received**.
- kind `excluded` → `excludedCredits` (e.g., internal transfer credit).
- Any `expense` kind on a credit is flagged as an integrity warning and counted in `excludedCredits` (never as negative expense).

## 2. Monthly summary formulas

Let `T` be transactions in the selected month; `C = Σ creditPaise_credits`, `D = Σ debitPaise_debits`.

| Field | Formula |
| --- | --- |
| `totalCreditsPaise` | Σ all credits (including internal, refunds, reimbursements, transfers-in, pending) |
| `totalDebitsPaise` | Σ all debits (including internal, pending) |
| `totalIncomePaise` | Σ credits in `income` categories (Salary + Freelance/Other Income + Bank Interest + Other Credits) |
| `totalRefundsPaise` | Σ credits in `refunds` |
| `totalReimbursementsPaise` | Σ credits in `reimbursements` |
| `totalPersonalReceivedPaise` | Σ credits in `personal-transfers-received` |
| `pendingCreditsPaise` | Σ credits in pending buckets (also emitted separately) |
| `pendingDebitsPaise` | Σ pending debits (included in `totalExpensesPaise`) |
| `excludedCreditsPaise` | Σ credits in `excluded` kind (internal/custom) |
| `openingBalancePaise` | Sum of statement opening balances **if every statement in month has one**, else `null` (taken from `reconciliation.reconcileMonth`) |
| `closingBalancePaise` | Sum of statement closing balances **if every statement in month has one**, else `null` |
| `computedClosingPaise` | `opening + totalCredits − totalDebits` if opening not null, else `null` |
| `differencePaise` | `computedClosing − closingBalance` when both are non-null, else `null` |

**Tie-outs (must always hold; checked by `summarizeMonth` and appended to `integrityWarnings` if violated):**

1. `totalDebits = totalExpenses + excludedDebits`
2. `totalCredits = totalIncome + totalRefunds + totalReimbursements + totalPersonalReceived + pendingCredits + excludedCredits`
3. `totalExpenses = rent + tiffin + otherExpenses`
4. `netCashFlow = totalCredits − totalDebits`
5. `closingBalance − openingBalance = netCashFlow` when reconciliation passes with both balances.

Display notes in the UI explain:
- Total Credits ≠ Income (includes refunds, reimbursements, transfers received, internal transfers, pending).
- Total Debits ≠ Expenses (includes internal transfers).
- Refunds and reimbursements reduce net spending, not income.

## 3. Category breakdowns (as implemented in `summarizeMonth`)

- **Other Expenses Breakdown (`otherBreakdown`):** all expense-kind debits excluding `rent` and `tiffin`, grouped by category, plus a `Pending clarification` group for pending debits (only present when `pendingDebitBucket.count > 0`). Each row: categoryId, name, color, totalPaise, count, pct of `otherExpensesPaise` (0 when total is 0), txns, `pending` flag. Sorted by total desc, pending group forced last.
- **Expense distribution (`expenseDistribution`):** every expense bucket **including Rent and Tiffin** plus the pending debits bucket if present; each row has pct of `totalExpensesPaise` and txns. Sorted by total desc. Sum equals Total Expenses.
- **Rent / Tiffin:** `rent` / `tiffin` objects with `totalPaise`, `count`, `txns`; spotlight cards also show the most recent (date-ascending first 4) payments.
- **Income & Refund Summary (`income.rows`):** all income-kind categories (Salary, Freelance / Other Income, Bank Interest, Other Credits; zero rows included), then subtotal **Total Income**, then Refunds, Reimbursements, Personal Transfers Received, then `Pending credits (not income)` and `Excluded credits / internal transfers` only when their count > 0, then **Total Credits** tie-out (key `__total_credits__`, count 0). Each row: label, count, totalPaise, txns. In the dashboard UI zero rows are shown dimmed; in the PDF zero income rows are omitted and Refunds/Reimbursements/Personal Transfers Received rows are always present even at zero.
- **Dashboard charts:** Income vs Expenses bar (Income vs Expenses values); Expense Distribution doughnut (all expense categories incl. Rent/Tiffin + Pending slice, pct of Total Expenses); Category-wise Expenses horizontal bar (same `expenseDistribution` sorted desc, all slices, no top-10 "Other" rollup). This is separate from the Other Expenses breakdown, so no double counting within either view.

## 4. Statement and month reconciliation (`reconciliation.js`)

### Statement-level (`reconcileStatement(statement)`)

Inputs: statement meta balances and all transactions of that statement.

```
status = "reconciled"  if opening != null && closing != null && computedClosing === closing
       = "mismatch"    if opening != null && closing != null && computedClosing !== closing
       = "unavailable" otherwise (opening and/or closing missing)
```

- `computedClosing = opening + totalCredits − totalDebits` (only if opening available; null if opening missing even when closing exists).
- `difference = computedClosing − closing` (positive means computed closing is higher than the statement's declared closing; negative means lower). Never adjusted away.
- `missing` lists `'opening'` and/or `'closing'`. If closing is missing but opening exists, `computedClosing` is still returned for information and status is `unavailable`.
- **Diagnostics** (all non-mutating):
  1. `balancesMissingCount` — transactions with null/undefined/non-numeric `balancePaise`.
  2. **Balance chain:** walk transactions in statement/import order, keeping `lastBalance = opening` initially and running `pendingCredits`/`pendingDebits` totals. For a transaction **without** a balance, its credit/debit is added to the pending totals and skipped. For a transaction **with** a balance, if `lastBalance !== null`, `expected = lastBalance + pendingCredits − pendingDebits` (cumulative effect of all transactions since the last checked balance, including ones without a balance); if `expected !== balancePaise`, record a chain break `{transactionId, date, description, expectedBalancePaise, actualBalancePaise, differencePaise: actualBalancePaise − expectedBalancePaise, previousTransactionId}`. Then `lastBalance = balancePaise`, pending totals reset, `previousTransactionId` updates. Walking resumes from the **actual** balance so later breaks are independent. If opening is null, the first balance is not checked (it becomes the new baseline); if opening exists, the first balance is checked against opening plus that transaction's amount. Note the chain-break difference sign is **actual − expected**, opposite to statement-level `computedClosing − closing`.
  3. If equation mismatches but the chain has no breaks: note "Running balances are internally consistent. The declared opening or closing balance may be incorrect."
  4. If equation mismatches and chain breaks exist: note explains N running-balance break(s) and that a transaction may be missing/extra/duplicated/out of order.
  5. Duplicate-suspect transactions in the statement are also collected on the month summary (`duplicateSuspects`) and shown in the reconciliation banner when present.
  6. When unavailable: notes explain which balance is missing; if opening exists, calculated closing is shown for information in paise; when closing is missing and the last transaction has a balance, that last running balance is returned as `lastTxnBalancePaise` (hint only, not used as closing automatically). If balances are missing on some transactions, a note explains they are skipped individually but accumulated into the next checked balance.
- **Boundary case:** derived opening/closing from first/last running balance always make the equation tie if all rows and balances are consistent; if the statement declares different values, declared values win and mismatch is shown.

### Month-level (`reconcileMonth(statements)`)

- No statements → `{status:'unavailable', noStatements:true, missing:['opening','closing'], statements:[], notes:['No statement has been imported for this month.']}`.
- Otherwise reconcile each statement, sum `totalCredits`/`totalDebits`; opening = sum of statement openings only if **all** statements have one else null; closing = sum of closings only if all have one else null; combined computed closing/difference from those sums. Per-statement results are kept in `statements`.
- Status:
  - `mismatch` — any statement mismatches OR combined difference ≠ 0 (when both combined opening/closing available);
  - `reconciled` — every statement reconciled AND combined difference === 0;
  - `unavailable` — otherwise (no mismatch but at least one statement unavailable).
- Notes list per-statement mismatch differences and unavailable missing balances.
- Statements are independent; one statement's error is never hidden by another statement's surplus. Per-statement statuses and chips are displayed alongside the combined banner when a month has multiple statements.

## 5. Monthly comparison and trends (`calculations.js`)

For all available months (sorted ascending; `computeMonthlyTrends(state)`):
- Per month (`trends.months[]`): `monthKey`, `label`, `shortLabel`, `incomePaise` (Total Income), `expensesPaise` (Total Expenses), `refundsPaise`, `creditsPaise`, `debitsPaise`, `reimbursementsPaise`, `netCashFlowPaise`, `rentPaise`, `tiffinPaise`, `otherExpensesPaise`, `savingsPaise = netCashFlowPaise` (labelled "Net cash flow / savings"), `txnCount`, `pendingCount`, `isSample`; plus MoM change objects `expenseChange`, `netChange`, `incomeChange`, `rentChange`, `tiffinChange`, each `{abs, pct}`.
- `momChange(current, previous)`: `abs = current − previous`; `pct = previous === 0 ? null : (abs / Math.abs(previous)) * 100`. First month returns `{abs:null, pct:null}`; displayed as "—" ("no prior-month base"). Percentage with null is omitted in the UI.
- **Category trends (`computeMonthlyTrends`):** built from each month's `expenseDistribution` buckets (so it includes **Rent and Tiffin** and the `__pending__` "Pending clarification" bucket when pending debits exist). Categories with total > 0 across all months are returned sorted by total desc with `{id, name, color, totalPaise, totals:{monthKey: paise}}`.
- **Dashboard charts:** (1) Income vs Expenses bar (two values); (2) Expense Distribution doughnut; (3) Monthly Cash Flow **line** with datasets Credits, Debits and Net cash flow across all imported months; (4) Debit vs Credit doughnut; (5) Category-wise Expenses horizontal bar. Clicking the Monthly Cash Flow point opens that month's dashboard; other dashboard charts open drill-down modals.
- **Reports charts:** (1) Monthly Income vs Expenses grouped bars with datasets Income, Expenses, Refunds; (2) Net Cash Flow / Savings bar (green/red per sign); (3) Rent vs Tiffin grouped bars; (4) Spending Trend Snapshot is an HTML list of monthly net values (or a one-month callout), not a Chart.js chart; (5) Category-wise Spending Trends stacked bars from `trends.categories` (all active categories incl. Rent, Tiffin and pending if present). Clicking a segment opens a drill-down modal for that category/month; clicking a month bar/segment on the other report charts opens that month's dashboard. MoM comparison table columns: Month, Income, Expenses, Refunds, Net Cash Flow, Rent, Tiffin, Other Expenses, MoM Expense Change, MoM Net Cash Flow Change.
- Trends never mix transactions across months; each monthly bucket is computed only from that month's statements.

## 6. Duplicate detection (`duplicates.js`)

Fingerprint: `date | direction | amountPaise | normalizeText(description)` where direction is `debit` if `debitPaise > 0`, else `credit` if `creditPaise > 0`, else `none`, and amount is `debitPaise || creditPaise || 0`.

Comparison (`findDuplicates(incoming, existing)`) is performed for every incoming transaction against:
1. Transactions already stored (all statements), and
2. Earlier incoming rows that were not themselves strong duplicates.

A match requires equal fingerprint. On a fingerprint match:
- **Strong duplicate** when either side has a non-empty `reference` and the two references are equal (trimmed, case-insensitive), **OR** both sides have a non-null `balancePaise` and they are equal.
  - `defaultInclude = false`, reason e.g. "Duplicate of an existing transaction (same reference, date, direction and amount)." or "(same date, direction, amount, narration and running balance)."
  - Strong duplicate rows are **not** added to the incoming index (so a later row can still match the original/non-strong row).
- **Distinct (not a duplicate) candidate** when a candidate row has a differing concrete identifier: both have non-empty references that differ **or** both have non-null balances that differ. Such a candidate is skipped as a weak-match candidate (strong matches on another candidate still win); if no strong/weak candidate remains the row is `null` (not a duplicate). A row with a different reference but an equal non-null balance is still strong by balance.
- **Weak duplicate** when no strong match exists and a fingerprint-matching candidate has no conflicting identifier (references/balances absent on one or both sides and neither side confirms equal reference/balance). `defaultInclude = true`, reason "Same date, direction, amount and narration as … No reference or balance confirms it — keep it only if it is a separate transaction." If imported, `duplicateSuspect = true`, `duplicateOf` = matched id (existing id or earlier incoming id). Weak rows are added to the incoming index so a third identical weak row also flags. Precedence: strong evidence from any matching candidate wins; the distinct check only prevents a candidate with a conflicting reference/balance from being used as the weak fallback (another non-conflicting candidate can still supply a weak match).
- Rows with identical amount but different narration or date are **not** duplicates.

Preview/import behavior (`uploadView`):
- Duplicate include flags default from `defaultInclude`; every row has an Include checkbox and the banner states strong duplicates are excluded by default and possible duplicates are kept and flagged for review. Import button is disabled when zero rows are included.
- Force-including a strong duplicate imports it with `duplicateSuspect:false`, `duplicateOf:null`, and `raw.duplicateOverride = true` plus `raw.duplicateReason`; the preview notes how many strong-duplicate overrides will be recorded.
- Re-uploading an already imported statement (where every row has the same fingerprint and a confirming reference/balance) defaults to zero included rows and import disabled.
- Within one uploaded file, a repeated identical row with equal balance/reference is a strong duplicate and excluded by default; identical rows with no confirming identifier are weak duplicates (kept and flagged).

## 7. Worked example (used in tests)

Statement: opening ₹10,000; credits: salary ₹50,000, refund ₹1,200, internal transfer in ₹5,000, friend transfer in ₹2,000 (confirmed `personal-transfers-received`); debits: rent ₹12,000, tiffin ₹2,500, groceries ₹3,000, UPI to friend ₹1,500 (confirmed `personal-transfers`), internal transfer out ₹5,000, unknown debit ₹500 (pending/needs review).

- Total Credits = 58,200; Total Debits = 24,500; Net Cash Flow = 33,700.
- Total Income = 50,000; Refunds = 1,200; Personal Received = 2,000; Income total tie: 50,000 + 1,200 + 0 + 2,000 + 0 + 5,000 = 58,200 ✓.
- Total Expenses = 12,000 + 2,500 + 3,000 + 1,500 + 500 = 19,500; Excluded Debits = 5,000; 19,500 + 5,000 = 24,500 ✓.
- Rent = 12,000; Tiffin = 2,500; Other Expenses = 5,000; 12,000 + 2,500 + 5,000 = 19,500 ✓.
- Net Spending = 19,500 − 1,200 = 18,300.
- Closing = 10,000 + 58,200 − 24,500 = 43,700. If the statement's closing balance differs, mismatch is shown with difference; no transaction is altered.
