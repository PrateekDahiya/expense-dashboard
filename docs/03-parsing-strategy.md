# 03 — Statement Parsing Strategy

Parsers produce a **statement draft**; they never categorize, never calculate financial summaries, and never modify values silently. Every parser shares the same result contract.

```js
// success
{ ok: true, draft: StatementDraft }
// failure
{ ok: false, error: { code, message, details: [...], warnings: [...], suggestions: [...] } }
```

## 1. Shared normalization rules (as built in `js/utils.js`)

### Dates (`parseDateValue(value, dateOrder)`)
- Supported input: `YYYY-MM-DD`, `YYYY/MM/DD`, `YYYY.MM.DD` (optional trailing `T...`/time suffix); 8-digit compact `YYYYMMDD` (tried first) and `DDMMYYYY`; numeric `D/M/Y` with `-`, `/` or `.` separators and 2- or 4-digit year; named month `D MMM YYYY`/`D-MMM-YYYY`/`D.MMM.YYYY`/`D MMM, YYYY` (3–9 letter month, 2- or 4-digit year); JS `Date` objects (local calendar fields, `dateRaw` = ISO); numeric Excel serials 20000–80000 (epoch 1899-12-30 UTC) and 8-digit integers 19000101–29991231.
- Ambiguous numeric dates use `settings.dateOrder` (`DMY` default, or `MDY`). 2-digit years: `>= 70` → 1900+, else 2000+. Valid years 1900–2200; invalid calendar dates (e.g. 31/02) fail.
- Output: `date` = `YYYY-MM-DD`, `dateRaw` = trimmed source text (ISO for Date cells/serials). Invalid dates become row issues in parsing.
- Statement metadata dates use the same parser (via `DATE_TOKEN_RE`: ISO, numeric `D/M/Y`, and `D MMM YYYY`).

### Amounts (`parseAmount(value)`)
- Returns `{ok, paise, negative, drcr, warning}` where `paise` is always a **magnitude**; parsing uses string arithmetic for string decimals (numeric cells are converted via `toFixed(6)` then rounded to 2 decimals, which normally emits a >2-decimal rounding warning).
- Recognises optional `Dr`/`Cr` prefix or suffix (`Dr 100`, `100.00 Cr`), surrounding parentheses (negative + warning "Parentheses treated as a negative amount."), leading `-` or trailing `-`, currency tokens `₹`, `Rs`, `Rs.`, `INR`, `$`, spaces/NBSP.
- Decimals: both `,` and `.` → the last separator is decimal (if comma is last, dots are stripped and comma becomes dot; otherwise commas stripped); only comma → `d+,d{1,2}` is decimal comma, Indian/Western grouping patterns are stripped, anything else rejected. More than one dot after normalization is rejected.
- Max 2 decimals; a 3rd+ decimal rounds half-up on the third digit with warning "Amount had more than 2 decimals and was rounded to the nearest paise." Zero amounts are valid parses with `paise: 0` (callers skip the row).
- `Dr` = debit, `Cr` = credit. In separate Debit/Credit columns the column decides direction; a `Dr` suffix in the Credit column flips the row to debit (warning), a `Cr` suffix in the Debit column flips it to credit (warning). Negative magnitudes in a Debit/Credit column are stored as positive magnitudes of that column with a warning.
- Separate Debit + Credit columns: both positive → row issue; both zero/blank → zero row skipped with warning. Single Amount column: indicator column (if mapped) decides; else Dr/Cr suffix; else negative = debit; a positive amount with none of these is a row issue ("ambiguous … not guessed"). Both columns zero never produces a transaction.

### Text
- `description` is kept exactly as extracted. CSV/Excel cells keep characters (CSV tokenizer handles quoted commas, quotes, embedded newlines); PDF row text joins items inline with single spaces and continuation lines are appended with `\n`. No case folding, expansion, or merchant rewriting.
- Matching-only normalization (`normalizeText`: uppercase, runs of letters/numbers joined by single spaces) is computed at categorization time; raw uppercase is available via `upperRaw`.

### References
- References come **only** from a mapped Reference / UTR / Ref / Chq / Cheque / Transaction ID / Instrument column (tabular and PDF column-header layouts) or the reference x-band of the `sbi-summary-v1` PDF layout. The narration is never scanned for `UTR`/`Ref`/12-digit tokens, and the date-first PDF fallback sets `reference: null`. Reference extraction never alters the description.

