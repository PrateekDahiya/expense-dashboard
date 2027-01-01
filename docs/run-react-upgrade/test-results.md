# Test Results — React Upgrade Run

## Final runs (2027-01-01, fresh production build, including dashboard follow-up fixes I-10/I-11/I-12)
| Suite | Command | Result |
| --- | --- | --- |
| Core unit/integration/export | `npm test` | **125 passed**, 0 failed, 0 skipped |
| MySQL backend (`finlens_test`) | `npm run test:db` | **35 passed**, 0 failed, 0 skipped |
| Build + React browser E2E (`finlens_e2e`) | `npm run test:e2e` | **28 passed**, 0 failed, 0 skipped |
| All suites (fresh build) | `npm run test:all` | **188 passed**, 0 failed, 0 skipped |

Artifacts:
- `test-results/unit-summary.json`
- `test-results/db-summary.json`
- `test-results/react-e2e-summary.json`
- Screenshots: `test-results/react-e2e/r*.png` (17 files)
- Final console log: `C:\Users\prate\AppData\Local\Temp\opencode\finlens-test-all-final.log` (temporary)

Build: `vite build` succeeds. Output: `dist/index.html` (1.66 kB), CSS 58.48 kB (gzip 11.37 kB), main JS 2,921.62 kB (gzip 843.62 kB), plus fonts/pdfjs/jspdf chunks. Non-blocking warnings: classic `/js/**` scripts are intentionally not bundled; main chunk >2 MB; `pdfjs-dist` direct-eval warning.

## React E2E scenarios (24/24 passed)
| ID | Coverage | Result |
| --- | --- | --- |
| R01 | Onboarding, sample load, 8 stats, 5 charts, chart axis k/L formatting, compact reconciled chip, card hover lift, pending panel, desktop hamburger hidden, history AG Grid | PASS |
| R02 | Dec 2025 reconciliation/stats/pending/sample flags; category tooltip value, Other Expenses progress fill widths/percentages, Recent Transactions spacing | PASS |
| R03 | Chart drills (bar/doughnut), Open in Transactions filter, cash-flow month switch | PASS |
| R04 | Pending transfer resolve + remembered rule, reload persistence, rule listing | PASS |
| R05 | AG Grid edit/categorize + quick picks + original narration in edit modal, badges/pending | PASS |
| R06 | Custom category add → assign in grid → rename/recolor → delete → transaction pending | PASS |
| R07 | Rule validation, add + apply now, toggle, edit, delete | PASS |
| R08 | AG Grid sort, Description column filter UI, number filter, pagination + page size UI, main filters, empty state, pending styling | PASS |
| R09 | CSV upload, preview/metadata manual source, import, Jan stats/state | PASS |
| R10 | XLSX + text PDF upload/preview/import, Feb/Mar stats | PASS |
| R11 | Malformed CSV, random text CSV, scanned PDF errors; state unchanged; choose another/settings | PASS |
| R12 | Password PDF prompt/empty/wrong/correct/import; password absent from state/API/storage/DOM/requests/console | PASS |
| R13 | Duplicate re-upload excluded by default, import disabled, Include override, cancel safe | PASS |
| R14 | Month multi-select custom popover, last-month guard, combined totals + category tooltip (`Rent ₹36,000.00 (2 txns)`), Reports restriction, combined transactions, multi-month CSV, PDF chooser, reload persistence, keyboard/outside click | PASS |
| R15 | PDF pending gate, resolve all, valid single PDF, integrated combined multi-month PDF download (`FinLens_Report_2025-11_to_2025-12.pdf`, combined title/months/footer/pages via pdfjs, no chooser when all ready) | PASS |
| R16 | CSV/Excel exports single + multi-month (dashboard/transactions), Simplified Name/Channel columns | PASS |
| R17 | Light/dark/system app + sidebar + grid theming, persistence, compact in both themes, default toast suppression + `?toasts=all` override | PASS |
| R18 | No hamburger docked at 1440/1024; compact rail 76px + labels/tooltips/badge/persistence; mobile 268px labelled drawer despite compact pref | PASS |
| R19 | Hash routing all tabs, refresh keeps tab, deep link, invalid hash normalizes, upload refresh clean, back/forward hashchange | PASS |
| R20 | Settings MySQL info, date order persistence, backup export/import, statement delete, CLEAR-gated reset | PASS |
| R21 | Mobile 390×844 drawer/stacking/no page overflow/contained grid scrolling/month filter/modal usable | PASS |
| R22 | API unreachable connection panel, Retry recovery, failed save keeps modal/state and retry succeeds | PASS |
| R23 | Simplified names in grid/pending/recent/edit/drill, original modal exact, search + column filter by raw, state immutable, CSV/Excel both columns | PASS |
| R24 | 2-month selection + AG Grid sort/main+column filter/edit persists/reload, pending across selection, mixed-pending PDF chooser + ready-months button | PASS |
| R25 | First-run admin setup, admin-only shell (no financial UI), `/api/state` 403 for admin, logout/login | PASS |
| R26 | Register user A + add data; user B gets isolated empty workspace; switching back to A restores A data | PASS |
| R27 | Admin creates user, resets password, disables/enables, deletes user; self and last-admin guards | PASS |
| R28 | Mobile 390×844 auth screens usable without overflow; admin table contained | PASS |

