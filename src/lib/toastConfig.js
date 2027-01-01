const TOAST_MODES = ['all', 'important', 'off'];

export function getToastMode() {
  try {
    if (typeof window === 'undefined') return 'important';
    const query = new URLSearchParams(window.location.search).get('toasts');
    const configured = query || window.FINLENS_TOAST_MODE || (window.FinLens && window.FinLens.toastConfig && window.FinLens.toastConfig.mode);
    return TOAST_MODES.includes(configured) ? configured : 'important';
  } catch (e) {
    return 'important';
  }
}

export function toastAllowed(priority = 'minor', type = 'info') {
  const mode = getToastMode();
  if (mode === 'off') return false;
  if (mode === 'all') return true;
  return type === 'error' || priority === 'main';
}
