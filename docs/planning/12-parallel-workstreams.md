# 12 — Parallel Workstreams (Revised Execution Plan)

**Revision date:** 2026-12-31 (revision 3 added after Wave 1 completed and the user chose MySQL persistence)
**Reason:** The user stopped the single-agent build partway through verification and asked for independent work to be split across parallel subagents, with the plan and docs updated to match. In a subsequent message the user made MySQL available and, when asked to choose, selected **"Replace localStorage with MySQL"**. Persistence is therefore migrated to a local Node.js + MySQL backend under the contract in [13-mysql-backend.md](13-mysql-backend.md); the original "no mandatory backend" constraint is explicitly superseded.

## 1. Baseline at the time of the switch

Before this revision, the main agent had already completed the build phases through Phase 8:

- Phase 1–4: design system/shell, local vendor bundles, Poppins font embedding, utilities, CSV/Excel/PDF parsers, categorization rules/engine, duplicates, reconciliation, calculations.
- Phase 5–7: storage, upload/preview/import flow, dashboard + 5 charts + drill-downs, Rent/Tiffin/Other Expenses/Income/Refunds/Reconciliation, pending clarification panel, Transactions, Categories & Rules, Monthly Reports, Settings.
- Phase 8: sample data (`js/demo.js`), CSV/Excel exports, gated PDF report builder with embedded fonts, local smoke checks in Node and headless Chrome (onboarding → sample data → dashboard → charts; pending transfer resolution; PDF download).
- Formal test suites, issue log, fix/retest cycle, final report and the remaining docs updates were **not** done. Those are now split into parallel workstreams below.

No subagent should rebuild or restyle what already exists unless a failing test requires it.

## 2. Parallel workstreams (Wave 1)

| Workstream | Subagent role | Owns (write access) | Must not edit | Primary deliverable |
| --- | --- | --- | --- | --- |
| **WS-A — Core verification & core fixes** | Test engineer + core-module fixer | `tests/run-tests.mjs`, `tests/unit/**`, `tests/helpers/**`, `tests/fixtures/**`, core modules `js/utils.js`, `js/parser/**`, `js/categorization/**`, `js/finance/**`, `js/storage.js`, `js/exports.js`, `js/demo.js` | UI/view files (`js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/categoriesView.js`, `js/uploadView.js`, `index.html`, `css/**`), `js/vendor/**`, docs, `package.json` | Working `npm test` suite covering the 07-test-plan sections A–E + bug fixes inside core modules, with failures reported |
| **WS-B — Browser E2E & UI fixes** | E2E engineer + UI fixer | `tests/e2e.mjs`, `tests/e2e/**`, `tests/serve.mjs`, `test-results/**`, UI files `js/app.js`, `js/dashboard.js`, `js/transactions.js`, `js/categoriesView.js`, `js/uploadView.js`, `index.html`, `css/**` | Core modules (`js/utils.js`, `js/parser/**`, `js/categorization/**`, `js/finance/**`, `js/storage.js`, `js/exports.js`, `js/demo.js`), `tests/unit/**`, `tests/run-tests.mjs`, docs, `package.json` | Working `npm run test:e2e` suite covering 07-test-plan section F + browser screenshots/evidence; UI bugs fixed in owned files, core bugs reported |
| **WS-C — Documentation & design alignment** | Technical writer / doc auditor | `docs/README.md`, `docs/00-plan.md`, `docs/01-architecture.md`, `docs/02-data-model.md`, `docs/03-parsing-strategy.md`, `docs/04-categorization.md`, `docs/05-financial-logic.md`, `docs/06-ui-ux-plan.md`, `docs/07-test-plan.md` | All application code, tests, `package.json`, `docs/08-issue-log.md`, `docs/09-change-log.md`, `docs/10-test-results.md`, `docs/11-final-report.md`, `docs/12-parallel-workstreams.md` | Docs updated to describe the app **as actually built**, the parallel model, verified deviations and any documentation gaps found |
| **Main orchestrator (this agent)** | Integrator, issue manager, final verifier | `docs/08-issue-log.md`, `docs/09-change-log.md`, `docs/10-test-results.md`, `docs/11-final-report.md`, `docs/12-parallel-workstreams.md`; final cross-cutting fixes after agents finish | Files owned by running agents until they finish | Consolidated issue log, fix plan, cross-module fixes, retest, final report |

