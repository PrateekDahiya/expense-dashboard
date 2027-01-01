import assert from 'node:assert/strict';
import { calculations, categoryEngine } from '../helpers/load-core.mjs';
import { makeState, makeStatement, txn } from '../helpers/fixtures.mjs';

function sumBy(arr, fn) {
  return arr.reduce(function (a, b) { return a + fn(b); }, 0);
}

function monthStatement(id, monthKey, opening, txns) {
  let bal = opening;
  const list = txns.map(function (t, i) {
    const debit = t.debitPaise || 0;
    const credit = t.creditPaise || 0;
    bal += credit - debit;
    const day = String(i + 1).padStart(2, '0');
    return txn(Object.assign({
      id: id + '_' + day,
      date: monthKey + '-' + day,
      dateRaw: day + '/' + monthKey.slice(5, 7) + '/' + monthKey.slice(0, 4),
      balancePaise: bal
    }, t));
  });
  return makeStatement({
    id,
    fileName: id + '.csv',
    meta: {
      reportMonth: monthKey,
      periodFrom: monthKey + '-01',
      periodTo: monthKey + '-28',
      openingBalancePaise: opening,
      openingBalanceSource: 'statement',
      closingBalancePaise: bal,
      closingBalanceSource: 'statement'
    },
    transactions: list
  });
}

