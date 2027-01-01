import React, { useMemo, useState } from 'react';
import { Modal } from './Modal.jsx';
import { Icon } from '../icons.jsx';
import { useApp } from '../store.jsx';
import { formatDate, formatINR, simplifyDescription } from '../lib/format.js';

const QUICK_PICKS = {
  debit: ['uber-rapido', 'food-dining', 'family', 'groceries', 'personal-transfers', 'rent', 'tiffin'],
  credit: ['salary', 'freelance-other-income', 'refunds', 'reimbursements', 'personal-transfers-received', 'bank-interest', 'other-credits']
};
const KIND_LABEL = { expense: 'Expense', income: 'Income', refund: 'Refund', reimbursement: 'Reimbursement', 'transfer-in': 'Transfer received', excluded: 'Excluded' };

export default function EditCategoryModal({ txnId, onClose }) {
  const { state, commit, showToast } = useApp();
  const found = useMemo(() => {
    for (const s of state.statements) {
      for (const t of s.transactions) if (t.id === txnId) return { statement: s, txn: t };
    }
    return null;
  }, [state, txnId]);

  const txn = found ? found.txn : null;
  const direction = txn && txn.debitPaise > 0 ? 'debit' : 'credit';
  const amount = txn ? (direction === 'debit' ? txn.debitPaise : txn.creditPaise) : 0;
  const engine = window.FinLens.categoryEngine;
  const allowed = useMemo(() => (txn ? engine.allowedCategoriesForDirection(direction, state) : []), [txn, direction, state, engine]);
  const currentCat = txn && txn.status === 'categorized' && txn.categoryId ? engine.getCategory(txn.categoryId, state) : null;
  const suggested = txn && txn.status !== 'categorized' && txn.suggestedCategoryId ? engine.getCategory(txn.suggestedCategoryId, state) : null;
  const simplified = txn ? simplifyDescription(txn.description) : null;
  const quickCats = useMemo(() => (QUICK_PICKS[direction] || []).map((id) => allowed.find((c) => c.id === id)).filter(Boolean), [allowed, direction]);

  const [categoryId, setCategoryId] = useState(currentCat ? currentCat.id : '');
  const [remember, setRemember] = useState(false);
  const [pattern, setPattern] = useState(txn ? engine.suggestRulePattern(txn.description) : '');
  const [match, setMatch] = useState('contains');
  const [ruleDirection, setRuleDirection] = useState(direction);
  const [applyNow, setApplyNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!txn) return null;
  const isDebit = direction === 'debit';

  const rulePreview = useMemo(() => {
    if (!remember) return null;
    if (!categoryId) return { kind: 'warn', text: 'Choose a category first.' };
    const candidate = engine.makeRule({ pattern: pattern.trim(), match, direction: ruleDirection, categoryId, createdAt: 'preview', enabled: true });
    const valid = engine.validateRule(candidate, state);
    if (!valid.ok) return { kind: 'warn', text: valid.error };
    let n = 0;
    state.statements.forEach((s) => s.transactions.forEach((t) => {
      if (t.id === txn.id || t.status === 'categorized') return;
      if (engine.matchUserRule(candidate, t, state)) n++;
    }));
    const cat = engine.getCategory(categoryId, state);
    return { kind: 'ok', text: pattern.trim() + ' → ' + (cat ? cat.name : categoryId) + ' · ' + (n > 0 ? n + ' other pending match' + (n === 1 ? '' : 'es') : 'no other pending matches') };
  }, [remember, categoryId, pattern, match, ruleDirection, state, txn.id, engine]);

  async function save() {
    setError('');
    if (!categoryId) { setError('Choose a category before saving.'); return; }
    const updated = engine.applyUserCategory(txn, categoryId, state, { source: 'user', now: new Date().toISOString(), reason: 'Set by user' });
    if (!updated) { setError('That category cannot be used for this ' + direction + ' transaction.'); return; }
    const cat = engine.getCategory(categoryId, state);
    let rule = null;
    if (remember) {
      const candidate = engine.makeRule({ pattern: pattern.trim(), match, direction: ruleDirection, categoryId, createdAt: 'preview', enabled: true });
      const valid = engine.validateRule(candidate, state);
      if (!valid.ok) { setError(valid.error); return; }
      rule = engine.makeRule({ ...valid.rule, createdAt: new Date().toISOString(), enabled: true });
    }
    setBusy(true);
    const res = await commit((draft) => {
      let targetStmt = null, idx = -1;
      draft.statements.forEach((s) => { const j = s.transactions.findIndex((t) => t.id === txn.id); if (j !== -1) { targetStmt = s; idx = j; } });
      if (!targetStmt) throw new Error('Transaction could not be found any more.');
      targetStmt.transactions[idx] = engine.applyUserCategory(targetStmt.transactions[idx], categoryId, draft, { source: 'user', now: new Date().toISOString(), reason: 'Set by user' });
      let applyCount = 0;
      if (rule) {
        draft.rules.unshift(rule);
        if (applyNow) {
          draft.statements.forEach((s) => {
            const r = engine.applyRuleToTransactions(s.transactions, rule, draft, { now: new Date().toISOString() });
            s.transactions = r.transactions;
            applyCount += r.changedCount;
          });
        }
      }
      return applyCount;
    });
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Could not save the category.'); return; }
    const msg = 'Saved as ' + (cat ? cat.name : categoryId) + (rule ? ' · rule added' : '') + (rule && res.result > 0 ? ' · ' + res.result + ' pending updated' : '');
    showToast(msg, 'success', 3600);
    onClose();
  }

  return (
    <Modal
      title={currentCat ? 'Edit category' : 'Categorize transaction'}
      subtitle={currentCat ? 'Marks this category as confirmed by you.' : 'Pick a category. Unclear transfers are never auto-assigned.'}
      size="lg"
      onClose={onClose}
      testId="edit-category-modal"
      footer={
        <>
          <button type="button" className="btn secondary" data-testid="edit-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" data-testid="edit-save" onClick={save} disabled={busy}><Icon name="check" size={15} /> Save category</button>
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
            {txn.duplicateSuspect ? <span className="badge warn">Possible duplicate</span> : null}
          </div>
          <div className="txn-context-title">{simplified.display}</div>
          <div className="orig-label" style={{ marginTop: 7 }}>Original narration</div>
          <div className="orig-block" style={{ marginTop: 0 }}>{txn.description}</div>
        </div>
        <div className={'txn-context-amt ' + (isDebit ? 'neg' : 'pos')}>{formatINR(amount)}</div>
      </div>
      {suggested ? (
        <div className="callout warning"><Icon name="alert" size={16} /><div><strong>Suggestion only: {suggested.name}.</strong> Nothing is assigned until you save.</div></div>
      ) : (!currentCat ? (
        <div className="callout info"><Icon name="info" size={16} /><div>No category matched this narration. Choose one below.</div></div>
      ) : null)}
      {quickCats.length ? (
        <div className="quick-cats" data-testid="quick-picks" role="group" aria-label="Quick category picks">
          <span className="quick-cats-label"><Icon name="sparkles" size={13} /> Quick pick</span>
          <div className="quick-list">
            {quickCats.map((c) => (
              <button key={c.id} type="button" className={'quick-btn' + (categoryId === c.id ? ' active' : '')} data-testid={'quick-' + c.id} aria-pressed={categoryId === c.id} title={'Select ' + c.name} onClick={() => { setCategoryId(c.id); setError(''); }}>
                <span className="dot" style={{ background: c.color }}></span>{c.name}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="edit-cat-select">Category</label>
        <select id="edit-cat-select" className="select" data-testid="edit-category-select" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setError(''); }}>
          <option value="">Choose a category…</option>
          {allowed.map((c) => <option key={c.id} value={c.id}>{c.name} · {KIND_LABEL[c.kind] || c.kind}</option>)}
        </select>
        <span className="hint">{(isDebit ? 'Debit' : 'Credit')} categories only. Original details never change.</span>
      </div>
      <div>
        <label className="checkbox-row">
          <input type="checkbox" data-testid="edit-remember" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember as a rule<small>Uses a keyword from this narration. Edit it below.</small></span>
        </label>
      </div>
      {remember ? (
        <div className="rule-builder" data-testid="rule-builder">
          <div className="rule-builder-title"><Icon name="sparkles" size={15} /> Rule preview</div>
          <div className="field">
            <label htmlFor="edit-rule-pattern">When description matches</label>
            <input id="edit-rule-pattern" className="input" data-testid="edit-rule-pattern" maxLength={200} value={pattern} onChange={(e) => setPattern(e.target.value)} />
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="edit-rule-match">Match type</label>
              <select id="edit-rule-match" className="select" data-testid="edit-rule-match" value={match} onChange={(e) => setMatch(e.target.value)}>
                <option value="contains">Contains</option>
                <option value="equals">Equals</option>
                <option value="startsWith">Starts with</option>
                <option value="regex">Regular expression</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="edit-rule-direction">Direction</label>
              <select id="edit-rule-direction" className="select" data-testid="edit-rule-direction" value={ruleDirection} onChange={(e) => setRuleDirection(e.target.value)}>
                <option value="debit">Debit only</option>
                <option value="credit">Credit only</option>
                <option value="any">Any direction</option>
              </select>
            </div>
          </div>
          <div className={'small ' + (rulePreview && rulePreview.kind === 'warn' ? 'warn' : 'muted')} data-testid="rule-preview">
            {rulePreview ? rulePreview.text : ''}
          </div>
          <label className="checkbox-row">
            <input type="checkbox" data-testid="edit-rule-apply" checked={applyNow} onChange={(e) => setApplyNow(e.target.checked)} />
            <span>Apply to other pending matches now<small>Only unresolved transactions change.</small></span>
          </label>
        </div>
      ) : null}
      {error ? <div className="callout danger" role="alert" data-testid="edit-error"><Icon name="alert" size={16} /><div>{error}</div></div> : null}
    </Modal>
  );
}
