# 04 — Categorization Design

Categorization is a pure decision layer. It returns decisions; the app merges them into transactions and persists. It never invents amounts, merchants or personal names.

## 1. Default categories

ids are stable and stored on transactions.

### Expenses (`kind: expense`)

| id | Name | Notes |
| --- | --- | --- |
| `groceries` | Groceries | Grocery stores, quick-commerce grocery, supermarket, dairy/vegetables |
| `family` | Family | Money sent for family needs (normally user-confirmed) |
| `food-dining` | Food & Dining | Restaurants, food delivery, cafes |
| `rent` | Rent | House rent; dedicated dashboard/report section |
| `tiffin` | Tiffin | Tiffin/mess services; dedicated dashboard/report section |
| `travel` | Travel | Trains, flights, buses, hotels, fuel, tolls |
| `uber-rapido` | Uber / Rapido | Rides identified as Uber or Rapido, separate from Travel |
| `shopping` | Shopping | Marketplaces, apparel, electronics, furniture |
| `entertainment` | Entertainment | Movies, events, gaming, recreation |
| `bills-utilities` | Bills & Utilities | Electricity, water, gas, broadband, DTH, insurance, maintenance |
| `mobile-recharge` | Mobile Recharge | Prepaid/postpaid mobile recharge or mobile bill |
| `healthcare` | Healthcare | Pharmacy, hospital, diagnostics, clinics |
| `personal-care` | Personal Care | Salon, grooming, beauty, fitness |
| `education` | Education | Tuition, courses, school/college fees, exam fees |
| `subscriptions` | Subscriptions | Streaming, software, memberships |
| `atm-withdrawals` | ATM Withdrawals | ATM/cash withdrawal debits |
| `personal-transfers` | Personal Transfers | Money sent to individuals after user confirmation/rule |
| `other-expenses` | Other Expenses | Explicit user choice for known miscellaneous spends |

### Income & credits

| id | Name | kind |
| --- | --- | --- |
| `salary` | Salary | income |
| `freelance-other-income` | Freelance / Other Income | income |
| `bank-interest` | Bank Interest | income |
| `refunds` | Refunds | refund |
| `reimbursements` | Reimbursements | reimbursement |
| `personal-transfers-received` | Personal Transfers Received | transfer-in |
| `other-credits` | Other Credits | income |

### System / excluded

| id | Name | kind | Notes |
| --- | --- | --- | --- |
| `internal-transfer` | Transfer Between Own Accounts | excluded | Excluded from income and expenses; stays in credits/debits totals |
| `uncategorized` | Uncategorized | system | Non-assignable system bucket (`system: true`); hidden from the category grid, pickers, rules and category filters |

Total defaults: **27** = 18 `expense` + 4 `income` + 3 credit-special (`refund`, `reimbursement`, `transfer-in`) + 1 `excluded` + 1 `system` (`uncategorized`). 26 are assignable; custom categories created by the user use kinds `expense`, `income` or `excluded`.

## 2. Decision result

```js
{
  categoryId: "groceries" | null,
  suggestedCategoryId: "personal-transfers" | null,
  status: "categorized" | "needs_review" | "uncategorized",
  source: "builtin" | "rule" | null,
  confidence: "high" | "medium" | "low" | null,
  reason: "Matched built-in rule: grocery quick-commerce",
  clarificationType: null | "personal-transfer" | "unknown"
}
```

- **categorized** → `categoryId` set, included in category totals.
- **needs_review** → `categoryId` null, suggestion shown, appears in "Unidentified Personal Transfers" (or other clarifications) and blocks final PDF.
- **uncategorized** → `categoryId` null, no suggestion for unknown non-transfer narrations; blocks final PDF.

## 3. Matching algorithm (as implemented)

Input: transaction (`description`, direction, amount) + category registry + user rules. `categoryEngine.getCategories(ref)` accepts a state object (`customCategories`) or an array (empty array = defaults). `isCompatible(category, direction)` rejects `system`/`uncategorized` and enforces debit = `expense|excluded`, credit = `income|refund|reimbursement|transfer-in|excluded`.

