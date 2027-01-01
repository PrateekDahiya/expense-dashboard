# CONTEXT — `src/components/`

Reusable React components shared by the views in `src/views/`. They own UI behaviour and local presentation state; app data and commits come from `src/store.jsx` and core logic from `window.FinLens`.

## Files

| File | What it does |
| --- | --- |
| `Sidebar.jsx` | Primary navigation for normal users. Theme-aware desktop sidebar (expanded 252px / compact 76px rail) and mobile off-canvas labelled drawer (268px); pending badge, tooltips/aria labels, compact toggle, close/backdrop controls; user card with name/email/role + Sign out (compact avatar/title alongside `.privacy-compact`) |
| `Topbar.jsx` | Sticky top bar: view title, theme cycle button, Upload shortcut, and inline `MonthFilter` (custom multi-select popover with counts/pending pills, Select all, Latest only, last-month guard, Esc/outside click, ArrowDown open) |
| `TransactionGrid.jsx` | AG Grid Community wrapper used by Transactions and Dashboard history. Registers modules, builds `themeQuartz` params from CSS variables, defines columns/cell renderers (Date, Description with simplified name + Original button, amounts, Category/source badges, Balance, Ref/UTR, Actions), sorting/column filters/pagination/page sizes, row classes, empty overlay, `window.FinLens.grids[tableId]`, cell-click handling via `e.column.getColId()` (AG Grid 34 API) |
| `TransactionPanel.jsx` | Main filters above an AG Grid: search, category, direction segmented control, status, from/to dates, Clear filters, active chips, “Showing X of Y” meta; passes filtered rows into `TransactionGrid` and keeps column sort/filter intact |
| `EditCategoryModal.jsx` | Categorize/edit modal: transaction context with simplified + original narration, direction-aware quick picks, category select, “Remember as a rule” builder (pattern/match/direction/apply-now/preview), validation and save |
| `NarrationModal.jsx` | “Original narration” viewer showing exact raw `description`, copy button, amount/type/channel context |
| `DrillModal.jsx` | Chart drill-down list (transactions contributing to a clicked metric) with optional “Open in Transactions” filter action and Original narration access |
| `charts.jsx` | Chart.js React wrapper (`ChartCanvas`), `chartTokens()` reading CSS variables, shared `baseTooltip` formatter, `legend` helper; exposes `window.Chart = Chart` for debugging/E2E |
| `Modal.jsx` | Accessible modal portal (`role=dialog`, focus restore/trap, Escape/backdrop close, close button) and `ConfirmDialog` wrapper with busy state/test ids |

## Conventions

- Components don’t call `/api/state` directly; use `useApp().commit(mutator)` from `src/store.jsx`.
- Keep `data-testid` attributes stable; E2E scenarios rely on them (e.g. `month-filter-btn`, `transactions-grid`, `edit-category-modal`, `grid-empty-overlay`).
- AG Grid cell buttons do not have per-button handlers; `TransactionGrid` maps clicks to the right action in `onCellClicked` — keep column ids (`actions`, `description`) consistent.
- `TransactionGrid` renders an explicit `.grid-empty-overlay` based on the displayed row count so combined main + column filters show a clear empty state.

## Related docs

- `src/CONTEXT.md` for store/state/theme
- `src/views/CONTEXT.md` for where each component is mounted
- `tests/react-e2e/CONTEXT.md` for selector/scenario expectations
