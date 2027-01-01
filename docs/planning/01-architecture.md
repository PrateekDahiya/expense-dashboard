# 01 — Architecture

## 1. Runtime shape

- **Local Node.js server + local MySQL (required).** `npm start` runs `node server/server.mjs`: it ensures the managed local MySQL 8.0 instance and schema (unless `FINLENS_DB_EXTERNAL=1`), then starts the HTTP server on `http://127.0.0.1:4173` (loopback only, `FINLENS_HTTP_PORT`/`FINLENS_HTTP_HOST` overridable). The server serves the static app and the JSON API; there is no framework and no bundler/transpiler. All vendor libraries, fonts and icons are local vendor files or inline, and no external network call is made. Opening `index.html` via `file://` is **unsupported** because API persistence requires HTTP.
- **Persistence topology:** browser fetches `/api/health` and `/api/state` (GET/PUT/DELETE) on the same origin. Node server (`server/app.mjs`) validates and reads/writes MySQL through `mysql2/promise` (`server/db.mjs`). Default managed instance: data dir `server/mysql-data`, `127.0.0.1:3307`, app user `finlens`, databases `finlens` (runtime), `finlens_test` (DB tests), `finlens_e2e` (browser E2E); admin script `server/admin.mjs`; credentials generated into git-ignored `server/.env` (`.env.example` committed). External MySQL is supported via env (`FINLENS_DB_EXTERNAL=1`, `FINLENS_DB_*`, `npm run setup-external`). The existing MySQL80 service on 3306 is not touched by default. Full contract: [13-mysql-backend.md](13-mysql-backend.md).
- **API:** `GET /api/health` (DB status, no secrets; 503 `db_unavailable` when DB is down); `GET /api/state` → `{ok, state, empty, storage}`; `PUT /api/state` with `{state}` (validated server-side with `js/storage.js#validateState`, replaced in one DB transaction under named lock `finlens_state_write`, JSON body limit 10 MB, errors `invalid_state` 400 / `invalid_json` 400 / `payload_too_large` 413 / `unsupported_media_type` 415 / `db_busy` 503); `DELETE /api/state` resets to default state. Unknown `/api/*` → JSON 404; wrong methods → 405 with `Allow`. Storage metadata: `{engine:'mysql', database, host, port, bytes, updatedAt, serverVersion, schemaVersion:1}`.
- **Schema (normalized relational):** `meta` (`schema_version`), `settings` (single row), `statements`, `transactions` (FK to statements `ON DELETE CASCADE`), `custom_categories`, `rules`. Array order is preserved via `sort_order`/`sort_index`; `statements.meta`, `statements.extraction`, `transactions.raw` are JSON columns; `transactions.balance_for` is an optional persisted column; the preview-only `included` flag is not persisted. Applying a statement/transaction is a full replace of the state tables, not a partial update.
- **Static serving:** only `GET`/`HEAD` for `/`, `/index.html`, `/css/**`, `/js/**` (traversal/encoded traversal/null-byte/symlink checks, MIME types, `Cache-Control: no-cache`, `X-Content-Type-Options: nosniff`). `/server/**`, `/docs/**`, `/tests/**`, `/node_modules/**`, package files, dotfiles and `test-results/**` are denied (404).
- **Startup/init:** `app.js` `init()` is async: binds static UI, shows a "Connecting to local FinLens server & MySQL…" panel, `await`s `FL.storage.loadState()`. On failure it renders a connection-error panel with `#retry-connect` and a `npm start` hint; onboarding and commits are unavailable until connected. On success it sets state and `storageInfo`, normalises the active month and navigates to the dashboard.
- **State, mutations and save:** a single application state object is held in memory. `storage.js` no longer uses localStorage; it exposes async `createHttpBackend`, `loadState`, `saveState`, `clearState` plus the pure schema/backup helpers. Mutations go through async `app.commit(mutator)`: serialized through a promise queue, deep-clone current state, apply the mutator, `await FL.storage.saveState(next)` (local validation first, then PUT), update in-memory state and `storageInfo` only on success; on failure an error toast is shown and state is unchanged. Call sites in `app.js`, `categoriesView.js` and `uploadView.js` await `commit` and disable their action buttons while saving. There is no localStorage fallback and no in-memory-only mode. Domain modules remain pure functions over plain data.
- Theme: `html[data-theme]` is `light` or `dark`; setting is `system` | `light` | `dark` (default `system`, resolved through `matchMedia('(prefers-color-scheme: dark)')`). The top-bar button cycles system → light → dark; Settings has radio cards plus a cycle button. Theme changes are committed to MySQL.

