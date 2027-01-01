import assert from 'node:assert/strict';
import { reconciliation, calculations } from '../helpers/load-core.mjs';
import { makeStatement, makeState, txn, collectNonFinite } from '../helpers/fixtures.mjs';

function st(id, opening, closing, txns, extra) {
  return makeStatement(Object.assign({
    id: id,
    fileName: id + '.csv',
    meta: {
      openingBalancePaise: opening,
      openingBalanceSource: opening === null ? null : 'statement',
      closingBalancePaise: closing,
      closingBalanceSource: closing === null ? null : 'statement'
    },
    transactions: txns
  }, extra || {}));
}

export default function (t) {
  t.test('FIN-13 Reconciliation ties exactly: reconciled status and difference 0', function () {
    const s = st('st_f13', 100000, 130000, [
      txn({ id: 't_f13_a', description: 'SALARY', creditPaise: 50000, debitPaise: 0, balancePaise: 150000, categoryId: 'salary' }),
      txn({ id: 't_f13_b', description: 'GROCERIES', creditPaise: 0, debitPaise: 20000, balancePaise: 130000, categoryId: 'groceries' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'reconciled');
    assert.equal(r.differencePaise, 0);
    assert.equal(r.computedClosingPaise, 130000);
    assert.equal(r.openingBalancePaise, 100000);
    assert.equal(r.closingBalancePaise, 130000);
    assert.equal(r.chainBreaks.length, 0);
    const m = reconciliation.reconcileMonth([s]);
    assert.equal(m.status, 'reconciled');
    assert.equal(m.differencePaise, 0);
    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.equal(sum.reconStatus, 'reconciled');
    assert.equal(sum.differencePaise, 0);
  });

  t.test('FIN-14 Closing differs by ₹1,200: mismatch with computed difference, values unchanged, diagnostics present', function () {
    const s = st('st_f14', 1000000, 1180000, [
      txn({ id: 't_f14_a', description: 'SALARY', creditPaise: 500000, debitPaise: 0, balancePaise: 1500000, categoryId: 'salary' }),
      txn({ id: 't_f14_b', description: 'GROCERIES', creditPaise: 0, debitPaise: 200000, balancePaise: 1300000, categoryId: 'groceries' })
    ]);
    const before = JSON.stringify(s);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'mismatch');
    assert.equal(r.computedClosingPaise, 1300000);
    assert.equal(r.differencePaise, 120000);
    assert.equal(r.chainBreaks.length, 0);
    assert.ok(r.notes.some(function (n) { return /internally consistent/i.test(n); }));
    assert.equal(JSON.stringify(s), before);
    const m = reconciliation.reconcileMonth([s]);
    assert.equal(m.status, 'mismatch');
    assert.equal(m.differencePaise, 120000);
    assert.ok(m.notes.some(function (n) { return /st_f14\.csv: mismatch/i.test(n); }));
    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.equal(sum.reconStatus, 'mismatch');
    assert.equal(sum.differencePaise, 120000);
    assert.equal(sum.closingBalancePaise, 1180000);
    assert.equal(sum.totalCreditsPaise, 500000);
    assert.equal(sum.totalDebitsPaise, 200000);
  });

  t.test('FIN-15 Opening missing: unavailable, missing opening, computed closing not derivable', function () {
    const s = st('st_f15', null, 200000, [
      txn({ id: 't_f15', description: 'SALARY', creditPaise: 100000, debitPaise: 0, balancePaise: 200000, categoryId: 'salary' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'unavailable');
    assert.deepEqual(r.missing, ['opening']);
    assert.equal(r.openingBalancePaise, null);
    assert.equal(r.closingBalancePaise, 200000);
    assert.equal(r.computedClosingPaise, null);
    assert.equal(r.differencePaise, null);
    assert.ok(r.notes.some(function (n) { return /opening balance is unavailable/i.test(n); }));
    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.equal(sum.reconStatus, 'unavailable');
    assert.equal(sum.openingBalancePaise, null);
    assert.equal(sum.closingBalancePaise, 200000);
    assert.equal(sum.computedClosingPaise, null);
    assert.equal(sum.differencePaise, null);
  });

  t.test('FIN-16 Closing missing: unavailable, missing closing, computed closing reported for information', function () {
    const s = st('st_f16', 100000, null, [
      txn({ id: 't_f16', description: 'SALARY', creditPaise: 50000, debitPaise: 0, balancePaise: null, categoryId: 'salary' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'unavailable');
    assert.deepEqual(r.missing, ['closing']);
    assert.equal(r.openingBalancePaise, 100000);
    assert.equal(r.closingBalancePaise, null);
    assert.equal(r.computedClosingPaise, 150000);
    assert.equal(r.differencePaise, null);
    assert.ok(r.notes.some(function (n) { return /closing balance is unavailable/i.test(n); }));
    assert.ok(r.notes.some(function (n) { return /Calculated closing balance \(for information only\): 150000 paise/i.test(n); }));
    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.equal(sum.reconStatus, 'unavailable');
    assert.equal(sum.closingBalancePaise, null);
    assert.equal(sum.computedClosingPaise, 150000);
    assert.equal(sum.differencePaise, null);
  });

  t.test('FIN-17 Both balances missing and month with no statements: unavailable with no NaN/Infinity', function () {
    const s = st('st_f17', null, null, [
      txn({ id: 't_f17', description: 'GROCERIES', debitPaise: 10000, creditPaise: 0, balancePaise: null, categoryId: 'groceries' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'unavailable');
    assert.deepEqual(r.missing, ['opening', 'closing']);
    assert.equal(r.computedClosingPaise, null);
    assert.equal(r.differencePaise, null);
    assert.ok(r.notes.some(function (n) { return /both opening and closing balances are unavailable/i.test(n); }));

    const month = reconciliation.reconcileMonth([s]);
    assert.equal(month.status, 'unavailable');
    assert.equal(month.differencePaise, null);
    const empty = reconciliation.reconcileMonth([]);
    assert.equal(empty.status, 'unavailable');
    assert.equal(empty.noStatements, true);
    assert.equal(empty.openingBalancePaise, null);
    assert.equal(empty.closingBalancePaise, null);
    assert.equal(empty.differencePaise, null);
    assert.deepEqual(collectNonFinite(empty), []);

    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.deepEqual(collectNonFinite(sum), []);
    assert.equal(sum.reconStatus, 'unavailable');
  });

  t.test('FIN-18 Balance chain break after a missing transaction is localized with expected/actual/difference', function () {
    const s = st('st_f18', 100000, 60000, [
      txn({ id: 't_f18_1', description: 'TXN ONE', debitPaise: 10000, creditPaise: 0, balancePaise: 90000, categoryId: 'groceries' }),
      txn({ id: 't_f18_2', description: 'TXN TWO', debitPaise: 10000, creditPaise: 0, balancePaise: 80000, categoryId: 'groceries' }),
      txn({ id: 't_f18_3', description: 'TXN THREE', debitPaise: 10000, creditPaise: 0, balancePaise: 60000, categoryId: 'groceries' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'mismatch');
    assert.equal(r.computedClosingPaise, 70000);
    assert.equal(r.differencePaise, 10000);
    assert.equal(r.chainBreaks.length, 1);
    const b = r.chainBreaks[0];
    assert.equal(b.transactionId, 't_f18_3');
    assert.equal(b.description, 'TXN THREE');
    assert.equal(b.expectedBalancePaise, 70000);
    assert.equal(b.actualBalancePaise, 60000);
    assert.equal(b.differencePaise, -10000);
    assert.equal(b.previousTransactionId, 't_f18_2');
    assert.ok(r.notes.some(function (n) { return /1 running-balance break was found/i.test(n); }));
    const sum = calculations.summarizeMonth(makeState({ statements: [s] }), '2025-11');
    assert.equal(sum.reconStatus, 'mismatch');
    assert.equal(sum.reconciliation.statements[0].chainBreaks.length, 1);
    assert.equal(sum.reconciliation.statements[0].chainBreaks[0].transactionId, 't_f18_3');
  });

  t.test('FIN-19 Missing running balance on some txns is counted and skipped without false chain breaks', function () {
    const s = st('st_f19', 100000, 93000, [
      txn({ id: 't_f19_1', description: 'TXN ONE', debitPaise: 10000, creditPaise: 0, balancePaise: 90000, categoryId: 'groceries' }),
      txn({ id: 't_f19_2', description: 'TXN TWO', creditPaise: 5000, debitPaise: 0, balancePaise: null, categoryId: 'salary' }),
      txn({ id: 't_f19_3', description: 'TXN THREE', debitPaise: 2000, creditPaise: 0, balancePaise: 93000, categoryId: 'groceries' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'reconciled');
    assert.equal(r.differencePaise, 0);
    assert.equal(r.chainBreaks.length, 0);
    assert.equal(r.balancesMissingCount, 1);
    assert.ok(r.notes.some(function (n) { return /1 transaction\(s\) have no running balance/i.test(n); }));
    assert.equal(r.computedClosingPaise, 93000);
  });

  t.test('FIN-20 Mismatch with internally consistent chain explains metadata inconsistency, not a missing transaction', function () {
    const s = st('st_f20', 100000, 85000, [
      txn({ id: 't_f20', description: 'TXN', debitPaise: 10000, creditPaise: 0, balancePaise: 90000, categoryId: 'groceries' })
    ]);
    const r = reconciliation.reconcileStatement(s);
    assert.equal(r.status, 'mismatch');
    assert.equal(r.differencePaise, 5000);
    assert.equal(r.chainBreaks.length, 0);
    assert.ok(r.notes.some(function (n) { return /internally consistent/i.test(n) && /declared opening or closing balance may be incorrect/i.test(n); }));
  });

  t.test('FIN-21 Combined month with one reconciled and one mismatch statement reports overall mismatch and keeps both statuses', function () {
    const a = st('st_f21_a', 100000, 120000, [
      txn({ id: 't_f21_a', description: 'SALARY', creditPaise: 20000, debitPaise: 0, balancePaise: 120000, categoryId: 'salary' })
    ]);
    const b = st('st_f21_b', 200000, 160000, [
      txn({ id: 't_f21_b', description: 'GROCERIES', debitPaise: 30000, creditPaise: 0, balancePaise: 170000, categoryId: 'groceries' })
    ]);
    const m = reconciliation.reconcileMonth([a, b]);
    assert.equal(m.status, 'mismatch');
    assert.equal(m.statements.length, 2);
    assert.deepEqual(m.statements.map(function (r) { return r.status; }), ['reconciled', 'mismatch']);
    assert.equal(m.openingBalancePaise, 300000);
    assert.equal(m.closingBalancePaise, 280000);
    assert.equal(m.computedClosingPaise, 290000);
    assert.equal(m.differencePaise, 10000);
    assert.equal(m.totalCreditsPaise, 20000);
    assert.equal(m.totalDebitsPaise, 30000);
    const sum = calculations.summarizeMonth(makeState({ statements: [a, b] }), '2025-11');
    assert.equal(sum.statementCount, 2);
    assert.equal(sum.reconStatus, 'mismatch');
    assert.equal(sum.differencePaise, 10000);
    assert.deepEqual(sum.reconciliation.statements.map(function (r) { return r.status; }), ['reconciled', 'mismatch']);
    assert.deepEqual(sum.reconciliation.statements.map(function (r) { return r.fileName; }), ['st_f21_a.csv', 'st_f21_b.csv']);
  });

  t.test('FIN-22 MoM changes handle previous value 0 and negative net cash flow correctly', function () {
    assert.deepEqual(calculations.momChange(150000, 0), { abs: 150000, pct: null });
    assert.deepEqual(calculations.momChange(0, 0), { abs: 0, pct: null });
    assert.deepEqual(calculations.momChange(-50000, 100000), { abs: -150000, pct: -150 });
    assert.deepEqual(calculations.momChange(50000, -100000), { abs: 150000, pct: 150 });
    assert.deepEqual(calculations.momChange(null, 100), { abs: null, pct: null });

    const jan = makeStatement({ id: 'st_f22_jan', fileName: 'jan.csv', meta: { reportMonth: '2025-01', periodFrom: '2025-01-01', periodTo: '2025-01-31', openingBalancePaise: null, closingBalancePaise: null }, transactions: [] });
    const feb = makeStatement({
      id: 'st_f22_feb', fileName: 'feb.csv',
      meta: { reportMonth: '2025-02', periodFrom: '2025-02-01', periodTo: '2025-02-28', openingBalancePaise: 0, openingBalanceSource: 'statement', closingBalancePaise: -100000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f22_feb_a', date: '2025-02-01', description: 'SALARY', debitPaise: 0, creditPaise: 100000, balancePaise: 100000, categoryId: 'salary' }),
        txn({ id: 't_f22_feb_b', date: '2025-02-02', description: 'GROCERIES', debitPaise: 200000, creditPaise: 0, balancePaise: -100000, categoryId: 'groceries' })
      ]
    });
    const mar = makeStatement({
      id: 'st_f22_mar', fileName: 'mar.csv',
      meta: { reportMonth: '2025-03', periodFrom: '2025-03-01', periodTo: '2025-03-31', openingBalancePaise: -100000, openingBalanceSource: 'statement', closingBalancePaise: 50000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_f22_mar_a', date: '2025-03-01', description: 'SALARY', debitPaise: 0, creditPaise: 250000, balancePaise: 150000, categoryId: 'salary' }),
        txn({ id: 't_f22_mar_b', date: '2025-03-02', description: 'GROCERIES', debitPaise: 100000, creditPaise: 0, balancePaise: 50000, categoryId: 'groceries' })
      ]
    });
    const trends = calculations.computeMonthlyTrends(makeState({ statements: [jan, feb, mar] }));
    assert.deepEqual(trends.monthKeys, ['2025-01', '2025-02', '2025-03']);
    const janM = trends.months[0];
    const febM = trends.months[1];
    const marM = trends.months[2];
    assert.equal(janM.incomePaise, 0);
    assert.equal(janM.expensesPaise, 0);
    assert.deepEqual(janM.netChange, { abs: null, pct: null });
    assert.equal(febM.incomePaise, 100000);
    assert.equal(febM.expensesPaise, 200000);
    assert.equal(febM.netCashFlowPaise, -100000);
    assert.equal(febM.savingsPaise, -100000);
    assert.deepEqual(febM.incomeChange, { abs: 100000, pct: null });
    assert.deepEqual(febM.expenseChange, { abs: 200000, pct: null });
    assert.deepEqual(febM.netChange, { abs: -100000, pct: null });
    assert.equal(marM.netCashFlowPaise, 150000);
    assert.deepEqual(marM.netChange, { abs: 250000, pct: 250 });
    assert.deepEqual(marM.incomeChange, { abs: 150000, pct: 150 });
  });
}
