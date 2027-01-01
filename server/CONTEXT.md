# CONTEXT — `server/`

Local-only backend for FinLens: a Node.js ESM HTTP server serving the built React UI and core `/js/**` assets, persisting the full app state in MySQL 8 through `/api/state`, plus a managed local MySQL lifecycle CLI. No framework or external services.

## Files

| File | What it does |
| --- | --- |
| `server.mjs` | `npm start` entry: loads config, ensures managed MySQL/databases/schema (unless external), starts HTTP server, prints URL/database (no secrets), handles shutdown signals |
| `auth.mjs` | Auth/session/user-management core: scrypt password hashing + timing-safe verify, opaque session tokens (only SHA-256 hash stored), HttpOnly cookie helpers, first-admin bootstrap, public registration (always `user`), login/logout/me, admin user CRUD with self/last-admin guards, and legacy owner claim (`LEGACY_OWNER_EMAIL = dahiyaprateek27@gmail.com`) |
| `app.mjs` | `createFinLensServer` / request handler: JSON body limits/content-type checks, `/api/health`, `/api/auth/*` + `/api/admin/users*` routes, authenticated user-scoped `/api/state` GET/PUT/DELETE (401 unauthenticated, 403 admin), storage metadata, static serving (`dist/index.html`, `/assets/**` from `dist`, core `/js/**` from repo root), security headers, path traversal/sensitive-path denials, method 405s; exposes test reset hooks (`resetAll`/`resetState`) |
| `db.mjs` | MySQL pool + schema: `users`, `user_sessions`, `user_settings`; normalized per-user tables statements/transactions/custom_categories/rules with nullable `user_id`; additive idempotent `ensureSchema` migration; state read/save/reset scoped by user id; legacy settings migration source; test-only `resetAllData` (refuses non-test DBs); reuses `js/storage.js` validation/default/backup rules |
| `admin.mjs` | Managed local MySQL CLI/API: `init|start|stop|status|reset --yes|setup-external`, data dir initialization under `server/mysql-data/`, database/user provisioning, `.env` generation with random password, no secrets in status output |
| `config.mjs` | Config loader: `server/.env` + process env, defaults (`127.0.0.1`, HTTP `4173`, managed MySQL `3307`, DB `finlens`), external-mode switch, auto-detection of `mysqld` paths |
| `.env.example` | Template for local configuration; copy to `server/.env` (git-ignored). Never commit real credentials |

## API contract

- `GET /api/health` → `{ ok, service, database, dbName, serverVersion, schemaVersion, time }` (no secrets; public)
- Auth (cookie `finlens_session`, HttpOnly, SameSite=Lax, 7 days):
  - `GET /api/auth/status` (public) → `{ ok, hasUsers, hasAdmin }`
  - `POST /api/auth/setup-admin` `{ name?, email, password }` → creates the first **admin** only when none exists (409 `admin_exists` afterwards); sets session cookie
  - `POST /api/auth/register` `{ name?, email, password }` → creates role `user` + session; 409 `duplicate_email`
  - `POST /api/auth/login` `{ email, password }` → session; generic 401 `invalid_credentials`; 403 `account_disabled`; `POST /api/auth/logout`; `GET /api/auth/me`
- Admin-only (`role=admin`; admins never get financial data): `GET/POST /api/admin/users`, `PATCH/DELETE /api/admin/users/:id` (name/email/role/status/password reset, enable/disable/delete; self + last-admin guards). Safe user shape: `{ id, name, email, role, status, createdAt, updatedAt, lastLoginAt }`.
- `GET /api/state` (role `user` only; 401 unauthenticated, 403 admin) → `{ ok, state, storage, empty }` scoped to session user
- `PUT /api/state` → validates body (10 MB limit, JSON content type, schema validation), persists normalized tables for the session user, returns saved state/storage; 400/401/403/413/415/503 typed errors
- `DELETE /api/state` → resets the session user's workspace only; never global reset via API. Tests use test-only `resetAll` hooks on `finlens_test` / `finlens_e2e`; runtime `finlens` is never reset.
- Legacy unowned rows (`user_id IS NULL`) are claimed only when account `dahiyaprateek27@gmail.com` is created (register or admin create); other users/admin never see them.
- Static: `/` and `/index.html` → `dist/index.html` (503 with build hint if missing); `/assets/**` → `dist/assets/**`; `/js/**` → repo-root core modules, worker and fonts. Other paths (server/docs/tests/node_modules/root files) are denied.

## Data & safety

- Runtime database `finlens`; test databases `finlens_test` (DB tests) and `finlens_e2e` (React E2E). Schema changes must be additive/idempotent; never reset runtime data automatically. Auth migration adds users/sessions/user_settings + nullable `user_id` columns; existing rows remain until `dahiyaprateek27@gmail.com` is created.
- `server/.env`, `server/mysql-data/` and logs are git-ignored. Managed `mysqld` data lives in `server/mysql-data/`; `npm run db:reset -- --yes` is destructive.
- Server binds to loopback by default and must stay local-only; no telemetry/cloud calls.

## Related docs

- `tests/server/CONTEXT.md` (DB/static/security tests)
- `server/.env.example`, root `README.md` (quick start/config)
- `js/storage.js` for shared state validation
