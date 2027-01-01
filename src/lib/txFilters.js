import { simplifyDescription } from './format.js';

const filterStore = {};

export function defaultFilters() {
  return { search: '', category: 'all', direction: 'all', status: 'all', from: '', to: '' };
}

export function getStoredFilters(tableId) {
  if (!filterStore[tableId]) filterStore[tableId] = defaultFilters();
  return { ...filterStore[tableId] };
}

export function setStoredFilters(tableId, filters) {
  filterStore[tableId] = { ...filters };
}

export function resetStoredFilters(tableId) {
  filterStore[tableId] = defaultFilters();
}

export function categoryMapOf(state) {
  const cats = window.FinLens.categoryEngine.getCategories(state);
  const map = {};
  cats.forEach((c) => { map[c.id] = c; });
  return map;
}

export function effectivePending(t, catMap) {
  if (t.status !== 'categorized' || !t.categoryId) return true;
  const c = catMap[t.categoryId];
  return !c || c.system;
}

export function txnSource(t) {
  if (t.status !== 'categorized') return '';
  return t.categorySource || t.source || 'builtin';
}

export function filterTransactions(transactions, filters, state) {
  const catMap = categoryMapOf(state);
  const q = (filters.search || '').trim().toLowerCase();
  const rows = (transactions || []).filter((t) => {
    if (q) {
      const simple = simplifyDescription(t.description).display.toLowerCase();
      const hay = (String(t.description || '') + ' ' + simple + ' ' + (t.reference || '')).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.direction === 'debit' && !(t.debitPaise > 0)) return false;
    if (filters.direction === 'credit' && !(t.creditPaise > 0)) return false;
    if (filters.from && t.date < filters.from) return false;
    if (filters.to && t.date > filters.to) return false;
    const pending = effectivePending(t, catMap);
    if (filters.category === '__pending__') { if (!pending) return false; }
    else if (filters.category !== 'all') { if (pending || t.categoryId !== filters.category) return false; }
    if (filters.status !== 'all') {
      const status = filters.status;
      if (status === 'pending') { if (!pending) return false; }
      else if (status === 'needs_review') { if (!(pending && t.status === 'needs_review')) return false; }
      else if (status === 'uncategorized') { if (!(pending && t.status !== 'needs_review')) return false; }
      else if (status === 'auto') { if (pending || txnSource(t) !== 'builtin') return false; }
      else if (status === 'rule') { if (pending || txnSource(t) !== 'rule') return false; }
      else if (status === 'user') { if (pending || txnSource(t) !== 'user') return false; }
    }
    return true;
  });
  return { rows, catMap };
}

export function hasActiveFilters(f) {
  return !!(f.search || f.category !== 'all' || f.direction !== 'all' || f.status !== 'all' || f.from || f.to);
}

export function filterChips(f, catMap) {
  const chips = [];
  if (f.search) chips.push({ key: 'search', label: 'Search: "' + f.search + '"' });
  if (f.category !== 'all') chips.push({ key: 'category', label: 'Category: ' + (f.category === '__pending__' ? 'Pending / uncategorized' : (catMap[f.category] ? catMap[f.category].name : f.category)) });
  if (f.direction !== 'all') chips.push({ key: 'direction', label: f.direction === 'debit' ? 'Debits' : 'Credits' });
  if (f.status !== 'all') chips.push({ key: 'status', label: ({ auto: 'Auto', rule: 'By rule', user: 'Confirmed', pending: 'Pending', needs_review: 'Needs review', uncategorized: 'Uncategorized' }[f.status] || f.status) });
  if (f.from) chips.push({ key: 'from', label: 'From ' + window.FinLens.utils.formatDate(f.from) });
  if (f.to) chips.push({ key: 'to', label: 'To ' + window.FinLens.utils.formatDate(f.to) });
  return chips;
}
