import React, { useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import TransactionPanel from '../components/TransactionPanel.jsx';
import EditCategoryModal from '../components/EditCategoryModal.jsx';
import NarrationModal from '../components/NarrationModal.jsx';
import { formatINR, monthLabel, selectionTitle } from '../lib/format.js';
import { exportCsv, exportExcel } from '../lib/download.js';
import { navigateTo } from '../lib/hashRoute.js';

export default function TransactionsView() {
  const { state, selectedMonths, showToast } = useApp();
  const calc = window.FinLens.calculations;
  const summary = useMemo(() => calc.summarizeSelection(state, selectedMonths), [state, selectedMonths, calc]);
  const [editingTxnId, setEditingTxnId] = useState(null);
  const [originalTxn, setOriginalTxn] = useState(null);

  if (!summary.hasData) {
    return (
      <div className="view-enter">
        <div className="page-head"><div><h2>Transactions</h2></div></div>
        <div className="card empty-state" data-testid="transactions-empty">
          <div className="empty-ico"><Icon name="transactions" size={24} /></div>
          <h3>No transactions for this month</h3>
          <p>Upload a statement or switch months from the top bar.</p>
          <div className="empty-actions"><button type="button" className="btn primary" onClick={() => navigateTo('upload')}><Icon name="upload" size={16} /> Upload statement</button></div>
        </div>
      </div>
    );
  }

  const title = selectionTitle(selectedMonths);
  function doCsv() {
    const res = exportCsv(state, selectedMonths);
    if (!res.ok) { showToast((res.error && res.error.message) || 'CSV export failed.', 'error'); return; }
    showToast('CSV downloaded · ' + res.rowCount + ' rows', 'success', undefined, 'main');
  }
  function doExcel() {
    const res = exportExcel(state, selectedMonths);
    if (!res.ok) { showToast((res.error && res.error.message) || 'Excel export failed.', 'error', 6000); return; }
    showToast('Excel downloaded', 'success', undefined, 'main');
  }

  return (
    <div className="view-enter">
      <div className="page-head">
        <div>
          <h2>Transactions</h2>
          <p data-testid="transactions-subtitle">{summary.isMulti ? summary.selectedMonths.length + ' months' : monthLabel(summary.primaryMonth)} · {summary.txnCount} transactions{summary.pendingCount ? ' · ' + summary.pendingCount + ' pending' : ''}</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn secondary sm" data-testid="transactions-export-csv" onClick={doCsv}><Icon name="download" size={15} /> Export CSV</button>
          <button type="button" className="btn secondary sm" data-testid="transactions-export-xlsx" onClick={doExcel}><Icon name="download" size={15} /> Export Excel</button>
        </div>
      </div>
      <TransactionPanel tableId="transactions" transactions={summary.transactions} pageSize={25} onEdit={setEditingTxnId} onViewOriginal={setOriginalTxn} />
      {editingTxnId ? <EditCategoryModal txnId={editingTxnId} onClose={() => setEditingTxnId(null)} /> : null}
      {originalTxn ? <NarrationModal txn={originalTxn} onClose={() => setOriginalTxn(null)} /> : null}
    </div>
  );
}
