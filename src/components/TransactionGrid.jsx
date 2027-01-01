import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, themeQuartz } from 'ag-grid-community';
import { Icon } from '../icons.jsx';
import { useApp } from '../store.jsx';
import { categoryMapOf, effectivePending, txnSource } from '../lib/txFilters.js';
import { formatINR, formatDate, simplifyDescription, sourceLabel } from '../lib/format.js';
import { isCompactDensity, subscribeGridDensity } from '../lib/gridDensity.js';

ModuleRegistry.registerModules([AllCommunityModule]);

if (typeof window !== 'undefined') {
  window.FinLens = window.FinLens || {};
  window.FinLens.grids = window.FinLens.grids || {};
  window.FinLens.transactionsGrid = {
    getApi: (tableId) => (window.FinLens.grids ? window.FinLens.grids[tableId] : null)
  };
}

function buildTheme(rowHeight) {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
  return themeQuartz.withParams({
    backgroundColor: v('--surface', '#ffffff'),
    foregroundColor: v('--ink', '#0b1b33'),
    chromeBackgroundColor: v('--surface-2', '#f6f9fe'),
    headerBackgroundColor: v('--surface-2', '#f6f9fe'),
    headerTextColor: v('--muted', '#5f7189'),
    borderColor: v('--border', '#d8e4f1'),
    oddRowBackgroundColor: v('--surface', '#ffffff'),
    rowHoverColor: v('--row-hover', '#f2f7fe'),
    accentColor: v('--primary', '#1d4ed8'),
    wrapperBorderRadius: '14px',
    headerHeight: 42,
    rowHeight,
    fontFamily: '"Poppins", "Segoe UI", sans-serif',
    fontSize: '12.5px'
  });
}

function DescCell(props) {
  const d = props.data;
  if (!d) return null;
  const save = d.simplified || d.original;
  return (
    <div className="cell-desc" title={d.original}>
      <div className="cell-desc-top">
        <span className="cell-simplified">{save}</span>
      </div>
      <div className="cell-desc-meta">
        {d.channel ? <span>{d.channel}</span> : null}
        {d.channel ? <span>·</span> : null}
        <span>{d.isDebit ? 'Debit' : 'Credit'}</span>
        {d.isSample ? <span className="badge sample">Sample</span> : null}
        {d.duplicateSuspect ? <span className="badge warn"><Icon name="alert" size={11} /> Possible duplicate</span> : null}
        {d.reference ? <span>Ref {d.reference}</span> : null}
        <button type="button" className="cell-orig" title="View original narration" data-orig-action="1">
          <Icon name="eye" size={12} /> Original
        </button>
      </div>
    </div>
  );
}

function DateCell(props) {
  const d = props.data;
  if (!d) return null;
  return <span className="nowrap" title={d.dateRaw || d.date}>{d.dateDisplay}</span>;
}

function DebitCell({ value }) {
  if (value === null || value === undefined) return <span className="cell-amount zero">—</span>;
  return <span className="cell-amount debit">{formatINR(Math.round(value * 100))}</span>;
}

function CreditCell({ value }) {
  if (value === null || value === undefined) return <span className="cell-amount zero">—</span>;
  return <span className="cell-amount credit">{formatINR(Math.round(value * 100))}</span>;
}

function BalanceCell({ value }) {
  if (value === null || value === undefined) return <span className="cell-amount zero">—</span>;
  return <span className="cell-amount">{formatINR(Math.round(value * 100))}</span>;
}

function CategoryCell(props) {
  const d = props.data;
  if (!d) return null;
  if (!d.pending && d.categoryName) {
    return (
      <div className="cell-cat">
        <span className="cat-badge">
          <span className="dot" style={{ background: d.categoryColor }}></span>
          <span className="cat-text">{d.categoryName}</span>
          <span className={'source-tag ' + (d.sourceKey === 'builtin' ? 'auto' : d.sourceKey)}>{d.sourceLabel}</span>
        </span>
      </div>
    );
  }
  if (d.needsReview) {
    return (
      <div className="cell-cat">
        <span className="badge warn"><Icon name="alert" size={11} /> Needs review</span>
        {d.suggestedName ? <span className="small muted">Suggested: {d.suggestedName}</span> : null}
      </div>
    );
  }
  return <div className="cell-cat"><span className="badge bad"><Icon name="alert" size={11} /> Uncategorized</span></div>;
}

