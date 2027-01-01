import assert from 'node:assert/strict';
import { categoryEngine, rules } from '../helpers/load-core.mjs';

const REF = { customCategories: [] };

function debit(desc) {
  return { description: desc, debitPaise: 10000, creditPaise: 0 };
}
function credit(desc) {
  return { description: desc, debitPaise: 0, creditPaise: 10000 };
}
function cat(desc, direction, userRules, ref) {
  const txn = direction === 'credit' ? credit(desc) : debit(desc);
  return categoryEngine.categorizeTransaction(txn, userRules || [], ref || REF);
}
function rule(fields) {
  return Object.assign({ enabled: true, match: 'contains', direction: 'any' }, fields);
}

export default function (t) {
  t.test('CAT-01 SWIGGY INSTAMART categorizes as Groceries, not Food & Dining', function () {
    const d = cat('UPI/DR/123/SWIGGY INSTAMART', 'debit');
    assert.equal(d.status, 'categorized');
    assert.equal(d.categoryId, 'groceries');
    assert.equal(d.source, 'builtin');
  });

  t.test('CAT-02 SWIGGY and ZOMATO categorize as Food & Dining', function () {
    assert.equal(cat('UPI/DR/123/SWIGGY', 'debit').categoryId, 'food-dining');
    assert.equal(cat('UPI/DR/123/ZOMATO', 'debit').categoryId, 'food-dining');
  });

  t.test('CAT-03 UBER INDIA and RAPIDO categorize as Uber / Rapido, not Travel', function () {
    assert.equal(cat('UPI/DR/123/UBER INDIA', 'debit').categoryId, 'uber-rapido');
    assert.equal(cat('UPI/DR/123/RAPIDO', 'debit').categoryId, 'uber-rapido');
  });

  t.test('CAT-04 IRCTC, INDIGO, MAKEMYTRIP and fuel categorize as Travel', function () {
    assert.equal(cat('UPI/DR/123/IRCTC PAYMENT', 'debit').categoryId, 'travel');
    assert.equal(cat('UPI/DR/123/INDIGO AIRLINES', 'debit').categoryId, 'travel');
    assert.equal(cat('UPI/DR/123/MAKEMYTRIP', 'debit').categoryId, 'travel');
    assert.equal(cat('HP PETROL PUMP', 'debit').categoryId, 'travel');
    assert.equal(cat('FUEL STATION', 'debit').categoryId, 'travel');
  });

  t.test('CAT-05 Rent cues match Rent; CURRENT and PARENT are not Rent', function () {
    assert.equal(cat('RENT', 'debit').categoryId, 'rent');
    assert.equal(cat('HOUSE RENT', 'debit').categoryId, 'rent');
    assert.equal(cat('RENT@OKAXIS', 'debit').categoryId, 'rent');
    const current = cat('CURRENT BILL PAYMENT', 'debit');
    assert.notEqual(current.categoryId, 'rent');
    const parent = cat('PARENT CARE', 'debit');
    assert.notEqual(parent.categoryId, 'rent');
    assert.equal(parent.status, 'uncategorized');
  });

  t.test('CAT-06 TIFFIN SERVICE and MESS BILL categorize as Tiffin', function () {
    assert.equal(cat('TIFFIN SERVICE', 'debit').categoryId, 'tiffin');
    assert.equal(cat('MESS BILL', 'debit').categoryId, 'tiffin');
  });

  t.test('CAT-07 NEFT CR ... SALARY ... categorizes as Salary', function () {
    const d = cat('NEFT CR SALARY NOV 2025 ACME CORP', 'credit');
    assert.equal(d.status, 'categorized');
    assert.equal(d.categoryId, 'salary');
  });

  t.test('CAT-08 Interest credit is Bank Interest; interest debit is not Bank Interest', function () {
    assert.equal(cat('INT.PD:123456', 'credit').categoryId, 'bank-interest');
    assert.equal(cat('NEFT CR INTEREST CREDIT', 'credit').categoryId, 'bank-interest');
    const d = cat('INT.PD:123456 INTEREST DEBIT', 'debit');
    assert.notEqual(d.categoryId, 'bank-interest');
  });

  t.test('CAT-09 REFUND, REVERSAL and FAILED TXN credits are Refunds, not income', function () {
    assert.equal(cat('UPI/CR/123/AMAZON REFUND', 'credit').categoryId, 'refunds');
    assert.equal(cat('REVERSAL', 'credit').categoryId, 'refunds');
    assert.equal(cat('UPI/CR/123/FAILED TXN', 'credit').categoryId, 'refunds');
  });

  t.test('CAT-10 REIMBURSEMENT and CLAIM SETTLED credits are Reimbursements', function () {
    assert.equal(cat('UPI/CR/123/ACME CORP REIMBURSEMENT', 'credit').categoryId, 'reimbursements');
    assert.equal(cat('CLAIM SETTLED', 'credit').categoryId, 'reimbursements');
  });

  t.test('CAT-11 SELF TRANSFER, OWN ACCOUNT and SWEEP TO are Internal Transfer', function () {
    const a = cat('SELF TRANSFER TO SAVINGS', 'debit');
    assert.equal(a.categoryId, 'internal-transfer');
    assert.equal(a.status, 'categorized');
    assert.equal(cat('OWN ACCOUNT TRANSFER', 'debit').categoryId, 'internal-transfer');
    assert.equal(cat('SWEEP TO FIXED DEPOSIT', 'debit').categoryId, 'internal-transfer');
    assert.equal(cat('SWEEP FROM FIXED DEPOSIT', 'credit').categoryId, 'internal-transfer');
    assert.equal(categoryEngine.getCategory('internal-transfer', REF).kind, 'excluded');
  });

  t.test('CAT-12 Unknown UPI debit needs review with Personal Transfers suggestion and personal-transfer clarification', function () {
    const d = cat('UPI/DR/123456/RANDOM PERSON/HDFC', 'debit');
    assert.equal(d.status, 'needs_review');
    assert.equal(d.categoryId, null);
    assert.equal(d.suggestedCategoryId, 'personal-transfers');
    assert.equal(d.clarificationType, 'personal-transfer');
    assert.equal(d.source, null);
  });

  t.test('CAT-13 Unknown UPI credit needs review with Personal Transfers Received suggestion', function () {
    const d = cat('UPI/CR/123456/RANDOM PERSON/HDFC', 'credit');
    assert.equal(d.status, 'needs_review');
    assert.equal(d.categoryId, null);
    assert.equal(d.suggestedCategoryId, 'personal-transfers-received');
    assert.equal(d.clarificationType, 'personal-transfer');
  });

  t.test('CAT-14 Unknown NEFT/IMPS debit is a needs_review personal-transfer candidate', function () {
    const a = cat('NEFT DR RANDOM PERSON', 'debit');
    assert.equal(a.status, 'needs_review');
    assert.equal(a.categoryId, null);
    assert.equal(a.suggestedCategoryId, 'personal-transfers');
    const b = cat('IMPS DR 123456 RANDOM PERSON', 'debit');
    assert.equal(b.status, 'needs_review');
    assert.equal(b.suggestedCategoryId, 'personal-transfers');
  });

  t.test('CAT-15 Unknown card POS debit is uncategorized with no suggestion and no auto category', function () {
    const d = cat('POS/412017/ABC LOCAL STORE', 'debit');
    assert.equal(d.status, 'uncategorized');
    assert.equal(d.categoryId, null);
    assert.equal(d.suggestedCategoryId, null);
    assert.equal(d.clarificationType, 'unknown');
  });

  t.test('CAT-16 Family cue in transfer-like narration needs review with Family suggestion', function () {
    const d = cat('UPI/DR/123456/MOTHER', 'debit');
    assert.equal(d.status, 'needs_review');
    assert.equal(d.categoryId, null);
    assert.equal(d.suggestedCategoryId, 'family');
    assert.equal(d.clarificationType, 'personal-transfer');
  });

  t.test('CAT-17 UPI to known merchant keyword auto-categorizes and is not a candidate', function () {
    const d = cat('UPI/DR/123456/BLINKIT', 'debit');
    assert.equal(d.status, 'categorized');
    assert.equal(d.categoryId, 'groceries');
    assert.equal(d.source, 'builtin');
    assert.equal(d.clarificationType, null);
  });

  t.test('CAT-18 JIO FIBER vs JIO RECHARGE vs Airtel broadband map to correct categories', function () {
    assert.equal(cat('UPI/DR/123/JIO FIBER', 'debit').categoryId, 'bills-utilities');
    assert.equal(cat('UPI/DR/123/JIO RECHARGE', 'debit').categoryId, 'mobile-recharge');
    assert.equal(cat('AIRTEL BROADBAND', 'debit').categoryId, 'bills-utilities');
    assert.equal(cat('AIRTEL RECHARGE', 'debit').categoryId, 'mobile-recharge');
  });

  t.test('CAT-19 User rule overrides built-in rule and reports source rule', function () {
    const r = rule({ pattern: 'SWIGGY', categoryId: 'other-expenses' });
    const d = cat('UPI/DR/123/SWIGGY', 'debit', [r]);
    assert.equal(d.status, 'categorized');
    assert.equal(d.categoryId, 'other-expenses');
    assert.equal(d.source, 'rule');
  });

  t.test('CAT-20 Rule match types contains/equals/startsWith/regex and direction filters work; invalid regex rejected/skipped', function () {
    const contains = cat('UPI/DR/123/BLINKIT', 'debit', [rule({ pattern: 'blinkit', match: 'contains', categoryId: 'other-expenses' })]);
    assert.equal(contains.categoryId, 'other-expenses');
    assert.equal(contains.source, 'rule');

    const equals = cat('UPI/DR/123/BLINKIT', 'debit', [rule({ pattern: 'upi/dr/123/blinkit', match: 'equals', categoryId: 'other-expenses' })]);
    assert.equal(equals.categoryId, 'other-expenses');
    assert.equal(equals.source, 'rule');

    const startsWith = cat('UPI/DR/123/BLINKIT', 'debit', [rule({ pattern: 'UPI/DR/123', match: 'startsWith', categoryId: 'other-expenses' })]);
    assert.equal(startsWith.categoryId, 'other-expenses');
    assert.equal(startsWith.source, 'rule');

    const regex = cat('UPI/DR/123/ZOMATO', 'debit', [rule({ pattern: 'ZOMATO', match: 'regex', categoryId: 'other-expenses' })]);
    assert.equal(regex.categoryId, 'other-expenses');
    assert.equal(regex.source, 'rule');

    const creditOnly = rule({ pattern: 'TESTMERCHANT', match: 'contains', direction: 'credit', categoryId: 'salary' });
    const onDebit = cat('UPI/DR/123/TESTMERCHANT', 'debit', [creditOnly]);
    assert.equal(onDebit.categoryId, null);
    assert.notEqual(onDebit.source, 'rule');
    const onCredit = cat('UPI/CR/123/TESTMERCHANT', 'credit', [creditOnly]);
    assert.equal(onCredit.categoryId, 'salary');
    assert.equal(onCredit.source, 'rule');

    const invalidSave = categoryEngine.validateRule({ pattern: '(', match: 'regex', direction: 'any', categoryId: 'other-expenses' }, REF);
    assert.equal(invalidSave.ok, false);
    assert.match(invalidSave.error, /Invalid regular expression/i);

    const invalidRule = rule({ pattern: '(', match: 'regex', categoryId: 'other-expenses' });
    const skipped = cat('UPI/DR/123/SWIGGY', 'debit', [invalidRule]);
    assert.equal(skipped.status, 'categorized');
    assert.equal(skipped.categoryId, 'food-dining');
    assert.equal(skipped.source, 'builtin');
  });

  t.test('CAT-21 Rules with incompatible category direction are skipped safely and rejected at save', function () {
    const expenseRule = rule({ pattern: 'SWIGGY', direction: 'any', categoryId: 'groceries' });
    const onCredit = cat('UPI/CR/123/SWIGGY', 'credit', [expenseRule]);
    assert.notEqual(onCredit.categoryId, 'groceries');
    assert.notEqual(onCredit.source, 'rule');
    assert.equal(onCredit.status, 'needs_review');
    assert.equal(onCredit.suggestedCategoryId, 'personal-transfers-received');

    const incomeRule = rule({ pattern: 'SALARY', direction: 'any', categoryId: 'salary' });
    const onDebit = cat('NEFT DR SALARY ACME', 'debit', [incomeRule]);
    assert.notEqual(onDebit.categoryId, 'salary');
    assert.notEqual(onDebit.source, 'rule');

    const badCredit = categoryEngine.validateRule({ pattern: 'X', match: 'contains', direction: 'credit', categoryId: 'groceries' }, REF);
    assert.equal(badCredit.ok, false);
    assert.match(badCredit.error, /can only be used for debit/i);
    const badDebit = categoryEngine.validateRule({ pattern: 'X', match: 'contains', direction: 'debit', categoryId: 'salary' }, REF);
    assert.equal(badDebit.ok, false);
    assert.match(badDebit.error, /can only be used for credit/i);
  });

  t.test('CAT-22 Disabled rule is not applied', function () {
    const disabled = rule({ pattern: 'SWIGGY', categoryId: 'other-expenses', enabled: false });
    const d = cat('UPI/DR/123/SWIGGY', 'debit', [disabled]);
    assert.equal(d.categoryId, 'food-dining');
    assert.equal(d.source, 'builtin');
  });

  t.test('CAT-23 Manual resolution sets status categorized, source user and leaves amounts unchanged', function () {
    const txn = Object.assign(debit('UPI/DR/123456/RANDOM PERSON/HDFC'), { id: 'txn_1', date: '2025-11-04', dateRaw: '04/11/2025' });
    const decision = categoryEngine.categorizeTransaction(txn, [], REF);
    const pending = categoryEngine.applyDecision(txn, decision);
    const before = JSON.parse(JSON.stringify(pending));
    const resolved = categoryEngine.applyUserCategory(pending, 'personal-transfers', REF, { source: 'user', now: '2026-01-01T00:00:00.000Z' });
    assert.ok(resolved);
    assert.equal(resolved.status, 'categorized');
    assert.equal(resolved.categoryId, 'personal-transfers');
    assert.equal(resolved.source, 'user');
    assert.equal(resolved.categorySource, 'user');
    assert.equal(resolved.categoryReason, 'Set by user');
    assert.equal(resolved.categorizedAt, '2026-01-01T00:00:00.000Z');
    assert.equal(resolved.debitPaise, before.debitPaise);
    assert.equal(resolved.creditPaise, before.creditPaise);
    assert.equal(resolved.description, before.description);
    assert.equal(resolved.date, before.date);
    assert.equal(resolved.clarificationType, 'personal-transfer');
    assert.equal(categoryEngine.applyUserCategory(pending, 'salary', REF), null);
  });

  t.test('CAT-24 Built-in keyword arrays contain no individual personal names; family cues are generic', function () {
    const commonNames = new Set([
      'rahul', 'priya', 'amit', 'neha', 'rohit', 'ananya', 'john', 'jane', 'michael', 'david',
      'suresh', 'ramesh', 'pooja', 'deepak', 'sneha', 'arjun', 'kavya', 'vikram', 'anita', 'sunita',
      'raj', 'ravi', 'kiran', 'manish', 'nisha', 'sharma', 'nair', 'singh', 'kumar', 'patel', 'gupta'
    ]);
    const allowedFamilyCues = new Set([
      'family', 'father', 'mother', 'parents', 'brother', 'sister', 'wife', 'husband', 'son',
      'daughter', 'home expense', 'mummy', 'papa', 'mom', 'dad'
    ]);
    const allKeywords = [];
    rules.BUILTIN_RULES.forEach(function (r) {
      assert.ok(Array.isArray(r.keywords) && r.keywords.length > 0, r.id + ' keywords');
      r.keywords.forEach(function (k) {
        allKeywords.push(k);
        const tokens = k.toLowerCase().split(/[^a-z]+/).filter(Boolean);
        tokens.forEach(function (tok) {
          assert.equal(commonNames.has(tok), false, 'personal name token "' + tok + '" found in rule ' + r.id + ' keyword "' + k + '"');
        });
      });
    });
    rules.FAMILY_CUES.forEach(function (cue) {
      assert.ok(allowedFamilyCues.has(cue), 'unexpected family cue: ' + cue);
    });
    assert.ok(allKeywords.length > 100);
    assert.ok(rules.TRANSFER_TOKENS.every(function (x) { return /^[a-z0-9]+$/i.test(x); }));
    assert.ok(rules.TRANSFER_PHRASES.every(function (x) { return /^[a-z ]+$/i.test(x); }));
  });

  t.test('CAT-25 Categories coverage: all required names/ids/kinds exist plus internal transfer and uncategorized', function () {
    const required = [
      ['groceries', 'Groceries', 'expense'], ['family', 'Family', 'expense'], ['food-dining', 'Food & Dining', 'expense'],
      ['rent', 'Rent', 'expense'], ['tiffin', 'Tiffin', 'expense'], ['travel', 'Travel', 'expense'],
      ['uber-rapido', 'Uber / Rapido', 'expense'], ['shopping', 'Shopping', 'expense'], ['entertainment', 'Entertainment', 'expense'],
      ['bills-utilities', 'Bills & Utilities', 'expense'], ['mobile-recharge', 'Mobile Recharge', 'expense'],
      ['healthcare', 'Healthcare', 'expense'], ['personal-care', 'Personal Care', 'expense'], ['education', 'Education', 'expense'],
      ['subscriptions', 'Subscriptions', 'expense'], ['atm-withdrawals', 'ATM Withdrawals', 'expense'],
      ['personal-transfers', 'Personal Transfers', 'expense'], ['other-expenses', 'Other Expenses', 'expense'],
      ['salary', 'Salary', 'income'], ['freelance-other-income', 'Freelance / Other Income', 'income'],
      ['bank-interest', 'Bank Interest', 'income'], ['other-credits', 'Other Credits', 'income'],
      ['refunds', 'Refunds', 'refund'], ['reimbursements', 'Reimbursements', 'reimbursement'],
      ['personal-transfers-received', 'Personal Transfers Received', 'transfer-in'],
      ['internal-transfer', 'Transfer Between Own Accounts', 'excluded'], ['uncategorized', 'Uncategorized', 'system']
    ];
    const all = rules.DEFAULT_CATEGORIES;
    assert.equal(all.length, 27);
    const byId = {};
    all.forEach(function (c) { byId[c.id] = c; });
    assert.equal(new Set(all.map(function (c) { return c.id; })).size, 27);
    assert.equal(new Set(all.map(function (c) { return c.name; })).size, 27);
    required.forEach(function (r) {
      assert.ok(byId[r[0]], 'missing ' + r[0]);
      assert.equal(byId[r[0]].name, r[1]);
      assert.equal(byId[r[0]].kind, r[2]);
    });
    assert.equal(byId['uncategorized'].system, true);
    assert.equal(byId['internal-transfer'].system, undefined);
    assert.ok(byId['internal-transfer'].builtin);
    assert.ok(byId['uncategorized'].builtin);
    const debitIds = categoryEngine.allowedCategoriesForDirection('debit', REF).map(function (c) { return c.id; });
    const creditIds = categoryEngine.allowedCategoriesForDirection('credit', REF).map(function (c) { return c.id; });
    assert.ok(debitIds.includes('internal-transfer'));
    assert.ok(creditIds.includes('internal-transfer'));
    assert.ok(!debitIds.includes('uncategorized'));
    assert.ok(!creditIds.includes('uncategorized'));
  });

  t.test('CAT-26 Custom category assignment and direction compatibility', function () {
    const expenseCat = categoryEngine.makeCustomCategory({ name: 'Pets', kind: 'expense', color: '#ff8800' });
    const incomeCat = categoryEngine.makeCustomCategory({ name: 'Bonus', kind: 'income', color: '#00aa55' });
    const ref = { customCategories: [expenseCat, incomeCat] };
    assert.equal(categoryEngine.validateCustomCategory({ name: 'Pets', kind: 'expense', color: '#ff8800' }, ref).ok, false);
    assert.equal(categoryEngine.validateCustomCategory({ name: 'X', kind: 'system', color: '#ff8800' }, ref).ok, false);
    assert.equal(categoryEngine.validateCustomCategory({ name: 'X', kind: 'expense', color: 'red' }, ref).ok, false);
    assert.equal(categoryEngine.validateCustomCategory({ name: 'Travel', kind: 'expense', color: '#ff8800' }, ref).ok, false);
    const valid = categoryEngine.validateCustomCategory({ name: 'Hobbies', kind: 'expense', color: '#123abc' }, ref);
    assert.equal(valid.ok, true);

    const debitIds = categoryEngine.allowedCategoriesForDirection('debit', ref).map(function (c) { return c.id; });
    const creditIds = categoryEngine.allowedCategoriesForDirection('credit', ref).map(function (c) { return c.id; });
    assert.ok(debitIds.includes(expenseCat.id));
    assert.ok(!creditIds.includes(expenseCat.id));
    assert.ok(creditIds.includes(incomeCat.id));
    assert.ok(!debitIds.includes(incomeCat.id));

    const assigned = categoryEngine.applyUserCategory(debit('UPI/DR/1/PET STORE'), expenseCat.id, ref, { source: 'user' });
    assert.ok(assigned);
    assert.equal(assigned.status, 'categorized');
    assert.equal(assigned.categoryId, expenseCat.id);
    assert.equal(categoryEngine.applyUserCategory(credit('UPI/CR/1/PET STORE REFUND'), expenseCat.id, ref), null);
    const assignedIncome = categoryEngine.applyUserCategory(credit('NEFT CR BONUS'), incomeCat.id, ref, { source: 'user' });
    assert.ok(assignedIncome);
    assert.equal(assignedIncome.categoryId, incomeCat.id);
    assert.equal(categoryEngine.applyUserCategory(debit('NEFT DR BONUS'), incomeCat.id, ref), null);
  });
}
