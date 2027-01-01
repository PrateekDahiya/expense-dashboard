import React from 'react';
import { Modal } from './Modal.jsx';
import { Icon } from '../icons.jsx';
import { formatDate, formatINR, simplifyDescription } from '../lib/format.js';
import { useApp } from '../store.jsx';

export default function DrillModal({ drill, onClose, onOpenTransactions, onViewOriginal }) {
  const { state } = useApp();
  if (!drill) return null;
  const { title, subtitle, txns, kind = 'debit', filterPatch } = drill;
  const catMap = window.FinLens.categoryEngine.categoryMap(state);
  const sorted = (txns || []).slice();
  let total = 0;
  sorted.forEach((t) => { total += kind === 'credit' ? t.creditPaise : t.debitPaise; });
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      size="lg"
      onClose={onClose}
      testId="drill-modal"
      footer={
        <>
          {filterPatch ? <button type="button" className="btn primary" data-testid="drill-open-transactions" onClick={() => { onClose(); onOpenTransactions(filterPatch); }}>Open in Transactions <Icon name="chevronRight" size={15} /></button> : null}
          <button type="button" className="btn secondary" data-testid="drill-close" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="drill-summary">
        <span className="drill-total" data-testid="drill-total">{formatINR(total)}</span>
        <span className="badge neutral">{sorted.length} transaction{sorted.length === 1 ? '' : 's'}</span>
      </div>
      {sorted.length ? (
        <div className="drill-list" data-testid="drill-list">
          {sorted.map((t) => {
            const isDebit = t.debitPaise > 0;
            const pending = t.status !== 'categorized' || !t.categoryId;
            const cat = t.categoryId ? catMap[t.categoryId] : null;
            const simple = simplifyDescription(t.description);
            return (
              <div key={t.id} className="drill-item" data-testid="drill-item">
                <div className="grow">
                  <div className="drill-item-desc">{simple.display}</div>
                  <div className="drill-item-meta">
                    <span>{formatDate(t.date)}</span>
                    {cat && !pending ? (
                      <span className="cat-badge"><span className="dot" style={{ background: cat.color }}></span>{cat.name}</span>
                    ) : pending ? (
                      <span className={'badge ' + (t.status === 'needs_review' ? 'warn' : 'bad')}>{t.status === 'needs_review' ? 'Needs review' : 'Uncategorized'}</span>
                    ) : null}
                    {t.reference ? <span>Ref {t.reference}</span> : null}
                    {t.isSample ? <span className="badge sample">Sample</span> : null}
                    <button type="button" className="cell-orig" title="View original narration" onClick={() => onViewOriginal(t)}>
                      <Icon name="eye" size={12} /> Original
                    </button>
                  </div>
                </div>
                <div className={'drill-item-amt ' + (isDebit ? 'debit' : 'credit')}>{isDebit ? '-' : '+'}{formatINR(isDebit ? t.debitPaise : t.creditPaise)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="drill-empty">No transactions contribute to this number.</div>
      )}
    </Modal>
  );
}