## 2. Tabular pipeline (`parser/tabular.js`)

Used by CSV and XLSX after raw rows become a cell matrix. Entry point `parseMatrix(matrix, options)` with `options = {dateOrder, format, parser, layout, sheetName}`.

1. **Rows and row numbers:** rows are kept in original matrix order; human row numbers are `index + 1` (spreadsheet row 1 = index 0). Empty rows are skipped while scanning.
2. **Metadata scan:** every row except the header that is *above* the header or whose date cell does not parse is joined into metadata lines (preamble + footer). `extractMetadataFromLines(lines, dateOrder)`:
   - Bank name: first match of 18 known bank regexes (`BANK_PATTERNS`) in the first 40 lines (display only; does not change parsing).
   - Account label: line containing `account no/number/#`, `a/c no`, `acct no` followed by 2–24 chars of digits/mask/hyphen/space; last 4 digits masked as `••••1234`, prefixed with bank name if known. No label if fewer than 4 digits.
   - Opening balance: line matching `opening bal(ance)?`, `balance b/f`, `b/f bal(ance)?` followed by a parseable amount (parentheses/Dr/Cr handled; negative kept negative). Sets `openingBalanceSource: "statement"`.
   - Closing balance: `closing bal(ance)?`, `balance c/f`, `c/f bal(ance)?` + amount. Sets `closingBalanceSource: "statement"`.
   - Period: line must match one of `statement period`, `statement from` (SBI-style "Statement From : … to …"), `period from`, `period:`, `from date`, `statement for`, `for the month/period`, `from <digit>`, `between <digit>`; collects date tokens on that line (≥2 → earliest/latest pair), otherwise a `Month YYYY` / `Mon YYYY` label expands to first/last day of that month. There is no standalone title month/year scan outside those line patterns.
3. **Header detection:** rows within the first 40 are scored by `mapHeaderRow` / `headerScore`. Header synonym families: date (`date`, txn/transaction/tran date, post/posting date, value date as fallback only, booking/book date, entry date); description (`description`, `narration`, `particulars`, `transaction details/remarks/description`, `remarks`, `details`, `narrative`, `payee`, `merchant`; headers also containing ref/cheque/chq/code/instrument/type are excluded); debit (`debit`, `withdrawal(s)`, `wdl`, `dr`, `paid out`, `payments?`); credit (`credit`, `deposit(s)`, `cr`, `paid in`, `receipts?`); single amount (`amount`, `amt`); indicator (`dr cr`, `cr dr`, `drcr`, `d c`, `c d`, `type`, `transaction type`, `txn type`, `debit/credit`, `cr/dr`); balance (`balance`, etc.); reference (`utr`, `ref`, `ref no`, `reference`, `cheque/chq`, `transaction id`, `txn id`, `instrument no`). A header needs `date` + `desc` + (`debit` & `credit`, or `amount`). Score = 10 + 30 (debit+credit) or 12 (single amount) + 5 balance + 2 reference + 2 indicator; highest score wins, ties keep the earliest row. `value date` is only used as `date` if no primary date column exists.
4. **Data rows (after header):**
   - A row matching `FOOTER_RE` (closing/opening balance text, c/f/b/f, statement summary, generated on, computer/system-generated, page x of y, grand total, total debits/credits/withdrawals/deposits, end of statement, registered office, customer care, please examine) or a `total(s)` line without a valid date is skipped (counted in `skippedCount`).
   - **Blank date + no amount cells + description text:** appended to the previous transaction's `description` with `\n` (continuation); a continuation with no previous transaction is skipped. Raw cells record `"[continuation] <text>"`.
   - **Blank date + amount cell(s):** carries forward the previous transaction's date with warning `"Row N: date was blank, so the previous transaction date (...) was carried forward."`; if there is no previous transaction it becomes a row issue.
   - **Non-empty invalid date:** if the row has amount cells, the date cell contains digits, or text starts with total/totals, it becomes a row issue (`amountBearing` = whether amount cells were present); otherwise it is skipped.
