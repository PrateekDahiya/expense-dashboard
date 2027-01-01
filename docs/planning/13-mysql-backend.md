# 13 — MySQL Backend Architecture & Contract

**Decision date:** 2026-12-31
**Status:** Active — replaces the localStorage-only persistence after explicit user direction ("Replace localStorage with MySQL").
**Impact:** FinLens now requires a local Node.js server backed by MySQL. The original "no mandatory backend" constraint is intentionally superseded by user decision; the app remains local-only (loopback) and offline-capable with no external network calls.

## 1. Environment finding and chosen local MySQL strategy

- The installed **MySQL80** Windows service is running on port 3306, but the `root` password is not available to this project (no `MYSQL_PWD`, no client config password; MySQL Workbench has no stored password for the local `root` connection). No credential guessing or Workbench vault extraction was performed.
- MySQL Server 8.0.46 binaries are installed at `C:\Program Files\MySQL\MySQL Server 8.0\bin` (`mysqld.exe`, `mysql.exe`).
- FinLens therefore provisions its **own local MySQL 8.0 instance** from those installed binaries:
  - data directory: `server/mysql-data/`
  - port: `3307`, bound to `127.0.0.1`, MySQL X disabled, binary logging disabled
  - instance root: empty password, used only by the local admin script
  - app user: `finlens` with a generated password; privileges on `finlens`, `finlens_test`, `finlens_e2e` databases only
  - connection settings generated to `server/.env` (git-ignored); see `server/.env.example`
- External/other MySQL servers are supported through env overrides (`FINLENS_DB_EXTERNAL=1`, `FINLENS_DB_HOST`, `FINLENS_DB_PORT`, `FINLENS_DB_USER`, `FINLENS_DB_PASSWORD`, `FINLENS_DB_NAME`) and `node server/admin.mjs setup-external`, which ensures schema and tables with the given credentials. The default managed-instance flow remains one command: `npm start`.
- All server processes bind loopback only. Nothing is exposed to the network.

## 2. Runtime topology

```text
Browser (http://127.0.0.1:4173)
  ├── static app: index.html, css/**, js/** (incl. vendored libs and fonts)
  └── fetch JSON: /api/health, /api/state (GET/PUT/DELETE)
          │
          ▼
Node.js local server (server/server.mjs → server/app.mjs)  [no framework; built-in http]
  ├── server/config.mjs    env + server/.env loading, managed defaults
  ├── server/db.mjs        mysql2 pool, schema ensure, transactional state load/replace/reset
  ├── server/admin.mjs     managed-instance lifecycle + DB/user provisioning + schema setup + CLI
  └── server/app.mjs       createFinLensServer({...}) → http server + API + safe static serving
          │
          ▼
Local MySQL 8.0.46 (managed instance 127.0.0.1:3307, or external env-configured server)
  database: finlens (runtime) / finlens_test (DB tests) / finlens_e2e (browser E2E)
```

Scripts in `package.json` (main-owned):

| Script | Command | Purpose |
| --- | --- | --- |
| `npm start` / `npm run serve` | `node server/server.mjs` | Ensure managed MySQL + schema (unless external), start HTTP server (default `http://127.0.0.1:4173`) |
| `npm run db:init` | `node server/admin.mjs init` | Initialize managed instance/databases/user/schema if missing (idempotent) |
| `npm run db:start` | `node server/admin.mjs start` | Start managed mysqld if not running, provision, ensure schema |
| `npm run db:stop` | `node server/admin.mjs stop` | Gracefully shut down managed mysqld |
| `npm run db:status` | `node server/admin.mjs status` | Print managed instance/DB status without secrets |
| `npm run db:reset` | `node server/admin.mjs reset` | Stop, delete managed data dir, re-initialize (destructive; confirmation flag/arg semantics up to backend agent, non-interactive for tests via `--yes`) |
| `npm run setup-external` | `node server/admin.mjs setup-external` | With external env vars, validate connection and ensure schema |
| `npm test` | `node tests/run-tests.mjs` | Core unit/integration/export tests (no DB required) |
| `npm run test:db` | `node tests/server/run-db-tests.mjs` | Real-MySQL backend API/persistence tests |
| `npm run test:e2e` | `node tests/e2e.mjs` | Browser E2E against real server + MySQL (E2E database) |
| `npm run test:all` | chained | Core + DB + E2E |

## 3. Configuration

Environment variables (process env overrides `server/.env`; `.env` is loaded by `server/config.mjs` from `server/.env` relative to repo root):

