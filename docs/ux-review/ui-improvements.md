# FinLens UI Improvement Proposals

Session date: 2026-01-01
Status: **All UI-01…UI-16 implemented and verified** (see implementation summary at bottom)
Scope: visual/UX improvements only (no new finance features). Reviewed fresh screenshots of Auth setup/login, Admin shell + modal, Desktop light/dark Dashboard/Transactions/Upload/Categories/Reports/Settings, plus current mobile auth/admin/dashboard captures.
Evidence screenshots: local git-ignored `test-results/ui-review/` and `test-results/react-e2e/` (not committed).

## Priority picks (recommended first)
- **UI-01** Profile/user menu in sidebar instead of tall user card
- **UI-02** Mobile admin users as cards (fix email mid-word wrap + wrapping actions)
- **UI-05** Rebalance Dashboard empty space / reduce very long page
- **UI-06** Chart visual polish (gradient fills, calmer dark palette, compact single-month charts)
- **UI-09** Compact Transactions filter toolbar on desktop
- **UI-12** Reports single-month layout rebalance
- **UI-15** Auth password show/hide + strength meter

## Full list

| ID | Area | What we see now | Proposed UI improvement | Effort | Impact |
| --- | --- | --- | --- | --- | --- |
| UI-01 | Sidebar — user area | User card at bottom shows truncated email (`preview-…`) plus Sign out button; compact rail loses name/email context except tiny avatar. | Replace card + button with a compact profile row (avatar + name + role) that opens a small menu: email, role, theme shortcut, Sign out. Compact rail shows avatar button with same menu. Cleaner footer, no truncated email. | M | High |
| UI-02 | Admin — mobile users | Table keeps desktop columns at 390px: email wraps mid-word (`mobile-admin@finle ns.test`), action buttons wrap into multiple rows; hard to scan. | Render stacked user cards on ≤760px: avatar/name/email, role/status pills, created/last-login meta, then a tidy action row/menu (Edit, Reset, Disable, Delete). Keep table for desktop. | S–M | High |
| UI-03 | Admin — desktop table | Single row actions wrap (Delete drops to second line); table feels sparse on wide screen; top-right admin chip is slightly cramped. | Widen actions column with compact button group or kebab menu; truncate email with tooltip if needed; add small summary chips (Total users, Admins, Disabled) above the table; constrain content max-width and add a subtle empty-space footer. | S | Medium |
| UI-04 | Toasts | After moving to top-right, a toast briefly sits over the dashboard hero corner / can crowd topbar actions. | Place toasts top-center just below the floating topbar (or bottom-center with safe margins), slightly smaller pill styling, and pause-on-hover/auto-dismiss indicator. | S | Medium |
| UI-05 | Dashboard — layout/density | Page is very long (charts → spotlights → breakdown → recent → full history); Other Expenses card is much taller than Income & Refunds leaving a large blank area; Recent + Complete History repeat similar rows. | Rebalance grid: 2-column masonry/stacked layout so Income card can sit under or beside a shorter section without deep blank space; make Complete Transaction History collapsible (“Show all”) or move behind “View all”; add sticky section-jump chips (Overview, Charts, Breakdown, History) for long page navigation. | M | High |
| UI-06 | Charts (Dashboard + Reports) | Flat bars/lines, heavy grid lines, lots of empty plot for single-month data; dark theme uses very saturated green/pink bars; axis tick text small. | Add soft vertical gradient fills and rounded/cleaner bars, lighter dashed grid, larger tick font; compact/auto height when only one month; soften dark-mode chart palette (mint/soft coral instead of neon); consistent legend chip styling. | M | High |
| UI-07 | Dashboard — stat cards | Eight color-accented cards in a 4×2 grid; many green/red figures compete with each other; no quick ordering/hierarchy. | Group visually: “Balances” (opening/closing) neutral, “Cash flow” (credits/debits/net) and “Income & spending” (income/refunds/expenses) with subtle group dividers or section labels; keep colors only on key figures/icons. | S–M | Medium |
| UI-08 | Dashboard — Category-wise chart | 15+ category bars with dense labels and many tiny bars; chart card is very tall; harder to parse at a glance. | Show top 8 categories + “Other” by default (with “Show all” toggle or drill modal already exists), increase bar spacing, truncate labels with tooltips, and align amount labels at bar ends. | S–M | Medium |
| UI-09 | Transactions — filter toolbar | Desktop toolbar uses two rows + separate “Showing 28 of 28” line; date fields take a full row and feel heavy relative to grid. | Compact into one primary row (search, category, direction, status, Filters button for date/from-to popover, Clear); show active filter chips + “Showing X of Y” inline; keep mobile “More filters” behavior. | M | High |
| UI-10 | AG Grid — row density & visuals | 64px rows feel airy on desktop, only 8 rows visible in current viewport; pending rows rely on subtle tint; row hover is very light. | Add density toggle (Comfortable/Compact) with compact 52–56px rows; stronger left accent for pending/review rows; slightly clearer hover and selected-row state; persist density preference in settings. | S–M | Medium |
| UI-11 | Transactions — summary/footer | “Showing 28 of 28” meta row is visually detached from grid; pager only shows page numbers; no at-a-glance totals for current filter. | Move showing-count into toolbar/grid footer; add footer summary for filtered rows (debits/credits/net) and clearer pager controls with first/last labels. | S | Low–Med |
| UI-12 | Reports — layout | Single-month Reports has large empty At a Glance card and tall charts with lots of whitespace; KPI cards look plain; charts and tables feel separate. | Compact single-month mode (combine KPIs + compact charts), add icons/soft accents to KPI cards, constrain chart heights, place “Add a second month” callout near title, and give tables lighter zebra/hover styling. | M | High |
| UI-13 | Categories page | 26 uniform cards (many with same tag icon), long scroll; custom vs built-in distinction is subtle; section headers small. | Group visually into Expenses / Income / Excluded with collapsible sections and counts; use varied icons per category kind; stronger custom-category accent (tinted background/left stripe); add view toggle (cards/list). | M | Medium |
| UI-14 | Settings page | Cards stretch very wide on 1440; appearance/storage/statements compete; text in secondary rows small. | Use a centered max-width two-column layout with left in-page section nav (Appearance, Security/Profile placeholder, Data & backup, Statements, How totals work); slightly larger helper text and clearer section spacing. | M | Medium |
| UI-15 | Auth / Admin forms | Auth card is clean but password fields lack show/hide and strength hint; errors appear in a single area; mobile setup card runs right to the fold. | Add show/hide password toggle, inline field validation and subtle strength bar; keep server error banner; tighten mobile vertical spacing/sticky submit; make admin modal footer sticky on mobile. | S | High |
| UI-16 | Global polish | Some 10–11px helper labels are very small; page changes are instant; empty states are plain; focus/hover states vary in strength. | Raise smallest helper text to 11.5–12px; add subtle page/section fade-in and skeleton shimmer for initial auth/state loads; unify empty-state icon/card pattern; standardize focus rings and hover elevation across all cards/buttons. | M | Medium |

