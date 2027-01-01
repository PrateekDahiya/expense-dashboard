import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadServerState, saveServerState,
  getAuthStatus, getMe, setupAdmin as apiSetupAdmin, register as apiRegister,
  login as apiLogin, logout as apiLogout
} from './api.js';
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
  const [connectionStatus, setConnectionStatus] = useState('idle');
  const [connectionError, setConnectionError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [actualTheme, setActualTheme] = useState('light');
  const [authUser, setAuthUser] = useState(null);
  const [authStatus, setAuthStatus] = useState({ hasUsers: false, hasAdmin: false });
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const stateRef = useRef(null);
  const queueRef = useRef(Promise.resolve());
  const connectingRef = useRef(false);
  const bootRef = useRef(false);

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

  const clearAuthSession = useCallback(() => {
    applyState(null);
    setStorageInfo(null);
    setAuthUser(null);
    setConnectionStatus('idle');
    setConnectionError('');
  }, [applyState]);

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
    if (loaded && !loaded.ok && loaded.code === 'unauthenticated') {
      clearAuthSession();
      return false;
    }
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
        if (saved && !saved.ok && saved.code === 'unauthenticated') {
          clearAuthSession();
          return false;
        }
        if (saved && saved.ok && saved.storage) setStorageInfo(saved.storage);
      }
    } catch (e) { /* ignore normalization save failure; user can still work */ }
    return true;
  }, [applyState, clearAuthSession]);

  const loadAuth = useCallback(async ({ initial = false } = {}) => {
    if (initial) setAuthLoading(true);
    const [meRes, statusRes] = await Promise.all([getMe(), getAuthStatus()]);
    if (statusRes.ok) {
      setAuthStatus({ hasUsers: !!statusRes.data.hasUsers, hasAdmin: !!statusRes.data.hasAdmin });
    }
    const networkFail = meRes.status === 0 || (!statusRes.ok && statusRes.status === 0);
    if (networkFail) {
      const message = meRes.error || statusRes.error || 'Could not reach the local FinLens server.';
      setAuthError(message);
      if (initial) setAuthLoading(false);
      return { ok: false, error: message, code: 'network_error' };
    }
    if (!meRes.ok && meRes.status !== 401) {
      const message = meRes.error || 'Could not verify your session.';
      setAuthError(message);
      if (initial) setAuthLoading(false);
      return { ok: false, error: message, code: meRes.code };
    }
    if (!meRes.ok && meRes.status === 401 && !statusRes.ok) {
      const message = statusRes.error || 'Could not reach the local FinLens server.';
      setAuthError(message);
      if (initial) setAuthLoading(false);
      return { ok: false, error: message, code: statusRes.code };
    }
    setAuthError('');
    const user = meRes.ok ? meRes.data.user : null;
    setAuthUser(user);
    if (initial) setAuthLoading(false);
    if (!user) {
      applyState(null);
      setStorageInfo(null);
      return { ok: true, user: null };
    }
    if (user.role === 'admin') {
      applyState(null);
      setStorageInfo(null);
      setConnectionStatus('ready');
      setConnectionError('');
      return { ok: true, user };
    }
    await connect();
    return { ok: true, user };
  }, [applyState, connect]);

  const refreshAuth = useCallback(async () => {
    setAuthBusy(true);
    try {
      return await loadAuth({ initial: false });
    } finally {
      setAuthBusy(false);
    }
  }, [loadAuth]);

  const refreshAuthStatus = useCallback(async () => {
    const res = await getAuthStatus();
    if (res.ok) setAuthStatus({ hasUsers: !!res.data.hasUsers, hasAdmin: !!res.data.hasAdmin });
    return res;
  }, []);

  const applyAuthUser = useCallback(async (user) => {
    setAuthUser(user);
    setAuthError('');
    setAuthStatus((prev) => {
      const base = prev || { hasUsers: false, hasAdmin: false };
      return { hasUsers: true, hasAdmin: base.hasAdmin || user.role === 'admin' };
    });
    if (user.role === 'admin') {
      applyState(null);
      setStorageInfo(null);
      setConnectionStatus('ready');
      setConnectionError('');
      return;
    }
    applyState(null);
    setStorageInfo(null);
    await connect();
  }, [applyState, connect]);

  const setupAdmin = useCallback(async (input) => {
    setAuthBusy(true);
    let res;
    try { res = await apiSetupAdmin(input); } finally { setAuthBusy(false); }
    if (!res.ok) return { ok: false, error: res.error, code: res.code, status: res.status };
    await applyAuthUser(res.data.user);
    return { ok: true, user: res.data.user };
  }, [applyAuthUser]);

  const register = useCallback(async (input) => {
    setAuthBusy(true);
    let res;
    try { res = await apiRegister(input); } finally { setAuthBusy(false); }
    if (!res.ok) return { ok: false, error: res.error, code: res.code, status: res.status };
    await applyAuthUser(res.data.user);
    return { ok: true, user: res.data.user };
  }, [applyAuthUser]);

  const login = useCallback(async (input) => {
    setAuthBusy(true);
    let res;
    try { res = await apiLogin(input); } finally { setAuthBusy(false); }
    if (!res.ok) return { ok: false, error: res.error, code: res.code, status: res.status };
    await applyAuthUser(res.data.user);
    return { ok: true, user: res.data.user };
  }, [applyAuthUser]);

  const logout = useCallback(async () => {
    setAuthBusy(true);
    let res;
    try {
      res = await apiLogout();
    } catch (e) {
      res = { ok: false, error: 'Could not reach the local server.' };
    } finally {
      setAuthBusy(false);
    }
    clearAuthSession();
    setAuthError('');
    return res;
  }, [clearAuthSession]);

  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    loadAuth({ initial: true });
  }, [loadAuth]);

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
        const code = saved && saved.code;
        const msg = (saved && saved.error) || 'Could not save your changes.';
        if (code === 'unauthenticated') {
          clearAuthSession();
          showToast('Your session expired. Please sign in again.', 'error');
        } else {
          showToast(msg, 'error');
        }
        return { ok: false, error: msg, code };
      }
      applyState(next);
      if (saved.storage) setStorageInfo(saved.storage);
      return { ok: true, result };
    };
    const p = queueRef.current.then(run, run);
    queueRef.current = p.catch(() => {});
    return p;
  }, [applyState, clearAuthSession, showToast]);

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
    authUser, authStatus, authLoading, authBusy, authError,
    refreshAuth, refreshAuthStatus, setupAdmin, register, login, logout,
    selectedMonths: (state && state.settings.selectedMonths) || [],
    months: state ? window.FinLens.calculations.getAvailableMonths(state) : []
  }), [
    state, storageInfo, connectionStatus, connectionError, commit, connect, showToast, actualTheme,
    authUser, authStatus, authLoading, authBusy, authError,
    refreshAuth, refreshAuthStatus, setupAdmin, register, login, logout
  ]);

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
            <div className="connection-loading">
              <h2>Connecting…</h2>
              <p className="muted">Loading your data from local MySQL.</p>
              <div className="skeleton-lines" aria-hidden="true">
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-line short" />
              </div>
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
