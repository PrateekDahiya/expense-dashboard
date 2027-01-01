/* FinLens — duplicate detection (strong vs weak) against existing and in-file transactions */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.duplicates = factory(root.FinLens.utils);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils) {
  'use strict';

  function fingerprint(txn) {
    return [
      txn.date || '',
      (txn.debitPaise || 0) > 0 ? 'debit' : (txn.creditPaise || 0) > 0 ? 'credit' : 'none',
      txn.debitPaise || txn.creditPaise || 0,
      utils.normalizeText(txn.description || '')
    ].join('|');
  }

  function entryOf(txn, source, index) {
    return {
      id: txn.id, source: source, index: index,
      ref: txn.reference ? String(txn.reference).trim().toUpperCase() : '',
      balance: txn.balancePaise === undefined ? null : txn.balancePaise,
      fp: fingerprint(txn)
    };
  }

  function isStrong(cand, incEntry) {
    if (cand.ref && incEntry.ref && cand.ref === incEntry.ref) return 'reference';
    if (cand.balance !== null && incEntry.balance !== null && cand.balance === incEntry.balance) return 'balance';
    return null;
  }

  function isDistinct(cand, incEntry) {
    // Both sides carry a different concrete identifier → evidence they are different transactions.
    if (cand.ref && incEntry.ref && cand.ref !== incEntry.ref) return true;
    if (cand.balance !== null && incEntry.balance !== null && cand.balance !== incEntry.balance) return true;
    return false;
  }

  /**
   * Compare incoming transactions with existing stored transactions and earlier incoming rows.
   * Returns { results: [null | {rowIndex, duplicateOf, duplicateOfType, strength, reason, defaultInclude}], ... }
   */
  function findDuplicates(incoming, existing) {
    incoming = incoming || [];
    existing = existing || [];
    var existingIndex = {}, incomingIndex = {};
    existing.forEach(function (t, i) {
      var e = entryOf(t, 'existing', i);
      (existingIndex[e.fp] = existingIndex[e.fp] || []).push(e);
    });
    var results = [];
    incoming.forEach(function (t, i) {
      var inc = entryOf(t, 'incoming', i);
      inc.row = i;
      var sameFpExisting = existingIndex[inc.fp] || [];
      var sameFpIncoming = incomingIndex[inc.fp] || [];
      var pools = [{ list: sameFpExisting, type: 'existing' }, { list: sameFpIncoming, type: 'incoming' }];
      var strong = null;
      var weak = null;
      for (var p = 0; p < pools.length && !strong; p++) {
        var pool = pools[p];
        for (var j = 0; j < pool.list.length; j++) {
          var cand = pool.list[j];
          var strongBy = isStrong(cand, inc);
          if (strongBy) { strong = { cand: cand, type: pool.type, by: strongBy }; break; }
          if (!weak && !isDistinct(cand, inc)) weak = { cand: cand, type: pool.type };
        }
      }
      if (strong) {
        var typeLabel = strong.type === 'existing' ? 'an existing transaction' : 'row ' + (strong.cand.index + 1) + ' of this file';
        var byLabel = strong.by === 'reference' ? 'same reference, date, direction and amount' : 'same date, direction, amount, narration and running balance';
        results.push({
          rowIndex: i, duplicateOf: strong.cand.id, duplicateOfType: strong.type, duplicateStrengthBy: strong.by,
          strength: 'strong', defaultInclude: false,
          reason: 'Duplicate of ' + typeLabel + ' (' + byLabel + ').'
        });
        // Strong duplicates are not added to the incoming index; later rows can still match the original.
      } else {
        if (weak) {
          var weakLabel = weak.type === 'existing' ? 'an existing transaction' : 'row ' + (weak.cand.index + 1) + ' of this file';
          results.push({
            rowIndex: i, duplicateOf: weak.cand.id, duplicateOfType: weak.type,
            strength: 'weak', defaultInclude: true,
            reason: 'Same date, direction, amount and narration as ' + weakLabel + '. No reference or balance confirms it — keep it only if it is a separate transaction.'
          });
        } else {
          results.push(null);
        }
        (incomingIndex[inc.fp] = incomingIndex[inc.fp] || []).push(inc);
      }
    });
    return { results: results };
  }

  return { fingerprint: fingerprint, findDuplicates: findDuplicates };
});
