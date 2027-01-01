# CONTEXT — `src/lib/`

Small browser-side helper modules used by components/views. They adapt core `window.FinLens` logic and browser APIs; they contain no React components and no backend calls.

## Files

| File | What it does |
| --- | --- |
| `format.js` | Wrappers around `window.FinLens.utils` (`formatINR`, `formatDate`, `formatDateTime`, `monthLabel`, `formatBytes`, `todayISO`, `normalizeText`), plus `simplifyDescription` (delegates to `FinLens.description.simplify`), `sourceLabel`/`sourceKey`, `selectionTitle`, `periodLabel`, `displayBucketName`, `plural` |
| `hashRoute.js` | Fixed six-view enum (`dashboard`, `upload`, `transactions`, `categories`, `reports`, `settings`), `viewFromHash`, `hashForView`, `navigateTo` (replaceState + `hashchange` dispatch), invalid-hash fallback to dashboard |
| `download.js` | Browser download triggers: CSV and Excel via `FinLens.exports.buildTransactionsCsv`/`buildTransactionsWorkbook` (+ bundled `xlsx`), per-month PDF via `buildPdfReport` (+ jsPDF/autotable, `window.FinLensFonts`), JSON backup via `FinLens.storage.exportBackup` |
| `txFilters.js` | In-memory module filter store (`getStoredFilters`/`setStoredFilters`/`resetStoredFilters`); `filterTransactions` implements main top filters (search matches original + simplified + reference, category/pending, direction, status, date range); `filterChips`, `categoryMapOf`, `effectivePending`, `txnSource`, `hasActiveFilters` |
| `toastConfig.js` | Toast verbosity config: `getToastMode()` / `toastAllowed(priority, type)`. Modes `important` (default: errors + `priority='main'` calls only), `all` (every toast), `off` (no toasts). Override with `?toasts=all|off` query param or `window.FINLENS_TOAST_MODE` before load; used by `src/store.jsx`. |
| `gridDensity.js` | Session-scoped AG Grid density preference (`comfortable` default / `compact`), subscribe/toggle helpers; no persistence/DB writes; used by TransactionPanel/TransactionGrid/theme CSS. |

## Notes

- AG Grid sort/column-filter/pagination state is separate from the main filters in `txFilters.js`; main filter changes update row data while preserving grid column state.
- `download.js` expects core builders to validate inputs and return `{ ok, filename, ... }`; views surface errors via toasts.
- `format.js` functions are synchronous and pure apart from reading `window.FinLens`.
- Keep hash route names in sync with `src/App.jsx`, `src/components/Sidebar.jsx` and tests.

## Related docs

- `src/CONTEXT.md`
- Core implementations: `js/CONTEXT.md`, `js/exports.js`, `js/storage.js`