`package.json` and `package-lock.json` are frozen for the duration of Wave 1. Shared dev dependencies already installed: `jspdf@2.5.2`, `jspdf-autotable@3.8.4`, `pdfjs-dist@3.11.174`, `playwright-core@1.55.0`, `xlsx@0.18.5`. Playwright uses the installed system Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe` (fallback `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`).

## 3. Rules for parallel safety

1. **One writer per file.** Do not edit files outside your ownership. If a bug lives in another owner's file, record it in your final report with test ID, reproduction, expected vs actual, and evidence.
2. **Do not commit, rebase or rewrite history.** There is no git repository in this workspace; leave version control alone.
3. **No runtime dependencies or vendor changes.** Tests may use the installed devDependencies; the app itself must remain static, offline-capable vanilla HTML/CSS/JS.
4. **Tests must be deterministic.** No real network access; fixed dates/fixtures; headless browser; no reliance on live bank data. `tests/e2e.mjs` starts its own static server on an ephemeral loopback port.
5. **All tests must clean up.** Close browsers, servers and temp files. Write machine-generated screenshots/artifacts under `test-results/`.
6. **Accuracy over green tests.** Never weaken an assertion to make a real bug pass. If a documented requirement is intentionally not met, mark the test skipped with a clear reason in the report.
7. **Fixes stay minimal and justified.** When a test reveals a bug, fix it in your owned files, add a regression test, and describe root cause + fix in your report. Do not refactor unrelated code.
8. **Respect sample-data semantics.** Sample statements/transactions stay labelled `isSample`; final PDF must remain blocked while pending clarifications exist.

## 4. Handoff contract (what each subagent returns)

Each subagent finishes with a compact report containing:

1. Files created/modified (grouped by test vs owned app files).
2. Test command(s) and exact pass/fail/skip counts.
3. Coverage map against 07-test-plan IDs (covered / not covered + why).
4. Failures that were fixed, with root cause, fix and regression test.
5. **Outstanding failures / issues for other owners**, each formatted as an issue candidate: severity, area, test ID, reproduction, expected, actual, evidence.
6. Known gaps, environment caveats, and explicitly unverified items.
7. Confirmation that no files outside ownership were modified.

The main orchestrator turns section 5 into entries in `docs/08-issue-log.md` (Open), writes a fix plan before fixing, then retests and closes with evidence.

## 5. Main-orchestrator work during Wave 1

While Wave 1 agents run, the main agent may work only on files it owns, plus visual inspection artifacts outside the repo. Planned concurrent tasks:

- Visually review the generated PDF report pages (rendered offscreen) for overflow, truncated values and section formatting; note findings for the fix wave.
- Prepare the issue-log/fix-wave template sections in `08-issue-log.md` (no issue invented before evidence exists).
- Review cross-cutting requirements not covered by a single agent (e.g., final-report gating, docs consistency after WS-C returns).

## 6. Wave 2 — Integration, fixes, retest

1. Collect WS-A, WS-B, WS-C reports.
2. Record all outstanding issues in `08-issue-log.md` and write the fix plan (root cause, owning file, regression test) before changing code.
3. Fix issues. Core calculation/parser defects are verified with `npm test`; UI/flow defects with `npm run test:e2e`; cross-module fixes by the orchestrator may touch either area after Wave 1 agents have finished.
4. Re-run **both** suites from a clean state (`npm test`, `npm run test:e2e`); record counts in `10-test-results.md`. A fix is closed only after a passing retest. Repeat fix → retest for any new failures.
5. Update `docs/08-issue-log.md` with closure evidence and accepted limitations (if any).

## 7. Wave 3 — Documentation & final report

1. Update `09-change-log.md` with the full build record and parallel wave log.
2. Complete `10-test-results.md` with all runs.
3. Normalize any doc mismatches WS-C could not know (final test results, issue outcomes) without rewriting WS-C's accurate product documentation.
4. Write `11-final-report.md`: delivered features mapped to the brief, how to run, test evidence links, issue outcomes, known limitations, sample-data disclosure, go/no-go.
5. Final readiness check against `docs/00-plan.md` delivery phases and the brief's non-negotiable accuracy rules.

## 8. Updated Definition of Done

The project is ready only when:

- `npm test` passes (or every failure is a documented, accepted limitation with evidence).
- `npm run test:e2e` passes against the real app in a real browser.
- Every issue ever logged is Closed or explicitly Accepted with reason.
- PDF report has been inspected for layout and contains all 8 required sections with ₹ amounts and reconciliation status; generation is blocked with pending clarifications.
- Docs describe the app as built, record every step, and the final report lists anything not verified.

---

## 9. Revision 3 � Wave 1 results and MySQL migration workstreams (Wave 4)

### Wave 1 outcome (single-agent localStorage build)

- **WS-A (core tests & fixes): completed.** `npm test`: 91 passed, 0 failed, 0 skipped. Fixed four real defects in core modules (parentheses negative flag, Excel serial date off-by-one, narration reference extraction, PDF fallback credit-word direction). Two doc note issue candidates were handed to WS-C (cellDates:false wording; FIN-15 wording) and absorbed in its doc updates.
- **WS-B (browser E2E & UI fixes): completed.** `npm run test:e2e`: 20 passed, 0 failed, 0 skipped. Fixed four real UI defects (chart onClick month-switch re-entrancy pageerror, mobile horizontal overflow, duplicate override badge not updating, nested preview re-render on metadata edit). Recorded that PDF works on `file://` in local headless Chrome at that time.
- **WS-C (documentation alignment): completed.** Docs 00�07 + README aligned to the as-built app; findings list included a stale test-run text in 10 (orchestrator-owned), noisy Excel numeric amount warnings, a dead `totalCreditCount` expression in exports.js, and a concern about PDF.js worker configuration (E2E later proved PDF upload works in-browser through PDF.js fallback).

