# CONTEXT — `tests/helpers/`

Shared Node helpers for core and backend tests. They are not used by the browser bundle.

## Files

| File | What it does |
| --- | --- |
| `load-core.mjs` | Requires the UMD modules under `js/` in Node, loads npm `pdfjs-dist`/`xlsx`/`jspdf`/`autotable` and `js/vendor/fonts/poppins-embed.js`, exports `{ utils, parser, categoryEngine, calculations, reconciliation, duplicates, storage, exportsApi, demo, description, ... }` plus quiet console helpers for parser/PDF tests |
| `fixtures.mjs` | In-memory fixture builders for unit tests: `txn`, `makeStatement`, `makeState`, `workedExampleState`, `bigReportState`, synthetic PDF builders (`makeColumnPdf`, `makeFallbackPdf`, `makeBlankPdf`, `makeEncryptedColumnPdf`, `makeSbiSummaryPdf`), PDF extract helpers, `resolvePendingForMonth`, `applyImportDecisions` (mirrors `UploadView` duplicate-include decisions) and assertions helpers |

## Notes

- `fixtures.mjs` creates synthetic data only; never add real bank statements or personal information.
- Browser E2E has its own fixture generator at `tests/react-e2e/fixtures.mjs` (writes CSV/XLSX/PDF files into the git-ignored `tests/react-e2e/fixtures/`). Do not conflate the two modules.
- If core module loading order or export shape changes, update `load-core.mjs` once so all unit tests keep sharing it.

## Related docs

- `tests/CONTEXT.md`
- `tests/unit/CONTEXT.md`
- `tests/server/CONTEXT.md`
- `tests/react-e2e/CONTEXT.md`