1. `normalizeText(description)`: uppercase, runs of letters/numbers joined by single spaces (punctuation → separator, whitespace collapsed).
2. **User rules first** — `state.rules` iterated **in array order** (new UI rules are `unshift`ed, so newest first; editing keeps position). For each rule:
   - skip if `enabled === false`;
   - direction filter: rule `direction` must be `any` or equal transaction direction;
   - category must exist and be compatible with the transaction direction (otherwise the rule is skipped; no audit warning is stored);
   - empty pattern never matches;
   - match types: `contains` = whole-word phrase containment after normalization (`' ' + norm + ' '` contains `' ' + normPattern + ' '`; punctuation/case insensitive, not a raw substring match), `equals` = normalized equality, `startsWith` = normalized prefix, `regex` = `new RegExp(pattern, 'i').test(description)` on the **raw** description (invalid regex is caught and skipped);
   - first matching rule wins → `categoryId: rule.categoryId`, `status:"categorized"`, `source/categorySource:"rule"`, `confidence:"high"`, `clarificationType:null`, reason `Matched saved rule "<pattern>"`.
3. **Built-in rules** (`BUILTIN_RULES`) in fixed array order; each has `{id, categoryId, direction, label, confidence, keywords}`. Each keyword is matched as a whole-word phrase on the normalized description; direction must be `any` or equal; the matched category must be compatible. First match wins → `source/categorySource:"builtin"`, confidence from rule (`high`, except `other-credits` = `medium`), reason `Matched built-in rule: <label> ("<keyword>")`.
4. **Candidate check** (`detectCandidate`) only if no user/built-in rule matched and the narration is transfer-like (see §5) → `status:"needs_review"`, `categoryId:null`, `source:null`, `confidence:"low"`, `clarificationType:"personal-transfer"`, with suggestion.
5. **Unknown** → `status:"uncategorized"`, `categoryId:null`, `suggestedCategoryId:null`, `source:null`, `confidence:null`, `clarificationType:"unknown"`.

`applyDecision(txn, decision)` writes the decision onto a copy: sets `categoryId` only when `status==="categorized" && categoryId`; sets `categorySource`/`source`, `status` (categorized / needs_review / otherwise uncategorized), `categoryConfidence`, `categoryReason`, `suggestedCategoryId`, `clarificationType`, `categorizedAt:null`.

## 4. Built-in rule order (as implemented in `rules.js`)

Order is part of correctness (`SWIGGY INSTAMART` must hit Groceries before `SWIGGY` hits Food & Dining; utilities cues must run before telecom). The actual array order is:

