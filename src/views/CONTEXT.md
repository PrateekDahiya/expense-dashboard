# CONTEXT — `src/views/`

Top-level tab views. `src/App.jsx` picks one based on the URL hash and wraps it in the app shell/topbar. Views read state from `useApp()` and must keep money math in the core `js/finance` modules.

## Files

| File | View / hash | What it does |
| --- | --- | --- |
| `AuthView.jsx` | Signed out (no app hash) | Branded auth screen: setup-admin (only when no admin exists, explains admin cannot view transactions), login, register (always role user); validation/errors/busy states |
| `AdminView.jsx` | Admin shell (`#/users`, admin only) | User management ONLY — list safe user fields, add/edit user, role, reset password, enable/disable, delete (confirm), self/last-admin guard errors, sign out; no financial UI/data/calls |
| `DashboardView.jsx` | Dashboard (`#/dashboard`) | Onboarding/sample loader when empty; combined-selection hero with compact reconciled chip (tooltip has equation + per-month status) and conditional reconciliation banner only for mismatch/unavailable/warnings; 8 stat cards + strip; pending confirmations panel; 5 Chart.js charts (income/expenses, expense distribution, cash-flow line, debits/credits, category-wise expenses) with drill modals and cash-flow month click; Rent/Tiffin spotlights; Other Expenses breakdown; Income & Refunds; Recent Transactions; Complete Transaction History AG Grid; Export menu (CSV/Excel); PDF download/chooser; edit/narration modals |
| `UploadView.jsx` | Upload Statement (`#/upload`) | Dropzone/file input; local parsing with bundled `pdfjs-dist` + `xlsx` + core parser; PDF password prompt (in-memory only, `autoFocus`); typed error panel; preview table with duplicate badges/include checkboxes; editable statement metadata/balances; import to MySQL and navigate to dashboard |
| `TransactionsView.jsx` | Transactions (`#/transactions`) | Selected-month(s) transaction panel (main filters + AG Grid), Export CSV/Excel buttons, EditCategoryModal + NarrationModal |
| `CategoriesView.jsx` | Categories & Rules (`#/categories`) | Category cards with usage totals for selected months; add/edit/delete custom categories; saved rules table with add/edit/toggle/delete + apply-now; built-in rule reference; category/rule modals and confirmations |
| `ReportsView.jsx` | Monthly Reports (`#/reports`) | Restricted to selected months: KPI cards, 4 charts (income/expenses, net cash flow, rent/tiffin, stacked category trends), month-over-month comparison table, category trend table; month links/chart clicks switch selection and open dashboard |
| `SettingsView.jsx` | Settings (`#/settings`) | Appearance (theme/date order/sidebar mode), MySQL storage info/status, backup export/import, statement list/delete, CLEAR-gated reset modal, explanatory “How totals work” cards |

## Shared behaviour

- **Selected months:** every month-aware view uses `selectedMonths` from `useApp()` and calls `FinLens.calculations.summarizeSelection` / selection-aware trends/category usage. Never read only `settings.activeMonth` except as the normalized newest month.
- **Pending gate:** single-month PDF export is disabled while pending items exist; multi-month PDF opens a chooser where pending months are disabled. Pending items are resolved through `EditCategoryModal` (optional remembered rule).
- **Simplified descriptions:** display via `simplifyDescription` from `src/lib/format.js`; raw `transaction.description` stays untouched and is shown in Original narration / Edit modals.
- **Saving:** all mutations go through `commit`; views wait for success before closing modals or navigating. Do not mutate state objects directly. All state is per signed-in normal user (`role=user`); admins never render these views and the server returns 403 on `/api/state`.
- **Exports:** use `src/lib/download.js` (which calls `js/exports.js` builders). PDF stays per-month and original-narration-based.

## Related docs

- `src/CONTEXT.md`, `src/components/CONTEXT.md`, `src/lib/CONTEXT.md`
- Core formulas: `js/CONTEXT.md` and `js/finance/CONTEXT.md`
- Acceptance scenarios: `docs/run-react-upgrade/test-plan.md`, `tests/react-e2e/CONTEXT.md`