| Variable | Default | Notes |
| --- | --- | --- |
| `FINLENS_DB_EXTERNAL` | `0` | `1` disables managed-instance spawning; connects to the env-configured server |
| `FINLENS_DB_HOST` | `127.0.0.1` | App connections |
| `FINLENS_DB_PORT` | `3307` | App connections / managed instance port |
| `FINLENS_DB_USER` | `finlens` | App user |
| `FINLENS_DB_PASSWORD` | generated | Stored only in git-ignored `server/.env`; never logged/returned |
| `FINLENS_DB_NAME` | `finlens` | Runtime DB; tests set `finlens_test` / `finlens_e2e` before importing config |
| `FINLENS_HTTP_PORT` | `4173` | HTTP server port (`0` = ephemeral, used by tests) |
| `FINLENS_HTTP_HOST` | `127.0.0.1` | Loopback only |
| `FINLENS_MYSQL_PORT` | `3307` | Managed mysqld port (must match DB port for managed mode) |
| `FINLENS_MYSQL_DATADIR` | `server/mysql-data` | Managed data dir (absolute or repo-relative) |
| `FINLENS_MYSQL_BASEDIR` | auto-detected | MySQL install dir; auto-detect `C:\Program Files\MySQL\MySQL Server 8.0`, 8.4, XAMPP, PATH, etc. |

Auto-detection must also allow env `FINLENS_MYSQLD` (explicit mysqld path). If binaries cannot be found, errors must clearly list the paths checked and suggest installing MySQL 8+ or setting `FINLENS_MYSQL_BASEDIR` / using external mode.

## 4. Relational schema (database per environment)

Engine InnoDB, charset `utf8mb4`, collation `utf8mb4_unicode_ci`. Tables:

- **`meta`** (`k VARCHAR(64) PK`, `v VARCHAR(255)`) — `schema_version = '1'`.
- **`settings`** (`id TINYINT PK` always 1, `theme VARCHAR(10)`, `date_order VARCHAR(3)`, `active_month CHAR(7) NULL`, `account_label VARCHAR(120) NOT NULL DEFAULT ''`, `updated_at TIMESTAMP(3)`).
- **`statements`** — `id VARCHAR(64) PK`, `file_name VARCHAR(512)`, `format VARCHAR(16)`, `file_size BIGINT`, `imported_at VARCHAR(40)`, `parser VARCHAR(96) NULL`, `is_sample TINYINT(1)`, `report_month CHAR(7)`, `meta JSON`, `extraction JSON`, `sort_order INT` (array order preserved), index on `report_month`.
- **`transactions`** — `id VARCHAR(64) PK`, `statement_id VARCHAR(64) NOT NULL` FK → `statements(id) ON DELETE CASCADE`, `month_key CHAR(7)`, `date CHAR(10)`, `date_raw VARCHAR(64) NULL`, `description TEXT`, `debit_paise BIGINT`, `credit_paise BIGINT`, `balance_paise BIGINT NULL`, `balance_raw VARCHAR(64) NULL`, `reference VARCHAR(191) NULL`, `raw JSON NULL`, `category_id VARCHAR(64) NULL`, `category_source VARCHAR(16) NULL`, `category_confidence VARCHAR(16) NULL`, `category_reason TEXT NULL`, `suggested_category_id VARCHAR(64) NULL`, `clarification_type VARCHAR(32) NULL`, `status VARCHAR(20)`, `source VARCHAR(16) NULL`, `categorized_at VARCHAR(40) NULL`, `duplicate_suspect TINYINT(1)`, `duplicate_of VARCHAR(64) NULL`, `is_sample TINYINT(1)`, `sort_order INT` (transaction order within statement), `balance_for VARCHAR(32) NULL` (optional parser provenance such as `pdf-col`, `pdf-fallback`, `sbi-summary`; added during implementation so round-trips preserve it), indexes on `(statement_id, sort_order)`, `month_key`, `category_id`.
- **`custom_categories`** — `id VARCHAR(64) PK`, `name VARCHAR(80)`, `kind VARCHAR(16)`, `color CHAR(7)`, `sort_order INT`, `description TEXT NULL`, `created_at VARCHAR(40) NULL`, `sort_index INT` (array order).
- **`rules`** — `id VARCHAR(64) PK`, `pattern VARCHAR(255)`, `match_type VARCHAR(16)` (maps to app `match`), `direction VARCHAR(8)`, `category_id VARCHAR(64)`, `created_at VARCHAR(40) NULL`, `enabled TINYINT(1)`, `sort_index INT` (array order; newest first by app convention).

