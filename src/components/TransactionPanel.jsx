import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import TransactionGrid from './TransactionGrid.jsx';
import { filterChips, filterTransactions, getStoredFilters, hasActiveFilters, setStoredFilters } from '../lib/txFilters.js';
import { formatINR } from '../lib/format.js';
import { isCompactDensity, subscribeGridDensity, toggleGridDensity } from '../lib/gridDensity.js';

function CategoryOptions({ selected }) {
  const { state } = useApp();
  const cats = window.FinLens.categoryEngine.getCategories(state).filter((c) => !c.system).sort((a, b) => (a.order || 500) - (b.order || 500) || a.name.localeCompare(b.name));
  const groups = { expense: [], credit: [], excluded: [] };
  cats.forEach((c) => {
    if (c.kind === 'expense') groups.expense.push(c);
    else if (c.kind === 'excluded') groups.excluded.push(c);
    else groups.credit.push(c);
  });
  return (
    <>
      <option value="all">All categories</option>
      <option value="__pending__">Pending / uncategorized</option>
      {groups.expense.length ? <optgroup label="Expenses">{groups.expense.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup> : null}
      {groups.credit.length ? <optgroup label="Income & credits">{groups.credit.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup> : null}
      {groups.excluded.length ? <optgroup label="Excluded from income/expense">{groups.excluded.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup> : null}
    </>
  );
}

export default function TransactionPanel({ tableId, transactions, pageSize = 25, compact = false, onEdit, onViewOriginal }) {
  const { state } = useApp();
  const [filters, setFilters] = useState(() => getStoredFilters(tableId));
  const [counts, setCounts] = useState({ visible: transactions.length, total: transactions.length });
  const [showMore, setShowMore] = useState(false);
  const [dense, setDense] = useState(() => isCompactDensity());

  useEffect(() => subscribeGridDensity(() => setDense(isCompactDensity())), []);

  const { rows, catMap } = useMemo(() => filterTransactions(transactions, filters, state), [transactions, filters, state]);
  const chips = useMemo(() => filterChips(filters, catMap), [filters, catMap]);
  const totals = useMemo(() => {
    let debitPaise = 0, creditPaise = 0;
    rows.forEach((t) => {
      debitPaise += t.debitPaise || 0;
      creditPaise += t.creditPaise || 0;
    });
    return { debitPaise, creditPaise, netPaise: creditPaise - debitPaise };
  }, [rows]);

  const update = useCallback((patch) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      setStoredFilters(tableId, next);
      return next;
    });
  }, [tableId]);

  useEffect(() => {
    setCounts({ visible: rows.length, total: rows.length });
    const api = window.FinLens.grids && window.FinLens.grids[tableId];
    if (api) { try { api.paginationGoToFirstPage(); } catch (e) { /* noop */ } }
  }, [filters, rows.length, tableId]);

  const onCounts = useCallback((visible, total) => {
    setCounts((prev) => (prev.visible === visible && prev.total === total ? prev : { visible, total }));
  }, []);

  function clearKey(key) {
    if (key === 'categories') update({ categories: null });
    else if (key === 'category') update({ category: 'all' });
    else if (key === 'direction') update({ direction: 'all' });
    else if (key === 'status') update({ status: 'all' });
    else update({ [key]: '' });
  }

  function clearAll() {
    const d = { search: '', category: 'all', direction: 'all', status: 'all', from: '', to: '', categories: null };
    setFilters(d);
    setStoredFilters(tableId, d);
  }

  return (
    <div data-testid={tableId + '-section'}>
      <div className={'card panel-card' + (showMore ? ' filters-open' : '')} data-testid={tableId + '-panel'}>
        <div className="toolbar-row tx-toolbar-main">
          <div className="search-wrap">
            <Icon name="search" size={16} />
            <input className="input" type="search" data-testid={'tx-search-' + tableId} placeholder="Search transactions" aria-label="Search transactions" value={filters.search} onChange={(e) => update({ search: e.target.value })} />
          </div>
          <select className="select tx-category-select" data-testid={'tx-category-' + tableId} aria-label="Filter by category" value={filters.categories && filters.categories.length ? '__multi__' : filters.category} onChange={(e) => update({ category: e.target.value === '__multi__' ? 'all' : e.target.value, categories: null })}>
            {filters.categories && filters.categories.length ? <option value="__multi__">{filters.categories.length} categories selected</option> : null}
            <CategoryOptions selected={filters.category} />
          </select>
          <div className="segmented" role="group" aria-label="Filter by direction">
            {['all', 'debit', 'credit'].map((d) => (
              <button key={d} type="button" className={filters.direction === d ? 'active' : ''} data-testid={'tx-direction-' + tableId + '-' + d} onClick={() => update({ direction: d })}>
                {d === 'all' ? 'All' : d === 'debit' ? 'Debit' : 'Credit'}
              </button>
            ))}
          </div>
          <select className="select tx-advanced tx-status-select" data-testid={'tx-status-' + tableId} aria-label="Filter by status" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
            <option value="all">All statuses</option>
            <option value="auto">Auto</option>
            <option value="rule">By rule</option>
            <option value="user">Confirmed</option>
            <option value="pending">All pending</option>
            <option value="needs_review">Needs review</option>
            <option value="uncategorized">Uncategorized</option>
          </select>
          <div className="tx-date-fields tx-advanced">
            <label className="field-inline">From <input type="date" className="input" data-testid={'tx-from-' + tableId} value={filters.from} onChange={(e) => update({ from: e.target.value })} /></label>
            <label className="field-inline">To <input type="date" className="input" data-testid={'tx-to-' + tableId} value={filters.to} onChange={(e) => update({ to: e.target.value })} /></label>
          </div>
          {tableId === 'transactions' ? (
            <button
              type="button"
              className={'btn secondary sm tx-density-btn' + (dense ? ' active' : '')}
              data-testid={'tx-density-' + tableId}
              aria-pressed={dense}
              title={dense ? 'Switch to comfortable row density' : 'Switch to compact row density'}
              onClick={() => setDense(toggleGridDensity() === 'compact')}
            >
              <Icon name="rows" size={15} /> <span>{dense ? 'Compact' : 'Comfortable'}</span>
            </button>
          ) : null}
          <button type="button" className="btn secondary sm mobile-filter-toggle" data-testid={'tx-more-' + tableId} aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}>
            <Icon name="filter" size={15} /> {showMore ? 'Hide filters' : 'More filters'}
          </button>
        </div>
        <div className="meta-row tx-meta-row">
          <span data-testid={'tx-meta-' + tableId}>Showing <strong>{counts.visible}</strong> of <strong>{counts.total}</strong></span>
          <span className="tx-totals" data-testid={'tx-totals-' + tableId}>
            <span>Debits <strong>{formatINR(totals.debitPaise)}</strong></span>
            <span>Credits <strong>{formatINR(totals.creditPaise)}</strong></span>
            <span>Net <strong className={totals.netPaise >= 0 ? 'pos' : 'neg'}>{formatINR(totals.netPaise, { signed: true })}</strong></span>
          </span>
          <div className="chips">
            {chips.map((c) => (
              <button key={c.key} type="button" className="filter-chip" data-testid={'chip-' + tableId + '-' + c.key} title="Remove filter" onClick={() => clearKey(c.key)}>
                {c.label} <Icon name="close" size={11} />
              </button>
            ))}
          </div>
          {hasActiveFilters(filters) ? (
            <button type="button" className="btn ghost sm tx-clear-btn" data-testid={'tx-clear-' + tableId} onClick={clearAll}>
              <Icon name="refresh" size={15} /> Clear filters
            </button>
          ) : null}
        </div>
      </div>
      <TransactionGrid
        tableId={tableId}
        rows={rows}
        pageSize={pageSize}
        height={compact ? 'compact' : 'normal'}
        onEdit={onEdit}
        onViewOriginal={onViewOriginal}
        onCounts={onCounts}
      />
    </div>
  );
}
