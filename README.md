# FinLens

FinLens is a **local-first personal finance and bank statement analyzer**. It imports monthly bank statements (PDF, CSV, XLS/XLSX), extracts every transaction exactly as written, reconciles totals against the bank's opening/closing balances, categorizes spending, and presents a multi-month dashboard, AG Grid transaction tables, monthly reports, exports and a printable PDF report.

Everything runs on your computer: a React UI served by a local Node.js server with a local MySQL 8 database. Nothing is sent to the cloud.

![FinLens dashboard in light theme](docs/images/dashboard-light.png)

## Features

- **Accounts, login & roles** — local multi-user accounts with registration, login/logout, scrypt-hashed passwords and HttpOnly sessions. Every user gets an isolated workspace (statements, transactions, categories, rules, settings). A one-time setup creates the first **admin**; admins manage user accounts only and are blocked from all transaction data (`/api/state` returns 403). Existing data is reserved for and automatically claimed by `dahiyaprateek27@gmail.com` when that account is created.
- **Statement import** — drag-and-drop PDF, CSV, XLS/XLSX; preview rows, edit metadata/balances, review duplicate matches and choose exactly what to import. Password-protected PDFs are unlocked in-browser and the password is never saved.
- **Exact financial logic** — integer paise arithmetic, preservation of raw narrations, duplicate detection, and reconciliation (`opening + credits - debits = closing`). Ambiguous transfers wait for you instead of being auto-guessed.
- **Dashboard** — monthly or multi-month stats, compact reconciled-status chip (detailed banner appears only for mismatches/unavailable balances/warnings), pending confirmations, income/refund breakdown, Rent/Tiffin spotlights, Other Expenses breakdown, recent transactions and complete history.
- **Multi-select month filter** — custom popover with transaction counts, pending pills, Select all / Latest only and a last-month guard. Dashboard, Transactions and Categories aggregate the selected months; Reports restrict to them; CSV/Excel combine them; multi-month PDF exports as one integrated combined report (pending months open the chooser with per-month or ready-months options).
- **AG Grid transaction tables** — search/category/direction/status/date filters stay above the grid; sorting, column filters, pagination, page size, column resize/reorder and pinned actions live in AG Grid. Used on Transactions and Dashboard history.
- **Categories & rules** — built-in categories, custom categories, remembered categorization rules, rule CRUD and apply-now behavior.
- **Simplified narration display** — readable names (for example `UPI/DR/412021/ZOMATO` → `Zomato`) with channel/type metadata and an **Original narration** modal/copy action. Stored data, categorization input, reconciliation and PDF narrations remain original; CSV/Excel exports add `Simplified Name` and `Channel` columns.
- **Reports** — month-over-month comparison, income vs expenses, net cash flow, rent/tiffin trends and category spending by month; clickable charts open transaction details.
- **PDF report** — formal monthly PDF with pending-item gating. Multi-month selections with all months ready download as one integrated combined PDF (`FinLens_Report_<oldest>_to_<newest>.pdf`: combined overview, month-by-month summary, category matrix, rent/tiffin/income/reconciliation and combined transaction history — not separate monthly reports concatenated); with mixed pending items the chooser allows one month at a time or combining all ready months.
- **Themes & layout** — light/dark/system theme applied to the app, sidebar, charts and AG Grid; theme-aware sidebar; desktop expanded or compact icon rail; mobile labelled drawer; hash-based tab routing that survives refresh.
- **Backup & restore** — JSON backup export/import and CLEAR-gated full reset. Backups are not encrypted and contain all transactions, so keep them private.

## Tech stack

- **Frontend:** React 18, Vite, AG Grid Community 34 (`ag-grid-react`), Chart.js, lucide-react, jsPDF + autoTable, SheetJS (`xlsx`), `pdfjs-dist`.
- **Core logic:** tested UMD modules under `js/**` (parsing, categorization, reconciliation, finance, exports, storage validation, demo data, description simplification).
- **Backend:** Node.js ESM HTTP server (`server/`), MySQL 8 normalized schema via `mysql2`, per-user workspaces with auth/admin APIs, local-only `/api/state` API, Node built-in `crypto.scrypt` password hashing and hashed session tokens.
- **Tests:** custom Node test runner (`tests/unit`, `tests/server`) and Playwright-core browser tests (`tests/react-e2e`) against a real Node server and MySQL.

## Requirements

- **Node.js 20+** (tested on Node 24.16)
- **MySQL 8.0+** installed locally when using the default managed-instance mode (tested with MySQL 8.0.46; the server starts a dedicated local `mysqld` on port `3307` and stores data in `server/mysql-data/`, which is git-ignored). An external MySQL server can be configured instead.
- Chrome or Edge installed for browser E2E tests.