| # | Rule id → category | Direction | Representative cue keywords (full data-driven arrays in `rules.js`) |
| --- | --- | --- | --- |
| 1 | `internal-transfer` → `internal-transfer` | any | `self transfer`, `own account`, `own accounts`, `own a c`, `own acct`, `to self`, `from self`, `transfer to self`, `transfer from self`, `my account`, `internal transfer`, `self neft`, `self imps`, `sweep to`, `sweep from`, `own savings account`, `own salary account` |
| 2 | `salary` → `salary` | credit | `salary`, `sal cr`, `sal credit`, `payroll`, `wages`, `stipend` |
| 3 | `bank-interest` → `bank-interest` | credit | `interest`, `int pd`, `interest credit`, `interest earned`, `interest received`, `credit interest`, `savings interest`, `fd interest`, `int credit` |
| 4 | `reimbursements` → `reimbursements` | credit | `reimburse`, `reimbursed`, `reimbursement`, `expense claim`, `claim settled`, `medical claim`, `insurance claim` |
| 5 | `refunds` → `refunds` | credit | `refund`, `refunded`, `reversal`, `reversed`, `chargeback`, `failed txn`, `failed transaction`, `txn failed`, `returned`, `return credit`, `purchase return`, `refund credit` |
| 6 | `rent` → `rent` | debit | `rent`, `house rent`, `rent payment`, `monthly rent`, `rent to landlord` (whole-word phrase match, so `CURRENT`/`PARENT` do not match) |
| 7 | `tiffin` → `tiffin` | debit | `tiffin`, `tiffin service`, `tiffinwala`, `tiffin charges`, `lunch tiffin`, `mess`, `mess bill` |
| 8 | `groceries` → `groceries` | debit | `blinkit`, `zepto`, `instamart`, `swiggy instamart`, `bigbasket`, `big basket`, `dmart`, `d mart`, `reliance fresh`, `reliance smart`, `more retail`, `spencers`, `nature s basket`, `grofers`, `licious`, `country delight`, `grocery`, `groceries`, `supermarket`, `kirana`, `vegetables`, `fruits`, `fruit`, `milk`, `dairy`, `amul`, `mother dairy`, `safal`, `fresh produce` |
| 9 | `bills-utilities` → `bills-utilities` | debit | `electricity`, `electric bill`, `electricity bill`, `electricity charges`, `power bill`, `water bill`, `water charges`, `gas bill`, `gas charges`, `piped gas`, `lpg`, `indane`, `hp gas`, `broadband`, `wifi`, `wi fi`, `internet`, `fiber`, `fibre`, `dth`, `tata sky`, `dish tv`, `bescom`, `mseb`, `tata power`, `adani electricity`, `torrent power`, `municipal`, `property tax`, `maintenance`, `society maintenance`, `insurance`, `lic`, `policy premium`, `airtel xstream`, `xstream`, `jio fiber`, `landline`, `utility`, `utilities` |
| 10 | `subscriptions` → `subscriptions` | debit | `netflix`, `spotify`, `prime video`, `amazon prime`, `hotstar`, `disney`, `disney hotstar`, `youtube premium`, `google one`, `icloud`, `adobe`, `microsoft 365`, `canva`, `chatgpt`, `openai`, `subscription`, `subscriptions`, `membership`, `annual plan`, `zee5`, `sonyliv`, `sony liv`, `jio cinema`, `apple music`, `apple tv`, `google play pass`, `dropbox`, `notion`, `linkedin premium` |
| 11 | `mobile-recharge` → `mobile-recharge` | debit | `recharge`, `mobile recharge`, `prepaid`, `postpaid`, `mobile bill`, `jio`, `airtel`, `vodafone`, `idea cellular`, `bsnl`, `vi recharge`, `sim card`, `data pack`, `talktime`, `mobile plan` |
| 12 | `uber-rapido` → `uber-rapido` | debit | `uber`, `uber india`, `uber ride`, `rapido`, `rapido bike`, `rapido auto` |
| 13 | `travel` → `travel` | debit | `irctc`, `indian railway(s)`, `railway`, `flight`, `airline(s)`, `indigo`, `air india`, `vistara`, `spicejet`, `akasa`, `makemytrip`, `make my trip`, `goibibo`, `yatra`, `cleartrip`, `redbus`, `abhibus`, `oyo`, `resort`, `airbnb`, `booking com`, `travel(s)`, `tour(s)`, `passport`, `metro rail`, `metro card`, `delhi metro`, `metro recharge`, `fastag`, `toll`, `toll plaza`, `petrol`, `diesel`, `fuel`, `hpcl`, `iocl`, `bpcl`, `parking` |
| 14 | `food-dining` → `food-dining` | debit | `swiggy`, `zomato`, `eatfit`, `dominos`, `pizza hut`, `mcdonald(s)`, `kfc`, `burger king`, `subway`, `restaurant(s)`, `cafe`, `cafeteria`, `coffee`, `starbucks`, `cafe coffee day`, `ccd`, `barbeque`, `barbecue`, `biryani`, `bakery`, `food(s)`, `food court`, `dining`, `eatery`, `freshmenu`, `faasos`, `behrouz`, `juice`, `juice center`, `tea stall`, `canteen` |
| 15 | `entertainment` → `entertainment` | debit | `bookmyshow`, `book my show`, `pvr`, `inox`, `cinepolis`, `cinema(s)`, `movie(s)`, `theatre`, `theater`, `gaming`, `steam games`, `playstation`, `xbox`, `concert`, `event ticket`, `amusement`, `water park`, `zoo` |
| 16 | `healthcare` → `healthcare` | debit | `pharmacy`, `pharmacies`, `medical`, `medical store`, `hospital(s)`, `clinic`, `doctor`, `apollo pharmacy`, `apollo hospital`, `pharmeasy`, `netmeds`, `1mg`, `tata 1mg`, `practo`, `diagnostic(s)`, `pathology`, `lab test`, `dental`, `dentist`, `pharma`, `medplus`, `fortis`, `manipal`, `thyrocare`, `health checkup`, `lal pathlabs`, `dr lal`, `max hospital` |
| 17 | `personal-care` → `personal-care` | debit | `salon(s)`, `spa`, `barber`, `haircut`, `hair cut`, `grooming`, `nykaa`, `purplle`, `mamaearth`, `beardo`, `bombay shaving`, `gym`, `gymnasium`, `fitness`, `cult fit`, `cultfit`, `yoga studio` |
| 18 | `education` → `education` | debit | `tuition`, `tuition fee(s)`, `school fee(s)`, `college fee(s)`, `university`, `course(s)`, `udemy`, `coursera`, `byju(s)`, `unacademy`, `vedantu`, `physicswallah`, `exam fee(s)`, `education`, `stationery`, `book store`, `bookstore` |
| 19 | `shopping` → `shopping` | debit | `amazon`, `amazon india`, `flipkart`, `myntra`, `ajio`, `meesho`, `tatacliq`, `snapdeal`, `decathlon`, `ikea`, `croma`, `reliance digital`, `vijay sales`, `lifestyle`, `westside`, `pantaloons`, `max fashion`, `zara`, `h m`, `uniqlo`, `shoppers stop`, `shopping`, `shopping mall`, `mall` |
| 20 | `atm-withdrawals` → `atm-withdrawals` | debit | `atm`, `atm withdrawal`, `atm wdl`, `atm cash`, `cash withdrawal`, `cash wdl`, `cwdr` |
| 21 | `other-credits` → `other-credits` (confidence `medium`) | credit | `cashback`, `cash back`, `reward`, `rewards`, `reward points`, `dividend`, `dividends` |

