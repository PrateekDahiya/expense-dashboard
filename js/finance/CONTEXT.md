# CONTEXT — `js/finance/`

Pure calculation/finance modules over app state and transaction lists. All money values are integer paise; all functions are deterministic and Node-testable.

## Files

| File | What it does |
| --- | --- |
| `reconciliation.js` | Statement/month reconciliation: `reconcileMonth(statements)` checks opening + credits − debits = closing, returns status (`reconciled`/`mismatch`/`unavailable`), computed/difference values, per-statement statuses, balance-chain break hints |
| `duplicates.js` | Duplicate detection between incoming parsed rows and existing transactions: `findDuplicates(incoming, existing)` returns per-row matches with `strength` (`strong`/`weak`), reason and `defaultInclude`; strong matches (same reference/balance) are excluded by default in upload preview |
| `calculations.js` | Month/selection summaries and trends: `getAvailableMonths`, `getMonthTransactions`/`getStatementsForMonth`, `summarizeMonth`, `summarizeSelection` (multi-month aggregation: additive totals, combined reconciliation, merged buckets/pending/income), `normalizeSelectedMonths`, `computeMonthlyTrends(state, monthKeys?)`, `categoryUsage(state, monthKeysOrKey)`, `momChange`, `flattenTransactions` |

## Key semantics

- `summarizeSelection(state, selectedMonths)` is the UI source of truth for Dashboard/Transactions/Categories. For one month it returns the `summarizeMonth` shape plus selection fields; for multiple months it sums additive metrics (credits/debits/income/refunds/expenses/rent/tiffin/net, opening/closing per statement equations) and keeps per-month reconciliation details.
- Total Income excludes refunds, reimbursements, transfers received and pending credits. Total Expenses includes Rent/Tiffin and excludes own-account transfers. Net Cash Flow = credits − debits; Net Spending = expenses − refunds − reimbursements.
- Pending = transactions not `categorized`, or pointing at a missing/system category; pending counts span all selected months.
- `computeMonthlyTrends` without selection keeps all months; with selection restricts to those months and computes MoM changes between consecutive selected months.
- `categoryUsage` returns all-time counts plus selected-month totals for category cards.

## Consumers

- React views (`DashboardView`, `TransactionsView`, `ReportsView`, `CategoriesView`, `UploadView`, `EditCategoryModal`, `TransactionPanel`, `DrillModal`)
- `js/exports.js` (summary/buckets/PDF tables)
- `tests/unit/finance.test.mjs`, `reconciliation.test.mjs`, `duplicates.test.mjs`, `selection.test.mjs`, `integration.test.mjs`, `exports.test.mjs`

## Rules for changes

- Never mutate input state/arrays; selection tests assert purity.
- Keep paise integer math and existing summary object shape compatible with views and exports.
- Add/adjust unit tests for any formula change before wiring UI.

## Related docs

- `js/CONTEXT.md`
- `tests/unit/CONTEXT.md`
- Root `README.md` (financial definitions)