## Quick start

```powershell
# 1. Install dependencies
npm install

# 2. Build the React UI (required; dist/ is git-ignored and generated locally)
npm run build

# 3. Start FinLens (initializes the managed local MySQL instance on first run if needed)
npm start
```

Open **http://127.0.0.1:4173**.

On first visit you can create the one-time **administrator** account (manages users only; cannot open any transactions) or register a normal **user** account; each user gets their own isolated workspace. Existing statements/transactions in the runtime database are preserved and automatically assigned to **`dahiyaprateek27@gmail.com`** when that account is created/registered.

On first run, `npm start` ensures the managed MySQL instance/databases/user/schema exist and writes generated credentials to `server/.env` (git-ignored). You can also run the setup explicitly:

```powershell
npm run db:init      # initialize managed MySQL + schema (idempotent)
npm run db:status    # check managed instance/database state (no secrets printed)
npm run db:start     # start managed MySQL only
npm run db:stop      # stop managed MySQL
```

> FinLens requires the local HTTP server. Opening `index.html` via `file://` is not supported because the app needs the local API/MySQL backend.

### Using an external MySQL server

Copy `server/.env.example` to `server/.env`, set `FINLENS_DB_EXTERNAL=1` and your connection values, then run `node server/admin.mjs setup-external` and `npm start`. Database names used by the app/tests: `finlens` (runtime), `finlens_test` (DB tests), `finlens_e2e` (browser E2E).

### Managed MySQL detection

If `mysqld` is not auto-detected, set `FINLENS_MYSQLD` or `FINLENS_MYSQL_BASEDIR` in `server/.env` (Windows defaults check `C:\Program Files\MySQL\MySQL Server 8.x\bin\mysqld.exe`). If another service is already using port 3307, change `FINLENS_MYSQL_PORT` and `FINLENS_DB_PORT` or use external mode. `npm run db:reset -- --yes` is destructive and deletes the managed data directory.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run build` | Build React UI with Vite into `dist/` |
| `npm start` / `npm run serve` | Start local server (and managed MySQL/schema if needed) at `http://127.0.0.1:4173` |
| `npm run db:init` | Initialize managed MySQL instance, databases, app user and schema |
| `npm run db:start` / `db:stop` / `db:status` | Manage/inspect the local managed MySQL instance |
| `npm run db:reset -- --yes` | Destructively reset the managed MySQL instance and databases |
| `npm test` | Core unit/integration/export tests (125 tests) |
| `npm run test:db` | MySQL backend tests against `finlens_test` (35 tests) |
| `npm run test:e2e` | Build UI, then run React browser E2E against `finlens_e2e` (28 scenarios) |
| `npm run test:all` | Fresh build + core + DB + React E2E |

Tests reset only the test databases (`finlens_test` and `finlens_e2e`); the runtime `finlens` database is not touched. Browser E2E uses system Chrome/Edge and requires the MySQL managed instance to be available. Latest recorded result: **188 passed, 0 failed** (125 core + 35 DB + 28 E2E).

## Configuration

Copy `server/.env.example` to `server/.env` for local overrides (never commit `server/.env`). Environment variables override file values. Common keys:

| Variable | Default | Purpose |
| --- | --- | --- |
| `FINLENS_DB_HOST` / `FINLENS_DB_PORT` | `127.0.0.1` / `3307` | MySQL connection host/port |
| `FINLENS_DB_USER` / `FINLENS_DB_PASSWORD` | `finlens` / generated | App DB credentials |
| `FINLENS_DB_NAME` | `finlens` | Runtime database |
| `FINLENS_DB_EXTERNAL` | `0` | Set `1` to use an external MySQL server |
| `FINLENS_HTTP_HOST` / `FINLENS_HTTP_PORT` | `127.0.0.1` / `4173` | Web server bind address/port |
| `FINLENS_MYSQL_PORT` | `3307` | Managed MySQL instance port |
| `FINLENS_MYSQLD` / `FINLENS_MYSQL_BASEDIR` | auto-detected | Managed `mysqld` path/base directory |

### Toast notifications

The default mode shows only **important** notifications (imports, exports/PDF downloads, backup/restore, clear/delete statement, sample load, data-changing rules/delete warnings, and all errors). Minor confirmations such as theme changes, sidebar compact/expand, date-order changes, rule toggles and narration copy are silent.

For debugging or tests, override the mode with a query parameter (`/?toasts=all` or `/?toasts=off`) or set `window.FINLENS_TOAST_MODE = 'all' | 'important' | 'off'` before the app loads. Default is `important`.

## How it works