These Wave 1 results remain valid for the core/parser/categorization/finance/export logic and UI flows; the MySQL migration changes persistence and run model only. Final results after migration are recorded in `10-test-results.md`.

### Wave 4 � MySQL migration (active)

Contract: [13-mysql-backend.md](13-mysql-backend.md) (API, schema, managed local instance, async storage API, frontend behavior, tests). Ownership for this wave:

| Workstream | Subagent role | Owns (write access) | Must not edit | Primary deliverable |
| --- | --- | --- | --- | --- |
| **WS-D � MySQL backend & DB tests** | Backend engineer | `server/**` (code, `.env`, `.env.example`, `mysql-data/` runtime), `tests/server/**`, `test-results/db-summary.json`, `test-results/db/**` | `js/**`, `index.html`, `css/**`, `tests/unit/**`, `tests/run-tests.mjs`, `tests/e2e*`, `tests/serve.mjs`, `package.json`, `package-lock.json`, `docs/**` | Working `server/*.mjs` per contract + `npm run test:db` green against real local MySQL + managed instance provisioned |
| **WS-E � Frontend async storage + browser E2E migration** | Frontend/E2E engineer | `js/storage.js`, `js/app.js`, `js/uploadView.js`, `js/categoriesView.js`, `index.html`, `css/**`, `tests/e2e.mjs`, `tests/e2e/**`, `tests/serve.mjs`, `test-results/e2e/**`, `test-results/e2e-summary.json` | `server/**`, `tests/server/**`, core modules `js/utils.js`, `js/parser/**`, `js/categorization/**`, `js/finance/**`, `js/exports.js`, `js/demo.js`, `tests/unit/**`, `tests/run-tests.mjs`, `package.json`, `docs/**` | Async MySQL persistence wired through the contract + UI/connection/settings copy updated + adapted `npm run test:e2e` green against real server + MySQL |
| **Main orchestrator** | Integrator / contract owner | `package.json`, `.gitignore`, `docs/08`�`13` and README, `tests/unit/exports.test.mjs` storage block, final cross-cutting fixes after agents finish | Files owned by running agents until they finish | Contract, dependency setup, core storage-test adaptation, final integration, DB/E2E retest, issue log, final report |
| **WS-F � docs MySQL alignment (Wave 5, after D/E return)** | Technical writer | `docs/00`�`07`, `docs/11`, `docs/README.md` (coordinate with main for 08�13) | application code, tests, `docs/08`�`10`, `docs/12`�`13` | Docs updated for MySQL, async storage, run/setup steps, removed no-backend/localStorage claims |