5. **Row extraction:** direction + magnitude per §1; description required (empty → row issue); balance parsed if a balance column is mapped and the cell is non-empty (invalid balance → row issue); reference taken from the mapped reference column (trimmed, or null). Valid transaction shape is built by `makeTransaction`.
6. **Reliability gate (fail-closed):** `parseMatrix` fails with `ok:false` when:
   - matrix empty → `empty_file`;
   - no header → `no_header`;
   - **any row issue exists** → `row_errors` ("Some transaction rows could not be read reliably, so nothing was imported."), details list the first 8 issues, `rowIssues` array and `warnings` included; import is blocked entirely;
   - zero valid transactions → `no_transactions`.
   There is **no** 80% valid-row-rate threshold and no date-first fallback inside the tabular pipeline (both were pre-implementation ideas; only the PDF parser has a date-first fallback).
7. **Metadata balances (in `finalizeDraft`):** explicit statement values keep source `"statement"`; if opening is null and the first transaction has a balance → `opening = firstBalance − firstCredit + firstDebit`, source `"derived"` + warning; if closing is null and the last transaction has a balance → `closing = lastBalance`, source `"derived"` + warning; otherwise `null`. Preview can set values manually (`source: "manual"`).
8. **Report month:** `finalizeDraft` chooses `opts.reportMonth` (valid `YYYY-MM`) else `periodFrom` month else `periodTo` month else first transaction's month; all transactions get `monthKey` = that month and `included = true`. If `periodFrom` and `periodTo` fall in different months, `multiMonth = true` and a warning is added; the whole file is still assigned to the chosen report month (editable in preview).

### CSV specifics (`csvParser.js`)
- `parseCsvBuffer(arrayBuffer, options)` decodes UTF-8 via `TextDecoder`; if replacement characters (`\uFFFD`) appear it retries `windows-1252`; strips BOM.
- `parseCsvText(text, options)` / `sniffDelimiter`: examines the first 30 non-empty physical lines (not 20), candidates `,`, `;`, tab, `|`; score = `consistent count * 10 + min(mode columns, 25)` (mode column count among lines with >1 field).
- `tokenizeCSV(text, delim)`: RFC-4180-style with quoted fields (quotes recognised at field start), escaped quotes `""`, embedded delimiters/newlines, CRLF/LF/CR.
- Empty/whitespace text → `empty_file`; errors append detected delimiter/row count details. Output layout is `csv/<comma|semicolon|tab|pipe>`; parser `csv/tabular-v1`.

### Excel specifics (`excelParser.js`)
- `parseWorkbook(arrayBuffer, options)` uses SheetJS from `options.XLSX`, global `XLSX`, or `require('xlsx')`; missing engine → `excel_engine_unavailable`. Reads with `XLSX.read(new Uint8Array(arrayBuffer), {type:'array', cellDates:true, cellNF:false, cellText:false})`; password/encrypt messages → `excel_password_protected`, other read errors → `excel_read_failed`.
- Each sheet with ≥2 rows is converted with `sheet_to_json(ws, {header:1, raw:true, defval:null, blankrows:false})` and scored by `headerScoreMatrix` (header score + `min(dateRows, 25)`); candidates are tried in descending score order until `parseMatrix` succeeds. Empty workbook → `excel_empty`; no candidate sheet → `no_header` with sheets-checked detail.
- Errors include the sheet names checked and the best matching sheet name; per-sheet rejection diagnostics are not surfaced in the returned error. Dates arrive as JS `Date` objects and are formatted via local calendar fields (`dateRaw` ISO); numbers go through `parseAmount`. `.xls` uses the same path (`format:'xls'`, parser `excel/tabular-v1`).

## 3. PDF pipeline (`parser/pdfParser.js`)

PDF.js 3.11.174 is loaded locally (`js/vendor/pdf.min.js`); `parsePdfBuffer(arrayBuffer, options)` gets the library from `options.pdfjs`, `globalThis.pdfjsLib` or `root.pdfjsLib`. `getDocument` is called with `{data: bytes, isEvalSupported:false, useWorkerFetch:false}` plus `password` only when a non-empty string was supplied. **No code sets `GlobalWorkerOptions.workerSrc` or loads `js/vendor/pdf.worker.min.js`**; extraction is exercised through PDF.js's fallback path (see 01 §7).

