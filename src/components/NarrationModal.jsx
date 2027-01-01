import React, { useState } from 'react';
import { Modal } from './Modal.jsx';
import { Icon } from '../icons.jsx';
import { useApp } from '../store.jsx';
import { formatDate, formatINR, simplifyDescription } from '../lib/format.js';

export default function NarrationModal({ txn, onClose }) {
  const { showToast } = useApp();
  const [copied, setCopied] = useState(false);
  if (!txn) return null;
  const simplified = simplifyDescription(txn.description);
  const isDebit = txn.debitPaise > 0;

  async function copyOriginal() {
    const text = txn.description;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      }
      setCopied(true);
      showToast('Original narration copied', 'success', 2000);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      showToast("Couldn't copy narration.", 'error');
    }
  }

  return (
    <Modal
      title="Original narration"
      subtitle="Exactly as imported from your statement. It is never edited or simplified in storage."
      onClose={onClose}
      testId="narration-modal"
      footer={
        <>
          <button type="button" className="btn secondary" data-testid="copy-original" onClick={copyOriginal}>
            <Icon name={copied ? 'check' : 'copy'} size={15} /> {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn primary" data-testid="narration-close" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="txn-context">
        <div className="grow">
          <div className="txn-context-meta">
            <span>{formatDate(txn.date)}</span>
            <span className={'badge ' + (isDebit ? 'bad' : 'good')}>{isDebit ? 'Debit' : 'Credit'}</span>
            {simplified.channel ? <span className="badge neutral">{simplified.channel}</span> : null}
            {txn.isSample ? <span className="badge sample">Sample</span> : null}
          </div>
          <div className="txn-context-title">{simplified.display}</div>
        </div>
        <div className={'txn-context-amt ' + (isDebit ? 'neg' : 'pos')}>{formatINR(isDebit ? txn.debitPaise : txn.creditPaise)}</div>
      </div>
      <div>
        <div className="orig-label">Original narration</div>
        <div className="orig-block" data-testid="original-narration">{txn.description}</div>
      </div>
      {txn.reference ? <div className="small muted">Reference / UTR: <span className="num">{txn.reference}</span></div> : null}
    </Modal>
  );
}
