# CONTEXT — `docs/`

Project documentation, organized into current React documentation and archived pre-React records. Start with the root `README.md` for setup, features, architecture and privacy.

## Folders

| Path | What it is |
| --- | --- |
| `README.md` | Index of all documentation, grouped by current vs historical |
| `run-react-upgrade/` | Current project record for the React migration + 7 UI changes (decisions, issue log, test plan/results, change log, final report) |
| `ux-review/` | Separate UX review docs: `review.md` findings + `issues.md` actionable issue list (`UX-01` …) for follow-up agents |
| `feature-plans/` | Pre-development plans for backlog features (currently multi-user accounts/admin roles + integrated combined multi-month PDF) |
| `images/` | Screenshot assets referenced from the root README |
| `planning/` | Historical pre-React plans/design docs (00–06, 12–15): architecture, data model, parsing, categorization, finance, UI/UX, MySQL backend, copy/upgrade plans |
| `testing/` | Historical pre-React test plan, issue log and test results (07, 08, 10) |
| `records/` | Historical pre-React change log and final report (09, 11) |

## Notes

- Historical docs are preserved for project history; they describe the removed vanilla UI and reference files that no longer exist. They are not the source of truth for the current React app.
- Current architecture/behaviour is documented in root `README.md` + `CONTEXT.md` files + `run-react-upgrade/`.
- Real bank statements (`docs/AccountStatement_*.pdf`) are git-ignored and must never be committed.
- Every docs subfolder has its own `CONTEXT.md`.

## Related docs

- Root `README.md`, root `CONTEXT.md`
- `docs/README.md` (full categorized index)