**Password-protected PDFs (in-memory unlock):**
- `parsePdfBuffer(arrayBuffer, {pdfjs, dateOrder, password})` passes `password` only to that single in-memory `getDocument` call. The password is never stored, logged, or included in errors/drafts.
- On `PasswordException` (or a message matching `/password/`): without a supplied password → error code `pdf_password_required`; with a supplied password → `pdf_password_incorrect`. Both errors carry `requiresPassword: true` and a message/suggestion appropriate to the case (case-sensitive, re-enter exactly, password is not saved).
- Success returns the normal draft; the caller discards the transient password and pending file buffer.
- Other failure mapping: `InvalidPDFException` or `invalid pdf|structure|format` → `pdf_invalid`; any other initialization error → `pdf_engine_unavailable` (message suggests CSV/Excel or reloading). (The earlier `pdf_password_protected` code and the "remove the password and re-upload" guidance are deprecated.)

### Upload password flow (`js/uploadView.js`)
- On a password error, the error panel shows the heading ("This PDF needs a password" or "Could not unlock this PDF"), message, and `#pdf-password-form`: a `type="password"` input (`#pdf-password`, `autocomplete="off"`, `autocapitalize="off"`, `spellcheck="false"`), an "Unlock PDF" submit button, and a helper note that the password is entered only on this page, used only to unlock the PDF in memory, and never saved to the database, browser storage, backups or logs.
- Empty submit → inline validation `#pdf-password-error` ("Enter the PDF password before unlocking."), no parse attempt, focus stays in the input.
- Retry reuses the in-memory file bytes kept from the failed attempt (PDF.js detaches the buffer it is given, so parsing gets a `.slice(0)` copy); the input is cleared after submit and on wrong-password errors the prompt returns with an empty, focused input.
- On success the transient password and file buffer are cleared, and the password form is removed from the DOM. "Choose another file" resets the error/pending buffer, and a fresh prompt never pre-fills or auto-retries. The password is never placed in state, MySQL, backups, logs, DOM text or error output.

### Step 1 — text item capture
For each page: `getTextContent()` → non-whitespace items with `str`, `x = transform[4]`, `y = transform[5]`, width `it.width` (fallback `len*0.5*height`), height `|transform[3]| || it.height || 10`. Viewport height is recorded. `totalChars` = non-whitespace chars; `totalItems` counts items.

### Step 2 — rows
Items are sorted y-descending then x-ascending on each page. A new line is started unless y is within `max(2.0, 0.35 * min(lineHeight, itemHeight))` of one of the last 8 page lines. Items in a line are sorted x-ascending and joined with `' '` (whitespace collapsed). Lines are sorted top→bottom. Repeated page headers/footers are flagged when the same normalized text + rounded y (`round(y/3)`) appears on ≥2 pages (only when `pages >= 2`); flagged lines are skipped unless they look like a transaction start (leading valid date).

### Step 3 — metadata from text lines
The same `extractMetadataFromLines` used by tabular runs over all non-repeated line texts: opening/closing balance regexes, account label, bank name, and period extraction (statement-period line patterns / month-name year), not a separate PDF-only regex set. PDF metadata balances default to `source: "statement"`; all values are editable in preview.

### Step 4 — layout registry
`pdfParser.js` has a module-local ordered registry (not `FinLens.PdfLayouts`, and layouts have no `detect(ctx)` method). Bank-specific layout logic lives only in this registry:

```js
var LAYOUTS = [
  { id: 'sbi-summary-v1', parse: parseSbiSummaryLayout },
  { id: 'column-header-v1', parse: parseColumnHeaderLayout },
  { id: 'date-first-v1', parse: parseDateFirstLayout }
];
```

`parsePdfBuffer` tries layouts in order. A layout that positively recognises its template (`{ok:true, detected:true}`, i.e. `sbi-summary-v1`) is authoritative even when it reports row issues or zero rows; otherwise the first layout with transactions wins, and an empty result is remembered so later layouts are still tried. The parsed layout id is exposed as `draft.layout` (e.g. `"sbi-summary-v1"`) and `draft.extraction.layout` / `draft.parser` (`"pdf/" + layout`).