#### Wave 4 parallel-safety notes

- WS-D and WS-E can run concurrently: WS-D implements the contract server-side; WS-E implements the client against the same contract and must start real-backend E2E only once `server/app.mjs` exists (retry/poll briefly if the backend agent is still writing it; report if blocked).
- Both agents must use the managed MySQL instance on loopback port 3307. WS-D owns provisioning of the `finlens`, `finlens_test`, `finlens_e2e` databases/user. E2E uses `finlens_e2e`; DB tests use `finlens_test`; runtime uses `finlens`. Tables are reset inside the relevant DB only.
- `package.json` and `package-lock.json` are frozen again during Wave 4 (`mysql2` + scripts were added by the orchestrator before launch).
- Any defect in another owner's files is reported as an issue candidate with reproduction/evidence, not edited.
- Wave 5/6: orchestrator adapts core storage tests, runs `npm test`, `npm run test:db`, `npm run test:e2e`, `npm run test:all`, logs issues/fixes/retests, gets docs updated, completes final report. `file://` support is explicitly dropped because API persistence requires HTTP.

#### Wave 4 updated definition of done

- `npm start` runs the app against local MySQL with normalized tables; all state round-trips through `/api/state` and nothing is persisted in localStorage.
- `npm test`, `npm run test:db`, `npm run test:e2e` (and `npm run test:all`) pass after the migration, with only documented limitations.
- No "in this browser"/localStorage/no-backend claims remain in the UI or docs; final report explains the managed local MySQL instance, external override option and how to back up/reset.

### Wave 4 outcome and final verification

- **WS-D (MySQL backend and DB tests): completed.** 23 DB tests pass; managed instance on 127.0.0.1:3307, DBs finlens/finlens_test/finlens_e2e, user finlens; fixed reserved alias startup failure and Windows reset EPERM. Contract deviation `transactions.balance_for` and read-time `updatedAt` recorded in docs/13.
- **WS-E (async frontend and E2E migration): completed.** storage.js async HTTP backend, async serialized save-first commit queue, connection-error/retry, MySQL settings copy, E2E harness against real backend with per-scenario DB reset; E2E-19 rewritten for server-required behavior.
- **WS-G (PDF password prompt UI and E2E): completed.** #pdf-password-form on the website, wrong/empty/correct retry flow, no password persistence; synthetic encrypted fixture; E2E-21 privacy assertions; E2E suite 21 pass.
- **WS-F (docs MySQL/password/SBI alignment): completed.** docs/README + 00-07 rewritten for MySQL architecture, async storage, managed/external DB setup, password flow, sbi-summary-v1 and updated test plan (DB-01..23, EXT-24, EXT-25, E2E-21, E2E-19); main patched final fixture/results wording and docs/13.
- **Wave 5 (main orchestrator): completed.** Fixed PDF status/orphan-heading layout (EXP-09), SBI synthetic header edge, updated core storage tests + STOR-01, added EXT-24/EXT-25, rendered/inspected sample report pages, verified the real user-provided password-protected SBI statement in browser against real MySQL (56 txns, reconciled, 31 pending, password not stored, e2e DB reset), ran final `npm run test:all` = 95 core + 23 DB + 21 E2E = 139 pass, wrote issue log (25 closed), test results, change log and final report. **Go.**

### Post-wave note (2027-01-01)

After the MySQL migration and parallel waves, two follow-up requests were implemented and verified by the main agent: (1) direction-aware quick category buttons in the categorize dialog (E2E-05 extended), and (2) the UI copy-reduction pass per docs/14-ui-copy-plan.md (all suites green: 95 core + 23 DB + 21 E2E). Both were logged in docs/09-change-log.md and docs/10-test-results.md.
