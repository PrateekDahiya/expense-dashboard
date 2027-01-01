export const VIEW_IDS = ['dashboard', 'upload', 'transactions', 'categories', 'reports', 'settings'];

export function viewFromHash(hash) {
  const raw = String(hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  return VIEW_IDS.includes(raw) ? raw : 'dashboard';
}

export function hashForView(view) {
  return '#/' + view;
}

export function navigateTo(view) {
  const target = VIEW_IDS.includes(view) ? view : 'dashboard';
  const hash = hashForView(target);
  if (window.location.hash !== hash) {
    try { window.history.replaceState(null, '', hash); } catch (e) { window.location.hash = hash; }
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  window.scrollTo(0, 0);
}