**`sbi-summary-v1` (first-priority; State Bank of India Statement Summary template)**
1. **Detection:** requires a line matching `statement summary`, a line containing both `brought forward` and `closing balance`, and either `state bank of india`/`SBI` or a standalone `Balance` header line (≤2 items). Non-SBI statements fall through to the other layouts.
2. **Template geometry:** designed for the A4 portrait / 595pt-wide template; x-positions are divided by a scale factor (`pageWidth/595`). Columns are x-bands: date `<60pt`, value date `60–115pt` (ignored), narration `115–300pt`, reference `300–335pt`, debit `335–405pt`, credit `405–480pt`, balance `≥480pt`.
3. **Rows:** a transaction row starts with a valid date in the date band (parsed with the configured date order). Lines that follow without a date in the date band are appended to the previous transaction's description as continuation lines with `\n` (and recorded in `raw.lines`). Page headers (`Balance` with ≤2 items, `Page no. N`, repeated lines) are skipped; parsing stops at the `Statement Summary` line (the printed summary follows). Multi-page statements continue across pages.
4. **Amounts/balance/reference:** debit/credit/balance are parsed from their bands (placeholders like `-`/`—` ignored; `Dr`/`Cr`/negative handled by `parseAmount`/balance token); reference comes from the reference band. A malformed date with amounts, unreadable amount/balance, both debit and credit, missing description, or empty narration becomes a row issue (blocking). Zero-amount rows are skipped with a warning.
5. **Description fidelity:** `description` keeps all extracted narration-column text joined as extracted, including bank-printed trailing lines (e.g. branch location or WDL/DEP markers); nothing is rewritten or dropped.
6. **Metadata:** period from the `Statement From` line (also recognised by the generic metadata period regex); bank name/account label from the generic metadata scan; opening/closing balances, printed total debits/credits and row counts parsed from the Statement Summary label/value rows; "Clear Balance" is a fallback for closing when the printed summary is not parsed. Printed balances set `openingBalanceSource`/`closingBalanceSource = "statement"`.
7. **Cross-check (fail closed):** extracted debit total, credit total, debit row count and credit row count are compared with the printed Statement Summary. Any mismatch adds a blocking row issue (nothing imported; rows are never adjusted to fit). If the printed summary row is not parsed, the cross-check is skipped (no totals to compare).
8. Returns `{ok:true, detected:true, layout:'sbi-summary-v1', transactions, issues, warnings, meta}`; row issues flow into the normal `row_errors` failure gate.

Automated coverage for this layout uses a synthetic SBI-style PDF fixture (`makeSbiSummaryPdf` in `tests/helpers/fixtures.mjs`, see 07 EXT-25) covering multi-page continuation, metadata, summary cross-check and a deliberate mismatch that must fail closed. It was also verified manually by the orchestrator against a user-provided password-protected SBI PDF: 56 transactions extracted, debit/credit totals and ending balance matched the printed Statement Summary, reconciliation exact (aggregate facts only; no statement contents/PII recorded in docs).

**`column-header-v1` (preferred, header-anchored)**
1. Finds the first line with ≥3 items whose texts map via `classifyHeaderItem` to date + description + (debit & credit, or amount). Header items are `date`, `desc`, `debit`, `credit`, `amount`, `balance`, `reference`; `value date`, serial-number and `dr/cr`/`type` indicator items are `ignore`; unrecognised items are ignored. Anchors are sorted by x.
2. Column boundaries are midpoints between adjacent header anchor x positions; each line item is assigned by its centre x to an anchor bucket (first anchor extends to −∞, last to +∞). Cells are joined with spaces.
3. Repeated column-header rows on later pages are skipped; footer lines and total lines are skipped.
4. Rows with a valid date in the date column → parse debit/credit or amount (same rules as tabular; Dr/Cr suffix flips direction with warning; balance parsed from balance cell; reference from reference cell). Zero rows are skipped with warning; bad amounts/empty description become row issues.
5. Date-less/invalid-date rows: rows containing amount/balance cell text are **always** row issues ("Missing date/Could not read date on a row containing amounts"); description-only rows are appended to the previous transaction's description with `\n` when one exists. Wrapped continuation rows carrying amounts are not merged.
6. The layout returns `{ok:true, layout:'column-header-v1', transactions, issues, warnings}`.

**`date-first-v1` (fallback for header-less / weakly structured text)**
- Each line must start with a date token (`YYYY-MM-DD`, numeric `D/M/Y`, `D MMM YYYY`) followed by text; trailing numeric tokens (1 or 2, Dr/Cr suffix allowed) are popped: first = amount, optional second = balance. More than 2 trailing numbers → row issue.
- Direction: Dr/Cr suffix or negative sign; otherwise row issue (ambiguous, never guessed). Balance parsed with `parseAmount` (negative kept negative).
- Description = remaining tokens joined by spaces; empty → row issue. Zero amount → skipped with warning.
- Continuation lines without a valid date prefix and without numeric tokens (and not header-like) are appended to the previous description; a dated row with no trailing numbers is appended as continuation if it starts with a letter, else it is a non-amount row issue (`amountBearing:false`).
- Reference is always `null`. Using this layout prepends the warning `"Used the fallback text layout because no column header table was found. Verify every row in the preview."`

