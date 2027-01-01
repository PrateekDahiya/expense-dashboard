# Test Plan — React Upgrade Run

## Levels

1. **Core unit/integration/export** (`npm test` → `node tests/run-tests.mjs`) — existing 95 tests stay green, plus new tests.
2. **MySQL backend** (`npm run test:db` → `tests/server/run-db-tests.mjs`) — existing 23 tests adapted, plus new settings columns/migration checks.
3. **React browser E2E** (`npm run test:e2e` → builds with Vite then runs Playwright against real Node server + MySQL `finlens_e2e`, headless Chrome) — new suite.
4. **Visual QA** — screenshots of key states reviewed; no console/page errors.

## New/changed core tests

| ID | Test |
| --- | --- |
| DESC-01.. | `tests/unit/description.test.mjs`: Zomato/Zepto/Zomato SBI examples, NEFT salary footer, POS, ATM/cash, interest, refunds, RAHUL SHARMA, casing, truncated suffixes, handles-only/digit-only/empty/long fallback, input immutability |
| SEL-01.. | `summarizeSelection` single/multi-month additive totals, combined reconciliation (all reconciled / one mismatch / missing balances), period, pending counts, category buckets |
| TREND-01 | `computeMonthlyTrends(state, selectedMonths)` restricts to selection and computes MoM between consecutive selected months |
| CATUSE-01 | `categoryUsage(state, monthKeys)` sums selected months for card totals, all-time counts unchanged |
| EXP-10/11 | CSV/Excel multi-month rows + filenames; `Simplified Name`/`Channel` columns inserted after `Description`; original Description unchanged; PDF text unchanged (original narrations still present) |
| STOR-02 | `validateState`/backup roundtrip with `selectedMonths`, `sidebarMode`; legacy state without them normalizes |

## DB additions

| ID | Test |
| --- | --- |
| DB-24 | Fresh schema includes `selected_months` and `sidebar_mode` |
| DB-25 | Existing settings table without new columns is migrated additively by ensureSchema (data preserved) |
| DB-26 | New settings fields round-trip through PUT/GET; missing fields default on read/write; DELETE reset restores defaults |

## React E2E scenarios (IDs in `tests/react-e2e/**`)

| ID | Flow |
| --- | --- |
| R01 | First load: onboarding, try sample data, dashboard populated, 8 stat cards, 5 charts, pending panel, no console errors |
| R02 | Reconciliation numbers / stat values against Dec 2025 sample, pending counts, sample badges |
| R03 | Chart drill-down modal clicks + cash-flow month point selects single month |
| R04 | Resolve pending transfer from dashboard with remember rule; pending decrements; reload persists; rule listed in Categories |
| R05 | Edit category from AG Grid row + quick picks + remember rule / categorized badge update; pending row categorized via quick pick |
| R06 | Custom category add, assign in grid, edit name/color, delete → transaction uncategorized, pending count updates |
| R07 | Rules CRUD (add + apply now, validation, toggle, edit, delete) |
| R08 | AG Grid: column sorting (Debit), column filter (Description/Category), number filter, pagination + page size, main filters combined with column filter, empty state, pending row styling, Categorize action |
| R09 | CSV upload via file input → preview rows/metadata/duplicate badges → metadata edit → import → dashboard Jan 2026 exact stats |
| R10 | XLSX and text PDF upload → preview → import months and totals |
| R11 | Failing uploads: malformed CSV, random text CSV, scanned PDF error panel, state unchanged, choose another file |
| R12 | Password-protected PDF (synthetic): prompt on site, empty/wrong/correct retry, import, password absent from DB/DOM/storage/requests |
| R13 | Re-upload same CSV: all duplicates excluded by default, import disabled, Include override works, badge/tooltip |
| R14 | Multi-month selection (MonthFilter): custom popover not native select, select all/latest, last-month guard, dashboard aggregate, reports restricted, transactions combined, CSV/Excel multi-month export, PDF chooser (pending month disabled), reload persistence, keyboard/Esc/outside click, mobile |
| R15 | PDF gating (pending disables button/title), resolve all pending, download valid PDF; multi-month chooser flow |
| R16 | CSV/Excel downloads (single & multi-month) incl. Simplified Name/Channel columns; PDF guard programmatic not applicable in React API but UI disabled state checked |
| R17 | Theme: light/dark/system applies to app + sidebar (backgrounds differ, light sidebar not navy), persists after reload, grid adjusts; compact sidebar in both themes |
| R18 | Sidebar: desktop no hamburger at 1440 and 1024; mobile ≤960 hamburger opens labeled drawer, close works; compact mode toggle → icon rail 76px, tooltips, badge, navigation works, persists, expands; mobile compact pref still labeled |
| R19 | Hash routing: navigate all tabs, reload keeps tab; deep-link opens tab; invalid hash → dashboard; upload refresh → clean landing; back/forward hashchange updates view |
| R20 | Settings: MySQL info, date order persist, backup export/import, statement delete, clear all with CLEAR gating |
| R21 | Mobile 390×844: drawer, stacked cards, no horizontal page overflow, AG Grid scroll inside, modal usable |
| R22 | Server required: file:// and offline route abort show connection panel; Retry recovers; save failure leaves state and modal intact |
| R23 | Simplified names: Zomato/Zepto examples from sample/upload display simplified in grid, pending panel, recent, drill/edit modal; View original shows exact raw; column filter/search find by raw reference; state.description remains original; CSV/Excel include both columns |
| R24 | Multi-select + AG Grid combined: select 2 months, filter/sort grid, edit category persists, pending count across selection, PDF chooser per month |
| R25 | First-run admin setup, admin-only shell (no financial UI/data), `/api/state` forbidden for admin, logout/login |
| R26 | Register user A + add data; user B gets isolated empty workspace; switching back to A restores A data |
| R27 | Admin creates user, resets password, disables/enables, deletes user; self and last-admin guards shown |
| R28 | Mobile 390×844 auth screens usable without overflow; admin table contained scrolling |

## Commands

- `npm run build` — Vite production build to `dist/` (part of `test:e2e`).
- `npm test` — core suite (no DB).
- `npm run test:db` — MySQL backend on `finlens_test`.
- `npm run test:e2e` — build + React E2E on `finlens_e2e`.
- `npm run test:all` — core + DB + E2E.

## Visual QA checklist

- [ ] Light dashboard + sidebar (white/light-blue, dark-blue accents, green positives, grey secondary)
- [ ] Dark dashboard + sidebar (deep navy/black, light blue highlights, green positives)
- [ ] Compact sidebar light + dark
- [ ] Month multi-select popover open with 3 months, pending pills, disabled last row
- [ ] AG Grid with a column filter open + sorted column + pagination
- [ ] Original narration modal and simplified grid cells
- [ ] Upload landing/preview/error/password prompt
- [ ] Reports and Settings in light theme
- [ ] Mobile dashboard with drawer open and AG Grid horizontal scrolling
- [ ] No horizontal page overflow; no console errors