function RefCell({ value }) {
  return <span className="small muted">{value || '—'}</span>;
}

function ActionCell(props) {
  const d = props.data;
  if (!d) return null;
  if (d.pending) {
    return <div className="cell-actions"><button type="button" className="btn soft sm" data-action="edit">Categorize</button></div>;
  }
  return (
    <div className="cell-actions">
      <button type="button" className="icon-btn sm" data-action="edit" title="Edit category" aria-label="Edit category"><Icon name="edit" size={14} /></button>
    </div>
  );
}

export default function TransactionGrid({ tableId, rows, pageSize = 25, height = 'normal', onEdit, onViewOriginal, onCounts }) {
  const { state, actualTheme } = useApp();
  const apiRef = useRef(null);
  const [displayedCount, setDisplayedCount] = useState(rows.length);
  const [dense, setDense] = useState(() => isCompactDensity());
  const catMap = useMemo(() => categoryMapOf(state), [state]);
  const rowHeight = dense ? 54 : 64;
  const theme = useMemo(() => buildTheme(rowHeight), [actualTheme, rowHeight]);

  useEffect(() => subscribeGridDensity(() => setDense(isCompactDensity())), []);

  useEffect(() => { setDisplayedCount(rows.length); }, [rows.length]);

  const rowData = useMemo(() => rows.map((t, i) => {
    const cat = t.categoryId ? catMap[t.categoryId] : null;
    const pending = effectivePending(t, catMap);
    const simplified = simplifyDescription(t.description);
    const suggested = t.suggestedCategoryId ? catMap[t.suggestedCategoryId] : null;
    const srcKey = txnSource(t);
    const isDebit = t.debitPaise > 0;
    return {
      id: t.id,
      txn: t,
      index: i,
      date: t.date,
      dateRaw: t.dateRaw,
      dateDisplay: formatDate(t.date),
      simplified: simplified.display,
      channel: simplified.channel,
      original: t.description,
      isDebit,
      isSample: !!t.isSample,
      duplicateSuspect: !!t.duplicateSuspect,
      reference: t.reference || null,
      debit: t.debitPaise > 0 ? t.debitPaise / 100 : null,
      credit: t.creditPaise > 0 ? t.creditPaise / 100 : null,
      balance: t.balancePaise === null || t.balancePaise === undefined ? null : t.balancePaise / 100,
      pending,
      needsReview: t.status === 'needs_review',
      categoryName: cat && !pending ? cat.name : '',
      categoryColor: cat ? cat.color : 'var(--muted)',
      sourceKey: srcKey,
      sourceLabel: sourceLabel(t),
      suggestedName: suggested ? suggested.name : ''
    };
  }), [rows, catMap]);

  const columnDefs = useMemo(() => [
    {
      colId: 'date', headerName: 'Date', width: 106, sort: 'desc', filter: 'agDateColumnFilter', filterParams: { buttons: ['reset'] },
      valueGetter: (p) => (p.data && p.data.date ? new Date(p.data.date + 'T00:00:00') : null),
      comparator: (a, b) => (a && b ? a.getTime() - b.getTime() : (a ? 1 : b ? -1 : 0)),
      cellRenderer: DateCell
    },
    {
      colId: 'description', headerName: 'Description', flex: 3, minWidth: 300, filter: 'agTextColumnFilter',
      filterParams: { buttons: ['reset'] },
      filterValueGetter: (p) => p.data ? (p.data.simplified + ' ' + p.data.original + ' ' + (p.data.reference || '')) : '',
      cellRenderer: DescCell, tooltipValueGetter: (p) => (p.data ? p.data.original : '')
    },
    { colId: 'debit', headerName: 'Debit', field: 'debit', width: 102, filter: 'agNumberColumnFilter', filterParams: { buttons: ['reset'] }, cellRenderer: DebitCell, cellClass: 'numeric-cell', headerClass: 'numeric-header' },
    { colId: 'credit', headerName: 'Credit', field: 'credit', width: 102, filter: 'agNumberColumnFilter', filterParams: { buttons: ['reset'] }, cellRenderer: CreditCell, cellClass: 'numeric-cell', headerClass: 'numeric-header' },
    {
      colId: 'category', headerName: 'Category', flex: 1.2, minWidth: 210, filter: 'agTextColumnFilter',
      filterParams: { buttons: ['reset'] },
      filterValueGetter: (p) => {
        if (!p.data) return '';
        if (!p.data.pending) return (p.data.categoryName || '') + ' ' + p.data.sourceLabel + ' ' + p.data.sourceKey;
        return (p.data.needsReview ? 'needs review' : 'uncategorized') + ' ' + (p.data.suggestedName || '');
      },
      cellRenderer: CategoryCell
    },
    { colId: 'balance', headerName: 'Balance', field: 'balance', width: 118, filter: 'agNumberColumnFilter', filterParams: { buttons: ['reset'] }, cellRenderer: BalanceCell, cellClass: 'numeric-cell', headerClass: 'numeric-header' },
    { colId: 'reference', headerName: 'Ref / UTR', field: 'reference', width: 126, filter: 'agTextColumnFilter', filterParams: { buttons: ['reset'] }, cellRenderer: RefCell },
    { colId: 'actions', headerName: '', width: 86, pinned: 'right', sortable: false, filter: false, resizable: false, suppressHeaderMenuButton: true, cellRenderer: ActionCell, cellClass: 'actions-cell' }
  ], []);

  const defaultColDef = useMemo(() => ({ sortable: true, resizable: true, suppressHeaderMenuButton: false, minWidth: 90 }), []);

  const onGridReady = useCallback((params) => {
    apiRef.current = params.api;
    window.FinLens.grids[tableId] = params.api;
    setDisplayedCount(params.api.getDisplayedRowCount());
    if (onCounts) onCounts(params.api.getDisplayedRowCount(), rowData.length);
  }, [tableId, onCounts, rowData.length]);

  const handleModelUpdated = useCallback((params) => {
    setDisplayedCount(params.api.getDisplayedRowCount());
    if (onCounts) onCounts(params.api.getDisplayedRowCount(), rowData.length);
  }, [onCounts, rowData.length]);

  const handleCellClicked = useCallback((e) => {
    if (!e.data) return;
    const colId = e.colId || (e.column && typeof e.column.getColId === 'function' ? e.column.getColId() : null) || (e.colDef && (e.colDef.colId || e.colDef.field));
    if (colId === 'actions') { if (onEdit) onEdit(e.data.txn.id); return; }
    if (colId === 'description' && e.event && e.event.target && e.event.target.closest && e.event.target.closest('.cell-orig')) {
      if (onViewOriginal) onViewOriginal(e.data.txn);
    }
  }, [onEdit, onViewOriginal]);

  useEffect(() => () => {
    try { if (apiRef.current) apiRef.current.destroy(); } catch (e) { /* noop */ }
    delete window.FinLens.grids[tableId];
  }, [tableId]);

  const rowClassRules = useMemo(() => ({
    'row-pending': (p) => !!(p.data && p.data.pending && p.data.needsReview),
    'row-uncat': (p) => !!(p.data && p.data.pending && !p.data.needsReview)
  }), []);

  return (
    <div className="grid-wrap" data-testid={tableId + '-grid-wrap'}>
      <div className={'grid-host ag-theme-finlens' + (height === 'compact' ? ' compact' : '') + (dense ? ' density-compact' : '')} data-testid={tableId + '-grid'} data-density={dense ? 'compact' : 'comfortable'}>
        <AgGridReact
          key={actualTheme}
          theme={theme}
          rowHeight={rowHeight}
          rowData={rowData}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={(p) => p.data.id}
          rowClassRules={rowClassRules}
          pagination
          paginationPageSize={pageSize}
          paginationPageSizeSelector={[10, 25, 50, 100]}
          onGridReady={onGridReady}
          onModelUpdated={handleModelUpdated}
          onCellClicked={handleCellClicked}
          overlayNoRowsTemplate={'<span style="padding:18px;color:var(--muted);font-size:12.5px">No transactions match.</span>'}
          animateRows={false}
          suppressCellFocus={false}
          ensureDomOrder
        />
        {displayedCount === 0 ? (
          <div className="grid-empty-overlay" data-testid={tableId + '-grid-empty'}>No transactions match.</div>
        ) : null}
      </div>
    </div>
  );
}