All columns not present on optional app fields round-trip to `null`/omitted consistently per `validateState` + normalisation. Transaction `included` preview-only field is not persisted (imported transactions are always included; state validation does not require it). Any extra/unknown properties on state objects are not preserved unless explicitly stored; the backend must round-trip all fields defined by `js/storage.js` schema v1 (`schemaVersion`, `statements[].{id,fileName,format,fileSize,importedAt,parser,isSample,meta,transactions,extraction}`, transaction fields as in docs/02 + `balanceFor` optional, `customCategories[]`, `rules[]`, `settings`). Dates/timestamps stay ISO strings or null exactly as supplied.

### Persistence operations

- `GET state`: read settings + statements ordered by `sort_order`, transactions per statement ordered by `sort_order` (or a single ordered query grouped in JS), custom categories by `sort_index`, rules by `sort_index`. Return app state object. If DB empty → return `defaultState()` (`settings`: theme `system`, dateOrder `DMY`, activeMonth `null`, accountLabel `''`), `empty: true`.
- `PUT state`: validate with `js/storage.js#validateState` (imported in Node via `createRequire`); whitespace-normalised app validation messages returned as 400 `invalid_state`. Then inside one DB transaction with a named lock (`GET_LOCK('finlens_state_write', 10)`): delete transactions, statements, custom_categories, rules; upsert settings; insert statements and their transactions in array order (`sort_order`), custom categories, rules; commit. Never partially commit. `DEADLOCK`/connection errors → 500 typed error; lock timeout → 503 `db_busy`.
- `DELETE state`: equivalent to writing `defaultState()`; return default state or `{ok:true, storage, empty:true}`.
- Storage metadata returned by API: `{engine:'mysql', database, host, port, bytes, updatedAt, serverVersion, schemaVersion:1}`. `bytes` = UTF-8 byte length of `JSON.stringify(state)` (or SQL data size approximation; must be a positive integer for non-empty state). `updatedAt` ISO timestamp of last write/read; for a reset/never-written database it is the read time, so it is always a valid ISO timestamp.
- Implementation deviation recorded after Wave 4: `transactions.balance_for` was added to preserve optional parser provenance exactly (see schema above); `included` remains preview-only and is not persisted/returned by GET. PUT responses return `empty` computed from the saved state.
- App user is NOT granted `CREATE DATABASE`; the admin script (managed root or external admin creds) creates databases and grants. `ensureSchema` only creates tables/indexes inside the configured DB.

## 5. HTTP API contract

All JSON responses include `ok` boolean. Server binds loopback. No CORS header. Request timeout sane (e.g., 15s), JSON body limit 10 MB.

### GET `/api/health`
→ `200 {ok:true, service:'finlens', database:'mysql', dbName, serverVersion, schemaVersion:1, time}`; if DB unavailable at request time → `503 {ok:false, error:{code:'db_unavailable', message}}` (health may still report process alive).

### GET `/api/state`
→ `200 {ok:true, state, empty, storage}`.
On DB failure → `503/500 {ok:false, error:{code:'db_error'|'db_unavailable', message}}` with no credentials.

### PUT `/api/state`
Request JSON: `{ "state": <app state object> }`.
→ `200 {ok:true, empty:false, storage}`. Validation failure → `400 {ok:false, error:{code:'invalid_state', message}}`; body too large → `413 {ok:false,error:{code:'payload_too_large',message}}`; invalid JSON → `400 {ok:false,error:{code:'invalid_json',message}}`; wrong content type → `415`; other methods → `405` with `Allow`.

### DELETE `/api/state`
→ `200 {ok:true, empty:true, state:<default state>, storage}`. (Used by Settings clear flows/tests; browser `clearState()` calls this.)

### Static serving
- `GET`/`HEAD` only for `/`, `/index.html`, `/css/**`, `/js/**`; resolve safely under repo root, reject `..`, URL-encoded traversal, null bytes, symlink escapes; 404 otherwise. Explicitly deny `/server/**`, `/docs/**`, `/tests/**`, `/node_modules/**`, `/package.json`, `/package-lock.json`, dotfiles (`.env`, `.gitignore`), `test-results/**`, `PROMPT.md`.
- MIME: html `text/html; charset=utf-8`, js/mjs `text/javascript; charset=utf-8`, css `text/css; charset=utf-8`, ttf `font/ttf`, png/jpg/svg/pdf/xlsx/json as appropriate; `Cache-Control: no-cache` for app assets; `X-Content-Type-Options: nosniff`.
- API 404 for unknown `/api/*` JSON.

