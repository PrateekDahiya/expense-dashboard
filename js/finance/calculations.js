/* FinLens — financial calculations: month summaries, buckets, tie-outs, trends */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'), require('./reconciliation.js'), require('../categorization/categoryEngine.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.calculations = factory(root.FinLens.utils, root.FinLens.reconciliation, root.FinLens.categoryEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, reconciliation, categoryEngine) {
  'use strict';

  var PENDING_COLOR = '#f59e0b';

  function getStatementsForMonth(state, monthKey) {
    return ((state && state.statements) || []).filter(function (s) { return s.meta && s.meta.reportMonth === monthKey; });
  }

  function flattenTransactions(statements) {
    var out = [];
    (statements || []).forEach(function (s) {
      (s.transactions || []).forEach(function (t) { out.push(t); });
    });
    return out;
  }

  function getMonthTransactions(state, monthKey) {
    return flattenTransactions(getStatementsForMonth(state, monthKey));
  }

  /**
   * Summarize a single month. Pure; never mutates state.
   */
  function summarizeMonth(state, monthKey) {
    var statements = getStatementsForMonth(state, monthKey);
    var txns = flattenTransactions(statements);
    var categories = categoryEngine.getCategories(state);
    var catMap = {};
    categories.forEach(function (c) { catMap[c.id] = c; });

    var totalCredits = 0, totalDebits = 0, pendingDebits = 0, excludedDebits = 0;
    var totalIncome = 0, totalRefunds = 0, totalReimbursements = 0, totalPersonalReceived = 0, pendingCredits = 0, excludedCredits = 0;
    var expenseBuckets = {}; // categoryId -> bucket
    var incomeBuckets = {};
    var refundsBucket = { id: 'refunds', name: 'Refunds', color: '#0d9488', totalPaise: 0, count: 0, txns: [] };
    var reimbursementsBucket = { id: 'reimbursements', name: 'Reimbursements', color: '#60a5fa', totalPaise: 0, count: 0, txns: [] };
    var personalReceivedBucket = { id: 'personal-transfers-received', name: 'Personal Transfers Received', color: '#0e7490', totalPaise: 0, count: 0, txns: [] };
    var excludedCreditsBucket = { id: '__excluded_credits__', name: 'Excluded / internal transfers', color: '#64748b', totalPaise: 0, count: 0, txns: [] };
    var pendingDebitBucket = { id: '__pending__', name: 'Pending clarification', color: PENDING_COLOR, totalPaise: 0, count: 0, txns: [], pending: true };
    var pendingCreditBucket = { id: '__pending_credits__', name: 'Pending credits', color: PENDING_COLOR, totalPaise: 0, count: 0, txns: [], pending: true };

    var pendingAll = [], integrityWarnings = [];
    var duplicateSuspects = [];
    var counts = { rent: 0, tiffin: 0, expense: 0, income: 0, refund: 0, reimbursement: 0, excludedCredits: 0, excludedDebits: 0, pendingDebits: 0, pendingCredits: 0 };

    function bucketFor(map, id, name, color) {
      if (!map[id]) map[id] = { categoryId: id, name: name, color: color, totalPaise: 0, count: 0, txns: [] };
      return map[id];
    }

    // Ensure default income rows exist (zero buckets)
    categories.forEach(function (c) {
      if (c.kind === 'income') bucketFor(incomeBuckets, c.id, c.name, c.color);
    });

    txns.forEach(function (t) {
      var credit = Number(t.creditPaise) || 0;
      var debit = Number(t.debitPaise) || 0;
      totalCredits += credit; totalDebits += debit;
      if (t.duplicateSuspect) duplicateSuspects.push(t);
      var cat = t.status === 'categorized' && t.categoryId ? catMap[t.categoryId] : null;
      var unresolved = !cat || cat.system;
      if (unresolved) {
        if (t.status === 'categorized' && t.categoryId) {
          integrityWarnings.push('Transaction ' + t.id + ' references a missing category "' + t.categoryId + '" and is treated as unresolved.');
        }
        if (debit > 0) {
          pendingDebits += debit; counts.pendingDebits++;
          pendingDebitBucket.totalPaise += debit; pendingDebitBucket.count++; pendingDebitBucket.txns.push(t);
          pendingAll.push(t);
        } else if (credit > 0) {
          pendingCredits += credit; counts.pendingCredits++;
          pendingCreditBucket.totalPaise += credit; pendingCreditBucket.count++; pendingCreditBucket.txns.push(t);
          pendingAll.push(t);
        }
        return;
      }
      if (debit > 0) {
        if (cat.kind === 'expense') {
          var b = bucketFor(expenseBuckets, cat.id, cat.name, cat.color);
          b.totalPaise += debit; b.count++; b.txns.push(t);
          counts.expense++;
        } else if (cat.kind === 'excluded') {
          excludedDebits += debit; counts.excludedDebits++;
        } else {
          integrityWarnings.push('Debit transaction ' + t.id + ' has an incompatible category kind "' + cat.kind + '"; counted as excluded.');
          excludedDebits += debit; counts.excludedDebits++;
        }
      } else if (credit > 0) {
        if (cat.kind === 'income') {
          var ib = bucketFor(incomeBuckets, cat.id, cat.name, cat.color);
          ib.totalPaise += credit; ib.count++; ib.txns.push(t);
          totalIncome += credit; counts.income++;
        } else if (cat.kind === 'refund') {
          refundsBucket.totalPaise += credit; refundsBucket.count++; refundsBucket.txns.push(t);
          totalRefunds += credit; counts.refund++;
        } else if (cat.kind === 'reimbursement') {
          reimbursementsBucket.totalPaise += credit; reimbursementsBucket.count++; reimbursementsBucket.txns.push(t);
          totalReimbursements += credit; counts.reimbursement++;
        } else if (cat.kind === 'transfer-in') {
          personalReceivedBucket.totalPaise += credit; personalReceivedBucket.count++; personalReceivedBucket.txns.push(t);
          totalPersonalReceived += credit;
        } else if (cat.kind === 'excluded') {
          excludedCreditsBucket.totalPaise += credit; excludedCreditsBucket.count++; excludedCreditsBucket.txns.push(t);
          excludedCredits += credit; counts.excludedCredits++;
        } else {
          integrityWarnings.push('Credit transaction ' + t.id + ' has an incompatible category kind "' + cat.kind + '"; counted as excluded.');
          excludedCreditsBucket.totalPaise += credit; excludedCreditsBucket.count++; excludedCreditsBucket.txns.push(t);
          excludedCredits += credit; counts.excludedCredits++;
        }
      }
    });

    var totalExpenses = 0;
    Object.keys(expenseBuckets).forEach(function (id) { totalExpenses += expenseBuckets[id].totalPaise; });
    totalExpenses += pendingDebits;

    var rentBucket = expenseBuckets.rent || { categoryId: 'rent', name: 'Rent', color: '#4f46e5', totalPaise: 0, count: 0, txns: [] };
    var tiffinBucket = expenseBuckets.tiffin || { categoryId: 'tiffin', name: 'Tiffin', color: '#d97706', totalPaise: 0, count: 0, txns: [] };
    var rentPaise = rentBucket.totalPaise, tiffinPaise = tiffinBucket.totalPaise;
    var otherExpenses = totalExpenses - rentPaise - tiffinPaise;
    var netSpending = totalExpenses - totalRefunds - totalReimbursements;
    var netCashFlow = totalCredits - totalDebits;

    // Other expenses breakdown: expense buckets excluding rent/tiffin + pending bucket
    var otherBuckets = [];
    Object.keys(expenseBuckets).forEach(function (id) {
      if (id === 'rent' || id === 'tiffin') return;
      otherBuckets.push(expenseBuckets[id]);
    });
    if (pendingDebitBucket.count > 0) otherBuckets.push(pendingDebitBucket);
    otherBuckets.sort(function (a, b) {
      if (a.pending && !b.pending) return 1;
      if (!a.pending && b.pending) return -1;
      return b.totalPaise - a.totalPaise || a.name.localeCompare(b.name);
    });
    var otherBreakdown = otherBuckets.map(function (b) {
      return { categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: b.totalPaise, count: b.count, pct: otherExpenses > 0 ? (b.totalPaise / otherExpenses) * 100 : 0, txns: b.txns.slice(), pending: !!b.pending };
    });

    // Full expense distribution (incl. rent, tiffin, pending)
    var distRaw = Object.keys(expenseBuckets).map(function (id) { return expenseBuckets[id]; });
    if (pendingDebitBucket.count > 0) distRaw.push(pendingDebitBucket);
    distRaw.sort(function (a, b) { return b.totalPaise - a.totalPaise || a.name.localeCompare(b.name); });
    var expenseDistribution = distRaw.map(function (b) {
      return { categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: b.totalPaise, count: b.count, pct: totalExpenses > 0 ? (b.totalPaise / totalExpenses) * 100 : 0, txns: b.txns.slice(), pending: !!b.pending };
    });

    // Income rows
    var incomeOrder = categories.filter(function (c) { return c.kind === 'income'; }).sort(function (a, b) { return (a.order || 500) - (b.order || 500); });
    var incomeRows = incomeOrder.map(function (c) {
      var b = incomeBuckets[c.id] || { totalPaise: 0, count: 0, txns: [] };
      return { categoryId: c.id, name: c.name, color: c.color, totalPaise: b.totalPaise, count: b.count, txns: b.txns.slice() };
    });
    var incomeTxns = [];
    incomeRows.forEach(function (r) { incomeTxns = incomeTxns.concat(r.txns); });

    var incomeSummaryRows = incomeRows.map(function (r) {
      return { key: r.categoryId, label: r.name, group: 'income', color: r.color, totalPaise: r.totalPaise, count: r.count, txns: r.txns };
    });
    incomeSummaryRows.push({ key: '__income_total__', label: 'Total Income', group: 'subtotal', color: '#15803d', totalPaise: totalIncome, count: incomeTxns.length, txns: incomeTxns });
    incomeSummaryRows.push({ key: 'refunds', label: 'Refunds', group: 'credit', color: refundsBucket.color, totalPaise: refundsBucket.totalPaise, count: refundsBucket.count, txns: refundsBucket.txns });
    incomeSummaryRows.push({ key: 'reimbursements', label: 'Reimbursements', group: 'credit', color: reimbursementsBucket.color, totalPaise: reimbursementsBucket.totalPaise, count: reimbursementsBucket.count, txns: reimbursementsBucket.txns });
    incomeSummaryRows.push({ key: 'personal-transfers-received', label: 'Personal Transfers Received', group: 'credit', color: personalReceivedBucket.color, totalPaise: personalReceivedBucket.totalPaise, count: personalReceivedBucket.count, txns: personalReceivedBucket.txns });
    if (pendingCreditBucket.count > 0) incomeSummaryRows.push({ key: 'pending-credits', label: 'Pending credits (not income)', group: 'credit', color: PENDING_COLOR, totalPaise: pendingCredits, count: pendingCreditBucket.count, txns: pendingCreditBucket.txns });
    if (excludedCreditsBucket.count > 0) incomeSummaryRows.push({ key: 'excluded-credits', label: 'Excluded credits / internal transfers', group: 'credit', color: excludedCreditsBucket.color, totalPaise: excludedCredits, count: excludedCreditsBucket.count, txns: excludedCreditsBucket.txns });
    incomeSummaryRows.push({ key: '__total_credits__', label: 'Total Credits', group: 'total', color: '#067647', totalPaise: totalCredits, count: 0, txns: null });

    var recon = reconciliation.reconcileMonth(statements);

    // Pending classification
    var pendingPersonal = pendingAll.filter(function (t) { return t.clarificationType === 'personal-transfer'; });
    var pendingOther = pendingAll.filter(function (t) { return t.clarificationType !== 'personal-transfer'; });
    var needsReviewCount = pendingAll.filter(function (t) { return t.status === 'needs_review'; }).length;
    var uncategorizedCount = pendingAll.filter(function (t) { return t.status !== 'needs_review'; }).length;

    // Period
    var periodFrom = null, periodTo = null;
    statements.forEach(function (s) {
      if (s.meta.periodFrom && (!periodFrom || s.meta.periodFrom < periodFrom)) periodFrom = s.meta.periodFrom;
      if (s.meta.periodTo && (!periodTo || s.meta.periodTo > periodTo)) periodTo = s.meta.periodTo;
    });
    txns.forEach(function (t) {
      if (t.date && (!periodFrom || t.date < periodFrom)) periodFrom = t.date;
      if (t.date && (!periodTo || t.date > periodTo)) periodTo = t.date;
    });

    // Expense transaction list for chart drills
    var expenseTxns = [];
    Object.keys(expenseBuckets).forEach(function (id) { expenseTxns = expenseTxns.concat(expenseBuckets[id].txns); });
    expenseTxns = expenseTxns.concat(pendingDebitBucket.txns);

    var summary = {
      monthKey: monthKey, hasData: statements.length > 0, statements: statements, statementCount: statements.length,
      transactions: txns, txnCount: txns.length, isSample: statements.some(function (s) { return s.isSample; }),
      periodFrom: periodFrom, periodTo: periodTo,
      totalCreditsPaise: totalCredits, totalDebitsPaise: totalDebits,
      totalIncomePaise: totalIncome, totalRefundsPaise: totalRefunds, totalReimbursementsPaise: totalReimbursements,
      totalPersonalReceivedPaise: totalPersonalReceived, pendingCreditsPaise: pendingCredits, excludedCreditsPaise: excludedCredits,
      totalExpensesPaise: totalExpenses, excludedDebitsPaise: excludedDebits, pendingDebitsPaise: pendingDebits,
      rentPaise: rentPaise, tiffinPaise: tiffinPaise, otherExpensesPaise: otherExpenses,
      netSpendingPaise: netSpending, netCashFlowPaise: netCashFlow,
      openingBalancePaise: recon.openingBalancePaise, closingBalancePaise: recon.closingBalancePaise,
      computedClosingPaise: recon.computedClosingPaise, differencePaise: recon.differencePaise,
      reconciliation: recon, reconStatus: recon.status,
      rent: { totalPaise: rentPaise, count: rentBucket.count, txns: rentBucket.txns.slice() },
      tiffin: { totalPaise: tiffinPaise, count: tiffinBucket.count, txns: tiffinBucket.txns.slice() },
      otherBreakdown: otherBreakdown, expenseDistribution: expenseDistribution,
      income: {
        incomeRows: incomeRows, rows: incomeSummaryRows, incomeTxns: incomeTxns,
        refunds: refundsBucket, reimbursements: reimbursementsBucket, personalReceived: personalReceivedBucket,
        pendingCredits: pendingCreditBucket, excludedCredits: excludedCreditsBucket
      },
      pending: { count: pendingAll.length, personal: pendingPersonal, other: pendingOther, all: pendingAll },
      pendingCount: pendingAll.length, pendingTransferCount: pendingPersonal.length, pendingUnknownCount: pendingOther.length,
      needsReviewCount: needsReviewCount, uncategorizedCount: uncategorizedCount,
      duplicateSuspects: duplicateSuspects, integrityWarnings: integrityWarnings,
      counts: counts, expenseTxns: expenseTxns, categories: categories
    };

    // Self-check tie-outs (defensive; surfaced in UI if ever violated)
    var tieOut = [];
    if (totalDebits !== totalExpenses + excludedDebits) tieOut.push('Total debits do not equal expenses plus excluded debits.');
    if (totalCredits !== totalIncome + totalRefunds + totalReimbursements + totalPersonalReceived + pendingCredits + excludedCredits) tieOut.push('Total credits do not equal the sum of income, refunds, reimbursements, transfers received, pending and excluded credits.');
    if (totalExpenses !== rentPaise + tiffinPaise + otherExpenses) tieOut.push('Total expenses do not equal Rent + Tiffin + Other Expenses.');
    if (tieOut.length) summary.integrityWarnings = integrityWarnings.concat(tieOut);
    return summary;
  }

  function getAvailableMonths(state) {
    var map = {};
    ((state && state.statements) || []).forEach(function (s) {
      var mk = s.meta && s.meta.reportMonth;
      if (!utils.isValidMonthKey(mk)) return;
      if (!map[mk]) map[mk] = { monthKey: mk, txnCount: 0, pendingCount: 0, statementCount: 0, hasSample: false };
      map[mk].statementCount++;
      if (s.isSample) map[mk].hasSample = true;
      (s.transactions || []).forEach(function (t) {
        map[mk].txnCount++;
        if (t.status !== 'categorized') map[mk].pendingCount++;
      });
    });
    return Object.keys(map).sort().reverse().map(function (k) { return map[k]; });
  }

  function momChange(current, previous) {
    if (typeof current !== 'number' || typeof previous !== 'number') return { abs: null, pct: null };
    var abs = current - previous;
    var pct = previous === 0 ? null : (abs / Math.abs(previous)) * 100;
    return { abs: abs, pct: pct };
  }

  /**
   * Monthly comparison + category trends. Never mixes transactions across months.
   * Optional monthKeys restricts the trend series to the selected months (ascending, MoM between consecutive selected months).
   */
  function computeMonthlyTrends(state, monthKeys) {
    var allKeys = getAvailableMonths(state).map(function (m) { return m.monthKey; });
    var keys;
    if (monthKeys === undefined || monthKeys === null) {
      keys = allKeys.slice().sort();
    } else {
      var valid = {};
      allKeys.forEach(function (k) { valid[k] = true; });
      var rawList = typeof monthKeys === 'string' ? [monthKeys] : (Array.isArray(monthKeys) ? monthKeys : []);
      var seen = {};
      keys = [];
      rawList.forEach(function (k) {
        if (typeof k === 'string' && valid[k] && !seen[k]) { seen[k] = true; keys.push(k); }
      });
      keys.sort();
    }
    var summaries = keys.map(function (mk) { return summarizeMonth(state, mk); });
    var months = [];
    var catTotals = {};
    var catMeta = {};
    summaries.forEach(function (s, idx) {
      var prev = idx > 0 ? summaries[idx - 1] : null;
      months.push({
        monthKey: s.monthKey, label: utils.monthLabel(s.monthKey), shortLabel: utils.monthLabel(s.monthKey, true),
        incomePaise: s.totalIncomePaise, expensesPaise: s.totalExpensesPaise, refundsPaise: s.totalRefundsPaise,
        creditsPaise: s.totalCreditsPaise, debitsPaise: s.totalDebitsPaise,
        reimbursementsPaise: s.totalReimbursementsPaise, netCashFlowPaise: s.netCashFlowPaise,
        rentPaise: s.rentPaise, tiffinPaise: s.tiffinPaise, otherExpensesPaise: s.otherExpensesPaise,
        savingsPaise: s.netCashFlowPaise, txnCount: s.txnCount, pendingCount: s.pendingCount, isSample: s.isSample,
        expenseChange: prev ? momChange(s.totalExpensesPaise, prev.totalExpensesPaise) : { abs: null, pct: null },
        netChange: prev ? momChange(s.netCashFlowPaise, prev.netCashFlowPaise) : { abs: null, pct: null },
        incomeChange: prev ? momChange(s.totalIncomePaise, prev.totalIncomePaise) : { abs: null, pct: null },
        rentChange: prev ? momChange(s.rentPaise, prev.rentPaise) : { abs: null, pct: null },
        tiffinChange: prev ? momChange(s.tiffinPaise, prev.tiffinPaise) : { abs: null, pct: null }
      });
      s.expenseDistribution.forEach(function (b) {
        catTotals[b.categoryId] = catTotals[b.categoryId] || {};
        catTotals[b.categoryId][s.monthKey] = b.totalPaise;
        catMeta[b.categoryId] = { id: b.categoryId, name: b.name, color: b.color, pending: !!b.pending };
      });
    });
    var categories = Object.keys(catMeta).map(function (id) {
      var totals = catTotals[id] || {};
      var all = 0;
      keys.forEach(function (mk) { all += totals[mk] || 0; });
      return { id: id, name: catMeta[id].name, color: catMeta[id].color, totalPaise: all, totals: totals };
    }).filter(function (c) { return c.totalPaise > 0; }).sort(function (a, b) { return b.totalPaise - a.totalPaise || a.name.localeCompare(b.name); });
    return { months: months, categories: categories, monthSummaries: summaries, monthKeys: keys };
  }

  /**
   * Usage per category across all months and for the selected month(s). For Categories page.
   * monthKeysOrKey accepts a single month key (string) or an array of month keys.
   */
  function categoryUsage(state, monthKeysOrKey) {
    var monthSet = {};
    if (typeof monthKeysOrKey === 'string') monthSet[monthKeysOrKey] = true;
    else if (Array.isArray(monthKeysOrKey)) monthKeysOrKey.forEach(function (k) { if (typeof k === 'string') monthSet[k] = true; });
    var usage = {};
    function bump(id, amount, isMonth) {
      if (!id) return;
      if (!usage[id]) usage[id] = { allCount: 0, allTotalPaise: 0, monthCount: 0, monthTotalPaise: 0 };
      usage[id].allCount++; usage[id].allTotalPaise += amount;
      if (isMonth) { usage[id].monthCount++; usage[id].monthTotalPaise += amount; }
    }
    ((state && state.statements) || []).forEach(function (s) {
      var isMonth = !!(s.meta && monthSet[s.meta.reportMonth]);
      (s.transactions || []).forEach(function (t) {
        if (t.status === 'categorized' && t.categoryId) bump(t.categoryId, (Number(t.debitPaise) || 0) + (Number(t.creditPaise) || 0), isMonth);
      });
    });
    return usage;
  }

  /* ------------------------- multi-month selection ------------------------- */

  function validMonthLookup(state) {
    var available = getAvailableMonths(state).map(function (m) { return m.monthKey; });
    var valid = {};
    available.forEach(function (k) { valid[k] = true; });
    return { available: available, valid: valid };
  }

  /**
   * Normalize a month selection (string | array) to valid existing month keys, deduped, newest-first.
   * Falls back to [activeMonth] when valid, else the latest month; [] when no statements exist.
   */
  function normalizeSelectedMonths(state, raw) {
    var lookup = validMonthLookup(state);
    var rawList = typeof raw === 'string' ? [raw] : (Array.isArray(raw) ? raw : []);
    var picked = {};
    rawList.forEach(function (k) { if (typeof k === 'string' && lookup.valid[k]) picked[k] = true; });
    var selected = lookup.available.filter(function (k) { return picked[k]; });
    if (selected.length) return selected;
    var active = state && state.settings ? state.settings.activeMonth : null;
    if (typeof active === 'string' && lookup.valid[active]) return [active];
    if (lookup.available.length) return [lookup.available[0]];
    return [];
  }

  function emptyCounts() {
    return { rent: 0, tiffin: 0, expense: 0, income: 0, refund: 0, reimbursement: 0, excludedCredits: 0, excludedDebits: 0, pendingDebits: 0, pendingCredits: 0 };
  }

  function sortByDateDescStable(list) {
    return list.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
      var da = a.t && a.t.date ? String(a.t.date) : '';
      var db = b.t && b.t.date ? String(b.t.date) : '';
      if (da < db) return 1;
      if (da > db) return -1;
      return a.i - b.i;
    }).map(function (x) { return x.t; });
  }

  function incomeOrderFromCategories(categories) {
    return categories.filter(function (c) { return c.kind === 'income'; }).sort(function (a, b) { return (a.order || 500) - (b.order || 500); });
  }

  function buildNoDataSelection(state) {
    var categories = categoryEngine.getCategories(state);
    var incomeRows = incomeOrderFromCategories(categories).map(function (c) {
      return { categoryId: c.id, name: c.name, color: c.color, totalPaise: 0, count: 0, txns: [] };
    });
    var incomeTxns = [];
    var incomeSummaryRows = incomeRows.map(function (r) {
      return { key: r.categoryId, label: r.name, group: 'income', color: r.color, totalPaise: 0, count: 0, txns: [] };
    });
    incomeSummaryRows.push({ key: '__income_total__', label: 'Total Income', group: 'subtotal', color: '#15803d', totalPaise: 0, count: 0, txns: [] });
    incomeSummaryRows.push({ key: 'refunds', label: 'Refunds', group: 'credit', color: '#0d9488', totalPaise: 0, count: 0, txns: [] });
    incomeSummaryRows.push({ key: 'reimbursements', label: 'Reimbursements', group: 'credit', color: '#60a5fa', totalPaise: 0, count: 0, txns: [] });
    incomeSummaryRows.push({ key: 'personal-transfers-received', label: 'Personal Transfers Received', group: 'credit', color: '#0e7490', totalPaise: 0, count: 0, txns: [] });
    incomeSummaryRows.push({ key: '__total_credits__', label: 'Total Credits', group: 'total', color: '#067647', totalPaise: 0, count: 0, txns: null });
    var recon = reconciliation.reconcileMonth([]);
    return {
      monthKey: null, hasData: false, statements: [], statementCount: 0,
      transactions: [], txnCount: 0, isSample: false,
      periodFrom: null, periodTo: null,
      totalCreditsPaise: 0, totalDebitsPaise: 0,
      totalIncomePaise: 0, totalRefundsPaise: 0, totalReimbursementsPaise: 0,
      totalPersonalReceivedPaise: 0, pendingCreditsPaise: 0, excludedCreditsPaise: 0,
      totalExpensesPaise: 0, excludedDebitsPaise: 0, pendingDebitsPaise: 0,
      rentPaise: 0, tiffinPaise: 0, otherExpensesPaise: 0,
      netSpendingPaise: 0, netCashFlowPaise: 0,
      openingBalancePaise: null, closingBalancePaise: null, computedClosingPaise: null, differencePaise: null,
      reconciliation: recon, reconStatus: recon.status,
      rent: { totalPaise: 0, count: 0, txns: [] },
      tiffin: { totalPaise: 0, count: 0, txns: [] },
      otherBreakdown: [], expenseDistribution: [],
      income: {
        incomeRows: incomeRows, rows: incomeSummaryRows, incomeTxns: incomeTxns,
        refunds: { id: 'refunds', name: 'Refunds', color: '#0d9488', totalPaise: 0, count: 0, txns: [] },
        reimbursements: { id: 'reimbursements', name: 'Reimbursements', color: '#60a5fa', totalPaise: 0, count: 0, txns: [] },
        personalReceived: { id: 'personal-transfers-received', name: 'Personal Transfers Received', color: '#0e7490', totalPaise: 0, count: 0, txns: [] },
        pendingCredits: { id: '__pending_credits__', name: 'Pending credits', color: PENDING_COLOR, totalPaise: 0, count: 0, txns: [], pending: true },
        excludedCredits: { id: '__excluded_credits__', name: 'Excluded / internal transfers', color: '#64748b', totalPaise: 0, count: 0, txns: [] }
      },
      pending: { count: 0, personal: [], other: [], all: [] },
      pendingCount: 0, pendingTransferCount: 0, pendingUnknownCount: 0,
      needsReviewCount: 0, uncategorizedCount: 0,
      duplicateSuspects: [], integrityWarnings: [],
      counts: emptyCounts(), expenseTxns: [], categories: categories,
      selectedMonths: [], primaryMonth: null, isMulti: false, monthSummaries: []
    };
  }

  /**
   * Aggregates additively across the selected months' summaries. Pure; never mutates state.
   */
  function aggregateSelection(state, keys, summaries) {
    var categories = (summaries[0] && summaries[0].categories) || categoryEngine.getCategories(state);
    var statements = [], transactions = [], expenseTxns = [];
    var pendingAll = [], pendingPersonal = [], pendingOther = [];
    var duplicateSuspects = [], integrityWarnings = [];
    var statementsCount = 0;
    var sums = {
      totalCreditsPaise: 0, totalDebitsPaise: 0, totalIncomePaise: 0, totalRefundsPaise: 0,
      totalReimbursementsPaise: 0, totalPersonalReceivedPaise: 0, pendingCreditsPaise: 0, excludedCreditsPaise: 0,
      totalExpensesPaise: 0, excludedDebitsPaise: 0, pendingDebitsPaise: 0,
      rentPaise: 0, tiffinPaise: 0, otherExpensesPaise: 0, netSpendingPaise: 0, netCashFlowPaise: 0,
      txnCount: 0, statementCount: 0
    };
    var counts = emptyCounts();
    var rentTxns = [], tiffinTxns = [], rentCount = 0, tiffinCount = 0;
    var otherMap = {}, distMap = {};
    var incomeMap = {}, incomeFirstSeen = [];
    var refundsTxns = [], reimbursementsTxns = [], personalTxns = [], pendingCreditTxns = [], excludedCreditTxns = [];
    var periodFrom = null, periodTo = null, isSample = false;

    function mergeBucketMap(map, b) {
      var key = b.categoryId || b.id || b.name || '__bucket__';
      if (!map[key]) {
        map[key] = { categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: 0, count: 0, txns: [], pending: !!b.pending };
      }
      var target = map[key];
      target.totalPaise += b.totalPaise || 0;
      target.count += b.count || 0;
      (b.txns || []).forEach(function (t) { target.txns.push(t); });
    }

    summaries.forEach(function (s) {
      sums.totalCreditsPaise += s.totalCreditsPaise;
      sums.totalDebitsPaise += s.totalDebitsPaise;
      sums.totalIncomePaise += s.totalIncomePaise;
      sums.totalRefundsPaise += s.totalRefundsPaise;
      sums.totalReimbursementsPaise += s.totalReimbursementsPaise;
      sums.totalPersonalReceivedPaise += s.totalPersonalReceivedPaise;
      sums.pendingCreditsPaise += s.pendingCreditsPaise;
      sums.excludedCreditsPaise += s.excludedCreditsPaise;
      sums.totalExpensesPaise += s.totalExpensesPaise;
      sums.excludedDebitsPaise += s.excludedDebitsPaise;
      sums.pendingDebitsPaise += s.pendingDebitsPaise;
      sums.rentPaise += s.rentPaise;
      sums.tiffinPaise += s.tiffinPaise;
      sums.otherExpensesPaise += s.otherExpensesPaise;
      sums.netSpendingPaise += s.netSpendingPaise;
      sums.netCashFlowPaise += s.netCashFlowPaise;
      sums.txnCount += s.txnCount;
      sums.statementCount += s.statementCount;

      counts.rent += s.counts.rent; counts.tiffin += s.counts.tiffin; counts.expense += s.counts.expense;
      counts.income += s.counts.income; counts.refund += s.counts.refund; counts.reimbursement += s.counts.reimbursement;
      counts.excludedCredits += s.counts.excludedCredits; counts.excludedDebits += s.counts.excludedDebits;
      counts.pendingDebits += s.counts.pendingDebits; counts.pendingCredits += s.counts.pendingCredits;

      statementsCount += s.statementCount;
      s.statements.forEach(function (st) { statements.push(st); });
      s.transactions.forEach(function (t) { transactions.push(t); });
      s.expenseTxns.forEach(function (t) { expenseTxns.push(t); });
      s.duplicateSuspects.forEach(function (t) { duplicateSuspects.push(t); });
      s.integrityWarnings.forEach(function (w) { integrityWarnings.push(w); });

      rentCount += s.rent.count;
      s.rent.txns.forEach(function (t) { rentTxns.push(t); });
      tiffinCount += s.tiffin.count;
      s.tiffin.txns.forEach(function (t) { tiffinTxns.push(t); });

      s.otherBreakdown.forEach(function (b) { mergeBucketMap(otherMap, b); });
      s.expenseDistribution.forEach(function (b) { mergeBucketMap(distMap, b); });

      s.income.incomeRows.forEach(function (r) {
        if (!incomeMap[r.categoryId]) {
          incomeMap[r.categoryId] = { categoryId: r.categoryId, name: r.name, color: r.color, totalPaise: 0, count: 0, txns: [] };
          incomeFirstSeen.push(r.categoryId);
        }
        var target = incomeMap[r.categoryId];
        target.totalPaise += r.totalPaise || 0;
        target.count += r.count || 0;
        (r.txns || []).forEach(function (t) { target.txns.push(t); });
      });
      s.income.refunds.txns.forEach(function (t) { refundsTxns.push(t); });
      s.income.reimbursements.txns.forEach(function (t) { reimbursementsTxns.push(t); });
      s.income.personalReceived.txns.forEach(function (t) { personalTxns.push(t); });
      s.income.pendingCredits.txns.forEach(function (t) { pendingCreditTxns.push(t); });
      s.income.excludedCredits.txns.forEach(function (t) { excludedCreditTxns.push(t); });

      s.pending.all.forEach(function (t) { pendingAll.push(t); });
      s.pending.personal.forEach(function (t) { pendingPersonal.push(t); });
      s.pending.other.forEach(function (t) { pendingOther.push(t); });

      if (s.periodFrom && (!periodFrom || s.periodFrom < periodFrom)) periodFrom = s.periodFrom;
      if (s.periodTo && (!periodTo || s.periodTo > periodTo)) periodTo = s.periodTo;
      if (s.isSample) isSample = true;
    });

    var totalCredits = sums.totalCreditsPaise, totalDebits = sums.totalDebitsPaise;
    var totalIncome = sums.totalIncomePaise, totalRefunds = sums.totalRefundsPaise;
    var totalReimbursements = sums.totalReimbursementsPaise, totalPersonalReceived = sums.totalPersonalReceivedPaise;
    var pendingCredits = sums.pendingCreditsPaise, excludedCredits = sums.excludedCreditsPaise;
    var totalExpenses = sums.totalExpensesPaise, excludedDebits = sums.excludedDebitsPaise;
    var pendingDebits = sums.pendingDebitsPaise;
    var rentPaise = sums.rentPaise, tiffinPaise = sums.tiffinPaise, otherExpenses = sums.otherExpensesPaise;
    var netSpending = sums.netSpendingPaise, netCashFlow = sums.netCashFlowPaise;

    // Other breakdown (pending bucket last, sorted total desc)
    var otherList = Object.keys(otherMap).map(function (id) { return otherMap[id]; });
    otherList.sort(function (a, b) {
      if (a.pending && !b.pending) return 1;
      if (!a.pending && b.pending) return -1;
      return b.totalPaise - a.totalPaise || a.name.localeCompare(b.name);
    });
    var otherBreakdown = otherList.map(function (b) {
      return {
        categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: b.totalPaise, count: b.count,
        pct: otherExpenses > 0 ? (b.totalPaise / otherExpenses) * 100 : 0,
        txns: b.txns, pending: !!b.pending
      };
    });

    // Expense distribution (sorted total desc)
    var distList = Object.keys(distMap).map(function (id) { return distMap[id]; });
    distList.sort(function (a, b) { return b.totalPaise - a.totalPaise || a.name.localeCompare(b.name); });
    var expenseDistribution = distList.map(function (b) {
      return {
        categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: b.totalPaise, count: b.count,
        pct: totalExpenses > 0 ? (b.totalPaise / totalExpenses) * 100 : 0,
        txns: b.txns, pending: !!b.pending
      };
    });

    // Income rows rebuild
    var incomeOrder = [];
    incomeOrderFromCategories(categories).forEach(function (c) {
      if (incomeMap[c.id] && incomeOrder.indexOf(c.id) === -1) incomeOrder.push(c.id);
    });
    incomeFirstSeen.forEach(function (id) { if (incomeOrder.indexOf(id) === -1) incomeOrder.push(id); });
    var incomeRows = incomeOrder.map(function (id) {
      var b = incomeMap[id];
      return { categoryId: b.categoryId, name: b.name, color: b.color, totalPaise: b.totalPaise, count: b.count, txns: b.txns };
    });
    var incomeTxns = [];
    incomeRows.forEach(function (r) { incomeTxns = incomeTxns.concat(r.txns); });

    function mergedBucket(key, id, name, color, pending) {
      var total = 0, count = 0, txns = [];
      summaries.forEach(function (s) {
        var b = s.income[key];
        if (!b) return;
        total += b.totalPaise || 0;
        count += b.count || 0;
        (b.txns || []).forEach(function (t) { txns.push(t); });
        if (b.name) name = b.name;
        if (b.color) color = b.color;
      });
      var out = { id: id, name: name, color: color, totalPaise: total, count: count, txns: txns };
      if (pending) out.pending = true;
      return out;
    }
    var refundsBucket = mergedBucket('refunds', 'refunds', 'Refunds', '#0d9488', false);
    var reimbursementsBucket = mergedBucket('reimbursements', 'reimbursements', 'Reimbursements', '#60a5fa', false);
    var personalReceivedBucket = mergedBucket('personalReceived', 'personal-transfers-received', 'Personal Transfers Received', '#0e7490', false);
    var pendingCreditBucket = mergedBucket('pendingCredits', '__pending_credits__', 'Pending credits', PENDING_COLOR, true);
    var excludedCreditsBucket = mergedBucket('excludedCredits', '__excluded_credits__', 'Excluded / internal transfers', '#64748b', false);

    var incomeSummaryRows = incomeRows.map(function (r) {
      return { key: r.categoryId, label: r.name, group: 'income', color: r.color, totalPaise: r.totalPaise, count: r.count, txns: r.txns };
    });
    incomeSummaryRows.push({ key: '__income_total__', label: 'Total Income', group: 'subtotal', color: '#15803d', totalPaise: totalIncome, count: incomeTxns.length, txns: incomeTxns });
    incomeSummaryRows.push({ key: 'refunds', label: 'Refunds', group: 'credit', color: refundsBucket.color, totalPaise: refundsBucket.totalPaise, count: refundsBucket.count, txns: refundsBucket.txns });
    incomeSummaryRows.push({ key: 'reimbursements', label: 'Reimbursements', group: 'credit', color: reimbursementsBucket.color, totalPaise: reimbursementsBucket.totalPaise, count: reimbursementsBucket.count, txns: reimbursementsBucket.txns });
    incomeSummaryRows.push({ key: 'personal-transfers-received', label: 'Personal Transfers Received', group: 'credit', color: personalReceivedBucket.color, totalPaise: personalReceivedBucket.totalPaise, count: personalReceivedBucket.count, txns: personalReceivedBucket.txns });
    if (pendingCreditBucket.count > 0) incomeSummaryRows.push({ key: 'pending-credits', label: 'Pending credits (not income)', group: 'credit', color: PENDING_COLOR, totalPaise: pendingCredits, count: pendingCreditBucket.count, txns: pendingCreditBucket.txns });
    if (excludedCreditsBucket.count > 0) incomeSummaryRows.push({ key: 'excluded-credits', label: 'Excluded credits / internal transfers', group: 'credit', color: excludedCreditsBucket.color, totalPaise: excludedCredits, count: excludedCreditsBucket.count, txns: excludedCreditsBucket.txns });
    incomeSummaryRows.push({ key: '__total_credits__', label: 'Total Credits', group: 'total', color: '#067647', totalPaise: totalCredits, count: 0, txns: null });

    var recon = reconciliation.reconcileMonth(statements);

    var sortedPendingAll = sortByDateDescStable(pendingAll);
    var sortedPendingPersonal = sortByDateDescStable(pendingPersonal);
    var sortedPendingOther = sortByDateDescStable(pendingOther);

    var tieOut = [];
    if (totalDebits !== totalExpenses + excludedDebits) tieOut.push('Total debits do not equal expenses plus excluded debits.');
    if (totalCredits !== totalIncome + totalRefunds + totalReimbursements + totalPersonalReceived + pendingCredits + excludedCredits) tieOut.push('Total credits do not equal the sum of income, refunds, reimbursements, transfers received, pending and excluded credits.');
    if (totalExpenses !== rentPaise + tiffinPaise + otherExpenses) tieOut.push('Total expenses do not equal Rent + Tiffin + Other Expenses.');
    if (tieOut.length) integrityWarnings = integrityWarnings.concat(tieOut);

    return {
      monthKey: null,
      hasData: statements.length > 0,
      statements: statements, statementCount: statementsCount,
      transactions: transactions, txnCount: sums.txnCount,
      isSample: isSample,
      periodFrom: periodFrom, periodTo: periodTo,
      totalCreditsPaise: totalCredits, totalDebitsPaise: totalDebits,
      totalIncomePaise: totalIncome, totalRefundsPaise: totalRefunds, totalReimbursementsPaise: totalReimbursements,
      totalPersonalReceivedPaise: totalPersonalReceived, pendingCreditsPaise: pendingCredits, excludedCreditsPaise: excludedCredits,
      totalExpensesPaise: totalExpenses, excludedDebitsPaise: excludedDebits, pendingDebitsPaise: pendingDebits,
      rentPaise: rentPaise, tiffinPaise: tiffinPaise, otherExpensesPaise: otherExpenses,
      netSpendingPaise: netSpending, netCashFlowPaise: netCashFlow,
      openingBalancePaise: recon.openingBalancePaise, closingBalancePaise: recon.closingBalancePaise,
      computedClosingPaise: recon.computedClosingPaise, differencePaise: recon.differencePaise,
      reconciliation: recon, reconStatus: recon.status,
      rent: { totalPaise: rentPaise, count: rentCount, txns: rentTxns },
      tiffin: { totalPaise: tiffinPaise, count: tiffinCount, txns: tiffinTxns },
      otherBreakdown: otherBreakdown, expenseDistribution: expenseDistribution,
      income: {
        incomeRows: incomeRows, rows: incomeSummaryRows, incomeTxns: incomeTxns,
        refunds: refundsBucket, reimbursements: reimbursementsBucket, personalReceived: personalReceivedBucket,
        pendingCredits: pendingCreditBucket, excludedCredits: excludedCreditsBucket
      },
      pending: { count: sortedPendingAll.length, personal: sortedPendingPersonal, other: sortedPendingOther, all: sortedPendingAll },
      pendingCount: sortedPendingAll.length, pendingTransferCount: sortedPendingPersonal.length, pendingUnknownCount: sortedPendingOther.length,
      needsReviewCount: pendingAll.filter(function (t) { return t.status === 'needs_review'; }).length,
      uncategorizedCount: pendingAll.filter(function (t) { return t.status !== 'needs_review'; }).length,
      duplicateSuspects: duplicateSuspects, integrityWarnings: integrityWarnings,
      counts: counts, expenseTxns: expenseTxns, categories: categories,
      selectedMonths: keys.slice(), primaryMonth: keys[0] || null, isMulti: keys.length > 1, monthSummaries: summaries
    };
  }

  /**
   * Summarize the combined selection. Same object shape as summarizeMonth plus
   * selectedMonths, primaryMonth, isMulti, monthKey (single key or null) and monthSummaries.
   */
  function summarizeSelection(state, monthKeys) {
    var keys = normalizeSelectedMonths(state, monthKeys);
    if (!keys.length) return buildNoDataSelection(state);
    var summaries = keys.map(function (k) { return summarizeMonth(state, k); });
    if (summaries.length === 1) {
      var s = summaries[0];
      return {
        monthKey: keys[0], hasData: s.hasData, statements: s.statements, statementCount: s.statementCount,
        transactions: s.transactions, txnCount: s.txnCount, isSample: s.isSample,
        periodFrom: s.periodFrom, periodTo: s.periodTo,
        totalCreditsPaise: s.totalCreditsPaise, totalDebitsPaise: s.totalDebitsPaise,
        totalIncomePaise: s.totalIncomePaise, totalRefundsPaise: s.totalRefundsPaise, totalReimbursementsPaise: s.totalReimbursementsPaise,
        totalPersonalReceivedPaise: s.totalPersonalReceivedPaise, pendingCreditsPaise: s.pendingCreditsPaise, excludedCreditsPaise: s.excludedCreditsPaise,
        totalExpensesPaise: s.totalExpensesPaise, excludedDebitsPaise: s.excludedDebitsPaise, pendingDebitsPaise: s.pendingDebitsPaise,
        rentPaise: s.rentPaise, tiffinPaise: s.tiffinPaise, otherExpensesPaise: s.otherExpensesPaise,
        netSpendingPaise: s.netSpendingPaise, netCashFlowPaise: s.netCashFlowPaise,
        openingBalancePaise: s.openingBalancePaise, closingBalancePaise: s.closingBalancePaise,
        computedClosingPaise: s.computedClosingPaise, differencePaise: s.differencePaise,
        reconciliation: s.reconciliation, reconStatus: s.reconStatus,
        rent: s.rent, tiffin: s.tiffin,
        otherBreakdown: s.otherBreakdown, expenseDistribution: s.expenseDistribution,
        income: s.income,
        pending: s.pending,
        pendingCount: s.pendingCount, pendingTransferCount: s.pendingTransferCount, pendingUnknownCount: s.pendingUnknownCount,
        needsReviewCount: s.needsReviewCount, uncategorizedCount: s.uncategorizedCount,
        duplicateSuspects: s.duplicateSuspects, integrityWarnings: s.integrityWarnings,
        counts: s.counts, expenseTxns: s.expenseTxns, categories: s.categories,
        selectedMonths: [keys[0]], primaryMonth: keys[0], isMulti: false, monthSummaries: summaries
      };
    }
    return aggregateSelection(state, keys, summaries);
  }

  return {
    getStatementsForMonth: getStatementsForMonth, getMonthTransactions: getMonthTransactions,
    summarizeMonth: summarizeMonth, getAvailableMonths: getAvailableMonths,
    momChange: momChange, computeMonthlyTrends: computeMonthlyTrends, categoryUsage: categoryUsage,
    flattenTransactions: flattenTransactions,
    normalizeSelectedMonths: normalizeSelectedMonths, summarizeSelection: summarizeSelection
  };
});
