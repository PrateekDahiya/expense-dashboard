/* FinLens — shared transaction table (filters, sort, pagination, edit) and Transactions view */
(function (root) {
  'use strict';
  var FL = root.FinLens = root.FinLens || {};
  var filtersByTable = {};

  function A() { return FL.app; }
  function U() { return FL.utils; }
  function icon(name, size, cls) { return A().icon(name, size, cls); }
  function esc(v) { return U().escapeHtml(v); }

  function defaultFilters() {
    return { search: '', category: 'all', direction: 'all', status: 'all', from: '', to: '', sort: 'date_desc', page: 1 };
  }
  function getFilters(tableId) {
    if (!filtersByTable[tableId]) filtersByTable[tableId] = defaultFilters();
    return filtersByTable[tableId];
  }
  function resetFilters(tableId) { filtersByTable[tableId] = defaultFilters(); }
  function resetAll() { filtersByTable = {}; }
  function setFilters(tableId, patch) {
    var f = Object.assign(defaultFilters(), getFilters(tableId), patch || {});
    f.page = 1;
    filtersByTable[tableId] = f;
  }

  function isPending(t, catMap) {
    if (t.status !== 'categorized' || !t.categoryId) return true;
    var c = catMap[t.categoryId];
    return !c || c.system;
  }

  function sourceOf(t) { return t.categorySource || t.source || 'builtin'; }

  function filteredTransactions(ctx, f) {
    var cats = FL.categoryEngine.getCategories(ctx.state);
    var catMap = {};
    cats.forEach(function (c) { catMap[c.id] = c; });
    var q = f.search.trim().toLowerCase();
    var list = (ctx.summary.transactions || []).filter(function (t) {
      if (q && String(t.description || '').toLowerCase().indexOf(q) === -1) return false;
      if (f.direction === 'debit' && !(t.debitPaise > 0)) return false;
      if (f.direction === 'credit' && !(t.creditPaise > 0)) return false;
      if (f.from && t.date < f.from) return false;
      if (f.to && t.date > f.to) return false;
      var pending = isPending(t, catMap);
      if (f.category === '__pending__') { if (!pending) return false; }
      else if (f.category !== 'all') { if (pending || t.categoryId !== f.category) return false; }
      if (f.status !== 'all') {
        if (f.status === 'pending') { if (!pending) return false; }
        else if (f.status === 'needs_review') { if (pending && t.status === 'needs_review') { /* ok */ } else return false; }
        else if (f.status === 'uncategorized') { if (!(pending && t.status !== 'needs_review')) return false; }
        else if (f.status === 'auto') { if (pending || sourceOf(t) !== 'builtin') return false; }
        else if (f.status === 'rule') { if (pending || sourceOf(t) !== 'rule') return false; }
        else if (f.status === 'user') { if (pending || sourceOf(t) !== 'user') return false; }
      }
      return true;
    });
    var dir = f.sort;
    list = list.map(function (t, i) { return { t: t, i: i }; });
    function amountOf(t) { return (t.debitPaise || 0) + (t.creditPaise || 0); }
    list.sort(function (a, b) {
      var r = 0;
      if (dir === 'date_asc') r = String(a.t.date).localeCompare(String(b.t.date)) || a.i - b.i;
      else if (dir === 'date_desc') r = String(b.t.date).localeCompare(String(a.t.date)) || b.i - a.i;
      else if (dir === 'amount_desc') r = amountOf(b.t) - amountOf(a.t) || a.i - b.i;
      else if (dir === 'amount_asc') r = amountOf(a.t) - amountOf(b.t) || a.i - b.i;
      else if (dir === 'balance_desc') r = (b.t.balancePaise === null ? -Infinity : b.t.balancePaise) - (a.t.balancePaise === null ? -Infinity : a.t.balancePaise) || a.i - b.i;
      else if (dir === 'balance_asc') r = (a.t.balancePaise === null ? Infinity : a.t.balancePaise) - (b.t.balancePaise === null ? Infinity : b.t.balancePaise) || a.i - b.i;
      return r;
    });
    return { list: list.map(function (x) { return x.t; }), catMap: catMap };
  }

  function categoryOptions(selected) {
    var cats = FL.categoryEngine.getCategories(A().getState()).filter(function (c) { return !c.system; }).sort(function (a, b) { return (a.order || 500) - (b.order || 500) || a.name.localeCompare(b.name); });
    var groups = { expense: { label: 'Expenses', items: [] }, credit: { label: 'Income & credits', items: [] }, excluded: { label: 'Excluded from income/expense', items: [] } };
    cats.forEach(function (c) {
      if (c.kind === 'expense') groups.expense.items.push(c);
      else if (c.kind === 'excluded') groups.excluded.items.push(c);
      else groups.credit.items.push(c);
    });
    var html = '<option value="all"' + (selected === 'all' ? ' selected' : '') + '>All categories</option>';
    html += '<option value="__pending__"' + (selected === '__pending__' ? ' selected' : '') + '>Pending / uncategorized</option>';
    Object.keys(groups).forEach(function (k) {
      if (!groups[k].items.length) return;
      html += '<optgroup label="' + esc(groups[k].label) + '">';
      groups[k].items.forEach(function (c) { html += '<option value="' + esc(c.id) + '"' + (selected === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; });
      html += '</optgroup>';
    });
    return html;
  }

  function statusOptions(selected) {
    var opts = [['all', 'All statuses'], ['auto', 'Auto'], ['rule', 'By rule'], ['user', 'Confirmed'], ['pending', 'All pending'], ['needs_review', 'Needs review'], ['uncategorized', 'Uncategorized']];
    return opts.map(function (o) { return '<option value="' + o[0] + '"' + (selected === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  }

  function sortOptions(selected) {
    var opts = [['date_desc', 'Newest first'], ['date_asc', 'Oldest first'], ['amount_desc', 'Amount: high to low'], ['amount_asc', 'Amount: low to high'], ['balance_desc', 'Balance: high to low'], ['balance_asc', 'Balance: low to high']];
    return opts.map(function (o) { return '<option value="' + o[0] + '"' + (selected === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  }

  function hasActiveFilters(f) {
    return !!(f.search || f.category !== 'all' || f.direction !== 'all' || f.status !== 'all' || f.from || f.to || f.sort !== 'date_desc');
  }

  function chipsHTML(f, cats) {
    var chips = [];
    function add(key, label) { chips.push('<button type="button" class="filter-chip" data-clear-filter="' + key + '" title="Remove filter">' + esc(label) + ' ' + icon('x', 11) + '</button>'); }
    if (f.search) add('search', 'Search: "' + f.search + '"');
    if (f.category !== 'all') add('category', 'Category: ' + (f.category === '__pending__' ? 'Pending / uncategorized' : (cats[f.category] ? cats[f.category].name : f.category)));
    if (f.direction !== 'all') add('direction', f.direction === 'debit' ? 'Debits' : 'Credits');
    if (f.status !== 'all') add('status', ({ auto: 'Auto', rule: 'By rule', user: 'Confirmed', pending: 'Pending', needs_review: 'Needs review', uncategorized: 'Uncategorized' }[f.status] || f.status));
    if (f.from) add('from', 'From ' + U().formatDate(f.from));
    if (f.to) add('to', 'To ' + U().formatDate(f.to));
    if (f.sort !== 'date_desc') add('sort', 'Custom sort');
    return chips.length ? '<div class="active-filter-chips">' + chips.join('') + '</div>' : '';
  }

  function rowHTML(t, ctx, catMap, showActions) {
    var cat = t.categoryId ? catMap[t.categoryId] : null;
    var pending = isPending(t, catMap);
    var rowClass = pending ? (t.status === 'needs_review' ? 'row-pending' : 'row-uncat') : '';
    var badges = '';
    if (t.isSample) badges += '<span class="badge badge-sample">Sample</span>';
    if (t.duplicateSuspect) badges += '<span class="badge badge-warning">' + icon('alert', 12) + ' Possible duplicate</span>';
    if (t.reference) badges += '<span class="muted small">Ref ' + esc(t.reference) + '</span>';
    var catHTML;
    if (!pending && cat) {
      var src = sourceOf(t);
      var srcLabel = src === 'user' ? 'Confirmed' : src === 'rule' ? 'Rule' : 'Auto';
      catHTML = '<span class="cat-badge"><span class="dot" style="background:' + esc(cat.color) + '"></span><span class="cat-badge-text">' + esc(cat.name) + '</span></span> <span class="source-tag ' + (src === 'builtin' ? 'auto' : esc(src)) + '">' + srcLabel + '</span>';
    } else if (t.status === 'needs_review') {
      var sug = t.suggestedCategoryId ? catMap[t.suggestedCategoryId] : null;
      catHTML = '<span class="badge badge-warning">' + icon('alert', 12) + ' Needs review</span>' + (sug ? '<div class="small muted" style="margin-top:4px">Suggested: ' + esc(sug.name) + '</div>' : '');
    } else {
      catHTML = '<span class="badge badge-negative">' + icon('alert', 12) + ' Uncategorized</span>';
    }
    var actionHTML = '';
    if (showActions) {
      actionHTML = '<td class="text-right">' + (pending
        ? '<button type="button" class="btn btn-soft btn-sm" data-action="edit-txn" data-id="' + esc(t.id) + '">Categorize</button>'
        : '<button type="button" class="icon-btn icon-btn-sm" data-action="edit-txn" data-id="' + esc(t.id) + '" title="Edit category" aria-label="Edit category">' + icon('edit', 15) + '</button>') + '</td>';
    }
    return '<tr class="' + rowClass + '" data-txn-id="' + esc(t.id) + '">' +
      '<td class="nowrap">' + esc(U().formatDate(t.date)) + '</td>' +
      '<td class="desc-cell"><div class="desc-text">' + esc(t.description) + '</div>' + (badges ? '<div class="desc-meta">' + badges + '</div>' : '') + '</td>' +
      '<td class="text-right amount ' + (t.debitPaise > 0 ? 'debit' : 'zero') + '">' + (t.debitPaise > 0 ? esc(U().formatINR(t.debitPaise)) : '—') + '</td>' +
      '<td class="text-right amount ' + (t.creditPaise > 0 ? 'credit' : 'zero') + '">' + (t.creditPaise > 0 ? esc(U().formatINR(t.creditPaise)) : '—') + '</td>' +
      '<td class="category-cell">' + catHTML + '</td>' +
      '<td class="text-right amount nowrap">' + (t.balancePaise === null || t.balancePaise === undefined ? '—' : esc(U().formatINR(t.balancePaise))) + '</td>' +
      actionHTML +
      '</tr>';
  }

  function renderSection(ctx) {
    var f = getFilters(ctx.tableId);
    var res = filteredTransactions(ctx, f);
    var all = res.list;
    var total = all.length;
    var pageSize = ctx.pageSize || (ctx.tableId === 'transactions' ? 50 : 10);
    var totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (f.page > totalPages) f.page = totalPages;
    if (f.page < 1) f.page = 1;
    var start = (f.page - 1) * pageSize;
    var pageItems = ctx.limit ? all.slice(0, ctx.limit) : all.slice(start, start + pageSize);
    var showPager = !ctx.limit && totalPages > 1;
    var showCats = ctx.showFilters !== false;
    var showActions = ctx.showActions !== false;
    var cols = 6 + (showActions ? 1 : 0);

    var toolbar = '';
    if (showCats) {
      toolbar = '<div class="toolbar-card card">' +
        '<div class="toolbar-row">' +
          '<div class="search-input-wrap">' + icon('search', 16) + '<input type="search" class="input" id="' + ctx.tableId + '-search" placeholder="Search transactions" value="' + esc(f.search) + '" aria-label="Search transactions"></div>' +
          '<select class="select" id="' + ctx.tableId + '-category" aria-label="Filter by category" style="flex:0 1 190px">' + categoryOptions(f.category) + '</select>' +
          '<div class="segmented" role="group" aria-label="Filter by direction">' +
            ['all', 'debit', 'credit'].map(function (d) { return '<button type="button" data-filter-direction="' + d + '" class="' + (f.direction === d ? 'active' : '') + '">' + (d === 'all' ? 'All' : d === 'debit' ? 'Debit' : 'Credit') + '</button>'; }).join('') +
          '</div>' +
          '<select class="select" id="' + ctx.tableId + '-status" aria-label="Filter by status" style="flex:0 1 170px">' + statusOptions(f.status) + '</select>' +
        '</div>' +
        '<div class="toolbar-row">' +
          '<label class="field-inline">From <input type="date" class="input" id="' + ctx.tableId + '-from" value="' + esc(f.from) + '" aria-label="From date"></label>' +
          '<label class="field-inline">To <input type="date" class="input" id="' + ctx.tableId + '-to" value="' + esc(f.to) + '" aria-label="To date"></label>' +
          '<select class="select" id="' + ctx.tableId + '-sort" aria-label="Sort transactions" style="flex:0 1 190px">' + sortOptions(f.sort) + '</select>' +
          (hasActiveFilters(f) ? '<button type="button" class="btn btn-ghost btn-sm" data-clear-all>' + icon('refresh', 15) + ' Clear filters</button>' : '') +
        '</div>' +
      '</div>';
    }

    var meta = '<div class="toolbar-meta"><span>Showing <strong>' + pageItems.length + '</strong> of <strong>' + (ctx.limit ? Math.min(ctx.summary.txnCount, total) : total) + '</strong></span>' + chipsHTML(f, res.catMap) + '</div>';

    var body = pageItems.length
      ? pageItems.map(function (t) { return rowHTML(t, ctx, res.catMap, showActions); }).join('')
      : '<tr><td colspan="' + cols + '"><div class="table-empty">' + (ctx.summary.txnCount ? 'No transactions match.' : 'No transactions in this month yet.') + '</div></td></tr>';

    var pager = '';
    if (showPager) {
      pager = '<div class="table-foot"><span>Showing ' + (start + 1) + '–' + Math.min(start + pageSize, total) + ' of ' + total + ' · Page ' + f.page + ' of ' + totalPages + '</span><div class="pagination"><button type="button" class="btn btn-secondary btn-sm" data-page="prev"' + (f.page <= 1 ? ' disabled' : '') + '>Prev</button><button type="button" class="btn btn-secondary btn-sm" data-page="next"' + (f.page >= totalPages ? ' disabled' : '') + '>Next</button></div></div>';
    } else if (!ctx.limit && total > 0) {
      pager = '<div class="table-foot"><span>' + total + ' transaction' + (total === 1 ? '' : 's') + '</span></div>';
    }

    return '<div id="' + ctx.tableId + '-section" data-table-section="' + ctx.tableId + '">' + toolbar + meta +
      '<div class="card table-card"><div class="table-wrap"><table class="data-table" aria-label="' + esc(ctx.tableLabel || 'Transactions') + '">' +
      '<thead><tr><th>Date</th><th>Description</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th>Category</th><th class="text-right">Balance</th>' + (showActions ? '<th class="text-right"><span class="sr-only">Actions</span></th>' : '') + '</tr></thead>' +
      '<tbody>' + body + '</tbody></table></div>' + pager + '</div></div>';
  }

  function attach(section, ctx) {
    if (!section) return;
    var f = getFilters(ctx.tableId);
    function refresh(focusSearch) {
      var sel = null;
      if (focusSearch) { var inp = section.querySelector('#' + ctx.tableId + '-search'); if (inp) sel = [inp.selectionStart, inp.selectionEnd]; }
      var html = renderSection(ctx);
      var tmp = document.createElement('div'); tmp.innerHTML = html;
      var fresh = tmp.firstElementChild;
      section.replaceWith(fresh);
      attach(fresh, ctx);
      if (focusSearch) {
        var ni = fresh.querySelector('#' + ctx.tableId + '-search');
        if (ni) { ni.focus(); try { ni.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
      }
    }
    var search = section.querySelector('#' + ctx.tableId + '-search');
    if (search) search.addEventListener('input', function () { f.search = search.value; f.page = 1; refresh(true); });
    function bindChange(id, key) {
      var el = section.querySelector('#' + ctx.tableId + '-' + id);
      if (el) el.addEventListener('change', function () { f[key] = el.value; f.page = 1; refresh(false); });
    }
    bindChange('category', 'category'); bindChange('status', 'status'); bindChange('sort', 'sort'); bindChange('from', 'from'); bindChange('to', 'to');
    section.querySelectorAll('[data-filter-direction]').forEach(function (btn) {
      btn.addEventListener('click', function () { f.direction = btn.getAttribute('data-filter-direction'); f.page = 1; refresh(false); });
    });
    var clearAll = section.querySelector('[data-clear-all]');
    if (clearAll) clearAll.addEventListener('click', function () { filtersByTable[ctx.tableId] = defaultFilters(); refresh(false); });
    section.querySelectorAll('[data-clear-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-clear-filter');
        if (key === 'sort') f.sort = 'date_desc'; else if (key === 'direction') f.direction = 'all'; else if (key === 'category') f.category = 'all'; else if (key === 'status') f.status = 'all'; else f[key] = '';
        f.page = 1; refresh(false);
      });
    });
    section.querySelectorAll('[data-page]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        f.page += btn.getAttribute('data-page') === 'next' ? 1 : -1;
        refresh(false);
        var fresh = document.querySelector('#' + ctx.tableId + '-section'); if (fresh) fresh.scrollIntoView({ block: 'nearest' });
      });
    });
    section.querySelectorAll('[data-action="edit-txn"]').forEach(function (btn) {
      btn.addEventListener('click', function () { A().openEditCategoryModal(btn.getAttribute('data-id')); });
    });
  }

  function bindSection(root, ctx) {
    var section = root.querySelector('#' + ctx.tableId + '-section');
    attach(section, ctx);
  }

  function renderRecent(ctx) {
    var f = defaultFilters();
    f.sort = 'date_desc';
    var res = filteredTransactions(ctx, f);
    var items = res.list.slice(0, ctx.limit || 6);
    if (!items.length) return '<div class="table-empty">No transactions yet.</div>';
    return '<div class="mini-txn-list">' + items.map(function (t) {
      var cat = t.categoryId ? res.catMap[t.categoryId] : null;
      var pending = isPending(t, res.catMap);
      var color = pending ? '#f59e0b' : (cat ? cat.color : '#94a3b8');
      var ico = pending ? 'alert' : (t.creditPaise > 0 ? 'arrow-down' : 'arrow-up');
      var meta = pending
        ? (t.status === 'needs_review' ? 'Needs review' + (t.suggestedCategoryId && res.catMap[t.suggestedCategoryId] ? ' · suggested ' + esc(res.catMap[t.suggestedCategoryId].name) : '') : 'Uncategorized')
        : esc(cat ? cat.name : '') + (t.isSample ? ' · Sample' : '');
      var amt = t.debitPaise > 0 ? '-' + U().formatINR(t.debitPaise) : '+' + U().formatINR(t.creditPaise);
      return '<div class="mini-txn">' +
        '<span class="mini-txn-ico" style="--cat:' + esc(color) + '">' + icon(ico, 16) + '</span>' +
        '<div class="mini-txn-main"><div class="mini-txn-desc" title="' + esc(t.description) + '">' + esc(t.description) + '</div><div class="mini-txn-meta"><span>' + esc(U().formatDate(t.date)) + '</span><span>·</span><span>' + meta + '</span></div></div>' +
        '<div class="mini-txn-amt ' + (t.debitPaise > 0 ? 'debit' : 'credit') + '">' + esc(amt) + '</div></div>';
    }).join('') + '</div>';
  }

  function renderView(container, ctx) {
    if (!ctx.summary.hasData) {
      container.innerHTML = '<div class="page-head"><div><h2>Transactions</h2></div></div>' +
        '<div class="card empty-state"><div class="empty-ico">' + icon('transactions', 24) + '</div><h3>No transactions for this month</h3><p>Upload a statement or switch months from the top bar.</p><div class="empty-actions"><button type="button" class="btn btn-primary" data-go="upload">' + icon('upload', 16) + ' Upload statement</button></div></div>';
      var go = container.querySelector('[data-go="upload"]'); if (go) go.addEventListener('click', function () { A().navigate('upload'); });
      return;
    }
    var pendingText = ctx.summary.pendingCount > 0 ? ' · <span class="warn">' + ctx.summary.pendingCount + ' pending</span>' : '';
    container.innerHTML = '<div class="view-enter">' +
      '<div class="page-head"><div><h2>Transactions</h2><p>' + esc(U().monthLabel(ctx.monthKey)) + ' · ' + ctx.summary.txnCount + ' transactions' + pendingText + '</p></div>' +
      '<div class="page-actions"><button type="button" class="btn btn-secondary btn-sm" id="tx-export-csv">' + icon('download', 15) + ' Export CSV</button><button type="button" class="btn btn-secondary btn-sm" id="tx-export-xlsx">' + icon('download', 15) + ' Export Excel</button></div></div>' +
      renderSection(Object.assign({}, ctx, { tableId: 'transactions', showFilters: true, showActions: true, showExport: false, tableLabel: 'All transactions' })) +
      '</div>';
    bindSection(container, Object.assign({}, ctx, { tableId: 'transactions', showFilters: true, showActions: true }));
    var csv = container.querySelector('#tx-export-csv'); if (csv) csv.addEventListener('click', function () { A().exportCsv(ctx.monthKey); });
    var xlsx = container.querySelector('#tx-export-xlsx'); if (xlsx) xlsx.addEventListener('click', function () { A().exportExcel(ctx.monthKey); });
  }

  FL.transactions = {
    renderSection: renderSection, bindSection: bindSection, renderRecent: renderRecent, renderView: renderView,
    resetFilters: resetFilters, resetAll: resetAll, setFilters: setFilters, getFilters: getFilters, isPending: isPending, sourceOf: sourceOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
