# CONTEXT — `server/`

Local-only backend for FinLens: a Node.js ESM HTTP server serving the built React UI and core `/js/**` assets, persisting the full app state in MySQL 8 through `/api/state`, plus a managed local MySQL lifecycle CLI. No framework or external services.

## Files

| File | What it does |
| --- | --- |
| `server.mjs` | `npm start` entry: loads config, ensures managed MySQL/databases/schema (unless external), starts HTTP server, prints URL/database (no secrets), handles shutdown signals |
| `app.mjs` | `createFinLensServer` / request handler: JSON body limits/content-type checks, `/api/health`, `/api/state` GET/PUT/DELETE, storage metadata, static serving (`dist/index.html`, `/assets/**` from `dist`, core `/js/**` from repo root), security headers, path traversal/sensitive-path denials, method 405s |
| `db.mjs` | MySQL pool + schema: normalized tables for settings/statements/transactions/categories/rules, additive settings columns `selected_months` JSON NULL and `sidebar_mode` VARCHAR(12) DEFAULT 'expanded', idempotent `ensureSchema` migration, state load/save/reset helpers, reuses `js/storage.js` validation/default/backup rules |
| `admin.mjs` | Managed local MySQL CLI/API: `init|start|stop|status|reset --yes|setup-external`, data dir initialization under `server/mysql-data/`, database/user provisioning, `.env` generation with random password, no secrets in status output |
| `config.mjs` | Config loader: `server/.env` + process env, defaults (`127.0.0.1`, HTTP `4173`, managed MySQL `3307`, DB `finlens`), external-mode switch, auto-detection of `mysqld` paths |
| `.env.example` | Template for local configuration; copy to `server/.env` (git-ignored). Never commit real credentials |

## API contract

- `GET /api/health` → `{ ok, service, database, dbName, serverVersion, schemaVersion, time }` (no secrets)
- `GET /api/state` → `{ ok, state, storage: { engine, database, host, port, bytes, updatedAt }, empty }`
- `PUT /api/state` → validates body (10 MB limit, JSON content type, schema validation), persists normalized tables, returns saved state/storage; 400/413/415/503 typed errors
- `DELETE /api/state` → resets tables to default state (tests use `finlens_test` / `finlens_e2e`; runtime `finlens` should not be reset casually)
- Static: `/` and `/index.html` → `dist/index.html` (503 with build hint if missing); `/assets/**` → `dist/assets/**`; `/js/**` → repo-root core modules, worker and fonts. Other paths (server/docs/tests/node_modules/root files) are denied.

## Data & safety

- Runtime database `finlens`; test databases `finlens_test` (DB tests) and `finlens_e2e` (React E2E). Schema changes must be additive/idempotent; never reset runtime data automatically.
- `server/.env`, `server/mysql-data/` and logs are git-ignored. Managed `mysqld` data lives in `server/mysql-data/`; `npm run db:reset -- --yes` is destructive.
- Server binds to loopback by default and must stay local-only; no telemetry/cloud calls.

## Related docs

- `tests/server/CONTEXT.md` (DB/static/security tests)
- `server/.env.example`, root `README.md` (quick start/config)
- `js/storage.js` for shared state validation