## 6. Server module API (for tests/E2E)

ESM `.mjs` files under `server/` (package remains CommonJS-default, so use `.mjs`):

- `server/config.mjs`: `loadConfig(overrides?)` / `getConfig()` → resolved config `{db:{host,port,user,password,name,external}, http:{host,port}, mysql:{port,baseDir,dataDir,mysqldPath}, rootDir, envPath, server:{...}}`. Loads `server/.env` without overriding existing `process.env`. Tests can override DB name/HTTP port via env before import or via `createFinLensServer` options.
- `server/admin.mjs`:
  - CLI when executed directly: `init|start|stop|status|reset|setup-external` (also `ensure` default).
  - exports: `ensureManagedInstance({start:true})`, `stopManagedInstance()`, `managedStatus()`, `ensureDatabases({databases:['finlens','finlens_test','finlens_e2e']})` (create user/grants as needed; returns no secrets), `ensureSchemaFor(dbConfig)`, `setupExternal()`, `resetManagedInstance({yes:true})`.
  - Starting mysqld: spawn detached, `--basedir`, `--datadir`, `--port`, `--bind-address=127.0.0.1`, `--mysqlx=0`, `--skip-log-bin`, `--log-error=<server/mysql-data/error.log>`; poll root TCP connection until ready (up to 30s); initialize with `--initialize-insecure` if data dir has no `mysql` system schema. Handle port-already-running idempotently: if root empty-password connection succeeds, treat as managed running; otherwise clear error about port conflict. No secrets in logs.
- `server/db.mjs`: `createPool(dbConfig)`, `ensureSchema(pool)`, `readState(pool)` → `{state, empty, bytes, updatedAt}`, `replaceState(pool, state)` → `{bytes, updatedAt}`, `resetState(pool)`, `ping(pool)`/`dbInfo(pool)`. Uses `mysql2/promise`.
- `server/app.mjs`: `createFinLensServer(options?)` → `Promise<{server, host, port, url, pool, close(), resetState(), storageInfo()}>`. Options: `{dbConfig, httpPort, httpHost}`. It ensures schema before listening. `close()` closes HTTP server + pool. If port is 0, reports actual `port`.
- `server/server.mjs`: CLI entry for `npm start`: loads config; if not external, `ensureManagedInstance` + ensure DB/user + schema; if external, ensure schema; start server; print concise URL/database line (no password); handle SIGINT/SIGTERM.

## 7. Frontend integration contract (`js/storage.js` + app + views)

- `js/storage.js` keeps pure synchronous helpers unchanged in behavior: `defaultState`, `validateState`, `exportBackup`, `importBackup`, `storageEstimate`, `SCHEMA_VERSION`. `STORAGE_KEY` may remain as legacy constant or be removed if no tests depend on it; localStorage MUST NOT be used for app persistence.
- Async persistence API:
  - `createHttpBackend(opts = {})` where `opts = {baseUrl = '', fetchImpl = fetch, timeoutMs = 12000}` → backend adapter.
  - `async loadState(backend?)`, `async saveState(state, backend?)`, `async clearState(backend?)`.
  - Default backend = HTTP adapter with baseUrl `''` (same origin `/api/state`). Backend adapter shape:
    - `load()` → resolves `{ok:true, state, empty, storage}` or `{ok:false, error, code?}` (never throws for handled errors).
    - `save(state)` → resolves `{ok:true, storage}` or `{ok:false, error, code?}`.
    - `reset()` → resolves `{ok:true, state?, storage?}` or `{ok:false, error}`.
  - `loadState` validates state via `validateState`; invalid server state → `{ok:false, state:defaultState(), error:'Server returned invalid state: ...'}`.
  - `saveState` validates locally first (returns `{ok:false,error}` without calling server if invalid); on success returns `{ok:true, storage}`; server `error.message` surfaced. No localStorage fallback and no silent in-memory-only mode.
  - Friendly network error text must mention that the local FinLens server/MySQL must be running (`npm start`).
