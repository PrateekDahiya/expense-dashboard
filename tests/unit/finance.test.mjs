import assert from 'node:assert/strict';
import {
  calculations, reconciliation, categoryEngine, exportsApi, utils,
  XLSX, jsPDF, autoTable, fonts
} from '../helpers/load-core.mjs';
import {
  workedExampleState, makeState, makeStatement, txn, collectNonFinite
} from '../helpers/fixtures.mjs';

function sumBy(arr, fn) {
  return arr.reduce(function (a, b) { return a + fn(b); }, 0);
}

function assertTieOuts(s) {
  assert.equal(s.totalDebitsPaise, s.totalExpensesPaise + s.excludedDebitsPaise, 'tie 1: debits = expenses + excluded');
  assert.equal(
    s.totalCreditsPaise,
    s.totalIncomePaise + s.totalRefundsPaise + s.totalReimbursementsPaise + s.totalPersonalReceivedPaise + s.pendingCreditsPaise + s.excludedCreditsPaise,
    'tie 2: credits = income + refunds + reimbursements + personal received + pending + excluded'
  );
  assert.equal(s.totalExpensesPaise, s.rentPaise + s.tiffinPaise + s.otherExpensesPaise, 'tie 3: expenses = rent + tiffin + other');
  assert.equal(s.netCashFlowPaise, s.totalCreditsPaise - s.totalDebitsPaise, 'tie 4: net cash flow');
  if (s.reconStatus === 'reconciled' && s.openingBalancePaise !== null && s.closingBalancePaise !== null) {
    assert.equal(s.closingBalancePaise - s.openingBalancePaise, s.netCashFlowPaise, 'tie 5: closing - opening = net cash flow');
  }
}

