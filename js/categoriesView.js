/* FinLens — Categories & Rules view: category management and user rule CRUD */
(function (root) {
  'use strict';
  var FL = root.FinLens = root.FinLens || {};
  function A() { return FL.app; }
  function U() { return FL.utils; }
  function icon(name, size, cls) { return A().icon(name, size, cls); }
  function esc(v) { return U().escapeHtml(v); }

  var KIND_LABEL = { expense: 'Expense', income: 'Income', refund: 'Refund', reimbursement: 'Reimbursement', 'transfer-in': 'Transfer received', excluded: 'Excluded', system: 'System' };
  var KIND_HELP = { expense: 'Counts as spending.', income: 'Counts as income.', refund: 'Not income; reduces net spending.', reimbursement: 'Not income; reduces net spending.', 'transfer-in': 'Not income.', excluded: 'Not income or spending.', system: 'System status.' };
  var MATCH_LABEL = { contains: 'Contains', equals: 'Equals', startsWith: 'Starts with', regex: 'Regular expression' };
  var DIR_LABEL = { any: 'Any direction', debit: 'Debit only', credit: 'Credit only' };

  function catIcon(c) {
    if (c.id === 'rent') return 'home';
    if (c.id === 'tiffin') return 'utensils';
    if (c.kind === 'income' || c.id === 'salary') return 'trend-up';
    if (c.kind === 'transfer-in' || c.id === 'personal-transfers') return 'users';
    if (c.kind === 'excluded') return 'transactions';
    return 'tag';
  }

  function usageNumbers(usage, id) {
    return usage[id] || { allCount: 0, allTotalPaise: 0, monthCount: 0, monthTotalPaise: 0 };
  }

  function renderView(container, ctx) {
    var state = ctx.state, monthKey = ctx.monthKey;
    var usage = FL.calculations.categoryUsage(state, monthKey);
    var cats = FL.categoryEngine.getCategories(state).filter(function (c) { return !c.system; });
    var customCount = state.customCategories.length;

    var cards = cats.map(function (c) {
      var u = usageNumbers(usage, c.id);
      var custom = !c.builtin;
      return '<div class="category-card' + (custom ? ' custom' : '') + '">' +
        '<div class="cat-card-head"><span class="cat-color" style="--cat:' + esc(c.color) + '">' + icon(catIcon(c), 16) + '</span>' +
        '<div class="cat-card-title"><strong>' + esc(c.name) + '</strong><span>' + esc(KIND_LABEL[c.kind] || c.kind) + ' · ' + (custom ? 'Custom' : 'Built-in') + '</span></div>' +
        (custom ? '<div class="cat-card-actions"><button type="button" class="icon-btn icon-btn-sm cat-edit" data-id="' + esc(c.id) + '" title="Edit category" aria-label="Edit ' + esc(c.name) + '">' + icon('edit', 14) + '</button><button type="button" class="icon-btn icon-btn-sm danger cat-delete" data-id="' + esc(c.id) + '" title="Delete category" aria-label="Delete ' + esc(c.name) + '">' + icon('trash', 14) + '</button></div>' : '') +
        '</div>' +
        '<div class="cat-desc">' + esc(c.description || '') + '</div>' +
        '<div class="cat-usage"><span><strong>' + u.allCount + '</strong> txn' + (u.allCount === 1 ? '' : 's') + ' total</span><span>' + esc(U().monthLabel(monthKey, true)) + ' <strong>' + esc(U().formatINR(u.monthTotalPaise)) + '</strong></span></div>' +
        '</div>';
    }).join('');

    function ruleRow(r) {
      var cat = FL.categoryEngine.getCategory(r.categoryId, state);
      return '<tr><td><span class="rule-pattern">' + esc(r.pattern) + '</span><div class="small muted" style="margin-top:3px">' + esc(MATCH_LABEL[r.match] || r.match) + '</div></td>' +
        '<td class="nowrap">' + esc(DIR_LABEL[r.direction] || r.direction) + '</td>' +
        '<td>' + (cat ? '<span class="cat-badge"><span class="dot" style="background:' + esc(cat.color) + '"></span><span class="cat-badge-text">' + esc(cat.name) + '</span></span>' : '<span class="badge badge-negative">Missing category</span>') + '</td>' +
        '<td class="nowrap"><button type="button" class="pill-toggle' + (r.enabled !== false ? ' on' : '') + '" data-rule-toggle="' + esc(r.id) + '" role="switch" aria-checked="' + (r.enabled !== false ? 'true' : 'false') + '" aria-label="Toggle rule ' + esc(r.pattern) + '"></button> <span class="small muted">' + (r.enabled !== false ? 'Enabled' : 'Disabled') + '</span></td>' +
        '<td class="small muted nowrap">' + esc(U().formatDate(String(r.createdAt || '').slice(0, 10))) + '</td>' +
        '<td class="text-right nowrap"><button type="button" class="icon-btn icon-btn-sm rule-edit" data-id="' + esc(r.id) + '" title="Edit rule" aria-label="Edit rule">' + icon('edit', 14) + '</button> <button type="button" class="icon-btn icon-btn-sm danger rule-delete" data-id="' + esc(r.id) + '" title="Delete rule" aria-label="Delete rule">' + icon('trash', 14) + '</button></td></tr>';
    }

    var rulesHTML = state.rules.length
      ? '<div class="table-wrap" style="margin-top:12px;border-top:1px solid var(--border)"><table class="data-table"><thead><tr><th>If description matches</th><th>Direction</th><th>Then category</th><th>Status</th><th>Created</th><th class="text-right"><span class="sr-only">Actions</span></th></tr></thead><tbody>' + state.rules.map(ruleRow).join('') + '</tbody></table></div>'
      : '<div class="table-empty">No saved rules yet. Confirm a pending transaction to create one.</div>';

    var builtinHTML = FL.rules.BUILTIN_RULES.map(function (r) {
      var cat = FL.categoryEngine.getCategory(r.categoryId, state);
      return '<div class="builtin-group"><div class="builtin-group-head"><span class="dot" style="background:' + esc(cat ? cat.color : '#94a3b8') + '"></span>' + esc(cat ? cat.name : r.categoryId) + ' <span class="muted" style="font-weight:400">· ' + esc(r.label) + ' · ' + (r.direction === 'any' ? 'debit or credit' : r.direction) + '</span></div><p>' + esc(r.keywords.join(' · ')) + '</p></div>';
    }).join('');

    container.innerHTML = '<div class="view-enter">' +
      '<div class="page-head"><div><h2>Categories &amp; Rules</h2><p>Manage categories and rules for automatic sorting.</p></div>' +
      '<div class="page-actions"><button type="button" class="btn btn-secondary btn-sm" id="add-rule-top">' + icon('plus', 15) + ' Add rule</button><button type="button" class="btn btn-primary btn-sm" id="add-cat-top">' + icon('plus', 15) + ' Add category</button></div></div>' +
      '<div class="section-head"><div><h2>Categories</h2><p>' + cats.length + ' categories' + (customCount ? ' · ' + customCount + ' custom' : '') + ' · built-in categories are read-only.</p></div></div>' +
      '<div class="category-grid">' + cards + '</div>' +
      '<div class="section-head"><div><h2>Saved rules</h2><p>' + state.rules.length + ' rule' + (state.rules.length === 1 ? '' : 's') + ' · run before built-in rules.</p></div><button type="button" class="btn btn-secondary btn-sm" id="add-rule-btn">' + icon('plus', 15) + ' Add rule</button></div>' +
      '<div class="card" style="overflow:hidden">' + rulesHTML + '</div>' +
      '<details class="card card-pad" style="margin-top:14px"><summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--ink)">Built-in rules · ' + FL.rules.BUILTIN_RULES.length + '</summary>' +
        '<div class="callout callout-info mt-2">' + icon('info', 16) + '<div><strong>Saved rules run first.</strong> Unclear transfers are never auto-assigned.</div></div>' +
        '<div class="builtin-grid mt-2">' + builtinHTML + '</div>' +
      '</details>' +
      '</div>';

    // Bind
    var addCat = function () { openCategoryModal(null, ctx); };
    var addRule = function () { openRuleModal(null, ctx); };
    ['add-cat-top'].forEach(function (id) { var b = container.querySelector('#' + id); if (b) b.addEventListener('click', addCat); });
    ['add-rule-top', 'add-rule-btn'].forEach(function (id) { var b = container.querySelector('#' + id); if (b) b.addEventListener('click', addRule); });
    container.querySelectorAll('.cat-edit').forEach(function (b) { b.addEventListener('click', function () { openCategoryModal(b.getAttribute('data-id'), ctx); }); });
    container.querySelectorAll('.cat-delete').forEach(function (b) { b.addEventListener('click', function () { confirmDeleteCategory(b.getAttribute('data-id'), ctx); }); });
    container.querySelectorAll('.rule-edit').forEach(function (b) { b.addEventListener('click', function () { openRuleModal(b.getAttribute('data-id'), ctx); }); });
    container.querySelectorAll('.rule-delete').forEach(function (b) { b.addEventListener('click', function () { confirmDeleteRule(b.getAttribute('data-id'), ctx); }); });
    container.querySelectorAll('[data-rule-toggle]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (btn.disabled) return;
        var id = btn.getAttribute('data-rule-toggle');
        btn.disabled = true;
        var res = await A().commit(function (next) {
          var r = next.rules.find(function (x) { return x.id === id; });
          if (!r) throw new Error('Rule not found.');
          r.enabled = r.enabled === false;
          return r.enabled;
        });
        if (res.ok) { A().showToast(res.result ? 'Rule enabled. It will apply to future matching transactions.' : 'Rule disabled. It will no longer be applied.', 'success'); A().rerender(); }
        else if (document.contains(btn)) btn.disabled = false;
      });
    });
  }

  /* ------------------------------ category modal ------------------------------ */

  function swatchesHTML(selected) {
    return FL.rules.PALETTE.map(function (c) { return '<button type="button" class="color-swatch' + (c.toLowerCase() === String(selected).toLowerCase() ? ' selected' : '') + '" data-color="' + c + '" style="background:' + c + '" aria-label="Choose color ' + c + '"></button>'; }).join('');
  }

  function openCategoryModal(existingId, ctx) {
    var state = A().getState();
    var existing = existingId ? state.customCategories.find(function (c) { return c.id === existingId; }) : null;
    if (existingId && !existing) { A().showToast('That custom category no longer exists.', 'error'); return; }
    var selectedColor = existing ? existing.color : FL.rules.PALETTE[5];
    var selectedKind = existing ? existing.kind : 'expense';
    var body = '<div class="field"><label for="cat-name">Category name</label><input class="input" id="cat-name" maxlength="40" placeholder="e.g. Investments, Pet care, Home loan" value="' + esc(existing ? existing.name : '') + '"><span class="hint">Names must be unique.</span></div>' +
      '<div class="form-grid mt-2">' +
        '<div class="field"><label for="cat-kind">Type</label><select class="select" id="cat-kind"' + (existing ? ' disabled' : '') + '>' +
          ['expense', 'income', 'excluded'].map(function (k) { return '<option value="' + k + '"' + (selectedKind === k ? ' selected' : '') + '>' + (k === 'expense' ? 'Expense (debits)' : k === 'income' ? 'Income (credits)' : 'Excluded (not income or spending)') + '</option>'; }).join('') +
        '</select><span class="hint" id="cat-kind-help">' + esc(KIND_HELP[selectedKind]) + (existing ? ' Type can\'t be changed later.' : '') + '</span></div>' +
        '<div class="field"><span class="field-label">Color</span><div class="color-swatches" id="cat-swatches">' + swatchesHTML(selectedColor) + '</div><input type="color" id="cat-color" value="' + esc(selectedColor) + '" aria-label="Pick a custom color" style="width:56px;height:32px;margin-top:6px;padding:2px;border:1px solid var(--border);border-radius:8px;background:var(--surface);cursor:pointer"></div>' +
      '</div>' +
      '<div class="callout callout-danger mt-2" id="cat-error" hidden style="margin-top:14px">' + icon('alert', 16) + '<div id="cat-error-text"></div></div>';
    var obj = A().openModal({
      title: existing ? 'Edit custom category' : 'Add a custom category',
      subtitle: existing ? 'Rename or recolor this category.' : 'Available in rules and reports.',
      bodyHTML: body,
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="cat-save">' + icon('check', 15) + ' ' + (existing ? 'Save changes' : 'Add category') + '</button>',
      onMount: function (modal, close) {
        var err = modal.querySelector('#cat-error'), errText = modal.querySelector('#cat-error-text');
        function showError(msg) { errText.textContent = msg; err.hidden = false; }
        var kindSel = modal.querySelector('#cat-kind');
        kindSel.addEventListener('change', function () { selectedKind = kindSel.value; modal.querySelector('#cat-kind-help').textContent = KIND_HELP[selectedKind] || ''; });
        var colorInput = modal.querySelector('#cat-color');
        function syncSwatches() { modal.querySelectorAll('.color-swatch').forEach(function (s) { s.classList.toggle('selected', s.getAttribute('data-color').toLowerCase() === selectedColor.toLowerCase()); }); }
        modal.querySelectorAll('.color-swatch').forEach(function (s) {
          s.addEventListener('click', function () { selectedColor = s.getAttribute('data-color'); colorInput.value = selectedColor; syncSwatches(); });
        });
        colorInput.addEventListener('input', function () { selectedColor = colorInput.value; syncSwatches(); });
        var saveBtn = modal.querySelector('#cat-save');
        saveBtn.addEventListener('click', async function () {
          if (saveBtn.disabled) return;
          var name = modal.querySelector('#cat-name').value.trim();
          var fields = { name: name, kind: existing ? existing.kind : selectedKind, color: selectedColor };
          var valid = FL.categoryEngine.validateCustomCategory(fields, state, existing ? existing.id : null);
          if (!valid.ok) { showError(valid.error); return; }
          saveBtn.disabled = true;
          var res = await A().commit(function (next) {
            if (existing) {
              var c = next.customCategories.find(function (x) { return x.id === existing.id; });
              if (!c) throw new Error('Category not found.');
              c.name = valid.category.name; c.color = valid.category.color;
            } else {
              next.customCategories.push(FL.categoryEngine.makeCustomCategory({ name: valid.category.name, kind: valid.category.kind, color: valid.category.color, order: 300 + next.customCategories.length }));
            }
          });
          if (res.ok) { close(); A().showToast(existing ? 'Category updated' : 'Category added', 'success'); A().rerender(); }
          else if (document.contains(saveBtn)) saveBtn.disabled = false;
        });
      }
    });
    return obj;
  }

  function confirmDeleteCategory(id, ctx) {
    var state = A().getState();
    var cat = state.customCategories.find(function (c) { return c.id === id; });
    if (!cat) return;
    var used = 0, rules = 0;
    state.statements.forEach(function (s) { (s.transactions || []).forEach(function (t) { if (t.categoryId === id) used++; }); });
    state.rules.forEach(function (r) { if (r.categoryId === id) rules++; });
    var warning = used || rules ? '<div class="callout callout-warning mt-2">' + icon('alert', 16) + '<div>' + (used ? '<strong>' + used + ' transaction' + (used === 1 ? '' : 's') + '</strong> will become <strong>Uncategorized</strong>. ' : '') + (rules ? '<strong>' + rules + ' rule' + (rules === 1 ? '' : 's') + '</strong> will be deleted.' : '') + '</div></div>' : '';
    A().openModal({
      title: 'Delete “' + cat.name + '”?', subtitle: 'Transactions are kept and become Uncategorized.',
      bodyHTML: warning,
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="cat-delete-confirm">' + icon('trash', 15) + ' Delete category</button>',
      onMount: function (modal, close) {
        var delBtn = modal.querySelector('#cat-delete-confirm');
        delBtn.addEventListener('click', async function () {
          if (delBtn.disabled) return;
          delBtn.disabled = true;
          var res = await A().commit(function (next) {
            next.customCategories = next.customCategories.filter(function (c) { return c.id !== id; });
            next.rules = next.rules.filter(function (r) { return r.categoryId !== id; });
            next.statements.forEach(function (s) {
              s.transactions = s.transactions.map(function (t) {
                if (t.categoryId === id) return FL.categoryEngine.unresolveTransaction(t, 'Category “' + cat.name + '” was deleted. Choose a new category.');
                return t;
              });
            });
            return used;
          });
          if (res.ok) { close(); A().showToast('Category deleted' + (used ? ' · ' + used + ' to review' : ''), used ? 'info' : 'success'); A().rerender(); }
          else if (document.contains(delBtn)) delBtn.disabled = false;
        });
      }
    });
  }

  /* ------------------------------ rule modal ------------------------------ */

  function ruleCategoryOptions(direction, selectedId) {
    var state = A().getState();
    var cats = FL.categoryEngine.getCategories(state).filter(function (c) { return !c.system; }).sort(function (a, b) { return (a.order || 500) - (b.order || 500) || a.name.localeCompare(b.name); });
    var allowed;
    if (direction === 'debit') allowed = cats.filter(function (c) { return FL.categoryEngine.isCompatible(c, 'debit'); });
    else if (direction === 'credit') allowed = cats.filter(function (c) { return FL.categoryEngine.isCompatible(c, 'credit'); });
    else allowed = cats.filter(function (c) { return FL.categoryEngine.isCompatible(c, 'debit') || FL.categoryEngine.isCompatible(c, 'credit'); });
    var html = '<option value="">Choose a category…</option>' + allowed.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (selectedId === c.id ? ' selected' : '') + '>' + esc(c.name) + ' · ' + esc(KIND_LABEL[c.kind] || c.kind) + '</option>';
    }).join('');
    return html;
  }

  function openRuleModal(existingId, ctx) {
    var state = A().getState();
    var existing = existingId ? state.rules.find(function (r) { return r.id === existingId; }) : null;
    if (existingId && !existing) { A().showToast('That rule no longer exists.', 'error'); return; }
    var direction = existing ? existing.direction : 'any';
    var selectedCategory = existing ? existing.categoryId : '';
    var body = '<div class="field"><label for="rule-pattern">When description matches</label><input class="input" id="rule-pattern" maxlength="200" placeholder="e.g. SWIGGY INSTAMART" value="' + esc(existing ? existing.pattern : '') + '"><span class="hint">Matches the original narration. “Contains”, “Equals” and “Starts with” ignore case and punctuation.</span></div>' +
      '<div class="form-grid mt-2">' +
        '<div class="field"><label for="rule-match">Match type</label><select class="select" id="rule-match">' + Object.keys(MATCH_LABEL).map(function (k) { return '<option value="' + k + '"' + ((existing ? existing.match : 'contains') === k ? ' selected' : '') + '>' + MATCH_LABEL[k] + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label for="rule-direction">Transaction direction</label><select class="select" id="rule-direction">' + Object.keys(DIR_LABEL).map(function (k) { return '<option value="' + k + '"' + (direction === k ? ' selected' : '') + '>' + DIR_LABEL[k] + '</option>'; }).join('') + '</select><span class="hint">“Any” only applies where the category fits.</span></div>' +
      '</div>' +
      '<div class="field mt-2"><label for="rule-category">Assign category</label><select class="select" id="rule-category">' + ruleCategoryOptions(direction, selectedCategory) + '</select></div>' +
      '<div class="mt-2"><label class="checkbox-row"><input type="checkbox" id="rule-apply-now" checked><span>Apply to other pending matches now<small>Only unresolved transactions change.</small></span></label></div>' +
      '<div class="callout callout-danger mt-2" id="rule-error" hidden>' + icon('alert', 16) + '<div id="rule-error-text"></div></div>' +
      '<div class="callout callout-info mt-2">' + icon('info', 16) + '<div>Rules run newest first and target one category each.</div></div>';
    A().openModal({
      title: existing ? 'Edit saved rule' : 'Add a categorisation rule',
      subtitle: 'Runs before built-in rules.',
      size: 'lg', bodyHTML: body,
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-primary" id="rule-save">' + icon('check', 15) + ' ' + (existing ? 'Save rule' : 'Save rule') + '</button>',
      onMount: function (modal, close) {
        var err = modal.querySelector('#rule-error'), errText = modal.querySelector('#rule-error-text');
        var dirSel = modal.querySelector('#rule-direction'), catSel = modal.querySelector('#rule-category');
        dirSel.addEventListener('change', function () {
          direction = dirSel.value;
          var prev = catSel.value;
          catSel.innerHTML = ruleCategoryOptions(direction, prev);
          if (!catSel.value) catSel.value = '';
        });
        var ruleSaveBtn = modal.querySelector('#rule-save');
        ruleSaveBtn.addEventListener('click', async function () {
          if (ruleSaveBtn.disabled) return;
          err.hidden = true;
          var fields = {
            pattern: modal.querySelector('#rule-pattern').value.trim(),
            match: modal.querySelector('#rule-match').value,
            direction: dirSel.value,
            categoryId: catSel.value
          };
          var valid = FL.categoryEngine.validateRule(fields, state);
          if (!valid.ok) { errText.textContent = valid.error; err.hidden = false; return; }
          var applyNow = modal.querySelector('#rule-apply-now').checked;
          var now = new Date().toISOString();
          var result = { applied: 0, created: false, updated: false };
          ruleSaveBtn.disabled = true;
          var res = await A().commit(function (next) {
            var rule;
            if (existing) {
              rule = next.rules.find(function (r) { return r.id === existing.id; });
              if (!rule) throw new Error('Rule not found.');
              rule.pattern = valid.rule.pattern; rule.match = valid.rule.match; rule.direction = valid.rule.direction; rule.categoryId = valid.rule.categoryId;
              result.updated = true;
            } else {
              rule = FL.categoryEngine.makeRule(valid.rule);
              next.rules.unshift(rule);
              result.created = true;
            }
            if (applyNow) {
              next.statements.forEach(function (s) {
                var r = FL.categoryEngine.applyRuleToTransactions(s.transactions, rule, next, { now: now });
                s.transactions = r.transactions; result.applied += r.changedCount;
              });
            }
          });
          if (res.ok) {
            close();
            A().showToast((existing ? 'Rule updated' : 'Rule saved') + (result.applied ? ' · ' + result.applied + ' pending updated' : ''), 'success');
            A().rerender();
          }
          else if (document.contains(ruleSaveBtn)) ruleSaveBtn.disabled = false;
        });
      }
    });
  }

  function confirmDeleteRule(id, ctx) {
    var state = A().getState();
    var rule = state.rules.find(function (r) { return r.id === id; });
    if (!rule) return;
    var cat = FL.categoryEngine.getCategory(rule.categoryId, state);
    A().openModal({
      title: 'Delete this saved rule?', subtitle: 'Existing categories stay as they are.',
      bodyHTML: '<div class="modal-txn-context"><div><div class="ctx-meta">Rule</div><div class="ctx-desc"><span class="rule-pattern">' + esc(rule.pattern) + '</span> → ' + esc(cat ? cat.name : rule.categoryId) + ' · ' + esc(MATCH_LABEL[rule.match] || rule.match) + ' · ' + esc(DIR_LABEL[rule.direction] || rule.direction) + '</div></div></div>',
      footerHTML: '<button type="button" class="btn btn-secondary" data-modal-close>Cancel</button><button type="button" class="btn btn-danger" id="rule-delete-confirm">' + icon('trash', 15) + ' Delete rule</button>',
      onMount: function (modal, close) {
        var ruleDelBtn = modal.querySelector('#rule-delete-confirm');
        ruleDelBtn.addEventListener('click', async function () {
          if (ruleDelBtn.disabled) return;
          ruleDelBtn.disabled = true;
          var res = await A().commit(function (next) { next.rules = next.rules.filter(function (r) { return r.id !== id; }); });
          if (res.ok) { close(); A().showToast('Rule deleted', 'success'); A().rerender(); }
          else if (document.contains(ruleDelBtn)) ruleDelBtn.disabled = false;
        });
      }
    });
  }

  FL.categoriesView = { renderView: renderView, openCategoryModal: openCategoryModal, openRuleModal: openRuleModal, KIND_LABEL: KIND_LABEL, MATCH_LABEL: MATCH_LABEL, DIR_LABEL: DIR_LABEL };
})(typeof window !== 'undefined' ? window : globalThis);