## 2. Module boundaries

```text
utils.js        ── pure helpers, no domain knowledge beyond formatting/parsing primitives
parser/*        ── source bytes/text → statement draft (normalized, uncategorized transactions)
categorization/*── transaction + rules → category decisions (never mutates)
finance/*       ── categorized month + statement metadata → summaries, reconciliation, duplicates
storage.js      ── schema v1 validation + backup/import helpers and async HTTP persistence API
exports.js      ── state + monthKey → CSV / XLSX / PDF builders + browser download wrappers
views (js/*)    ── DOM rendering & event wiring only; call domain modules; never compute money rules
app.js          ── async connection/init, orchestration, serialized commit queue, routing, theme,
                  month switching, modals, toasts, Edit-Category modal, export actions,
                  sample/backup/clear actions, Settings view (MySQL storage info)
server/*.mjs    ── local HTTP server + API + safe static serving + MySQL persistence/administration
```

Dependency direction is one-way: `app.js` and view modules -> `exports` -> `calculations` -> `reconciliation` + `categoryEngine` -> `utils`; `parser` -> `utils`; `demo` -> `utils` + `categoryEngine`. Parser and finance never import views. Categorization never mutates transactions; it returns decision objects merged by `app.js`/`uploadView.js`. Client `storage.js` has no module dependencies. Server `db.mjs` loads the same `js/storage.js` (via `createRequire`) for `validateState`/`defaultState`, so the schema rules have one source of truth. Server modules are ESM `.mjs`; the browser/package remains CommonJS-default.

## 3. Script load order (as built in `index.html`)

1. vendor: `js/vendor/pdf.min.js`, `js/vendor/xlsx.full.min.js`, `js/vendor/chart.umd.min.js`, `js/vendor/jspdf.umd.min.js`, `js/vendor/jspdf.plugin.autotable.min.js`, `js/vendor/fonts/poppins-embed.js` (defines `window.FinLensFonts`)
2. `js/utils.js`
3. `js/parser/tabular.js`, `js/parser/csvParser.js`, `js/parser/excelParser.js`, `js/parser/pdfParser.js`, `js/parser/index.js`
4. `js/categorization/rules.js`, `js/categorization/categoryEngine.js`
5. `js/finance/duplicates.js`, `js/finance/reconciliation.js`, `js/finance/calculations.js`
6. `js/storage.js`, `js/exports.js`, `js/demo.js`
7. `js/transactions.js`, `js/dashboard.js`, `js/categoriesView.js`, `js/uploadView.js`
8. `js/app.js`

`js/vendor/pdf.worker.min.js` is present in the vendor folder but is not referenced by `index.html` or application code; see §7.

## 4. Cross-cutting UI infrastructure