After these 21 groups, the engine runs **candidate detection** (see §5), not a built-in family rule: family cues only change the *suggestion* of a transfer-like narration. A family word alone without a transfer token/phrase stays uncategorized. Users' rules always run before this table; the Categories view shows this exact array in its read-only "Built-in rule reference".

Notes:
- No individual person's name is hardcoded anywhere. People are learned only through user rules.
- Generic merchant keywords are signals, not certainties; any match can be overridden by a user rule or manual edit.
- Credits that match a merchant keyword for an expense-only category do not auto-categorize (direction mismatch); they continue to candidate/unknown handling.
- `contains`, built-in keywords, and family/transfer phrase matching all use **whole-word phrase containment** on the normalized narration (`UPI/DR/...` becomes `UPI DR ...`), so `JIO FIBER` matches `jio fiber` in bills-utilities before `jio` in mobile-recharge.

## 5. Personal-transfer candidate detection

Purpose: surface transfers that look person-to-person instead of guessing.

`isTransferLike(norm)` is true when the normalized narration contains any:
- `TRANSFER_TOKENS` as a whole-word phrase: `UPI`, `NEFT`, `IMPS`, `RTGS`, `MMT`, `P2P`;
- `TRANSFER_PHRASES`: `transfer to`, `transferred to`, `sent to`, `received from`, `money transfer`, `fund transfer`, `send money`, `transfer from`.

This check runs **only after all 21 built-in rule groups and all user rules have failed to match**. So UPI merchant narrations with a recognised merchant keyword are categorized normally; any other UPI/NEFT/IMPS narration is a candidate (asked, never assumed). If a family cue (`FAMILY_CUES`: `family`, `father`, `mother`, `parents`, `brother`, `sister`, `wife`, `husband`, `son`, `daughter`, `home expense`, `mummy`, `papa`, `mom`, `dad`) is found in the narration, suggestion = `family`; otherwise debit → `personal-transfers`, credit → `personal-transfers-received`. In all cases: `status:"needs_review"`, `categoryId:null`, `source:null`, `confidence:"low"`, `clarificationType:"personal-transfer"`. The pending panel lists these under **Unidentified Personal Transfers** with the suggestion and "not applied" wording.

Explicit rent/tiffin/salary/refund/etc. rules run first, so `UPI/DR/.../RENT` categorizes as Rent without asking.

## 6. User resolution

