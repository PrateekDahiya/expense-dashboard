# FinLens Backlog — user-reported changes & issues

Use this file to queue changes or bugs **without interrupting the agent**. Add items under **Open** (one bullet each is enough; rough notes are fine). The agent checks this file first, picks items from the top of **Open**, moves them to **In progress** while working, and moves them to **Done** after fixing and testing.

## Open

<!--
Add new items below. Suggested format (freeform is fine too):

- [ ] [U-01] Page / area — what happens now → what should happen instead.
      Optional: steps to reproduce, expected result, screenshot filename.

Please don't delete the headings; just add bullets under Open.
-->

_No open items yet._

## In progress

_None._

## Done

- [x] [I-10] Dashboard → Category-wise Expenses tooltip amount was wrong (`Rent: ₹0.00 (2 txns)`) while count was right → fixed; shows `₹18,000.00 (1 txn)` Dec / `₹36,000.00 (2 txns)` Nov+Dec.
- [x] [I-11] Dashboard → Other Expenses breakdown progress lines appeared empty instead of reflecting each category's percentage → fixed (block-level fill spans; widths now match percentages).
- [x] [I-12] Dashboard → no margin between Other Expenses and Recent Transactions → fixed (14px gap).

## Notes for the agent

- Start each run by reading **Open**; work top-down unless the user marks a priority.
- For each item: reproduce → fix → add/update regression test where practical → run relevant tests (`npm test`, `npm run test:db`, `npm run test:e2e` / `npm run test:all`) → move to **Done** with a short result note and test evidence.
- If an item is ambiguous, choose the safest reasonable interpretation and note it under the item (or add a question in the bullet) rather than blocking.
- Historical detail and previously closed migration defects live in [`docs/run-react-upgrade/issue-log.md`](docs/run-react-upgrade/issue-log.md).
- Do not commit secrets, `.env`, `server/mysql-data/`, real statements, `dist/`, `test-results/`, or generated E2E fixtures (already git-ignored).