The harness fails any scenario with unexpected console errors or page errors (R22 explicitly allows only the aborted-network console entries).

## Run history / discovery summary
The first E2E run exposed the bundled-Chart test hook gap and several real UI defects; subsequent runs fixed them one by one (details in `issue-log.md`):
1. Run 1: 0/24 — bundled `Chart` not global (test hook) + password autofocus + mobile overflow.
2. Runs 2–4: fixed AG Grid v34 click handler, mobile upload CSS, settings overflow, empty overlay, harness row/ID/async helpers.
3. Run 5–7: 22/24 → 24/24 after empty-overlay/displayedCount and mobile settings containment fixes.
4. Final `npm run test:all`: **188/188 passed** after the last build (125 core + 35 DB + 28 E2E; includes auth/admin R25–R28 and integrated combined PDF tests).

## Visual QA checklist
- [x] Light dashboard + sidebar (`r01-dashboard-light.png`, `r14-combined.png`, `r21-mobile-dashboard.png`)
- [x] Dark dashboard + sidebar + grid (`r17-dark.png`; tokens/backgrounds asserted in R17)
- [x] Compact sidebar light + dark (visual QA during stabilization; width/labels/tokens asserted in R17/R18)
- [x] Month multi-select popover open with pending pill and counts (`r14-combined.png`)
- [x] AG Grid sorted, paginated, page size 10, description layout (`r08-grid.png`); column filter UI exercised in R08
- [x] Simplified grid cells + edited/confirmed category (`r05-grid-edited.png`); original narration modal exercised in R23
- [x] Upload preview / errors / password unlock / duplicates (`r09-preview.png`, `r11-error.png`, `r12-unlocked.png`, `r13-duplicates.png`)
- [x] Reports (automated R14: KPI/comparison/trend table, 2-month restriction) and Settings (`R20`; mobile screenshot reviewed)
- [x] Mobile dashboard, drawer, modal and overflow-free views (`r21-mobile-*.png`; automated R21)
- [x] No horizontal page overflow (R21 all views) and no unexpected console/page errors (all 24 scenarios)

## Notes and limitations
- Built SPA requires the local Node server (D21); `file://` is not supported. R22 verifies the connection panel/retry by aborting `/api/state` instead.
- Runtime `finlens` DB was not reset; verified intact after tests: 2 statements, 122 transactions, 6 rules, 0 custom categories. Additive `selected_months`/`sidebar_mode` values normalize on the first React load (D17).
- Legacy vanilla E2E files under `tests/e2e*` were removed during repo cleanup; the React suite lives in `tests/react-e2e/` with its fixture generator at `tests/react-e2e/fixtures.mjs` and `package.json` scripts point only to the React suite.
- Production bundle is not code-split; acceptable for a local single-user app, noted for future optimization.
