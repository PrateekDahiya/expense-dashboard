# CONTEXT — `src/` (React application)

React 18 single-page UI for FinLens. Vite builds this folder into `dist/assets/**`; `index.html` loads the core `/js/**` modules first, so React code consumes them through `window.FinLens`.

## Contents

| File / dir | Purpose |
| --- | --- |
| `main.jsx` | React root; mounts `<AppProvider><App /></AppProvider>` into `#root` |
| `App.jsx` | App shell: sidebar + topbar + active view, hash routing (`#/dashboard` …), mobile drawer, compact sidebar toggle, connection-aware rendering |
| `store.jsx` | App context/state, `sanitizeState` (normalizes `selectedMonths`, `sidebarMode`, `theme`, `dateOrder`), serialized save-first `commit` queue, server connect/retry, toasts, theme effect (`data-theme`), connection/error screen |
| `api.js` | Thin wrappers around `FinLens.storage.loadState` / `saveState` (`GET`/`PUT /api/state`) |
| `theme.css` | All application CSS: design tokens (light/dark), shell/sidebar/topbar, cards/forms/tables/modals, charts, AG Grid overrides, responsive breakpoints (compact >960px, mobile drawer ≤960px, phone ≤640px) |
| `icons.jsx` | lucide-react icon wrapper and `VIEW_ICONS` map |
| `components/` | Reusable UI pieces (see `components/CONTEXT.md`) |
| `views/` | One component per top-level tab (see `views/CONTEXT.md`) |
| `lib/` | Browser-only helpers for formatting, routing, downloads and transaction filtering (see `lib/CONTEXT.md`) |

## State and data flow

- `AppProvider` loads state once on mount via `connect()`. While state is null it renders the connection screen; on failure it shows Retry.
- `commit(mutator)` deep-clones current state, runs the mutator on a draft, sanitizes, saves to the server, and only then calls `setState`. Calls are serialized through a promise chain. Failed saves show a toast and leave state/modal untouched.
- `window.FinLens.react.getState()` is kept updated for tests/debugging. `window.FinLens.grids[tableId]` exposes AG Grid APIs.
- Derived summaries always come from the core module: `window.FinLens.calculations.summarizeSelection(state, state.settings.selectedMonths)`.
- Theme is applied to `<html data-theme="light|dark">`; charts and AG Grid rebuild from computed CSS tokens when the theme changes.

## Boundaries

- React does **not** parse files, categorize transactions, reconcile balances, or build CSV/Excel/PDF bytes itself; it calls `js/**` via `window.FinLens` or the thin wrappers in `lib/download.js` and `views/UploadView.jsx`.
- Do not add a second copy of business rules here. If a calculation rule changes, change `js/` and unit tests.
- Keep stable `data-testid` attributes used by `tests/react-e2e` when editing UI.
- CSS tokens live in `theme.css`; AG Grid colors are built from those tokens in `components/TransactionGrid.jsx`.

## Related docs

- Root `README.md` for features/setup
- `src/components/CONTEXT.md`, `src/views/CONTEXT.md`, `src/lib/CONTEXT.md`
- `js/CONTEXT.md` for the core APIs consumed here