### Step 5 — reliability gate
Failures: password errors (handled before text extraction; see above); no text layer (`totalItems === 0`, `totalChars === 0`, or `totalChars/pages < 40`) → `pdf_scanned_or_no_text`; no layout result → `pdf_no_transactions` with layouts-tried details; **any layout issue** (including an SBI summary cross-check mismatch) → `row_errors` (nothing imported; details list first 8 page/line issues + `rowIssues`); zero transactions → `pdf_no_transactions`. There is no percentage-threshold check and no partial import.

### Extending for a new bank
Add an object to the module-local `LAYOUTS` array in `js/parser/pdfParser.js` with a `parse(lines, ctx)` returning `{ok, layout, transactions, issues, warnings}` (and `detected: true` if it should be authoritative for its template). No finance, categorization, dashboard or export code changes. The registry is tried in array order (specific layouts first).

## 4. Orchestrator (`parser/index.js`)

`FinLens.parser.parseFile(input)` (async):
- `input = {arrayBuffer, name, size, dateOrder, pdfjs, XLSX, password}` — `password` (optional string) is forwarded to the PDF parser only; never stored or logged.
- Accepted extensions `pdf`, `csv`, `xls`, `xlsx`; anything else → `unsupported_file_type`.
- Missing `arrayBuffer` or size ≤ 0 → `empty_file`; size > **25 MB** (`25 * 1024 * 1024`) → `file_too_large`.
- Routes `.csv` → `csvParser.parseCsvBuffer(buffer, opts)`, `.xlsx`/`.xls` → `excelParser.parseWorkbook(buffer, opts)` (with `format`), `.pdf` → `await pdfParser.parsePdfBuffer(buffer, opts)`.
- Unexpected thrown exceptions → `parse_failed` with message and CSV/Excel suggestion.
- Returns parser result directly (`{ok:true, draft}` or `{ok:false, error:{code,message,details,warnings,suggestions}}`). Re-exports `ACCEPTED`, `MAX_BYTES`, `parseCsvText`, `parseCsvBuffer`, `parseWorkbook`, `parsePdfBuffer`, `tabular`, `csv`, `excel`, `pdf`.

Module API summary (UMD browser global + CommonJS):
- `FinLens.utils`: `parseDateValue`, `parseAmount` (alias `parseAmountToPaise`), `formatINR`, `formatINRShort`, `normalizeText`, `toCsv`, `uid`, etc.
- `FinLens.tabular`: `parseMatrix`, `findHeader`, `mapHeaderRow`, `extractMetadataFromLines`, `finalizeDraft`, `makeTransaction`, `fail`, constants.
- `FinLens.csvParser`: `parseCsvBuffer`, `parseCsvText`, `tokenizeCSV`, `sniffDelimiter`, `decodeBuffer`.
- `FinLens.excelParser`: `parseWorkbook`.
- `FinLens.pdfParser`: `parsePdfBuffer`, `LAYOUTS`, `_internals`.
- `FinLens.parser`: `parseFile`, plus re-exports above.

## 5. Preview guarantees

The preview displays every extracted row with Date (formatted + raw), original Description, Debit, Credit, Balance, Ref/UTR, Include checkbox and a duplicate status badge (New / Duplicate — excluded / Duplicate — included by override / Possible duplicate — kept for review / Possible duplicate — excluded); statement metadata with source labels (`Statement`, `Derived`, `Manual`, `Not available`) and a warnings area. Import is disabled while there are zero included rows. A parse failure (`ok:false`) cannot reach preview — the error panel shows message, details (including row issues), suggestions and the error code; password errors additionally show the password prompt form described above. Row issues never appear in a successful preview because any row issue fails the parse. Cancel/Choose another file resets the draft (and any pending password buffer) with no state change. Duplicate detection (see 05 §6) runs in `uploadView` after parsing against all existing stored transactions and earlier incoming rows; strong duplicates start excluded, weak duplicates start included. Import awaits the async server save; on failure the preview stays open with an error toast and nothing changes.
