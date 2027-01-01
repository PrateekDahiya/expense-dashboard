export const U = () => window.FinLens.utils;

export const formatINR = (paise, opts = {}) => U().formatINR(paise, opts);
export const formatINRShort = (paise) => U().formatINRShort(paise);
export const formatDate = (iso, style) => U().formatDate(iso, style);
export const formatDateTime = (iso) => U().formatDateTime(iso);
export const monthLabel = (key, short) => U().monthLabel(key, short);
export const formatBytes = (bytes) => U().formatBytes(bytes);
export const todayISO = () => U().todayISO();
export const normalizeText = (s) => U().normalizeText(s);

export function yesNo(n, one, many) {
  return n + ' ' + (n === 1 ? one : many);
}

export function plural(n, one, many) {
  return n === 1 ? one : many;
}

export function categoryColorMap(categories) {
  const m = {};
  (categories || []).forEach(function (c) { m[c.id] = c; });
  return m;
}

export function simplifyDescription(raw) {
  const d = window.FinLens.description;
  if (!d) return { display: raw || '', channel: null, confident: false, original: raw || '' };
  return d.simplify(raw || '');
}

export function displayBucketName(bucket) {
  return bucket && bucket.pending ? 'Pending' : bucket.name;
}

export function sourceLabel(t) {
  if (t.status !== 'categorized') return t.status === 'needs_review' ? 'Needs review' : 'Uncategorized';
  const src = t.categorySource || t.source || 'builtin';
  return src === 'user' ? 'Confirmed' : src === 'rule' ? 'Rule' : 'Auto';
}

export function sourceKey(t) {
  if (t.status !== 'categorized') return '';
  return t.categorySource || t.source || 'builtin';
}

export function isTxnPending(t, catMap) {
  if (t.status !== 'categorized' || !t.categoryId) return true;
  const c = catMap ? catMap[t.categoryId] : window.FinLens.categoryEngine.getCategory(t.categoryId, window.FinLens.app ? window.FinLens.app.getState() : null);
  return !c || c.system;
}

export function selectionTitle(selectedMonths) {
  const keys = (selectedMonths || []).slice();
  if (!keys.length) return 'No data';
  if (keys.length === 1) return monthLabel(keys[0]);
  const asc = keys.slice().sort();
  const contiguous = asc.every(function (k, i) { return i === 0 || window.FinLens.utils.addMonths(asc[i - 1], 1) === k; });
  const first = asc[0], last = asc[asc.length - 1];
  if (contiguous) {
    return monthLabel(first, true) + ' – ' + monthLabel(last, true);
  }
  return keys.length + ' months';
}

export function periodLabel(summary) {
  if (!summary || !summary.periodFrom || !summary.periodTo) return 'Period not available';
  if (summary.periodFrom.slice(0, 7) === summary.periodTo.slice(0, 7)) {
    return summary.periodFrom.slice(8, 10) + '–' + formatDate(summary.periodTo);
  }
  return formatDate(summary.periodFrom) + ' – ' + formatDate(summary.periodTo);
}
