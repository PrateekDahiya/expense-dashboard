# 02 — Data Model

All money is stored as **integer paise** (`amount × 100`, rounded from the parsed decimal string via string arithmetic, not float multiplication). Formatting to `₹1,23,456.78` happens only at the UI/export boundary.

## 1. Transaction

```js
{
  id: "txn_<unique>",
  statementId: "st_<unique>",
  monthKey: "2025-11",              // report month copied at import
  date: "2025-11-04",               // normalized ISO date (sorting/grouping)
  dateRaw: "04/11/2025",            // exactly as extracted (or ISO for Date cells)
  description: "UPI/DR/.../SWIGGY/...", // original narration; never rewritten after extraction
  debitPaise: 24500,                // integer >= 0
  creditPaise: 0,                   // integer >= 0 (exactly one of debit/credit is > 0)
  balancePaise: 48210,              // integer or null when unavailable
  balanceRaw: "482.10",             // string/number as extracted, or null
  reference: "412345678901",        // UTR/ref/cheque no. or null
  raw: { ... },                     // original row cell strings / extracted tokens for audit

  // categorization (set by engine / user, never by parser)
  categoryId: null,                 // null while needs_review/uncategorized
  categorySource: null,             // "builtin" | "rule" | "user" | null (provenance of current categoryId)
  categoryConfidence: null,         // "high" | "medium" | "low" | null
  categoryReason: null,             // short human-readable why
  suggestedCategoryId: "personal-transfers", // suggestion only; NOT an assignment. Retained after confirmation as provenance but hidden in UI once categorized
  clarificationType: null,          // "personal-transfer" | "unknown" | null; retained after confirmation (report provenance)
  status: "uncategorized",          // "categorized" | "needs_review" | "uncategorized"
  source: "builtin",                // mirrored provenance of the current decision: "builtin"|"rule"|"user"|null
  categorizedAt: null,              // ISO timestamp for user/rule resolutions; null for engine decisions

  // integrity flags
  duplicateSuspect: false,          // weak duplicate kept in the import (for review)
  duplicateOf: null,                // id of the matching transaction when suspect
  included: true,                   // only used in preview draft; imported txns are always included

  // parser-internal bookkeeping
  balanceFor: null,                 // "sbi-summary" | "pdf-col" | "pdf-fallback" | null (origin marker created by parser; persisted as optional column transactions.balance_for)

  // present only on sample data
  isSample: false
}
```

`raw` shapes: tabular rows store `{cells:[...], row: humanRow}`; PDF stores `{page, line, lines:[...], text}` (for `sbi-summary-v1`, `lines` holds each narration-band line including continuation lines). On import, `raw` is extended with `{importedFrom, statementParser, statementLayout}`, and a force-included strong duplicate adds `{duplicateOverride:true, duplicateReason}`. Upload/preview may set `duplicateSuspect`/`duplicateOf` on import. `included` is preview-only and is **not** persisted to MySQL (imported transactions are always included); `balanceFor` is persisted as the optional `transactions.balance_for` column.

### Invariants

- Exactly one of `debitPaise`, `creditPaise` is positive and the other is zero. Zero-amount rows are skipped with a warning and are not imported; ambiguous rows become row issues.
- Negative magnitudes from source are normalized to positive paise plus a warning in extraction warnings; direction comes from column, sign/Dr-Cr semantics, never invented.
- `categoryId === null` when `status !== "categorized"`. `clarificationType` is **retained** after a user/rule confirmation so the PDF report (section 5) can list personal-transfer provenance; it is cleared only by re-categorization via `applyDecision` (fresh engine decision) or reset to `"unknown"` by `unresolveTransaction`.
- `suggestedCategoryId` is advisory and never used in calculations; it is retained after user confirmation as provenance but the UI does not display a suggestion for categorized rows.
- `applyUserCategory` (manual edit or rule application) sets `status:"categorized"`, `source`/`categorySource` to `"user"` or `"rule"`, `categoryConfidence:"high"`, `categoryReason` (`"Set by user"` or `"Matched saved rule ..."`) and `categorizedAt`; it never changes description, amounts, balance, reference or date.
- Categories chosen must be compatible with direction (debit: `expense` or `excluded`; credit: `income`, `refund`, `reimbursement`, `transfer-in`, `excluded`). The system category `uncategorized` is not selectable and can never be assigned.
- `description` is immutable after extraction. Matching uses a separate normalized form computed on the fly.

## 2. Category definition

```js
{
  id: "groceries",
  name: "Groceries",
  kind: "expense",   // "expense"|"income"|"refund"|"reimbursement"|"transfer-in"|"excluded"|"system"
  color: "#16a34a",
  builtin: true,
  order: 10,
  description: "..." // short helper text
}
```

