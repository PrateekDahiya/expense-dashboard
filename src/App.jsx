import React, { useCallback, useEffect, useState } from 'react';
import { useApp, ConnectionScreen } from './store.jsx';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import DashboardView from './views/DashboardView.jsx';
import UploadView from './views/UploadView.jsx';
import TransactionsView from './views/TransactionsView.jsx';
import CategoriesView from './views/CategoriesView.jsx';
import ReportsView from './views/ReportsView.jsx';
import SettingsView from './views/SettingsView.jsx';
import AuthView from './views/AuthView.jsx';
import AdminApp from './views/AdminView.jsx';
import { hashForView, viewFromHash, VIEW_IDS } from './lib/hashRoute.js';

export default function App() {
  const {
    state, authUser, authLoading, authError, connectionStatus, connectionError,
    connect, refreshAuth, logout, authBusy
  } = useApp();

  useEffect(() => {
    window.FinLens.react = Object.assign({}, window.FinLens.react || {}, {
      getState: () => state,
      getUser: () => authUser
    });
  }, [state, authUser]);

  if (authLoading) {
    return (
      <div className="auth-loading-screen" data-testid="auth-loading" aria-busy="true">
        <div className="auth-loading-card">
          <span className="brand-mark" aria-hidden="true">F</span>
          <div className="skeleton-lines">
            <span className="skeleton skeleton-title" />
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
            <span className="muted small">Checking your session…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!authUser) {
    if (authError) {
      return <ConnectionScreen connecting={authBusy} error={authError} onRetry={refreshAuth} />;
    }
    return <AuthView />;
  }

  if (authUser.role === 'admin') {
    return <AdminApp />;
  }

  if (!state) {
    const connecting = connectionStatus === 'connecting' || connectionStatus === 'idle';
    return <ConnectionScreen connecting={connecting} error={connectionError} onRetry={connect} />;
  }

  return <UserShell authUser={authUser} logout={logout} authBusy={authBusy} />;
}

function UserShell({ authUser, logout, authBusy }) {
  const { state, commit, showToast, months, connectionStatus, connectionError, connect } = useApp();
  const [view, setView] = useState(() => viewFromHash(window.location.hash));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [compactBusy, setCompactBusy] = useState(false);
  const compact = state.settings.sidebarMode === 'compact';
  const pendingTotal = (months || []).reduce((a, m) => a + (m.pendingCount || 0), 0);

  useEffect(() => {
    const initial = viewFromHash(window.location.hash);
    if (window.location.hash !== hashForView(initial)) {
      try { window.history.replaceState(null, '', hashForView(initial)); } catch (e) { window.location.hash = hashForView(initial); }
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash(window.location.hash);
      if (window.location.hash !== hashForView(next)) {
        try { window.history.replaceState(null, '', hashForView(next)); } catch (e) { window.location.hash = hashForView(next); }
      }
      setView(next);
      setDrawerOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const navigate = useCallback((nextView) => {
    const target = VIEW_IDS.includes(nextView) ? nextView : 'dashboard';
    try { window.history.replaceState(null, '', hashForView(target)); } catch (e) { window.location.hash = hashForView(target); }
    setView(target);
    setDrawerOpen(false);
    window.scrollTo(0, 0);
  }, []);

  const toggleCompact = useCallback(async () => {
    if (compactBusy) return;
    const next = compact ? 'expanded' : 'compact';
    setCompactBusy(true);
    const res = await commit((draft) => { draft.settings.sidebarMode = next; });
    setCompactBusy(false);
    if (res.ok) showToast('Sidebar: ' + (next === 'compact' ? 'Compact' : 'Expanded'), 'success', 2000);
  }, [compact, compactBusy, commit, showToast]);

  let content;
  if (currentViewInvalid(view)) content = <DashboardView />;
  else if (view === 'dashboard') content = <DashboardView />;
  else if (view === 'upload') content = <UploadView />;
  else if (view === 'transactions') content = <TransactionsView />;
  else if (view === 'categories') content = <CategoriesView />;
  else if (view === 'reports') content = <ReportsView />;
  else content = <SettingsView />;

  return (
    <div className={'app-shell' + (compact ? ' sidebar-compact' : '')}>
      <Sidebar
        view={view}
        onNavigate={navigate}
        compact={compact}
        onToggleCompact={toggleCompact}
        drawerOpen={drawerOpen}
        onCloseDrawer={() => setDrawerOpen(false)}
        pendingTotal={pendingTotal}
        busy={compactBusy}
        user={authUser}
        onLogout={logout}
        logoutBusy={authBusy}
      />
      <div className="app-main">
        <Topbar view={view} onMenu={() => setDrawerOpen(true)} onNavigate={navigate} connectionStatus={connectionStatus} connectionError={connectionError} onRetry={connect} />
        <main className="view-root" id="view-root" data-testid="view-root" tabIndex={-1}>
          {content}
        </main>
      </div>
    </div>
  );
}

function currentViewInvalid(view) {
  return !VIEW_IDS.includes(view);
}
