/* FinLens — reconciliation: statement equation, balance-chain diagnostics, month aggregation */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.reconciliation = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function reconcileStatement(statement) {
    var s = statement || {};
    var meta = s.meta || {};
    var txns = s.transactions || [];
    var totalCredits = 0, totalDebits = 0;
    txns.forEach(function (t) {
      totalCredits += Number(t.creditPaise) || 0;
      totalDebits += Number(t.debitPaise) || 0;
    });
    var opening = isNum(meta.openingBalancePaise) ? meta.openingBalancePaise : null;
    var closing = isNum(meta.closingBalancePaise) ? meta.closingBalancePaise : null;
    var missing = [];
    if (opening === null) missing.push('opening');
    if (closing === null) missing.push('closing');
    var computedClosing = opening !== null ? opening + totalCredits - totalDebits : null;
    var difference = computedClosing !== null && closing !== null ? computedClosing - closing : null;
    var status;
    if (opening === null || closing === null) status = 'unavailable';
    else status = computedClosing === closing ? 'reconciled' : 'mismatch';

    // Balance chain
    var breaks = [];
    var balancesMissing = 0;
    var lastBalance = opening;
    var pendingCredits = 0, pendingDebits = 0;
    var prevTxnId = null;
    txns.forEach(function (t) {
      var credit = Number(t.creditPaise) || 0;
      var debit = Number(t.debitPaise) || 0;
      pendingCredits += credit;
      pendingDebits += debit;
      if (t.balancePaise === null || t.balancePaise === undefined || !isNum(t.balancePaise)) { balancesMissing++; return; }
      if (lastBalance !== null) {
        var expected = lastBalance + pendingCredits - pendingDebits;
        if (expected !== t.balancePaise) {
          breaks.push({
            transactionId: t.id, date: t.date, description: t.description,
            expectedBalancePaise: expected, actualBalancePaise: t.balancePaise,
            differencePaise: t.balancePaise - expected,
            previousTransactionId: prevTxnId
          });
        }
      }
      lastBalance = t.balancePaise;
      pendingCredits = 0; pendingDebits = 0;
      prevTxnId = t.id;
    });

    var lastTxnBalance = null;
    if (closing === null && txns.length) {
      var last = txns[txns.length - 1];
      if (last && isNum(last.balancePaise)) lastTxnBalance = last.balancePaise;
    }

    var notes = [];
    if (status === 'unavailable') {
      notes.push('Full reconciliation cannot be performed: ' + (missing.indexOf('opening') !== -1 && missing.indexOf('closing') !== -1 ? 'both opening and closing balances are unavailable.' : missing.indexOf('opening') !== -1 ? 'the opening balance is unavailable.' : 'the closing balance is unavailable.'));
      if (opening !== null) notes.push('Calculated closing balance (for information only): ' + computedClosing + ' paise.');
      if (lastTxnBalance !== null) notes.push('Last running balance in the statement: ' + lastTxnBalance + ' paise (not used as closing balance automatically).');
    } else if (status === 'mismatch') {
      if (breaks.length === 0) {
        notes.push('Running balances are internally consistent. The declared opening or closing balance may be incorrect.');
      } else {
        notes.push(breaks.length + ' running-balance ' + (breaks.length === 1 ? 'break was' : 'breaks were') + ' found. A transaction may be missing, extra, duplicated or out of order. Review the points below.');
      }
    }
    if (balancesMissing > 0) notes.push(balancesMissing + ' transaction(s) have no running balance; balance checks skip them but include their amounts cumulatively.');

    return {
      statementId: s.id || null, fileName: s.fileName || '', isSample: !!s.isSample,
      status: status, openingBalancePaise: opening, closingBalancePaise: closing, computedClosingPaise: computedClosing,
      totalCreditsPaise: totalCredits, totalDebitsPaise: totalDebits, differencePaise: difference,
      missing: missing, chainBreaks: breaks, balancesMissingCount: balancesMissing, notes: notes,
      lastTxnBalancePaise: lastTxnBalance, transactionCount: txns.length
    };
  }

  function reconcileMonth(statements) {
    var list = statements || [];
    if (!list.length) {
      return {
        status: 'unavailable', noStatements: true, openingBalancePaise: null, closingBalancePaise: null, computedClosingPaise: null,
        totalCreditsPaise: 0, totalDebitsPaise: 0, differencePaise: null, missing: ['opening', 'closing'], statements: [],
        notes: ['No statement has been imported for this month.']
      };
    }
    var results = list.map(reconcileStatement);
    var totalCredits = 0, totalDebits = 0, openSum = 0, closeSum = 0, allOpen = true, allClose = true;
    results.forEach(function (r) {
      totalCredits += r.totalCreditsPaise; totalDebits += r.totalDebitsPaise;
      if (r.openingBalancePaise === null) allOpen = false; else openSum += r.openingBalancePaise;
      if (r.closingBalancePaise === null) allClose = false; else closeSum += r.closingBalancePaise;
    });
    var opening = allOpen ? openSum : null;
    var closing = allClose ? closeSum : null;
    var computed = opening !== null ? opening + totalCredits - totalDebits : null;
    var difference = computed !== null && closing !== null ? computed - closing : null;
    var anyMismatch = results.some(function (r) { return r.status === 'mismatch'; });
    var allReconciled = results.every(function (r) { return r.status === 'reconciled'; });
    var status;
    if (anyMismatch || (difference !== null && difference !== 0)) status = 'mismatch';
    else if (allReconciled && difference === 0) status = 'reconciled';
    else status = 'unavailable';
    var missing = [];
    if (opening === null) missing.push('opening');
    if (closing === null) missing.push('closing');
    var notes = [];
    results.forEach(function (r) {
      if (r.status === 'mismatch') notes.push((r.fileName || 'Statement') + ': mismatch of ' + (r.differencePaise >= 0 ? '+' : '') + r.differencePaise + ' paise.');
      if (r.status === 'unavailable') notes.push((r.fileName || 'Statement') + ': full reconciliation unavailable (' + r.missing.join(' and ') + ' missing).');
    });
    return {
      status: status, noStatements: false, openingBalancePaise: opening, closingBalancePaise: closing, computedClosingPaise: computed,
      totalCreditsPaise: totalCredits, totalDebitsPaise: totalDebits, differencePaise: difference, missing: missing,
      statements: results, notes: notes
    };
  }

  return { reconcileStatement: reconcileStatement, reconcileMonth: reconcileMonth };
});
