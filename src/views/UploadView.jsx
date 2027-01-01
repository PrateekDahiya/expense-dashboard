import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { formatBytes, formatDate, formatINR, monthLabel } from '../lib/format.js';
import { hashForView, navigateTo } from '../lib/hashRoute.js';
import { resetStoredFilters } from '../lib/txFilters.js';

if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) pdfjsLib.GlobalWorkerOptions.workerSrc = '/js/vendor/pdf.worker.min.js';

const KIND_LABEL = { statement: 'Statement', derived: 'Derived', manual: 'Manual' };

function sourceLabel(src) {
  return KIND_LABEL[src] || 'Not available';
}

function isPasswordError(e) {
  return !!(e && (e.requiresPassword || e.code === 'pdf_password_required' || e.code === 'pdf_password_incorrect'));
}

function dupMeta(r, included) {
  if (!r) return { cls: 'badge good', text: 'New', icon: 'check' };
  if (r.strength === 'strong') {
    return included
      ? { cls: 'badge warn', text: 'Duplicate · included', icon: 'alert' }
      : { cls: 'badge warn', text: 'Duplicate · excluded', icon: 'alert' };
  }
  return included
    ? { cls: 'badge warn', text: 'Possible duplicate', icon: 'alert' }
    : { cls: 'badge neutral', text: 'Possible duplicate · excluded', icon: 'alert' };
}

function PasswordForm({ onSubmit, busy }) {
  const inputRef = useRef(null);
  const [localError, setLocalError] = useState('');
  function submit(e) {
    e.preventDefault();
    const value = inputRef.current ? inputRef.current.value : '';
    if (!value) { setLocalError('Enter the PDF password.'); if (inputRef.current) inputRef.current.focus(); return; }
    setLocalError('');
    onSubmit(value); // parent switches to parsing state; form unmounts, clearing the input
  }
  return (
    <form className="password-form" data-testid="pdf-password-form" onSubmit={submit} noValidate autoComplete="off">
      <label className="field-label" htmlFor="pdf-password">PDF password</label>
      <div className="password-row">
        <input ref={inputRef} className="input" id="pdf-password" data-testid="pdf-password" type="password" autoFocus autoComplete="off" autoCapitalize="off" spellCheck="false" placeholder="Enter password" aria-describedby="pdf-password-help" aria-required="true" disabled={busy} />
        <button type="submit" className="btn primary" data-testid="pdf-unlock-btn" disabled={busy}><Icon name="shield" size={16} /> Unlock PDF</button>
      </div>
      <p className="hint" id="pdf-password-help">Used only to unlock this PDF. Never saved to the database, browser or logs.</p>
      {localError ? <div className="small warn" role="alert" data-testid="pdf-password-empty-error">{localError}</div> : null}
    </form>
  );
}

