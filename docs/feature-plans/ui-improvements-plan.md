# UI Improvements Implementation Plan (UI-01 … UI-16)

Status: **Implemented & verified** (UI-01…UI-16; see `docs/ux-review/ui-improvements.md` implementation summary)
Source list: [`docs/ux-review/ui-improvements.md`](../ux-review/ui-improvements.md)

## Guardrails

- UI/UX polish only: no new financial features, no API/DB schema changes, keep all existing data-testid hooks/behaviours and mobile no-overflow guarantee.
- Keep React presentation layer in `src/**`; charts remain driven by core summaries (`window.FinLens.*`).
- All existing E2E flows (R01–R28) must stay green; update tests only for intentional interaction changes (e.g. opening a profile menu or optional filters popover) while preserving coverage.
- Light + dark themes and desktop (1440) + mobile (390) must remain polished; preserve keyboard/Escape/outside-click behaviour for menus/popovers.
- Grid density preference is a UI-only preference (module state, session-scoped) — no MySQL schema change.

## Mapping

| ID | Plan |
| --- | --- |
| UI-01 | Sidebar: replace permanent user card/button with compact profile row (avatar, name, role) opening a popover menu (email, role, Sign out; compact rail avatar opens same menu). Keep `logout-btn` accessible in menu; preserve `.privacy-compact` privacy card. Outside click/Escape/aria-expanded. |
| UI-02 | Admin mobile: stacked user cards ≤760px (avatar, name, full email wrapping/break-word safely, role/status pills, meta, action buttons/menu); desktop table stays. |
| UI-03 | Admin desktop: summary chips (total users/admins/disabled) above table; actions in a no-wrap row/kebab-friendly compact group; constrain content width; truncate/tooltip long emails. |
| UI-04 | Toasts: move to top-center just below the floating topbar (desktop and mobile), compact pill style; keep close target ≥24px, no overlap with pagination/forms. |
| UI-05 | Dashboard: add sticky/inline section-jump chips (Overview, Charts, Breakdown, History) and tighten vertical rhythm; rebalance Other Expenses/Income area (avoid deep empty column by moving Recent Transactions under the shorter column or using balanced grid); keep full history rendered by default for tests. |
| UI-06 | Charts: scriptable gradient fills for bar/area datasets, lighter dashed grid, larger ticks; soften dark palette (mint/coral vs neon); compact chart height when single-month; keep click/drill handlers & Chart.js instances working. |
| UI-07 | Dashboard stat cards: subtle grouping (Balances / Cash flow / Income & spending) via grouped layout or group labels/dividers; keep 8 `.stat-card` elements and aria/testids/values; tone color dominance while preserving positive/negative semantics. |
| UI-08 | Category-wise Expenses chart: default top 8 categories + “Other” bucket; “Show all categories” toggle; Other drill/filter covers all remaining categories; preserve Rent first for sample/tooltip tests. |
| UI-09 | Transactions desktop toolbar: compact single-row/wrapping layout with smaller gaps/padding; keep search/category/direction/status/from/to inputs directly accessible (no hidden required controls) + inline meta; mobile “More filters” unchanged. |
| UI-10 | AG Grid density toggle (Comfortable/Compact) in Transactions toolbar; compact rowHeight 54 and tighter cell padding via CSS class, 64 default; session-scoped module state; preserve grid APIs/actions/pagination. |
| UI-11 | Grid summary/footer: merge “Showing X of Y” into toolbar/meta area with active chips; show filtered totals (debits, credits, net) in grid footer/meta; keep `tx-meta-<tableId>` text/count assertions. |
| UI-12 | Reports: compact single-month mode (shorter charts, tighter KPI cards), KPI icons/accents, clearer table zebra/hover, keep “Add a second month” hint once; mobile layout remains no-overflow. |
| UI-13 | Categories: group cards into collapsible sections (Expenses, Income, Excluded, Custom first) with counts, more varied icons per kind, stronger custom accent; keep search filter and all category cards visible by default (expanded). |
| UI-14 | Settings: centered max-width layout with in-page section nav/dividers (Appearance, Storage & backup, How totals work, Statements); keep all controls visible and testids working; slightly larger helper text. |
| UI-15 | Auth/Admin forms: password show/hide buttons (aria-label, data-testid), password strength/requirements hint, inline field validation feedback (keep server error banner), tighter mobile auth spacing, sticky admin modal footer on mobile. |
| UI-16 | Global polish: raise smallest helper text sizes, page/section fade transitions (respect reduced motion), skeleton shimmer for initial auth/state loading, unified empty-state styling and focus rings, subtle scroll behaviour. |

## Verification

- `npm run build`
- `npm test` (core unchanged)
- `npm run test:e2e` (R01–R28 green; update selectors/flows only where profile menu/filter layout intentionally changes, preserving assertions)
- Re-capture/inspect desktop light/dark + mobile screenshots; verify no horizontal overflow and no console errors.
- Update docs (`docs/ux-review/ui-improvements.md` mark IDs Done with notes), `docs/run-react-upgrade/change-log.md`, `test-results`/final report counts if changed, CONTEXT files for new files; commit/push.