- **Design tokens:** CSS custom properties in `css/style.css` for surface, ink, muted, border, brand, positive, negative, warning, info, sidebar, chart grid/ticks; `[data-theme="dark"]` overrides. Fonts: Poppins 400/500/600/700 served via `@font-face` from `js/vendor/fonts/`.
- **Icons:** one inline `<svg>` sprite of `<symbol id="i-...">` elements at the top of `index.html`; helper `FinLens.app.icon(name, size, cls)` returns `<svg><use href="#i-name">`. Static `[data-icon]` elements are hydrated by `initIcons()` in `app.js`.
- **Modal:** single host `#modal-root`; `app.openModal({title, subtitle, bodyHTML, footerHTML, size, onMount})`. Opening a modal while one is open closes the previous one first (no stacked dialogs). Closes on Escape, backdrop mousedown, or `[data-modal-close]`; autofocuses the first input/control; Tab is trapped inside the dialog; focus is restored on close. `confirmDialog(opts)` is a helper over `openModal`.
- **Toast:** `#toast-root`, types success/error/info, manual dismiss button, auto-dismiss (default 3800 ms, error 6200 ms, close animation 200 ms). Save/connection failures are surfaced as error toasts (save errors 7000 ms) and leave in-memory state unchanged.
- **Connection states:** `app.js` tracks `connectionStatus` (`connecting` | `ready` | `error`). While not `ready`, `render()` draws the connecting panel or `#connection-error` panel (with `#retry-connect` calling `connectToServer()`); `commit` rejects with an error toast and no save attempt; onboarding/dashboard are not rendered.
- **Chart registry:** module-local `charts = {}` in `dashboard.js`; `destroyCharts()` is called at the start of dashboard/report renders and before re-render; theme changes re-render dashboard/reports so charts re-read CSS variables. `FL.dashboard.openDrillModal` is shared by dashboard and report chart drills.
- **Event handling:** views render HTML strings into `#view-root` then bind listeners directly; re-renderable sections (transaction table) replace the section element and re-attach listeners. Sidebar, topbar, month picker, theme button, drawer and global keydown (Escape, modal Tab trap) are bound once in `app.js`.
- **Downloads:** `exports.triggerDownload(blob, filename)` creates an object URL and a temporary `<a download>`; it is a no-op when `document` is undefined (Node). JSON backup uses the same helper.

## 5. File map

| File | Responsibility |
| --- | --- |
| `index.html` | Shell, inline SVG sprite, sidebar, topbar, view container, modal/toast hosts, script order |
| `css/style.css` | Tokens, reset, typography, shell, cards, buttons, forms, tables, modal, toast, responsive |
| `css/dashboard.css` | Dashboard, charts, rent/tiffin, breakdowns, upload/preview, categories, reports, settings, responsive |
| `js/utils.js` | Money parse/format (paise + INR), date parse/format, text normalization, escaping, ids, month helpers, CSV string builder (`toCsv`) |
| `js/parser/tabular.js` | Shared matrix normalizer: metadata scan, header detection/mapping, date/amount/balance/reference extraction, row issues, draft finalization |
| `js/parser/csvParser.js` | Encoding fallback, delimiter sniff, RFC-4180-style tokenizer → matrix → tabular normalizer |
| `js/parser/excelParser.js` | SheetJS read → score candidate sheets → matrix → tabular normalizer |
| `js/parser/pdfParser.js` | PDF.js text geometry → line clustering → repeated header detection → optional in-memory password unlock (`pdf_password_required`/`pdf_password_incorrect`) → layout registry (`sbi-summary-v1` first, then `column-header-v1`, `date-first-v1`) → statement draft + metadata |
| `js/parser/index.js` | `parseFile(input)` async dispatch, extension/empty/size guards, optional `password` forwarding, exception wrapping |
| `js/categorization/rules.js` | Default category registry (27 incl. system `uncategorized`), ordered built-in rules, family cues, transfer tokens/phrases, kind lists, 24-colour palette |
| `js/categorization/categoryEngine.js` | User-rule evaluation, built-in evaluation, transfer/family candidate detection, apply decision/category, unresolve, rule validation/creation/application, custom category validation/factory |
| `js/finance/duplicates.js` | Fingerprint and strong/weak duplicate matching against existing and earlier incoming rows |
| `js/finance/reconciliation.js` | Statement equation, balance-chain diagnostics, combined month reconciliation |
| `js/finance/calculations.js` | Month summaries via `categoryEngine.getCategories(state)`, bucket allocations, breakdowns, available months, MoM helper, monthly trends, category usage |
| `js/storage.js` | Schema v1 defaults/validation (`defaultState`, `validateState`), backup export/import, storage estimate, pure helpers; async HTTP backend (`createHttpBackend`, `loadState`, `saveState`, `clearState`) calling `/api/state` with timeout and friendly server/MySQL hints; no localStorage |
| `js/exports.js` | CSV/XLSX builders, gated `buildPdfReport`, filenames, `triggerDownload` and `downloadCsv`/`downloadExcel`/`downloadPdf` wrappers |
| `js/dashboard.js` | Dashboard + Monthly Reports rendering, Chart.js setup/registry, chart drill modals |
| `js/transactions.js` | Shared transaction table renderer (filters/search/date/direction/status/sort/chips/pagination), recent list, Transactions view |
| `js/categoriesView.js` | Category cards with usage, custom category add/edit/delete, saved rules table + add/edit/toggle/delete, built-in rule reference; all mutations awaited through `app.commit` |
| `js/uploadView.js` | Dropzone/landing, parsing state, error panel with PDF password prompt (`#pdf-password-form`), preview, metadata editor, duplicate include toggles, import; retries reuse in-memory file bytes |
| `js/demo.js` | Three coherent sample months (Oct–Dec 2025) flagged `isSample`, with deliberate pending items in December |
| `js/app.js` | Async boot/connection state (`#retry-connect`), state, serialized async `commit`, routing, topbar/month selector, theme, modal/toast, Edit-Category modal, export actions, sample/backup/clear, Settings view (MySQL engine/database/server/bytes/last-saved/schema) |
| `server/server.mjs` | `npm start` entry: load config, ensure generated `.env`/managed MySQL/databases/schema, start `createFinLensServer`, print URL + DB info (no secrets), handle SIGINT/SIGTERM/SIGHUP |
| `server/app.mjs` | `createFinLensServer(options?)` → HTTP server + `/api/health`, `/api/state` GET/PUT/DELETE + safe static serving of `/`, `/index.html`, `/css/**`, `/js/**`; 10 MB JSON limit; 15 s request timeout; returns `{server, host, port, url, pool, close(), resetState(), storageInfo()}` |
| `server/db.mjs` | `mysql2/promise` pool; DDL for `meta`, `settings`, `statements`, `transactions`, `custom_categories`, `rules`; `readState`, `replaceState` (validateState + delete/upsert/insert inside one transaction with `GET_LOCK('finlens_state_write', 10)`), `resetState`, `ping`, `dbInfo`, typed error classification (`db_unavailable`/`db_busy`/`invalid_state`/`db_error`) |
| `server/config.mjs` | Loads env and `server/.env` (process env wins), defaults (`127.0.0.1:4173` HTTP, DB `127.0.0.1:3307`, user `finlens`, DB names `finlens`/`finlens_test`/`finlens_e2e`), MySQL binary auto-detection (`FINLENS_MYSQL_BASEDIR`/`FINLENS_MYSQLD`) |
| `server/admin.mjs` | Managed instance lifecycle (`ensureManagedInstance`, `stopManagedInstance`, `managedStatus`, `resetManagedInstance({yes})`), `ensureDatabases`, `ensureSchemaFor`, `setupExternal`, `ensureEnvFile`; CLI `init|start|stop|status|reset|setup-external` |
| `server/.env.example` | Committed placeholder env template; generated `server/.env` is git-ignored |

