import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { monthLabel } from '../lib/format.js';

const TITLES = { dashboard: 'Dashboard', upload: 'Upload Statement', transactions: 'Transactions', categories: 'Categories & Rules', reports: 'Monthly Reports', settings: 'Settings' };
const THEMES = ['system', 'light', 'dark'];
const THEME_ICON = { system: 'monitor', light: 'sun', dark: 'moon' };
const THEME_LABEL = { system: 'System', light: 'Light', dark: 'Dark' };
const MONTH_VIEWS = ['dashboard', 'transactions', 'categories', 'reports'];

function shortMonth(key) {
  return monthLabel(key).split(' ')[0].slice(0, 3);
}

function triggerLabel(selected) {
  if (!selected.length) return 'No months';
  if (selected.length === 1) return monthLabel(selected[0]);
  if (selected.length === 2) {
    const a = selected[0], b = selected[1];
    if (a.slice(0, 4) === b.slice(0, 4)) return shortMonth(a) + ' + ' + shortMonth(b) + ' ' + a.slice(0, 4);
    return monthLabel(a, true) + ' + ' + monthLabel(b, true);
  }
  return selected.length + ' months';
}

function shortTriggerLabel(selected) {
  if (!selected.length) return 'No months';
  if (selected.length === 1) return shortMonth(selected[0]) + ' ' + selected[0].slice(0, 4);
  return selected.length + ' mo';
}

function MonthFilter() {
  const { months, selectedMonths, commit, showToast } = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const firstBoxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); if (triggerRef.current) triggerRef.current.focus(); }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => { if (firstBoxRef.current) firstBoxRef.current.focus(); }, 30);
    return () => { document.removeEventListener('mousedown', onDocClick); document.removeEventListener('keydown', onKey); window.clearTimeout(t); };
  }, [open]);

  if (!months.length) return null;
  const allKeys = months.map((m) => m.monthKey);
  const pendingSelected = months.filter((m) => selectedMonths.includes(m.monthKey)).reduce((a, m) => a + (m.pendingCount || 0), 0);

  async function applySelection(next) {
    if (busy) return;
    const valid = allKeys.filter((k) => next.includes(k));
    if (!valid.length) return;
    if (valid.length === selectedMonths.length && valid.every((k, i) => k === selectedMonths[i])) return;
    setBusy(true);
    const res = await commit((draft) => {
      draft.settings.selectedMonths = valid;
      draft.settings.activeMonth = valid[0] || null;
    });
    setBusy(false);
    if (!res.ok) showToast(res.error || 'Could not update months.', 'error');
  }

  function toggle(key) {
    const checked = selectedMonths.includes(key);
    if (checked && selectedMonths.length === 1) return;
    const next = checked ? selectedMonths.filter((k) => k !== key) : selectedMonths.concat(key);
    applySelection(next);
  }

  return (
    <div className="month-filter" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="month-trigger"
        data-testid="month-filter-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={selectedMonths.map((k) => monthLabel(k)).join(', ')}
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } }}
      >
        <Icon name="calendar" size={16} />
        <span className="month-trigger-label">{triggerLabel(selectedMonths)}</span>
        <span className="month-trigger-short">{shortTriggerLabel(selectedMonths)}</span>
        {pendingSelected > 0 ? <span className="dot-pending" title={pendingSelected + ' pending in selected months'} /> : null}
        <span className="chevron"><Icon name="chevronDown" size={15} /></span>
      </button>
      {open ? (
        <div className="month-panel" data-testid="month-filter-panel" role="dialog" aria-label="Filter by month">
          <div className="month-panel-head">
            <strong>Months</strong>
            <div className="month-actions">
              <button type="button" className="link-btn" data-testid="month-select-all" disabled={busy} onClick={() => applySelection(allKeys)}>Select all</button>
              <button type="button" className="link-btn" data-testid="month-latest-only" disabled={busy} onClick={() => applySelection([allKeys[0]])}>Latest only</button>
            </div>
          </div>
          <div className="month-list">
            {months.map((m, idx) => {
              const checked = selectedMonths.includes(m.monthKey);
              const disabled = checked && selectedMonths.length === 1;
              return (
                <label
                  key={m.monthKey}
                  className={'month-row' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '')}
                  title={disabled ? 'Keep at least one month selected' : undefined}
                >
                  <input
                    ref={idx === 0 ? firstBoxRef : undefined}
                    type="checkbox"
                    checked={checked}
                    disabled={disabled || busy}
                    data-testid={'month-option-' + m.monthKey}
                    aria-label={monthLabel(m.monthKey) + ', ' + m.txnCount + ' transactions' + (m.pendingCount ? ', ' + m.pendingCount + ' pending' : '')}
                    onChange={() => toggle(m.monthKey)}
                  />
                  <span className="month-row-main">
                    <span className="month-row-name">{monthLabel(m.monthKey)}</span>
                    <span className="month-row-meta">{m.txnCount} txn{m.txnCount === 1 ? '' : 's'}</span>
                  </span>
                  {m.pendingCount ? <span className="pill warn">{m.pendingCount} pending</span> : null}
                </label>
              );
            })}
          </div>
          <div className="month-panel-foot">{selectedMonths.length} of {months.length} month{months.length === 1 ? '' : 's'} selected · at least one stays selected</div>
        </div>
      ) : null}
    </div>
  );
}

export default function Topbar({ view, onMenu, onNavigate }) {
  const { state, months, commit, showToast } = useApp();
  const setting = state.settings.theme;
  const currentLabel = TITLES[view] || 'Dashboard';

  async function cycleTheme() {
    const next = THEMES[(THEMES.indexOf(setting) + 1) % THEMES.length];
    const res = await commit((draft) => { draft.settings.theme = next; });
    if (res.ok) showToast('Theme: ' + THEME_LABEL[next], 'success', 1800);
  }

  return (
    <header className="topbar">
      <button type="button" className="icon-btn menu-toggle" data-testid="menu-toggle" aria-label="Open navigation" onClick={onMenu}>
        <Icon name="menu" size={18} />
      </button>
      <div className="topbar-title"><h1>{currentLabel}</h1></div>
      <div className="topbar-actions">
        {MONTH_VIEWS.includes(view) && months.length > 0 ? <MonthFilter /> : null}
        <button type="button" className="icon-btn" data-testid="theme-toggle" title={'Theme: ' + THEME_LABEL[setting]} aria-label={'Theme: ' + THEME_LABEL[setting] + '. Click to change theme.'} onClick={cycleTheme}>
          <Icon name={THEME_ICON[setting]} size={18} />
        </button>
        <button type="button" className="btn primary top-upload" data-testid="top-upload" onClick={() => onNavigate('upload')}>
          <Icon name="upload" size={16} /><span className="btn-label">Upload</span>
        </button>
      </div>
    </header>
  );
}
