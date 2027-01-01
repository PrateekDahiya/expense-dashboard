# CONTEXT — `tests/unit/`

Core test suite (`*.test.mjs`), executed by `tests/run-tests.mjs` via `npm test`. These tests load the UMD modules in `js/` directly in Node (through `tests/helpers/load-core.mjs`) and require no MySQL or browser.

## Files

| File | Focus |
| --- | --- |
| `extraction-csv.test.mjs` | CSV header detection, quoted fields, dates/amounts, error codes and malformed input handling |
| `extraction-pdf.test.mjs` | PDF parser layouts (column header, fallback, SBI summary), metadata/balance parsing, scanned/no-text and encrypted PDF error paths |
| `categorization.test.mjs` | Built-in/user categorization, transfer/pending behavior, rule validation/matching/apply-now, custom category validation |
| `finance.test.mjs` | Monthly summaries, income/expense/refund/transfer totals, trend calculations, tie-outs |
| `reconciliation.test.mjs` | Opening + credits − debits = closing, mismatch/unavailable statuses, chain breaks, multi-statement reconciliation |
| `duplicates.test.mjs` | Strong/weak duplicate detection and default include decisions |
| `exports.test.mjs` | CSV/Excel/PDF builders, multi-month rows/filenames, simplified columns, PDF original narrations |
| `description.test.mjs` | `FinLens.description.simplify` examples, fallback/confidence behavior, immutability |
| `selection.test.mjs` | `normalizeSelectedMonths`, `summarizeSelection` additive totals/reconciliation, selection-aware trends/category usage, purity |
| `integration.test.mjs` | End-to-end core flows combining parsing → categorization → finance → exports/storage validation |

## Conventions

- Use Node’s built-in `node:test`/assertions with helpers from `tests/helpers/fixtures.mjs`; keep fixtures synthetic (no real bank/customer data).
- Regression tests should be added with each core fix: include the exact failing case plus boundary/purity checks where relevant.
- Test files write nothing to MySQL and must remain fast/hermetic.

## Related docs

- `tests/CONTEXT.md`, `tests/helpers/CONTEXT.md`
- `js/CONTEXT.md` and submodule CONTEXT files
- `docs/run-react-upgrade/test-plan.md` for test IDs/counts