## Suggested bundles

- **Quick visual win (S):** UI-02, UI-03, UI-04, UI-15.
- **Dashboard-first refresh (M):** UI-05, UI-06, UI-07, UI-08.
- **Transactions/reporting polish (M):** UI-09, UI-10, UI-11, UI-12.
- **Whole-app cohesion (M):** UI-01, UI-13, UI-14, UI-16.

Reply with the IDs you want (or a bundle); I’ll then write the implementation plan before changing code.

## Implementation summary (all selected — user said "do all")

- **UI-01:** Sidebar profile row opens popover menu (email, role, Sign out); compact rail avatar opens same menu; `.privacy-compact` retained.
- **UI-02/03:** Admin mobile uses stacked user cards; desktop table has summary chips, constrained width, truncated email tooltip and compact no-wrap action grouping.
- **UI-04:** Toasts moved to top-center below floating topbar (compact, mobile responsive).
- **UI-05:** Dashboard section-jump chips + tighter rhythm; Recent Transactions balanced under Income & Refunds column; history remains default visible.
- **UI-06:** Gradient chart fills, lighter dashed grids, larger ticks, softer dark chart tokens, compact single-month chart heights.
- **UI-07:** Stat cards grouped into Balances / Cash flow / Income & spending while keeping 8 `.stat-card` values/testids.
- **UI-08:** Category-wise chart defaults top 8 + Other with Show all toggle; Other drill + multi-category Transactions filter.
- **UI-09:** Compact desktop Transactions filter toolbar with meta/chips/filtered totals inline; all controls visible; mobile More filters kept.
- **UI-10:** Comfortable/Compact AG Grid density toggle (session module `src/lib/gridDensity.js`, 64/54px rows).
- **UI-11:** Showing count/chips/filtered debit-credit-net totals integrated in panel footer; `tx-meta-*` preserved.
- **UI-12:** Reports compact single-month layout, KPI icons/accents, table zebra/hover polish.
- **UI-13:** Categories grouped into collapsible Custom/Expenses/Income/Excluded sections, varied icons/accents, search kept.
- **UI-14:** Settings centered max-width with in-page section jump chips.
- **UI-15:** Auth/admin password show/hide toggles, strength meters, inline validation, tighter mobile auth spacing, sticky admin modal footer.
- **UI-16:** Larger helper text, page fade (reduced-motion respected), loading skeleton, unified focus/empty states.

Verification: `npm run test:all` → core 125, DB 35, React E2E 28 (188 passed, 0 failed); visual screenshots reviewed desktop light/dark + mobile auth/admin.