```text
Browser
  index.html
    ├── classic /js/** core modules (parsers, categorization, finance, exports, storage, demo, description)
    └── React app src/** (Vite bundle in dist/assets/**)
          │  window.FinLens core APIs + React state/commit queue
          ▼
Local Node server server/app.mjs  ──►  /api/state (GET / PUT / DELETE)
          │
          ▼
Local MySQL 8 database finlens (normalized statements/transactions/categories/rules/settings)
```

- Financial math is kept in tested paise-based core modules; React handles presentation and interactions.
- State saves go through a serialized save-first commit queue: the UI only adopts a change after the backend confirms it.
- `settings.selected_months` and `settings.sidebar_mode` are additive MySQL columns; `activeMonth` remains the newest selected month. Active tabs are represented by URL hash (`#/dashboard`, `#/transactions`, …).
- PDF parsing runs in-browser with `pdfjs-dist`; encrypted PDFs use an in-memory buffer and a password only for that unlock attempt.
- `server/app.mjs` serves `dist/index.html`, `dist/assets/**`, and core `/js/**` modules/fonts/worker; sensitive/server/docs/test paths are denied.

## Project structure

```text
index.html                 Vite entry (root div + classic core scripts + src/main.jsx)
src/                       React UI
  components/              Sidebar, Topbar/month filter, TransactionGrid, TransactionPanel, modals, charts
  views/                   Auth (login/register/setup-admin), Admin (users only), Dashboard, Upload, Transactions, Categories, Reports, Settings
  lib/                     formatting, hash routing, downloads, transaction filters
  store.jsx                app state, commit queue, theme, connection screen
  theme.css                light/dark tokens, sidebar/layout, AG Grid overrides, responsive CSS
js/                        Core UMD modules (authoritative logic)
  parser/                  CSV, Excel, PDF, tabular parsers
  categorization/          built-in rules + category engine
  finance/                 calculations, reconciliation, duplicates
  description.js           simplified display name/channel derivation
  exports.js               CSV/Excel/PDF builders
  storage.js               validation/backup + async HTTP storage
  demo.js                  sample data (Oct–Dec 2025)
server/                    Local Node HTTP server, auth/session/user management, MySQL admin/config, managed instance
  app.mjs, db.mjs, auth.mjs, server.mjs, admin.mjs, config.mjs, .env.example
tests/                     Core tests (run-tests.mjs, unit/), MySQL tests (server/), React E2E (react-e2e/)
docs/                      Current documentation: run-react-upgrade/ project record + images/
dist/                      Generated UI build (git-ignored; created by npm run build, served locally)
CONTEXT.md                 Per-directory CONTEXT.md files explain each folder's contents and purpose
```

Each important directory has a `CONTEXT.md` describing what lives there, what it does, and how it relates to the rest of the app. Start with the root [CONTEXT.md](CONTEXT.md) and [docs/README.md](docs/README.md).

## Supported statement formats

- **CSV / XLS / XLSX:** tabular headers are detected automatically; preview shows parsed rows and balance metadata.
- **Text PDFs:** common column layouts plus SBI Statement Summary layout; password-protected PDFs supported.
- **Scanned PDFs:** not supported (no OCR) — export CSV/Excel from the bank instead. FinLens stops with a typed error rather than guessing.
- **Currencies/format:** Indian rupee display with `en-IN` grouping; internal math in paise.

## Feedback / backlog

Add changes or bugs you find to [`BACKLOG.md`](BACKLOG.md) under **Open**; the agent can pick tasks from there in follow-up runs without needing to be interrupted.

## Documentation

- [React upgrade run report](docs/run-react-upgrade/final-report.md)
- [Important decisions](docs/run-react-upgrade/decisions.md)
- [Issue log](docs/run-react-upgrade/issue-log.md)
- [Test plan](docs/run-react-upgrade/test-plan.md) and [test results](docs/run-react-upgrade/test-results.md)
- [UX review and issue list](docs/ux-review/README.md)
- [User accounts + combined PDF feature plan](docs/feature-plans/user-accounts-and-combined-pdf.md)
- [Documentation index](docs/README.md)

## Issue tracking

No open issues are currently tracked. The React migration issues and dashboard follow-ups (category-wise expense tooltip amount, Other Expenses progress lines, Recent Transactions spacing) are documented with fixes and regression coverage in [issue-log.md](docs/run-react-upgrade/issue-log.md).

## Privacy and data safety

- The server binds to loopback (`127.0.0.1`) by default; statement processing and storage stay local.
- `server/.env`, the managed MySQL data directory, uploaded statement PDFs in `docs/`, and test artifacts are git-ignored.
- Backup files are unencrypted JSON containing all transactions; store them privately.
- Passwords are stored only as scrypt hashes; session cookies are HttpOnly and session tokens are stored hashed. Admins cannot access `/api/state` or any user's financial data.
- Do not commit real bank statements, passwords or `.env` files.
