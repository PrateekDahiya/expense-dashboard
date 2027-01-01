 

# FinLens Backlog — user-reported changes & issues

Use this file to queue changes or bugs **without interrupting the agent**. Add items under **Open** (one bullet each is enough; rough notes are fine). The agent checks this file first, picks items from the top of **Open**, moves them to **In progress** while working, and moves them to **Done** after fixing and testing.

## Open

<!--
Add new items below. Suggested format (freeform is fine too):

- [ ] [U-11] Page / area — what happens now → what should happen instead.
      Optional: steps to reproduce, expected result, screenshot filename.

Please don't delete the headings; just add bullets under Open.
-->

_No open items yet._

## In progress

_None._

## Done

- [x] [UI-01…UI-16] All selected UI improvement proposals implemented (profile menu, admin mobile cards/desktop layout, top-center toasts, dashboard jump chips/balanced layout, chart gradients/top-8+Other, compact Transactions toolbar/meta totals/density toggle, compact Reports, grouped Categories, centered Settings nav, auth/admin password toggles/strength/sticky footer, global typography/transitions/skeleton/focus polish). See `docs/ux-review/ui-improvements.md` + issue I-19.
- [x] [U-10] Multi-month PDF should be one integrated combined report → added core `buildCombinedPdfReport` producing one integrated PDF (combined overview, month-by-month totals, category matrix, rent/tiffin/income/reconciliation, combined transaction history with Month column), replaced pdf-lib merge in downloads, removed pdf-lib, added CPDF unit tests + updated R15; `FinLens_Report_<oldest>_to_<newest>.pdf`.
- [x] [U-09] Multi-user accounts/auth/admin roles → added users/sessions/user_settings + scoped state tables, login/register/logout/me, one-time admin setup, admin user management (no financial data access, `/api/state` 403), sidebar user card/sign-out, AuthView/AdminView, legacy state reserved/claimed for `dahiyaprateek27@gmail.com`; DB tests 35, E2E R25–R28.
- [x] [U-08] UI felt dated → modern fintech-platform-inspired refresh: neutral canvas with soft radial accents, floating glassy topbar, gradient dashboard hero card, uppercase stat labels, refined rounded cards/buttons, updated light/dark tokens and sidebar styling; functionality/selectors preserved, screenshots/overflow diagnostics rechecked and full test suite green.
- [x] [U-07] PDF could only be downloaded per month → multi-month selection with all months ready now downloads one combined PDF (`FinLens_Report_2025-11_to_2025-12.pdf`) by merging per-month reports with `pdf-lib`; mixed pending selection still opens the chooser with per-month buttons plus “Download ready months (N)” which combines ready months; single-month gating unchanged. Core `reportFilename` supports arrays; UTIL-02 and R15/R24 cover combined/mixed flows.
- [x] [U-06] Toast messages appeared for every small action (theme, sidebar compact, etc.) → default now shows only **main** notifications (imports, exports/downloads, backup/restore, clear/delete statement, sample load, data-changing rules/delete warnings) plus all errors. Minor confirmations (theme, compact/expand, date order, rule toggle, category add/update, narration copy, etc.) are silent. Configurable for testing via `?toasts=all` / `?toasts=off` query param or `window.FINLENS_TOAST_MODE='all'|'important'|'off'` (default `important`); documented in README and `src/lib/CONTEXT.md`.
- [x] [U-05] Chart axis markers showed L/Cr for thousands (e.g. ₹94.3L for ₹94.3k) → fixed `formatINRShort` in `js/utils.js` to use k for thousands, L for lakhs, Cr for crores (paise thresholds/divisors correct); applies to Dashboard + Reports chart axes. Added `tests/unit/format.test.mjs` (UTIL-01) and R01 chart-axis assertions.
- [x] [U-04] UX review kept separate → created `docs/ux-review/` (`README.md`, `CONTEXT.md`, `review.md`, `issues.md`) with desktop light/dark/compact + mobile screenshots, diagnostics and 10 actionable open issues `UX-01`…`UX-10`.
- [x] [U-03] Ugly AG Grid scrollbar not following theme → added thin theme-token scrollbars globally and targeted AG Grid horizontal/vertical viewports (rounded 8px thumb, accent hover) so light/dark themes apply.
- [x] [U-02] Cards and blocks hover effects → added subtle lift + border/shadow transitions for stat/chart/spotlight/category/step/KPI/builtin/settings cards and upload notes; `.card` hover border/shadow; pending/drill row hover; R01 checks hover lift.
- [x] [U-01] Dashboard → disliked the always-visible large Reconciled block at the top (equation + per-month chips) → replaced with a compact green **Reconciled** chip in the hero meta row; the full banner now appears only for mismatch/unavailable/duplicate/integrity warnings. Hovering the chip shows the equation and per-month statuses.
- [x] [I-10] Dashboard → Category-wise Expenses tooltip amount was wrong (`Rent: ₹0.00 (2 txns)`) while count was right → fixed; shows `₹18,000.00 (1 txn)` Dec / `₹36,000.00 (2 txns)` Nov+Dec.
- [x] [I-11] Dashboard → Other Expenses breakdown progress lines appeared empty instead of reflecting each category's percentage → fixed (block-level fill spans; widths now match percentages).
- [x] [I-12] Dashboard → no margin between Other Expenses and Recent Transactions → fixed (14px gap).

## Notes for the agent

- Start each run by reading **Open**; work top-down unless the user marks a priority.
- For each item: reproduce → fix → add/update regression test where practical → run relevant tests (`npm test`, `npm run test:db`, `npm run test:e2e` / `npm run test:all`) → move to **Done** with a short result note and test evidence.
- If an item is ambiguous, choose the safest reasonable interpretation and note it under the item (or add a question in the bullet) rather than blocking.
- Historical detail and previously closed migration defects live in [`docs/run-react-upgrade/issue-log.md`](docs/run-react-upgrade/issue-log.md).
- UX review issues live separately in [`docs/ux-review/issues.md`](docs/ux-review/issues.md).
- Do not commit secrets, `.env`, `server/mysql-data/`, real statements, `dist/`, `test-results/`, or generated E2E fixtures (already git-ignored).
