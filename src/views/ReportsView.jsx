import React, { useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import ChartCanvas, { baseTooltip, chartTokens, gradientFill, gridLines, legend, multiGradientFill } from '../components/charts.jsx';
import DrillModal from '../components/DrillModal.jsx';
import NarrationModal from '../components/NarrationModal.jsx';
import { displayBucketName, formatINR, formatINRShort, monthLabel } from '../lib/format.js';
import { navigateTo } from '../lib/hashRoute.js';

function axisTick(th) {
  return { color: th.muted, font: { size: 11.5, family: 'Poppins' }, callback: (v) => formatINRShort(v) };
}

function Delta({ change, goodWhenUp }) {
  if (!change || change.abs === null) return <span className="muted">—</span>;
  if (change.abs === 0) return <span className="muted num">No change</span>;
  const up = change.abs > 0;
  const good = up === goodWhenUp;
  const pct = change.pct === null ? '' : ' (' + (change.pct > 0 ? '+' : '') + change.pct.toFixed(1) + '%)';
  return <span className={(good ? 'delta-good' : 'delta-bad') + ' num'}><Icon name={up ? 'trendUp' : 'trendDown'} size={13} /> {formatINR(change.abs, { signed: true })}{pct}</span>;
}

export default function ReportsView() {
  const { state, selectedMonths, selectedLabelUnused, actualTheme, commit, showToast } = useApp();
  const calc = window.FinLens.calculations;
  const trends = useMemo(() => calc.computeMonthlyTrends(state, selectedMonths), [state, selectedMonths, calc]);
  const th = useMemo(() => chartTokens(), [actualTheme]);
  const [drill, setDrill] = useState(null);
  const [originalTxn, setOriginalTxn] = useState(null);
  const ms = trends.months;
  const n = ms.length;

  const openMonth = (mk) => {
    commit((draft) => { draft.settings.selectedMonths = [mk]; draft.settings.activeMonth = mk; });
    navigateTo('dashboard');
  };

  const chartMemo = useMemo(() => {
    if (!n) return {};
    const c = {};
    c.incomeExpense = {
      type: 'bar',
      data: {
        labels: ms.map((m) => m.shortLabel),
        datasets: [
          { label: 'Income', data: ms.map((m) => m.incomePaise), backgroundColor: gradientFill(th.positive), borderRadius: 5, maxBarThickness: 38 },
          { label: 'Expenses', data: ms.map((m) => m.expensesPaise), backgroundColor: gradientFill(th.negative), borderRadius: 5, maxBarThickness: 38 },
          { label: 'Refunds', data: ms.map((m) => m.refundsPaise), backgroundColor: gradientFill(th.lightBlue), borderRadius: 5, maxBarThickness: 38 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
        plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 11.5, family: 'Poppins' } } }, y: { beginAtZero: true, grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
        onClick: (evt, els) => { if (els.length) openMonth(ms[els[0].index].monthKey); }
      }
    };
    c.net = {
      type: 'bar',
      data: { labels: ms.map((m) => m.shortLabel), datasets: [{ label: 'Net cash flow', data: ms.map((m) => m.netCashFlowPaise), backgroundColor: multiGradientFill(ms.map((m) => (m.netCashFlowPaise >= 0 ? th.positive : th.negative))), borderRadius: 6, maxBarThickness: 56 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
        plugins: { legend: { display: false }, tooltip: baseTooltip(th, (ctx, v) => ' Net cash flow: ' + formatINR(v, { signed: true })) },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 11.5, family: 'Poppins' } } }, y: { grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
        onClick: (evt, els) => { if (els.length) openMonth(ms[els[0].index].monthKey); }
      }
    };
    c.rentTiffin = {
      type: 'bar',
      data: {
        labels: ms.map((m) => m.shortLabel),
        datasets: [
          { label: 'Rent', data: ms.map((m) => m.rentPaise), backgroundColor: gradientFill(th.primary), borderRadius: 5, maxBarThickness: 38 },
          { label: 'Tiffin', data: ms.map((m) => m.tiffinPaise), backgroundColor: gradientFill(th.lightBlue), borderRadius: 5, maxBarThickness: 38 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
        plugins: { legend: legend(th, true, 'bottom'), tooltip: baseTooltip(th) },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 11.5, family: 'Poppins' } } }, y: { beginAtZero: true, grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
        onClick: (evt, els) => { if (els.length) openMonth(ms[els[0].index].monthKey); }
      }
    };
    const cats = trends.categories;
    if (cats.length) {
      const mobileLegend = typeof window !== 'undefined' && window.innerWidth <= 640;
      const legendRank = {};
      cats.slice().sort((a, b) => b.totalPaise - a.totalPaise).forEach((cat, idx) => { legendRank[cat.id] = idx; });
      c.categoryTrends = {
        type: 'bar',
        data: {
          labels: ms.map((m) => m.shortLabel),
          datasets: cats.map((cat) => ({ label: cat.pending ? 'Pending' : cat.name, data: ms.map((m) => cat.totals[m.monthKey] || 0), backgroundColor: gradientFill(cat.color), borderRadius: 3, stack: 'expenses', maxBarThickness: 64 }))
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 200 },
          plugins: {
            legend: { display: true, position: 'bottom', labels: { color: th.ink2, usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 10, font: { size: 11, family: 'Poppins' }, filter: function (item) { if (!mobileLegend) return true; const cat = cats[item.datasetIndex]; return !!cat && (cat.pending || (legendRank[cat.id] || 0) < 7); } } },
            tooltip: baseTooltip(th, (ctx, v) => ' ' + ctx.dataset.label + ': ' + formatINR(v))
          },
          scales: { x: { stacked: true, grid: { display: false }, border: { display: false }, ticks: { color: th.muted, font: { size: 11.5, family: 'Poppins' } } }, y: { stacked: true, beginAtZero: true, grid: gridLines(th), border: { display: false }, ticks: axisTick(th) } },
          onClick: (evt, els) => {
            if (!els.length) return;
            const pt = els[0];
            const cat = cats[pt.datasetIndex]; const m = ms[pt.index];
            if (!cat || !m) return;
            const s = trends.monthSummaries[pt.index];
            const bucket = s.expenseDistribution.find((b) => b.categoryId === cat.id);
            if (!bucket) return;
            setDrill({ title: (cat.pending ? 'Pending' : cat.name) + ' · ' + m.label, subtitle: formatINR(bucket.totalPaise) + ' · ' + bucket.count + ' transactions · ' + bucket.pct.toFixed(1) + '% of Total Expenses', txns: bucket.txns, kind: 'debit' });
          }
        }
      };
    }
    return c;
  }, [ms, trends, th, n]);

  if (!n) {
    return (
      <div className="view-enter reports-view">
        <div className="page-head"><div><h2>Monthly Reports</h2><p>Income, spending and savings by month.</p></div></div>
        <div className="card empty-state" data-testid="reports-empty">
          <div className="empty-ico"><Icon name="reports" size={24} /></div>
          <h3>No months to compare yet</h3>
          <p>Import a statement to start tracking months.</p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={() => navigateTo('upload')}><Icon name="upload" size={16} /> Upload statement</button>
            <button type="button" className="btn secondary" onClick={() => navigateTo('dashboard')}><Icon name="dashboard" size={16} /> Go to dashboard</button>
          </div>
        </div>
      </div>
    );
  }

  let totalExp = 0, totalNet = 0, totalRent = 0, totalTiffin = 0;
  ms.forEach((m) => { totalExp += m.expensesPaise; totalNet += m.netCashFlowPaise; totalRent += m.rentPaise; totalTiffin += m.tiffinPaise; });
  const avgExp = Math.round(totalExp / n), avgNet = Math.round(totalNet / n);
  const newestFirst = ms.slice().reverse();
  const oneMonth = n === 1;
  const cats = trends.categories;

  return (
    <div className={'view-enter reports-view' + (oneMonth ? ' one-month' : '')}>
      <div className="page-head">
        <div><h2>Monthly Reports</h2><p>Income, spending and savings by month.</p></div>
        <div className="page-actions"><button type="button" className="btn secondary sm" data-testid="reports-upload" onClick={() => navigateTo('upload')}><Icon name="upload" size={15} /> Add month</button></div>
      </div>

      <div className="kpi-grid" data-testid="reports-kpis">
        <div className="kpi-card accent-primary">
          <div className="kpi-top"><div className="kpi-label">Months tracked</div><span className="kpi-icon"><Icon name="calendar" size={15} /></span></div>
          <div className="kpi-value">{n}</div><div className="kpi-note">{ms[0].shortLabel} – {ms[n - 1].shortLabel}</div>
        </div>
        <div className="kpi-card accent-negative">
          <div className="kpi-top"><div className="kpi-label">Average monthly expenses</div><span className="kpi-icon"><Icon name="receipt" size={15} /></span></div>
          <div className="kpi-value">{formatINR(avgExp)}</div><div className="kpi-note">Per month</div>
        </div>
        <div className={'kpi-card ' + (avgNet >= 0 ? 'accent-positive' : 'accent-negative')}>
          <div className="kpi-top"><div className="kpi-label">Average net cash flow</div><span className="kpi-icon"><Icon name={avgNet >= 0 ? 'trendUp' : 'trendDown'} size={15} /></span></div>
          <div className={'kpi-value ' + (avgNet >= 0 ? 'pos' : 'neg')}>{formatINR(avgNet, { signed: true })}</div><div className="kpi-note">Credits − debits</div>
        </div>
        <div className="kpi-card accent-warning">
          <div className="kpi-top"><div className="kpi-label">Rent + Tiffin paid</div><span className="kpi-icon"><Icon name="home" size={15} /></span></div>
          <div className="kpi-value">{formatINR(totalRent + totalTiffin)}</div><div className="kpi-note">Rent {formatINR(totalRent)} · Tiffin {formatINR(totalTiffin)}</div>
        </div>
      </div>

      <div className="report-chart-grid">
        <div className="card chart-card">
          <div className="card-head"><div><h3>Income vs Expenses</h3><p>Income, expenses and refunds by month.</p></div></div>
          <ChartCanvas testId="report-income-expense" config={chartMemo.incomeExpense} title="Click a month to open it" ariaLabel="Bar chart comparing monthly income, expenses and refunds" />
        </div>
        <div className="card chart-card">
          <div className="card-head"><div><h3>Net Cash Flow</h3><p>Credits − debits per month.</p></div></div>
          <ChartCanvas testId="report-net" config={chartMemo.net} title="Click a month to open it" ariaLabel="Bar chart of monthly net cash flow" />
        </div>
        <div className="card chart-card">
          <div className="card-head"><div><h3>Rent vs Tiffin</h3><p>Monthly totals.</p></div></div>
          <ChartCanvas testId="report-rent-tiffin" config={chartMemo.rentTiffin} title="Click a month to open it" ariaLabel="Bar chart comparing rent and tiffin across months" />
        </div>
        <div className="card chart-card" data-testid="reports-glance">
          <div className="card-head"><div><h3>At a Glance</h3></div></div>
          <div className="card-body">
            {oneMonth ? (
              <div className="callout info"><Icon name="info" size={16} /><div><strong>Add a second month to unlock comparisons.</strong></div></div>
            ) : newestFirst.map((m) => (
              <div key={m.monthKey} className="at-glance-row">
                <span>{m.label}</span>
                <span className="at-glance-val"><span className="muted small">Net</span><strong className={m.netCashFlowPaise >= 0 ? 'pos' : 'neg'}>{formatINR(m.netCashFlowPaise, { signed: true })}</strong></span>
              </div>
            ))}
          </div>
        </div>
        <div className="card chart-card span-2">
          <div className="card-head"><div><h3>Spending by Category</h3><p>Stacked monthly totals. Click a segment for details; on mobile the legend shows the top categories.</p></div></div>
          <ChartCanvas testId="report-category-trends" config={chartMemo.categoryTrends} empty={!chartMemo.categoryTrends} emptyText="No categorized expenses yet." tall title="Click a segment for details" ariaLabel="Stacked bar chart of category spending by month" />
        </div>
      </div>

      <div className="card" style={{ marginTop: 14, overflow: 'hidden' }} data-testid="reports-comparison">
        <div className="card-head"><div><h3>Month-over-Month Comparison</h3><p>Change vs the previous selected month. “—” means no prior month.</p></div></div>
        <div className="table-scroll-hint"><Icon name="transactions" size={13} /> Scroll sideways to see all columns</div>
        <div className="table-scroll" tabIndex={0} aria-label="Month-over-Month comparison table, scroll horizontally" style={{ marginTop: 6 }}>
          <table className="data-table report-table">
            <thead><tr><th>Month</th><th className="right">Income</th><th className="right">Expenses</th><th className="right">Refunds</th><th className="right">Net Cash Flow</th><th className="right">Rent</th><th className="right">Tiffin</th><th className="right">Other Expenses</th><th className="right">MoM Expense Change</th><th className="right">MoM Net Cash Flow Change</th></tr></thead>
            <tbody>
              {newestFirst.map((m) => (
                <tr key={m.monthKey} data-testid={'report-row-' + m.monthKey}>
                  <td><button type="button" className="month-link" data-testid={'month-link-' + m.monthKey} onClick={() => openMonth(m.monthKey)}>{m.label}</button>{m.isSample ? <> <span className="badge sample">Sample</span></> : null}</td>
                  <td className="right num">{formatINR(m.incomePaise)}</td>
                  <td className="right num">{formatINR(m.expensesPaise)}</td>
                  <td className="right num">{formatINR(m.refundsPaise)}</td>
                  <td className={'right num ' + (m.netCashFlowPaise >= 0 ? 'pos' : 'neg')} style={{ fontWeight: 600 }}>{formatINR(m.netCashFlowPaise, { signed: true })}</td>
                  <td className="right num">{formatINR(m.rentPaise)}</td>
                  <td className="right num">{formatINR(m.tiffinPaise)}</td>
                  <td className="right num">{formatINR(m.otherExpensesPaise)}</td>
                  <td className="right"><Delta change={m.expenseChange} goodWhenUp={false} /></td>
                  <td className="right"><Delta change={m.netChange} goodWhenUp={true} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14, overflow: 'hidden' }} data-testid="reports-trend-table">
        <div className="card-head"><div><h3>Spending by Category</h3><p>Spending per category, by month.</p></div><span className="badge neutral">{cats.length} categories</span></div>
        <div className="table-scroll-hint"><Icon name="transactions" size={13} /> Scroll sideways to see all months</div>
        <div className="table-scroll" tabIndex={0} aria-label="Spending by category table, scroll horizontally" style={{ marginTop: 6 }}>
          <table className="data-table trend-table">
            <thead><tr><th>Category</th>{ms.map((m) => <th key={m.monthKey}>{m.shortLabel}</th>)}<th>Total</th></tr></thead>
            <tbody>
              {cats.length ? cats.map((c) => (
                <tr key={c.id}>
                  <td><span className="cat-badge"><span className="dot" style={{ background: c.color }} /><span className="cat-text">{c.pending ? 'Pending' : c.name}</span></span></td>
                  {ms.map((m) => { const v = c.totals[m.monthKey] || 0; return <td key={m.monthKey} className={'num' + (v === 0 ? ' zero' : '')}>{v === 0 ? '—' : formatINR(v)}</td>; })}
                  <td className="num" style={{ fontWeight: 600 }}>{formatINR(c.totalPaise)}</td>
                </tr>
              )) : <tr><td colSpan={ms.length + 2}><div className="empty-state" style={{ padding: 20 }}><p>No categorized expenses yet.</p></div></td></tr>}
            </tbody>
            <tfoot><tr><td>Total Expenses</td>{ms.map((m) => <td key={m.monthKey} className="num">{formatINR(m.expensesPaise)}</td>)}<td className="num">{formatINR(totalExp)}</td></tr></tfoot>
          </table>
        </div>
      </div>

      {drill ? <DrillModal drill={drill} onClose={() => setDrill(null)} onOpenTransactions={() => {}} onViewOriginal={setOriginalTxn} /> : null}
      {originalTxn ? <NarrationModal txn={originalTxn} onClose={() => setOriginalTxn(null)} /> : null}
    </div>
  );
}
