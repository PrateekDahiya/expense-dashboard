# CONTEXT — `js/categorization/`

Categorization data and engine. It classifies transactions from the **original narration** + amount direction, returns decision objects/updated transaction copies, and never edits descriptions.

## Files

| File | What it does |
| --- | --- |
| `rules.js` | UMD data module: `PALETTE` (20 UI/export colors), `DEFAULT_CATEGORIES` (built-in categories with `id`, `name`, `kind`, `color`, order/description, system flags), `BUILTIN_RULES` (keyword/regex-ish rules with direction + target category), plus transfer/family cue token lists and kind compatibility lists |
| `categoryEngine.js` | UMD engine: category maps/lookups, compatibility by direction (`debit`/`credit`), built-in categorization (`categorizeAll`), user categorization/escalation helpers (`applyUserCategory`, `unresolveTransaction`), clarification suggestions, saved-rule validation/matching/application (`makeRule`, `validateRule`, `matchUserRule`, `applyRuleToTransactions`, `suggestRulePattern`), custom category validation/factory (`validateCustomCategory`, `makeCustomCategory`) |

## Behaviour rules

- Saved user rules run **before** built-in rules and are matched against the **original `description`**, not the simplified display name.
- Transfer-like/ambiguous narration (e.g. person names without purpose) stays `needs_review`/uncategorized with a suggestion; never auto-assign personal transfers.
- Category `kind` controls what counts as income/expense/refund/reimbursement/excluded (`isCompatible` controls debit/credit availability).
- Built-in categories are read-only in UI; custom categories can be renamed/recolored/deleted. Deleting a custom category unresolves its transactions and removes rules targeting it (handled by `CategoriesView` + engine helpers).
- Category colors feed charts and badges; keep colors in the shared `PALETTE`/category definitions.

## Consumers

- `src/views/CategoriesView.jsx`, `src/components/EditCategoryModal.jsx`, `src/components/TransactionPanel.jsx`, `src/lib/txFilters.js`
- `js/finance/calculations.js`, `js/parser`/upload flow (`categorizeAll` after import), `js/demo.js`
- `tests/unit/categorization.test.mjs`, `tests/unit/integration.test.mjs`, `tests/unit/selection.test.mjs`

## Related docs

- `js/CONTEXT.md`
- `tests/unit/CONTEXT.md`
- Root `README.md` (categories & rules behavior)