export default function (t) {
  t.test('FIN-01 Worked example: all summary fields, tie-outs and percentages exact to the paise', function () {
    const state = workedExampleState();
    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.monthKey, '2025-11');
    assert.equal(s.hasData, true);
    assert.equal(s.statementCount, 1);
    assert.equal(s.txnCount, 10);
    assert.equal(s.totalCreditsPaise, 5820000);
    assert.equal(s.totalDebitsPaise, 2450000);
    assert.equal(s.totalIncomePaise, 5000000);
    assert.equal(s.totalRefundsPaise, 120000);
    assert.equal(s.totalReimbursementsPaise, 0);
    assert.equal(s.totalPersonalReceivedPaise, 200000);
    assert.equal(s.pendingCreditsPaise, 0);
    assert.equal(s.excludedCreditsPaise, 500000);
    assert.equal(s.totalExpensesPaise, 1950000);
    assert.equal(s.excludedDebitsPaise, 500000);
    assert.equal(s.pendingDebitsPaise, 50000);
    assert.equal(s.rentPaise, 1200000);
    assert.equal(s.tiffinPaise, 250000);
    assert.equal(s.otherExpensesPaise, 500000);
    assert.equal(s.netSpendingPaise, 1830000);
    assert.equal(s.netCashFlowPaise, 3370000);
    assert.equal(s.openingBalancePaise, 1000000);
    assert.equal(s.closingBalancePaise, 4370000);
    assert.equal(s.computedClosingPaise, 4370000);
    assert.equal(s.differencePaise, 0);
    assert.equal(s.reconStatus, 'reconciled');
    assert.equal(s.pendingCount, 1);
    assert.equal(s.needsReviewCount, 1);
    assert.equal(s.uncategorizedCount, 0);
    assert.deepEqual(s.integrityWarnings, []);
    assertTieOuts(s);

    assert.equal(sumBy(s.otherBreakdown, function (b) { return b.totalPaise; }), 500000);
    assert.equal(s.otherBreakdown.length, 3);
    const groceries = s.otherBreakdown.find(function (b) { return b.categoryId === 'groceries'; });
    assert.equal(groceries.totalPaise, 300000);
    assert.equal(groceries.count, 1);
    assert.equal(groceries.pct, 60);
    const pTransfer = s.otherBreakdown.find(function (b) { return b.categoryId === 'personal-transfers'; });
    assert.equal(pTransfer.totalPaise, 150000);
    assert.equal(pTransfer.pct, 30);
    const pendingRow = s.otherBreakdown[s.otherBreakdown.length - 1];
    assert.equal(pendingRow.name, 'Pending clarification');
    assert.equal(pendingRow.totalPaise, 50000);
    assert.equal(pendingRow.count, 1);
    assert.equal(pendingRow.pct, 10);
    assert.equal(pendingRow.pending, true);
    assert.ok(Math.abs(sumBy(s.otherBreakdown, function (b) { return b.pct; }) - 100) < 0.1);

    assert.equal(sumBy(s.expenseDistribution, function (b) { return b.totalPaise; }), s.totalExpensesPaise);
    assert.equal(sumBy(s.expenseDistribution, function (b) { return b.count; }), 5);
    assert.ok(s.expenseDistribution.some(function (b) { return b.categoryId === 'rent' && b.totalPaise === 1200000; }));
    assert.ok(s.expenseDistribution.some(function (b) { return b.categoryId === 'tiffin' && b.totalPaise === 250000; }));
    assert.ok(Math.abs(sumBy(s.expenseDistribution, function (b) { return b.pct; }) - 100) < 0.5);

    const salaryRow = s.income.incomeRows.find(function (r) { return r.categoryId === 'salary'; });
    assert.equal(salaryRow.totalPaise, 5000000);
    assert.equal(s.income.incomeRows.find(function (r) { return r.categoryId === 'freelance-other-income'; }).totalPaise, 0);
    const refundRow = s.income.rows.find(function (r) { return r.key === 'refunds'; });
    assert.equal(refundRow.totalPaise, 120000);
    assert.equal(refundRow.count, 1);
    assert.equal(s.income.rows.find(function (r) { return r.key === 'personal-transfers-received'; }).totalPaise, 200000);
    assert.equal(s.income.rows.find(function (r) { return r.key === '__income_total__'; }).totalPaise, 5000000);
    assert.equal(s.income.rows.find(function (r) { return r.key === '__total_credits__'; }).totalPaise, 5820000);
    assert.equal(s.rent.count, 1);
    assert.equal(s.rent.txns[0].id, 't_02_rent');
    assert.equal(s.tiffin.count, 1);
    assert.equal(s.tiffin.txns[0].id, 't_03_tiffin');
    assert.equal(s.pending.count, 1);
    assert.equal(s.pending.personal.length, 1);
    assert.equal(s.pendingTransferCount, 1);
    assert.equal(s.duplicateSuspects.length, 0);
  });

  t.test('FIN-02 Refund credits go only to Refunds, not Total Income, and reduce net spending', function () {
    const st = makeStatement({
      id: 'st_f02', meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 170000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f02_a', description: 'UPI/CR/1/AMAZON REFUND', debitPaise: 0, creditPaise: 120000, balancePaise: 220000, categoryId: 'refunds', status: 'categorized' }),
        txn({ id: 't_f02_b', description: 'UPI/DR/2/BLINKIT', debitPaise: 50000, creditPaise: 0, balancePaise: 170000, categoryId: 'groceries', status: 'categorized' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.totalIncomePaise, 0);
    assert.equal(s.totalRefundsPaise, 120000);
    assert.equal(s.totalCreditsPaise, 120000);
    assert.equal(s.totalExpensesPaise, 50000);
    assert.equal(s.netSpendingPaise, -70000);
    assert.equal(s.reconStatus, 'reconciled');
    assert.equal(s.income.rows.find(function (r) { return r.key === 'refunds'; }).totalPaise, 120000);
    assert.equal(s.income.rows.find(function (r) { return r.key === '__income_total__'; }).totalPaise, 0);
    assertTieOuts(s);
  });

  t.test('FIN-03 Internal transfers (debit + credit) excluded from income and expenses but included in totals and cash flow', function () {
    const st = makeStatement({
      id: 'st_f03', meta: { openingBalancePaise: 1000000, openingBalanceSource: 'statement', closingBalancePaise: 1000000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f03_a', description: 'SWEEP TO FD', debitPaise: 500000, creditPaise: 0, balancePaise: 500000, categoryId: 'internal-transfer', status: 'categorized' }),
        txn({ id: 't_f03_b', description: 'SWEEP FROM FD', debitPaise: 0, creditPaise: 500000, balancePaise: 1000000, categoryId: 'internal-transfer', status: 'categorized' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.totalCreditsPaise, 500000);
    assert.equal(s.totalDebitsPaise, 500000);
    assert.equal(s.totalIncomePaise, 0);
    assert.equal(s.totalExpensesPaise, 0);
    assert.equal(s.excludedDebitsPaise, 500000);
    assert.equal(s.excludedCreditsPaise, 500000);
    assert.equal(s.netCashFlowPaise, 0);
    assert.equal(s.netSpendingPaise, 0);
    assert.equal(s.reconStatus, 'reconciled');
    assertTieOuts(s);
  });

  t.test('FIN-04 Personal transfer received is in Personal Transfers Received and Total Credits, not Total Income', function () {
    const st = makeStatement({
      id: 'st_f04', meta: { openingBalancePaise: 0, openingBalanceSource: 'statement', closingBalancePaise: 200000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f04', description: 'UPI/CR/1/FRIEND RECEIVED', debitPaise: 0, creditPaise: 200000, balancePaise: 200000, categoryId: 'personal-transfers-received', status: 'categorized', categorySource: 'user', source: 'user', clarificationType: 'personal-transfer' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.totalPersonalReceivedPaise, 200000);
    assert.equal(s.totalIncomePaise, 0);
    assert.equal(s.totalCreditsPaise, 200000);
    const row = s.income.rows.find(function (r) { return r.key === 'personal-transfers-received'; });
    assert.equal(row.totalPaise, 200000);
    assert.equal(row.count, 1);
    assert.equal(s.income.rows.find(function (r) { return r.key === '__total_credits__'; }).totalPaise, 200000);
    assertTieOuts(s);
  });

  t.test('FIN-05 Pending debit is in Total Debits, Total Expenses and Pending bucket; not in confirmed categories; blocks PDF', function () {
    const st = makeStatement({
      id: 'st_f05', meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 50000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f05', description: 'UPI/DR/1/RANDOM PERSON', debitPaise: 50000, creditPaise: 0, balancePaise: 50000, status: 'needs_review', categoryId: null, categorySource: null, source: null, suggestedCategoryId: 'personal-transfers', clarificationType: 'personal-transfer' })
      ]
    });
    const state = makeState({ statements: [st] });
    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.pendingDebitsPaise, 50000);
    assert.equal(s.totalDebitsPaise, 50000);
    assert.equal(s.totalExpensesPaise, 50000);
    assert.equal(s.excludedDebitsPaise, 0);
    assert.equal(s.counts.expense, 0);
    assert.equal(s.counts.pendingDebits, 1);
    assert.equal(s.otherBreakdown.length, 1);
    assert.equal(s.otherBreakdown[0].name, 'Pending clarification');
    assert.equal(s.otherBreakdown[0].totalPaise, 50000);
    assert.equal(s.otherBreakdown[0].pct, 100);
    assert.equal(s.pendingCount, 1);
    assert.equal(s.reconStatus, 'reconciled');
    assertTieOuts(s);
    const pdf = exportsApi.buildPdfReport({ state, monthKey: '2025-11', jsPDF: { jsPDF }, autoTable, fonts, generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(pdf.ok, false);
    assert.equal(pdf.error.code, 'unresolved_clarifications');
  });

  t.test('FIN-06 Pending credit is in Total Credits and pendingCredits tie-out, not Total Income', function () {
    const st = makeStatement({
      id: 'st_f06', meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 200000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f06', description: 'UPI/CR/1/RANDOM PERSON', debitPaise: 0, creditPaise: 100000, balancePaise: 200000, status: 'needs_review', categoryId: null, categorySource: null, source: null, suggestedCategoryId: 'personal-transfers-received', clarificationType: 'personal-transfer' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.pendingCreditsPaise, 100000);
    assert.equal(s.totalCreditsPaise, 100000);
    assert.equal(s.totalIncomePaise, 0);
    assert.equal(s.totalExpensesPaise, 0);
    const row = s.income.rows.find(function (r) { return r.key === 'pending-credits'; });
    assert.equal(row.label, 'Pending credits (not income)');
    assert.equal(row.totalPaise, 100000);
    assert.equal(row.count, 1);
    assert.equal(s.income.rows.find(function (r) { return r.key === '__income_total__'; }).totalPaise, 0);
    assert.equal(s.pendingCount, 1);
    assertTieOuts(s);
  });

  t.test('FIN-07 Rent and Tiffin included once in Total Expenses, dedicated totals, excluded from Other Expenses breakdown', function () {
    const st = makeStatement({
      id: 'st_f07', meta: { openingBalancePaise: 3000000, openingBalanceSource: 'statement', closingBalancePaise: 1250000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f07_rent', description: 'RENT', debitPaise: 1200000, creditPaise: 0, balancePaise: 1800000, categoryId: 'rent' }),
        txn({ id: 't_f07_tiffin', description: 'TIFFIN', debitPaise: 250000, creditPaise: 0, balancePaise: 1550000, categoryId: 'tiffin' }),
        txn({ id: 't_f07_other', description: 'BLINKIT', debitPaise: 300000, creditPaise: 0, balancePaise: 1250000, categoryId: 'groceries' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.rentPaise, 1200000);
    assert.equal(s.tiffinPaise, 250000);
    assert.equal(s.otherExpensesPaise, 300000);
    assert.equal(s.totalExpensesPaise, 1750000);
    assert.deepEqual(s.otherBreakdown.map(function (b) { return b.name; }), ['Groceries']);
    assert.equal(s.rent.count, 1);
    assert.equal(s.tiffin.count, 1);
    assert.equal(sumBy(s.expenseDistribution, function (b) { return b.totalPaise; }), s.totalExpensesPaise);
    assert.equal(sumBy(s.expenseDistribution, function (b) { return b.count; }), 3);
    assertTieOuts(s);
  });

  t.test('FIN-08 Zero transactions month: all totals 0, percentages 0, no NaN/Infinity', function () {
    const st = makeStatement({ id: 'st_f08', fileName: 'empty-month.csv', meta: { reportMonth: '2025-11', openingBalancePaise: null, closingBalancePaise: null }, transactions: [] });
    const state = makeState({ statements: [st] });
    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.hasData, true);
    assert.equal(s.txnCount, 0);
    ['totalCreditsPaise', 'totalDebitsPaise', 'totalIncomePaise', 'totalRefundsPaise', 'totalReimbursementsPaise', 'totalPersonalReceivedPaise', 'pendingCreditsPaise', 'excludedCreditsPaise', 'totalExpensesPaise', 'excludedDebitsPaise', 'pendingDebitsPaise', 'rentPaise', 'tiffinPaise', 'otherExpensesPaise', 'netSpendingPaise', 'netCashFlowPaise'].forEach(function (k) {
      assert.equal(s[k], 0, k);
    });
    assert.equal(s.reconStatus, 'unavailable');
    assert.equal(s.otherBreakdown.length, 0);
    assert.equal(s.expenseDistribution.length, 0);
    assert.deepEqual(collectNonFinite(s), []);

    const noStmt = calculations.summarizeMonth(state, '2025-12');
    assert.equal(noStmt.hasData, false);
    assert.equal(noStmt.totalCreditsPaise, 0);
    assert.equal(noStmt.totalExpensesPaise, 0);
    assert.equal(noStmt.netCashFlowPaise, 0);
    assert.equal(noStmt.reconStatus, 'unavailable');
    assert.equal(noStmt.reconciliation.noStatements, true);
    assert.deepEqual(collectNonFinite(noStmt), []);
  });

  t.test('FIN-09 Multiple statements same month: totals summed, opening/closing summed only if all available, per-statement results preserved', function () {
    const a = makeStatement({
      id: 'st_f09_a', fileName: 'a.csv',
      meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 150000, closingBalanceSource: 'statement' },
      transactions: [txn({ id: 't_f09_a', description: 'SALARY', creditPaise: 50000, debitPaise: 0, balancePaise: 150000, categoryId: 'salary' })]
    });
    const b = makeStatement({
      id: 'st_f09_b', fileName: 'b.csv',
      meta: { openingBalancePaise: 200000, openingBalanceSource: 'statement', closingBalancePaise: 240000, closingBalanceSource: 'statement' },
      transactions: [txn({ id: 't_f09_b', description: 'FREELANCE', creditPaise: 40000, debitPaise: 0, balancePaise: 240000, categoryId: 'freelance-other-income' })]
    });
    const both = calculations.summarizeMonth(makeState({ statements: [a, b] }), '2025-11');
    assert.equal(both.statementCount, 2);
    assert.equal(both.totalCreditsPaise, 90000);
    assert.equal(both.totalDebitsPaise, 0);
    assert.equal(both.openingBalancePaise, 300000);
    assert.equal(both.closingBalancePaise, 390000);
    assert.equal(both.computedClosingPaise, 390000);
    assert.equal(both.differencePaise, 0);
    assert.equal(both.reconStatus, 'reconciled');
    assert.equal(both.reconciliation.statements.length, 2);
    assert.ok(both.reconciliation.statements.every(function (r) { return r.status === 'reconciled'; }));

    const c = makeStatement({
      id: 'st_f09_c', fileName: 'c.csv',
      meta: { openingBalancePaise: null, openingBalanceSource: null, closingBalancePaise: 50000, closingBalanceSource: 'statement' },
      transactions: [txn({ id: 't_f09_c', description: 'SALARY', creditPaise: 50000, debitPaise: 0, balancePaise: 50000, categoryId: 'salary' })]
    });
    const partial = calculations.summarizeMonth(makeState({ statements: [a, c] }), '2025-11');
    assert.equal(partial.statementCount, 2);
    assert.equal(partial.openingBalancePaise, null);
    assert.equal(partial.closingBalancePaise, 200000);
    assert.equal(partial.computedClosingPaise, null);
    assert.equal(partial.differencePaise, null);
    assert.equal(partial.reconStatus, 'unavailable');
    assert.deepEqual(partial.reconciliation.statements.map(function (r) { return r.status; }), ['reconciled', 'unavailable']);
    assert.equal(partial.reconciliation.statements[0].fileName, 'a.csv');
    assert.equal(partial.reconciliation.statements[1].fileName, 'c.csv');
  });

  t.test('FIN-10 Multiple months: monthly summaries only use that month transactions and trends stay independent', function () {
    const oct = makeStatement({
      id: 'st_f10_oct', fileName: 'oct.csv',
      meta: { reportMonth: '2025-10', periodFrom: '2025-10-01', periodTo: '2025-10-31', openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 160000, closingBalanceSource: 'statement' },
      transactions: [txn({ id: 't_f10_oct', date: '2025-10-05', description: 'SALARY', creditPaise: 60000, debitPaise: 0, balancePaise: 160000, categoryId: 'salary' })]
    });
    const nov = makeStatement({
      id: 'st_f10_nov', fileName: 'nov.csv',
      meta: { reportMonth: '2025-11', periodFrom: '2025-11-01', periodTo: '2025-11-30', openingBalancePaise: 160000, openingBalanceSource: 'statement', closingBalancePaise: 140000, closingBalanceSource: 'statement' },
      transactions: [txn({ id: 't_f10_nov', date: '2025-11-05', description: 'GROCERIES', creditPaise: 0, debitPaise: 20000, balancePaise: 140000, categoryId: 'groceries' })]
    });
    const state = makeState({ statements: [oct, nov] });
    const sOct = calculations.summarizeMonth(state, '2025-10');
    const sNov = calculations.summarizeMonth(state, '2025-11');
    assert.equal(sOct.totalIncomePaise, 60000);
    assert.equal(sOct.totalExpensesPaise, 0);
    assert.equal(sOct.txnCount, 1);
    assert.equal(sNov.totalIncomePaise, 0);
    assert.equal(sNov.totalExpensesPaise, 20000);
    assert.equal(sNov.txnCount, 1);
    const trends = calculations.computeMonthlyTrends(state);
    assert.deepEqual(trends.monthKeys, ['2025-10', '2025-11']);
    assert.equal(trends.months[0].incomePaise, 60000);
    assert.equal(trends.months[0].expensesPaise, 0);
    assert.equal(trends.months[1].incomePaise, 0);
    assert.equal(trends.months[1].expensesPaise, 20000);
    assert.equal(trends.months[1].expenseChange.abs, 20000);
    const available = calculations.getAvailableMonths(state);
    assert.deepEqual(available.map(function (m) { return m.monthKey; }), ['2025-11', '2025-10']);
  });

  t.test('FIN-11 Custom expense/income/excluded categories bucket by kind and tie-outs hold', function () {
    const custom = [
      { id: 'cat_pets', name: 'Pets', kind: 'expense', color: '#123456', order: 301, builtin: false, description: 'Pets' },
      { id: 'cat_bonus', name: 'Bonus', kind: 'income', color: '#654321', order: 302, builtin: false, description: 'Bonus' },
      { id: 'cat_excl', name: 'Investments', kind: 'excluded', color: '#abcdef', order: 303, builtin: false, description: 'Investments' }
    ];
    const st = makeStatement({
      id: 'st_f11', meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 70000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f11_a', description: 'PET STORE', debitPaise: 10000, creditPaise: 0, balancePaise: 90000, categoryId: 'cat_pets', categorySource: 'user', source: 'user' }),
        txn({ id: 't_f11_b', description: 'BONUS', debitPaise: 0, creditPaise: 20000, balancePaise: 110000, categoryId: 'cat_bonus', categorySource: 'user', source: 'user' }),
        txn({ id: 't_f11_c', description: 'INVEST', debitPaise: 30000, creditPaise: 0, balancePaise: 80000, categoryId: 'cat_excl', categorySource: 'user', source: 'user' }),
        txn({ id: 't_f11_d', description: 'INVEST RETURN', debitPaise: 0, creditPaise: 40000, balancePaise: 120000, categoryId: 'cat_excl', categorySource: 'user', source: 'user' }),
        txn({ id: 't_f11_e', description: 'GROCERIES', debitPaise: 50000, creditPaise: 0, balancePaise: 70000, categoryId: 'groceries', categorySource: 'builtin', source: 'builtin' })
      ]
    });
    const state = makeState({ statements: [st], customCategories: custom });
    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.totalExpensesPaise, 60000);
    assert.equal(s.totalIncomePaise, 20000);
    assert.equal(s.excludedDebitsPaise, 30000);
    assert.equal(s.excludedCreditsPaise, 40000);
    assert.equal(s.totalCreditsPaise, 60000);
    assert.equal(s.totalDebitsPaise, 90000);
    assert.equal(s.otherExpensesPaise, 60000);
    assert.equal(s.netCashFlowPaise, -30000);
    assert.deepEqual(s.otherBreakdown.map(function (b) { return b.categoryId; }).sort(), ['cat_pets', 'groceries']);
    assert.equal(s.otherBreakdown.find(function (b) { return b.categoryId === 'cat_pets'; }).totalPaise, 10000);
    assert.equal(s.income.incomeRows.find(function (r) { return r.categoryId === 'cat_bonus'; }).totalPaise, 20000);
    assert.equal(s.reconStatus, 'reconciled');
    assertTieOuts(s);
  });

  t.test('FIN-12 Large values (crores) and paise fractions use exact integer arithmetic and Indian grouping', function () {
    const credit = 123456789012;
    const debit = 98765432109;
    const closing = credit - debit;
    const st = makeStatement({
      id: 'st_f12', meta: { openingBalancePaise: 0, openingBalanceSource: 'statement', closingBalancePaise: closing, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f12_a', description: 'SALARY', debitPaise: 0, creditPaise: credit, balancePaise: credit, categoryId: 'salary' }),
        txn({ id: 't_f12_b', description: 'GROCERIES', debitPaise: debit, creditPaise: 0, balancePaise: closing, categoryId: 'groceries' })
      ]
    });
    const s = calculations.summarizeMonth(makeState({ statements: [st] }), '2025-11');
    assert.equal(s.totalCreditsPaise, credit);
    assert.equal(s.totalDebitsPaise, debit);
    assert.equal(s.totalIncomePaise, credit);
    assert.equal(s.totalExpensesPaise, debit);
    assert.equal(s.netCashFlowPaise, closing);
    assert.equal(s.closingBalancePaise, closing);
    assert.ok(Number.isSafeInteger(s.netCashFlowPaise));
    assert.equal(utils.formatINR(credit), '₹1,23,45,67,890.12');
    assert.equal(utils.formatINR(debit), '₹98,76,54,321.09');
    assert.equal(utils.formatINR(1234567890), '₹1,23,45,678.90');
    assert.equal(utils.formatINR(5), '₹0.05');
    assert.equal(utils.formatINR(-120000), '-₹1,200.00');
    assert.equal(utils.formatINR(120000, { signed: true }), '+₹1,200.00');
    assert.equal(utils.parseAmount('0.01').paise, 1);
    assert.equal(utils.parseAmount('0.99').paise, 99);
    assert.equal(utils.parseAmount('12,34,56,789.99').paise, 12345678999);
    assert.equal(utils.paiseToDecimalString(5), '0.05');
    assert.equal(utils.paiseToDecimalString(123456789012), '1234567890.12');
    assert.equal(utils.paiseToDecimalString(-120000), '-1200.00');

    const tiny = makeStatement({
      id: 'st_f12_tiny', meta: { openingBalancePaise: 0, openingBalanceSource: 'statement', closingBalancePaise: 100, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f12_c', description: 'SALARY', debitPaise: 0, creditPaise: 1, balancePaise: 1, categoryId: 'salary' }),
        txn({ id: 't_f12_d', description: 'SALARY', debitPaise: 0, creditPaise: 99, balancePaise: 100, categoryId: 'salary' })
      ]
    });
    const stiny = calculations.summarizeMonth(makeState({ statements: [tiny] }), '2025-11');
    assert.equal(stiny.totalCreditsPaise, 100);
    assert.equal(stiny.reconStatus, 'reconciled');
    assertTieOuts(s);
  });

  t.test('FIN-23 Category percentages sum to 100 within rounding and counts/totals match', function () {
    const s = calculations.summarizeMonth(workedExampleState(), '2025-11');
    const otherSum = sumBy(s.otherBreakdown, function (b) { return b.totalPaise; });
    assert.equal(otherSum, s.otherExpensesPaise);
    const otherPctSum = sumBy(s.otherBreakdown, function (b) { return b.pct; });
    assert.ok(Math.abs(otherPctSum - 100) <= 0.1, 'other pct sum ' + otherPctSum);
    s.otherBreakdown.forEach(function (b) {
      assert.equal(b.pct, (b.totalPaise / s.otherExpensesPaise) * 100);
      assert.equal(b.count, b.txns.length);
      assert.equal(b.totalPaise, sumBy(b.txns, function (x) { return x.debitPaise; }));
    });
    const distPctSum = sumBy(s.expenseDistribution, function (b) { return b.pct; });
    assert.ok(Math.abs(distPctSum - 100) <= 0.5, 'distribution pct sum ' + distPctSum);
    s.expenseDistribution.forEach(function (b) {
      assert.equal(b.totalPaise, sumBy(b.txns, function (x) { return x.debitPaise; }));
      assert.equal(b.count, b.txns.length);
    });
    const incomeRows = s.income.incomeRows;
    assert.equal(sumBy(incomeRows, function (r) { return r.totalPaise; }), s.totalIncomePaise);
    assert.equal(sumBy(incomeRows, function (r) { return r.count; }), s.income.incomeTxns.length);
    const creditRows = s.income.rows.filter(function (r) { return r.group === 'credit'; });
    const tieSum = sumBy(incomeRows, function (r) { return r.totalPaise; })
      + sumBy(creditRows, function (r) { return r.totalPaise; });
    assert.equal(tieSum, s.totalCreditsPaise);
    assert.equal(sumBy(creditRows, function (r) { return r.count; }) + sumBy(incomeRows, function (r) { return r.count; }), s.transactions.filter(function (x) { return x.creditPaise > 0; }).length);
  });

  t.test('FIN-24 Mutability guard: financial and export functions do not mutate input transactions/statements', function () {
    const state = workedExampleState({ resolvePending: true });
    const before = JSON.stringify(state);
    calculations.summarizeMonth(state, '2025-11');
    calculations.getAvailableMonths(state);
    calculations.computeMonthlyTrends(state);
    calculations.categoryUsage(state, '2025-11');
    reconciliation.reconcileMonth(state.statements);
    reconciliation.reconcileStatement(state.statements[0]);
    categoryEngine.categorizeAll(state.statements[0].transactions, [], state);
    exportsApi.buildTransactionRows(state, '2025-11');
    exportsApi.buildTransactionsCsv(state, '2025-11');
    exportsApi.buildTransactionsWorkbook(state, '2025-11', XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    const pdf = exportsApi.buildPdfReport({ state, monthKey: '2025-11', jsPDF: { jsPDF }, autoTable, fonts, generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(pdf.ok, true);
    assert.equal(JSON.stringify(state), before);
  });
}