There is no `group` field on category records; grouping is derived from `kind` in each view. Default `uncategorized` additionally has `system: true` and `kind: "system"`. Custom categories created by `makeCustomCategory` have `{id, name, kind, color, order, builtin:false, description}` and kinds limited to `expense`, `income`, `excluded`.

Kinds map to calculation behavior (see [05-financial-logic.md](05-financial-logic.md)):

| Kind | Allowed direction | Meaning |
| --- | --- | --- |
| `expense` | debit | Counts in Total Expenses (rent/tiffin also split into dedicated buckets) |
| `income` | credit | Counts in Total Income |
| `refund` | credit | Total Refunds; reduces net spending; not income |
| `reimbursement` | credit | Reimbursements; reduces net spending; not income |
| `transfer-in` | credit | Personal Transfers Received; not income |
| `excluded` | debit or credit | Not income or expense (internal transfers, custom excluded); still in Total Credits/Debits |
| `system` | none | Non-assignable system bucket (`uncategorized`) |

Default definitions total **27**: 18 `expense` + 4 `income` + 3 credit-special (`refund`, `reimbursement`, `transfer-in`) + 1 `excluded` + 1 `system`. 26 are assignable in the UI (system `uncategorized` is hidden from the category grid, pickers and filters except the explicit "Pending / uncategorized" filter option).

## 3. Statement

```js
{
  id: "st_<unique>",
  fileName: "hdfc-nov-2025.csv",
  format: "csv",                    // "csv" | "xlsx" | "xls" | "pdf"
  fileSize: 18234,
  importedAt: "2026-12-31T10:15:00.000Z",
  parser: "csv/tabular-v1",         // "csv/tabular-v1" | "excel/tabular-v1" | "pdf/sbi-summary-v1" | "pdf/column-header-v1" | "pdf/date-first-v1" | "sample/demo"
  meta: {
    reportMonth: "2025-11",         // one statement → one report month
    periodFrom: "2025-11-01",       // ISO or null
    periodTo: "2025-11-30",         // ISO or null
    bankName: "HDFC Bank",          // detected or null
    accountLabel: "HDFC ••••1234",  // optional user-editable label
    openingBalancePaise: 1250000,
    openingBalanceSource: "statement", // "statement" | "derived" | "manual" | null
    closingBalancePaise: 985430,
    closingBalanceSource: "statement"
    // note: draft.multiMonth is top-level; uploadView does not copy it into statement.meta (demo statements include multiMonth:false)
  },
  transactions: [ /* Transaction */ ],
  extraction: {
    warnings: ["..."],              // non-fatal issues shown in preview
    rowIssues: [],                  // always empty on imported statements (any row issue blocks import, incl. SBI summary cross-check mismatches)
    pages: 2,                       // PDF page count or null
    sheetName: null,                // Excel sheet name or null
    layout: "pdf/column-header-v1"  // parser layout id; PDF drafts also carry top-level `layout` without the "pdf/" prefix
  },
  isSample: false
}
```

### Statement draft (parser output, before import)

```js
{
  format: "csv",
  parser: "csv/tabular-v1",
  suggestedMonthKey: "2025-11",     // reportMonth is suggested here and editable in preview
  multiMonth: false,                // true when periodFrom/periodTo span two months (also a warning)
  meta: { /* same fields as statement.meta; reportMonth initially = suggestedMonthKey */ },
  transactions: [ /* transaction shapes from makeTransaction: category fields null/uncategorized, included=true */ ],
  extraction: { warnings, rowIssues, pages, sheetName, layout },
  stats: { parsedCount, skippedCount, rowIssueCount, pageCount },
  layout: "sbi-summary-v1"          // PDF drafts also carry the top-level layout id (sbi-summary-v1 | column-header-v1 | date-first-v1)
}
```

For `sbi-summary-v1`, the draft `meta` also receives the statement period (from the "Statement From" line) and printed opening/closing balances (`openingBalanceSource`/`closingBalanceSource: "statement"`), with closing falling back to "Clear Balance" if the summary table is not parsed. Extracted debit/credit totals and row counts are cross-checked against the printed Statement Summary; any mismatch is a blocking row issue (nothing imported, no silent adjustment).

Duplicate analysis is **not** a parser responsibility: `uploadView` calls `duplicates.findDuplicates(draft.transactions, existingTxns)` and stores `{results:[...]}` locally for preview; a duplicate entry is `{rowIndex, duplicateOf, duplicateOfType, duplicateStrengthBy, strength:"strong"|"weak", reason, defaultInclude}`. There is no `duplicates` property on the draft itself.

## 4. User rule

```js
{
  id: "rule_<unique>",
  pattern: "swiggy instamart",      // matched against normalized description (or raw description for regex)
  match: "contains",                // "contains" | "equals" | "startsWith" | "regex"
  direction: "any",                 // "any" | "debit" | "credit"
  categoryId: "groceries",
  createdAt: "2026-12-31T...",
  enabled: true
}
```

