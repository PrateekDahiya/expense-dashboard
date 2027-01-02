# FinLens Documentation

Start with the project [README](../README.md) for setup, features, architecture, scripts and privacy notes.

## Current documentation (React app)

| Path | What it covers |
| --- | --- |
| [CONTEXT.md](CONTEXT.md) | Map of the documentation folder |
| [run-react-upgrade/final-report.md](run-react-upgrade/final-report.md) | What shipped in the React migration, evidence, limitations and open follow-ups |
| [run-react-upgrade/decisions.md](run-react-upgrade/decisions.md) | Important architectural/product decisions with rationale |
| [run-react-upgrade/issue-log.md](run-react-upgrade/issue-log.md) | Defects found/fixed and the currently open user-reported issues |
| [run-react-upgrade/test-plan.md](run-react-upgrade/test-plan.md) | Test levels, R01–R24 browser scenario matrix and visual QA checklist |
| [run-react-upgrade/test-results.md](run-react-upgrade/test-results.md) | Recorded final test runs and artifacts |
| [run-react-upgrade/change-log.md](run-react-upgrade/change-log.md) | Chronological work log for the React migration run |
| [run-react-upgrade/plan.md](run-react-upgrade/plan.md) | Migration plan, architecture and phases |
| [run-react-upgrade/README.md](run-react-upgrade/README.md) | Index for the current upgrade-run docs |
| [ux-review/README.md](ux-review/README.md) | Separate UX review: checklist/findings and the actionable UX issue list (`UX-01` …) |
| [feature-plans/user-accounts-and-combined-pdf.md](feature-plans/user-accounts-and-combined-pdf.md) | Plan for U-09 multi-user auth/admin roles and U-10 integrated combined multi-month PDF |
| [feature-plans/finance-platform-audit.md](feature-plans/finance-platform-audit.md) | Audit of 12 requested finance-platform enhancements: what exists, what is partial/missing, reusable pieces and phased proposal |
| [images/dashboard-light.png](images/dashboard-light.png) | Dashboard screenshot used in the root README |

## Historical documentation (kept for project history)

These are the original pre-React build records. The vanilla UI they describe has since been replaced by React (`src/`) and its legacy code/E2E files were removed, but the plans, decisions, tests and records are preserved and organized by subject.

### Planning and design — [planning/](planning/CONTEXT.md)

- [00-plan.md](planning/00-plan.md) — overarching plan, scope and phases
- [01-architecture.md](planning/01-architecture.md) — architecture of the original app
- [02-data-model.md](planning/02-data-model.md) — state/data model and MySQL schema mapping
- [03-parsing-strategy.md](planning/03-parsing-strategy.md) — statement extraction strategy and error handling
- [04-categorization.md](planning/04-categorization.md) — categories, rules and clarification flow
- [05-financial-logic.md](planning/05-financial-logic.md) — income/expenses/reconciliation math
- [06-ui-ux-plan.md](planning/06-ui-ux-plan.md) — UI/UX plan and copy conventions
- [12-parallel-workstreams.md](planning/12-parallel-workstreams.md) — parallel work ownership plan
- [13-mysql-backend.md](planning/13-mysql-backend.md) — MySQL backend architecture and API contract
- [14-ui-copy-plan.md](planning/14-ui-copy-plan.md) — copy-reduction plan
- [15-ui-upgrade-plan.md](planning/15-ui-upgrade-plan.md) — pre-React feasibility/upgrade plan (superseded by React migration)

### Testing, issues and results — [testing/](testing/CONTEXT.md)

- [07-test-plan.md](testing/07-test-plan.md) — original test plan and case matrix
- [08-issue-log.md](testing/08-issue-log.md) — issues found/fixed during the original build
- [10-test-results.md](testing/10-test-results.md) — original test run records

### Records — [records/](records/CONTEXT.md)

- [09-change-log.md](records/09-change-log.md) — original build change log
- [11-final-report.md](records/11-final-report.md) — original final report

> Historical docs were written before the React migration and reference files/suites that have since been removed. For the current architecture and test evidence use the root README and `run-react-upgrade/`. Real bank statement PDFs (`AccountStatement_*.pdf`) are git-ignored and never committed.