Ways to resolve:
1. Dashboard pending panel: `Categorize` opens the shared Edit-Category modal (see 06 §3.3). Pick a category (filtered by direction); optionally tick **"Remember this choice as a rule for future statements"** (default off) and edit pattern, match type and direction. Saving marks the transaction `status:"categorized"`, `source/categorySource:"user"`, `categoryConfidence:"high"`, `categoryReason:"Set by user"`, `categorizedAt` set. A new rule is `unshift`ed into `state.rules`; if "Also apply this rule to other pending matching transactions now" (default on) it is applied across all statements to transactions with `status !== "categorized"`. The resolved transaction itself remains source `"user"`; future/other matches become `"rule"`.
2. Transactions table `Categorize` / edit button: same shared modal.
3. Categories view Add rule: pattern, match, direction, category; optional "Apply to matching unresolved transactions now" (default on). Toggling an existing rule only enables/disables it for future matching (it does not retroactively apply or revert); editing a rule with apply-now checked applies the updated rule to unresolved transactions only.

Rule suggestion when resolving:
- `suggestRulePattern(description)`: uppercase alphanumeric tokens of ≥3 chars; filters `STOP_WORDS` (UPI, NEFT, REF, bank/PSP codes, etc.) and all-digit tokens; picks the longest remaining token, falling back to all tokens then the first trimmed word (≤32 chars). Prefilled as `contains` with direction set to the transaction's direction; the user can edit. Default "remember" checkbox is **off**.
- The modal preview validates the rule live and reports how many **other pending** transactions the rule matches right now; after saving, the toast reports how many other pending transactions were changed.
- `applyUserCategory` keeps `clarificationType` and `suggestedCategoryId` on the transaction (provenance; suggestion is no longer displayed in the transaction row once categorized). `applyRuleToTransactions` only touches transactions whose `status !== "categorized"` and applies `source:"rule"`.

## 7. Direction compatibility and editing

- `allowedCategoriesForDirection('debit')` → default/custom categories with kind `expense` or `excluded`, sorted by `order` then name, excluding `system`/`uncategorized`.
- `allowedCategoriesForDirection('credit')` → kinds `income`, `refund`, `reimbursement`, `transfer-in`, `excluded`, same sorting.
- Editing a category (shared modal):
  - allowed for every transaction (categorized or pending);
  - sets `categoryId`, `status:"categorized"`, `source/categorySource:"user"`, `categoryConfidence:"high"`, `categoryReason:"Set by user"`, `categorizedAt`;
  - never changes description, amounts, balance, reference or date;
  - optional rule creation as above; incompatible category is rejected before save.
- Built-in auto categories can be overridden; the table shows source tag **Auto** (builtin), **Rule**, or **Confirmed** (user).
- Custom categories: `validateCustomCategory` requires name 1–40 chars, unique case-insensitive name, kind in `expense|income|excluded`, colour `#rrggbb`. Editing a custom category allows rename/recolor only (kind control disabled; type cannot change after creation). Default categories are read-only.
- Custom category deletion is **not blocked**: the confirm modal warns how many transactions use it and how many saved rules target it; on confirm it removes the custom category, deletes rules targeting it, and calls `unresolveTransaction` on affected transactions (`categoryId:null`, `categorySource:null`, `source:null`, `status:"uncategorized"`, `categoryConfidence:null`, `categoryReason` explains deletion, `suggestedCategoryId:null`, `clarificationType:"unknown"`, `categorizedAt:null`).

## 8. UI provenance labels

| Internal status/source | Display label | Meaning |
| --- | --- | --- |
| categorized / builtin | **Auto** | Confidently matched a built-in rule |
| categorized / rule | **Rule** | Matched a saved user rule (or was resolved by one with apply-now) |
| categorized / user | **Confirmed** | User chose the category |
| needs_review | **Needs review** (amber) + `Suggested: <name>` | Suggested category shown with "not applied"; not assigned |
| uncategorized | **Uncategorized** (red) | No suggestion; user must choose |
| duplicateSuspect | **Possible duplicate** | Kept in import but flagged for review |

The same labels are used by `exports.sourceLabel` for CSV/Excel Status column and PDF confirmation text. `needs_review` and `uncategorized` (any `status !== "categorized"`) block final PDF generation; categorized rows (Auto, Rule, Confirmed) do not.