function selectionState() {
  const oct = monthStatement('st_oct', '2025-10', 1000000, [
    { description: 'NEFT CR SALARY OCT 2025 ACME CORP', debitPaise: 0, creditPaise: 500000, categoryId: 'salary', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/DR/1/RENT/HOUSE OWNER', debitPaise: 120000, creditPaise: 0, categoryId: 'rent', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/DR/2/BLINKIT/YESB', debitPaise: 30000, creditPaise: 0, categoryId: 'groceries', categorySource: 'builtin', source: 'builtin' }
  ]);
  const nov = monthStatement('st_nov', '2025-11', 1350000, [
    { description: 'UPI/DR/3/TIFFIN SERVICE/YESB', debitPaise: 25000, creditPaise: 0, categoryId: 'tiffin', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/CR/4/AMAZON REFUND', debitPaise: 0, creditPaise: 10000, categoryId: 'refunds', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/DR/5/AIRTEL BILL', debitPaise: 50000, creditPaise: 0, categoryId: 'bills-utilities', categorySource: 'builtin', source: 'builtin' }
  ]);
  const dec = monthStatement('st_dec', '2025-12', 1285000, [
    { description: 'NEFT CR SALARY DEC 2025 ACME CORP', debitPaise: 0, creditPaise: 500000, categoryId: 'salary', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/CR/6/ACME CORP REIMBURSEMENT', debitPaise: 0, creditPaise: 20000, categoryId: 'reimbursements', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/CR/7/PRIYA NAIR/SBI/CREDIT', debitPaise: 0, creditPaise: 30000, categoryId: 'personal-transfers-received', categorySource: 'user', source: 'user', clarificationType: 'personal-transfer' },
    { description: 'UPI/CR/8/OWN ACCOUNT SWEEP FROM', debitPaise: 0, creditPaise: 40000, categoryId: 'internal-transfer', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/DR/9/OWN ACCOUNT SWEEP TO', debitPaise: 10000, creditPaise: 0, categoryId: 'internal-transfer', categorySource: 'builtin', source: 'builtin' },
    { description: 'UPI/DR/10/RAHUL SHARMA/HDFC', debitPaise: 15000, creditPaise: 0, categoryId: 'personal-transfers', categorySource: 'user', source: 'user', clarificationType: 'personal-transfer' },
    { description: 'UPI/DR/11/PENDING DEBIT', debitPaise: 5000, creditPaise: 0, status: 'needs_review', categoryId: null, categorySource: null, source: null, suggestedCategoryId: 'personal-transfers', clarificationType: 'personal-transfer' },
    { description: 'UPI/CR/12/PENDING CREDIT', debitPaise: 0, creditPaise: 3000, status: 'needs_review', categoryId: null, categorySource: null, source: null, suggestedCategoryId: 'personal-transfers-received', clarificationType: 'unknown' }
  ]);
  return makeState({
    statements: [oct, nov, dec],
    settings: { activeMonth: '2025-12' }
  });
}

const SCALAR_KEYS = [
  'totalCreditsPaise', 'totalDebitsPaise', 'totalIncomePaise', 'totalRefundsPaise', 'totalReimbursementsPaise',
  'totalPersonalReceivedPaise', 'pendingCreditsPaise', 'excludedCreditsPaise', 'totalExpensesPaise',
  'excludedDebitsPaise', 'pendingDebitsPaise', 'rentPaise', 'tiffinPaise', 'otherExpensesPaise',
  'netSpendingPaise', 'netCashFlowPaise', 'txnCount', 'statementCount', 'pendingCount',
  'pendingTransferCount', 'pendingUnknownCount', 'needsReviewCount', 'uncategorizedCount'
];

export default function (t) {
  t.test('SEL-01 single-month selection has summarizeMonth parity plus selection metadata', function () {
    const state = selectionState();
    const month = calculations.summarizeMonth(state, '2025-11');
    const sel = calculations.summarizeSelection(state, '2025-11');
    assert.equal(sel.monthKey, '2025-11');
    assert.deepEqual(sel.selectedMonths, ['2025-11']);
    assert.equal(sel.primaryMonth, '2025-11');
    assert.equal(sel.isMulti, false);
    assert.equal(sel.monthSummaries.length, 1);
    assert.equal(sel.monthSummaries[0].monthKey, '2025-11');
    Object.keys(month).forEach(function (k) {
      assert.deepEqual(sel[k], month[k], 'field mismatch vs summarizeMonth: ' + k);
    });
    const monthKeys = Object.keys(month).sort();
    const selKeys = Object.keys(sel).sort();
    const extra = ['isMulti', 'monthSummaries', 'primaryMonth', 'selectedMonths'];
    assert.deepEqual(selKeys, monthKeys.concat(extra).sort());
    assert.equal(sel.hasData, true);
    assert.equal(sel.totalExpensesPaise, 75000);
    assert.equal(sel.totalRefundsPaise, 10000);
    assert.equal(sel.reconStatus, 'reconciled');
  });

  t.test('SEL-02 normalizeSelectedMonths: string/array, dedupe, newest-first, invalid ignored, fallbacks', function () {
    const state = selectionState();
    assert.deepEqual(calculations.normalizeSelectedMonths(state, '2025-11'), ['2025-11']);
    assert.deepEqual(calculations.normalizeSelectedMonths(state, ['2025-10', '2025-12', '2025-10', '2025-01', 'nope']), ['2025-12', '2025-10']);
    assert.deepEqual(calculations.normalizeSelectedMonths(state, ['2025-11']), ['2025-11']);
    // Invalid/absent selection falls back to activeMonth when valid.
    assert.deepEqual(calculations.normalizeSelectedMonths(state, ['2025-01']), ['2025-12']);
    assert.deepEqual(calculations.normalizeSelectedMonths(state, []), ['2025-12']);
    assert.deepEqual(calculations.normalizeSelectedMonths(state, undefined), ['2025-12']);
    assert.deepEqual(calculations.normalizeSelectedMonths(state, null), ['2025-12']);

    const activeOct = JSON.parse(JSON.stringify(state));
    activeOct.settings.activeMonth = '2025-10';
    assert.deepEqual(calculations.normalizeSelectedMonths(activeOct, 'bad'), ['2025-10']);

    const noActive = JSON.parse(JSON.stringify(state));
    noActive.settings.activeMonth = null;
    assert.deepEqual(calculations.normalizeSelectedMonths(noActive, []), ['2025-12']);

    const noActiveInvalid = JSON.parse(JSON.stringify(state));
    noActiveInvalid.settings.activeMonth = '2024-01';
    assert.deepEqual(calculations.normalizeSelectedMonths(noActiveInvalid, ['2024-01']), ['2025-12']);

    const emptyState = makeState({ statements: [], settings: { activeMonth: '2025-12' } });
    assert.deepEqual(calculations.normalizeSelectedMonths(emptyState, ['2025-12']), []);
    assert.deepEqual(calculations.normalizeSelectedMonths(emptyState, []), []);
  });

  t.test('SEL-03 multi-month additive totals, tie-outs, buckets, income rows and pending counts', function () {
    const state = selectionState();
    const keys = ['2025-10', '2025-11', '2025-12'];
    const monthSummaries = keys.map(function (k) { return calculations.summarizeMonth(state, k); });
    const sel = calculations.summarizeSelection(state, ['2025-10', '2025-12', '2025-11']);

    assert.equal(sel.monthKey, null);
    assert.equal(sel.isMulti, true);
    assert.deepEqual(sel.selectedMonths, ['2025-12', '2025-11', '2025-10']);
    assert.equal(sel.primaryMonth, '2025-12');
    assert.equal(sel.monthSummaries.length, 3);
    assert.deepEqual(sel.monthSummaries.map(function (s) { return s.monthKey; }), ['2025-12', '2025-11', '2025-10']);
    assert.equal(sel.hasData, true);
    assert.equal(sel.isSample, false);

    SCALAR_KEYS.forEach(function (k) {
      const expected = sumBy(monthSummaries, function (s) { return s[k]; });
      assert.equal(sel[k], expected, 'additive field mismatch: ' + k);
    });

    assert.equal(sel.totalCreditsPaise, 1103000);
    assert.equal(sel.totalDebitsPaise, 255000);
    assert.equal(sel.totalIncomePaise, 1000000);
    assert.equal(sel.totalRefundsPaise, 10000);
    assert.equal(sel.totalReimbursementsPaise, 20000);
    assert.equal(sel.totalPersonalReceivedPaise, 30000);
    assert.equal(sel.pendingCreditsPaise, 3000);
    assert.equal(sel.excludedCreditsPaise, 40000);
    assert.equal(sel.totalExpensesPaise, 245000);
    assert.equal(sel.excludedDebitsPaise, 10000);
    assert.equal(sel.pendingDebitsPaise, 5000);
    assert.equal(sel.rentPaise, 120000);
    assert.equal(sel.tiffinPaise, 25000);
    assert.equal(sel.otherExpensesPaise, 100000);
    assert.equal(sel.netSpendingPaise, 215000);
    assert.equal(sel.netCashFlowPaise, 848000);
    assert.equal(sel.txnCount, 14);
    assert.equal(sel.statementCount, 3);
    assert.equal(sel.transactions.length, 14);
    assert.equal(sel.statements.length, 3);

    // Tie-outs
    assert.equal(sel.totalDebitsPaise, sel.totalExpensesPaise + sel.excludedDebitsPaise);
    assert.equal(sel.totalCreditsPaise, sel.totalIncomePaise + sel.totalRefundsPaise + sel.totalReimbursementsPaise + sel.totalPersonalReceivedPaise + sel.pendingCreditsPaise + sel.excludedCreditsPaise);
    assert.equal(sel.totalExpensesPaise, sel.rentPaise + sel.tiffinPaise + sel.otherExpensesPaise);
    assert.equal(sel.netCashFlowPaise, sel.totalCreditsPaise - sel.totalDebitsPaise);
    assert.equal(sel.netSpendingPaise, sel.totalExpensesPaise - sel.totalRefundsPaise - sel.totalReimbursementsPaise);
    assert.deepEqual(sel.integrityWarnings, []);

    // Period + sample flag
    assert.equal(sel.periodFrom, '2025-10-01');
    assert.equal(sel.periodTo, '2025-12-28');
    const sampleCopy = JSON.parse(JSON.stringify(state));
    sampleCopy.statements[0].isSample = true;
    assert.equal(calculations.summarizeSelection(sampleCopy, keys).isSample, true);

    // Counts (sum of month summary counts; rent/tiffin totals live on summary.rent/tiffin as in summarizeMonth)
    assert.deepEqual(sel.counts, {
      rent: 0, tiffin: 0, expense: 5, income: 2, refund: 1, reimbursement: 1,
      excludedCredits: 1, excludedDebits: 1, pendingDebits: 1, pendingCredits: 1
    });
    monthSummaries.forEach(function (s) {
      Object.keys(sel.counts).forEach(function (k) {
        assert.equal(typeof s.counts[k], 'number');
      });
    });

    // Rent & tiffin merged
    assert.equal(sel.rent.totalPaise, 120000);
    assert.equal(sel.rent.count, 1);
    assert.equal(sel.rent.txns.length, 1);
    assert.equal(sel.tiffin.totalPaise, 25000);
    assert.equal(sel.tiffin.count, 1);
    assert.equal(sel.tiffin.txns.length, 1);

    // Other expense breakdown: merged by category, pending last, sorted total desc, pcts recomputed
    assert.deepEqual(sel.otherBreakdown.map(function (b) { return b.name; }), ['Bills & Utilities', 'Groceries', 'Personal Transfers', 'Pending clarification']);
    assert.deepEqual(sel.otherBreakdown.slice(0, 3).map(function (b) { return b.categoryId; }), ['bills-utilities', 'groceries', 'personal-transfers']);
    assert.deepEqual(sel.otherBreakdown.map(function (b) { return b.totalPaise; }), [50000, 30000, 15000, 5000]);
    assert.deepEqual(sel.otherBreakdown.map(function (b) { return b.count; }), [1, 1, 1, 1]);
    assert.deepEqual(sel.otherBreakdown.map(function (b) { return b.pct; }), [50, 30, 15, 5]);
    assert.equal(sel.otherBreakdown[3].pending, true);
    assert.equal(sel.otherBreakdown[0].pending, false);
    assert.equal(sumBy(sel.otherBreakdown, function (b) { return b.totalPaise; }), sel.otherExpensesPaise);
    assert.equal(sumBy(sel.otherBreakdown, function (b) { return b.pct; }), 100);
    assert.equal(sel.otherBreakdown.every(function (b) { return Array.isArray(b.txns) && b.txns.length === b.count; }), true);

    // Expense distribution: merged incl. rent/tiffin/pending, sorted total desc, pcts of total expenses
    assert.deepEqual(sel.expenseDistribution.map(function (b) { return b.name; }), ['Rent', 'Bills & Utilities', 'Groceries', 'Tiffin', 'Personal Transfers', 'Pending clarification']);
    assert.deepEqual(sel.expenseDistribution.slice(0, 5).map(function (b) { return b.categoryId; }), ['rent', 'bills-utilities', 'groceries', 'tiffin', 'personal-transfers']);
    assert.equal(sumBy(sel.expenseDistribution, function (b) { return b.totalPaise; }), sel.totalExpensesPaise);
    assert.equal(sumBy(sel.expenseDistribution, function (b) { return b.count; }), 6);
    const totalPct = sumBy(sel.expenseDistribution, function (b) { return b.pct; });
    assert.ok(Math.abs(totalPct - 100) < 0.001, 'distribution pct sum ' + totalPct);
    assert.equal(sel.expenseDistribution[0].pct, (120000 / 245000) * 100);

    // Expense txns merged
    assert.equal(sel.expenseTxns.length, 6);
    assert.equal(sumBy(sel.expenseTxns, function (x) { return x.debitPaise; }), sel.totalExpensesPaise);

    // Income rows + buckets
    assert.deepEqual(sel.income.incomeRows.map(function (r) { return r.categoryId; }), ['salary', 'freelance-other-income', 'bank-interest', 'other-credits']);
    assert.equal(sel.income.incomeRows[0].totalPaise, 1000000);
    assert.equal(sel.income.incomeRows[0].count, 2);
    assert.equal(sel.income.incomeRows[0].txns.length, 2);
    assert.equal(sel.income.incomeRows[1].totalPaise, 0);
    assert.deepEqual(sel.income.rows.map(function (r) { return r.key; }), [
      'salary', 'freelance-other-income', 'bank-interest', 'other-credits',
      '__income_total__', 'refunds', 'reimbursements', 'personal-transfers-received',
      'pending-credits', 'excluded-credits', '__total_credits__'
    ]);
    assert.deepEqual(sel.income.rows.map(function (r) { return r.group; }), [
      'income', 'income', 'income', 'income', 'subtotal', 'credit', 'credit', 'credit', 'credit', 'credit', 'total'
    ]);
    const totalIncomeRow = sel.income.rows.find(function (r) { return r.key === '__income_total__'; });
    assert.equal(totalIncomeRow.totalPaise, 1000000);
    assert.equal(totalIncomeRow.count, 2);
    const totalCreditsRow = sel.income.rows.find(function (r) { return r.key === '__total_credits__'; });
    assert.equal(totalCreditsRow.totalPaise, 1103000);
    assert.equal(totalCreditsRow.txns, null);
    assert.equal(sel.income.incomeTxns.length, 2);
    assert.equal(sel.income.refunds.totalPaise, 10000);
    assert.equal(sel.income.refunds.count, 1);
    assert.equal(sel.income.refunds.id, 'refunds');
    assert.equal(sel.income.reimbursements.totalPaise, 20000);
    assert.equal(sel.income.reimbursements.id, 'reimbursements');
    assert.equal(sel.income.personalReceived.totalPaise, 30000);
    assert.equal(sel.income.personalReceived.id, 'personal-transfers-received');
    assert.equal(sel.income.pendingCredits.totalPaise, 3000);
    assert.equal(sel.income.pendingCredits.count, 1);
    assert.equal(sel.income.pendingCredits.pending, true);
    assert.equal(sel.income.excludedCredits.totalPaise, 40000);
    assert.equal(sel.income.excludedCredits.count, 1);

    // Pending merged (date desc, stable) and counts
    assert.equal(sel.pending.all.length, 2);
    assert.equal(sel.pending.personal.length, 1);
    assert.equal(sel.pending.other.length, 1);
    assert.equal(sel.pending.all[0].date >= sel.pending.all[1].date, true);
    assert.equal(sel.pending.all[0].id, 'st_dec_08');
    assert.equal(sel.pending.all[1].id, 'st_dec_07');
    assert.equal(sel.pending.count, 2);
    assert.equal(sel.pendingCount, 2);
    assert.equal(sel.pendingTransferCount, 1);
    assert.equal(sel.pendingUnknownCount, 1);
    assert.equal(sel.needsReviewCount, 2);
    assert.equal(sel.uncategorizedCount, 0);
  });

  t.test('SEL-04 combined reconciliation: reconciled, mismatch, unavailable and per-statement data', function () {
    const state = selectionState();
    const keys = ['2025-10', '2025-12', '2025-11'];
    const sel = calculations.summarizeSelection(state, keys);
    assert.equal(sel.reconStatus, 'reconciled');
    assert.equal(sel.reconciliation.status, 'reconciled');
    assert.equal(sel.openingBalancePaise, 3635000);
    assert.equal(sel.closingBalancePaise, 4483000);
    assert.equal(sel.computedClosingPaise, 4483000);
    assert.equal(sel.differencePaise, 0);
    assert.equal(sel.reconciliation.openingBalancePaise, sel.openingBalancePaise);
    assert.equal(sel.reconciliation.closingBalancePaise, sel.closingBalancePaise);
    assert.equal(sel.reconciliation.computedClosingPaise, sel.computedClosingPaise);
    assert.equal(sel.reconciliation.differencePaise, 0);
    assert.equal(sel.reconciliation.statements.length, 3);
    assert.deepEqual(sel.reconciliation.statements.map(function (r) { return r.status; }), ['reconciled', 'reconciled', 'reconciled']);
    assert.equal(sel.reconciliation.statements.every(function (r) { return r.differencePaise === 0; }), true);

    // One statement mismatches -> combined mismatch with per-statement statuses preserved.
    const mismatchState = JSON.parse(JSON.stringify(state));
    const decStmt = mismatchState.statements.find(function (s) { return s.id === 'st_dec'; });
    decStmt.meta.closingBalancePaise += 1000;
    const mm = calculations.summarizeSelection(mismatchState, keys);
    assert.equal(mm.reconStatus, 'mismatch');
    assert.equal(mm.reconciliation.status, 'mismatch');
    assert.equal(mm.computedClosingPaise, 4483000);
    assert.equal(mm.closingBalancePaise, 4484000);
    assert.equal(mm.differencePaise, -1000);
    assert.equal(mm.reconciliation.statements.length, 3);
    const byId = {};
    mm.reconciliation.statements.forEach(function (r) { byId[r.statementId] = r; });
    assert.equal(byId.st_oct.status, 'reconciled');
    assert.equal(byId.st_nov.status, 'reconciled');
    assert.equal(byId.st_dec.status, 'mismatch');
    assert.equal(byId.st_dec.differencePaise, -1000);
    assert.ok(mm.reconciliation.notes.some(function (n) { return /st_dec\.csv: mismatch/.test(n); }));

    // Unavailable when any selected statement lacks balances.
    const unavail = makeStatement({
      id: 'st_unavail', fileName: 'unavail.csv',
      meta: { reportMonth: '2025-12', openingBalancePaise: null, openingBalanceSource: null, closingBalancePaise: 1848000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 'u1', date: '2025-12-01', debitPaise: 0, creditPaise: 500000, balancePaise: null, categoryId: 'salary' })
      ]
    });
    const unavailState = makeState({ statements: [state.statements[0], unavail], settings: { activeMonth: '2025-12' } });
    const un = calculations.summarizeSelection(unavailState, ['2025-10', '2025-12']);
    assert.equal(un.reconStatus, 'unavailable');
    assert.equal(un.reconciliation.status, 'unavailable');
    assert.equal(un.openingBalancePaise, null);
    assert.equal(un.computedClosingPaise, null);
    assert.equal(un.differencePaise, null);
    assert.equal(un.closingBalancePaise, 1350000 + 1848000);
    assert.deepEqual(un.reconciliation.missing, ['opening']);
    assert.equal(un.reconciliation.statements.length, 2);
    assert.deepEqual(un.reconciliation.statements.map(function (r) { return r.status; }), ['unavailable', 'reconciled']);
    assert.equal(un.reconciliation.statements[0].statementId, 'st_unavail');
    assert.ok(un.reconciliation.notes.some(function (n) { return /unavail\.csv: full reconciliation unavailable/.test(n); }));

    // A mismatch anywhere wins over unavailable, while per-statement statuses remain visible.
    const mixed = makeState({
      statements: [state.statements[0], unavail, mismatchState.statements.find(function (s) { return s.id === 'st_dec'; })],
      settings: { activeMonth: '2025-12' }
    });
    const mx = calculations.summarizeSelection(mixed, ['2025-10', '2025-12']);
    assert.equal(mx.reconStatus, 'mismatch');
    assert.equal(mx.openingBalancePaise, null);
    assert.equal(mx.differencePaise, null);
    const mxStatuses = mx.reconciliation.statements.map(function (r) { return r.statementId + ':' + r.status; });
    assert.ok(mxStatuses.includes('st_oct:reconciled'));
    assert.ok(mxStatuses.includes('st_unavail:unavailable'));
    assert.ok(mxStatuses.includes('st_dec:mismatch'));
  });

  t.test('SEL-05 subset selection aggregates only the chosen months', function () {
    const state = selectionState();
    const sel = calculations.summarizeSelection(state, ['2025-10']);
    assert.equal(sel.monthKey, '2025-10');
    assert.equal(sel.isMulti, false);
    assert.equal(sel.txnCount, 3);
    assert.equal(sel.totalCreditsPaise, 500000);
    assert.equal(sel.totalDebitsPaise, 150000);

    const pair = calculations.summarizeSelection(state, ['2025-10', '2025-12']);
    assert.equal(pair.isMulti, true);
    assert.equal(pair.txnCount, 11);
    assert.equal(pair.statementCount, 2);
    assert.equal(pair.totalCreditsPaise, 500000 + 593000);
    assert.equal(pair.totalDebitsPaise, 150000 + 30000);
    assert.equal(pair.totalRefundsPaise, 0);
    assert.equal(pair.tiffinPaise, 0);
    assert.equal(pair.rentPaise, 120000);
    assert.equal(pair.otherExpensesPaise, 30000 + 20000);
    assert.equal(pair.pendingCount, 2);
    assert.deepEqual(pair.selectedMonths, ['2025-12', '2025-10']);
    assert.equal(pair.primaryMonth, '2025-12');
    assert.equal(pair.periodFrom, '2025-10-01');
    assert.equal(pair.periodTo, '2025-12-28');
    assert.deepEqual(pair.otherBreakdown.map(function (b) { return b.name; }), ['Groceries', 'Personal Transfers', 'Pending clarification']);
    assert.equal(pair.reconStatus, 'reconciled');
    assert.equal(pair.openingBalancePaise, 1000000 + 1285000);
    assert.equal(pair.closingBalancePaise, 1350000 + 1848000);
    assert.equal(pair.differencePaise, 0);
  });

  t.test('SEL-06 no-data selection shape (empty statements state)', function () {
    const emptyState = makeState({ statements: [], settings: { activeMonth: null } });
    const sel = calculations.summarizeSelection(emptyState, ['2025-11']);
    assert.equal(sel.hasData, false);
    assert.deepEqual(sel.selectedMonths, []);
    assert.equal(sel.primaryMonth, null);
    assert.equal(sel.isMulti, false);
    assert.equal(sel.monthKey, null);
    assert.deepEqual(sel.monthSummaries, []);
    assert.equal(sel.statementCount, 0);
    assert.equal(sel.txnCount, 0);
    assert.deepEqual(sel.statements, []);
    assert.deepEqual(sel.transactions, []);
    assert.equal(sel.totalCreditsPaise, 0);
    assert.equal(sel.totalDebitsPaise, 0);
    assert.equal(sel.totalExpensesPaise, 0);
    assert.equal(sel.netCashFlowPaise, 0);
    assert.equal(sel.openingBalancePaise, null);
    assert.equal(sel.closingBalancePaise, null);
    assert.equal(sel.computedClosingPaise, null);
    assert.equal(sel.differencePaise, null);
    assert.equal(sel.reconStatus, 'unavailable');
    assert.equal(sel.reconciliation.noStatements, true);
    assert.deepEqual(sel.otherBreakdown, []);
    assert.deepEqual(sel.expenseDistribution, []);
    assert.equal(sel.pending.count, 0);
    assert.deepEqual(sel.pending.all, []);
    assert.equal(sel.pendingCount, 0);
    assert.deepEqual(sel.counts, {
      rent: 0, tiffin: 0, expense: 0, income: 0, refund: 0, reimbursement: 0,
      excludedCredits: 0, excludedDebits: 0, pendingDebits: 0, pendingCredits: 0
    });
    assert.equal(sel.periodFrom, null);
    assert.equal(sel.periodTo, null);
    assert.equal(sel.isSample, false);
    assert.deepEqual(sel.integrityWarnings, []);
    // Income shape still mirrors summarizeMonth (income categories, total, credit buckets, total credits).
    assert.equal(sel.income.incomeRows.length, 4);
    assert.equal(sel.income.rows[sel.income.rows.length - 1].key, '__total_credits__');
    assert.equal(sel.income.rows.find(function (r) { return r.key === 'refunds'; }).totalPaise, 0);
  });

  t.test('TREND-01 computeMonthlyTrends default unchanged; selection restricts months/categories and MoM uses consecutive selected months', function () {
    const state = selectionState();
    const all = calculations.computeMonthlyTrends(state);
    assert.deepEqual(all.monthKeys, ['2025-10', '2025-11', '2025-12']);
    assert.equal(all.months.length, 3);
    assert.equal(all.monthSummaries.length, 3);
    assert.equal(all.months[0].expenseChange.abs, null);
    assert.equal(all.months[1].expenseChange.abs, 75000 - 150000);
    assert.equal(all.months[1].incomeChange.abs, 0 - 500000);
    assert.equal(all.months[2].expenseChange.abs, 20000 - 75000);
    assert.equal(all.months[2].incomeChange.abs, 500000 - 0);
    assert.equal(all.months[2].netChange.abs, 563000 - (-65000));
    assert.ok(all.categories.some(function (c) { return c.id === 'groceries'; }));

    // Unordered selection with a gap: Dec MoM is computed against Oct (previous selected month), not Nov.
    const sel = calculations.computeMonthlyTrends(state, ['2025-12', '2025-10']);
    assert.deepEqual(sel.monthKeys, ['2025-10', '2025-12']);
    assert.equal(sel.months.length, 2);
    assert.equal(sel.monthSummaries.length, 2);
    assert.deepEqual(sel.monthSummaries.map(function (s) { return s.monthKey; }), ['2025-10', '2025-12']);
    assert.equal(sel.months[0].monthKey, '2025-10');
    assert.equal(sel.months[0].expenseChange.abs, null);
    assert.equal(sel.months[1].monthKey, '2025-12');
    assert.equal(sel.months[1].expensesPaise, 20000);
    assert.equal(sel.months[1].expenseChange.abs, 20000 - 150000);
    assert.equal(sel.months[1].incomeChange.abs, 500000 - 500000);
    assert.equal(sel.months[1].incomeChange.pct, 0);
    assert.equal(sel.months[1].netChange.abs, 563000 - 350000);

    // Categories restricted to selected months: Nov-only categories disappear; category totals only include selected months.
    const catIds = sel.categories.map(function (c) { return c.id; });
    assert.ok(catIds.includes('groceries'));
    assert.ok(catIds.includes('rent'));
    assert.ok(!catIds.includes('tiffin'));
    assert.ok(!catIds.includes('bills-utilities'));
    const groceries = sel.categories.find(function (c) { return c.id === 'groceries'; });
    assert.equal(groceries.totalPaise, 30000);
    assert.deepEqual(groceries.totals, { '2025-10': 30000 });
    const rent = sel.categories.find(function (c) { return c.id === 'rent'; });
    assert.equal(rent.totals['2025-11'], undefined);
    assert.equal(rent.totals['2025-12'], undefined);
    assert.equal(rent.totalPaise, 120000);

    // String selection and invalid key filtering
    const single = calculations.computeMonthlyTrends(state, '2025-11');
    assert.deepEqual(single.monthKeys, ['2025-11']);
    assert.equal(single.months.length, 1);
    assert.equal(single.months[0].expenseChange.abs, null);

    const withInvalid = calculations.computeMonthlyTrends(state, ['2025-11', '2024-01', 'bogus']);
    assert.deepEqual(withInvalid.monthKeys, ['2025-11']);

    const none = calculations.computeMonthlyTrends(state, ['2024-01', 'nope']);
    assert.deepEqual(none.monthKeys, []);
    assert.deepEqual(none.months, []);
    assert.deepEqual(none.monthSummaries, []);
    assert.deepEqual(none.categories, []);
  });

  t.test('CATUSE-01 categoryUsage accepts string or array; selected-month totals summed, all-time unchanged', function () {
    const state = selectionState();
    const single = calculations.categoryUsage(state, '2025-11');
    assert.deepEqual(single.salary, { allCount: 2, allTotalPaise: 1000000, monthCount: 0, monthTotalPaise: 0 });
    assert.deepEqual(single.tiffin, { allCount: 1, allTotalPaise: 25000, monthCount: 1, monthTotalPaise: 25000 });
    assert.deepEqual(single.refunds, { allCount: 1, allTotalPaise: 10000, monthCount: 1, monthTotalPaise: 10000 });

    const multi = calculations.categoryUsage(state, ['2025-10', '2025-12']);
    assert.deepEqual(multi.salary, { allCount: 2, allTotalPaise: 1000000, monthCount: 2, monthTotalPaise: 1000000 });
    assert.deepEqual(multi.rent, { allCount: 1, allTotalPaise: 120000, monthCount: 1, monthTotalPaise: 120000 });
    assert.deepEqual(multi.groceries, { allCount: 1, allTotalPaise: 30000, monthCount: 1, monthTotalPaise: 30000 });
    assert.deepEqual(multi.tiffin, { allCount: 1, allTotalPaise: 25000, monthCount: 0, monthTotalPaise: 0 });
    assert.deepEqual(multi['personal-transfers'], { allCount: 1, allTotalPaise: 15000, monthCount: 1, monthTotalPaise: 15000 });
    // All-time values identical to the single-month call (all statements always counted).
    Object.keys(single).forEach(function (id) {
      assert.equal(multi[id].allCount, single[id].allCount, id + ' allCount');
      assert.equal(multi[id].allTotalPaise, single[id].allTotalPaise, id + ' allTotalPaise');
    });
    // Pending/uncategorized transactions are not counted.
    assert.equal(multi['personal-transfers'].monthCount, 1);

    const oneArray = calculations.categoryUsage(state, ['2025-11']);
    assert.deepEqual(oneArray, single);

    const noneSelected = calculations.categoryUsage(state, ['2024-01']);
    assert.equal(noneSelected.tiffin.monthCount, 0);
    assert.equal(noneSelected.tiffin.monthTotalPaise, 0);
    assert.equal(noneSelected.tiffin.allCount, 1);
  });

  t.test('SEL-07 purity: selection APIs never mutate state or input arrays', function () {
    const state = selectionState();
    const snapshot = JSON.stringify(state);
    const keysInput = ['2025-12', '2025-10', '2025-12'];
    const keysCopy = keysInput.slice();

    const single = calculations.summarizeSelection(state, '2025-11');
    const multi = calculations.summarizeSelection(state, keysInput);
    const noData = calculations.summarizeSelection(makeState({ statements: [], settings: { activeMonth: null } }), ['2025-11']);
    calculations.normalizeSelectedMonths(state, keysInput);
    calculations.computeMonthlyTrends(state, keysInput);
    calculations.categoryUsage(state, keysInput);

    assert.equal(JSON.stringify(state), snapshot, 'state must not be mutated');
    assert.deepEqual(keysInput, keysCopy, 'selection array must not be mutated');

    // Mutating returned collections must not leak into state.
    single.transactions.push({ id: 'fake' });
    single.rent.txns.push({ id: 'fake' });
    single.otherBreakdown[0].txns.push({ id: 'fake' });
    single.pending.all.push({ id: 'fake' });
    multi.transactions.push({ id: 'fake' });
    multi.statements.push({ id: 'fake' });
    multi.rent.txns.push({ id: 'fake' });
    multi.tiffin.txns.push({ id: 'fake' });
    multi.otherBreakdown[0].txns.push({ id: 'fake' });
    multi.expenseDistribution[0].txns.push({ id: 'fake' });
    multi.income.incomeRows[0].txns.push({ id: 'fake' });
    multi.income.refunds.txns.push({ id: 'fake' });
    multi.income.rows[0].txns.push({ id: 'fake' });
    multi.pending.all.push({ id: 'fake' });
    multi.pending.personal.push({ id: 'fake' });
    multi.pending.other.push({ id: 'fake' });
    multi.expenseTxns.push({ id: 'fake' });
    multi.duplicateSuspects.push({ id: 'fake' });
    multi.integrityWarnings.push('fake');
    multi.counts.rent = 999;
    noData.transactions.push({ id: 'fake' });
    assert.equal(JSON.stringify(state), snapshot, 'state must not be mutated through returned collections');

    // Fresh calls still produce the original results.
    const again = calculations.summarizeSelection(state, keysInput);
    assert.equal(again.txnCount, 11);
    assert.equal(again.transactions.length, 11);
    assert.equal(again.rent.txns.length, 1);
    assert.equal(again.pending.all.length, 2);
    assert.equal(again.counts.expense, 3);
    assert.deepEqual(again.selectedMonths, ['2025-12', '2025-10']);
  });
}