User rules take precedence over built-in rules and are evaluated in array order. The UI always prepends new rules (`rules.unshift`), so array order is newest-first; editing keeps a rule's position. Validation (`validateRule`): pattern non-empty and ≤200 chars; match in the four types; non-regex patterns must contain letters/numbers after normalization; regex must compile with `new RegExp(pattern,'i')`; direction `any|debit|credit`; category must exist, be non-system and compatible with the direction (`any` requires compatibility with at least one direction). Rules with incompatible direction are skipped during matching (no audit warning is recorded). Built-in rules are read-only data in `rules.js`.

## 5. Application state (persisted)

```js
{
  schemaVersion: 1,
  statements: [ /* Statement */ ],
  customCategories: [ /* CategoryDefinition with builtin:false */ ],
  rules: [ /* UserRule */ ],
  settings: {
    theme: "system",                // "system" | "light" | "dark"
    dateOrder: "DMY",               // "DMY" | "MDY"
    activeMonth: null,              // "YYYY-MM" or null when no data
    accountLabel: ""                // stored but not edited anywhere in the UI
  }
}
```

**Persisted in a local MySQL 8.0 database** (database `finlens` by default) through the local Node server at `/api/state` — not in localStorage. The client sends/receives this whole state object; the server normalizes it into relational tables and reconstructs it on read:

| Table | Holds | Ordering / notes |
| --- | --- | --- |
| `meta` | `schema_version = '1'` | key/value |
| `settings` | single row (`id=1`): theme, date_order, active_month, account_label, updated_at | `updatedAt` reported as storage metadata |
| `statements` | statement fields + `report_month`, `parser`, `is_sample`; `meta` and `extraction` as JSON columns | preserved by `sort_order` (array order) |
| `transactions` | one row per transaction incl. `debit_paise`/`credit_paise`/`balance_paise` BIGINT, category/status/source/audit fields, `raw` JSON, optional `balance_for`, `sort_order` | FK `statement_id → statements(id)` `ON DELETE CASCADE`; order preserved by `(statement_id, sort_order)` |
| `custom_categories` | custom category fields (`order` maps to `sort_order`, `createdAt` to `created_at`) | preserved by `sort_index` |
| `rules` | pattern, `match` → `match_type`, direction, category_id, created_at, enabled | preserved by `sort_index` (newest-first array order preserved) |

`PUT /api/state` replaces all state tables in one transaction under a named lock (never partially commits). Fields not listed above (e.g., preview-only `included`, unknown extras) are not persisted; missing optional fields round-trip as `null`/defaults. Storage metadata returned by the API: `{engine:'mysql', database, host, port, bytes, updatedAt, serverVersion, schemaVersion:1}` where `bytes` is the UTF-8 byte length of `JSON.stringify(state)`. `DELETE /api/state` resets to the default state. JSON backup files (`exportBackup`/`importBackup`) keep the same schema-v1 shape.

`validateState` (used in the browser on load/save/backup import and **again on the server** for every `PUT /api/state`) requires: a plain object with `schemaVersion === 1`; arrays `statements`, `customCategories`, `rules`; object `settings`; `theme` in system/light/dark; `dateOrder` in DMY/MDY; `activeMonth` null/undefined or a valid `YYYY-MM`. Each statement: object with string `id` (unique), object `meta`, array `transactions`, valid `meta.reportMonth` (`YYYY-MM`). Each transaction: object with string `id` (unique within its statement), string `date`, string `description`; integer `debitPaise` ≥ 0 and `creditPaise` ≥ 0 with exactly one positive; `balancePaise` null/undefined or integer. Each custom category: string id/name, kind in expense/income/excluded, colour matching `#rrggbb`. Each rule: non-empty string pattern, string categoryId, match in contains/equals/startsWith/regex, direction in any/debit/credit. Validation does not cross-check category/rule references or re-run rule compatibility.

Derived values (summaries, chart series, filtered lists, reconciliation) are never persisted. PDF passwords and uploaded file bytes are never part of state or the database.

## 6. Month model

- `monthKey` is `YYYY-MM`.
- A month's transactions = all transactions of statements whose `meta.reportMonth === monthKey`.
- `calculations.summarizeMonth(state, monthKey)` resolves categories through `categoryEngine.getCategories(state)` (default definitions + `state.customCategories`), and only transactions with `status === "categorized"` and an existing non-system category are treated as categorized.
- A month's summary opens with the sum of statement opening balances (only if every included statement has one) and closes with the sum of closing balances (same rule), as computed by `reconciliation.reconcileMonth`. Reconciliation is computed per statement and aggregated without hiding per-statement status.
- Statements never spill transactions into another month. Different months are never combined in a monthly summary or report.
- `calculations.getAvailableMonths(state)` returns months newest-first with `{monthKey, txnCount, pendingCount, statementCount, hasSample}`; pending means `status !== "categorized"` (a missing/system category on a categorized row is also treated as unresolved during summarisation).
