import React, { useEffect, useRef, useState } from 'react';
import { VIEW_ICONS, Icon } from '../icons.jsx';

const NAV = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'upload', label: 'Upload' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'categories', label: 'Categories' },
  { id: 'reports', label: 'Reports' },
  { id: 'settings', label: 'Settings' }
];

function initialsOf(name, email) {
  const source = (name || '').trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  const e = (email || '?').trim();
  return e.slice(0, 2).toUpperCase();
}

export default function Sidebar({ view, onNavigate, compact, onToggleCompact, drawerOpen, onCloseDrawer, pendingTotal, busy, user, onLogout, logoutBusy }) {
  const displayName = (user && (user.name || user.email)) || 'User';
  const email = (user && user.email) || '';
  const roleLabel = user && user.role === 'admin' ? 'Admin' : 'User';
  const initials = initialsOf(user && user.name, email);
  const [menuOpen, setMenuOpen] = useState(false);
  const userRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDocClick = (e) => {
      if (userRef.current && !userRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        if (triggerRef.current) triggerRef.current.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <>
      <div className={'sidebar-backdrop' + (drawerOpen ? ' show' : '')} onClick={onCloseDrawer} />
      <aside className={'sidebar' + (drawerOpen ? ' open' : '')} data-testid="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <div className="brand-text">
            <span className="brand-name">FinLens</span>
            <span className="brand-tag">Personal finance</span>
          </div>
          <button
            type="button"
            className="icon-btn sidebar-toggle"
            data-testid="sidebar-toggle"
            title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!compact}
            disabled={busy}
            onClick={onToggleCompact}
          >
            <Icon name={compact ? 'expand' : 'collapse'} size={17} />
          </button>
          <button type="button" className="icon-btn sidebar-close" data-testid="sidebar-close" aria-label="Close navigation" onClick={onCloseDrawer}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <nav className="nav">
          {NAV.map((item) => {
            const NavIcon = VIEW_ICONS[item.id];
            const active = view === item.id;
            const showBadge = item.id === 'transactions' && pendingTotal > 0;
            const aria = item.label + (showBadge ? ', ' + pendingTotal + ' pending' : '');
            return (
              <button
                key={item.id}
                type="button"
                className={'nav-item' + (active ? ' active' : '')}
                data-testid={'nav-' + item.id}
                title={compact ? aria : undefined}
                aria-label={aria}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <NavIcon size={18} />
                <span className="nav-label">{item.label}</span>
                {showBadge ? <span className="nav-badge" data-testid="nav-pending-badge">{pendingTotal > 99 ? '99+' : pendingTotal}</span> : null}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user" data-testid="sidebar-user" title={displayName + (email ? ' · ' + email : '')} ref={userRef}>
            <button
              type="button"
              ref={triggerRef}
              className="sidebar-profile"
              data-testid="profile-menu-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls="sidebar-profile-menu"
              aria-label={'Account menu for ' + displayName}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span className="user-avatar sidebar-user-avatar" aria-hidden="true">{initials}</span>
              <span className="user-card-body profile-body">
                <strong className="user-card-name">{displayName}</strong>
                <span className="user-role">{roleLabel}</span>
              </span>
              <span className="profile-chevron" aria-hidden="true"><Icon name={menuOpen ? 'chevronUp' : 'chevronDown'} size={15} /></span>
            </button>
            {menuOpen ? (
              <div className="profile-menu" id="sidebar-profile-menu" role="menu" aria-label="Account menu" data-testid="profile-menu">
                <div className="profile-menu-head">
                  <span className="user-avatar profile-menu-avatar" aria-hidden="true">{initials}</span>
                  <div className="profile-menu-id">
                    <strong>{displayName}</strong>
                    {email ? <span title={email}>{email}</span> : null}
                  </div>
                </div>
                <div className="profile-menu-meta"><span className="user-role">{roleLabel}</span></div>
                <button
                  type="button"
                  role="menuitem"
                  className="profile-menu-item danger"
                  data-testid="logout-btn"
                  title="Sign out"
                  aria-label="Sign out"
                  disabled={logoutBusy}
                  onClick={() => { setMenuOpen(false); onLogout(); }}
                >
                  <Icon name="logout" size={15} /><span>Sign out</span>
                </button>
              </div>
            ) : null}
          </div>
          <div className="sidebar-foot">
            <div className="privacy-card">
              <Icon name="shield" size={17} />
              <div>
                <strong>Local only</strong>
                <p>Data stays in MySQL on this computer.</p>
              </div>
            </div>
            <div className="privacy-compact" title="Local only — data stays in MySQL on this computer.">
              <Icon name="shield" size={18} />
            </div>
            <div className="sidebar-version">FinLens v2.0 · React · Local MySQL</div>
          </div>
        </div>
      </aside>
    </>
  );
}
