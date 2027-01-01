/* FinLens — application bootstrap, state, routing, theme, modals, settings and actions */
(function (root) {
  'use strict';
  var FL = root.FinLens = root.FinLens || {};

  var state = FL.storage.defaultState();
  var storageInfo = null;
  var connectionStatus = 'connecting';
  var connectionError = '';
  var connecting = false;
  var commitQueue = Promise.resolve();
  var currentView = 'dashboard';
  var modalLastFocus = null;
  var mediaQuery = null;
  var staticBound = false;
  var mediaBound = false;

  var VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: '', month: true },
    upload: { title: 'Upload Statement', subtitle: '', month: false },
    transactions: { title: 'Transactions', subtitle: '', month: true },
    categories: { title: 'Categories & Rules', subtitle: '', month: true },
    reports: { title: 'Monthly Reports', subtitle: '', month: true },
    settings: { title: 'Settings', subtitle: '', month: false }
  };
  var VIEWS = ['dashboard', 'upload', 'transactions', 'categories', 'reports', 'settings'];
  var THEME_CYCLE = ['system', 'light', 'dark'];
  var THEME_ICON = { system: 'monitor', light: 'sun', dark: 'moon' };
  var THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' };

  function $(id) { return document.getElementById(id); }
  function U() { return FL.utils; }

  function icon(name, size, cls) {
    var s = size || 18;
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" width="' + s + '" height="' + s + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"></use></svg>';
  }
  function esc(v) { return U().escapeHtml(v); }

  /* ------------------------------ toasts & modals ------------------------------ */

  function showToast(message, type, duration) {
    var host = $('toast-root'); if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = icon(type === 'success' ? 'check' : type === 'error' ? 'alert' : 'info', 16) + '<div class="grow">' + esc(message) + '</div><button type="button" class="toast-close" aria-label="Dismiss notification">' + icon('x', 14) + '</button>';
    var remove = function () { if (!el.parentNode) return; el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 200); };
    el.querySelector('.toast-close').addEventListener('click', remove);
    host.appendChild(el);
    var ms = typeof duration === 'number' ? duration : (type === 'error' ? 6200 : 3800);
    setTimeout(remove, ms);
  }

  function openModal(config) {
    var rootEl = $('modal-root'); if (!rootEl) return { close: closeModal };
    if (rootEl.innerHTML.trim()) closeModal();
    modalLastFocus = document.activeElement;
    var sizeCls = config.size === 'lg' ? ' modal-lg' : config.size === 'xl' ? ' modal-xl' : '';
    rootEl.innerHTML = '<div class="modal-backdrop" data-modal-backdrop><div class="modal' + sizeCls + '" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">' +
      '<div class="modal-head"><div class="grow"><h2 id="modal-title">' + esc(config.title || '') + '</h2>' + (config.subtitle ? '<p>' + esc(config.subtitle) + '</p>' : '') + '</div><button type="button" class="icon-btn modal-close" data-modal-close aria-label="Close dialog">' + icon('x', 16) + '</button></div>' +
      '<div class="modal-body">' + (config.bodyHTML || '') + '</div>' +
      (config.footerHTML ? '<div class="modal-foot">' + config.footerHTML + '</div>' : '') + '</div></div>';
    document.body.classList.add('no-scroll');
    var backdrop = rootEl.querySelector('.modal-backdrop');
    backdrop.addEventListener('mousedown', function (e) { if (e.target === backdrop) closeModal(); });
    rootEl.querySelectorAll('[data-modal-close]').forEach(function (b) { b.addEventListener('click', closeModal); });
    if (typeof config.onMount === 'function') config.onMount(rootEl.querySelector('.modal'), closeModal);
    setTimeout(function () {
      var m = rootEl.querySelector('.modal'); if (!m) return;
      var target = m.querySelector('[autofocus], input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea, button:not(.modal-close)') || m;
      try { target.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }, 30);
    return { close: closeModal };
  }

  function closeModal() {
    var rootEl = $('modal-root'); if (!rootEl) return;
    var wasOpen = !!rootEl.innerHTML.trim();
    rootEl.innerHTML = '';
    document.body.classList.remove('no-scroll');
    if (wasOpen && modalLastFocus && document.contains(modalLastFocus)) { try { modalLastFocus.focus({ preventScroll: true }); } catch (e) {} }
    modalLastFocus = null;
  }
  function modalIsOpen() { var r = $('modal-root'); return !!(r && r.innerHTML.trim()); }

  function confirmDialog(opts) {
    openModal({
      title: opts.title || 'Please confirm', subtitle: opts.subtitle || '',
      bodyHTML: '<div class="small" style="line-height:1.65;color:var(--ink-2)">' + (opts.messageHTML || esc(opts.message || '')) + '</div>',
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" id="app-confirm-btn">' + esc(opts.confirmLabel || 'Confirm') + '</button>',
      onMount: function (modal, close) {
        var btn = modal.querySelector('#app-confirm-btn');
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          var pending;
          try { pending = opts.onConfirm(close, btn); } catch (e) { showToast(e && e.message || 'That action could not be completed.', 'error'); return; }
          if (pending && typeof pending.then === 'function') {
            btn.disabled = true;
            pending.then(function () {
              if (document.contains(btn)) btn.disabled = false;
            }, function () {
              if (document.contains(btn)) btn.disabled = false;
            });
          }
        });
      }
    });
  }

  /* ------------------------------ state persistence ------------------------------ */

  function commit(mutator) {
    var run = function () {
      if (connectionStatus !== 'ready') {
        var offlineMsg = 'Not connected to the local FinLens server. Start it with "npm start", then retry.';
        showToast(offlineMsg, 'error', 6500);
        return { ok: false, error: offlineMsg };
      }
      var next;
      try { next = U().deepClone(state); } catch (e) {
        showToast('Could not prepare the change.', 'error');
        return { ok: false, error: 'clone_failed' };
      }
      var result;
      try { result = mutator ? mutator(next) : undefined; } catch (e) {
        showToast(e && e.message || 'That action could not be completed.', 'error');
        return { ok: false, error: e && e.message };
      }
      return Promise.resolve().then(function () {
        return FL.storage.saveState(next);
      }).then(function (saved) {
        if (!saved || !saved.ok) {
          var msg = (saved && saved.error) || 'Could not save your changes to the local FinLens server.';
          showToast(msg, 'error', 7000);
          return { ok: false, error: msg };
        }
        state = next;
        if (saved.storage) storageInfo = saved.storage;
        return { ok: true, result: result };
      }, function (e) {
        var msg = 'Could not save your changes to the local FinLens server: ' + (e && e.message || e);
        showToast(msg, 'error', 7000);
        return { ok: false, error: msg };
      });
    };
    var queued = commitQueue.then(run, run);
    commitQueue = queued.then(function () {}, function () {});
    return queued;
  }

  function getState() { return state; }
  function getView() { return currentView; }
  function getViewRoot() { return $('view-root'); }
  function getStorageInfo() { return storageInfo; }

  function normalizeActiveMonth() {
    var months = FL.calculations.getAvailableMonths(state);
    var keys = months.map(function (m) { return m.monthKey; });
    var active = state.settings.activeMonth;
    if (!keys.length) active = null;
    else if (keys.indexOf(active) === -1) active = keys[0];
    if (active !== state.settings.activeMonth) state.settings.activeMonth = active;
    return active;
  }

  function buildCtx() {
    var months = FL.calculations.getAvailableMonths(state);
    var monthKey = state.settings.activeMonth;
    var summary = FL.calculations.summarizeMonth(state, monthKey);
    return { state: state, monthKey: monthKey, summary: summary, months: months };
  }

  /* ------------------------------ theme ------------------------------ */

  function actualTheme(setting) {
    if (setting === 'light' || setting === 'dark') return setting;
    if (mediaQuery) return mediaQuery.matches ? 'dark' : 'light';
    return 'light';
  }

  function applyTheme(setting) {
    if (THEME_CYCLE.indexOf(setting) === -1) setting = 'system';
    document.documentElement.setAttribute('data-theme', actualTheme(setting));
    var btn = $('theme-toggle');
    if (btn) {
      btn.innerHTML = icon(THEME_ICON[setting], 18);
      btn.setAttribute('title', 'Theme: ' + THEME_LABEL[setting] + ' — click to change');
      btn.setAttribute('aria-label', 'Theme: ' + THEME_LABEL[setting] + '. Click to change theme.');
    }
  }

  async function setTheme(setting, opts) {
    opts = opts || {};
    if (THEME_CYCLE.indexOf(setting) === -1) return;
    if (state.settings.theme === setting) { applyTheme(setting); return; }
    if (connectionStatus !== 'ready') {
      showToast('Not connected to the local FinLens server. Start it with "npm start", then retry.', 'error', 6500);
      return;
    }
    var controls = Array.prototype.slice.call(document.querySelectorAll('#theme-toggle, input[name="theme-radio"]'));
    controls.forEach(function (c) { c.disabled = true; });
    var res = await commit(function (next) { next.settings.theme = setting; });
    if (!res.ok) {
      controls.forEach(function (c) { if (document.contains(c)) c.disabled = false; });
      applyTheme(state.settings.theme);
      if (currentView === 'settings') render();
      return;
    }
    applyTheme(setting);
    controls.forEach(function (c) { if (document.contains(c)) c.disabled = false; });
    if (!opts.silent) showToast('Theme: ' + THEME_LABEL[setting], 'success', 2000);
    if (currentView === 'dashboard' || currentView === 'reports' || currentView === 'settings') render();
  }

  function cycleTheme() {
    var idx = THEME_CYCLE.indexOf(state.settings.theme);
    return setTheme(THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]);
  }

  /* ------------------------------ sidebar / month / navigation ------------------------------ */

  function closeDrawer() {
    var sb = $('sidebar'), bd = $('sidebar-backdrop');
    if (sb) sb.classList.remove('open');
    if (bd) bd.hidden = true;
    document.body.classList.remove('no-scroll');
  }
  function openDrawer() {
    var sb = $('sidebar'), bd = $('sidebar-backdrop');
    if (sb) sb.classList.add('open');
    if (bd) bd.hidden = false;
    document.body.classList.add('no-scroll');
  }

  function updateChrome(ctx) {
    var meta = VIEW_META[currentView] || VIEW_META.dashboard;
    var title = $('view-title'), sub = $('view-subtitle');
    if (title) title.textContent = meta.title;
    if (sub) sub.textContent = meta.subtitle;
    document.querySelectorAll('#main-nav .nav-item').forEach(function (b) {
      var active = b.getAttribute('data-view') === currentView;
      b.classList.toggle('active', active);
      if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // Total pending badge across all months
    var totalPending = 0;
    (ctx.months || []).forEach(function (m) { totalPending += m.pendingCount || 0; });
    var badge = $('nav-pending-badge');
    if (badge) { if (totalPending > 0) { badge.hidden = false; badge.textContent = String(totalPending); badge.title = totalPending + ' transaction(s) need confirmation across all months'; } else { badge.hidden = true; badge.textContent = ''; } }

    var wrap = $('month-picker-wrap'), sel = $('month-select');
    if (wrap && sel) {
      var months = ctx.months || [];
      if (meta.month && months.length) {
        wrap.hidden = false;
        sel.innerHTML = months.map(function (m) {
          return '<option value="' + esc(m.monthKey) + '"' + (m.monthKey === ctx.monthKey ? ' selected' : '') + '>' + esc(U().monthLabel(m.monthKey)) + ' · ' + m.txnCount + ' txn' + (m.txnCount === 1 ? '' : 's') + (m.pendingCount ? ' · ' + m.pendingCount + ' pending' : '') + '</option>';
        }).join('');
        sel.disabled = months.length <= 0;
        sel.setAttribute('aria-label', 'Active month: ' + (ctx.monthKey ? U().monthLabel(ctx.monthKey) : 'none'));
      } else {
        wrap.hidden = true;
        sel.innerHTML = '';
      }
    }
    applyTheme(state.settings.theme);
  }

  function render() {
    if (connectionStatus !== 'ready') {
      if (connectionStatus === 'error') renderConnectionError();
      else renderConnecting();
      return;
    }
    if (FL.dashboard && FL.dashboard.destroyCharts) FL.dashboard.destroyCharts();
    var ctx = buildCtx();
    updateChrome(ctx);
    var rootEl = getViewRoot(); if (!rootEl) return;
    try {
      if (currentView === 'dashboard') FL.dashboard.renderDashboard(rootEl, ctx);
      else if (currentView === 'upload') FL.uploadView.renderView(rootEl, ctx);
      else if (currentView === 'transactions') FL.transactions.renderView(rootEl, ctx);
      else if (currentView === 'categories') FL.categoriesView.renderView(rootEl, ctx);
      else if (currentView === 'reports') FL.dashboard.renderReports(rootEl, ctx);
      else if (currentView === 'settings') renderSettings(rootEl, ctx);
      else FL.dashboard.renderDashboard(rootEl, ctx);
    } catch (e) {
      rootEl.innerHTML = '<div class="card error-panel"><div class="error-panel-head"><span class="error-panel-ico">' + icon('alert', 19) + '</span><div><h3>Something went wrong while drawing this view</h3><p>' + esc(e && e.message || String(e)) + '</p></div></div><div class="error-body"><button type="button" class="btn btn-primary" id="view-error-reload">Reload to Dashboard</button></div></div>';
      var rb = rootEl.querySelector('#view-error-reload'); if (rb) rb.addEventListener('click', function () { navigate('dashboard'); });
      if (root.console && console.error) console.error(e);
    }
  }

  function navigate(view) {
    if (VIEWS.indexOf(view) === -1) view = 'dashboard';
    closeDrawer();
    closeModal();
    if (view === 'upload') FL.uploadView.reset();
    currentView = view;
    render();
    var rootEl = getViewRoot(); if (rootEl) { try { rootEl.scrollTop = 0; } catch (e) {} }
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  async function setActiveMonth(mk) {
    var months = FL.calculations.getAvailableMonths(state);
    if (!months.some(function (m) { return m.monthKey === mk; })) { showToast('That month is not available.', 'error'); render(); return; }
    var sel = $('month-select');
    if (sel) sel.disabled = true;
    var res = await commit(function (next) { next.settings.activeMonth = mk; });
    if (!res.ok) { render(); return; }
    FL.transactions.resetAll();
    render();
  }

  async function openMonth(mk) {
    var months = FL.calculations.getAvailableMonths(state);
    if (!months.some(function (m) { return m.monthKey === mk; })) { showToast('That month is not available.', 'error'); return; }
    if (state.settings.activeMonth !== mk) {
      var res = await commit(function (next) { next.settings.activeMonth = mk; });
      if (!res.ok) return;
    }
    FL.transactions.resetAll();
    navigate('dashboard');
  }

  function openTransactionsWithFilter(patch) {
    FL.transactions.resetFilters('transactions');
    if (patch) FL.transactions.setFilters('transactions', patch);
    navigate('transactions');
  }

  /* ------------------------------ edit category modal ------------------------------ */

  function findTxn(id) {
    for (var i = 0; i < state.statements.length; i++) {
      var s = state.statements[i];
      for (var j = 0; j < s.transactions.length; j++) if (s.transactions[j].id === id) return { statement: s, txn: s.transactions[j] };
    }
    return null;
  }

  function matchingPendingCount(tempRule, excludeId) {
    var n = 0;
    state.statements.forEach(function (s) {
      (s.transactions || []).forEach(function (t) {
        if (t.id === excludeId) return;
        if (t.status === 'categorized') return;
        if (FL.categoryEngine.matchUserRule(tempRule, t, state)) n++;
      });
    });
    return n;
  }

  function openEditCategoryModal(txnId, opts) {
    opts = opts || {};
    var found = findTxn(txnId);
    if (!found) { showToast('That transaction could not be found.', 'error'); return; }
    var txn = found.txn;
    var direction = txn.debitPaise > 0 ? 'debit' : 'credit';
    var amount = direction === 'debit' ? txn.debitPaise : txn.creditPaise;
    var allowed = FL.categoryEngine.allowedCategoriesForDirection(direction, state);
    var currentCat = txn.status === 'categorized' && txn.categoryId ? FL.categoryEngine.getCategory(txn.categoryId, state) : null;
    var suggested = txn.status !== 'categorized' && txn.suggestedCategoryId ? FL.categoryEngine.getCategory(txn.suggestedCategoryId, state) : null;
    var defaultPattern = FL.categoryEngine.suggestRulePattern(txn.description);
    var kindLabel = { expense: 'Expense', income: 'Income', refund: 'Refund', reimbursement: 'Reimbursement', 'transfer-in': 'Transfer received', excluded: 'Excluded' };
    var catOptions = '<option value="">Choose a category…</option>' + allowed.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (currentCat && currentCat.id === c.id ? ' selected' : '') + '>' + esc(c.name) + ' · ' + esc(kindLabel[c.kind] || c.kind) + '</option>';
    }).join('');

    // Quick-pick buttons for the most common categories, limited to categories valid for this transaction's
    // direction. A quick pick only selects the category; the user still confirms with "Save category".
    var QUICK_PICKS = {
      debit: ['uber-rapido', 'food-dining', 'family', 'groceries', 'personal-transfers', 'rent', 'tiffin'],
      credit: ['salary', 'freelance-other-income', 'refunds', 'reimbursements', 'personal-transfers-received', 'bank-interest', 'other-credits']
    };
    var quickCats = (QUICK_PICKS[direction] || []).map(function (id) {
      return allowed.find(function (c) { return c.id === id; });
    }).filter(Boolean);
    var quickHTML = quickCats.length
      ? '<div class="quick-cats" id="edit-quick-cats" role="group" aria-label="Quick category picks"><span class="quick-cats-label">' + icon('sparkles', 13) + ' Quick pick</span><div class="quick-cats-list">' + quickCats.map(function (c) {
          var active = !!(currentCat && currentCat.id === c.id);
          return '<button type="button" class="quick-cat-btn' + (active ? ' active' : '') + '" data-quick-cat="' + esc(c.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="Select ' + esc(c.name) + '"><span class="dot" style="background:' + esc(c.color) + '"></span>' + esc(c.name) + '</button>';
        }).join('') + '</div></div>'
      : '';

    var suggestionHTML = '';
    if (suggested) suggestionHTML = '<div class="callout callout-warning" style="margin-bottom:12px">' + icon('alert', 16) + '<div><strong>Suggestion only: ' + esc(suggested.name) + '.</strong> Nothing is assigned until you save.</div></div>';
    else if (!currentCat) suggestionHTML = '<div class="callout callout-info" style="margin-bottom:12px">' + icon('info', 16) + '<div>No category matched this narration. Choose one below.</div></div>';

    var body = '<div class="modal-txn-context"><div class="grow"><div class="ctx-meta"><span>' + esc(U().formatDate(txn.date)) + '</span><span class="badge ' + (direction === 'debit' ? 'badge-negative' : 'badge-positive') + '">' + (direction === 'debit' ? 'Debit' : 'Credit') + '</span>' + (txn.isSample ? '<span class="badge badge-sample">Sample</span>' : '') + (txn.duplicateSuspect ? '<span class="badge badge-warning">Possible duplicate</span>' : '') + '</div><div class="ctx-desc">' + esc(txn.description) + '</div></div><div class="amt num ' + (direction === 'debit' ? 'neg' : 'pos') + '" style="font-weight:600;white-space:nowrap">' + esc(U().formatINR(amount)) + '</div></div>' +
      suggestionHTML +
      quickHTML +
      '<div class="field"><label for="edit-cat-select">Category</label><select class="select" id="edit-cat-select">' + catOptions + '</select><span class="hint">' + (direction === 'debit' ? 'Debit' : 'Credit') + ' categories only. Original details never change.</span></div>' +
      '<div class="mt-2"><label class="checkbox-row"><input type="checkbox" id="edit-remember"><span>Remember as a rule<small>Uses a keyword from this narration. Edit it below.</small></span></label></div>' +
      '<div class="rule-builder" id="edit-rule-builder" hidden>' +
        '<div class="rule-builder-title">' + icon('sparkles', 15) + ' Rule preview</div>' +
        '<div class="field"><label for="edit-rule-pattern">When description matches</label><input class="input" id="edit-rule-pattern" maxlength="200" value="' + esc(defaultPattern) + '"></div>' +
        '<div class="form-grid">' +
          '<div class="field"><label for="edit-rule-match">Match type</label><select class="select" id="edit-rule-match"><option value="contains">Contains</option><option value="equals">Equals</option><option value="startsWith">Starts with</option><option value="regex">Regular expression</option></select></div>' +
          '<div class="field"><label for="edit-rule-direction">Direction</label><select class="select" id="edit-rule-direction"><option value="debit"' + (direction === 'debit' ? ' selected' : '') + '>Debit only</option><option value="credit"' + (direction === 'credit' ? ' selected' : '') + '>Credit only</option><option value="any">Any direction</option></select></div>' +
        '</div>' +
        '<div class="small muted" id="edit-rule-preview"></div>' +
        '<label class="checkbox-row"><input type="checkbox" id="edit-rule-apply" checked><span>Apply to other pending matches now<small>Only unresolved transactions change.</small></span></label>' +
      '</div>' +
      '<div class="callout callout-danger" id="edit-error" hidden style="margin-top:14px">' + icon('alert', 16) + '<div id="edit-error-text"></div></div>';

    openModal({
      title: currentCat ? 'Edit category' : 'Categorize transaction',
      subtitle: currentCat ? 'Marks this category as confirmed by you.' : 'Pick a category. Unclear transfers are never auto-assigned.',
      size: 'lg', bodyHTML: body,
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="edit-save">' + icon('check', 15) + ' Save category</button>',
      onMount: function (modal, close) {
        var catSel = modal.querySelector('#edit-cat-select');
        var remember = modal.querySelector('#edit-remember');
        var builder = modal.querySelector('#edit-rule-builder');
        var pattern = modal.querySelector('#edit-rule-pattern');
        var matchSel = modal.querySelector('#edit-rule-match');
        var dirSel = modal.querySelector('#edit-rule-direction');
        var applyNow = modal.querySelector('#edit-rule-apply');
        var previewEl = modal.querySelector('#edit-rule-preview');
        var errEl = modal.querySelector('#edit-error'), errText = modal.querySelector('#edit-error-text');
        function showError(msg) { errText.textContent = msg; errEl.hidden = false; }
        function currentRule() { return FL.categoryEngine.makeRule({ pattern: pattern.value.trim(), match: matchSel.value, direction: dirSel.value, categoryId: catSel.value, createdAt: 'preview', enabled: true }); }
        function updatePreview() {
          if (!remember.checked) return;
          var catId = catSel.value;
          if (!catId) { previewEl.innerHTML = '<span class="warn">Choose a category first.</span>'; return; }
          var temp = currentRule();
          var valid = FL.categoryEngine.validateRule(temp, state);
          if (!valid.ok) { previewEl.innerHTML = '<span class="warn">' + esc(valid.error) + '</span>'; return; }
          var n = matchingPendingCount(temp, txn.id);
          previewEl.innerHTML = '<span class="rule-pattern">' + esc(temp.pattern) + '</span> → ' + esc(FL.categoryEngine.getCategory(catId, state).name) + ' · ' + (n > 0 ? '<strong>' + n + '</strong> other pending match' + (n === 1 ? '' : 'es') : 'no other pending matches');
        }
        remember.addEventListener('change', function () { builder.hidden = !remember.checked; errEl.hidden = true; updatePreview(); });
        [catSel, pattern, matchSel, dirSel].forEach(function (el) { el.addEventListener('input', updatePreview); el.addEventListener('change', updatePreview); });
        var quickWrap = modal.querySelector('#edit-quick-cats');
        function syncQuick() {
          if (!quickWrap) return;
          quickWrap.querySelectorAll('[data-quick-cat]').forEach(function (btn) {
            var active = btn.getAttribute('data-quick-cat') === catSel.value;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
        }
        if (quickWrap) quickWrap.addEventListener('click', function (e) {
          var btn = e.target.closest('[data-quick-cat]');
          if (!btn) return;
          catSel.value = btn.getAttribute('data-quick-cat');
          if (catSel.value !== btn.getAttribute('data-quick-cat')) return; // category not allowed for this direction
          syncQuick();
          errEl.hidden = true;
          updatePreview();
          catSel.focus();
        });
        catSel.addEventListener('change', syncQuick);
        var saveBtn = modal.querySelector('#edit-save');
        saveBtn.addEventListener('click', async function () {
          if (saveBtn.disabled) return;
          errEl.hidden = true;
          var catId = catSel.value;
          if (!catId) { showError('Choose a category before saving.'); catSel.focus(); return; }
          var updated = FL.categoryEngine.applyUserCategory(txn, catId, state, { source: 'user', now: new Date().toISOString(), reason: 'Set by user' });
          if (!updated) { showError('That category cannot be used for this ' + direction + ' transaction.'); return; }
          var rule = null, applyCount = 0;
          if (remember.checked) {
            var candidate = currentRule();
            var valid = FL.categoryEngine.validateRule(candidate, state);
            if (!valid.ok) { showError(valid.error); return; }
            rule = FL.categoryEngine.makeRule(Object.assign({}, valid.rule, { createdAt: new Date().toISOString(), enabled: true }));
          }
          saveBtn.disabled = true;
          var res;
          try {
            res = await commit(function (next) {
              var targetStmt = null, idx = -1;
              next.statements.forEach(function (s) { var j = s.transactions.findIndex(function (t) { return t.id === txn.id; }); if (j !== -1) { targetStmt = s; idx = j; } });
              if (!targetStmt) throw new Error('Transaction could not be found any more.');
              targetStmt.transactions[idx] = FL.categoryEngine.applyUserCategory(targetStmt.transactions[idx], catId, next, { source: 'user', now: new Date().toISOString(), reason: 'Set by user' });
              if (rule) {
                next.rules.unshift(rule);
                if (applyNow.checked) {
                  next.statements.forEach(function (s) {
                    var r = FL.categoryEngine.applyRuleToTransactions(s.transactions, rule, next, { now: new Date().toISOString() });
                    s.transactions = r.transactions; applyCount += r.changedCount;
                  });
                }
              }
              return applyCount;
            });
          } catch (e) {
            if (document.contains(saveBtn)) saveBtn.disabled = false;
            showError(e && e.message || 'Could not save this category.');
            return;
          }
          if (!res.ok) {
            if (document.contains(saveBtn)) saveBtn.disabled = false;
            return;
          }
          close();
          var cat = FL.categoryEngine.getCategory(catId, state);
          var msg = 'Saved as ' + (cat ? cat.name : catId) + (rule ? ' · rule added' : '') + (rule && applyCount > 0 ? ' · ' + applyCount + ' pending updated' : '');
          showToast(msg, 'success', 3600);
          render();
          if (typeof opts.onSaved === 'function') opts.onSaved();
        });
      }
    });
  }

  /* ------------------------------ export actions ------------------------------ */

  function exportPdf(monthKey) {
    var res = FL.exports.downloadPdf(state, monthKey);
    if (!res.ok) { showToast((res.error && res.error.message) || 'The PDF report could not be generated.', 'error', 6000); if (res.error && res.error.code === 'unresolved_clarifications') render(); return res; }
    showToast('Report downloaded · ' + res.pageCount + ' pages', 'success', 3600);
    return res;
  }
  function exportCsv(monthKey) {
    var res = FL.exports.downloadCsv(state, monthKey);
    if (!res.ok) { showToast((res.error && res.error.message) || 'CSV export failed.', 'error'); return res; }
    showToast('CSV downloaded · ' + res.rowCount + ' rows', 'success');
    return res;
  }
  function exportExcel(monthKey) {
    var res = FL.exports.downloadExcel(state, monthKey);
    if (!res.ok) { showToast((res.error && res.error.message) || 'Excel export failed.', 'error', 6000); return res; }
    showToast('Excel downloaded', 'success');
    return res;
  }
  function exportBackup() {
    var json = FL.storage.exportBackup(state);
    FL.exports.triggerDownload(new Blob([json], { type: 'application/json' }), 'FinLens_Backup_' + U().todayISO() + '.json');
        showToast('Backup downloaded · keep it private', 'success', 3600);
  }

  /* ------------------------------ sample data & destructive actions ------------------------------ */

  async function loadSampleFromDialog(close) {
    var res = await commit(function (next) {
      var sample = U().deepClone(FL.demo.buildSampleState());
      sample.settings.theme = next.settings.theme;
      sample.settings.dateOrder = next.settings.dateOrder;
      Object.keys(next).forEach(function (k) { delete next[k]; });
      Object.assign(next, sample);
    });
    if (!res.ok) return res;
    FL.transactions.resetAll();
    if (typeof close === 'function') close();
    showToast('Sample data loaded · Oct–Dec 2025', 'info', 3600);
    navigate('dashboard');
    return res;
  }

  async function loadSampleData() {
    var hasData = state.statements.length || state.rules.length || state.customCategories.length;
    if (!hasData) {
      var onboard = $('onboard-sample');
      if (onboard) onboard.disabled = true;
      var res = await loadSampleFromDialog(null);
      if (!res.ok && onboard && document.contains(onboard)) onboard.disabled = false;
      return;
    }
    confirmDialog({
      title: 'Replace data with sample data?',
      subtitle: 'This replaces everything currently in MySQL.',
      messageHTML: 'Replaces your <strong>' + state.statements.length + ' statement' + (state.statements.length === 1 ? '' : 's') + '</strong>, <strong>' + state.rules.length + ' rule' + (state.rules.length === 1 ? '' : 's') + '</strong> and <strong>' + state.customCategories.length + ' custom categor' + (state.customCategories.length === 1 ? 'y' : 'ies') + '</strong> with three demo months (Oct–Dec 2025).<br><br>Export a backup first if you want to keep your current data.',
      confirmLabel: 'Use sample data', danger: true,
      onConfirm: async function (close) { await loadSampleFromDialog(close); }
    });
  }

  function deleteStatement(stId) {
    var st = state.statements.find(function (s) { return s.id === stId; }); if (!st) return;
    confirmDialog({
      title: 'Delete this statement?',
      subtitle: (st.fileName || 'Statement') + ' · ' + U().monthLabel(st.meta.reportMonth),
      messageHTML: 'Removes the statement and its <strong>' + st.transactions.length + ' transactions</strong>. Categories and rules stay. This cannot be undone.',
      confirmLabel: 'Delete statement', danger: true,
      onConfirm: async function (close) {
        var res = await commit(function (next) {
          next.statements = next.statements.filter(function (s) { return s.id !== stId; });
          var keys = Array.from(new Set(next.statements.map(function (s) { return s.meta.reportMonth; }))).sort().reverse();
          if (!keys.length) next.settings.activeMonth = null;
          else if (keys.indexOf(next.settings.activeMonth) === -1) next.settings.activeMonth = keys[0];
        });
        if (!res.ok) return;
        FL.transactions.resetAll();
        close(); showToast('Statement deleted', 'success'); render();
      }
    });
  }

  function clearAllData() {
    if (!state.statements.length && !state.rules.length && !state.customCategories.length) { showToast('Nothing to clear', 'info'); return; }
    openModal({
      title: 'Clear all data?', subtitle: 'Removes everything from MySQL. This cannot be undone.',
      bodyHTML: '<div class="callout callout-danger">' + icon('alert', 16) + '<div><strong>This cannot be undone.</strong> Export a backup first if you might need this data.</div></div>' +
        '<div class="field mt-2"><label for="clear-confirm-input">Type <strong>CLEAR</strong> to confirm</label><input class="input" id="clear-confirm-input" autocomplete="off" placeholder="CLEAR"></div>',
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="clear-confirm-btn" disabled>' + icon('trash', 15) + ' Clear all data</button>',
      onMount: function (modal, close) {
        var input = modal.querySelector('#clear-confirm-input'), btn = modal.querySelector('#clear-confirm-btn');
        input.addEventListener('input', function () { btn.disabled = input.value.trim().toUpperCase() !== 'CLEAR'; });
        btn.addEventListener('click', async function () {
          if (btn.disabled) return;
          if (input.value.trim().toUpperCase() !== 'CLEAR') return;
          btn.disabled = true;
          var res = await commit(function (next) {
            var fresh = FL.storage.defaultState();
            fresh.settings.theme = next.settings.theme;
            fresh.settings.dateOrder = next.settings.dateOrder;
            Object.keys(next).forEach(function (k) { delete next[k]; });
            Object.assign(next, fresh);
          });
          if (!res.ok) {
            if (document.contains(btn)) btn.disabled = false;
            return;
          }
          FL.transactions.resetAll(); close(); showToast('All data cleared', 'success'); navigate('dashboard');
        });
      }
    });
  }

  function handleBackupFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = FL.storage.importBackup(String(reader.result || ''));
      if (!parsed.ok) { showToast("Backup couldn't be imported: " + parsed.error, 'error', 6500); return; }
      var st = parsed.state;
      var txnCount = 0; st.statements.forEach(function (s) { txnCount += s.transactions.length; });
      confirmDialog({
        title: 'Replace data with this backup?',
        subtitle: file.name,
        messageHTML: 'Contains <strong>' + st.statements.length + ' statement' + (st.statements.length === 1 ? '' : 's') + '</strong>, <strong>' + txnCount + ' transactions</strong>, <strong>' + st.rules.length + ' rule' + (st.rules.length === 1 ? '' : 's') + '</strong> and <strong>' + st.customCategories.length + ' custom categor' + (st.customCategories.length === 1 ? 'y' : 'ies') + '</strong>.<br><br>This replaces everything currently in MySQL.',
        confirmLabel: 'Use this backup', danger: true,
        onConfirm: async function (close) {
          var res = await commit(function (next) { Object.keys(next).forEach(function (k) { delete next[k]; }); Object.assign(next, U().deepClone(st)); next.settings.accountLabel = next.settings.accountLabel || ''; });
          if (!res.ok) return;
          close(); FL.transactions.resetAll(); showToast('Backup restored · ' + st.statements.length + ' statement' + (st.statements.length === 1 ? '' : 's'), 'success'); navigate('dashboard');
        }
      });
    };
    reader.onerror = function () { showToast("Couldn't read the backup file.", 'error'); };
    reader.readAsText(file);
  }

  /* ------------------------------ settings view ------------------------------ */

  function renderSettings(container, ctx) {
    var s = state.settings;
    var est = FL.storage.storageEstimate(state);
    var info = storageInfo || {};
    var usedBytes = (typeof info.bytes === 'number' && isFinite(info.bytes)) ? info.bytes : est.bytes;
    var engineLabel = info.engine ? (String(info.engine).toLowerCase() === 'mysql' ? 'MySQL' : String(info.engine)) : 'MySQL';
    var databaseLabel = info.database ? String(info.database) : '—';
    var serverLabel = (info.host && info.port) ? String(info.host) + ':' + String(info.port) : '—';
    var updatedLabel = info.updatedAt ? U().formatDateTime(info.updatedAt) : '—';
    var schemaLabel = 'schema v' + FL.storage.SCHEMA_VERSION;
    var statements = state.statements.slice().sort(function (a, b) { return String(b.meta.reportMonth).localeCompare(String(a.meta.reportMonth)) || String(b.importedAt).localeCompare(String(a.importedAt)); });
    var themeCards = [['system', 'monitor', 'System', 'Match your device'], ['light', 'sun', 'Light', 'Bright'], ['dark', 'moon', 'Dark', 'Dim']].map(function (t) {
      return '<label class="radio-card' + (s.theme === t[0] ? ' active' : '') + '"><input type="radio" name="theme-radio" value="' + t[0] + '"' + (s.theme === t[0] ? ' checked' : '') + '>' + icon(t[1], 18) + '<strong>' + t[2] + '</strong><small>' + t[3] + '</small></label>';
    }).join('');
    var dateCards = [['DMY', 'calendar', 'Day first', 'DD/MM/YYYY · most statements'], ['MDY', 'calendar', 'Month first', 'MM/DD/YYYY · US style']].map(function (t) {
      return '<label class="radio-card' + (s.dateOrder === t[0] ? ' active' : '') + '"><input type="radio" name="dateorder-radio" value="' + t[0] + '"' + (s.dateOrder === t[0] ? ' checked' : '') + '>' + icon(t[1], 18) + '<strong>' + t[2] + '</strong><small>' + t[3] + '</small></label>';
    }).join('');

    var stmtRows = statements.length ? statements.map(function (st) {
      var pending = (st.transactions || []).filter(function (t) { return t.status !== 'categorized'; }).length;
      return '<tr><td class="nowrap"><strong>' + esc(U().monthLabel(st.meta.reportMonth)) + '</strong></td>' +
        '<td><div class="desc-text">' + esc(st.fileName || 'Sample statement') + '</div><div class="desc-meta">' + (st.isSample ? '<span class="badge badge-sample">Sample</span>' : '') + (pending ? '<span class="badge badge-warning">' + pending + ' pending</span>' : '') + '<span class="badge badge-neutral">' + esc(String(st.format || '').toUpperCase()) + '</span></div></td>' +
        '<td class="small nowrap">' + (st.meta.periodFrom ? esc(U().formatDate(st.meta.periodFrom)) + ' – ' + esc(U().formatDate(st.meta.periodTo)) : '—') + '</td>' +
        '<td class="text-right num">' + st.transactions.length + '</td>' +
        '<td class="small muted nowrap">' + esc(U().formatDateTime(st.importedAt)) + '</td>' +
        '<td class="text-right"><button type="button" class="icon-btn icon-btn-sm danger stmt-delete" data-id="' + esc(st.id) + '" title="Delete statement" aria-label="Delete ' + esc(st.fileName || 'statement') + '">' + icon('trash', 14) + '</button></td></tr>';
    }).join('') : '<tr><td colspan="6"><div class="table-empty">No statements yet. <button type="button" class="btn-link" id="settings-go-upload">Upload a statement</button></div></td></tr>';

    var countLabel = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };
    var summaryLine = countLabel(statements.length, 'statement', 'statements') + ' · ' + countLabel(state.rules.length, 'rule', 'rules') + ' · ' + countLabel(state.customCategories.length, 'custom category', 'custom categories');

    container.innerHTML = '<div class="view-enter">' +
      '<div class="page-head"><div><h2>Settings</h2><p>Appearance, data and storage.</p></div></div>' +
      '<div class="settings-grid">' +
        '<div class="card settings-card"><div class="card-head"><div><h3>Appearance</h3><p>Theme and date handling.</p></div></div><div class="card-body">' +
          '<div><div class="field-label" style="margin-bottom:7px">Theme</div><div class="radio-cards">' + themeCards + '</div></div>' +
          '<div><div class="field-label" style="margin-bottom:7px">Date order</div><div class="radio-cards" style="grid-template-columns:repeat(2,minmax(0,1fr))">' + dateCards + '</div><div class="small muted" style="margin-top:8px">For numeric dates like 01/02/2025.</div></div>' +
        '</div></div>' +
        '<div class="card settings-card"><div class="card-head"><div><h3>Storage &amp; backup</h3><p>Saved in local MySQL. Nothing leaves this computer.</p></div>' + (storageInfo ? '<span class="badge badge-positive db-status-chip" id="settings-db-status">MySQL connected</span>' : '') + '</div><div class="card-body">' +
          '<div class="storage-info" id="settings-storage-info">' +
            '<div class="storage-info-row"><span>Engine</span><strong id="storage-engine">' + esc(engineLabel) + '</strong></div>' +
            '<div class="storage-info-row"><span>Database</span><strong id="storage-database">' + esc(databaseLabel) + '</strong></div>' +
            '<div class="storage-info-row"><span>Server</span><strong id="storage-server">' + esc(serverLabel) + '</strong></div>' +
            '<div class="storage-info-row"><span>Size</span><strong id="storage-bytes">' + esc(U().formatBytes(usedBytes)) + '</strong></div>' +
            '<div class="storage-info-row"><span>Last saved</span><strong id="storage-updated">' + esc(updatedLabel) + '</strong></div>' +
            '<div class="storage-info-row"><span>Schema</span><strong id="storage-schema">' + esc(schemaLabel) + '</strong></div>' +
          '</div>' +
          '<div class="small muted" id="storage-summary">' + esc(summaryLine) + '</div>' +
          '<div class="flex wrap gap-1 mt-2"><button type="button" class="btn btn-secondary btn-sm" id="settings-backup-export">' + icon('download', 15) + ' Export backup</button><button type="button" class="btn btn-secondary btn-sm" id="settings-backup-import">' + icon('upload', 15) + ' Import backup</button><input type="file" id="settings-backup-file" accept=".json,application/json" hidden></div>' +
          '<div class="callout callout-info">' + icon('info', 16) + '<div><strong>Backups aren\'t encrypted and include every transaction. Keep them private.</strong></div></div>' +
          '<div class="settings-row" style="border-top:1px solid var(--border);padding-top:14px"><div class="settings-row-info"><strong>Danger zone</strong><p>Delete all statements, categories, rules and settings.</p></div><button type="button" class="btn btn-outline-danger btn-sm" id="settings-clear">' + icon('trash', 15) + ' Clear all data</button></div>' +
          '<div class="about-list"><div><strong>Processing</strong> · Browser + local server</div><div><strong>Network</strong> · Local only (127.0.0.1)</div><div><strong>Storage</strong> · MySQL' + (info.database ? ' database ' + esc(String(info.database)) : '') + ' (' + esc(schemaLabel) + ')</div><div><strong>Version</strong> · FinLens 1.0</div></div>' +
        '</div></div>' +
        '<div class="card settings-card full"><div class="card-head"><div><h3>How totals work</h3><p>What counts as income, spending and transfers.</p></div></div><div class="card-body"><div class="builtin-grid">' +
          '<div class="builtin-group"><div class="builtin-group-head"><span class="dot" style="background:var(--positive-bright)"></span>Income</div><p><strong>Total Income</strong> = Salary + Freelance / Other Income + Bank Interest + Other Credits.</p></div>' +
          '<div class="builtin-group"><div class="builtin-group-head"><span class="dot" style="background:var(--negative-bright)"></span>Expenses</div><p><strong>Total Expenses</strong> = all non-transfer debits, including Rent and Tiffin. <strong>Other Expenses</strong> = Total Expenses − Rent − Tiffin.</p></div>' +
          '<div class="builtin-group"><div class="builtin-group-head"><span class="dot" style="background:var(--primary)"></span>Cash flow</div><p><strong>Net Cash Flow</strong> = Total Credits − Total Debits. <strong>Net Spending</strong> = Total Expenses − Refunds − Reimbursements.</p></div>' +
          '<div class="builtin-group"><div class="builtin-group-head"><span class="dot" style="background:var(--warning-bright)"></span>Not income</div><p>Refunds, reimbursements, transfers received and own-account transfers never count as income. Pending items block the PDF.</p></div>' +
        '</div></div></div>' +
        '<div class="card settings-card full"><div class="card-head"><div><h3>Statements</h3><p>Deleting a statement also deletes its transactions. Categories and rules stay.</p></div></div><div class="table-wrap" style="margin-top:12px;border-top:1px solid var(--border)"><table class="data-table"><thead><tr><th>Report month</th><th>File</th><th>Period</th><th class="text-right">Txns</th><th>Imported</th><th class="text-right"><span class="sr-only">Actions</span></th></tr></thead><tbody>' + stmtRows + '</tbody></table></div></div>' +
      '</div></div>';

    // Bind
    container.querySelectorAll('input[name="theme-radio"]').forEach(function (r) { r.addEventListener('change', function () { if (r.checked) setTheme(r.value); }); });
    container.querySelectorAll('input[name="dateorder-radio"]').forEach(function (r) {
      r.addEventListener('change', async function () {
        if (!r.checked) return;
        var radios = Array.prototype.slice.call(container.querySelectorAll('input[name="dateorder-radio"]'));
        radios.forEach(function (x) { x.disabled = true; });
        var res = await commit(function (next) { next.settings.dateOrder = r.value; });
        if (!res.ok) { render(); return; }
        showToast('Date order: ' + (r.value === 'DMY' ? 'Day first' : 'Month first'), 'success');
        render();
      });
    });
    var be = container.querySelector('#settings-backup-export'); if (be) be.addEventListener('click', exportBackup);
    var bi = container.querySelector('#settings-backup-import'), bf = container.querySelector('#settings-backup-file');
    if (bi && bf) { bi.addEventListener('click', function () { bf.click(); }); bf.addEventListener('change', function () { var f = bf.files && bf.files[0]; bf.value = ''; if (f) handleBackupFile(f); }); }
    var cl = container.querySelector('#settings-clear'); if (cl) cl.addEventListener('click', clearAllData);
    var gu = container.querySelector('#settings-go-upload'); if (gu) gu.addEventListener('click', function () { navigate('upload'); });
    container.querySelectorAll('.stmt-delete').forEach(function (b) { b.addEventListener('click', function () { deleteStatement(b.getAttribute('data-id')); }); });
  }

  /* ------------------------------ static binding & boot ------------------------------ */

  function initIcons() {
    document.querySelectorAll('[data-icon]').forEach(function (el) {
      el.innerHTML = icon(el.getAttribute('data-icon'), el.getAttribute('data-icon-size') ? Number(el.getAttribute('data-icon-size')) : 18);
    });
  }

  function bindStatic() {
    if (staticBound) return;
    staticBound = true;
    document.querySelectorAll('#main-nav .nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () { navigate(btn.getAttribute('data-view')); });
    });
    var topUpload = $('top-upload-btn'); if (topUpload) topUpload.addEventListener('click', function () { navigate('upload'); });
    var themeBtn = $('theme-toggle'); if (themeBtn) themeBtn.addEventListener('click', cycleTheme);
    var monthSel = $('month-select'); if (monthSel) monthSel.addEventListener('change', function () { setActiveMonth(monthSel.value); });
    var menuBtn = $('menu-toggle'); if (menuBtn) menuBtn.addEventListener('click', openDrawer);
    var sbClose = $('sidebar-close'); if (sbClose) sbClose.addEventListener('click', closeDrawer);
    var backdrop = $('sidebar-backdrop'); if (backdrop) backdrop.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (modalIsOpen()) { e.preventDefault(); closeModal(); return; }
        var sb = $('sidebar'); if (sb && sb.classList.contains('open')) closeDrawer();
        return;
      }
      if (e.key === 'Tab' && modalIsOpen()) {
        var modal = document.querySelector('#modal-root .modal'); if (!modal) return;
        var focusables = Array.prototype.slice.call(modal.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (el) { return el.offsetParent !== null || el === document.activeElement; });
        if (!focusables.length) return;
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === modal)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 900) closeDrawer(); });
  }

  /* ------------------------------ connection state ------------------------------ */

  function setConnectionHeader(title, subtitle) {
    var t = $('view-title'), sub = $('view-subtitle');
    if (t) t.textContent = title;
    if (sub) sub.textContent = subtitle;
    var wrap = $('month-picker-wrap'); if (wrap) wrap.hidden = true;
    document.querySelectorAll('#main-nav .nav-item').forEach(function (b) {
      b.classList.remove('active');
      b.removeAttribute('aria-current');
    });
  }

  function renderConnecting() {
    setConnectionHeader('Connecting', '');
    if (FL.dashboard && FL.dashboard.destroyCharts) FL.dashboard.destroyCharts();
    var rootEl = getViewRoot(); if (!rootEl) return;
    rootEl.innerHTML = '<div class="view-enter"><div class="card card-pad connection-panel" id="connection-connecting" role="status" aria-live="polite">' +
      '<div class="connection-panel-head"><span class="spinner" aria-hidden="true"></span><div><h2>Connecting…</h2>' +
      '<p class="small muted">Loading your data from local MySQL.</p></div></div>' +
    '</div></div>';
  }

  function renderConnectionError() {
    setConnectionHeader('Connection error', '');
    if (FL.dashboard && FL.dashboard.destroyCharts) FL.dashboard.destroyCharts();
    var rootEl = getViewRoot(); if (!rootEl) return;
    rootEl.innerHTML = '<div class="view-enter"><div class="card error-panel connection-panel" id="connection-error" role="alert">' +
      '<div class="error-panel-head"><span class="error-panel-ico">' + icon('alert', 19) + '</span><div><h3>Can\'t reach the local server</h3>' +
      '<p>' + esc(connectionError || 'The local FinLens server or MySQL database is not reachable.') + '</p></div></div>' +
      '<div class="error-body">' +
        '<div class="callout callout-info">' + icon('info', 16) + '<div><strong>Start it:</strong> run <code>npm start</code> in the FinLens folder, then retry.</div></div>' +
        '<div><button type="button" class="btn btn-primary" id="retry-connect">' + icon('refresh', 16) + ' Retry</button></div>' +
      '</div>' +
    '</div></div>';
    var retry = rootEl.querySelector('#retry-connect');
    if (retry) retry.addEventListener('click', function () {
      if (retry.disabled) return;
      retry.disabled = true;
      connectToServer();
    });
  }

  async function connectToServer() {
    if (connecting) return false;
    connecting = true;
    connectionStatus = 'connecting';
    connectionError = '';
    renderConnecting();
    var loaded;
    try {
      loaded = await FL.storage.loadState();
    } catch (e) {
      loaded = { ok: false, error: 'Could not reach the local FinLens server. ' + (e && e.message || '') };
    }
    connecting = false;
    if (!loaded || !loaded.ok) {
      connectionStatus = 'error';
      connectionError = (loaded && loaded.error) || 'Could not reach the local FinLens server. Make sure the local FinLens server and MySQL are running (run "npm start" in the FinLens project folder), then retry.';
      state = FL.storage.defaultState();
      storageInfo = null;
      renderConnectionError();
      return false;
    }
    state = loaded.state;
    storageInfo = loaded.storage || null;
    connectionStatus = 'ready';
    connectionError = '';
    normalizeActiveMonth();
    applyTheme(state.settings.theme);
    navigate('dashboard');
    return true;
  }

  async function init() {
    initIcons();
    try { mediaQuery = window.matchMedia('(prefers-color-scheme: dark)'); } catch (e) { mediaQuery = null; }
    bindStatic();
    if (mediaQuery && typeof mediaQuery.addEventListener === 'function' && !mediaBound) {
      mediaBound = true;
      mediaQuery.addEventListener('change', function () {
        if (connectionStatus === 'ready' && state.settings.theme === 'system') {
          applyTheme('system');
          if (currentView === 'dashboard' || currentView === 'reports') render();
        }
      });
    }
    await connectToServer();
  }

  var api = {
    icon: icon, esc: esc, showToast: showToast, openModal: openModal, closeModal: closeModal, confirmDialog: confirmDialog,
    commit: commit, getState: getState, getView: getView, getViewRoot: getViewRoot, navigate: navigate, render: render,
    getStorageInfo: getStorageInfo, getConnectionStatus: function () { return connectionStatus; }, reconnect: connectToServer,
    rerender: function () { render(); }, setActiveMonth: setActiveMonth, openMonth: openMonth, openTransactionsWithFilter: openTransactionsWithFilter,
    openEditCategoryModal: openEditCategoryModal, exportPdf: exportPdf, exportCsv: exportCsv, exportExcel: exportExcel,
    exportBackup: exportBackup, loadSampleData: loadSampleData, deleteStatement: deleteStatement, clearAllData: clearAllData,
    setTheme: setTheme, cycleTheme: cycleTheme
  };
  FL.app = api;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
