# CONTEXT — Repository root

FinLens is a local-first personal finance and bank statement analyzer. A React UI (`src/`) talks to a local Node/MySQL backend (`server/`) and reuses tested UMD domain logic (`js/`). Tests live under `tests/`, documentation under `docs/`.

## Top-level contents

| Path | What it is / does |
| --- | --- |
| `README.md` | Main project documentation: features, setup, scripts, config, architecture, privacy, issue tracking |
| `BACKLOG.md` | User-editable queue for new changes/issues; agent picks tasks from **Open** and moves them to **Done** |
| `index.html` | Vite entry: mounts `src/main.jsx` and loads classic core modules from `/js/**` plus the PDF font bundle |
| `src/` | React 18 application (views, components, store, theme, browser helpers) |
| `js/` | Authoritative UMD core logic: parsers, categorization, finance/reconciliation, exports, storage validation, demo data, description simplification; plus runtime fonts/pdf worker |
| `server/` | Local Node HTTP server, static serving, auth/sessions/user management, user-scoped `/api/state`, MySQL schema/connection, managed MySQL admin CLI |
| `tests/` | Core unit/integration tests, MySQL backend tests, and React browser E2E suite |
| `docs/` | Current documentation: `run-react-upgrade/` project record and `images/` |
| `dist/` | Generated Vite build (git-ignored). Required at runtime; recreate with `npm run build` |
| `package.json` / `package-lock.json` | Dependencies and npm scripts |
| `vite.config.mjs` | Vite + React build configuration (classic `/js/**` scripts remain external) |
| `.gitignore` | Ignores secrets, runtime data, build/test artifacts and real statements |
| `CONTEXT.md` files | Per-directory guides (this repository convention); start here, then open the directory's `CONTEXT.md` |

## Request flow

1. Browser loads `dist/index.html` (built from `index.html`), classic `/js/**` modules, and the React bundle.
2. React checks `/api/auth/me` + `/api/auth/status`: signed-out users get login/register/first-admin setup; admins get user-management only (never `/api/state`); normal users load their user-scoped state from `/api/state` → local Node server → MySQL `finlens`.
3. User actions mutate a deep-cloned draft and save through the serialized save-first queue in `src/store.jsx`; UI state updates only after the server confirms. Existing legacy data is reserved for `dahiyaprateek27@gmail.com` until that account is created.
4. Parsing/categorization/finance/export operations call `window.FinLens.*` core modules; browser-only libraries (React, AG Grid, Chart.js, pdfjs-dist, xlsx, jsPDF) come from npm and are bundled by Vite.

## Conventions and guardrails

- **Keep financial logic in `js/`** (paise integers, original narrations, reconciliation) and presentation in `src/`. Do not duplicate formulas in React.
- **Do not edit `dist/` by hand**; run `npm run build`. `dist/` is ignored by git.
- **Never commit** `server/.env`, `server/mysql-data/`, `test-results/`, generated E2E fixtures, or real bank statement PDFs (`docs/AccountStatement_*.pdf`).
- **Test databases only:** `finlens_test` (DB tests) and `finlens_e2e` (React E2E). Never reset the runtime `finlens` database from tests.
- The legacy vanilla UI code and legacy E2E suite were removed during cleanup; there is no second UI implementation. Historical pre-React docs are preserved under `docs/planning/`, `docs/testing/` and `docs/records/`, clearly marked as historical.
- Use the directory's `CONTEXT.md` before changing files in that folder.

## Quick commands

- `npm run build` — build `dist/`
- `npm start` — start local server at `http://127.0.0.1:4173`
- `npm test` — core tests
- `npm run test:db` — MySQL backend tests
- `npm run test:e2e` — build + React browser E2E
- `npm run test:all` — build + all suites