## 6. Failure handling

- Every parser returns either `{ok: true, draft}` or `{ok: false, error: {code, message, details, warnings, suggestions}}` and catches unexpected exceptions as `parse_failed` (no stack in UI). Password-protected PDFs return `pdf_password_required` or `pdf_password_incorrect` with `requiresPassword: true`; the password itself is never included in state, errors, logs or the DOM.
- Persistence is fail-closed: `app.commit` validates the next state locally, PUTs `{state}` to `/api/state`, and the server validates again (`validateState`) before replacing all state tables inside one transaction. Any failure (invalid state 400, network/timeout, `db_unavailable`/`db_busy` 503, `db_error` 500) leaves the in-memory state untouched, shows an error toast and (for upload) keeps the preview open.
- Server start failure (MySQL binaries missing, port conflict, HTTP port in use) exits with an actionable message; there is no fallback to localStorage. API responses never contain credentials.
- Connection loss is handled in the UI: initial load failure or offline reload shows the connection-error panel with Retry (`#retry-connect`); failed saves/clear actions keep existing data intact and can be retried.
- Export functions validate preconditions (`no_data`, `unresolved_clarifications` for PDF, engine/font availability) and return typed errors with `{ok:false, error:{code,message}}`.
- UI shows an error panel with the reason, detail/suggestion lists and the error code; no partial import occurs on parse failure. Any parser row issue fails the whole parse (`row_errors`) so no row is silently dropped.

