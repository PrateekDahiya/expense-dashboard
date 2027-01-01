import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import ChartCanvas, { baseTooltip, chartTokens, gradientFill, gridLines, legend, multiGradientFill } from '../components/charts.jsx';
import TransactionPanel from '../components/TransactionPanel.jsx';
import DrillModal from '../components/DrillModal.jsx';
import NarrationModal from '../components/NarrationModal.jsx';
import EditCategoryModal from '../components/EditCategoryModal.jsx';
import { ConfirmDialog, Modal } from '../components/Modal.jsx';
import {
  displayBucketName, formatDate, formatINR, formatINRShort, monthLabel, periodLabel, plural, selectionTitle,
  simplifyDescription, sourceLabel
} from '../lib/format.js';
import { exportCsv, exportExcel, exportPdfForMonth, exportPdfForMonths } from '../lib/download.js';
import { navigateTo } from '../lib/hashRoute.js';
import { categoryMapOf, defaultFilters, effectivePending, resetStoredFilters, setStoredFilters } from '../lib/txFilters.js';

function axisTick(th) {
  return { color: th.muted, font: { size: 11.5, family: 'Poppins' }, callback: (v) => formatINRShort(v) };
}

function StatCard({ id, label, value, help, icon, accent, smallValue }) {
  return (
    <div className={'stat-card accent-' + accent} data-testid={'stat-' + id}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className="stat-icon"><Icon name={icon} size={15} /></span>
      </div>
      <div className={'stat-value' + (smallValue ? ' small-val' : '')}>{value}</div>
      <div className="stat-help">{help}</div>
    </div>
  );
}

function StatGroup({ label, icon, children, cols }) {
  return (
    <div className="stat-group" data-testid={'stat-group-' + label.toLowerCase().replace(/[^a-z]+/g, '-')}>
      <div className="stat-group-label"><Icon name={icon} size={13} /><span>{label}</span></div>
      <div className="stat-group-cards" style={{ '--stat-cols': cols }}>{children}</div>
    </div>
  );
}

function reconEquation(summary) {
  return 'Opening ' + formatINR(summary.openingBalancePaise) + ' + Credits ' + formatINR(summary.totalCreditsPaise) + ' − Debits ' + formatINR(summary.totalDebitsPaise) + ' = ' + formatINR(summary.computedClosingPaise);
}

function reconChipTooltip(summary) {
  const rec = summary.reconciliation || {};
  const stmtById = {};
  summary.statements.forEach((s) => { stmtById[s.id] = s; });
  const lines = [reconEquation(summary)];
  (rec.statements || []).forEach((rs) => {
    const st = stmtById[rs.statementId];
    const label = summary.isMulti && st ? monthLabel(st.meta.reportMonth) : (rs.fileName || 'Statement');
    const status = rs.status === 'reconciled' ? 'Reconciled' : rs.status === 'mismatch' ? 'Mismatch ' + formatINR(rs.differencePaise, { signed: true }) : 'Unavailable';
    lines.push(label + ': ' + status);
  });
  return lines.join('\n');
}

function ReconBanner({ summary, state }) {
  const status = summary.reconStatus;
  const rec = summary.reconciliation || {};
  const iconName = status === 'reconciled' ? 'check' : status === 'mismatch' ? 'alert' : 'info';
  const suffix = summary.isMulti ? ' · ' + summary.selectedMonths.length + ' months' : (summary.statementCount > 1 ? ' · ' + summary.statementCount + ' statements' : '');
  let title, detail, side = null;
  if (status === 'reconciled') {
    title = 'Reconciled' + suffix;
    detail = reconEquation(summary);
  } else if (status === 'mismatch') {
    title = 'Mismatch' + suffix;
    detail = 'Calculated closing ' + (summary.computedClosingPaise === null ? 'not available' : formatINR(summary.computedClosingPaise)) + ' vs statement ' + (summary.closingBalancePaise === null ? 'not available' : formatINR(summary.closingBalancePaise)) + '. Nothing was adjusted.';
    side = <span className="recon-diff" data-testid="recon-diff">Difference {formatINR(summary.differencePaise, { signed: true })}</span>;
  } else {
    title = 'Reconciliation unavailable' + suffix;
    const missing = rec.missing || [];
    const missingText = missing.length >= 2 ? 'Opening and closing balances are missing.' : missing[0] === 'opening' ? 'Opening balance is missing.' : missing[0] === 'closing' ? 'Closing balance is missing.' : 'Balances are missing.';
    detail = missingText + (summary.computedClosingPaise !== null ? ' Calculated closing: ' + formatINR(summary.computedClosingPaise) + '.' : '');
  }
  const stmtById = {};
  state.statements.forEach((s) => { stmtById[s.id] = s; });
  const extra = [];
  if (status === 'mismatch') {
    const breaks = [];
    (rec.statements || []).forEach((rs) => (rs.chainBreaks || []).forEach((b) => breaks.push({ ...b, fileName: rs.fileName })));
    if (breaks.length) extra.push(<div key="cause" className="callout warning"><Icon name="alert" size={15} /><div><strong>A transaction may be missing, duplicated, or out of order.</strong></div></div>);
    breaks.forEach((b, i) => extra.push(
      <div key={'br' + i} className="callout warning"><Icon name="alert" size={15} /><div><strong>Possible break · {formatDate(b.date)}</strong> · {b.description}<br />Expected {formatINR(b.expectedBalancePaise)}, statement {formatINR(b.actualBalancePaise)} (difference {formatINR(b.differencePaise, { signed: true })}).</div></div>
    ));
    (rec.notes || []).forEach((n, i) => extra.push(<div key={'note' + i} className="callout"><Icon name="info" size={15} /><div>{n}</div></div>));
  } else if (status === 'unavailable') {
    (rec.notes || []).forEach((n, i) => extra.push(<div key={'note' + i} className="callout"><Icon name="info" size={15} /><div>{n}</div></div>));
  }
  const chips = (rec.statements || []).map((rs) => {
    const st = stmtById[rs.statementId];
    const label = summary.isMulti && st ? monthLabel(st.meta.reportMonth) : (rs.fileName || 'Statement');
    const text = rs.status === 'reconciled' ? 'Reconciled' : rs.status === 'mismatch' ? 'Mismatch ' + formatINR(rs.differencePaise, { signed: true }) : 'Unavailable';
    const cls = rs.status === 'reconciled' ? 'good' : rs.status === 'mismatch' ? 'bad' : 'warn';
    return <span key={rs.statementId || label} className={'badge ' + cls}>{label} · {text}</span>;
  });
  const dupCount = (summary.duplicateSuspects || []).length;
  return (
    <div className={'recon-banner is-' + status} role="status" data-testid="recon-banner">
      <div className="recon-icon"><Icon name={iconName} size={18} /></div>
      <div className="recon-text">
        <div className="recon-title" data-testid="recon-title">{title}</div>
        <div className="recon-detail" data-testid="recon-detail">{detail}</div>
      </div>
      <div className="recon-side">{side}</div>
      {extra.length || chips.length > 1 || dupCount ? (
        <div className="recon-extra">
          {extra}
          {chips.length > 1 ? <div className="recon-chiprow">{chips}</div> : null}
          {dupCount ? <div className="callout warning"><Icon name="alert" size={15} /><div><strong>{dupCount} possible duplicate{dupCount === 1 ? '' : 's'}</strong> kept for review.</div></div> : null}
        </div>
      ) : null}
    </div>
  );
}

