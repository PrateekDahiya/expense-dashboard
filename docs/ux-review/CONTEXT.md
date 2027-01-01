# CONTEXT — `docs/ux-review/`

Separate UX review documentation and issue list for the React app. This folder exists so usability/polish findings do not get mixed into the migration record (`docs/run-react-upgrade/`) or the user request queue (`/BACKLOG.md`).

## Contents

| File | What it covers |
| --- | --- |
| `README.md` | Purpose, how to pick/fix an issue, status summary |
| `review.md` | Review scope, method, coverage matrix, automated diagnostics and page-by-page findings (what passed and what needs improvement) |
| `issues.md` | Numbered actionable UX issues (`UX-01` …) with severity, area, problem, evidence, recommendation and Open/Closed status |
| `ui-improvements.md` | Curated visual/UX enhancement proposals (`UI-01`…`UI-16`) with priority picks and suggested bundles; awaiting user selection before planning |
| `CONTEXT.md` | This directory guide |

## Working rules

- **Docs only here**: do not add app code/tests in this folder. Fixes go in `src/`, `js/`, `tests/`.
- Issue IDs are stable (`UX-01`…). When fixed, change status to **Closed** with fix + retest evidence (keep the original description for history).
- Re-run the UX capture procedure after significant UI/theme changes and add new findings as new IDs rather than rewriting old evidence.
- Screenshots are local evidence under git-ignored `test-results/ux-review/` (not committed).
- The user-facing backlog (`BACKLOG.md`) can point to this issue list; agents can pick from either.

## Related docs

- `docs/README.md`, `docs/CONTEXT.md`
- `docs/run-react-upgrade/issue-log.md` (migration/functional defects)
- Root `README.md`, `src/CONTEXT.md`, `tests/react-e2e/CONTEXT.md`
