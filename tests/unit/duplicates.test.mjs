import assert from 'node:assert/strict';
import { duplicates, csvParser } from '../helpers/load-core.mjs';
import { txn, applyImportDecisions } from '../helpers/fixtures.mjs';

function base(overrides) {
  return txn(Object.assign({
    statementId: 'st_existing',
    monthKey: '2025-11',
    date: '2025-11-04',
    dateRaw: '04/11/2025',
    description: 'UPI/DR/123456/SWIGGY',
    debitPaise: 24500,
    creditPaise: 0,
    balancePaise: null,
    reference: null
  }, overrides));
}

export default function (t) {
  t.test('DUP-01 Reference + amount + date + direction match is a strong duplicate excluded by default', function () {
    const existing = [base({ id: 'ex1', reference: 'UTR123456789012' })];
    const incoming = [base({ id: 'in1', reference: 'utr123456789012' })];
    const res = duplicates.findDuplicates(incoming, existing);
    const r = res.results[0];
    assert.ok(r, 'expected duplicate result');
    assert.equal(r.strength, 'strong');
    assert.equal(r.defaultInclude, false);
    assert.equal(r.duplicateOf, 'ex1');
    assert.equal(r.duplicateOfType, 'existing');
    assert.equal(r.duplicateStrengthBy, 'reference');
    assert.match(r.reason, /reference/i);
    assert.equal(res.results.filter(function (x) { return x && x.defaultInclude !== false; }).length, 0);
  });

  t.test('DUP-02 Date + amount + normalized description + equal balance is a strong duplicate excluded by default', function () {
    const existing = [base({ id: 'ex2', description: 'UPI/DR/123456/SWIGGY', balancePaise: 9975450 })];
    const incoming = [base({ id: 'in2', description: 'upi/dr/123456/swiggy', balancePaise: 9975450 })];
    const r = duplicates.findDuplicates(incoming, existing).results[0];
    assert.ok(r);
    assert.equal(r.strength, 'strong');
    assert.equal(r.defaultInclude, false);
    assert.equal(r.duplicateOf, 'ex2');
    assert.equal(r.duplicateStrengthBy, 'balance');
    assert.match(r.reason, /balance/i);
  });

  t.test('DUP-03 Same date/direction/amount/description with no refs or balances is a weak duplicate included and flagged', function () {
    const existing = [base({ id: 'ex3' })];
    const incoming = [base({ id: 'in3' })];
    const res = duplicates.findDuplicates(incoming, existing);
    const r = res.results[0];
    assert.ok(r);
    assert.equal(r.strength, 'weak');
    assert.equal(r.defaultInclude, true);
    assert.equal(r.duplicateOf, 'ex3');
    assert.match(r.reason, /No reference or balance confirms/i);
    const imported = applyImportDecisions(incoming, res.results, [true]);
    assert.equal(imported.length, 1);
    assert.equal(imported[0].duplicateSuspect, true);
    assert.equal(imported[0].duplicateOf, 'ex3');
  });

  t.test('DUP-04 Different concrete references or different non-null balances are not duplicates', function () {
    const byBalance = duplicates.findDuplicates(
      [base({ id: 'in4a', balancePaise: 980000 })],
      [base({ id: 'ex4a', balancePaise: 990000 })]
    ).results[0];
    assert.equal(byBalance, null);

    const byRef = duplicates.findDuplicates(
      [base({ id: 'in4b', reference: 'UTR222' })],
      [base({ id: 'ex4b', reference: 'UTR111' })]
    ).results[0];
    assert.equal(byRef, null);

    const both = duplicates.findDuplicates(
      [base({ id: 'in4c', reference: 'UTR999', balancePaise: 980000 })],
      [base({ id: 'ex4c', reference: 'UTR111', balancePaise: 990000 })]
    ).results[0];
    assert.equal(both, null);
  });

  t.test('DUP-05 Same-day identical amount and balance within one incoming file: second excluded by default', function () {
    const incoming = [
      base({ id: 'row1', balancePaise: 990000, statementId: null }),
      base({ id: 'row2', balancePaise: 990000, statementId: null })
    ];
    const res = duplicates.findDuplicates(incoming, []);
    assert.equal(res.results[0], null);
    const r = res.results[1];
    assert.ok(r);
    assert.equal(r.strength, 'strong');
    assert.equal(r.defaultInclude, false);
    assert.equal(r.duplicateOf, 'row1');
    assert.equal(r.duplicateOfType, 'incoming');
    assert.match(r.reason, /row 1 of this file/i);
  });

  t.test('DUP-06 Re-upload of an entire statement marks every row strong with zero rows included by default', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,UPI/DR/1/SWIGGY,245.00,,99755.00',
      '05/11/2025,NEFT CR SALARY ACME,,50000.00,149755.00',
      '06/11/2025,UPI/DR/2/BLINKIT,100.00,,149655.00'
    ].join('\n');
    const first = csvParser.parseCsvText(csv, {});
    assert.equal(first.ok, true);
    const second = csvParser.parseCsvText(csv, {});
    assert.equal(second.ok, true);
    assert.notEqual(first.draft.transactions[0].id, second.draft.transactions[0].id);
    const res = duplicates.findDuplicates(second.draft.transactions, first.draft.transactions);
    assert.equal(res.results.length, 3);
    res.results.forEach(function (r) {
      assert.ok(r);
      assert.equal(r.strength, 'strong');
      assert.equal(r.defaultInclude, false);
      assert.equal(r.duplicateOfType, 'existing');
    });
    const includeFlags = res.results.map(function (r) { return r ? r.defaultInclude !== false : true; });
    assert.deepEqual(includeFlags, [false, false, false]);
    assert.equal(applyImportDecisions(second.draft.transactions, res.results, includeFlags).length, 0);
  });

  t.test('DUP-07 Different date with same amount/description/reference/balance is not a duplicate', function () {
    const existing = [base({ id: 'ex7', date: '2025-11-04', reference: 'UTR777', balancePaise: 990000 })];
    const incoming = [base({ id: 'in7', date: '2025-11-05', dateRaw: '05/11/2025', reference: 'UTR777', balancePaise: 990000 })];
    const r = duplicates.findDuplicates(incoming, existing).results[0];
    assert.equal(r, null);
  });

  t.test('DUP-08 Force-including a strong duplicate imports it with override audit note and no suspect flag', function () {
    const existing = [base({ id: 'ex8', reference: 'UTR123456789012' })];
    const incoming = [base({ id: 'in8', reference: 'UTR123456789012' })];
    const res = duplicates.findDuplicates(incoming, existing);
    const r = res.results[0];
    assert.equal(r.strength, 'strong');
    assert.equal(applyImportDecisions(incoming, res.results, [false]).length, 0);
    const imported = applyImportDecisions(incoming, res.results, [true]);
    assert.equal(imported.length, 1);
    assert.equal(imported[0].id, 'in8');
    assert.equal(imported[0].duplicateSuspect, false);
    assert.equal(imported[0].duplicateOf, null);
    assert.equal(imported[0].raw.duplicateOverride, true);
    assert.equal(imported[0].raw.duplicateReason, r.reason);
    assert.equal(imported[0].debitPaise, 24500);
    assert.equal(imported[0].description, 'UPI/DR/123456/SWIGGY');
  });
}