export default function DashboardView() {
  const { state, selectedMonths, months, actualTheme, commit, showToast } = useApp();
  const calc = window.FinLens.calculations;
  const summary = useMemo(() => calc.summarizeSelection(state, selectedMonths), [state, selectedMonths, calc]);
  const allTrends = useMemo(() => calc.computeMonthlyTrends(state), [state, calc]);
  const catMap = useMemo(() => categoryMapOf(state), [state]);
  const th = useMemo(() => chartTokens(), [actualTheme]);
  const [drill, setDrill] = useState(null);
  const [originalTxn, setOriginalTxn] = useState(null);
  const [editingTxnId, setEditingTxnId] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [exportOpen, setExportOpen] = useState(false);
  const [pdfChooser, setPdfChooser] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [sampleConfirm, setSampleConfirm] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const exportRef = useRef(null);

  useEffect(() => {
    if (!exportOpen) return undefined;
    const onDoc = (e) => { if (exportRef.current && !exportRef.current.contains(e.target)) setExportOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [exportOpen]);

  const scrollToSection = useCallback((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const openDrill = useCallback((title, subtitle, txns, kind, filterPatch) => {
    setDrill({ title, subtitle, txns, kind: kind || 'debit', filterPatch: filterPatch || null });
  }, []);

  const openTransactions = useCallback((patch) => {
    resetStoredFilters('transactions');
    setStoredFilters('transactions', { ...defaultFilters(), ...patch });
    navigateTo('transactions');
  }, []);

  const loadSample = useCallback(async () => {
    setSampleBusy(true);
    const res = await commit((draft) => {
      const keep = { theme: draft.settings.theme, dateOrder: draft.settings.dateOrder, sidebarMode: draft.settings.sidebarMode };
      const sample = window.FinLens.demo.buildSampleState();
      sample.settings.theme = keep.theme;
      sample.settings.dateOrder = keep.dateOrder;
      sample.settings.sidebarMode = keep.sidebarMode;
      sample.settings.selectedMonths = [sample.settings.activeMonth];
      Object.keys(draft).forEach((k) => { delete draft[k]; });
      Object.assign(draft, sample);
    });
    setSampleBusy(false);
    if (res.ok) {
      resetStoredFilters('transactions');
      resetStoredFilters('dashboard-history');
      setSampleConfirm(false);
      showToast('Sample data loaded · Oct–Dec 2025', 'info', 3600, 'main');
      navigateTo('dashboard');
    }
  }, [commit, showToast]);

  async function onSampleClick() {
    const hasData = state.statements.length || state.rules.length || state.customCategories.length;
    if (!hasData) { await loadSample(); return; }
    setSampleConfirm(true);
  }

  function doCsv() {
    setExportOpen(false);
    const res = exportCsv(state, selectedMonths);
    if (!res.ok) { showToast((res.error && res.error.message) || 'CSV export failed.', 'error'); return; }
    showToast('CSV downloaded · ' + res.rowCount + ' rows', 'success', undefined, 'main');
  }
  function doExcel() {
    setExportOpen(false);
    const res = exportExcel(state, selectedMonths);
    if (!res.ok) { showToast((res.error && res.error.message) || 'Excel export failed.', 'error', 6000); return; }
    showToast('Excel downloaded', 'success', undefined, 'main');
  }
  function downloadPdf(monthKey) {
    const res = exportPdfForMonth(state, monthKey);
    if (!res.ok) { showToast((res.error && res.error.message) || 'The PDF report could not be generated.', 'error', 6000); return; }
    setPdfChooser(false);
    showToast('Report downloaded · ' + res.pageCount + ' pages', 'success', 3600, 'main');
  }
  async function downloadPdfMany(monthKeys) {
    if (pdfBusy || !monthKeys || !monthKeys.length) return;
    setPdfBusy(true);
    const res = await exportPdfForMonths(state, monthKeys);
    setPdfBusy(false);
    if (!res.ok) { showToast((res.error && res.error.message) || 'The PDF report could not be generated.', 'error', 6000); return; }
    setPdfChooser(false);
    showToast((res.monthKeys.length === 1 ? 'Report downloaded' : 'Reports downloaded') + ' · ' + res.pageCount + ' pages', 'success', 3600, 'main');
  }
  function onPdfClick() {
    if (pdfBusy) return;
    if (!summary.isMulti) { downloadPdf(summary.primaryMonth); return; }
    const ready = selectedMonths.filter((mk) => {
      const info = months.find((m) => m.monthKey === mk);
      return !info || !(info.pendingCount > 0);
    });
    if (ready.length === selectedMonths.length) { downloadPdfMany(selectedMonths); return; }
    setPdfChooser(true);
  }
  const readySelectedMonths = selectedMonths.filter((mk) => {
    const info = months.find((m) => m.monthKey === mk);
    return !info || !(info.pendingCount > 0);
  });
  const pdfDisabled = !summary.isMulti && summary.pendingCount > 0;
  const pdfTitle = !summary.isMulti && pdfDisabled
    ? 'Resolve ' + summary.pendingCount + ' pending item' + (summary.pendingCount === 1 ? '' : 's') + ' to unlock the report.'
    : (summary.isMulti
      ? (readySelectedMonths.length === selectedMonths.length
        ? 'Download combined PDF report for ' + selectedMonths.length + ' months'
        : 'Choose a month or download all ready months as one PDF')
      : 'Download the PDF report for ' + monthLabel(summary.primaryMonth));

  // Chart configs
  const chartMemo = useMemo(() => {
    const expBuckets = summary.expenseDistribution || [];
    const labelOf = (b) => (b && b.isOther ? 'Other' : displayBucketName(b));
    const configs = {};

    const incomeTotal = summary.totalIncomePaise + summary.totalExpensesPaise;
    if (incomeTotal > 0) {
      configs.incomeExpense = {
        type: 'bar',
        data: { labels: ['Income', 'Expenses'], datasets: [{ label: 'Amount', data: [summary.totalIncomePaise, summary.totalExpensesPaise], backgroundColor: multiGradientFill([th.positive, th.negative]), borderRadius: 8, borderSkipped: false, maxBarThickness: 96, categoryPercentage: 0.5 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
          plugins: { legend: { display: false }, tooltip: baseTooltip(th, (c, v) => ' ' + c.label + ': ' + formatINR(v)) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.ink2, font: { size: 12, family: 'Poppins', weight: '500' } } }, y: { beginAtZero: true, grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
          onClick: (evt, els) => {
            if (!els.length) return;
            if (els[0].index === 0) openDrill('Income transactions', 'Counts toward Total Income · ' + selectionTitle(selectedMonths), summary.income.incomeTxns, 'credit');
            else openDrill('Expense transactions', 'Counts toward Total Expenses · ' + selectionTitle(selectedMonths), summary.expenseTxns, 'debit');
          }
        }
      };
    }
    if (expBuckets.length) {
      configs.expenseDist = {
        type: 'doughnut',
        data: { labels: expBuckets.map(labelOf), datasets: [{ data: expBuckets.map((b) => b.totalPaise), backgroundColor: expBuckets.map((b) => b.color), borderColor: th.surface, borderWidth: 2, hoverOffset: 6 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 200 }, cutout: '62%',
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th, (c, v) => { const b = expBuckets[c.dataIndex]; return ' ' + labelOf(b) + ': ' + formatINR(v) + ' (' + b.pct.toFixed(1) + '%)'; }) },
          onClick: (evt, els) => {
            if (!els.length) return;
            const b = expBuckets[els[0].index]; if (!b) return;
            openDrill(labelOf(b), formatINR(b.totalPaise) + ' · ' + b.count + ' transaction' + (b.count === 1 ? '' : 's') + ' · ' + (b.pending ? 'still pending' : b.pct.toFixed(1) + '% of Total Expenses'), b.txns, 'debit', b.pending ? { category: '__pending__', direction: 'debit' } : { category: b.categoryId, direction: 'debit' });
          }
        }
      };
      let categoryBuckets = expBuckets;
      if (!showAllCategories && expBuckets.length > 8) {
        const top = expBuckets.slice(0, 8);
        const rest = expBuckets.slice(8);
        const restTxns = [];
        const categories = [];
        let restTotal = 0, restCount = 0;
        rest.forEach((b) => {
          restTotal += b.totalPaise || 0;
          restCount += b.count || 0;
          (b.txns || []).forEach((t) => restTxns.push(t));
          const id = b.pending ? '__pending__' : b.categoryId;
          if (id && !categories.includes(id)) categories.push(id);
        });
        const pct = summary.totalExpensesPaise > 0 ? (restTotal / summary.totalExpensesPaise) * 100 : 0;
        categoryBuckets = top.concat([{
          categoryId: '__other__', name: 'Other', isOther: true, color: th.muted,
          totalPaise: restTotal, count: restCount, pct, txns: restTxns, pending: false,
          categories, hiddenCount: rest.length
        }]);
      }
      configs.categoryBar = {
        type: 'bar',
        data: { labels: categoryBuckets.map(labelOf), datasets: [{ label: 'Expenses', data: categoryBuckets.map((b) => b.totalPaise), backgroundColor: multiGradientFill(categoryBuckets.map((b) => b.color), { horizontal: true }), borderRadius: 6, borderSkipped: false, maxBarThickness: 24, categoryPercentage: 0.78 }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
          plugins: { legend: { display: false }, tooltip: baseTooltip(th, (c, v) => { const b = categoryBuckets[c.dataIndex]; return ' ' + labelOf(b) + ': ' + formatINR(v) + ' (' + b.count + ' txn' + (b.count === 1 ? '' : 's') + ')'; }) },
          scales: {
            x: { beginAtZero: true, grid: gridLines(th), border: { display: false }, ticks: axisTick(th) },
            y: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, color: th.ink2, font: { size: 11.5, family: 'Poppins' }, callback: function (value) { const l = this.getLabelForValue(value); return l.length > 22 ? l.slice(0, 21) + '…' : l; } } }
          },
          onClick: (evt, els) => {
            if (!els.length) return;
            const b = categoryBuckets[els[0].index]; if (!b) return;
            if (b.isOther) {
              openDrill('Other expenses', formatINR(b.totalPaise) + ' · ' + b.count + ' transaction' + (b.count === 1 ? '' : 's') + ' · ' + b.categories.length + ' categories', b.txns, 'debit', { direction: 'debit', categories: b.categories });
              return;
            }
            openDrill(labelOf(b), formatINR(b.totalPaise) + ' · ' + b.count + ' transaction' + (b.count === 1 ? '' : 's') + ' · ' + b.pct.toFixed(1) + '% of Total Expenses', b.txns, 'debit', b.pending ? { category: '__pending__', direction: 'debit' } : { category: b.categoryId, direction: 'debit' });
          }
        }
      };
    }
    const trendMonths = allTrends.months || [];
    if (trendMonths.length) {
      configs.cashflow = {
        type: 'line',
        data: {
          labels: trendMonths.map((m) => m.shortLabel),
          datasets: [
            { label: 'Credits', data: trendMonths.map((m) => m.creditsPaise), borderColor: th.positive, backgroundColor: gradientFill(th.positive, { alphaTop: 0.22, alphaBottom: 0.01 }), tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, fill: true, pointBackgroundColor: th.positive },
            { label: 'Debits', data: trendMonths.map((m) => m.debitsPaise), borderColor: th.negative, backgroundColor: gradientFill(th.negative, { alphaTop: 0.18, alphaBottom: 0.01 }), tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, fill: true, pointBackgroundColor: th.negative },
            { label: 'Net cash flow', data: trendMonths.map((m) => m.netCashFlowPaise), borderColor: th.primary, backgroundColor: th.primary, tension: 0.35, pointRadius: 3.5, pointHoverRadius: 6, borderWidth: 2.2, borderDash: [5, 4], fill: false, pointBackgroundColor: th.primary }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 200 }, interaction: { mode: 'index', intersect: false },
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
          scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 11.5, family: 'Poppins' } } }, y: { grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
          onClick: (evt, els) => {
            if (!els.length) return;
            const m = trendMonths[els[0].index]; if (!m) return;
            commit((draft) => { draft.settings.selectedMonths = [m.monthKey]; draft.settings.activeMonth = m.monthKey; });
          }
        }
      };
    }
    const dcTotal = summary.totalCreditsPaise + summary.totalDebitsPaise;
    if (dcTotal > 0) {
      const debitTxns = summary.transactions.filter((t) => t.debitPaise > 0);
      const creditTxns = summary.transactions.filter((t) => t.creditPaise > 0);
      configs.debitCredit = {
        type: 'doughnut',
        data: { labels: ['Debits', 'Credits'], datasets: [{ data: [summary.totalDebitsPaise, summary.totalCreditsPaise], backgroundColor: [th.negative, th.positive], borderColor: th.surface, borderWidth: 2, hoverOffset: 6 }] },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 200 }, cutout: '64%',
          plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th, (c, v) => ' ' + c.label + ': ' + formatINR(v)) },
          onClick: (evt, els) => {
            if (!els.length) return;
            const isDebit = els[0].index === 0;
            const txns = isDebit ? debitTxns : creditTxns;
            openDrill(isDebit ? 'All debit transactions' : 'All credit transactions', formatINR(isDebit ? summary.totalDebitsPaise : summary.totalCreditsPaise) + ' · ' + txns.length + ' transaction' + (txns.length === 1 ? '' : 's') + ' · ' + selectionTitle(selectedMonths), txns, isDebit ? 'debit' : 'credit', { direction: isDebit ? 'debit' : 'credit' });
          }
        }
      };
    }
    return configs;
  }, [summary, allTrends, th, selectedMonths, openDrill, commit, showAllCategories]);

  // Empty app → onboarding
  if (!state.statements.length || !summary.hasData) {
    return (
      <div className="view-enter">
        <div className="onboard" data-testid="onboarding">
          <h2>See your month at a glance.</h2>
          <p>Upload a PDF, CSV or Excel statement. FinLens extracts every transaction, sorts it, and checks the totals against your statement.</p>
          <div className="onboard-actions">
            <button type="button" className="btn primary lg" data-testid="onboard-upload" onClick={() => navigateTo('upload')}><Icon name="upload" size={17} /> Upload a statement</button>
            <button type="button" className="btn secondary lg" data-testid="onboard-sample" disabled={sampleBusy} onClick={onSampleClick}><Icon name="eye" size={17} /> Try sample data</button>
          </div>
          <div className="onboard-features">
            <div className="onboard-feature"><Icon name="file" size={18} /><strong>Exact extraction</strong><p>Every row kept as written.</p></div>
            <div className="onboard-feature"><Icon name="users" size={18} /><strong>You confirm transfers</strong><p>Unclear UPI transfers wait for you.</p></div>
            <div className="onboard-feature"><Icon name="shield" size={18} /><strong>Checked against your bank</strong><p>Opening + credits − debits must equal closing.</p></div>
          </div>
          <div className="onboard-sample"><Icon name="info" size={14} /><span>Optional demo data: Oct–Dec 2025, labelled as sample.</span></div>
        </div>
        {sampleConfirm ? <SampleConfirm busy={sampleBusy} state={state} onConfirm={loadSample} onClose={() => setSampleConfirm(false)} /> : null}
      </div>
    );
  }

  const title = selectionTitle(selectedMonths);
  const sub = periodLabel(summary) + ' · ' + summary.txnCount + ' transactions' + (summary.statementCount > 1 ? ' · ' + summary.statementCount + ' statements' : '');
  const acctLabels = [];
  summary.statements.forEach((st) => { const name = st.meta.accountLabel || st.meta.bankName || st.fileName; if (name && !acctLabels.includes(name)) acctLabels.push(name); });
  const isDebitStrip = summary.excludedDebitsPaise || summary.excludedCreditsPaise;
  const dupCount = (summary.duplicateSuspects || []).length;
  const sortedRent = summary.rent.txns.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const sortedTiffin = summary.tiffin.txns.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const incomeRows = summary.income.rows.filter((r) => r.key === '__income_total__' || r.key === '__total_credits__' || r.count > 0);
  const recent = summary.transactions.map((t, i) => ({ t, i })).sort((a, b) => String(b.t.date).localeCompare(String(a.t.date)) || b.i - a.i).slice(0, 6).map((x) => x.t);
  const monthsInfo = {};
  months.forEach((m) => { monthsInfo[m.monthKey] = m; });
  const hasReconSideNotes = dupCount > 0 || summary.integrityWarnings.length > 0;
  const showReconBanner = summary.reconStatus !== 'reconciled' || hasReconSideNotes;
  const reconSuffix = summary.isMulti ? ' · ' + summary.selectedMonths.length + ' months' : (summary.statementCount > 1 ? ' · ' + summary.statementCount + ' statements' : '');

  return (
    <div className="view-enter">
      <div className="dash-hero" id="dash-overview">
        <div>
          <h2 data-testid="dash-month-title">{title}</h2>
          <div className="dash-sub">{sub}</div>
          <div className="hero-meta">
            {summary.isSample ? <span className="chip sample"><Icon name="sparkles" size={12} /> Sample data</span> : null}
            {summary.reconStatus === 'reconciled' ? (
              <span className="chip good" data-testid="recon-chip" title={reconChipTooltip(summary)}>
                <Icon name="check" size={12} /> Reconciled{reconSuffix}
              </span>
            ) : null}
            {acctLabels.map((a) => <span key={a} className="chip"><Icon name="file" size={12} /> {a}</span>)}
          </div>
        </div>
        <div className="hero-actions">
          <span className={'ready-chip ' + (summary.pendingCount > 0 ? 'pending' : 'ok')} data-testid="ready-chip">
            <Icon name={summary.pendingCount > 0 ? 'alert' : 'check'} size={14} />
            {summary.pendingCount > 0 ? summary.pendingCount + ' to confirm' : 'Ready for report'}
          </span>
          <button type="button" className="btn primary" data-testid="download-pdf" disabled={pdfDisabled || pdfBusy} title={pdfTitle} onClick={onPdfClick}>
            <Icon name="file" size={16} /> Download PDF
          </button>
          <div className="export-wrap" ref={exportRef}>
            <button type="button" className="btn secondary" data-testid="export-toggle" aria-haspopup="true" aria-expanded={exportOpen} onClick={() => setExportOpen((v) => !v)}>
              <Icon name="download" size={16} /> Export <Icon name="chevronDown" size={14} />
            </button>
            {exportOpen ? (
              <div className="export-menu" role="menu" data-testid="export-menu">
                <button type="button" role="menuitem" data-testid="export-csv" onClick={doCsv}><Icon name="file" size={15} /> Transactions (CSV)</button>
                <button type="button" role="menuitem" data-testid="export-xlsx" onClick={doExcel}><Icon name="reports" size={15} /> Workbook (Excel)</button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {showReconBanner ? <ReconBanner summary={summary} state={state} /> : null}

      <nav className="dash-jumps" aria-label="Dashboard sections" data-testid="dash-jumps">
        <button type="button" onClick={() => scrollToSection('dash-overview')} data-testid="dash-jump-overview"><Icon name="dashboard" size={14} /> Overview</button>
        <button type="button" onClick={() => scrollToSection('dash-charts')} data-testid="dash-jump-charts"><Icon name="reports" size={14} /> Charts</button>
        <button type="button" onClick={() => scrollToSection('dash-breakdown')} data-testid="dash-jump-breakdown"><Icon name="receipt" size={14} /> Breakdown</button>
        <button type="button" onClick={() => scrollToSection('dash-history')} data-testid="dash-jump-history"><Icon name="transactions" size={14} /> History</button>
      </nav>

      <div className="stat-grid">
        <StatGroup label="Balances" icon="wallet" cols={2}>
          <StatCard id="opening" label="Opening Balance" value={summary.openingBalancePaise === null ? 'Not available' : formatINR(summary.openingBalancePaise)} help={summary.openingBalancePaise === null ? 'Not in statement' : 'Statement opening'} icon="wallet" accent="neutral" smallValue={summary.openingBalancePaise === null} />
          <StatCard id="closing" label="Closing Balance" value={summary.closingBalancePaise === null ? 'Not available' : formatINR(summary.closingBalancePaise)} help={summary.closingBalancePaise === null ? 'Not in statement' : 'Statement closing'} icon="wallet" accent="neutral" smallValue={summary.closingBalancePaise === null} />
        </StatGroup>
        <StatGroup label="Cash flow" icon="transactions" cols={3}>
          <StatCard id="credits" label="Total Credits" value={formatINR(summary.totalCreditsPaise)} help="All money in" icon="arrowDown" accent="positive" />
          <StatCard id="debits" label="Total Debits" value={formatINR(summary.totalDebitsPaise)} help="All money out" icon="arrowUp" accent="negative" />
          <StatCard id="net" label="Net Cash Flow" value={formatINR(summary.netCashFlowPaise, { signed: true })} help="Credits − debits" icon={summary.netCashFlowPaise >= 0 ? 'trendUp' : 'trendDown'} accent={summary.netCashFlowPaise >= 0 ? 'positive' : 'negative'} />
        </StatGroup>
        <StatGroup label="Income & spending" icon="receipt" cols={3}>
          <StatCard id="income" label="Total Income" value={formatINR(summary.totalIncomePaise)} help="Excludes refunds & transfers" icon="trendUp" accent="positive" />
          <StatCard id="refunds" label="Total Refunds" value={formatINR(summary.totalRefundsPaise)} help="Not income" icon="refresh" accent="positive" />
          <StatCard id="expenses" label="Total Expenses" value={formatINR(summary.totalExpensesPaise)} help="Spending, excl. own transfers" icon="receipt" accent="negative" />
        </StatGroup>
      </div>
      <div className="stat-strip" data-testid="stat-strip">
        <span className="strip-item" title="Total Expenses − refunds − reimbursements"><Icon name="receipt" size={14} /> Net spending <strong className={summary.netSpendingPaise < 0 ? 'pos' : ''}>{formatINR(summary.netSpendingPaise, { signed: true })}</strong></span>
        {isDebitStrip ? <span className="strip-item" title="Excluded from income and expenses"><Icon name="info" size={14} /> Own-account transfers <strong>{formatINR(summary.excludedDebitsPaise)} out · {formatINR(summary.excludedCreditsPaise)} in</strong></span> : null}
        {dupCount ? <span className="strip-item warn"><Icon name="alert" size={14} /> {dupCount} possible duplicate{dupCount === 1 ? '' : 's'}</span> : null}
      </div>
      {summary.integrityWarnings.length ? (
        <div className="callout danger mt-2"><Icon name="alert" size={16} /><div><strong>Data checks flagged {summary.integrityWarnings.length} issue{summary.integrityWarnings.length === 1 ? '' : 's'}</strong><ul>{summary.integrityWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div></div>
      ) : null}

      {summary.pendingCount ? (
        <div className="card pending-card" id="pending-panel" data-testid="pending-panel">
          <div className="card-head">
            <div className="pending-head-left">
              <span className="pending-ico"><Icon name="alert" size={17} /></span>
              <div>
                <h3 data-testid="pending-title">{summary.pendingCount} to confirm</h3>
                <p>Pick a category for each — FinLens doesn't guess.</p>
              </div>
            </div>
          </div>
          {summary.pending.personal.length ? (
            <>
              <div className="pending-group-label"><Icon name="users" size={13} /> Personal transfers · {summary.pending.personal.length}</div>
              {summary.pending.personal.map((t) => <PendingRow key={t.id} t={t} catMap={catMap} onEdit={setEditingTxnId} onOriginal={setOriginalTxn} />)}
            </>
          ) : null}
          {summary.pending.other.length ? (
            <>
              <div className="pending-group-label"><Icon name="info" size={13} /> Uncategorized · {summary.pending.other.length}</div>
              {summary.pending.other.map((t) => <PendingRow key={t.id} t={t} catMap={catMap} onEdit={setEditingTxnId} onOriginal={setOriginalTxn} />)}
            </>
          ) : null}
        </div>
      ) : null}

      <div className={'chart-grid' + (selectedMonths.length === 1 ? ' single-month' : '')} id="dash-charts">
        <div className="card chart-card">
          <div className="card-head"><div><h3>Income vs Expenses</h3></div></div>
          <ChartCanvas testId="chart-income-expense" config={chartMemo.incomeExpense} empty={!chartMemo.incomeExpense} emptyText="No income or expenses for this selection." title="Click a bar to view transactions" ariaLabel="Bar chart comparing total income and total expenses" compact={selectedMonths.length === 1} />
        </div>
        <div className="card chart-card">
          <div className="card-head"><div><h3>Expense Distribution</h3><p>Share of spending</p></div></div>
          <ChartCanvas testId="chart-expense-dist" config={chartMemo.expenseDist} empty={!chartMemo.expenseDist} emptyText="No expenses for this selection." title="Click a slice to view transactions" ariaLabel="Doughnut chart of expense distribution by category" compact={selectedMonths.length === 1} />
        </div>
        <div className="card chart-card">
          <div className="card-head"><div><h3>Monthly Cash Flow</h3><p>Across imported months</p></div></div>
          <ChartCanvas testId="chart-cashflow" config={chartMemo.cashflow} empty={!chartMemo.cashflow} emptyText="No months imported yet." title="Click a month to select it" ariaLabel="Line chart of monthly credits, debits and net cash flow" compact={selectedMonths.length === 1} />
        </div>
        <div className="card chart-card">
          <div className="card-head"><div><h3>Debits vs Credits</h3><p>Money out vs in</p></div></div>
          <ChartCanvas testId="chart-debit-credit" config={chartMemo.debitCredit} empty={!chartMemo.debitCredit} emptyText="No debits or credits for this selection." title="Click a slice to view transactions" ariaLabel="Doughnut chart comparing total debits and total credits" compact={selectedMonths.length === 1} />
        </div>
        <div className="card chart-card span-2">
          <div className="card-head">
            <div><h3>Category-wise Expenses</h3><p>Largest first{showAllCategories ? '' : ' · top 8 + Other'}</p></div>
            <button type="button" className="link-btn" data-testid="category-show-all" aria-pressed={showAllCategories} onClick={() => setShowAllCategories((v) => !v)}>
              {showAllCategories ? 'Top 8 only' : 'Show all categories'}
            </button>
          </div>
          <ChartCanvas testId="chart-category" config={chartMemo.categoryBar} empty={!chartMemo.categoryBar} emptyText="No expenses for this selection." title="Click a bar to view transactions" ariaLabel="Horizontal bar chart of expenses by category" compact={selectedMonths.length === 1 && !showAllCategories ? true : false} />
        </div>
      </div>

      <div className="spotlight-grid">
        <Spotlight kind="rent" title="Rent" icon="home" bucket={summary.rent} txns={sortedRent} testId="spotlight-rent" />
        <Spotlight kind="tiffin" title="Tiffin" icon="utensils" bucket={summary.tiffin} txns={sortedTiffin} testId="spotlight-tiffin" />
      </div>

      <div className="breakdown-layout" id="dash-breakdown">
        <div className="card breakdown-card" data-testid="other-expenses-card">
          <div className="card-head"><div><h3>Other Expenses</h3><p>Excludes Rent &amp; Tiffin.</p></div></div>
          <div className="card-body">
            {summary.otherBreakdown.length ? (
              <>
                <div className="breakdown-summary">
                  <span className="breakdown-total">{formatINR(summary.otherExpensesPaise)}</span>
                  <span className="breakdown-sub">{summary.otherBreakdown.length} categor{summary.otherBreakdown.length === 1 ? 'y' : 'ies'}</span>
                </div>
                <div className="breakdown-list">
                  {summary.otherBreakdown.map((b, idx) => {
                    const isOpen = !!expanded[idx];
                    const txns = b.txns.slice().sort((a, c) => String(a.date).localeCompare(String(c.date)));
                    return (
                      <div key={b.categoryId || 'pending-' + idx} className="breakdown-row" data-testid={'breakdown-row-' + idx}>
                        <button type="button" className="breakdown-main" data-testid={'breakdown-toggle-' + idx} aria-expanded={isOpen} style={{ '--cat': b.color }} onClick={() => setExpanded((prev) => ({ ...prev, [idx]: !prev[idx] }))}>
                          <span className="breakdown-dot"><Icon name={b.pending ? 'alert' : 'receipt'} size={16} /></span>
                          <span className="breakdown-info">
                            <span className="breakdown-name-line"><span className="breakdown-name">{displayBucketName(b)}</span><span className="breakdown-amt">{formatINR(b.totalPaise)}</span></span>
                            <span className="breakdown-meter">
                              <span className="breakdown-bar"><span className="breakdown-bar-fill" style={{ width: Math.max(2, Math.min(100, b.pct)).toFixed(1) + '%', '--cat': b.color }} /></span>
                              <span className="breakdown-pct">{b.pct.toFixed(1)}%</span>
                              <span className="breakdown-count">{b.count} txn{b.count === 1 ? '' : 's'}</span>
                            </span>
                          </span>
                          <span className={'breakdown-chevron' + (isOpen ? ' open' : '')}><Icon name="chevronRight" size={15} /></span>
                        </button>
                        {isOpen ? (
                          <div className="breakdown-txns" data-testid={'breakdown-txns-' + idx}>
                            {txns.map((t) => (
                              <div key={t.id} className="breakdown-txn">
                                <span className="breakdown-txn-left"><span className="breakdown-txn-date">{formatDate(t.date)}</span><span className="breakdown-txn-desc" title={t.description}>{simplifyDescription(t.description).display}</span></span>
                                <span className="breakdown-txn-amt">{formatINR(t.debitPaise)}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="empty-state" style={{ padding: '22px 8px' }}><div className="empty-ico"><Icon name="check" size={22} /></div><h3>No other expenses</h3><p>Rent and Tiffin are shown above.</p></div>
            )}
          </div>
        </div>

        <div className="breakdown-side">
          <div className="card income-card" data-testid="income-card">
            <div className="card-head"><div><h3>Income &amp; Refunds</h3><p>What counts as income — and what doesn't.</p></div></div>
            <div className="card-body">
              <div className="income-list">
                {incomeRows.map((r) => {
                  const cls = r.group === 'subtotal' ? ' subtotal' : r.group === 'total' ? ' total' : '';
                  const label = r.key === 'excluded-credits' ? 'Internal / excluded credits' : r.label;
                  const zero = r.totalPaise === 0 && r.group !== 'subtotal' && r.group !== 'total';
                  return (
                    <div key={r.key} className={'income-row' + cls} data-testid={'income-row-' + r.key}>
                      <span className="income-label">
                        {r.color ? <span className="dot" style={{ background: r.color }} /> : null}
                        <span>{label}</span>
                        {r.key !== '__total_credits__' ? <span className="income-count">{r.count} txn{r.count === 1 ? '' : 's'}</span> : null}
                      </span>
                      <span className={'income-val' + (zero ? ' muted' : '')}>{formatINR(r.totalPaise)}</span>
                    </div>
                  );
                })}
              </div>
              <div className="note-line"><Icon name="info" size={14} /> Only the Total Income group counts as income.</div>
            </div>
          </div>

          <div className="card recent-card" data-testid="recent-card">
            <div className="card-head"><div><h3>Recent Transactions</h3><p>Latest 6</p></div><button type="button" className="link-btn" data-testid="recent-view-all" onClick={() => navigateTo('transactions')}>View all <Icon name="chevronRight" size={14} /></button></div>
            {recent.length ? (
              <div className="mini-txn-list">
                {recent.map((t) => {
                  const pending = effectivePending(t, catMap);
                  const cat = t.categoryId ? catMap[t.categoryId] : null;
                  const color = pending ? 'var(--warning-bright)' : (cat ? cat.color : 'var(--muted)');
                  const isDebit = t.debitPaise > 0;
                  const label = pending ? (t.status === 'needs_review' ? 'Needs review' : 'Uncategorized') : (cat ? cat.name : '');
                  return (
                    <div key={t.id} className="mini-txn" data-testid="recent-item" title={t.description}>
                      <span className="mini-txn-ico" style={{ '--cat': color }}><Icon name={pending ? 'alert' : (isDebit ? 'arrowUp' : 'arrowDown')} size={16} /></span>
                      <div className="mini-txn-main">
                        <div className="mini-txn-desc">{simplifyDescription(t.description).display}</div>
                        <div className="mini-txn-meta"><span>{formatDate(t.date)}</span><span>·</span><span>{label}{t.isSample ? ' · Sample' : ''}</span></div>
                      </div>
                      <div className={'mini-txn-amt ' + (isDebit ? 'debit' : 'credit')}>{isDebit ? '-' : '+'}{formatINR(isDebit ? t.debitPaise : t.creditPaise)}</div>
                    </div>
                  );
                })}
              </div>
            ) : <div className="empty-state" style={{ padding: 24 }}><p>No transactions yet.</p></div>}
          </div>
        </div>
      </div>

      <div className="section-head" id="dash-history">
        <div><h2>Complete Transaction History</h2><p>All {summary.txnCount} transactions · {title}</p></div>
      </div>
      <TransactionPanel tableId="dashboard-history" transactions={summary.transactions} pageSize={10} compact onEdit={setEditingTxnId} onViewOriginal={setOriginalTxn} />

      {drill ? <DrillModal drill={drill} onClose={() => setDrill(null)} onOpenTransactions={openTransactions} onViewOriginal={setOriginalTxn} /> : null}
      {originalTxn ? <NarrationModal txn={originalTxn} onClose={() => setOriginalTxn(null)} /> : null}
      {editingTxnId ? <EditCategoryModal txnId={editingTxnId} onClose={() => setEditingTxnId(null)} /> : null}
      {sampleConfirm ? <SampleConfirm busy={sampleBusy} state={state} onConfirm={loadSample} onClose={() => setSampleConfirm(false)} /> : null}
      {pdfChooser ? (
        <Modal
          title="Choose a month for the PDF"
          subtitle="Months with pending items must be confirmed first. You can download one month or combine all ready months into one PDF."
          onClose={() => setPdfChooser(false)}
          testId="pdf-chooser"
          footer={
            <>
              {readySelectedMonths.length ? (
                <button type="button" className="btn primary" data-testid="pdf-ready-all" disabled={pdfBusy} onClick={() => downloadPdfMany(readySelectedMonths)}>
                  <Icon name="download" size={14} /> Download ready months ({readySelectedMonths.length})
                </button>
              ) : null}
              <button type="button" className="btn secondary" onClick={() => setPdfChooser(false)}>Close</button>
            </>
          }
        >
          <div className="drill-list">
            {selectedMonths.map((mk) => {
              const info = monthsInfo[mk] || { pendingCount: 0, txnCount: 0 };
              const pending = info.pendingCount || 0;
              return (
                <div key={mk} className="drill-item" style={{ alignItems: 'center' }}>
                  <div>
                    <div className="drill-item-desc"><strong>{monthLabel(mk)}</strong></div>
                    <div className="drill-item-meta"><span>{info.txnCount} transactions</span>{pending ? <span className="pill warn">{pending} to confirm</span> : <span className="pill good">Ready</span>}</div>
                  </div>
                  <button type="button" className="btn primary sm" data-testid={'pdf-month-' + mk} disabled={pending > 0 || pdfBusy} title={pending ? 'Resolve pending items first' : 'Download PDF for ' + monthLabel(mk)} onClick={() => downloadPdf(mk)}>
                    <Icon name="download" size={14} /> PDF
                  </button>
                </div>
              );
            })}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function SampleConfirm({ state, busy, onConfirm, onClose }) {
  return (
    <ConfirmDialog
      title="Replace data with sample data?"
      subtitle="This replaces everything currently in MySQL."
      confirmLabel="Use sample data"
      danger
      busy={busy}
      confirmTestId="sample-confirm"
      onConfirm={onConfirm}
      onClose={onClose}
    >
      Replaces your <strong>{state.statements.length} statement{state.statements.length === 1 ? '' : 's'}</strong>, <strong>{state.rules.length} rule{state.rules.length === 1 ? '' : 's'}</strong> and <strong>{state.customCategories.length} custom categor{state.customCategories.length === 1 ? 'y' : 'ies'}</strong> with three demo months (Oct–Dec 2025).<br /><br />Export a backup first if you want to keep your current data.
    </ConfirmDialog>
  );
}

function PendingRow({ t, catMap, onEdit, onOriginal }) {
  const simple = simplifyDescription(t.description);
  const sug = t.suggestedCategoryId ? catMap[t.suggestedCategoryId] : null;
  const isDebit = t.debitPaise > 0;
  const needsReview = t.status === 'needs_review';
  return (
    <div className={'pending-item' + (needsReview ? '' : ' uncat')} data-testid="pending-item">
      <div className="pending-main">
        <div className="pending-desc">{simple.display}</div>
        <div className="pending-meta">
          <span>{formatDate(t.date)}</span>
          {t.suggestedCategoryId && sug ? (
            <span className="pending-suggest" title="Suggestion only — not applied">Suggested: <span className="dot" style={{ background: sug.color }} />{sug.name}</span>
          ) : (
            <span className="badge neutral">No suggestion</span>
          )}
          <button type="button" className="cell-orig" title="View original narration" data-testid={'pending-original-' + t.id} onClick={() => onOriginal(t)}>
            <Icon name="eye" size={12} /> Original
          </button>
        </div>
      </div>
      <div className={'pending-amount ' + (isDebit ? 'debit' : 'credit')} title={isDebit ? 'Debit' : 'Credit'}>{isDebit ? '-' : '+'}{formatINR(isDebit ? t.debitPaise : t.creditPaise)}</div>
      <div className="pending-actions">
        <button type="button" className="btn primary sm" data-testid={'pending-categorize-' + t.id} onClick={() => onEdit(t.id)}><Icon name="tag" size={14} /> Categorize</button>
      </div>
    </div>
  );
}

function Spotlight({ kind, title, icon, bucket, txns, testId }) {
  return (
    <div className={'spotlight-card ' + kind} data-testid={testId}>
      <div className="spotlight-head">
        <span className="spotlight-icon"><Icon name={icon} size={19} /></span>
        <h3>{title}</h3>
        <span className="badge neutral spotlight-badge">{bucket.count} payment{bucket.count === 1 ? '' : 's'}</span>
      </div>
      <div className="spotlight-body">
        <div className="spotlight-total">{formatINR(bucket.totalPaise)}</div>
        <div className="spotlight-note">In Total Expenses, not in Other Expenses.</div>
      </div>
      {txns.length ? (
        <div className="spotlight-list">
          {txns.slice(0, 4).map((t) => (
            <div key={t.id} className="spotlight-item" title={t.description}>
              <div className="spotlight-item-main">
                <span className="spotlight-item-date">{formatDate(t.date)}</span>
                <span className="spotlight-item-desc">{simplifyDescription(t.description).display}</span>
              </div>
              <span className="spotlight-item-amt">{formatINR(t.debitPaise)}</span>
            </div>
          ))}
          {txns.length > 4 ? <div className="spotlight-item"><span className="muted small">+ {txns.length - 4} more payment{txns.length - 4 === 1 ? '' : 's'}</span></div> : null}
        </div>
      ) : <div className="spotlight-empty">No {kind} this month.</div>}
    </div>
  );
}
