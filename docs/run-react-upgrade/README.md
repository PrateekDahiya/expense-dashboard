# React Upgrade Run — Documentation Index

**Run:** 2027-01-01 / overnight autonomous run
**Goal:** migrate the FinLens UI to React, keep the local Node/MySQL backend and current data, and deliver all seven requested changes:
1. Multi-select global month filter with a proper dropdown UI
2. No hamburger/menu toggle when the sidebar is docked on large screens
3. Active tab survives page refresh
4. Theme applied to the left menu
5. Compact icon-only sidebar variant
6. Transaction tables powered by AG Grid; main filters stay at top, sorting/column filters/pagination move into the grid
7. Simplified transaction names (presentation only; original narration preserved)

## Files in this run folder

| File | Purpose |
| --- | --- |
| [plan.md](plan.md) | Scope, architecture, phases, file map, risk controls |
| [decisions.md](decisions.md) | Important decisions made autonomously during this run (with rationale) |
| [test-plan.md](test-plan.md) | Unit, DB, E2E and visual checks for the migration and all 7 items |
| [change-log.md](change-log.md) | Chronological log of work and agent contributions |
| [issue-log.md](issue-log.md) | Defects found, fixes, retests |
| [test-results.md](test-results.md) | Recorded test commands and results |
| [final-report.md](final-report.md) | What shipped, evidence, limitations, how to run |

## Working agreement for this run

- No confirmation stops; recommended option is chosen and recorded in `decisions.md`.
- Keep documenting as work progresses.
- Preserve existing runtime MySQL data (`finlens` DB); schema changes are additive only. Test databases (`finlens_test`, `finlens_e2e`) are reset by tests only.
- Core financial/parser/categorization/export modules remain authoritative and tested; React replaces the view layer, not the financial logic.
- Do not fabricate test results: every failure is logged and retested.