export default function UploadView() {
  const { state, commit, showToast } = useApp();
  const fileInputRef = useRef(null);
  const bufferRef = useRef(null); // in-memory file bytes kept only while retrying a password prompt
  const [fileInfo, setFileInfo] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dupResults, setDupResults] = useState([]);
  const [includeFlags, setIncludeFlags] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [openStr, setOpenStr] = useState('');
  const [closeStr, setCloseStr] = useState('');
  const [balanceError, setBalanceError] = useState('');
  const [importError, setImportError] = useState('');
  const [saving, setSaving] = useState(false);

  const resetAll = useCallback(() => {
    bufferRef.current = null;
    setFileInfo(null); setParsing(false); setError(null); setDraft(null);
    setDupResults([]); setIncludeFlags([]); setOpenStr(''); setCloseStr(''); setBalanceError(''); setImportError('');
  }, []);

  const existingTxns = useMemo(() => {
    const out = [];
    state.statements.forEach((s) => (s.transactions || []).forEach((t) => out.push(t)));
    return out;
  }, [state.statements]);

  const applyDraft = useCallback((d, buffer, info) => {
    const existing = [];
    state.statements.forEach((s) => (s.transactions || []).forEach((t) => existing.push(t)));
    const dups = window.FinLens.duplicates.findDuplicates(d.transactions, existing).results;
    const flags = d.transactions.map((t, i) => (dups[i] ? dups[i].defaultInclude !== false : true));
    setDraft(d); setDupResults(dups); setIncludeFlags(flags);
    setOpenStr(d.meta.openingBalancePaise === null || d.meta.openingBalancePaise === undefined ? '' : (d.meta.openingBalancePaise / 100).toFixed(2));
    setCloseStr(d.meta.closingBalancePaise === null || d.meta.closingBalancePaise === undefined ? '' : (d.meta.closingBalancePaise / 100).toFixed(2));
    setBalanceError(''); setImportError('');
    bufferRef.current = null;
    setFileInfo(info);
    setError(null); setParsing(false);
  }, [state.statements]);

  const parseBuffer = useCallback(async (buffer, info, password) => {
    setParsing(true); setError(null);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    let res;
    try {
      res = await window.FinLens.parser.parseFile({
        arrayBuffer: buffer.slice(0), name: info.name, size: info.size, dateOrder: state.settings.dateOrder,
        pdfjs: pdfjsLib, XLSX: XLSX, password: password
      });
    } catch (e) {
      res = { ok: false, error: { code: 'parse_failed', message: 'The file could not be read: ' + (e && e.message || e), details: [], suggestions: [] } };
    }
    if (!res || !res.ok) {
      setParsing(false); setError((res && res.error) || { code: 'parse_failed', message: 'The statement could not be parsed.', details: [], suggestions: [] });
      setDraft(null); setDupResults([]); setIncludeFlags([]);
      return;
    }
    applyDraft(res.draft, buffer, info);
  }, [state.settings.dateOrder, applyDraft]);

  const handleFile = useCallback(async (file) => {
    if (!file) return;
    resetAll();
    const info = { name: file.name || 'statement', size: file.size || 0 };
    setFileInfo(info);
    let buffer;
    try {
      buffer = await file.arrayBuffer();
    } catch (e) {
      setError({ code: 'read_failed', message: 'The file could not be read from disk.', details: [], suggestions: ['Choose the file again.'] });
      setParsing(false);
      return;
    }
    bufferRef.current = buffer;
    await parseBuffer(buffer, info, undefined);
  }, [parseBuffer, resetAll]);

  function onChangeFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) handleFile(f);
  }

  async function onPassword(password) {
    if (!bufferRef.current || !fileInfo) { resetAll(); return; }
    const info = fileInfo;
    await parseBuffer(bufferRef.current, info, password);
  }

  function updateMeta(patch) {
    setDraft((prev) => (prev ? { ...prev, meta: { ...prev.meta, ...patch }, suggestedMonthKey: patch.reportMonth || prev.suggestedMonthKey } : prev));
  }

  function onBalanceBlur(which) {
    const raw = (which === 'opening' ? openStr : closeStr).trim();
    setBalanceError('');
    if (raw === '') {
      updateMeta(which === 'opening' ? { openingBalancePaise: null, openingBalanceSource: null } : { closingBalancePaise: null, closingBalanceSource: null });
      return;
    }
    const parsed = window.FinLens.utils.parseAmount(raw);
    if (!parsed.ok) { setBalanceError('Enter a valid balance amount in rupees (for example 125000.50). This value was not saved to the preview.'); return; }
    const paise = parsed.negative ? -parsed.paise : parsed.paise;
    updateMeta(which === 'opening' ? { openingBalancePaise: paise, openingBalanceSource: 'manual' } : { closingBalancePaise: paise, closingBalanceSource: 'manual' });
  }

  const counts = useMemo(() => {
    let debit = 0, credit = 0, n = 0, strongIncluded = 0, any = 0;
    if (draft) {
      draft.transactions.forEach((t, i) => {
        const r = dupResults[i];
        if (r) { any++; if (r.strength === 'strong' && includeFlags[i]) strongIncluded++; }
        if (!includeFlags[i]) return;
        n++; debit += t.debitPaise || 0; credit += t.creditPaise || 0;
      });
    }
    return { debit, credit, n, strongIncluded, any };
  }, [draft, dupResults, includeFlags]);

  async function importDraft() {
    if (!draft || saving) return;
    const monthKey = draft.meta.reportMonth;
    if (!monthKey || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) { setImportError('Choose a valid report month before importing.'); return; }
    const included = [];
    draft.transactions.forEach((t, i) => {
      if (!includeFlags[i]) return;
      const r = dupResults[i];
      const clone = JSON.parse(JSON.stringify(t));
      clone.id = clone.id || window.FinLens.utils.uid('txn');
      clone.included = true;
      if (r && r.strength === 'weak') { clone.duplicateSuspect = true; clone.duplicateOf = r.duplicateOf || null; }
      else { clone.duplicateSuspect = false; clone.duplicateOf = null; }
      if (r && r.strength === 'strong') clone.raw = { ...(clone.raw || {}), duplicateOverride: true, duplicateReason: r.reason };
      clone.isSample = false;
      included.push(clone);
    });
    if (!included.length) { setImportError('No transactions are selected for import.'); return; }
    setImportError(''); setSaving(true);
    const stId = window.FinLens.utils.uid('st');
    const engine = window.FinLens.categoryEngine;
    const categorized = engine.categorizeAll(included, state.rules, state);
    categorized.forEach((t) => {
      t.statementId = stId; t.monthKey = monthKey;
      t.raw = { ...(t.raw || {}), importedFrom: fileInfo.name, statementParser: draft.parser, statementLayout: draft.extraction.layout || null };
    });
    const statement = {
      id: stId, fileName: fileInfo.name, format: draft.format, fileSize: fileInfo.size || 0, importedAt: new Date().toISOString(),
      parser: draft.parser, isSample: false, meta: { ...draft.meta, reportMonth: monthKey }, transactions: categorized,
      extraction: { warnings: (draft.extraction.warnings || []).slice(), rowIssues: [], pages: draft.extraction.pages || null, sheetName: draft.extraction.sheetName || null, layout: draft.extraction.layout || null }
    };
    const res = await commit((next) => {
      next.statements.push(statement);
      next.settings.selectedMonths = [monthKey];
      next.settings.activeMonth = monthKey;
    });
    setSaving(false);
    if (!res.ok) { setImportError(res.error || 'Could not save the imported statement.'); return; }
    const pending = categorized.filter((t) => t.status !== 'categorized').length;
    resetAll();
    resetStoredFilters('transactions'); resetStoredFilters('dashboard-history');
    showToast('Imported ' + categorized.length + ' transactions' + (pending ? ' · ' + pending + ' to confirm' : ''), pending ? 'info' : 'success', 4200, 'main');
    navigateTo('dashboard');
    if (pending) window.setTimeout(() => { const el = document.getElementById('pending-panel'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120);
  }

  const pageHead = (inner) => <><div className="page-head"><div><h2>Upload Statement</h2><p>Import a statement. Check the preview, then categorize.</p></div></div>{inner}</>;

  if (parsing) {
    return pageHead(
      <div className="card parsing-card" data-testid="parsing-card">
        <span className="spinner" aria-hidden="true" />
        <div><strong>Reading {fileInfo ? fileInfo.name : 'statement'}…</strong><p className="small muted" style={{ marginTop: 2 }}>Extracting transactions and checking duplicates…</p></div>
      </div>
    );
  }

  if (error) {
    const e = error;
    const pw = isPasswordError(e);
    const heading = pw ? (e.code === 'pdf_password_incorrect' ? 'Could not unlock this PDF' : 'This PDF needs a password') : "Couldn't read this statement";
    const fallback = pw ? (e.code === 'pdf_password_incorrect' ? 'That password did not unlock this PDF. Check it and try again.' : 'This PDF is password-protected. Enter its password to unlock it.') : 'The statement could not be parsed.';
    return pageHead(
      <div className="card error-panel" role="alert" data-testid="error-panel">
        <div className="error-head">
          <span className="error-ico"><Icon name="alert" size={19} /></span>
          <div><h3>{heading}</h3><p>{e.message || fallback}</p></div>
        </div>
        <div className="error-body">
          <div className="small muted">No data was changed. Nothing was imported.</div>
          {pw ? <PasswordForm onSubmit={onPassword} busy={parsing} /> : null}
          {e.details && e.details.length ? <div><div className="field-label">Details</div><ul className="error-list">{e.details.map((d, i) => <li key={i}>{d}</li>)}</ul></div> : null}
          {e.suggestions && e.suggestions.length ? <div><div className="field-label">Try this</div><ul className="error-list">{e.suggestions.map((s, i) => <li key={i}>{s}</li>)}</ul></div> : null}
          <div><span className="error-code" data-testid="error-code">{e.code || 'parse_failed'}</span></div>
          <div className="flex wrap gap-1">
            <button type="button" className="btn primary" data-testid="err-choose" onClick={() => { resetAll(); if (fileInputRef.current) fileInputRef.current.click(); }}><Icon name="upload" size={16} /> Choose another file</button>
            <button type="button" className="btn secondary" data-testid="err-settings" onClick={() => navigateTo('settings')}><Icon name="calendar" size={16} /> Date settings</button>
          </div>
        </div>
      </div>
    );
  }

  if (!draft) {
    return pageHead(
      <>
        <div
          className={'dropzone' + (dragOver ? ' dragover' : '')}
          id="dropzone"
          data-testid="dropzone"
          role="button"
          tabIndex={0}
          aria-label="Upload a bank statement. Drag and drop a PDF, CSV, XLS or XLSX file here, or press Enter to browse."
          onClick={(e) => { if (e.target !== fileInputRef.current) fileInputRef.current && fileInputRef.current.click(); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current && fileInputRef.current.click(); } }}
          onDragEnter={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) handleFile(f); }}
        >
          <input ref={fileInputRef} type="file" id="file-input" data-testid="file-input" accept=".pdf,.csv,.xls,.xlsx,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Choose a bank statement file" onChange={onChangeFile} />
          <span className="dropzone-icon"><Icon name="upload" size={24} /></span>
          <h2>Drop your statement here</h2>
          <p>or click to browse. Processed on this computer.</p>
          <div className="format-pills"><span className="format-pill">PDF</span><span className="format-pill">CSV</span><span className="format-pill">XLS</span><span className="format-pill">XLSX</span><span className="format-pill">up to 25 MB</span></div>
        </div>
        <div className="steps-grid">
          <div className="step-card"><span className="step-num">1</span><div><strong>Upload</strong><p>One statement per month.</p></div></div>
          <div className="step-card"><span className="step-num">2</span><div><strong>Preview</strong><p>Check rows, balances and duplicates.</p></div></div>
          <div className="step-card"><span className="step-num">3</span><div><strong>Categorize</strong><p>Confirm unclear transfers.</p></div></div>
          <div className="step-card"><span className="step-num">4</span><div><strong>Export</strong><p>Download the PDF report.</p></div></div>
        </div>
        <div className="card card-pad" style={{ marginTop: 14 }}>
          <div className="card-head" style={{ padding: 0 }}><div><h3>Format notes</h3><p>When unsure, FinLens stops instead of guessing.</p></div></div>
          <div className="notes-grid">
            <div className="upload-note"><Icon name="file" size={16} /><div><strong>CSV &amp; Excel</strong>Most reliable. Column headings are detected automatically.</div></div>
            <div className="upload-note"><Icon name="eye" size={16} /><div><strong>Text PDFs</strong>Supports common column layouts. Always check the preview.</div></div>
            <div className="upload-note"><Icon name="alert" size={16} /><div><strong>Scanned PDFs</strong>Not supported (no OCR). Export CSV or Excel instead.</div></div>
          </div>
        </div>
      </>
    );
  }

  const m = draft.meta;
  const multiMonth = draft.multiMonth || (m.periodFrom && m.periodTo && window.FinLens.utils.monthKeyFromISO(m.periodFrom) !== window.FinLens.utils.monthKeyFromISO(m.periodTo));
  const fileMeta = [formatBytes(fileInfo ? fileInfo.size : 0), String(draft.format || '').toUpperCase(), draft.extraction.pages ? draft.extraction.pages + ' pages' : null].filter(Boolean).join(' · ');
  return pageHead(
    <>
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <div className="preview-head">
          <span className="file-ico"><Icon name="file" size={19} /></span>
          <div className="grow"><div className="file-name" data-testid="pv-file-name">{fileInfo ? fileInfo.name : 'statement'}</div><div className="file-meta" data-testid="pv-file-meta">{fileMeta}</div></div>
          <span className="badge info" data-testid="pv-badge">Preview</span>
          <button type="button" className="btn secondary sm" data-testid="pv-change-file" onClick={() => { resetAll(); if (fileInputRef.current) fileInputRef.current.click(); }}><Icon name="refresh" size={15} /> Change file</button>
        </div>
        {(multiMonth || (draft.extraction.warnings || []).length || counts.any > 0) ? (
          <div className="preview-warnings">
            {multiMonth ? <div className="callout warning"><Icon name="alert" size={16} /><div><strong>This period spans multiple months.</strong> All rows go into the report month you choose.</div></div> : null}
            {(draft.extraction.warnings || []).map((w, i) => <div key={i} className="callout warning"><Icon name="alert" size={16} /><div>{w}</div></div>)}
            {counts.any > 0 ? <div className="callout warning" data-testid="dup-banner"><Icon name="alert" size={16} /><div><strong>{counts.any} duplicate row{counts.any === 1 ? '' : 's'} found.</strong> Strong matches (same reference or balance) are unticked; possible duplicates stay ticked for review. Use Include to override.</div></div> : null}
          </div>
        ) : null}
        <div className="stat-chips">
          <span className="stat-chip">Extracted <strong data-testid="pv-extracted">{draft.transactions.length}</strong></span>
          <span className="stat-chip">Selected <strong data-testid="pv-included-count">{counts.n}</strong></span>
          <span className="stat-chip">Selected debits <strong data-testid="pv-included-debit">{formatINR(counts.debit)}</strong></span>
          <span className="stat-chip">Selected credits <strong data-testid="pv-included-credit">{formatINR(counts.credit)}</strong></span>
          {counts.any ? <span className="stat-chip">Duplicates <strong>{counts.any}</strong></span> : null}
          {draft.stats && draft.stats.skippedCount ? <span className="stat-chip">Skipped <strong>{draft.stats.skippedCount}</strong></span> : null}
        </div>
      </div>

      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <div className="card-head" style={{ padding: '0 0 10px' }}><div><h3>Statement details</h3><p>Check the details. Editing a balance marks it Manual.</p></div></div>
        <div className="metadata-grid">
          <div className="field"><label htmlFor="pv-month">Report month</label><input id="pv-month" type="month" className="input" data-testid="pv-month" value={m.reportMonth || ''} onChange={(e) => updateMeta({ reportMonth: e.target.value })} /></div>
          <div className="field"><label htmlFor="pv-from">Period from</label><input id="pv-from" type="date" className="input" data-testid="pv-from" value={m.periodFrom || ''} onChange={(e) => updateMeta({ periodFrom: e.target.value || null })} /></div>
          <div className="field"><label htmlFor="pv-to">Period to</label><input id="pv-to" type="date" className="input" data-testid="pv-to" value={m.periodTo || ''} onChange={(e) => updateMeta({ periodTo: e.target.value || null })} /></div>
          <div className="field"><label htmlFor="pv-bank">Bank</label><input id="pv-bank" type="text" className="input" data-testid="pv-bank" placeholder="Not detected" value={m.bankName || ''} onChange={(e) => updateMeta({ bankName: e.target.value })} /></div>
          <div className="field field-span-2"><label htmlFor="pv-account">Account label</label><input id="pv-account" type="text" className="input" data-testid="pv-account" placeholder="Optional label" value={m.accountLabel || ''} onChange={(e) => updateMeta({ accountLabel: e.target.value })} /></div>
          <div className="field">
            <label htmlFor="pv-opening">Opening balance (₹) <span className={'source-label ' + (m.openingBalanceSource || '')} data-testid="pv-opening-source">{sourceLabel(m.openingBalanceSource)}</span></label>
            <input id="pv-opening" type="text" className="input" data-testid="pv-opening" placeholder="Not available" value={openStr} onChange={(e) => setOpenStr(e.target.value)} onBlur={() => onBalanceBlur('opening')} />
          </div>
          <div className="field">
            <label htmlFor="pv-closing">Closing balance (₹) <span className={'source-label ' + (m.closingBalanceSource || '')} data-testid="pv-closing-source">{sourceLabel(m.closingBalanceSource)}</span></label>
            <input id="pv-closing" type="text" className="input" data-testid="pv-closing" placeholder="Not available" value={closeStr} onChange={(e) => setCloseStr(e.target.value)} onBlur={() => onBalanceBlur('closing')} />
          </div>
        </div>
        <div className="hint" style={{ marginTop: 9 }} data-testid="pv-month-hint">All {draft.transactions.length} transactions go into this month.</div>
        {balanceError ? <div className="callout danger" style={{ marginTop: 10 }} role="alert" data-testid="pv-balance-error"><Icon name="alert" size={16} /><div>{balanceError}</div></div> : null}
      </div>

      <div className="section-head"><div><h2>Extracted transactions</h2><p>Check rows before importing. Nothing is saved yet.</p></div></div>
      <div className="card table-card">
        <div className="table-wrap">
          <table className="data-table" data-testid="preview-table" aria-label="Preview of extracted transactions">
            <thead><tr><th style={{ width: 56, textAlign: 'center' }}>Include</th><th>#</th><th>Date</th><th>Description</th><th className="right">Debit</th><th className="right">Credit</th><th className="right">Balance</th><th>Ref / UTR</th><th>Status</th></tr></thead>
            <tbody>
              {draft.transactions.map((t, i) => {
                const r = dupResults[i] || null;
                const included = !!includeFlags[i];
                const dm = dupMeta(r, included);
                const isDebit = t.debitPaise > 0;
                return (
                  <tr key={i} data-testid={'pv-row-' + i} className={(r ? 'row-duplicate ' : '') + (!included ? 'row-excluded' : '')}>
                    <td style={{ textAlign: 'center' }}><input type="checkbox" data-testid={'pv-include-' + i} checked={included} aria-label={'Include row ' + (i + 1) + ' in import'} title={r ? r.reason : undefined} onChange={(e) => { const v = e.target.checked; setIncludeFlags((prev) => prev.map((x, idx) => (idx === i ? v : x))); }} /></td>
                    <td className="small muted">{i + 1}</td>
                    <td className="nowrap">{formatDate(t.date)}<div className="small muted">{t.dateRaw}</div></td>
                    <td><div className="desc-text">{t.description}</div></td>
                    <td className="right amount debit">{isDebit ? formatINR(t.debitPaise) : '—'}</td>
                    <td className="right amount credit">{!isDebit ? formatINR(t.creditPaise) : '—'}</td>
                    <td className="right amount">{t.balancePaise === null ? '—' : formatINR(t.balancePaise)}</td>
                    <td className="small nowrap">{t.reference || '—'}</td>
                    <td><span className={dm.cls} title={r ? r.reason : undefined} data-testid={'pv-badge-' + i}><Icon name={dm.icon} size={12} /> {dm.text}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="preview-foot">
          <span data-testid="pv-more-info">{counts.n === draft.transactions.length ? 'All rows selected.' : counts.n + ' of ' + draft.transactions.length + ' rows selected.'}</span>
          <span data-testid="pv-override-note">{counts.strongIncluded > 0 ? counts.strongIncluded + ' strong duplicate' + (counts.strongIncluded === 1 ? '' : 's') + ' included by override.' : 'Nothing is saved yet.'}</span>
        </div>
      </div>

      {importError ? <div className="callout danger mt-2" role="alert" data-testid="pv-import-error"><Icon name="alert" size={16} /><div>{importError}</div></div> : null}
      <div className="preview-actions" data-testid="preview-actions">
        <div className="preview-actions-info"><strong data-testid="pv-footer-count">{counts.n}</strong> transaction{counts.n === 1 ? '' : 's'} into <strong>{m.reportMonth ? monthLabel(m.reportMonth) : 'no month selected'}</strong></div>
        <div className="flex gap-1">
          <button type="button" className="btn secondary" data-testid="pv-cancel" disabled={saving} onClick={resetAll}>Cancel</button>
          <button type="button" className="btn primary" data-testid="pv-import" disabled={counts.n === 0 || saving} onClick={importDraft}>
            <Icon name="check" size={16} /> <span data-testid="pv-import-label">Import {counts.n} transaction{counts.n === 1 ? '' : 's'}</span>
          </button>
        </div>
      </div>
    </>
  );
}