- `js/app.js`:
  - `init()` async: icon/theme/static bind; show connecting state; `await FL.storage.loadState()`; on failure render a clear connection-error panel with Retry (`#retry-connect`) and setup hint; don't show onboarding or allow commits. On success set state, `storageInfo`, normalise active month, render dashboard.
  - `commit(mutator)` async, serialized through a promise queue, deep-clones current state, applies mutator, `await FL.storage.saveState(next)`; only updates in-memory state on success; returns `{ok, result?, error?}`; on failure toast error and leave state untouched.
  - All call sites in `app.js`, `categoriesView.js`, `uploadView.js` must `await commit` and convert their listeners/handlers to async where needed; disable save/import buttons while a save is in flight to prevent double submits. Rendering must happen after commit resolves.
  - Settings page replaces localStorage/quota copy with MySQL server/storage info: engine MySQL, database name, server host:port, bytes used, last saved; backup/import/clear flows still work (backup JSON unchanged; clear uses default-state PUT or DELETE through `clearState`). Clear/import confirmation copy updated to mention MySQL database. Sidebar/onboarding privacy copy updated to "stored in your local MySQL database via the local server; nothing leaves this computer." Remove "in this browser"/"no network request"/"without a server" claims.
  - `window.FinLens.app` public methods used by UI/tests remain (icon, showToast, openModal, commit, navigate, exportPdf, exportCsv, exportExcel, openMonth, openEditCategoryModal, etc.); `commit` now returns a Promise. E2E tests calling `FinLens.app.exportPdf(...)` synchronously remain sync (export builders are sync).
- `file://` is no longer supported (API requires HTTP). Docs and tests must reflect that; `npm start` is the run path.
- Upload import flow: after `await commit`, reset preview, navigate; if save fails stay in preview with error toast and button re-enabled.

## 8. Test/verification changes

- Core unit runner `npm test`: storage tests move from fake localStorage backend to async fake backend + validation/backup roundtrip; no DB required. (Main orchestrator will update the storage block in `tests/unit/exports.test.mjs`; backend tests are separate.)
- DB tests `npm run test:db`: real MySQL on managed instance, database `finlens_test`; start from reset schema; test health, empty state, PUT/GET round-trip with sample state (custom categories, rules order, statements/transactions order, special characters/newlines/Unicode/₹, null balances, big values), update ordering, validation errors (400), invalid JSON (400), payload limit (413), method not allowed, DELETE reset, static path traversal denial, static MIME, concurrent snapshot? (optional), restart persistence. Writes `test-results/db-summary.json`; exit code reflects failures.
- Browser E2E: `tests/serve.mjs` must start the real backend via `server/app.mjs` against `finlens_e2e` DB (after ensuring managed instance/DB), on ephemeral HTTP port, and `tests/e2e.mjs` resets state before each scenario (server.resetState() or HTTP DELETE). Fresh browser context no longer guarantees clean data; DB reset does. Update expectations that relied on localStorage (e.g., Settings copy, backup flows still okay), remove/repurpose E2E-19 `file://` scenario to verify server-required behavior (direct file open does not persist / shows connection error) instead of requiring file:// support. Persistence checks remain via reload + DB. All 20 scenarios should pass adapted to MySQL; keep console/pageerror cleanliness.
- `npm run test:all` = core + DB + E2E all green before final report.
- Docs 00–07, 11, 12 and README must be updated for MySQL persistence, async storage, setup/run steps and the superseded no-backend constraint. localStorage references in UI/docs must be removed.

## 9. Security & operational notes

- Bind HTTP to loopback; default MySQL managed port loopback only. No credentials in responses, logs, or client bundle. `.env` git-ignored; `.env.example` committed with placeholders.
- Validate all state server-side; escape identifiers/database names (allowlist regex) before interpolation; DDL cannot use placeholders for identifiers.
- Prepared/bulk parameterized queries for all row data.
- Managed `mysqld` process is left running after the web server stops (so `npm start` is fast next time); `npm run db:stop` stops it. `npm start` should be idempotent and not spawn duplicate instances. Document data dir reset.
- If managed MySQL binaries are missing or the port is occupied by a non-FinLens service, error messages must be actionable and not fall back to localStorage.

## 10. Definition of done for the MySQL switch

1. `npm start` serves the app at `http://127.0.0.1:4173` backed by local MySQL, with all data round-tripping through normalized tables.
2. No app persistence in localStorage; client handles server/DB unavailability transparently with a connection-error screen and retry.
3. `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run test:all` pass against the final code (allowing documented limitations only).
4. Docs/run instructions/final report describe the MySQL architecture, local managed instance, external override, backup/reset steps, and the superseded no-backend requirement.
5. Issue log records the architectural change plus every defect found in the migration and its retest.
