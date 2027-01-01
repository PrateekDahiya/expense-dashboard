# CONTEXT — `docs/planning/`

Historical pre-React planning and design documents, kept for reference. They describe the original vanilla app/backend design; implementation details about removed UI files are obsolete, while core financial/parser/MySQL principles still inform the current app.

## Contents

| File | Covers |
| --- | --- |
| `00-plan.md` | Original overall plan, scope, phases and decisions |
| `01-architecture.md` | Original app architecture and module dependency flow |
| `02-data-model.md` | State shape, schema versioning and normalized MySQL mapping |
| `03-parsing-strategy.md` | CSV/Excel/PDF extraction strategy, metadata/balances and error handling |
| `04-categorization.md` | Categories, built-in/user rules and transfer clarification behavior |
| `05-financial-logic.md` | Income, expenses, refunds, transfers, reconciliation and net cash flow rules |
| `06-ui-ux-plan.md` | Original UI/UX structure and visual conventions |
| `12-parallel-workstreams.md` | Work ownership/parallel execution plan used during the original build |
| `13-mysql-backend.md` | Local Node/MySQL backend architecture, API contract, schema, admin commands |
| `14-ui-copy-plan.md` | Original copy-reduction plan |
| `15-ui-upgrade-plan.md` | Pre-React feasibility plan for the seven UI upgrades; superseded by the React migration (`docs/run-react-upgrade/`) |

## Status

- Archival/historical. Cross-links inside these files may still use the original flat `docs/` layout.
- Current architecture and commands: root `README.md`, `server/CONTEXT.md`, `js/CONTEXT.md`, `src/CONTEXT.md`, `docs/run-react-upgrade/`.
