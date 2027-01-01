# CONTEXT — `js/` (authoritative domain core)

Tested UMD modules shared by the browser (`window.FinLens.*`) and Node tests (`require(...)`). They contain the financial, parsing, categorization, export, validation and demo logic. React (`src/`) is only the presentation layer; do not duplicate these formulas there.

## Files

| File | What it does |
| --- | --- |
| `utils.js` | Shared helpers: INR formatting (paise → `₹`), date formatting/parsing (`DMY`/`MDY`), month keys/ranges, amount parsing, IDs, text normalization |
| `description.js` | Deterministic narration simplifier: returns `{ display, channel, confident, original }`; strips channel codes/UPI/NEFT/POS/ATM tokens, handles, bank codes, boilerplate; never invents a purpose and never mutates stored descriptions |
| `demo.js` | In-memory sample data (`buildSampleState`, `SAMPLE_MONTHS`): three coherent months Oct–Dec 2025, flagged `isSample`, with sample pending/confirmed items |
| `storage.js` | Pure state validation/defaults (`validateState`, `defaultState`, `exportBackup`, `importBackup`, `storageEstimate`) plus async HTTP backend (`loadState`, `saveState`, `clearState`) using `/api/state`; no localStorage fallback |
| `exports.js` | Builders for CSV (`buildTransactionsCsv`), Excel workbook (`buildTransactionsWorkbook`) and PDF report (`buildPdfReport`); multi-month selection support; CSV/Excel include `Simplified Name`/`Channel` after original `Description`; PDF is per-month and keeps original narrations |

## Subdirectories

- `categorization/` — built-in category/rule data and category engine (`categorization/CONTEXT.md`)
- `finance/` — monthly/selection summaries, trends, reconciliation, duplicates (`finance/CONTEXT.md`)
- `parser/` — CSV/Excel/PDF/tabular extraction (`parser/CONTEXT.md`)
- `vendor/` — runtime PDF worker and font assets only (`vendor/CONTEXT.md`)

## Loading model

- Classic scripts are listed in `index.html` before `src/main.jsx`; they register constructors on `window.FinLens` (`utils`, `description`, `rules`, `categoryEngine`, `tabular`, `csvParser`, `excelParser`, `pdfParser`, `parser`, `duplicates`, `reconciliation`, `calculations`, `storage`, `exports`, `demo`).
- Node tests load the same UMD files via `require` in `tests/helpers/load-core.mjs`.
- `server/db.mjs` reuses `js/storage.js` validation/defaultState so schema rules have one source of truth.

## Rules for changes

- Amounts are integer **paise** and dates are ISO strings; never introduce floating-point rupee arithmetic in calculations.
- Keep `description` (original narration) immutable after import. Simplified names are derived for display/export only.
- Any formula/logic change must be covered in `tests/unit` (and relevant DB/React E2E tests) before updating callers.
- Do not add DOM/React imports here; these files must remain Node-testable UMD modules.

## Related docs

- `js/categorization/CONTEXT.md`, `js/finance/CONTEXT.md`, `js/parser/CONTEXT.md`, `js/vendor/CONTEXT.md`
- `tests/unit/CONTEXT.md` for core test coverage
- Root `README.md` for financial definitions
