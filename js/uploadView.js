/* FinLens — Upload Statement: dropzone, parsing, preview, metadata editor, duplicate review, import */
(function (root) {
  'use strict';
  var FL = root.FinLens = root.FinLens || {};
  var draft = null, fileInfo = null, error = null, parsing = false, dupResults = [], includeFlags = [], parseToken = 0, pendingBuffer = null;

  function A() { return FL.app; }
  function U() { return FL.utils; }
  function icon(name, size, cls) { return A().icon(name, size, cls); }
  function esc(v) { return U().escapeHtml(v); }

  function reset() {
    parseToken++;
    draft = null; fileInfo = null; error = null; parsing = false; dupResults = []; includeFlags = []; pendingBuffer = null;
  }

  function isPasswordError(e) {
    return !!(e && (e.requiresPassword || e.code === 'pdf_password_required' || e.code === 'pdf_password_incorrect'));
  }

  function existingTxns() {
    var out = [];
    (A().getState().statements || []).forEach(function (s) { (s.transactions || []).forEach(function (t) { out.push(t); }); });
    return out;
  }

  function sourceLabel(src) {
    if (src === 'statement') return 'Statement';
    if (src === 'derived') return 'Derived';
    if (src === 'manual') return 'Manual';
    return 'Not available';
  }

  function totalIncluded() {
    var d = 0, c = 0, n = 0;
    (draft ? draft.transactions : []).forEach(function (t, i) {
      if (!includeFlags[i]) return;
      n++; d += t.debitPaise || 0; c += t.creditPaise || 0;
    });
    return { debit: d, credit: c, count: n };
  }

  function duplicateCounts() {
    var totals = { strongExcluded: 0, strongIncluded: 0, weakIncluded: 0, weakExcluded: 0, any: 0 };
    dupResults.forEach(function (r, i) {
      if (!r) return;
      totals.any++;
      if (r.strength === 'strong') { if (includeFlags[i]) totals.strongIncluded++; else totals.strongExcluded++; }
      else { if (includeFlags[i]) totals.weakIncluded++; else totals.weakExcluded++; }
    });
    return totals;
  }

  /* Parse a file buffer. `password` is only forwarded for the in-memory PDF.js unlock attempt,
   * cleared from this frame right after parsing, and never stored in module/draft/error state. */
  async function parseBuffer(token, meta, buf, password) {
    parsing = true;
    error = null;
    draft = null; dupResults = []; includeFlags = [];
    renderInto(A().getViewRoot());
    var state = A().getState();
    var result;
    // PDF.js transfers (detaches) the buffer it is given, so hand it a copy and keep `buf` intact
    // for a possible password retry.
    var isPdf = /\.pdf$/i.test(String(meta.name || ''));
    var parserBuf = isPdf ? buf.slice(0) : buf;
    try {
      result = await FL.parser.parseFile({ arrayBuffer: parserBuf, name: meta.name, size: meta.size, dateOrder: state.settings.dateOrder, pdfjs: (typeof window !== 'undefined' ? window.pdfjsLib : undefined), password: password });
    } catch (e) {
      result = { ok: false, error: { code: 'parse_failed', message: 'The file could not be read: ' + (e && e.message || e), details: [], warnings: [], suggestions: ['Try exporting the statement again, or use CSV/Excel instead.'] } };
    }
    parserBuf = null;
    password = null;
    if (token !== parseToken) return; // cancelled/reset while parsing
    parsing = false;
    if (!result || !result.ok) {
      error = (result && result.error) || { code: 'parse_failed', message: 'The statement could not be parsed.', details: [], warnings: [], suggestions: [] };
      draft = null;
      // Keep the file bytes only for password retries; any other failure releases them.
      pendingBuffer = isPasswordError(error) ? buf : null;
      if (A().getView() === 'upload') renderInto(A().getViewRoot());
      return;
    }
    pendingBuffer = null;
    draft = result.draft;
    var existing = existingTxns();
    dupResults = FL.duplicates.findDuplicates(draft.transactions, existing).results;
    includeFlags = draft.transactions.map(function (t, i) { var r = dupResults[i]; return r ? r.defaultInclude !== false : true; });
    if (A().getView() === 'upload') renderInto(A().getViewRoot());
  }

  async function handleFile(file) {
    if (!file) return;
    var token = ++parseToken;
    pendingBuffer = null;
    draft = null; error = null; dupResults = []; includeFlags = [];
    fileInfo = { name: file.name || 'statement', size: file.size || 0 };
    parsing = true;
    renderInto(A().getViewRoot());
    var buf;
    try {
      buf = await file.arrayBuffer();
    } catch (e) {
      if (token !== parseToken) return;
      parsing = false;
      error = { code: 'parse_failed', message: 'The file could not be read: ' + (e && e.message || e), details: [], warnings: [], suggestions: ['Try exporting the statement again, or use CSV/Excel instead.'] };
      if (A().getView() === 'upload') renderInto(A().getViewRoot());
      return;
    }
    if (token !== parseToken) return;
    await parseBuffer(token, fileInfo, buf, undefined);
  }

  /* ------------------------------ HTML builders ------------------------------ */

  function pageHead(html) {
    return '<div class="page-head"><div><h2>Upload Statement</h2><p>Import a statement. Check the preview, then categorize.</p></div></div>' + html;
  }

  function uploadLandingHTML() {
    return '<div class="upload-layout">' +
      '<div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Upload a bank statement. Drag and drop a PDF, CSV, XLS or XLSX file here, or press Enter to browse.">' +
        '<input type="file" id="file-input" accept=".pdf,.csv,.xls,.xlsx,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Choose a bank statement file">' +
        '<span class="dropzone-icon">' + icon('upload', 24) + '</span>' +
        '<h2>Drop your statement here</h2>' +
        '<p>or click to browse. Processed on this computer.</p>' +
        '<div class="format-pills"><span class="format-pill">PDF</span><span class="format-pill">CSV</span><span class="format-pill">XLS</span><span class="format-pill">XLSX</span><span class="format-pill">up to 25 MB</span></div>' +
      '</div>' +
      '<div class="upload-steps">' +
        '<div class="step-card"><span class="step-num">1</span><div><strong>Upload</strong><p>One statement per month.</p></div></div>' +
        '<div class="step-card"><span class="step-num">2</span><div><strong>Preview</strong><p>Check rows, balances and duplicates.</p></div></div>' +
        '<div class="step-card"><span class="step-num">3</span><div><strong>Categorize</strong><p>Confirm unclear transfers.</p></div></div>' +
        '<div class="step-card"><span class="step-num">4</span><div><strong>Export</strong><p>Download the PDF report.</p></div></div>' +
      '</div>' +
      '<div class="card card-pad upload-note-card"><div class="card-head" style="padding:0"><div><h3>Format notes</h3><p>When unsure, FinLens stops instead of guessing.</p></div></div><div class="upload-note-grid" style="margin-top:12px">' +
        '<div class="upload-note">' + icon('file', 16) + '<div><strong>CSV &amp; Excel</strong>Most reliable. Column headings are detected automatically.</div></div>' +
        '<div class="upload-note">' + icon('eye', 16) + '<div><strong>Text PDFs</strong>Supports common column layouts. Always check the preview.</div></div>' +
        '<div class="upload-note">' + icon('alert', 16) + '<div><strong>Scanned PDFs</strong>Not supported (no OCR). Export CSV or Excel instead.</div></div>' +
      '</div></div>' +
    '</div>';
  }

  function passwordPromptHTML() {
    return '<form id="pdf-password-form" class="pdf-password-form" novalidate>' +
      '<label class="field-label" for="pdf-password">PDF password</label>' +
      '<div class="pdf-password-row">' +
        '<input class="input" id="pdf-password" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Enter password" aria-describedby="pdf-password-help" aria-required="true">' +
        '<button type="submit" class="btn btn-primary" id="pdf-unlock-btn">' + icon('shield', 16) + ' Unlock PDF</button>' +
      '</div>' +
      '<p class="pdf-password-help small muted" id="pdf-password-help">Used only to unlock this PDF. Never saved to the database, browser or logs.</p>' +
      '<div class="callout callout-danger pdf-password-inline" id="pdf-password-error" role="alert" hidden></div>' +
    '</form>';
  }

  function errorHTML() {
    var e = error || {};
    var passwordError = isPasswordError(e);
    var heading = "Couldn't read this statement";
    if (passwordError) heading = e.code === 'pdf_password_incorrect' ? 'Could not unlock this PDF' : 'This PDF needs a password';
    var fallbackMsg = passwordError
      ? (e.code === 'pdf_password_incorrect' ? 'That password did not unlock this PDF. Check it and try again.' : 'This PDF is password-protected. Enter its password to unlock it.')
      : 'The statement could not be parsed.';
    var details = (e.details || []).map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('');
    var sugs = (e.suggestions || []).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return pageHead('<div class="card error-panel" role="alert"><div class="error-panel-head"><span class="error-panel-ico">' + icon('alert', 19) + '</span><div><h3>' + esc(heading) + '</h3><p>' + esc(e.message || fallbackMsg) + '</p></div></div><div class="error-body">' +
      '<div class="small muted">No data was changed. Nothing was imported.</div>' +
      (passwordError ? passwordPromptHTML() : '') +
      (details ? '<div><div class="field-label">Details</div><ul class="error-detail-list">' + details + '</ul></div>' : '') +
      (sugs ? '<div><div class="field-label">Try this</div><ul class="error-detail-list">' + sugs + '</ul></div>' : '') +
      '<div><span class="error-code">' + esc(e.code || 'parse_failed') + '</span></div>' +
      '<div class="flex gap-1 wrap"><button type="button" class="btn btn-primary" id="err-choose">' + icon('upload', 16) + ' Choose another file</button><button type="button" class="btn btn-secondary" id="err-settings">' + icon('calendar', 16) + ' Date settings</button></div>' +
    '</div></div>');
  }

  function metaField(id, label, value, type, extra) {
    return '<div class="field' + (extra && extra.span ? ' field-span-2' : '') + '"><label for="' + id + '">' + esc(label) + (extra && extra.source ? ' <span class="source-label ' + esc(extra.source.key) + '" id="' + id + '-src">' + esc(extra.source.label) + '</span>' : '') + '</label><input class="input" id="' + id + '" type="' + (type || 'text') + '" value="' + esc(value) + '"' + (extra && extra.placeholder ? ' placeholder="' + esc(extra.placeholder) + '"' : '') + '></div>';
  }

  function duplicateBadge(r, included, txn) {
    if (!r) return '<span class="badge badge-positive">' + icon('check', 12) + ' New</span>';
    var tip = r.reason ? ' title="' + esc(r.reason) + '"' : '';
    if (r.strength === 'strong') {
      return included ? '<span class="badge badge-warning"' + tip + '>' + icon('alert', 12) + ' Duplicate · included</span>' : '<span class="badge badge-warning"' + tip + '>' + icon('alert', 12) + ' Duplicate · excluded</span>';
    }
    return included ? '<span class="badge badge-warning"' + tip + '>' + icon('alert', 12) + ' Possible duplicate</span>' : '<span class="badge badge-neutral"' + tip + '>Possible duplicate · excluded</span>';
  }

  function previewHTML() {
    var m = draft.meta;
    var existingMonths = FL.calculations.getAvailableMonths(A().getState());
    var monthHint = 'All ' + draft.transactions.length + ' transactions go into this month.';
    var monthWarning = '';
    if (draft.multiMonth || (m.periodFrom && m.periodTo && U().monthKeyFromISO(m.periodFrom) !== U().monthKeyFromISO(m.periodTo))) {
      monthWarning = '<div class="callout callout-warning">' + icon('alert', 16) + '<div><strong>This period spans multiple months.</strong> All rows go into the report month you choose.</div></div>';
    }
    var warnings = (draft.extraction.warnings || []).map(function (w) { return '<div class="callout callout-warning">' + icon('alert', 16) + '<div>' + esc(w) + '</div></div>'; }).join('');
    var dups = duplicateCounts();
    var inc = totalIncluded();
    var dupBanner = '';
    if (dups.any > 0) {
      dupBanner = '<div class="callout callout-warning">' + icon('alert', 16) + '<div><strong>' + dups.any + ' duplicate row' + (dups.any === 1 ? '' : 's') + ' found.</strong> Strong matches (same reference or balance) are unticked; possible duplicates stay ticked for review. Use Include to override.</div></div>';
    }
    var rowsHTML = draft.transactions.map(function (t, i) {
      var r = dupResults[i] || null;
      var included = !!includeFlags[i];
      var classes = [];
      if (r) classes.push('row-duplicate');
      if (!included) classes.push('row-excluded');
      return '<tr class="' + classes.join(' ') + '" data-pv-row="' + i + '">' +
        '<td class="include-cell"><input type="checkbox" data-pv-include="' + i + '" ' + (included ? 'checked' : '') + ' aria-label="Include row ' + (i + 1) + ' in import"' + (r ? ' title="' + esc(r.reason) + '"' : '') + '></td>' +
        '<td class="row-num">' + (i + 1) + '</td>' +
        '<td class="nowrap">' + esc(U().formatDate(t.date)) + '<div class="small muted">' + esc(t.dateRaw) + '</div></td>' +
        '<td class="desc-cell"><div class="desc-text">' + esc(t.description) + '</div></td>' +
        '<td class="text-right amount ' + (t.debitPaise > 0 ? 'debit' : 'zero') + '">' + (t.debitPaise > 0 ? esc(U().formatINR(t.debitPaise)) : '—') + '</td>' +
        '<td class="text-right amount ' + (t.creditPaise > 0 ? 'credit' : 'zero') + '">' + (t.creditPaise > 0 ? esc(U().formatINR(t.creditPaise)) : '—') + '</td>' +
        '<td class="text-right amount nowrap">' + (t.balancePaise === null ? '—' : esc(U().formatINR(t.balancePaise))) + '</td>' +
        '<td class="small nowrap">' + (t.reference ? esc(t.reference) : '—') + '</td>' +
        '<td>' + duplicateBadge(r, included, t) + '</td></tr>';
    }).join('');
    var op = m.openingBalancePaise;
    var cl = m.closingBalancePaise;
    var fmtBal = function (p) { return p === null || p === undefined ? '' : U().paiseToNumber(p).toFixed(2); };

    return pageHead(
      '<div class="card card-pad" style="margin-bottom:14px"><div class="file-summary"><span class="file-ico">' + icon('file', 19) + '</span><div class="grow"><div class="file-name">' + esc(fileInfo.name) + '</div><div class="file-meta">' + esc([U().formatBytes(fileInfo.size), String(draft.format || '').toUpperCase(), draft.extraction.pages ? draft.extraction.pages + ' pages' : null].filter(Boolean).join(' · ')) + '</div></div><span class="badge badge-info">Preview</span><button type="button" class="btn btn-secondary btn-sm" id="pv-start-over">' + icon('refresh', 15) + ' Change file</button></div>' +
        '<div class="preview-warnings">' + monthWarning + warnings + dupBanner + '</div>' +
        '<div class="preview-stat-row"><span class="preview-stat">Extracted <strong>' + draft.transactions.length + '</strong></span><span class="preview-stat">Selected <strong id="pv-included-count">' + inc.count + '</strong></span><span class="preview-stat">Selected debits <strong id="pv-included-debit">' + esc(U().formatINR(inc.debit)) + '</strong></span><span class="preview-stat">Selected credits <strong id="pv-included-credit">' + esc(U().formatINR(inc.credit)) + '</strong></span>' + (dups.any ? '<span class="preview-stat">Duplicates <strong>' + dups.any + '</strong></span>' : '') + (draft.stats && draft.stats.skippedCount ? '<span class="preview-stat">Skipped <strong>' + draft.stats.skippedCount + '</strong></span>' : '') + '</div>' +
      '</div>' +
      '<div class="card card-pad" style="margin-bottom:14px"><div class="card-head" style="padding:0 0 12px"><div><h3>Statement details</h3><p>Check the details. Editing a balance marks it Manual.</p></div></div>' +
        '<div class="preview-meta-grid">' +
          metaField('pv-month', 'Report month', m.reportMonth || '', 'month', { placeholder: 'YYYY-MM' }) +
          metaField('pv-from', 'Period from', m.periodFrom || '', 'date') +
          metaField('pv-to', 'Period to', m.periodTo || '', 'date') +
          metaField('pv-bank', 'Bank', m.bankName || '', 'text', { placeholder: 'Not detected' }) +
          metaField('pv-account', 'Account label', m.accountLabel || '', 'text', { span: true, placeholder: 'Optional label to recognise this account' }) +
          metaField('pv-opening', 'Opening balance (₹)', fmtBal(op), 'text', { source: { key: m.openingBalanceSource || '', label: sourceLabel(m.openingBalanceSource) }, placeholder: 'Not available' }) +
          metaField('pv-closing', 'Closing balance (₹)', fmtBal(cl), 'text', { source: { key: m.closingBalanceSource || '', label: sourceLabel(m.closingBalanceSource) }, placeholder: 'Not available' }) +
        '</div>' +
        '<div class="small muted" style="margin-top:10px" id="pv-month-hint">' + esc(monthHint) + '</div>' +
        '<div class="callout callout-danger" id="pv-balance-error" hidden style="margin-top:12px">' + icon('alert', 16) + '<div id="pv-balance-error-text"></div></div>' +
      '</div>' +
      '<div class="section-head"><div><h2>Extracted transactions</h2><p>Check rows before importing. Nothing is saved yet.</p></div></div>' +
      '<div class="card table-card"><div class="table-wrap"><table class="data-table preview-table" aria-label="Preview of extracted transactions"><thead><tr><th class="include-cell">Include</th><th>#</th><th>Date</th><th>Description</th><th class="text-right">Debit</th><th class="text-right">Credit</th><th class="text-right">Balance</th><th>Ref / UTR</th><th>Status</th></tr></thead><tbody>' + rowsHTML + '</tbody></table></div>' +
        '<div class="preview-more"><span id="pv-more-info">' + (inc.count === draft.transactions.length ? 'All rows selected.' : inc.count + ' of ' + draft.transactions.length + ' rows selected.') + '</span><span id="pv-override-note">' + (dups.strongIncluded ? dups.strongIncluded + ' strong duplicate' + (dups.strongIncluded === 1 ? '' : 's') + ' included by override.' : 'Nothing is saved yet.') + '</span></div>' +
      '</div>' +
      '<div class="preview-actions"><div class="preview-actions-info"><strong id="pv-footer-count">' + inc.count + '</strong> transaction' + (inc.count === 1 ? '' : 's') + ' into <strong>' + esc(m.reportMonth ? U().monthLabel(m.reportMonth) : 'no month selected') + '</strong></div>' +
        '<div class="preview-actions-btns"><button type="button" class="btn btn-secondary" id="pv-cancel">Cancel</button><button type="button" class="btn btn-primary" id="pv-import"' + (inc.count === 0 ? ' disabled' : '') + '>' + icon('check', 16) + ' <span id="pv-import-label">Import ' + inc.count + ' transaction' + (inc.count === 1 ? '' : 's') + '</span></button></div></div>'
    );
  }

  /* ------------------------------ binding ------------------------------ */

  function bindDropzone(root) {
    var dz = root.querySelector('#dropzone'), input = root.querySelector('#file-input');
    if (!dz || !input) return;
    input.addEventListener('change', function () { var f = input.files && input.files[0]; input.value = ''; if (f) handleFile(f); });
    dz.addEventListener('click', function (e) { if (e.target !== input) input.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); dz.classList.add('dragover'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); dz.classList.remove('dragover'); }); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); e.stopPropagation(); dz.classList.remove('dragover'); var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); });
  }

  function updateSummaryDOM(root) {
    if (!draft) return;
    var inc = totalIncluded();
    var dups = duplicateCounts();
    var el;
    if ((el = root.querySelector('#pv-included-count'))) el.textContent = inc.count;
    if ((el = root.querySelector('#pv-included-debit'))) el.textContent = U().formatINR(inc.debit);
    if ((el = root.querySelector('#pv-included-credit'))) el.textContent = U().formatINR(inc.credit);
    if ((el = root.querySelector('#pv-footer-count'))) el.textContent = inc.count;
    if ((el = root.querySelector('#pv-import-label'))) el.textContent = 'Import ' + inc.count + ' transaction' + (inc.count === 1 ? '' : 's');
    if ((el = root.querySelector('#pv-import'))) el.disabled = inc.count === 0;
    if ((el = root.querySelector('#pv-more-info'))) el.textContent = inc.count === draft.transactions.length ? 'All rows selected.' : inc.count + ' of ' + draft.transactions.length + ' rows selected.';
    if ((el = root.querySelector('#pv-override-note'))) el.textContent = dups.strongIncluded ? dups.strongIncluded + ' strong duplicate' + (dups.strongIncluded === 1 ? '' : 's') + ' included by override.' : 'Nothing is saved yet.';
    if ((el = root.querySelector('#pv-month-hint'))) el.textContent = 'All ' + draft.transactions.length + ' transactions go into this month.';
  }

  function bindPreview(root) {
    var rerendering = false;
    function rerenderFrom(el) {
      if (rerendering) return;
      rerendering = true;
      try {
        if (el && document.activeElement === el && typeof el.blur === 'function') el.blur();
        renderInto(root);
      } finally { rerendering = false; }
    }
    var so = root.querySelector('#pv-start-over'); if (so) so.addEventListener('click', function () { reset(); renderInto(root); });
    var cancel = root.querySelector('#pv-cancel'); if (cancel) cancel.addEventListener('click', function () { reset(); renderInto(root); });

    var monthInput = root.querySelector('#pv-month');
    if (monthInput) monthInput.addEventListener('change', function () {
      var v = monthInput.value;
      if (!U().isValidMonthKey(v)) { A().showToast('Choose a valid report month.', 'error'); monthInput.value = draft.meta.reportMonth || ''; return; }
      draft.meta.reportMonth = v; draft.suggestedMonthKey = v;
      rerenderFrom(monthInput);
    });
    var bankInput = root.querySelector('#pv-bank'); if (bankInput) bankInput.addEventListener('input', function () { draft.meta.bankName = bankInput.value.trim() || null; draft.extraction._dirty = true; });
    var acctInput = root.querySelector('#pv-account'); if (acctInput) acctInput.addEventListener('input', function () { draft.meta.accountLabel = acctInput.value.trim(); });
    var fromInput = root.querySelector('#pv-from'); if (fromInput) fromInput.addEventListener('change', function () { draft.meta.periodFrom = fromInput.value || null; });
    var toInput = root.querySelector('#pv-to'); if (toInput) toInput.addEventListener('change', function () { draft.meta.periodTo = toInput.value || null; });

    function bindBalance(id, key, sourceKey) {
      var input = root.querySelector('#' + id); if (!input) return;
      input.addEventListener('change', function () {
        var errEl = root.querySelector('#pv-balance-error'), errText = root.querySelector('#pv-balance-error-text');
        var raw = input.value.trim();
        if (raw === '') {
          draft.meta[key] = null; draft.meta[sourceKey] = null; errEl.hidden = true; rerenderFrom(input); return;
        }
        var parsed = U().parseAmount(raw);
        if (!parsed.ok) {
          errText.textContent = 'Enter a valid balance amount in rupees (for example 125000.50). This value was not saved to the preview.';
          errEl.hidden = false; return;
        }
        draft.meta[key] = parsed.negative ? -parsed.paise : parsed.paise;
        draft.meta[sourceKey] = 'manual';
        errEl.hidden = true; rerenderFrom(input);
      });
    }
    bindBalance('pv-opening', 'openingBalancePaise', 'openingBalanceSource');
    bindBalance('pv-closing', 'closingBalancePaise', 'closingBalanceSource');

    root.querySelectorAll('[data-pv-include]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var i = Number(cb.getAttribute('data-pv-include'));
        includeFlags[i] = cb.checked;
        var row = cb.closest('tr'); if (row) {
          row.classList.toggle('row-excluded', !cb.checked);
          var badgeCell = row.cells && row.cells.length ? row.cells[row.cells.length - 1] : null;
          if (badgeCell) badgeCell.innerHTML = duplicateBadge(dupResults[i] || null, cb.checked, draft.transactions[i]);
        }
        updateSummaryDOM(root);
      });
    });

    var importBtn = root.querySelector('#pv-import'); if (importBtn) importBtn.addEventListener('click', doImport);
  }

  async function doImport() {
    if (!draft) return;
    var rootEl = A().getViewRoot();
    var importBtn = rootEl ? rootEl.querySelector('#pv-import') : null;
    if (importBtn && importBtn.disabled) return;
    var state = A().getState();
    var includedTxns = [];
    draft.transactions.forEach(function (t, i) {
      if (!includeFlags[i]) return;
      var r = dupResults[i];
      var clone = JSON.parse(JSON.stringify(t));
      clone.id = clone.id || U().uid('txn');
      clone.included = true;
      if (r && r.strength === 'weak') { clone.duplicateSuspect = true; clone.duplicateOf = r.duplicateOf || null; }
      else { clone.duplicateSuspect = false; clone.duplicateOf = null; }
      if (r && r.strength === 'strong') { clone.raw = Object.assign({}, clone.raw || {}, { duplicateOverride: true, duplicateReason: r.reason }); }
      clone.isSample = false;
      includedTxns.push(clone);
    });
    if (!includedTxns.length) { A().showToast('No transactions are selected for import.', 'error'); return; }
    var stId = U().uid('st');
    var monthKey = draft.meta.reportMonth;
    var categorized = FL.categoryEngine.categorizeAll(includedTxns, state.rules, state);
    categorized.forEach(function (t) { t.statementId = stId; t.monthKey = monthKey; t.raw = Object.assign({}, t.raw || {}, { importedFrom: fileInfo.name, statementParser: draft.parser, statementLayout: draft.extraction.layout || null }); });
    var meta = Object.assign({}, draft.meta, { reportMonth: monthKey });
    var statement = {
      id: stId, fileName: fileInfo.name, format: draft.format, fileSize: fileInfo.size, importedAt: new Date().toISOString(),
      parser: draft.parser, isSample: false, meta: meta, transactions: categorized,
      extraction: { warnings: (draft.extraction.warnings || []).slice(), rowIssues: [], pages: draft.extraction.pages || null, sheetName: draft.extraction.sheetName || null, layout: draft.extraction.layout || null }
    };
    if (importBtn) importBtn.disabled = true;
    var res = await A().commit(function (next) {
      next.statements.push(statement);
      next.settings.activeMonth = monthKey;
    });
    if (!res.ok) { // commit already showed error toast; stay in preview
      if (importBtn && document.contains(importBtn)) importBtn.disabled = totalIncluded().count === 0;
      return;
    }
    var pending = categorized.filter(function (t) { return t.status !== 'categorized'; }).length;
    reset();
    A().showToast('Imported ' + categorized.length + ' transactions' + (pending ? ' · ' + pending + ' to confirm' : ''), pending ? 'info' : 'success', 4200);
    A().navigate('dashboard');
    if (pending) {
      setTimeout(function () {
        var panel = document.getElementById('pending-panel');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }

  function bindError(root) {
    var choose = root.querySelector('#err-choose'); if (choose) choose.addEventListener('click', function () { reset(); renderInto(root); });
    var settings = root.querySelector('#err-settings'); if (settings) settings.addEventListener('click', function () { A().navigate('settings'); });
    var form = root.querySelector('#pdf-password-form');
    if (!form) return;
    var input = root.querySelector('#pdf-password');
    var inline = root.querySelector('#pdf-password-error');
    if (input) {
      input.addEventListener('input', function () { if (inline) { inline.hidden = true; inline.textContent = ''; } });
      try { input.focus(); } catch (e) { /* noop */ }
    }
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (parsing) return;
      // Read the password verbatim (never trim: PDF passwords may contain spaces).
      var pw = input ? input.value : '';
      if (pw === '') {
        if (inline) {
          inline.textContent = 'Enter the PDF password before unlocking.';
          inline.hidden = false;
        }
        if (input) input.focus();
        return;
      }
      if (!pendingBuffer || !fileInfo) {
        if (inline) {
          inline.textContent = 'The uploaded file is no longer available. Choose the file again to retry.';
          inline.hidden = false;
        }
        return;
      }
      if (input) input.value = '';
      var token = ++parseToken;
      var buf = pendingBuffer;
      parseBuffer(token, fileInfo, buf, pw);
      pw = null;
    });
  }

  function renderInto(root) {
    if (!root) return;
    var html;
    if (parsing) {
      html = pageHead('<div class="card parsing-card"><span class="spinner" aria-hidden="true"></span><div><strong>Reading ' + esc(fileInfo ? fileInfo.name : 'statement') + '…</strong><p class="small muted" style="margin-top:2px">Extracting transactions and checking duplicates…</p></div></div>');
    } else if (error) {
      html = errorHTML();
    } else if (draft) {
      html = previewHTML();
    } else {
      html = pageHead(uploadLandingHTML());
    }
    root.innerHTML = '<div class="view-enter">' + html + '</div>';
    if (parsing) return;
    if (error) { bindError(root); return; }
    if (draft) { bindPreview(root); return; }
    bindDropzone(root);
  }

  function renderView(container, ctx) { renderInto(container); }

  FL.uploadView = { renderView: renderView, reset: reset };
})(typeof window !== 'undefined' ? window : globalThis);
