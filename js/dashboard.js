/* FinLens — Dashboard and Monthly Reports rendering + Chart.js interactions */
(function (root) {
  'use strict';
  var FL = root.FinLens = root.FinLens || {};
  var charts = {};

  function A() { return FL.app; }
  function U() { return FL.utils; }
  function icon(name, size, cls) { return A().icon(name, size, cls); }
  function esc(v) { return U().escapeHtml(v); }

  function destroyCharts() {
    Object.keys(charts).forEach(function (id) { try { charts[id].destroy(); } catch (e) { /* already gone */ } });
    charts = {};
  }

  function cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }

  function readTheme() {
    return {
      ink: cssVar('--ink', '#101828'), ink2: cssVar('--ink-2', '#344054'), muted: cssVar('--muted', '#667085'),
      grid: cssVar('--chart-grid', 'rgba(16,24,40,.08)'), surface: cssVar('--surface', '#ffffff'),
      primary: cssVar('--primary', '#4f46e5'), positive: cssVar('--positive-bright', '#12b76a'),
      negative: cssVar('--negative-bright', '#f04438'), warning: cssVar('--warning-bright', '#f79009'),
      teal: '#0d9488', amber: '#d97706'
    };
  }

  function iconForCategory(id) {
    if (id === 'rent') return 'home';
    if (id === 'tiffin') return 'utensils';
    if (id === 'personal-transfers' || id === 'personal-transfers-received') return 'users';
    if (id === 'income' || id === 'salary') return 'trend-up';
    if (id === '__pending__') return 'alert';
    return 'receipt';
  }

  function txAmountOf(t, kind) {
    if (kind === 'credit') return t.creditPaise || 0;
    if (kind === 'debit') return t.debitPaise || 0;
    return (t.debitPaise || 0) + (t.creditPaise || 0);
  }

  function sortByDateAsc(txns) {
    return txns.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) { return String(a.t.date).localeCompare(String(b.t.date)) || a.i - b.i; }).map(function (x) { return x.t; });
  }

  /* ------------------------------ drill-down modal ------------------------------ */

  function openDrillModal(opts) {
    var kind = opts.kind || 'debit';
    var txns = sortByDateAsc(opts.txns || []);
    var total = 0;
    txns.forEach(function (t) { total += txAmountOf(t, kind); });
    var catMap = FL.categoryEngine.categoryMap(A().getState());
    var items = txns.map(function (t) {
      var pending = FL.transactions.isPending(t, catMap);
      var cat = !pending && t.categoryId ? catMap[t.categoryId] : null;
      var catHTML;
      if (cat) catHTML = '<span class="cat-badge"><span class="dot" style="background:' + esc(cat.color) + '"></span>' + esc(cat.name) + '</span>';
      else if (t.status === 'needs_review') catHTML = '<span class="badge badge-warning">Needs review</span>';
      else catHTML = '<span class="badge badge-negative">Uncategorized</span>';
      var debit = t.debitPaise > 0;
      var amt = debit ? '-' + U().formatINR(t.debitPaise) : '+' + U().formatINR(t.creditPaise);
      return '<div class="drill-item"><div class="drill-item-main"><div class="drill-item-desc">' + esc(t.description) + '</div><div class="drill-item-meta"><span>' + esc(U().formatDate(t.date)) + '</span>' + catHTML + (t.reference ? '<span>Ref ' + esc(t.reference) + '</span>' : '') + (t.isSample ? '<span class="badge badge-sample">Sample</span>' : '') + '</div></div><div class="drill-item-amt ' + (debit ? 'debit' : 'credit') + '">' + esc(amt) + '</div></div>';
    }).join('');
    var html = '<div class="drill-summary"><span class="drill-total">' + esc(U().formatINR(total)) + '</span><span class="badge badge-neutral">' + txns.length + ' transaction' + (txns.length === 1 ? '' : 's') + '</span></div>' +
      (items ? '<div class="drill-list">' + items + '</div>' : '<div class="drill-empty">No transactions contribute to this number.</div>');
    var footer = '<button type="button" class="btn btn-secondary" data-modal-close>Close</button>' +
      (opts.filterPatch ? '<button type="button" class="btn btn-primary" id="drill-open-txns">Open in Transactions ' + icon('chevron-right', 15) + '</button>' : '');
    A().openModal({
      title: opts.title || 'Transactions behind this number', subtitle: opts.subtitle || '', size: 'lg', bodyHTML: html, footerHTML: footer,
      onMount: function (modal, close) {
        var b = modal.querySelector('#drill-open-txns');
        if (b) b.addEventListener('click', function () { close(); A().openTransactionsWithFilter(opts.filterPatch); });
      }
    });
  }

  /* ------------------------------ charts helpers ------------------------------ */

  function setupCanvas(id, wrapperId) {
    var canvas = document.getElementById(id);
    if (canvas && canvas.parentElement) {
      canvas.width = canvas.parentElement.clientWidth || 500;
      canvas.height = canvas.parentElement.clientHeight || 260;
    }
    return canvas;
  }

  function showChartEmpty(id, message) {
    var el = document.getElementById(id + '-empty');
    var cv = document.getElementById(id);
    if (cv) cv.style.display = 'none';
    if (el) { el.hidden = false; if (message) el.textContent = message; }
  }

  function baseTooltip(th, formatter) {
    return {
      backgroundColor: th.ink, titleColor: th.surface, bodyColor: th.surface, footerColor: th.surface,
      padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
      callbacks: {
        label: function (c) {
          var raw = c.parsed;
          var v = typeof raw === 'number' ? raw : raw && typeof raw.y === 'number' ? raw.y : raw && typeof raw.x === 'number' ? raw.x : 0;
          if (formatter) return formatter(c, v);
          return ' ' + (c.dataset && c.dataset.label ? c.dataset.label + ': ' : c.label ? c.label + ': ' : '') + U().formatINR(v);
        }
      }
    };
  }

  function axisTick(th) {
    return { color: th.muted, font: { size: 10.5, family: 'Poppins' }, callback: function (value) { return U().formatINRShort(value); } };
  }

  function legend(th, display, position) {
    return { display: !!display, position: position || 'bottom', labels: { color: th.ink2, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 14, font: { size: 11, family: 'Poppins' } } };
  }

  function pointAt(chart, evt) {
    try { return chart.getElementsAtEventForMode(evt, 'nearest', { intersect: true }, true); } catch (e) { return []; }
  }

  function initDashboardCharts(ctx) {
    if (typeof Chart === 'undefined') return;
    var th = readTheme();
    var summary = ctx.summary;
    var state = ctx.state;
    var trends = FL.calculations.computeMonthlyTrends(state);
    Chart.defaults.font.family = '"Poppins", "Segoe UI", sans-serif';
    function bName(b) { return b.pending ? 'Pending' : b.name; }

    // 1. Income vs Expenses
    (function () {
      var id = 'chart-income-expense';
      var total = summary.totalIncomePaise + summary.totalExpensesPaise;
      if (total === 0) { showChartEmpty(id, 'No income or expenses recorded for this month.'); return; }
      var canvas = document.getElementById(id);
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: ['Income', 'Expenses'],
          datasets: [{ label: 'Amount', data: [summary.totalIncomePaise, summary.totalExpensesPaise], backgroundColor: [th.positive, th.negative], hoverBackgroundColor: [th.positive, th.negative], borderRadius: 8, borderSkipped: false, maxBarThickness: 96, categoryPercentage: 0.5 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: { legend: { display: false }, tooltip: baseTooltip(th, function (c, v) { return ' ' + c.label + ': ' + U().formatINR(v); }) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.ink2, font: { size: 12, family: 'Poppins', weight: '500' } } }, y: { beginAtZero: true, grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            if (pts[0].index === 0) openDrillModal({ title: 'Income transactions', subtitle: 'Counts toward Total Income · ' + U().monthLabel(ctx.monthKey), txns: summary.income.incomeTxns, kind: 'credit' });
            else openDrillModal({ title: 'Expense transactions', subtitle: 'Counts toward Total Expenses · ' + U().monthLabel(ctx.monthKey), txns: summary.expenseTxns, kind: 'debit' });
          }
        }
      });
    })();

    // 2. Expense distribution doughnut
    (function () {
      var id = 'chart-expense-dist';
      var buckets = summary.expenseDistribution;
      if (!buckets.length) { showChartEmpty(id, 'No expenses recorded for this month.'); return; }
      var canvas = document.getElementById(id);
      charts[id] = new Chart(canvas, {
        type: 'doughnut',
        data: { labels: buckets.map(bName), datasets: [{ data: buckets.map(function (b) { return b.totalPaise; }), backgroundColor: buckets.map(function (b) { return b.color; }), borderColor: th.surface, borderWidth: 2, hoverOffset: 6 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 }, cutout: '62%',
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th, function (c, v) { var b = buckets[c.dataIndex]; return ' ' + bName(b) + ': ' + U().formatINR(v) + ' (' + b.pct.toFixed(1) + '%)'; }) },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            var b = buckets[pts[0].index];
            if (!b) return;
            openDrillModal({ title: bName(b), subtitle: U().formatINR(b.totalPaise) + ' · ' + b.count + ' transaction' + (b.count === 1 ? '' : 's') + ' · ' + (b.pending ? 'still pending' : b.pct.toFixed(1) + '% of Total Expenses'), txns: b.txns, kind: 'debit', filterPatch: b.pending ? { category: '__pending__', direction: 'debit' } : { category: b.categoryId, direction: 'debit' } });
          }
        }
      });
    })();

    // 3. Monthly cash flow line
    (function () {
      var id = 'chart-cashflow';
      var ms = trends.months;
      if (!ms.length) { showChartEmpty(id, 'No months imported yet.'); return; }
      var canvas = document.getElementById(id);
      charts[id] = new Chart(canvas, {
        type: 'line',
        data: {
          labels: ms.map(function (m) { return m.shortLabel; }),
          datasets: [
            { label: 'Credits', data: ms.map(function (m) { return m.creditsPaise; }), borderColor: th.positive, backgroundColor: th.positive, tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, fill: false },
            { label: 'Debits', data: ms.map(function (m) { return m.debitsPaise; }), borderColor: th.negative, backgroundColor: th.negative, tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, fill: false },
            { label: 'Net cash flow', data: ms.map(function (m) { return m.netCashFlowPaise; }), borderColor: th.primary, backgroundColor: th.primary, tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, borderDash: [5, 4], fill: false }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 }, interaction: { mode: 'index', intersect: false },
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 10.5, family: 'Poppins' } } }, y: { grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            var m = ms[pts[0].index];
            if (m) setTimeout(function () { A().openMonth(m.monthKey); }, 0);
          }
        }
      });
    })();

    // 4. Category-wise expenses (horizontal bar)
    (function () {
      var id = 'chart-category';
      var buckets = summary.expenseDistribution;
      if (!buckets.length) { showChartEmpty(id, 'No expenses recorded for this month.'); return; }
      var canvas = document.getElementById(id);
      if (canvas && canvas.parentElement) canvas.parentElement.style.height = Math.max(260, buckets.length * 28 + 44) + 'px';
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: { labels: buckets.map(bName), datasets: [{ label: 'Expenses', data: buckets.map(function (b) { return b.totalPaise; }), backgroundColor: buckets.map(function (b) { return b.color; }), borderRadius: 5, borderSkipped: false, maxBarThickness: 22, categoryPercentage: 0.78 }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: { legend: { display: false }, tooltip: baseTooltip(th, function (c, v) { var b = buckets[c.dataIndex]; return ' ' + bName(b) + ': ' + U().formatINR(v) + ' (' + b.count + ' txn' + (b.count === 1 ? '' : 's') + ')'; }) },
          scales: {
            x: { beginAtZero: true, grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) },
            y: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, color: th.ink2, font: { size: 10.5, family: 'Poppins' }, callback: function (value) { var label = this.getLabelForValue(value); return label.length > 22 ? label.slice(0, 21) + '…' : label; } } }
          },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            var b = buckets[pts[0].index];
            if (!b) return;
            openDrillModal({ title: bName(b), subtitle: U().formatINR(b.totalPaise) + ' · ' + b.count + ' transaction' + (b.count === 1 ? '' : 's') + ' · ' + b.pct.toFixed(1) + '% of Total Expenses', txns: b.txns, kind: 'debit', filterPatch: b.pending ? { category: '__pending__', direction: 'debit' } : { category: b.categoryId, direction: 'debit' } });
          }
        }
      });
    })();

    // 5. Debit vs Credit doughnut
    (function () {
      var id = 'chart-debit-credit';
      var total = summary.totalCreditsPaise + summary.totalDebitsPaise;
      if (total === 0) { showChartEmpty(id, 'No debits or credits recorded for this month.'); return; }
      var canvas = document.getElementById(id);
      var debitTxns = summary.transactions.filter(function (t) { return t.debitPaise > 0; });
      var creditTxns = summary.transactions.filter(function (t) { return t.creditPaise > 0; });
      charts[id] = new Chart(canvas, {
        type: 'doughnut',
        data: { labels: ['Debits', 'Credits'], datasets: [{ data: [summary.totalDebitsPaise, summary.totalCreditsPaise], backgroundColor: [th.negative, th.positive], borderColor: th.surface, borderWidth: 2, hoverOffset: 6 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 }, cutout: '64%',
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th, function (c, v) { return ' ' + c.label + ': ' + U().formatINR(v); }) },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            var isDebit = pts[0].index === 0;
            var dcCount = isDebit ? debitTxns.length : creditTxns.length;
            openDrillModal({ title: isDebit ? 'All debit transactions' : 'All credit transactions', subtitle: U().formatINR(isDebit ? summary.totalDebitsPaise : summary.totalCreditsPaise) + ' · ' + dcCount + ' transaction' + (dcCount === 1 ? '' : 's') + ' · ' + U().monthLabel(ctx.monthKey), txns: isDebit ? debitTxns : creditTxns, kind: isDebit ? 'debit' : 'credit', filterPatch: { direction: isDebit ? 'debit' : 'credit' } });
          }
        }
      });
    })();
  }

  /* ------------------------------ dashboard rendering ------------------------------ */

  function statCard(label, value, help, ico, accent, opts) {
    opts = opts || {};
    return '<div class="stat-card accent-' + accent + '">' +
      '<div class="stat-top"><span class="stat-label">' + esc(label) + '</span><span class="stat-icon">' + icon(ico, 15) + '</span></div>' +
      '<div class="stat-value"' + (opts.smallValue ? ' style="font-size:16px;line-height:1.45"' : '') + '>' + esc(value) + '</div>' +
      '<div class="stat-help">' + esc(help) + '</div></div>';
  }

  function reconBannerHTML(s) {
    var r = s.reconciliation;
    var status = s.reconStatus;
    var ico = status === 'reconciled' ? 'check' : status === 'mismatch' ? 'alert' : 'info';
    var title, detail, side = '';
    if (status === 'reconciled') {
      title = 'Reconciled' + (s.statementCount > 1 ? ' · ' + s.statementCount + ' statements' : '');
      detail = 'Opening ' + U().formatINR(s.openingBalancePaise) + ' + Credits ' + U().formatINR(s.totalCreditsPaise) + ' − Debits ' + U().formatINR(s.totalDebitsPaise) + ' = ' + U().formatINR(s.computedClosingPaise);
    } else if (status === 'mismatch') {
      title = 'Mismatch';
      detail = 'Calculated closing ' + (s.computedClosingPaise === null ? 'not available' : U().formatINR(s.computedClosingPaise)) + ' vs statement ' + (s.closingBalancePaise === null ? 'not available' : U().formatINR(s.closingBalancePaise)) + '. Nothing was adjusted.';
      side = '<span class="recon-diff">Difference ' + esc(U().formatINR(s.differencePaise, { signed: true })) + '</span>';
    } else {
      title = 'Reconciliation unavailable';
      var missingList = r.missing || [];
      var missingText = missingList.length >= 2 ? 'Opening and closing balances are missing.' : missingList[0] === 'opening' ? 'Opening balance is missing.' : missingList[0] === 'closing' ? 'Closing balance is missing.' : 'Balances are missing.';
      detail = missingText + (s.computedClosingPaise !== null ? ' Calculated closing: ' + U().formatINR(s.computedClosingPaise) + '.' : '');
    }
    var extras = '';
    if (status === 'mismatch') {
      var breaks = [];
      var allBreaks = [];
      (r.statements || []).forEach(function (rs) { (rs.chainBreaks || []).forEach(function (b) { allBreaks.push(b); }); });
      if (allBreaks.length) breaks.push('<div class="callout callout-warning" style="padding:8px 10px;font-size:11.5px">' + icon('alert', 14) + '<div><strong>A transaction may be missing, duplicated, or out of order.</strong></div></div>');
      allBreaks.forEach(function (b) {
        breaks.push('<div class="callout callout-warning" style="padding:8px 10px;font-size:11.5px">' + icon('alert', 14) + '<div><strong>Possible break · ' + esc(U().formatDate(b.date)) + '</strong> · ' + esc(b.description) + '<br>Expected ' + esc(U().formatINR(b.expectedBalancePaise)) + ', statement ' + esc(U().formatINR(b.actualBalancePaise)) + ' (difference ' + esc(U().formatINR(b.differencePaise, { signed: true })) + ').</div></div>');
      });
      (r.notes || []).forEach(function (n) { breaks.push('<div class="callout" style="padding:8px 10px;font-size:11.5px">' + icon('info', 14) + '<div>' + esc(n) + '</div></div>'); });
      if (breaks.length) extras = '<div class="recon-breakdown-list">' + breaks.join('') + '</div>';
    } else if (status === 'unavailable') {
      var notes = (r.notes || []).map(function (n) { return '<div class="callout" style="padding:8px 10px;font-size:11.5px">' + icon('info', 14) + '<div>' + esc(n) + '</div></div>'; });
      if (notes.length) extras = '<div class="recon-breakdown-list">' + notes.join('') + '</div>';
    }
    var stmtChips = '';
    if (s.statementCount > 1) {
      stmtChips = '<div class="recon-breakdown-list">' + (r.statements || []).map(function (rs) {
        var cls = rs.status === 'reconciled' ? 'badge-positive' : rs.status === 'mismatch' ? 'badge-negative' : 'badge-warning';
        return '<span class="badge ' + cls + '">' + esc(rs.fileName || 'Statement') + ' · ' + (rs.status === 'reconciled' ? 'Reconciled' : rs.status === 'mismatch' ? 'Mismatch ' + U().formatINR(rs.differencePaise, { signed: true }) : 'Unavailable') + '</span>';
      }).join('') + '</div>';
    }
    var pendingFromSuspects = s.duplicateSuspects && s.duplicateSuspects.length ? '<div class="recon-breakdown-list"><div class="callout callout-warning" style="padding:8px 10px;font-size:11.5px">' + icon('alert', 14) + '<div><strong>' + s.duplicateSuspects.length + ' possible duplicate' + (s.duplicateSuspects.length === 1 ? '' : 's') + '</strong> kept for review.</div></div></div>' : '';
    return '<div class="recon-banner is-' + status + '" role="status"><div class="recon-icon">' + icon(ico, 18) + '</div><div class="recon-text"><div class="recon-title">' + esc(title) + '</div><div class="recon-detail">' + esc(detail) + '</div></div><div class="recon-side">' + side + '</div>' + extras + pendingFromSuspects + stmtChips + '</div>';
  }

  function pendingPanelHTML(s) {
    if (!s.pendingCount) return '';
    var catMap = FL.categoryEngine.categoryMap(A().getState());
    function itemHTML(t) {
      var meta = '<span>' + esc(U().formatDate(t.date)) + '</span>';
      if (t.status === 'uncategorized') meta += '<span class="badge badge-neutral">No suggestion</span>';
      else if (t.suggestedCategoryId && catMap[t.suggestedCategoryId]) {
        var sug = catMap[t.suggestedCategoryId];
        meta += '<span class="pending-suggest" title="Suggestion only — not applied">Suggested: <span class="dot" style="background:' + esc(sug.color) + '"></span>' + esc(sug.name) + '</span>';
      }
      var isDebit = t.debitPaise > 0;
      return '<div class="pending-item' + (t.status === 'needs_review' ? '' : ' uncat') + '">' +
        '<div class="pending-main"><div class="pending-desc">' + esc(t.description) + '</div><div class="pending-meta">' + meta + '</div></div>' +
        '<div class="pending-amount" title="' + (isDebit ? 'Debit' : 'Credit') + '"><div class="amt ' + (isDebit ? 'debit' : 'credit') + '">' + esc((isDebit ? '-' : '+') + U().formatINR(isDebit ? t.debitPaise : t.creditPaise)) + '</div><span class="sr-only">' + (isDebit ? 'Debit' : 'Credit') + '</span></div>' +
        '<div class="pending-actions"><button type="button" class="btn btn-primary btn-sm" data-pending-edit="' + esc(t.id) + '">' + icon('tag', 14) + ' Categorize</button></div></div>';
    }
    var personal = s.pending.personal.map(itemHTML).join('');
    var other = s.pending.other.map(itemHTML).join('');
    return '<div class="card pending-card" id="pending-panel"><div class="card-head"><div class="pending-head-left"><span class="pending-ico">' + icon('alert', 17) + '</span><div><h3>' + s.pendingCount + ' to confirm</h3><p>Pick a category for each — FinLens doesn\'t guess.</p></div></div></div>' +
      (personal ? '<div class="pending-group-label">' + icon('users', 13) + ' Personal transfers · ' + s.pending.personal.length + '</div><div class="pending-list">' + personal + '</div>' : '') +
      (other ? '<div class="pending-group-label">' + icon('info', 13) + ' Uncategorized · ' + s.pending.other.length + '</div><div class="pending-list">' + other + '</div>' : '') +
      '</div>';
  }

  function spotlightHTML(kind, s) {
    var isRent = kind === 'rent';
    var data = isRent ? s.rent : s.tiffin;
    var txns = sortByDateAsc(data.txns);
    var list = txns.length ? '<div class="spotlight-list">' + txns.slice(0, 4).map(function (t) {
      return '<div class="spotlight-item"><div class="spotlight-item-main"><span class="spotlight-item-date">' + esc(U().formatDate(t.date)) + '</span><span class="spotlight-item-desc" title="' + esc(t.description) + '">' + esc(t.description) + '</span></div><span class="spotlight-item-amt">' + esc(U().formatINR(t.debitPaise)) + '</span></div>';
    }).join('') + (txns.length > 4 ? '<div class="spotlight-item"><span class="muted small">+ ' + (txns.length - 4) + ' more payment' + (txns.length - 4 === 1 ? '' : 's') + '</span></div>' : '') + '</div>' : '<div class="spotlight-empty">No ' + (isRent ? 'rent' : 'tiffin') + ' this month.</div>';
    return '<div class="spotlight-card ' + kind + '">' +
      '<div class="spotlight-head"><span class="spotlight-icon">' + icon(isRent ? 'home' : 'utensils', 19) + '</span><div><h3>' + (isRent ? 'Rent' : 'Tiffin') + '</h3></div><span class="badge badge-neutral spotlight-tag">' + data.count + ' payment' + (data.count === 1 ? '' : 's') + '</span></div>' +
      '<div class="spotlight-body"><div><div class="spotlight-total">' + esc(U().formatINR(data.totalPaise)) + '</div></div><div class="spotlight-note">In Total Expenses, not in Other Expenses.</div></div>' + list + '</div>';
  }

  function breakdownHTML(s) {
    if (!s.otherBreakdown.length) return '<div class="empty-state" style="padding:26px 10px"><div class="empty-ico">' + icon('check', 24) + '</div><h3>No other expenses</h3><p>Rent and Tiffin are shown above.</p></div>';
    return '<div class="breakdown-summary"><span class="breakdown-total">' + esc(U().formatINR(s.otherExpensesPaise)) + '</span><span class="breakdown-sub">' + s.otherBreakdown.length + ' categor' + (s.otherBreakdown.length === 1 ? 'y' : 'ies') + '</span></div>' +
      '<div class="breakdown-list">' + s.otherBreakdown.map(function (b, idx) {
        var txns = sortByDateAsc(b.txns);
        return '<div class="breakdown-row" data-breakdown-row="' + idx + '">' +
          '<button type="button" class="breakdown-main" data-breakdown-toggle="' + idx + '" aria-expanded="false" style="--cat:' + esc(b.color) + '">' +
            '<span class="breakdown-dot">' + icon(b.pending ? 'alert' : iconForCategory(b.categoryId), 16) + '</span>' +
            '<span class="breakdown-info"><span class="breakdown-name-line"><span class="breakdown-name">' + esc(b.pending ? 'Pending' : b.name) + '</span><span class="breakdown-amt">' + esc(U().formatINR(b.totalPaise)) + '</span></span>' +
            '<span class="breakdown-meter"><span class="breakdown-bar"><span class="breakdown-bar-fill" style="width:' + Math.max(2, Math.min(100, b.pct)).toFixed(1) + '%;--cat:' + esc(b.color) + '"></span></span><span class="breakdown-pct">' + b.pct.toFixed(1) + '%</span><span class="breakdown-count">' + b.count + ' txn' + (b.count === 1 ? '' : 's') + '</span></span></span>' +
            '<span class="breakdown-chevron">' + icon('chevron-right', 15) + '</span>' +
          '</button>' +
          '<div class="breakdown-txns" hidden>' + txns.map(function (t) {
            return '<div class="breakdown-txn"><span class="breakdown-txn-left"><span class="breakdown-txn-date">' + esc(U().formatDate(t.date)) + '</span><span class="breakdown-txn-desc">' + esc(t.description) + '</span></span><span class="breakdown-txn-amt">' + esc(U().formatINR(t.debitPaise)) + '</span></div>';
          }).join('') + '</div>' +
        '</div>';
      }).join('') + '</div>';
  }

  function incomeHTML(s) {
    var rows = s.income.rows.filter(function (r) {
      if (r.key === '__income_total__' || r.key === '__total_credits__') return true;
      return r.count > 0;
    });
    return '<div class="income-list">' + rows.map(function (r) {
      var cls = r.group === 'subtotal' ? ' subtotal' : r.group === 'total' ? ' total' : '';
      var zero = r.totalPaise === 0 && r.group !== 'subtotal' && r.group !== 'total';
      var dot = r.color ? '<span class="dot" style="background:' + esc(r.color) + '"></span>' : '';
      var count = r.key === '__total_credits__' ? '' : '<span class="count">' + r.count + ' txn' + (r.count === 1 ? '' : 's') + '</span>';
      var label = r.key === 'excluded-credits' ? 'Internal / excluded credits' : r.label;
      return '<div class="income-row' + cls + '"><span class="income-label">' + dot + '<span>' + esc(label) + '</span>' + count + '</span><span class="income-val' + (zero ? ' muted' : '') + '">' + esc(U().formatINR(r.totalPaise)) + '</span></div>';
    }).join('') + '</div>' +
      '<div class="breakdown-note income-note">' + icon('info', 14) + '<span>Only the Total Income group counts as income.</span></div>';
  }

  function renderOnboarding(container) {
    container.innerHTML = '<div class="view-enter"><div class="onboard">' +
      '<h2>See your month at a glance.</h2>' +
      '<p>Upload a PDF, CSV or Excel statement. FinLens extracts every transaction, sorts it, and checks the totals against your statement.</p>' +
      '<div class="onboard-actions"><button type="button" class="btn btn-primary btn-lg" id="onboard-upload">' + icon('upload', 17) + ' Upload a statement</button><button type="button" class="btn btn-secondary btn-lg" id="onboard-sample">' + icon('eye', 17) + ' Try sample data</button></div>' +
      '<div class="onboard-features">' +
        '<div class="onboard-feature">' + icon('file', 18) + '<strong>Exact extraction</strong><p>Every row kept as written.</p></div>' +
        '<div class="onboard-feature">' + icon('users', 18) + '<strong>You confirm transfers</strong><p>Unclear UPI transfers wait for you.</p></div>' +
        '<div class="onboard-feature">' + icon('shield', 18) + '<strong>Checked against your bank</strong><p>Opening + credits − debits must equal closing.</p></div>' +
      '</div>' +
      '<div class="onboard-sample">' + icon('info', 14) + '<span>Optional demo data: Oct–Dec 2025, labelled as sample.</span></div>' +
    '</div></div>';
    var up = container.querySelector('#onboard-upload'); if (up) up.addEventListener('click', function () { A().navigate('upload'); });
    var sm = container.querySelector('#onboard-sample'); if (sm) sm.addEventListener('click', function () { A().loadSampleData(); });
  }

  function renderDashboard(container, ctx) {
    destroyCharts();
    var s = ctx.summary;
    if (!s.hasData) { renderOnboarding(container); return; }
    var pdfDisabled = s.pendingCount > 0;
    var pdfReason = pdfDisabled ? 'Resolve ' + s.pendingCount + ' pending item' + (s.pendingCount === 1 ? '' : 's') + ' to unlock the report.' : 'Download the PDF report for ' + U().monthLabel(ctx.monthKey);
    var readyChip = pdfDisabled
      ? '<span class="ready-chip pending">' + icon('alert', 14) + ' ' + s.pendingCount + ' to confirm</span>'
      : '<span class="ready-chip ok">' + icon('check', 14) + ' Ready for report</span>';
    var acctChips = [];
    var seen = {};
    s.statements.forEach(function (st) {
      var name = st.meta.accountLabel || st.meta.bankName || st.fileName;
      if (name && !seen[name]) { seen[name] = true; acctChips.push('<span class="badge badge-outline">' + icon('file', 12) + ' ' + esc(name) + '</span>'); }
    });
    if (s.isSample) acctChips.unshift('<span class="badge badge-sample">' + icon('sparkles', 12) + ' Sample data</span>');

    var periodLine = 'Period not available';
    if (s.periodFrom && s.periodTo) {
      if (s.periodFrom.slice(0, 7) === s.periodTo.slice(0, 7)) periodLine = s.periodFrom.slice(8, 10) + '–' + U().formatDate(s.periodTo);
      else periodLine = U().formatDate(s.periodFrom) + ' – ' + U().formatDate(s.periodTo);
    }
    var subLine = periodLine + ' · ' + s.txnCount + ' transactions' + (s.statementCount > 1 ? ' · ' + s.statementCount + ' statements' : '');

    var stripItems = '<span class="strip-item" title="Total Expenses − refunds − reimbursements">' + icon('receipt', 14) + ' Net spending <strong class="' + (s.netSpendingPaise < 0 ? 'pos' : '') + '">' + esc(U().formatINR(s.netSpendingPaise, { signed: true })) + '</strong></span>';
    if (s.excludedDebitsPaise || s.excludedCreditsPaise) stripItems += '<span class="strip-item" title="Excluded from income and expenses">' + icon('info', 14) + ' Own-account transfers <strong>' + esc(U().formatINR(s.excludedDebitsPaise)) + ' out · ' + esc(U().formatINR(s.excludedCreditsPaise)) + ' in</strong></span>';
    if (s.duplicateSuspects.length) stripItems += '<span class="strip-item warn">' + icon('alert', 14) + ' ' + s.duplicateSuspects.length + ' possible duplicate' + (s.duplicateSuspects.length === 1 ? '' : 's') + '</span>';
    var statStrip = '<div class="stat-strip">' + stripItems + '</div>';

    var stats = '<div class="stat-grid">' +
      statCard('Opening Balance', s.openingBalancePaise === null ? 'Not available' : U().formatINR(s.openingBalancePaise), s.openingBalancePaise === null ? 'Not in statement' : 'Statement opening', 'wallet', 'neutral', { smallValue: s.openingBalancePaise === null }) +
      statCard('Total Credits', U().formatINR(s.totalCreditsPaise), 'All money in', 'arrow-down', 'positive') +
      statCard('Total Debits', U().formatINR(s.totalDebitsPaise), 'All money out', 'arrow-up', 'negative') +
      statCard('Total Income', U().formatINR(s.totalIncomePaise), 'Excludes refunds & transfers', 'trend-up', 'positive') +
      statCard('Total Refunds', U().formatINR(s.totalRefundsPaise), 'Not income', 'refresh', 'positive') +
      statCard('Total Expenses', U().formatINR(s.totalExpensesPaise), 'Spending, excl. own transfers', 'receipt', 'negative') +
      statCard('Closing Balance', s.closingBalancePaise === null ? 'Not available' : U().formatINR(s.closingBalancePaise), s.closingBalancePaise === null ? 'Not in statement' : 'Statement closing', 'wallet', 'neutral', { smallValue: s.closingBalancePaise === null }) +
      statCard('Net Cash Flow', U().formatINR(s.netCashFlowPaise, { signed: true }), 'Credits − debits', s.netCashFlowPaise >= 0 ? 'trend-up' : 'trend-down', s.netCashFlowPaise >= 0 ? 'positive' : 'negative') +
    '</div>' + statStrip;

    var integrity = s.integrityWarnings.length ? '<div class="callout callout-danger mt-2">' + icon('alert', 17) + '<div><strong>Data checks flagged ' + s.integrityWarnings.length + ' issue' + (s.integrityWarnings.length === 1 ? '' : 's') + '</strong><ul>' + s.integrityWarnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div></div>' : '';

    var monthLabelEsc = esc(U().monthLabel(ctx.monthKey));
    var chartsHTML = '<div class="chart-grid">' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Income vs Expenses</h3></div></div><div class="chart-box"><canvas id="chart-income-expense" role="img" title="Click a bar to view transactions" aria-label="Bar chart comparing total income and total expenses for ' + monthLabelEsc + '"></canvas><div class="chart-empty" id="chart-income-expense-empty" hidden></div></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Expense Distribution</h3><p>Share of spending</p></div></div><div class="chart-box"><canvas id="chart-expense-dist" role="img" title="Click a slice to view transactions" aria-label="Doughnut chart of expense distribution by category"></canvas><div class="chart-empty" id="chart-expense-dist-empty" hidden></div></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Monthly Cash Flow</h3><p>Across imported months</p></div></div><div class="chart-box"><canvas id="chart-cashflow" role="img" title="Click a month to open it" aria-label="Line chart of monthly credits, debits and net cash flow"></canvas><div class="chart-empty" id="chart-cashflow-empty" hidden></div></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Debits vs Credits</h3><p>Money out vs in</p></div></div><div class="chart-box"><canvas id="chart-debit-credit" role="img" title="Click a slice to view transactions" aria-label="Doughnut chart comparing total debits and total credits"></canvas><div class="chart-empty" id="chart-debit-credit-empty" hidden></div></div></div>' +
      '<div class="card chart-card span-2"><div class="card-head"><div><h3>Category-wise Expenses</h3><p>Largest first</p></div></div><div class="chart-box"><canvas id="chart-category" role="img" title="Click a bar to view transactions" aria-label="Horizontal bar chart of expenses by category"></canvas><div class="chart-empty" id="chart-category-empty" hidden></div></div></div>' +
    '</div>';

    var html = '<div class="view-enter">' +
      '<div class="dash-hero"><div><h2>' + esc(U().monthLabel(ctx.monthKey)) + '</h2>' +
        '<div class="dash-sub">' + esc(subLine) + '</div>' +
        '<div class="hero-meta">' + acctChips.join('') + '</div></div>' +
        '<div class="hero-actions">' + readyChip +
          '<span title="' + esc(pdfReason) + '"><button type="button" class="btn btn-primary" id="dash-pdf"' + (pdfDisabled ? ' disabled' : '') + '>' + icon('file', 16) + ' Download PDF</button></span>' +
          '<div class="export-menu-wrap"><button type="button" class="btn btn-secondary" id="export-toggle" aria-haspopup="true" aria-expanded="false">' + icon('download', 16) + ' Export ' + icon('chevron-down', 14) + '</button><div class="export-menu" id="export-menu" role="menu"><button type="button" role="menuitem" id="export-csv">' + icon('file', 15) + ' Transactions (CSV)</button><button type="button" role="menuitem" id="export-xlsx">' + icon('reports', 15) + ' Workbook (Excel)</button></div></div>' +
        '</div></div>' +
      reconBannerHTML(s) + stats + integrity + pendingPanelHTML(s) + chartsHTML +
      '<div class="spotlight-grid">' + spotlightHTML('rent', s) + spotlightHTML('tiffin', s) + '</div>' +
      '<div class="breakdown-layout">' +
        '<div class="card breakdown-card"><div class="card-head"><div><h3>Other Expenses</h3><p>Excludes Rent &amp; Tiffin.</p></div></div><div class="card-body">' + breakdownHTML(s) + '</div></div>' +
        '<div class="card income-card"><div class="card-head"><div><h3>Income &amp; Refunds</h3><p>What counts as income — and what doesn\'t.</p></div></div><div class="card-body">' + incomeHTML(s) + '</div></div>' +
      '</div>' +
      '<div class="card recent-card"><div class="card-head"><div><h3>Recent Transactions</h3><p>Latest 6</p></div><button type="button" class="btn-link" id="recent-view-all">View all ' + icon('chevron-right', 14) + '</button></div>' + FL.transactions.renderRecent(Object.assign({}, ctx, { limit: 6 })) + '</div>' +
      '<div class="section-head"><div><h2>Complete Transaction History</h2><p>All ' + s.txnCount + ' transactions · ' + monthLabelEsc + '</p></div></div>' +
      FL.transactions.renderSection(Object.assign({}, ctx, { tableId: 'dashboard-history', showFilters: true, showActions: true, pageSize: 10, tableLabel: 'Complete transaction history' })) +
      '</div>';

    container.innerHTML = html;

    // Bind dashboard controls
    var pdfBtn = container.querySelector('#dash-pdf');
    if (pdfBtn) pdfBtn.addEventListener('click', function () { A().exportPdf(ctx.monthKey); });
    var toggle = container.querySelector('#export-toggle'), menu = container.querySelector('#export-menu');
    if (toggle && menu) {
      var docClick = function (e) { if (!menu.contains(e.target) && e.target !== toggle) { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', docClick); } };
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = menu.classList.toggle('open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) document.addEventListener('click', docClick);
      });
    }
    var csvBtn = container.querySelector('#export-csv'); if (csvBtn) csvBtn.addEventListener('click', function () { if (menu) menu.classList.remove('open'); A().exportCsv(ctx.monthKey); });
    var xlsxBtn = container.querySelector('#export-xlsx'); if (xlsxBtn) xlsxBtn.addEventListener('click', function () { if (menu) menu.classList.remove('open'); A().exportExcel(ctx.monthKey); });
    container.querySelectorAll('[data-pending-edit]').forEach(function (btn) { btn.addEventListener('click', function () { A().openEditCategoryModal(btn.getAttribute('data-pending-edit')); }); });
    container.querySelectorAll('[data-breakdown-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var row = btn.closest('.breakdown-row');
        var txns = row.querySelector('.breakdown-txns');
        var chev = row.querySelector('.breakdown-chevron');
        var isOpen = !txns.hasAttribute('hidden');
        if (isOpen) { txns.setAttribute('hidden', ''); chev.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
        else { txns.removeAttribute('hidden'); chev.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); }
      });
    });
    var viewAll = container.querySelector('#recent-view-all'); if (viewAll) viewAll.addEventListener('click', function () { A().navigate('transactions'); });
    FL.transactions.bindSection(container, Object.assign({}, ctx, { tableId: 'dashboard-history', showFilters: true, showActions: true, pageSize: 10 }));

    initDashboardCharts(ctx);
  }

  /* ------------------------------ Monthly Reports ------------------------------ */

  function deltaHTML(change, goodWhenUp) {
    if (!change || change.abs === null) return '<span class="muted">—</span>';
    if (change.abs === 0) return '<span class="num muted">No change</span>';
    var up = change.abs > 0;
    var cls = (up === goodWhenUp) ? 'delta-good-up' : 'delta-good-down';
    var arrow = up ? 'trend-up' : 'trend-down';
    var pct = change.pct === null ? '' : ' (' + (change.pct > 0 ? '+' : '') + change.pct.toFixed(1) + '%)';
    return '<span class="num ' + cls + '">' + icon(arrow, 13) + ' ' + esc(U().formatINR(change.abs, { signed: true })) + esc(pct) + '</span>';
  }

  function initReportCharts(ctx, trends) {
    if (typeof Chart === 'undefined') return;
    var th = readTheme();
    var ms = trends.months;
    Chart.defaults.font.family = '"Poppins", "Segoe UI", sans-serif';
    function goMonth(idx) { if (ms[idx]) setTimeout(function () { A().openMonth(ms[idx].monthKey); }, 0); }

    // Income vs Expenses by month
    (function () {
      var id = 'report-income-expense';
      var canvas = document.getElementById(id); if (!canvas) return;
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: ms.map(function (m) { return m.shortLabel; }),
          datasets: [
            { label: 'Income', data: ms.map(function (m) { return m.incomePaise; }), backgroundColor: th.positive, borderRadius: 5, maxBarThickness: 38 },
            { label: 'Expenses', data: ms.map(function (m) { return m.expensesPaise; }), backgroundColor: th.negative, borderRadius: 5, maxBarThickness: 38 },
            { label: 'Refunds', data: ms.map(function (m) { return m.refundsPaise; }), backgroundColor: '#0d9488', borderRadius: 5, maxBarThickness: 38 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 10.5, family: 'Poppins' } } }, y: { beginAtZero: true, grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) { var pts = elements && elements.length ? elements : pointAt(charts[id], evt); if (pts.length) goMonth(pts[0].index); }
        }
      });
    })();

    // Net cash flow by month
    (function () {
      var id = 'report-net';
      var canvas = document.getElementById(id); if (!canvas) return;
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: { labels: ms.map(function (m) { return m.shortLabel; }), datasets: [{ label: 'Net cash flow', data: ms.map(function (m) { return m.netCashFlowPaise; }), backgroundColor: ms.map(function (m) { return m.netCashFlowPaise >= 0 ? th.positive : th.negative; }), borderRadius: 6, maxBarThickness: 56 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: { legend: { display: false }, tooltip: baseTooltip(th, function (c, v) { return ' Net cash flow: ' + U().formatINR(v, { signed: true }); }) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 10.5, family: 'Poppins' } } }, y: { grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) { var pts = elements && elements.length ? elements : pointAt(charts[id], evt); if (pts.length) goMonth(pts[0].index); }
        }
      });
    })();

    // Rent vs Tiffin
    (function () {
      var id = 'report-rent-tiffin';
      var canvas = document.getElementById(id); if (!canvas) return;
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: ms.map(function (m) { return m.shortLabel; }),
          datasets: [
            { label: 'Rent', data: ms.map(function (m) { return m.rentPaise; }), backgroundColor: th.primary, borderRadius: 5, maxBarThickness: 38 },
            { label: 'Tiffin', data: ms.map(function (m) { return m.tiffinPaise; }), backgroundColor: th.amber, borderRadius: 5, maxBarThickness: 38 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 10.5, family: 'Poppins' } } }, y: { beginAtZero: true, grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) { var pts = elements && elements.length ? elements : pointAt(charts[id], evt); if (pts.length) goMonth(pts[0].index); }
        }
      });
    })();

    // Category-wise spending trends (stacked)
    (function () {
      var id = 'report-category-trends';
      var cats = trends.categories;
      if (!cats.length) { showChartEmpty(id, 'No categorized expenses across these months yet.'); return; }
      var canvas = document.getElementById(id); if (!canvas) return;
      charts[id] = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: ms.map(function (m) { return m.shortLabel; }),
          datasets: cats.map(function (c) {
            return { label: c.pending ? 'Pending' : c.name, data: ms.map(function (m) { return c.totals[m.monthKey] || 0; }), backgroundColor: c.color, borderRadius: 2, stack: 'expenses', maxBarThickness: 64 };
          })
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
          plugins: {
            legend: { display: true, position: 'bottom', labels: { color: th.ink2, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 10, font: { size: 10.2, family: 'Poppins' } } },
            tooltip: baseTooltip(th, function (c, v) { return ' ' + c.dataset.label + ': ' + U().formatINR(v); })
          },
          scales: { x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 10.5, family: 'Poppins' } } }, y: { stacked: true, beginAtZero: true, grid: { color: th.grid }, border: { display: false }, ticks: axisTick(th) } },
          onClick: function (evt, elements) {
            var pts = elements && elements.length ? elements : pointAt(charts[id], evt);
            if (!pts.length) return;
            var pt = pts[0];
            var cat = cats[pt.datasetIndex]; var m = ms[pt.index];
            if (!cat || !m) return;
            var monthSummary = trends.monthSummaries[pt.index];
            var bucket = monthSummary.expenseDistribution.find(function (b) { return b.categoryId === cat.id; });
            if (!bucket) return;
            openDrillModal({ title: (cat.pending ? 'Pending' : cat.name) + ' · ' + m.label, subtitle: U().formatINR(bucket.totalPaise) + ' · ' + bucket.count + ' transaction' + (bucket.count === 1 ? '' : 's') + ' · ' + bucket.pct.toFixed(1) + '% of Total Expenses', txns: bucket.txns, kind: 'debit', filterPatch: null });
          }
        }
      });
    })();
  }

  function renderReports(container, ctx) {
    destroyCharts();
    var state = ctx.state;
    var trends = FL.calculations.computeMonthlyTrends(state);
    if (!trends.months.length) {
      container.innerHTML = '<div class="view-enter"><div class="page-head"><div><h2>Monthly Reports</h2><p>Income, spending and savings by month.</p></div></div><div class="card empty-state"><div class="empty-ico">' + icon('reports', 24) + '</div><h3>No months to compare yet</h3><p>Import a statement to start tracking months.</p><div class="empty-actions"><button type="button" class="btn btn-primary" data-go="upload">' + icon('upload', 16) + ' Upload statement</button><button type="button" class="btn btn-secondary" data-go="dashboard">' + icon('dashboard', 16) + ' Go to dashboard</button></div></div></div>';
      container.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { A().navigate(b.getAttribute('data-go')); }); });
      return;
    }
    var ms = trends.months;
    var n = ms.length;
    var totalExp = 0, totalNet = 0, totalRent = 0, totalTiffin = 0;
    ms.forEach(function (m) { totalExp += m.expensesPaise; totalNet += m.netCashFlowPaise; totalRent += m.rentPaise; totalTiffin += m.tiffinPaise; });
    var avgExp = Math.round(totalExp / n), avgNet = Math.round(totalNet / n);
    var newestFirst = ms.slice().reverse();
    var oneMonth = n === 1;

    var kpis = '<div class="kpi-strip">' +
      '<div class="kpi-card"><div class="kpi-label">Months tracked</div><div class="kpi-value">' + n + '</div><div class="kpi-note">' + esc(ms[0].shortLabel) + ' – ' + esc(ms[n - 1].shortLabel) + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Average monthly expenses</div><div class="kpi-value">' + esc(U().formatINR(avgExp)) + '</div><div class="kpi-note">Per month</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Average net cash flow</div><div class="kpi-value ' + (avgNet >= 0 ? 'savings-pos' : 'savings-neg') + '">' + esc(U().formatINR(avgNet, { signed: true })) + '</div><div class="kpi-note">Credits − debits</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Rent + Tiffin paid</div><div class="kpi-value">' + esc(U().formatINR(totalRent + totalTiffin)) + '</div><div class="kpi-note">Rent ' + esc(U().formatINR(totalRent)) + ' · Tiffin ' + esc(U().formatINR(totalTiffin)) + '</div></div>' +
    '</div>';

    var chartsHTML = '<div class="report-chart-grid">' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Income vs Expenses</h3><p>Income, expenses and refunds by month.</p></div></div><div class="chart-box"><canvas id="report-income-expense" role="img" title="Click a month to open it" aria-label="Bar chart comparing monthly income, expenses and refunds"></canvas></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Net Cash Flow</h3><p>Credits − debits per month.</p></div></div><div class="chart-box"><canvas id="report-net" role="img" title="Click a month to open it" aria-label="Bar chart of monthly net cash flow"></canvas></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>Rent vs Tiffin</h3><p>Monthly totals.</p></div></div><div class="chart-box"><canvas id="report-rent-tiffin" role="img" title="Click a month to open it" aria-label="Bar chart comparing rent and tiffin across months"></canvas></div></div>' +
      '<div class="card chart-card"><div class="card-head"><div><h3>At a Glance</h3></div></div><div class="card-body" style="padding-top:12px">' +
        (oneMonth ? '<div class="callout callout-info">' + icon('info', 16) + '<div><strong>Add a second month to unlock comparisons.</strong></div></div>' : '<div class="income-list">' + newestFirst.map(function (m) { return '<div class="income-row"><span class="income-label"><span class="dot" style="background:' + (m.savingsPaise >= 0 ? 'var(--positive-bright)' : 'var(--negative-bright)') + '"></span><span>' + esc(m.label) + '</span></span><span class="income-val"><span class="muted small" style="margin-right:10px">Net</span><span class="' + (m.netCashFlowPaise >= 0 ? 'savings-pos' : 'savings-neg') + '">' + esc(U().formatINR(m.netCashFlowPaise, { signed: true })) + '</span></span></div>'; }).join('') + '</div>') +
      '</div></div>' +
      '<div class="card chart-card span-2"><div class="card-head"><div><h3>Spending by Category</h3><p>Stacked monthly totals. Click a segment for details.</p></div></div><div class="chart-box" style="height:330px"><canvas id="report-category-trends" role="img" title="Click a segment for details" aria-label="Stacked bar chart of category spending by month"></canvas><div class="chart-empty" id="report-category-trends-empty" hidden></div></div></div>' +
    '</div>';

    var compareRows = newestFirst.map(function (m) {
      return '<tr><td class="month-cell"><button type="button" class="month-link" data-open-month="' + esc(m.monthKey) + '">' + esc(m.label) + '</button>' + (m.isSample ? ' <span class="badge badge-sample">Sample</span>' : '') + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.incomePaise)) + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.expensesPaise)) + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.refundsPaise)) + '</td>' +
        '<td class="text-right num ' + (m.netCashFlowPaise >= 0 ? 'savings-pos' : 'savings-neg') + '" style="font-weight:600">' + esc(U().formatINR(m.netCashFlowPaise, { signed: true })) + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.rentPaise)) + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.tiffinPaise)) + '</td>' +
        '<td class="text-right num">' + esc(U().formatINR(m.otherExpensesPaise)) + '</td>' +
        '<td class="text-right">' + deltaHTML(m.expenseChange, false) + '</td>' +
        '<td class="text-right">' + deltaHTML(m.netChange, true) + '</td></tr>';
    }).join('');

    var trendTable = '<div class="card report-table-wrap"><div class="card-head"><div><h3>Spending by Category</h3><p>Spending per category, by month.</p></div><span class="badge badge-neutral">' + trends.categories.length + ' categories</span></div><div class="table-wrap" style="margin-top:12px"><table class="data-table trend-table"><thead><tr><th>Category</th>' + ms.map(function (m) { return '<th>' + esc(m.shortLabel) + '</th>'; }).join('') + '<th>Total</th></tr></thead><tbody>' +
      (trends.categories.length ? trends.categories.map(function (c) {
        return '<tr><td><span class="cat-badge"><span class="dot" style="background:' + esc(c.color) + '"></span><span class="cat-badge-text">' + esc(c.pending ? 'Pending' : c.name) + '</span></span></td>' + ms.map(function (m) { var v = c.totals[m.monthKey] || 0; return '<td class="num' + (v === 0 ? ' zero' : '') + '">' + (v === 0 ? '—' : esc(U().formatINR(v))) + '</td>'; }).join('') + '<td class="num" style="font-weight:600">' + esc(U().formatINR(c.totalPaise)) + '</td></tr>';
      }).join('') : '<tr><td colspan="' + (ms.length + 2) + '"><div class="table-empty">No categorized expenses yet.</div></td></tr>') +
      '</tbody><tfoot><tr><td>Total Expenses</td>' + ms.map(function (m) { return '<td class="num">' + esc(U().formatINR(m.expensesPaise)) + '</td>'; }).join('') + '<td class="num">' + esc(U().formatINR(totalExp)) + '</td></tr></tfoot></table></div></div>';

    container.innerHTML = '<div class="view-enter">' +
      '<div class="page-head"><div><h2>Monthly Reports</h2><p>Income, spending and savings by month.</p></div><div class="page-actions"><button type="button" class="btn btn-secondary btn-sm" id="reports-upload">' + icon('upload', 15) + ' Add month</button></div></div>' +
      kpis + chartsHTML +
      '<div class="card report-table-wrap"><div class="card-head"><div><h3>Month-over-Month Comparison</h3><p>Change vs the previous month. “—” means no prior month.</p></div></div><div class="table-wrap" style="margin-top:12px"><table class="data-table report-table"><thead><tr><th>Month</th><th class="text-right">Income</th><th class="text-right">Expenses</th><th class="text-right">Refunds</th><th class="text-right">Net Cash Flow</th><th class="text-right">Rent</th><th class="text-right">Tiffin</th><th class="text-right">Other Expenses</th><th class="text-right">MoM Expense Change</th><th class="text-right">MoM Net Cash Flow Change</th></tr></thead><tbody>' + compareRows + '</tbody></table></div></div>' +
      trendTable +
      (oneMonth ? '<div class="callout callout-info report-note">' + icon('info', 16) + '<div><strong>Add a second month to unlock comparisons.</strong></div></div>' : '') +
      '</div>';

    container.querySelector('#reports-upload').addEventListener('click', function () { A().navigate('upload'); });
    container.querySelectorAll('[data-open-month]').forEach(function (btn) { btn.addEventListener('click', function () { A().openMonth(btn.getAttribute('data-open-month')); }); });
    initReportCharts(ctx, trends);
  }

  FL.dashboard = { renderDashboard: renderDashboard, renderReports: renderReports, destroyCharts: destroyCharts, openDrillModal: openDrillModal };
})(typeof window !== 'undefined' ? window : globalThis);
