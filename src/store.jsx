import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { loadServerState, saveServerState } from './api.js';
import { Icon } from './icons.jsx';
import { toastAllowed } from './lib/toastConfig.js';

const AppContext = createContext(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function sanitizeState(input) {
  const next = JSON.parse(JSON.stringify(input || {}));
  next.schemaVersion = 1;
  next.statements = Array.isArray(next.statements) ? next.statements : [];
  next.customCategories = Array.isArray(next.customCategories) ? next.customCategories : [];
  next.rules = Array.isArray(next.rules) ? next.rules : [];
  next.settings = next.settings || {};
  const s = next.settings;
  const calc = window.FinLens.calculations;
  s.selectedMonths = calc.normalizeSelectedMonths(next, s.selectedMonths);
  s.activeMonth = s.selectedMonths[0] || null;
  s.sidebarMode = s.sidebarMode === 'compact' ? 'compact' : 'expanded';
  s.theme = ['system', 'light', 'dark'].includes(s.theme) ? s.theme : 'system';
  s.dateOrder = s.dateOrder === 'MDY' ? 'MDY' : 'DMY';
  s.accountLabel = s.accountLabel || '';
  return next;
}

let toastCounter = 0;

export function AppProvider({ children }) {
  const [state, setState] = useState(null);
  const [storageInfo, setStorageInfo] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [connectionError, setConnectionError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [actualTheme, setActualTheme] = useState('light');
  const stateRef = useRef(null);
  const queueRef = useRef(Promise.resolve());
  const connectingRef = useRef(false);

  const removeToast = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const showToast = useCallback((message, type = 'info', duration, priority = 'minor') => {
    if (!toastAllowed(priority, type)) return;
    const id = ++toastCounter;
    setToasts((list) => [...list.slice(-3), { id, message, type }]);
    const ms = typeof duration === 'number' ? duration : type === 'error' ? 6000 : 3600;
    window.setTimeout(() => removeToast(id), ms);
  }, [removeToast]);

  const applyState = useCallback((next) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const connect = useCallback(async () => {
    if (connectingRef.current) return false;
    connectingRef.current = true;
    setConnectionStatus('connecting');
    setConnectionError('');
    let loaded;
    try {
      loaded = await loadServerState();
    } catch (e) {
      loaded = { ok: false, error: "Could not reach the local FinLens server. Start it with \"npm start\", then retry." };
    }
    connectingRef.current = false;
    if (!loaded || !loaded.ok) {
      setConnectionError((loaded && loaded.error) || "The local FinLens server or MySQL database is not reachable.");
      setConnectionStatus('error');
      return false;
    }
    const normalized = sanitizeState(loaded.state);
    applyState(normalized);
    setStorageInfo(loaded.storage || null);
    setConnectionStatus('ready');
    // Persist client-side normalization (selectedMonths/sidebarMode defaults) without blocking the UI.
    try {
      if (JSON.stringify(normalized) !== JSON.stringify(loaded.state)) {
        const saved = await saveServerState(normalized);
        if (saved && saved.ok && saved.storage) setStorageInfo(saved.storage);
      }
    } catch (e) { /* ignore normalization save failure; user can still work */ }
    return true;
  }, [applyState]);

  useEffect(() => { connect(); }, [connect]);

  const commit = useCallback((mutator) => {
    const run = async () => {
      const current = stateRef.current;
      if (!current) return { ok: false, error: 'Not connected.' };
      let next = JSON.parse(JSON.stringify(current));
      let result;
      try {
        result = await mutator(next);
      } catch (e) {
        const msg = (e && e.message) || 'That action could not be completed.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
      next = sanitizeState(next);
      let saved;
      try {
        saved = await saveServerState(next);
      } catch (e) {
        saved = { ok: false, error: 'Could not reach the local server. Your change was not saved.' };
      }
      if (!saved || !saved.ok) {
        showToast((saved && saved.error) || 'Could not save your changes.', 'error');
        return { ok: false, error: saved && saved.error };
      }
      applyState(next);
      if (saved.storage) setStorageInfo(saved.storage);
      return { ok: true, result };
    };
    const p = queueRef.current.then(run, run);
    queueRef.current = p.catch(() => {});
    return p;
  }, [applyState, showToast]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const setting = (stateRef.current && stateRef.current.settings && stateRef.current.settings.theme) || 'system';
      const resolved = setting === 'system' ? (mq.matches ? 'dark' : 'light') : setting;
      document.documentElement.setAttribute('data-theme', resolved);
      setActualTheme(resolved);
    };
    apply();
    if (mq.addEventListener) mq.addEventListener('change', apply);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', apply); };
  }, [state && state.settings && state.settings.theme]);

  const value = useMemo(() => ({
    state, storageInfo, connectionStatus, connectionError, commit, connect, showToast, actualTheme,
    selectedMonths: (state && state.settings.selectedMonths) || [],
    months: state ? window.FinLens.calculations.getAvailableMonths(state) : []
  }), [state, storageInfo, connectionStatus, connectionError, commit, connect, showToast, actualTheme]);

  if (!state) {
    // Before first successful load, render a minimal connecting/error placeholder.
    return (
      <AppContext.Provider value={value}>
        <ConnectionScreen connecting={connectionStatus === 'connecting'} error={connectionError} onRetry={connect} />
      </AppContext.Provider>
    );
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-root" data-testid="toast-root" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + t.type} role={t.type === 'error' ? 'alert' : 'status'}>
            <Icon name={t.type === 'success' ? 'check' : t.type === 'error' ? 'alert' : 'info'} size={16} />
            <div className="toast-text">{t.message}</div>
            <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={() => removeToast(t.id)}><Icon name="close" size={14} /></button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function ConnectionScreen({ connecting, error, onRetry }) {
  return (
    <div className="connection-screen" data-testid="connection-panel">
      <div className={'card connection-card' + (connecting ? '' : ' error')}>
        {connecting ? (
          <>
            <span className="spinner" aria-hidden="true" />
            <div>
              <h2>Connecting…</h2>
              <p className="muted">Loading your data from local MySQL.</p>
            </div>
          </>
        ) : (
          <>
            <span className="connection-icon"><Icon name="alert" size={22} /></span>
            <div>
              <h2>Can't reach the local server</h2>
              <p>{error || 'The local FinLens server or MySQL database is not reachable.'}</p>
              <div className="callout info mt-2"><strong>Start it:</strong> run <code>npm start</code> in the FinLens folder, then retry.</div>
              <button type="button" className="btn primary mt-2" data-testid="retry-connect" onClick={onRetry}><Icon name="refresh" size={16} /> Retry</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
