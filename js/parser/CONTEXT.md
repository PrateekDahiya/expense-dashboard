# CONTEXT — `js/parser/`

Statement extraction modules. They normalize CSV, XLS/XLSX and text PDF statements into a consistent draft (`{ format, parser, meta, transactions, extraction }`) while preserving original narration text and failing closed with typed errors instead of guessing.

## Files

| File | What it does |
| --- | --- |
| `index.js` | Parser façade: dispatches by file type/name/bytes; exports `parseFile({ arrayBuffer, name, size, dateOrder, pdfjs, XLSX, password })` and public parser helpers/error codes |
| `tabular.js` | Shared table/row helpers: header detection, date/amount/balance normalization, meta extraction (bank/account/period/opening/closing), row issue collection, narration cleanup rules |
| `csvParser.js` | CSV parsing (quoted fields, BOM, delimiter handling, header mapping, `dateOrder` DMY/MDY) |
| `excelParser.js` | XLS/XLSX workbook parsing with SheetJS: selects transaction sheet, handles real date cells and numeric amounts, reads cover metadata |
| `pdfParser.js` | PDF text extraction using supplied `pdfjs` (`pdfjs-dist`): password handling (`pdf_password_required` / `pdf_password_incorrect`), column-header layouts and SBI “Statement Summary” layout, multi-page continuations, balance/metadata extraction, scanned/no-text detection (`pdf_scanned_or_no_text`) |

## Failure handling

- Parsers return `{ ok: false, error: { code, message, details, suggestions } }` for unreadable files, missing headers, malformed amounts (`row_errors`), missing transaction tables (`no_header`), encrypted PDFs and scanned/no-text PDFs. Callers show the error panel and leave state unchanged.
- PDF passwords are supplied per attempt by `UploadView` and never stored in state, URLs or logs. Password-protected PDF bytes are retried from an in-memory buffer only.
- Scanned PDFs are not OCR’d; the error tells the user to export CSV/Excel instead.
- The PDF worker path is configured in `src/views/UploadView.jsx` as `/js/vendor/pdf.worker.min.js`.

## Consumers

- `src/views/UploadView.jsx` (browser parse with bundled `pdfjs-dist`/`xlsx`)
- `js/exports.js`? no — exports only; core tests use parsers directly
- `tests/unit/extraction-csv.test.mjs`, `extraction-pdf.test.mjs`, `integration.test.mjs`, `duplicates.test.mjs`
- `tests/helpers/fixtures.mjs` builds synthetic CSV/XLSX/PDF fixtures for unit tests; `tests/react-e2e/fixtures.mjs` builds browser E2E fixtures

## Rules for changes

- Keep `description` as the exact source narration (trim only where the statement format requires); never simplify in parsers.
- Balance/meta sources must be tracked (`openingBalanceSource`/`closingBalanceSource`: `statement`/`derived`/`manual`) and manual edits never overwrite raw fields silently.
- Add/adjust fixture-based tests for new bank/layout support; do not hardcode real bank/customer data in repo fixtures.

## Related docs

- `js/CONTEXT.md`
- `tests/unit/CONTEXT.md`
- `tests/react-e2e/CONTEXT.md`
