import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { ConfirmDialog, Modal } from '../components/Modal.jsx';
import { formatBytes, formatDate, formatDateTime, monthLabel, plural } from '../lib/format.js';
import { exportBackup as downloadBackup } from '../lib/download.js';
import { navigateTo } from '../lib/hashRoute.js';
import { resetStoredFilters } from '../lib/txFilters.js';

const THEMES = [
  { value: 'system', icon: 'monitor', title: 'System', note: 'Match your device' },
  { value: 'light', icon: 'sun', title: 'Light', note: 'Light blue & white' },
  { value: 'dark', icon: 'moon', title: 'Dark', note: 'Deep navy & blue' }
];
const DATE_ORDERS = [
  { value: 'DMY', icon: 'calendar', title: 'Day first', note: 'DD/MM/YYYY · most statements' },
  { value: 'MDY', icon: 'calendar', title: 'Month first', note: 'MM/DD/YYYY · US style' }
];
const SIDEBAR_MODES = [
  { value: 'expanded', icon: 'collapse', title: 'Expanded', note: 'Icons with labels' },
  { value: 'compact', icon: 'expand', title: 'Compact', note: 'Icons only' }
];

export default function SettingsView() {
  const { state, storageInfo, commit, showToast, selectedMonths } = useApp();
  const s = state.settings;
  const [clearOpen, setClearOpen] = useState(false);
  const [clearText, setClearText] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [importState, setImportState] = useState(null);
  const [busy, setBusy] = useState(false);
  const backupInputRef = useRef(null);

  const est = useMemo(() => window.FinLens.storage.storageEstimate(state), [state]);
  const info = storageInfo || {};
  const usedBytes = typeof info.bytes === 'number' && isFinite(info.bytes) ? info.bytes : est.bytes;
  const statements = useMemo(() => state.statements.slice().sort((a, b) => String(b.meta.reportMonth).localeCompare(String(a.meta.reportMonth)) || String(b.importedAt).localeCompare(String(a.importedAt))), [state.statements]);
  const summaryLine = plural(statements.length, '1 statement', statements.length + ' statements') + ' · ' + state.rules.length + ' rule' + (state.rules.length === 1 ? '' : 's') + ' · ' + state.customCategories.length + ' custom ' + (state.customCategories.length === 1 ? 'category' : 'categories');
  const selectedText = selectedMonths.length === 1 ? monthLabel(selectedMonths[0]) : selectedMonths.length + ' months';

  async function setSetting(key, value, toastText) {
    const res = await commit((draft) => { draft.settings[key] = value; });
    if (res.ok && toastText) showToast(toastText, 'success', 2000);
  }

  function scrollToSection(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function exportBackup() {
    downloadBackup(state);
    showToast('Backup downloaded · keep it private', 'success', 3600, 'main');
  }

  async function onBackupFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let text;
    try { text = await f.text(); } catch (err) { showToast("Couldn't read the backup file.", 'error'); return; }
    const parsed = window.FinLens.storage.importBackup(text);
    if (!parsed.ok) { showToast("Backup couldn't be imported: " + parsed.error, 'error', 6500); return; }
    setImportState({ state: parsed.state, fileName: f.name });
  }

  async function confirmImport() {
    const st = importState.state;
    let txnCount = 0; st.statements.forEach((x) => { txnCount += x.transactions.length; });
    setBusy(true);
    const res = await commit((draft) => {
      Object.keys(draft).forEach((k) => { delete draft[k]; });
      Object.assign(draft, JSON.parse(JSON.stringify(st)));
      draft.settings.accountLabel = draft.settings.accountLabel || '';
    });
    setBusy(false);
    if (!res.ok) return;
    resetStoredFilters('transactions'); resetStoredFilters('dashboard-history');
    setImportState(null);
    showToast('Backup restored · ' + st.statements.length + ' statement' + (st.statements.length === 1 ? '' : 's'), 'success', undefined, 'main');
    navigateTo('dashboard');
  }

  async function confirmDeleteStatement() {
    const st = deleting;
    setBusy(true);
    const res = await commit((draft) => { draft.statements = draft.statements.filter((x) => x.id !== st.id); });
    setBusy(false);
    if (!res.ok) return;
    resetStoredFilters('transactions'); resetStoredFilters('dashboard-history');
    setDeleting(null);
    showToast('Statement deleted', 'success', undefined, 'main');
  }

  async function confirmClear() {
    if (clearText.trim().toUpperCase() !== 'CLEAR') return;
    setBusy(true);
    const res = await commit((draft) => {
      const keep = { theme: draft.settings.theme, dateOrder: draft.settings.dateOrder, sidebarMode: draft.settings.sidebarMode };
      const fresh = window.FinLens.storage.defaultState();
      fresh.settings.theme = keep.theme; fresh.settings.dateOrder = keep.dateOrder; fresh.settings.sidebarMode = keep.sidebarMode;
      fresh.settings.selectedMonths = []; fresh.settings.activeMonth = null;
      Object.keys(draft).forEach((k) => { delete draft[k]; });
      Object.assign(draft, fresh);
    });
    setBusy(false);
    if (!res.ok) return;
    resetStoredFilters('transactions'); resetStoredFilters('dashboard-history');
    setClearOpen(false); setClearText('');
    showToast('All data cleared', 'success', undefined, 'main');
    navigateTo('dashboard');
  }

  return (
    <div className="view-enter settings-view">
      <div className="settings-shell">
      <div className="page-head"><div><h2>Settings</h2><p>Appearance, data and storage.</p></div></div>
      <nav className="settings-nav" aria-label="Settings sections" data-testid="settings-nav">
        <button type="button" data-testid="settings-nav-appearance" onClick={() => scrollToSection('settings-appearance')}><Icon name="sun" size={14} /> Appearance</button>
        <button type="button" data-testid="settings-nav-storage" onClick={() => scrollToSection('settings-storage')}><Icon name="wallet" size={14} /> Storage &amp; backup</button>
        <button type="button" data-testid="settings-nav-totals" onClick={() => scrollToSection('settings-totals')}><Icon name="info" size={14} /> How totals work</button>
        <button type="button" data-testid="settings-nav-statements" onClick={() => scrollToSection('settings-statements-section')}><Icon name="file" size={14} /> Statements</button>
      </nav>
      <div className="settings-grid">
        <div className="card settings-card" id="settings-appearance" data-testid="settings-section-appearance">
          <div className="card-head"><div><h3>Appearance</h3><p>Theme, date handling and sidebar layout.</p></div></div>
          <div className="card-body settings-body">
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>Theme</div>
              <div className="radio-cards">
                {THEMES.map((t) => (
                  <label key={t.value} className={'radio-card' + (s.theme === t.value ? ' active' : '')} data-testid={'theme-card-' + t.value}>
                    <input type="radio" name="theme" value={t.value} checked={s.theme === t.value} onChange={() => setSetting('theme', t.value, 'Theme: ' + t.title)} />
                    <Icon name={t.icon} size={18} /><strong>{t.title}</strong><small>{t.note}</small>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>Date order</div>
              <div className="radio-cards two">
                {DATE_ORDERS.map((t) => (
                  <label key={t.value} className={'radio-card' + (s.dateOrder === t.value ? ' active' : '')} data-testid={'dateorder-card-' + t.value}>
                    <input type="radio" name="dateorder" value={t.value} checked={s.dateOrder === t.value} onChange={() => setSetting('dateOrder', t.value, 'Date order: ' + t.title)} />
                    <Icon name={t.icon} size={18} /><strong>{t.title}</strong><small>{t.note}</small>
                  </label>
                ))}
              </div>
              <div className="hint" style={{ marginTop: 7 }}>For numeric dates like 01/02/2025.</div>
            </div>
            <div>
              <div className="field-label" style={{ marginBottom: 6 }}>Sidebar on desktop</div>
              <div className="radio-cards two">
                {SIDEBAR_MODES.map((t) => (
                  <label key={t.value} className={'radio-card' + (s.sidebarMode === t.value ? ' active' : '')} data-testid={'sidebar-mode-card-' + t.value}>
                    <input type="radio" name="sidebarMode" value={t.value} checked={s.sidebarMode === t.value} onChange={() => setSetting('sidebarMode', t.value, 'Sidebar: ' + t.title)} />
                    <Icon name={t.icon} size={18} /><strong>{t.title}</strong><small>{t.note}</small>
                  </label>
                ))}
              </div>
              <div className="hint" style={{ marginTop: 7 }}>On mobile the menu opens as a labelled drawer.</div>
            </div>
          </div>
        </div>

        <div className="card settings-card" id="settings-storage" data-testid="settings-section-storage">
          <div className="card-head"><div><h3>Storage &amp; backup</h3><p>Saved in local MySQL. Nothing leaves this computer.</p></div>{storageInfo ? <span className="badge good" data-testid="settings-db-status">MySQL connected</span> : null}</div>
          <div className="card-body settings-body">
            <div className="storage-grid" data-testid="settings-storage-info">
              <div className="storage-info-row"><span>Engine</span><strong id="storage-engine" data-testid="storage-engine">{info.engine ? (String(info.engine).toLowerCase() === 'mysql' ? 'MySQL' : String(info.engine)) : 'MySQL'}</strong></div>
              <div className="storage-info-row"><span>Database</span><strong id="storage-database" data-testid="storage-database">{info.database || '—'}</strong></div>
              <div className="storage-info-row"><span>Server</span><strong data-testid="storage-server">{info.host && info.port ? info.host + ':' + info.port : '—'}</strong></div>
              <div className="storage-info-row"><span>Size</span><strong data-testid="storage-bytes">{formatBytes(usedBytes)}</strong></div>
              <div className="storage-info-row"><span>Last saved</span><strong data-testid="storage-updated">{info.updatedAt ? formatDateTime(info.updatedAt) : '—'}</strong></div>
              <div className="storage-info-row"><span>Schema</span><strong data-testid="storage-schema">schema v{window.FinLens.storage.SCHEMA_VERSION}</strong></div>
            </div>
            <div className="small muted" data-testid="storage-summary">{summaryLine}</div>
            <div className="small muted">Selected for viewing: {selectedText}</div>
            <div className="backup-actions">
              <button type="button" className="btn secondary sm" data-testid="settings-backup-export" onClick={exportBackup}><Icon name="download" size={15} /> Export backup</button>
              <button type="button" className="btn secondary sm" data-testid="settings-backup-import" onClick={() => backupInputRef.current && backupInputRef.current.click()}><Icon name="upload" size={15} /> Import backup</button>
              <input ref={backupInputRef} type="file" accept=".json,application/json" hidden data-testid="settings-backup-file" onChange={onBackupFile} />
            </div>
            <div className="callout info"><Icon name="info" size={16} /><div><strong>Backups aren't encrypted and include every transaction. Keep them private.</strong></div></div>
            <div className="danger-row">
              <div><strong style={{ fontSize: 12.5 }}>Danger zone</strong><p className="small muted">Delete all statements, categories, rules and settings.</p></div>
              <button type="button" className="btn outline-danger sm" data-testid="settings-clear" onClick={() => { setClearText(''); setClearOpen(true); }}><Icon name="trash" size={15} /> Clear all data</button>
            </div>
            <div className="about-grid">
              <div><strong>Processing</strong> · Browser + local server</div>
              <div><strong>Network</strong> · Local only (127.0.0.1)</div>
              <div><strong>Storage</strong> · MySQL{info.database ? ' database ' + info.database : ''} (schema v{window.FinLens.storage.SCHEMA_VERSION})</div>
              <div><strong>Version</strong> · FinLens 2.0 · React</div>
            </div>
          </div>
        </div>

        <div className="card settings-card full" id="settings-totals" data-testid="settings-section-totals">
          <div className="card-head"><div><h3>How totals work</h3><p>What counts as income, spending and transfers. Multi-month views add these values across the selected months.</p></div></div>
          <div className="card-body">
            <div className="builtin-grid">
              <div className="builtin-card"><h4><span className="dot" style={{ background: 'var(--positive-bright)' }} />Income</h4><p><strong>Total Income</strong> = Salary + Freelance / Other Income + Bank Interest + Other Credits.</p></div>
              <div className="builtin-card"><h4><span className="dot" style={{ background: 'var(--negative-bright)' }} />Expenses</h4><p><strong>Total Expenses</strong> = all non-transfer debits, including Rent and Tiffin. <strong>Other Expenses</strong> = Total Expenses − Rent − Tiffin.</p></div>
              <div className="builtin-card"><h4><span className="dot" style={{ background: 'var(--primary)' }} />Cash flow</h4><p><strong>Net Cash Flow</strong> = Total Credits − Total Debits. <strong>Net Spending</strong> = Total Expenses − Refunds − Reimbursements.</p></div>
              <div className="builtin-card"><h4><span className="dot" style={{ background: 'var(--light-blue)' }} />Not income</h4><p>Refunds, reimbursements, transfers received and own-account transfers never count as income. Pending items block the PDF.</p></div>
            </div>
          </div>
        </div>

        <div className="card settings-card full" id="settings-statements-section" data-testid="settings-section-statements">
          <div className="card-head"><div><h3>Statements</h3><p>Deleting a statement also deletes its transactions. Categories and rules stay.</p></div></div>
          <div className="table-scroll-hint"><Icon name="transactions" size={13} /> Scroll sideways to see all columns</div>
          <div className="table-scroll" tabIndex={0} aria-label="Statements table, scroll horizontally" style={{ marginTop: 6, borderTop: '1px solid var(--border)' }}>
            {statements.length ? (
              <table className="data-table" data-testid="settings-statements">
                <thead><tr><th>Report month</th><th>File</th><th>Period</th><th className="right">Txns</th><th>Imported</th><th className="right"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {statements.map((st) => {
                    const pending = (st.transactions || []).filter((t) => t.status !== 'categorized').length;
                    return (
                      <tr key={st.id} data-testid={'stmt-row-' + st.id}>
                        <td className="nowrap"><strong>{monthLabel(st.meta.reportMonth)}</strong></td>
                        <td><div className="desc-text">{st.fileName || 'Sample statement'}</div><div className="flex wrap gap-1" style={{ marginTop: 3 }}>{st.isSample ? <span className="badge sample">Sample</span> : null}{pending ? <span className="badge warn">{pending} pending</span> : null}<span className="badge neutral">{String(st.format || '').toUpperCase()}</span></div></td>
                        <td className="small nowrap">{st.meta.periodFrom ? formatDate(st.meta.periodFrom) + ' – ' + formatDate(st.meta.periodTo) : '—'}</td>
                        <td className="right num">{st.transactions.length}</td>
                        <td className="small muted nowrap">{formatDateTime(st.importedAt)}</td>
                        <td className="right"><button type="button" className="icon-btn sm danger" data-testid={'stmt-delete-' + st.id} title="Delete statement" aria-label={'Delete ' + (st.fileName || 'statement')} onClick={() => setDeleting(st)}><Icon name="trash" size={14} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="empty-state" style={{ padding: 24 }}><p>No statements yet. <button type="button" className="link-btn" onClick={() => navigateTo('upload')}>Upload a statement</button></p></div>
            )}
          </div>
        </div>
      </div>
      </div>

      {clearOpen ? (
        <Modal
          title="Clear all data?"
          subtitle="Removes everything from MySQL. This cannot be undone."
          onClose={() => { if (!busy) { setClearOpen(false); setClearText(''); } }}
          testId="clear-modal"
          footer={
            <>
              <button type="button" className="btn secondary" data-testid="clear-cancel" disabled={busy} onClick={() => { setClearOpen(false); setClearText(''); }}>Cancel</button>
              <button type="button" className="btn danger" data-testid="clear-confirm-btn" disabled={clearText.trim().toUpperCase() !== 'CLEAR' || busy} onClick={confirmClear}><Icon name="trash" size={15} /> Clear all data</button>
            </>
          }
        >
          <div className="callout danger"><Icon name="alert" size={16} /><div><strong>This cannot be undone.</strong> Export a backup first if you might need this data.</div></div>
          <div className="field">
            <label htmlFor="clear-confirm-input">Type <strong>CLEAR</strong> to confirm</label>
            <input id="clear-confirm-input" className="input" data-testid="clear-confirm-input" autoComplete="off" placeholder="CLEAR" value={clearText} onChange={(e) => setClearText(e.target.value)} />
          </div>
        </Modal>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Delete this statement?"
          subtitle={(deleting.fileName || 'Statement') + ' · ' + monthLabel(deleting.meta.reportMonth)}
          confirmLabel="Delete statement"
          danger
          busy={busy}
          confirmTestId="stmt-delete-confirm"
          onConfirm={confirmDeleteStatement}
          onClose={() => setDeleting(null)}
        >
          Removes the statement and its <strong>{deleting.transactions.length} transactions</strong>. Categories and rules stay. This cannot be undone.
        </ConfirmDialog>
      ) : null}

      {importState ? (
        <ConfirmDialog
          title="Replace data with this backup?"
          subtitle={importState.fileName}
          confirmLabel="Use this backup"
          danger
          busy={busy}
          confirmTestId="backup-confirm"
          onConfirm={confirmImport}
          onClose={() => setImportState(null)}
        >
          Contains <strong>{importState.state.statements.length} statement{importState.state.statements.length === 1 ? '' : 's'}</strong>, <strong>{importState.state.statements.reduce((a, s) => a + s.transactions.length, 0)} transactions</strong>, <strong>{importState.state.rules.length} rule{importState.state.rules.length === 1 ? '' : 's'}</strong> and <strong>{importState.state.customCategories.length} custom categor{importState.state.customCategories.length === 1 ? 'y' : 'ies'}</strong>.<br /><br />This replaces everything currently in MySQL.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