## 7. Implementation deviations & clarifications (as built)

1. **Settings is part of `js/app.js`** (`renderSettings`), not a separate module; it is listed as a view in `app.js` `VIEW_META`.
2. **Actual load order differs from the pre-build plan:** `storage.js`, `exports.js`, `demo.js` load before the view scripts; `transactions.js` loads before `dashboard.js`. See §3.
3. **`samples/` was never generated.** Sample data is built in memory by `js/demo.js` (`buildSampleState`) and offers three months (Oct–Dec 2025). The `assets/` folder is not referenced by the app (icons are an inline SVG sprite in `index.html`).
4. **Modal dialogs are single-host, not stacked.** `openModal` closes any open modal first; confirmations replace nothing else because they are opened from buttons outside a modal (or replace the current one if called while open).
5. **Inline SVG sprite** is directly in `index.html`; there is no separate sprite file.
6. **PDF report dependencies in `buildPdfReport(options)`:** `options.state`, `options.monthKey`; jsPDF constructor via `options.jsPDF` or `window.jspdf.jsPDF`; AutoTable runner via `options.autoTable` or `doc.autoTable` (provided by the vendored plugin); Poppins fonts via `options.fonts` or `window.FinLensFonts` (from `js/vendor/fonts/poppins-embed.js`); calculations via `calculations.summarizeMonth`. The PDF contains no chart images — its 8 sections are text/tables (see 06 §3.5 and `js/exports.js`).
7. **PDF worker configuration:** `js/parser/pdfParser.js` calls `pdfjs.getDocument({data, isEvalSupported:false, useWorkerFetch:false, password?})` and uses the `pdfjsLib` passed from `uploadView` (`window.pdfjsLib`). No application file sets `pdfjsLib.GlobalWorkerOptions.workerSrc` to `js/vendor/pdf.worker.min.js`, and the worker file is not loaded by `index.html`; PDF extraction has been exercised in headless Chrome through PDF.js's fake-worker path. Note for maintainers: budget for the worker being configured explicitly if a future PDF.js upgrade changes fallback behavior.
8. **Storage has no migrations.** Schema version 1 is validated strictly on load, save (client and server) and backup import; schema changes would require a migration layer (none exists). Server DB schema version is stored in `meta.schema_version = '1'`.
9. **`exports.js` pure builders are Node-testable** by passing `XLSX`/`jsPDF`/`fonts`/`autoTable` options; `download*` wrappers read browser globals (`XLSX`, `jspdf`, `FinLensFonts`) and call `triggerDownload`.
10. **Transactions view page size is 50**, and the embedded dashboard history page size is 10 (see 06 §3.3); there is no 300-row cutoff.
11. **`js/vendor/fonts/poppins-embed.js`** is the local font bundle script; `pdf.min.js` expects a worker but the app does not configure one (item 7).
12. **Persistence contract deviations/details:** `createFinLensServer` resolves its own defaults from `loadConfig()` and accepts `{dbConfig, httpPort, httpHost, rootDir}`; `/api/state` responses wrap state as `{ok, state, empty, storage}`; `DELETE /api/state` returns the default state and storage metadata; the server also reports `serverVersion` and `schemaVersion`. `transactions.balance_for` is persisted (values include `sbi-summary`, `pdf-col`, `pdf-fallback`); `included` is not persisted; unknown extra properties are dropped. `bytes` is the UTF-8 byte length of `JSON.stringify(state)`.
13. **PDF layout registry is code-local, not pluggable via globals:** `LAYOUTS` (module-local array) is ordered `sbi-summary-v1`, `column-header-v1`, `date-first-v1`; bank-specific logic (e.g., SBI's fixed x-band template) lives only in `js/parser/pdfParser.js`.
14. **PDF password is transient by design:** `uploadView` keeps the raw `ArrayBuffer` only after a password error, hands PDF.js a `.slice(0)` copy (PDF.js detaches its input), forwards the password only to the in-memory `getDocument` call, clears the input after submit, and drops the buffer/password on success or reset. Nothing writes it to state, MySQL, browser storage, backups, logs or error text.
