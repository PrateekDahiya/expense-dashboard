# FinLens — Documentation Index

FinLens is a local Personal Finance & Bank Statement Analyzer: HTML/CSS/vanilla JavaScript in the browser, served by a local Node.js HTTP server (`server/server.mjs`, loopback only, default `http://127.0.0.1:4173`) backed by a local MySQL 8.0 database. Run it with `npm start`; open `file://` is not supported. Nothing leaves the computer. This folder records every planning, build, test and fix step.

## Status

| Stage | Status | Document |
| --- | --- | --- |
| 0. Planning | **Approved** — plan revision 3 (MySQL persistence replaces localStorage; parallel workstreams) | [00-plan.md](00-plan.md) |
| 1. Architecture & design | Built; MySQL backend + async storage aligned (WS-F) | [01-architecture.md](01-architecture.md) |
| 2. Data model | Built; MySQL normalized schema 1:1 with app state (WS-F) | [02-data-model.md](02-data-model.md) |
| 3. Parsing strategy | Built; includes PDF password flow and `sbi-summary-v1` layout (WS-F) | [03-parsing-strategy.md](03-parsing-strategy.md) |
| 4. Categorization | Built; Wave 1 verified; unaffected by MySQL migration | [04-categorization.md](04-categorization.md) |
| 5. Finance & reconciliation | Built; Wave 1 verified; unaffected by MySQL migration | [05-financial-logic.md](05-financial-logic.md) |
| 6. UI / UX | Built; MySQL settings, connection states and PDF password prompt documented (WS-F) | [06-ui-ux-plan.md](06-ui-ux-plan.md) |
| 7. Testing | **Complete — 139 passed, 0 failed, 0 skipped** (95 core + 23 MySQL backend + 21 E2E) | [07-test-plan.md](07-test-plan.md), [10-test-results.md](10-test-results.md) |
| 8. Implementation | **Complete** — Phases 1–8 + MySQL backend (WS-D), async frontend/E2E (WS-E), PDF password prompt + SBI layout (WS-G + main), docs alignment (WS-F + main), fix wave and retest | [09-change-log.md](09-change-log.md) |
| 9. Issue log & fix cycle | **Closed — 25 issues logged, all closed**; accepted limitations listed separately | [08-issue-log.md](08-issue-log.md) |
| 10. Test results | **Complete** — final `npm run test:all` exit 0; summaries in `test-results/`; real SBI statement and PDF visual checks documented | [10-test-results.md](10-test-results.md) |
| 11. Final report | **Complete — Go** | [11-final-report.md](11-final-report.md) |
| 12. Parallel execution plan | **Complete** — ownership, handoff and wave rules; Waves 1–4 executed | [12-parallel-workstreams.md](12-parallel-workstreams.md) |
| 13. MySQL backend architecture & contract | **Implemented & verified** — replaces localStorage persistence (explicit user override) | [13-mysql-backend.md](13-mysql-backend.md) |
| 14. UI copy reduction plan | **Approved & implemented** — copy deck applied; tests/screenshots/docs updated; 139 tests pass | [14-ui-copy-plan.md](14-ui-copy-plan.md) |
| 15. UI upgrade plan (multi-month filter, sidebar modes, hash tabs, theming, AG Grid, simplified names) | **PLAN — awaiting approval**; all 7 feasible without React (AG Grid Community can be vendored locally) | [15-ui-upgrade-plan.md](15-ui-upgrade-plan.md) |

## Working rules

1. No application code is written before the plan is approved. (Plan approved; see 00-plan §8.)
2. Every phase appends an entry to [09-change-log.md](09-change-log.md). Plan revisions 2–3 and the concurrent agent work are logged there.
3. Every defect found in any test is recorded in [08-issue-log.md](08-issue-log.md) with severity, reproduction, root cause, fix and retest evidence before it is closed.
4. Test runs (core unit/integration/export, backend MySQL DB tests, browser E2E) are recorded in [10-test-results.md](10-test-results.md) by the orchestrator; machine-readable summaries are written to `test-results/`.
5. Financial accuracy outranks automation. When data is ambiguous, the app asks the user instead of guessing.
6. Anything not verified is reported as not verified, never as passing.
7. **Parallel rule:** one writer per file. Workstream ownership, handoff requirements and wave sequencing are defined in [12-parallel-workstreams.md](12-parallel-workstreams.md); issues in another owner's files are reported, not edited.
8. **Documentation alignment (WS-F, Wave 2):** docs 00–07 and this README describe the application **as built** after the MySQL migration, website PDF password flow and SBI Statement Summary layout. Test outcomes, issue outcomes and final go/no-go are owned by the orchestrator and are not asserted here.
9. **Persistence constraint superseded:** per explicit user direction ("Replace localStorage with MySQL"), the local Node.js + MySQL backend is required at runtime (`npm start`, loopback only, local MySQL 8.0 managed instance on `127.0.0.1:3307` or external override); localStorage is no longer used for app data. See [13-mysql-backend.md](13-mysql-backend.md).
