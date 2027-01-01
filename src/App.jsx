import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from './store.jsx';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import DashboardView from './views/DashboardView.jsx';
import UploadView from './views/UploadView.jsx';
import TransactionsView from './views/TransactionsView.jsx';
import CategoriesView from './views/CategoriesView.jsx';
import ReportsView from './views/ReportsView.jsx';
import SettingsView from './views/SettingsView.jsx';
import { hashForView, viewFromHash, VIEW_IDS } from './lib/hashRoute.js';

export default function App() {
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
    window.FinLens.react = { getState: () => state };
  }, [state]);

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
