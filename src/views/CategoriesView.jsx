import React, { useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { ConfirmDialog, Modal } from '../components/Modal.jsx';
import { formatDate, formatINR, monthLabel, plural } from '../lib/format.js';

const KIND_LABEL = { expense: 'Expense', income: 'Income', refund: 'Refund', reimbursement: 'Reimbursement', 'transfer-in': 'Transfer received', excluded: 'Excluded', system: 'System' };
const KIND_HELP = { expense: 'Counts as spending.', income: 'Counts as income.', refund: 'Not income; reduces net spending.', reimbursement: 'Not income; reduces net spending.', 'transfer-in': 'Not income.', excluded: 'Not income or spending.', system: 'System status.' };
const MATCH_LABEL = { contains: 'Contains', equals: 'Equals', startsWith: 'Starts with', regex: 'Regular expression' };
const DIR_LABEL = { any: 'Any direction', debit: 'Debit only', credit: 'Credit only' };

const CAT_ICON_BY_ID = {
  groceries: 'shoppingBag', 'food-dining': 'utensils', family: 'users', rent: 'home', tiffin: 'utensils',
  travel: 'plane', 'uber-rapido': 'car', shopping: 'shoppingBag', entertainment: 'clapperboard',
  'bills-utilities': 'zap', 'mobile-recharge': 'phone', healthcare: 'heartPulse', 'personal-care': 'dumbbell',
  education: 'graduationCap', subscriptions: 'clapperboard', 'atm-withdrawals': 'banknote',
  'personal-transfers': 'users', 'other-expenses': 'tag', salary: 'briefcase',
  'freelance-other-income': 'briefcase', 'bank-interest': 'piggyBank', 'other-credits': 'dollar',
  refunds: 'refresh', reimbursements: 'receipt', 'personal-transfers-received': 'users',
  'internal-transfer': 'transactions'
};
const KIND_ICON = { expense: 'receipt', income: 'trendUp', refund: 'refresh', reimbursement: 'receipt', 'transfer-in': 'users', excluded: 'transactions' };

function catIcon(c) {
  return CAT_ICON_BY_ID[c.id] || KIND_ICON[c.kind] || 'tag';
}

function CategoryModal({ existing, onClose }) {
  const { state, commit, showToast } = useApp();
  const engine = window.FinLens.categoryEngine;
  const [name, setName] = useState(existing ? existing.name : '');
  const [kind, setKind] = useState(existing ? existing.kind : 'expense');
  const [color, setColor] = useState(existing ? existing.color : window.FinLens.rules.PALETTE[2]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const palette = window.FinLens.rules.PALETTE;

  async function save() {
    setError('');
    const fields = { name: name.trim(), kind: existing ? existing.kind : kind, color };
    const valid = engine.validateCustomCategory(fields, state, existing ? existing.id : null);
    if (!valid.ok) { setError(valid.error); return; }
    setBusy(true);
    const res = await commit((draft) => {
      if (existing) {
        const c = draft.customCategories.find((x) => x.id === existing.id);
        if (!c) throw new Error('Category not found.');
        c.name = valid.category.name; c.color = valid.category.color;
      } else {
        draft.customCategories.push(engine.makeCustomCategory({ name: valid.category.name, kind: valid.category.kind, color: valid.category.color, order: 300 + draft.customCategories.length }));
      }
    });
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Could not save the category.'); return; }
    showToast(existing ? 'Category updated' : 'Category added', 'success');
    onClose();
  }

  return (
    <Modal
      title={existing ? 'Edit custom category' : 'Add a custom category'}
      subtitle={existing ? 'Rename or recolor this category.' : 'Available in rules and reports.'}
      onClose={onClose}
      testId="category-modal"
      footer={
        <>
          <button type="button" className="btn secondary" data-testid="cat-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" data-testid="cat-save" onClick={save} disabled={busy}><Icon name="check" size={15} /> {existing ? 'Save changes' : 'Add category'}</button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="cat-name">Category name</label>
        <input id="cat-name" className="input" data-testid="cat-name" maxLength={40} placeholder="e.g. Investments, Pet care, Home loan" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="hint">Names must be unique.</span>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="cat-kind">Type</label>
          <select id="cat-kind" className="select" data-testid="cat-kind" disabled={!!existing} value={existing ? existing.kind : kind} onChange={(e) => setKind(e.target.value)}>
            <option value="expense">Expense (debits)</option>
            <option value="income">Income (credits)</option>
            <option value="excluded">Excluded (not income or spending)</option>
          </select>
          <span className="hint" data-testid="cat-kind-help">{KIND_HELP[existing ? existing.kind : kind]}{existing ? " Type can't be changed later." : ''}</span>
        </div>
        <div className="field">
          <span className="field-label">Color</span>
          <div className="quick-list" data-testid="cat-swatches">
            {palette.map((col) => (
              <button key={col} type="button" className={'quick-btn' + (color.toLowerCase() === col.toLowerCase() ? ' active' : '')} style={{ width: 30, padding: 0, height: 30, background: col, borderColor: color.toLowerCase() === col.toLowerCase() ? 'var(--ink)' : 'transparent' }} data-testid={'cat-color-' + col.replace('#', '')} aria-label={'Choose color ' + col} onClick={() => setColor(col)} />
            ))}
          </div>
          <input type="color" data-testid="cat-color" value={color} aria-label="Pick a custom color" onChange={(e) => setColor(e.target.value)} style={{ width: 52, height: 30, marginTop: 4, padding: 2, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)', cursor: 'pointer' }} />
        </div>
      </div>
      {error ? <div className="callout danger" role="alert" data-testid="cat-error"><Icon name="alert" size={16} /><div>{error}</div></div> : null}
    </Modal>
  );
}

function ruleCategoryOptions(state, direction, selectedId) {
  const engine = window.FinLens.categoryEngine;
  const cats = engine.getCategories(state).filter((c) => !c.system).sort((a, b) => (a.order || 500) - (b.order || 500) || a.name.localeCompare(b.name));
  let allowed;
  if (direction === 'debit') allowed = cats.filter((c) => engine.isCompatible(c, 'debit'));
  else if (direction === 'credit') allowed = cats.filter((c) => engine.isCompatible(c, 'credit'));
  else allowed = cats.filter((c) => engine.isCompatible(c, 'debit') || engine.isCompatible(c, 'credit'));
  return allowed.map((c) => ({ id: c.id, label: c.name + ' · ' + (KIND_LABEL[c.kind] || c.kind) }));
}

function RuleModal({ existing, onClose }) {
  const { state, commit, showToast } = useApp();
  const engine = window.FinLens.categoryEngine;
  const [pattern, setPattern] = useState(existing ? existing.pattern : '');
  const [match, setMatch] = useState(existing ? existing.match : 'contains');
  const [direction, setDirection] = useState(existing ? existing.direction : 'any');
  const [categoryId, setCategoryId] = useState(existing ? existing.categoryId : '');
  const [applyNow, setApplyNow] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => ruleCategoryOptions(state, direction, categoryId), [state, direction, categoryId]);

  function onDirectionChange(value) {
    setDirection(value);
    const ok = ruleCategoryOptions(state, value, categoryId).some((o) => o.id === categoryId);
    if (!ok) setCategoryId('');
  }

  async function save() {
    setError('');
    const fields = { pattern: pattern.trim(), match, direction, categoryId };
    const valid = engine.validateRule(fields, state);
    if (!valid.ok) { setError(valid.error); return; }
    setBusy(true);
    let applied = 0;
    const res = await commit((draft) => {
      let rule;
      if (existing) {
        rule = draft.rules.find((r) => r.id === existing.id);
        if (!rule) throw new Error('Rule not found.');
        rule.pattern = valid.rule.pattern; rule.match = valid.rule.match; rule.direction = valid.rule.direction; rule.categoryId = valid.rule.categoryId;
      } else {
        rule = engine.makeRule(valid.rule);
        draft.rules.unshift(rule);
      }
      if (applyNow) {
        draft.statements.forEach((s) => {
          const r = engine.applyRuleToTransactions(s.transactions, rule, draft, { now: new Date().toISOString() });
          s.transactions = r.transactions;
          applied += r.changedCount;
        });
      }
    });
    setBusy(false);
    if (!res.ok) { setError(res.error || 'Could not save the rule.'); return; }
    showToast((existing ? 'Rule updated' : 'Rule saved') + (applied ? ' · ' + applied + ' pending updated' : ''), 'success', undefined, applied ? 'main' : 'minor');
    onClose();
  }

  return (
    <Modal
      title={existing ? 'Edit saved rule' : 'Add a categorisation rule'}
      subtitle="Runs before built-in rules."
      size="lg"
      onClose={onClose}
      testId="rule-modal"
      footer={
        <>
          <button type="button" className="btn secondary" data-testid="rule-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary" data-testid="rule-save" onClick={save} disabled={busy}><Icon name="check" size={15} /> {existing ? 'Save rule' : 'Add rule'}</button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="rule-pattern">When description matches</label>
        <input id="rule-pattern" className="input" data-testid="rule-pattern" maxLength={200} placeholder="e.g. SWIGGY INSTAMART" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        <span className="hint">Matches the original narration. “Contains”, “Equals” and “Starts with” ignore case and punctuation.</span>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="rule-match">Match type</label>
          <select id="rule-match" className="select" data-testid="rule-match" value={match} onChange={(e) => setMatch(e.target.value)}>
            {Object.keys(MATCH_LABEL).map((k) => <option key={k} value={k}>{MATCH_LABEL[k]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rule-direction">Transaction direction</label>
          <select id="rule-direction" className="select" data-testid="rule-direction" value={direction} onChange={(e) => onDirectionChange(e.target.value)}>
            {Object.keys(DIR_LABEL).map((k) => <option key={k} value={k}>{DIR_LABEL[k]}</option>)}
          </select>
          <span className="hint">“Any” only applies where the category fits.</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="rule-category">Assign category</label>
        <select id="rule-category" className="select" data-testid="rule-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Choose a category…</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </div>
      <div>
        <label className="checkbox-row">
          <input type="checkbox" data-testid="rule-apply-now" checked={applyNow} onChange={(e) => setApplyNow(e.target.checked)} />
          <span>Apply to other pending matches now<small>Only unresolved transactions change.</small></span>
        </label>
      </div>
      {error ? <div className="callout danger" role="alert" data-testid="rule-error"><Icon name="alert" size={16} /><div>{error}</div></div> : null}
      <div className="callout info"><Icon name="info" size={16} /><div>Rules run newest first and target one category each.</div></div>
    </Modal>
  );
}

export default function CategoriesView() {
  const { state, selectedMonths, commit, showToast } = useApp();
  const engine = window.FinLens.categoryEngine;
  const calc = window.FinLens.calculations;
  const [catModal, setCatModal] = useState(null);
  const [deletingCat, setDeletingCat] = useState(null);
  const [ruleModal, setRuleModal] = useState(null);
  const [deletingRule, setDeletingRule] = useState(null);
  const [busy, setBusy] = useState(false);
  const [catQuery, setCatQuery] = useState('');
  const [expandedSections, setExpandedSections] = useState({ custom: true, expense: true, income: true, excluded: true });

  const usage = useMemo(() => calc.categoryUsage(state, selectedMonths), [state, selectedMonths, calc]);
  const cats = useMemo(() => engine.getCategories(state).filter((c) => !c.system), [state, engine]);
  const filteredCats = useMemo(() => {
    const q = catQuery.trim().toLowerCase();
    if (!q) return cats;
    return cats.filter((c) => [c.name, c.description || '', KIND_LABEL[c.kind] || ''].join(' ').toLowerCase().includes(q));
  }, [cats, catQuery]);
  const sections = useMemo(() => {
    const custom = filteredCats.filter((c) => !c.builtin);
    const builtin = filteredCats.filter((c) => c.builtin);
    return [
      { key: 'custom', label: 'Custom', icon: 'sparkles', note: 'Your own categories', cats: custom },
      { key: 'expense', label: 'Expenses', icon: 'receipt', note: 'Spending categories', cats: builtin.filter((c) => c.kind === 'expense') },
      { key: 'income', label: 'Income', icon: 'trendUp', note: 'Income, refunds & transfers', cats: builtin.filter((c) => c.kind !== 'expense' && c.kind !== 'excluded') },
      { key: 'excluded', label: 'Excluded', icon: 'shield', note: 'Not income or spending', cats: builtin.filter((c) => c.kind === 'excluded') }
    ].filter((s) => s.cats.length > 0);
  }, [filteredCats]);
  const customCount = state.customCategories.length;
  const selectedLabel = selectedMonths.length === 1 ? monthLabel(selectedMonths[0], true) : selectedMonths.length + ' months';
  const catMap = useMemo(() => engine.categoryMap(state), [state, engine]);

  async function toggleRule(rule) {
    const res = await commit((draft) => {
      const r = draft.rules.find((x) => x.id === rule.id);
      if (!r) throw new Error('Rule not found.');
      r.enabled = r.enabled === false;
      return r.enabled;
    });
    if (res.ok) { showToast(res.result ? 'Rule enabled' : 'Rule disabled', 'success', 2200); }
  }

  async function confirmDeleteCat() {
    const cat = deletingCat;
    const usedRows = [];
    state.statements.forEach((s) => s.transactions.forEach((t) => { if (t.categoryId === cat.id) usedRows.push(t); }));
    setBusy(true);
    const res = await commit((draft) => {
      draft.customCategories = draft.customCategories.filter((c) => c.id !== cat.id);
      draft.rules = draft.rules.filter((r) => r.categoryId !== cat.id);
      draft.statements.forEach((s) => {
        s.transactions = s.transactions.map((t) => (t.categoryId === cat.id ? engine.unresolveTransaction(t, 'Category “' + cat.name + '” was deleted. Choose a new category.') : t));
      });
    });
    setBusy(false);
    if (!res.ok) return;
    setDeletingCat(null);
    showToast('Category deleted' + (usedRows.length ? ' · ' + usedRows.length + ' to review' : ''), usedRows.length ? 'info' : 'success', undefined, usedRows.length ? 'main' : 'minor');
  }

  async function confirmDeleteRule() {
    const rule = deletingRule;
    setBusy(true);
    const res = await commit((draft) => { draft.rules = draft.rules.filter((r) => r.id !== rule.id); });
    setBusy(false);
    if (!res.ok) return;
    setDeletingRule(null);
    showToast('Rule deleted', 'success');
  }

  return (
    <div className="view-enter">
      <div className="page-head">
        <div><h2>Categories &amp; Rules</h2><p>Manage categories and rules for automatic sorting.</p></div>
        <div className="page-actions">
          <button type="button" className="btn secondary sm" data-testid="add-rule-top" onClick={() => setRuleModal({ existing: null })}><Icon name="plus" size={15} /> Add rule</button>
          <button type="button" className="btn primary sm" data-testid="add-cat-top" onClick={() => setCatModal({ existing: null })}><Icon name="plus" size={15} /> Add category</button>
        </div>
      </div>

      <div className="section-head"><div><h2>Categories</h2><p>{filteredCats.length === cats.length ? cats.length : filteredCats.length + ' of ' + cats.length} categories{customCount ? ' · ' + customCount + ' custom' : ''} · built-in categories are read-only.</p></div></div>
      <div className="category-toolbar">
        <div className="search-wrap category-search">
          <Icon name="search" size={15} />
          <input className="input" type="search" data-testid="category-search" placeholder="Search categories" aria-label="Search categories" value={catQuery} onChange={(e) => setCatQuery(e.target.value)} />
        </div>
        {catQuery ? <button type="button" className="link-btn" data-testid="category-search-clear" onClick={() => setCatQuery('')}>Clear search</button> : null}
      </div>
      {filteredCats.length ? (
        <div className="category-sections" data-testid="category-sections">
          {sections.map((section) => {
            const isOpen = !!(catQuery.trim() || expandedSections[section.key]);
            return (
              <section key={section.key} className={'category-section' + (isOpen ? ' open' : '')} data-testid={'category-section-' + section.key}>
                <button
                  type="button"
                  className="category-section-head"
                  data-testid={'cat-section-' + section.key}
                  aria-expanded={isOpen}
                  onClick={() => { if (!catQuery.trim()) setExpandedSections((prev) => ({ ...prev, [section.key]: !prev[section.key] })); }}
                >
                  <span className="category-section-title">
                    <span className="category-section-icon"><Icon name={section.icon} size={15} /></span>
                    <strong>{section.label}</strong>
                    <span className="badge neutral">{section.cats.length}</span>
                    <span className="category-section-note">{section.note}</span>
                  </span>
                  <span className="category-section-chevron"><Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} /></span>
                </button>
                {isOpen ? (
                  <div className="category-grid">
                    {section.cats.map((c) => {
                      const u = usage[c.id] || { allCount: 0, monthCount: 0, monthTotalPaise: 0 };
                      const custom = !c.builtin;
                      const desc = custom && c.description === 'Custom category.' ? KIND_HELP[c.kind] : c.description;
                      return (
                        <div key={c.id} className={'category-card' + (custom ? ' custom' : '')} data-testid={'category-card-' + c.id}>
                          <div className="cat-card-head">
                            <span className="cat-color" style={{ '--cat': c.color }}><Icon name={catIcon(c)} size={16} /></span>
                            <div className="cat-title"><strong>{c.name}</strong><span>{KIND_LABEL[c.kind] || c.kind} · {custom ? 'Custom' : 'Built-in'}</span></div>
                            {custom ? (
                              <div className="cat-actions">
                                <button type="button" className="icon-btn sm" data-testid={'cat-edit-' + c.id} title="Edit category" aria-label={'Edit ' + c.name} onClick={() => setCatModal({ existing: c })}><Icon name="edit" size={14} /></button>
                                <button type="button" className="icon-btn sm danger" data-testid={'cat-delete-' + c.id} title="Delete category" aria-label={'Delete ' + c.name} onClick={() => setDeletingCat(c)}><Icon name="trash" size={14} /></button>
                              </div>
                            ) : null}
                          </div>
                          <div className="cat-desc">{desc}</div>
                          <div className="cat-usage"><span><strong>{u.allCount}</strong> txn{u.allCount === 1 ? '' : 's'} total</span><span>{selectedLabel} <strong>{formatINR(u.monthTotalPaise)}</strong></span></div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="category-grid">
          <div className="callout info" style={{ gridColumn: '1 / -1' }}><Icon name="info" size={16} /><div>No categories match “{catQuery}”. <button type="button" className="link-btn" onClick={() => setCatQuery('')}>Clear search</button></div></div>
        </div>
      )}

      <div className="section-head">
        <div><h2>Saved rules</h2><p>{plural(state.rules.length, 'rule', 'rules')} · run before built-in rules.</p></div>
        <button type="button" className="btn secondary sm" data-testid="add-rule-btn" onClick={() => setRuleModal({ existing: null })}><Icon name="plus" size={15} /> Add rule</button>
      </div>
      <div className="card" style={{ overflow: 'hidden' }} data-testid="rules-card">
        {state.rules.length ? (
          <div className="table-wrap">
            <table className="data-table" data-testid="rules-table">
              <thead><tr><th>If description matches</th><th>Direction</th><th>Then category</th><th>Status</th><th>Created</th><th className="right"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {state.rules.map((r) => {
                  const cat = catMap[r.categoryId];
                  return (
                    <tr key={r.id} data-testid={'rule-row-' + r.id}>
                      <td><span className="rule-pattern">{r.pattern}</span><div className="small muted" style={{ marginTop: 3 }}>{MATCH_LABEL[r.match] || r.match}</div></td>
                      <td className="nowrap">{DIR_LABEL[r.direction] || r.direction}</td>
                      <td>{cat ? <span className="cat-badge"><span className="dot" style={{ background: cat.color }} /><span className="cat-text">{cat.name}</span></span> : <span className="badge bad">Missing category</span>}</td>
                      <td className="nowrap"><button type="button" className={'pill-toggle' + (r.enabled !== false ? ' on' : '')} data-testid={'rule-toggle-' + r.id} role="switch" aria-checked={r.enabled !== false} aria-label={'Toggle rule ' + r.pattern} onClick={() => toggleRule(r)} /> <span className="small muted">{r.enabled !== false ? 'Enabled' : 'Disabled'}</span></td>
                      <td className="small muted nowrap">{formatDate(String(r.createdAt || '').slice(0, 10))}</td>
                      <td className="right nowrap">
                        <button type="button" className="icon-btn sm" data-testid={'rule-edit-' + r.id} title="Edit rule" aria-label="Edit rule" onClick={() => setRuleModal({ existing: r })}><Icon name="edit" size={14} /></button>{' '}
                        <button type="button" className="icon-btn sm danger" data-testid={'rule-delete-' + r.id} title="Delete rule" aria-label="Delete rule" onClick={() => setDeletingRule(r)}><Icon name="trash" size={14} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty-state" style={{ padding: 24 }}><p>No saved rules yet. Confirm a pending transaction to create one.</p></div>}
      </div>

      <details className="card card-pad" style={{ marginTop: 14 }}>
        <summary>Built-in rules · {window.FinLens.rules.BUILTIN_RULES.length}</summary>
        <div className="callout info mt-2"><Icon name="info" size={16} /><div><strong>Saved rules run first.</strong> Unclear transfers are never auto-assigned.</div></div>
        <div className="builtin-grid mt-2">
          {window.FinLens.rules.BUILTIN_RULES.map((r) => {
            const cat = catMap[r.categoryId];
            return (
              <div key={r.id} className="builtin-card" data-testid={'builtin-' + r.id}>
                <h4><span className="dot" style={{ background: cat ? cat.color : 'var(--muted)' }} />{cat ? cat.name : r.categoryId} <span className="muted" style={{ fontWeight: 400 }}>· {r.label} · {r.direction === 'any' ? 'debit or credit' : r.direction}</span></h4>
                <p>{r.keywords.join(' · ')}</p>
              </div>
            );
          })}
        </div>
      </details>

      {catModal ? <CategoryModal existing={catModal.existing} onClose={() => setCatModal(null)} /> : null}
      {ruleModal ? <RuleModal existing={ruleModal.existing} onClose={() => setRuleModal(null)} /> : null}
      {deletingCat ? (
        <ConfirmDialog title={'Delete “' + deletingCat.name + '”?'} subtitle="Transactions are kept and become Uncategorized." confirmLabel="Delete category" danger busy={busy} confirmTestId="cat-delete-confirm" onConfirm={confirmDeleteCat} onClose={() => setDeletingCat(null)}>
          {(() => {
            let used = 0, rules = 0;
            state.statements.forEach((s) => s.transactions.forEach((t) => { if (t.categoryId === deletingCat.id) used++; }));
            state.rules.forEach((r) => { if (r.categoryId === deletingCat.id) rules++; });
            return (used || rules) ? <div className="callout warning"><div>{used ? <span><strong>{used} transaction{used === 1 ? '' : 's'}</strong> will become <strong>Uncategorized</strong>. </span> : null}{rules ? <span><strong>{rules} rule{rules === 1 ? '' : 's'}</strong> will be deleted.</span> : null}</div></div> : <span>This category is not used by any transaction or rule.</span>;
          })()}
        </ConfirmDialog>
      ) : null}
      {deletingRule ? (
        <ConfirmDialog title="Delete this saved rule?" subtitle="Existing categories stay as they are." confirmLabel="Delete rule" danger busy={busy} confirmTestId="rule-delete-confirm" onConfirm={confirmDeleteRule} onClose={() => setDeletingRule(null)}>
          <div className="txn-context"><div><div className="txn-context-meta">Rule</div><div><span className="rule-pattern">{deletingRule.pattern}</span> → {catMap[deletingRule.categoryId] ? catMap[deletingRule.categoryId].name : deletingRule.categoryId} · {DIR_LABEL[deletingRule.direction] || deletingRule.direction}</div></div></div>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
