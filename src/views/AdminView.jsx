import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { Modal } from '../components/Modal.jsx';
import { formatDateTime } from '../lib/format.js';
import { listUsers, createUser, updateUser, deleteUser } from '../api.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

function passwordScore(password) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(4, score);
}

const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

function AdminPasswordStrength({ password }) {
  const score = passwordScore(password);
  return (
    <div className={'password-strength' + (password ? ' score-' + score : '')} data-testid="admin-password-strength" data-score={score} aria-live="polite">
      <div className="password-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <span key={n} className={'password-bar' + (score >= n ? ' on' : '')} />)}
      </div>
      <span className="password-strength-label">{password ? STRENGTH_LABELS[score] : 'Use at least 8 characters'}</span>
    </div>
  );
}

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

function validateForm(type, form) {
  if (type === 'create' || type === 'edit') {
    if (form.name.trim().length > 120) return 'Name must be at most 120 characters.';
    const email = form.email.trim();
    if (!email) return 'Email is required.';
    if (!EMAIL_RE.test(email)) return 'Enter a valid email address.';
  }
  if (type === 'create' || type === 'reset') {
    if (form.password.length < 8) return 'Password must be at least 8 characters.';
    if (form.password.length > 128) return 'Password must be at most 128 characters.';
  }
  return '';
}

function modalCopy(modal) {
  if (modal.type === 'create') return { title: 'Add user', subtitle: 'Create a user account or another administrator.' };
  if (modal.type === 'edit') return { title: 'Edit user', subtitle: modal.user ? modal.user.email : '' };
  if (modal.type === 'reset') return { title: 'Reset password', subtitle: modal.user ? 'Set a new password for ' + modal.user.email : '' };
  return { title: 'Delete user?', subtitle: '' };
}

export default function AdminApp() {
  const { authUser, authBusy, logout, refreshAuth, showToast } = useApp();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'user', status: 'active' });
  const [showPassword, setShowPassword] = useState(false);
  const [formTouched, setFormTouched] = useState({});
  const [formSubmitted, setFormSubmitted] = useState(false);
  const isMobile = useMediaQuery('(max-width: 760px)');

  useEffect(() => {
    if (window.location.hash !== '#/users') {
      try { window.history.replaceState(null, '', '#/users'); } catch (e) { window.location.hash = '#/users'; }
    }
  }, []);

  const loadUsers = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    const res = await listUsers();
    if (showSpinner) setLoading(false);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        await refreshAuth();
        return false;
      }
      setListError(res.error || 'Could not load users.');
      return false;
    }
    setListError('');
    setUsers(res.data.users || []);
    return true;
  }, [refreshAuth]);

  useEffect(() => { loadUsers(true); }, [loadUsers]);

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function resetFormUi() {
    setShowPassword(false);
    setFormTouched({});
    setFormSubmitted(false);
  }

  function openCreate() {
    setError(null);
    resetFormUi();
    setForm({ name: '', email: '', password: '', role: 'user', status: 'active' });
    setModal({ type: 'create' });
  }

  function openEdit(user) {
    setError(null);
    resetFormUi();
    setForm({ name: user.name || '', email: user.email || '', password: '', role: user.role || 'user', status: user.status || 'active' });
    setModal({ type: 'edit', user });
  }

  function openReset(user) {
    setError(null);
    resetFormUi();
    setForm({ name: user.name || '', email: user.email || '', password: '', role: user.role || 'user', status: user.status || 'active' });
    setModal({ type: 'reset', user });
  }

  function openDelete(user) {
    setError(null);
    resetFormUi();
    setModal({ type: 'delete', user });
  }

  function closeModal() {
    if (busy) return;
    setModal(null);
    setError(null);
    resetFormUi();
  }

  function fieldError(name) {
    if (!modal) return '';
    const show = formSubmitted || formTouched[name];
    if (!show) return '';
    if (modal.type === 'create' || modal.type === 'edit') {
      if (name === 'name' && form.name.trim().length > 120) return 'Name must be at most 120 characters.';
      if (name === 'email') {
        const email = form.email.trim();
        if (!email) return 'Email is required.';
        if (!EMAIL_RE.test(email)) return 'Enter a valid email address.';
      }
    }
    if (modal.type === 'create' || modal.type === 'reset') {
      if (name === 'password') {
        if (!form.password) return 'Password is required.';
        if (form.password.length < 8) return 'Password must be at least 8 characters.';
        if (form.password.length > 128) return 'Password must be at most 128 characters.';
      }
    }
    return '';
  }

  async function handleSave(e) {
    if (e) e.preventDefault();
    if (busy || !modal) return;
    setFormSubmitted(true);
    const validation = validateForm(modal.type, form);
    if (validation) {
      setError({ message: validation, code: 'invalid_input' });
      return;
    }
    setBusy(true);
    setError(null);
    let res;
    if (modal.type === 'create') {
      res = await createUser({ name: form.name.trim(), email: form.email.trim(), password: form.password, role: form.role });
    } else if (modal.type === 'edit') {
      res = await updateUser(modal.user.id, {
        name: form.name.trim(), email: form.email.trim(), role: form.role, status: form.status
      });
    } else {
      res = await updateUser(modal.user.id, { password: form.password });
    }
    setBusy(false);
    if (!res || !res.ok) {
      if (res && (res.status === 401 || res.status === 403)) {
        await refreshAuth();
        return;
      }
      setError({ message: (res && res.error) || 'Could not save changes.', code: res && res.code });
      return;
    }
    const wasSelfEdit = modal.type === 'edit' && modal.user && modal.user.id === authUser.id;
    const successMsg = modal.type === 'create' ? 'User created' : modal.type === 'edit' ? 'User updated' : 'Password reset';
    setModal(null);
    setError(null);
    await loadUsers(false);
    if (wasSelfEdit) await refreshAuth();
    showToast(successMsg, 'success', undefined, 'main');
  }

  async function handleDelete() {
    if (busy || !modal || modal.type !== 'delete') return;
    setBusy(true);
    setError(null);
    const res = await deleteUser(modal.user.id);
    setBusy(false);
    if (!res || !res.ok) {
      if (res && (res.status === 401 || res.status === 403)) {
        await refreshAuth();
        return;
      }
      setError({ message: (res && res.error) || 'Could not delete user.', code: res && res.code });
      return;
    }
    setModal(null);
    setError(null);
    await loadUsers(false);
    showToast('User deleted', 'success', undefined, 'main');
  }

  async function toggleStatus(user) {
    if (busy) return;
    const next = user.status === 'active' ? 'disabled' : 'active';
    setBusy(true);
    setError(null);
    const res = await updateUser(user.id, { status: next });
    setBusy(false);
    if (!res || !res.ok) {
      if (res && (res.status === 401 || res.status === 403)) {
        await refreshAuth();
        return;
      }
      setError({ message: (res && res.error) || 'Could not update user.', code: res && res.code });
      return;
    }
    await loadUsers(false);
    showToast(next === 'disabled' ? 'User disabled' : 'User enabled', 'success', undefined, 'main');
  }

  const adminName = (authUser && authUser.name) || 'Administrator';
  const adminEmail = (authUser && authUser.email) || '';
  const copy = modal ? modalCopy(modal) : null;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const disabledCount = users.filter((u) => u.status !== 'active').length;

  function renderActions(u, active) {
    return (
      <div className="admin-row-actions">
        <button type="button" className="btn secondary sm admin-icon-btn" data-testid={'admin-edit-' + u.id} onClick={() => openEdit(u)} disabled={busy} title={'Edit ' + u.email} aria-label={'Edit ' + u.email}>
          <Icon name="edit" size={14} /><span className="admin-action-label">Edit</span>
        </button>
        <button type="button" className="btn secondary sm admin-icon-btn" data-testid={'admin-reset-' + u.id} onClick={() => openReset(u)} disabled={busy} title={'Reset password for ' + u.email} aria-label={'Reset password for ' + u.email}>
          <Icon name="key" size={14} /><span className="admin-action-label">Reset</span>
        </button>
        <button type="button" className="btn secondary sm" data-testid={'admin-toggle-' + u.id} onClick={() => toggleStatus(u)} disabled={busy} title={(active ? 'Disable ' : 'Enable ') + u.email}>
          {active ? 'Disable' : 'Enable'}
        </button>
        <button type="button" className="btn outline-danger sm admin-icon-btn" data-testid={'admin-delete-' + u.id} onClick={() => openDelete(u)} disabled={busy} title={'Delete ' + u.email} aria-label={'Delete ' + u.email}>
          <Icon name="trash" size={14} /><span className="admin-action-label">Delete</span>
        </button>
      </div>
    );
  }

  return (
    <div className="admin-shell" data-testid="admin-view">
      <header className="admin-topbar">
        <div className="admin-brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <div className="admin-brand-text">
            <span className="brand-name">FinLens</span>
            <span className="admin-brand-tag">Administration</span>
          </div>
        </div>
        <div className="admin-account">
          <span className="user-avatar admin-avatar" aria-hidden="true">{initialsOf(adminName, adminEmail)}</span>
          <div className="admin-account-text">
            <strong data-testid="admin-user-name">{adminName}</strong>
            <span>{adminEmail}</span>
          </div>
          <button type="button" className="btn secondary" data-testid="admin-logout" onClick={logout} disabled={busy || authBusy}>
            <Icon name="logout" size={16} /><span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="admin-main">
        <div className="admin-head">
          <div>
            <h1>User management</h1>
            <p>Create accounts, reset passwords and control access. Administrator accounts never see transaction data.</p>
          </div>
          <button type="button" className="btn primary" data-testid="admin-add-user" onClick={openCreate} disabled={busy}>
            <Icon name="userPlus" size={16} /><span>Add user</span>
          </button>
        </div>

        <div className="callout info admin-notice">
          <Icon name="shield" size={16} />
          <div><strong>Admin-only area.</strong> Administrators manage user accounts only. They cannot open, view or change anyone's transactions, statements or financial totals.</div>
        </div>

        <div className="admin-guard-note" data-testid="admin-guard-note">
          <Icon name="lock" size={15} />
          <span>Safety guards: you cannot demote, disable or delete your own account, and at least one active administrator must always remain.</span>
        </div>

        {!modal && error ? (
          <div className="auth-error admin-error-banner" data-testid="admin-error" role="alert" data-error-code={error.code || undefined}>
            <Icon name="alert" size={15} /><span>{error.message}</span>
          </div>
        ) : null}

        {listError ? (
          <div className="callout danger admin-list-error" role="alert">
            <div className="grow"><strong>Could not load users.</strong> {listError}</div>
            <button type="button" className="btn secondary sm" data-testid="admin-retry" onClick={() => loadUsers(true)}>Retry</button>
          </div>
        ) : null}

        <div className="admin-summary" data-testid="admin-summary">
          <span className="admin-summary-chip"><Icon name="users" size={14} /><strong>{users.length}</strong> Total users</span>
          <span className="admin-summary-chip"><Icon name="shield" size={14} /><strong>{adminCount}</strong> Admins</span>
          <span className="admin-summary-chip"><Icon name="lock" size={14} /><strong>{disabledCount}</strong> Disabled</span>
        </div>

        <div className={'admin-table-wrap' + (isMobile ? ' admin-table-wrap-cards' : '')}>
          {loading ? (
            <div className="admin-loading"><span className="spinner" aria-hidden="true" /> Loading users…</div>
          ) : isMobile ? (
            <div className="admin-user-cards" data-testid="admin-users-table">
              {users.map((u) => {
                const isSelf = authUser && u.id === authUser.id;
                const active = u.status === 'active';
                return (
                  <div key={u.id} className="admin-user-card" data-testid={'admin-user-row-' + u.id} data-email={u.email}>
                    <div className="admin-card-head">
                      <span className="user-avatar admin-row-avatar" aria-hidden="true">{initialsOf(u.name, u.email)}</span>
                      <div className="admin-card-identity">
                        <strong>{u.name || 'Unnamed user'}{isSelf ? <span className="badge primary admin-self-badge">You</span> : null}</strong>
                        <span className="admin-card-email">{u.email}</span>
                      </div>
                    </div>
                    <div className="admin-card-pills">
                      <span className={'badge ' + (u.role === 'admin' ? 'primary' : 'neutral')}>{u.role === 'admin' ? 'Admin' : 'User'}</span>
                      <span className={'badge ' + (active ? 'good' : 'bad')}>{active ? 'Active' : 'Disabled'}</span>
                    </div>
                    <div className="admin-card-meta">
                      <span>Created <strong>{u.createdAt ? formatDateTime(u.createdAt) : '—'}</strong></span>
                      <span>Last login <strong>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</strong></span>
                    </div>
                    {renderActions(u, active)}
                  </div>
                );
              })}
            </div>
          ) : (
            <table className="admin-table" data-testid="admin-users-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Last login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = authUser && u.id === authUser.id;
                  const active = u.status === 'active';
                  return (
                    <tr key={u.id} data-testid={'admin-user-row-' + u.id} data-email={u.email}>
                      <td>
                        <div className="admin-user-cell">
                          <span className="user-avatar admin-row-avatar" aria-hidden="true">{initialsOf(u.name, u.email)}</span>
                          <div className="admin-user-cell-text">
                            <strong>{u.name || 'Unnamed user'}</strong>
                            {isSelf ? <span className="badge primary">You</span> : null}
                          </div>
                        </div>
                      </td>
                      <td className="admin-email-cell" title={u.email}>{u.email}</td>
                      <td><span className={'badge ' + (u.role === 'admin' ? 'primary' : 'neutral')}>{u.role === 'admin' ? 'Admin' : 'User'}</span></td>
                      <td><span className={'badge ' + (active ? 'good' : 'bad')}>{active ? 'Active' : 'Disabled'}</span></td>
                      <td className="admin-date-cell">{u.createdAt ? formatDateTime(u.createdAt) : '—'}</td>
                      <td className="admin-date-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td className="admin-actions-cell">{renderActions(u, active)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {!loading && !users.length ? <div className="admin-empty">No users yet.</div> : null}
        </div>
      </main>

      {modal ? (
        <Modal
          title={copy.title}
          subtitle={copy.subtitle}
          onClose={closeModal}
          testId="admin-modal"
          className="admin-modal"
          size={modal.type === 'edit' ? 'lg' : undefined}
          footer={
            modal.type === 'delete' ? (
              <>
                <button type="button" className="btn secondary" data-testid="admin-cancel" onClick={closeModal} disabled={busy}>Cancel</button>
                <button type="button" className="btn danger" data-testid="admin-confirm-delete" onClick={handleDelete} disabled={busy}>{busy ? 'Deleting…' : 'Delete user'}</button>
              </>
            ) : (
              <>
                <button type="button" className="btn secondary" data-testid="admin-cancel" onClick={closeModal} disabled={busy}>Cancel</button>
                <button type="submit" form="admin-user-form" className="btn primary" data-testid="admin-save" disabled={busy}>
                  {busy ? 'Saving…' : modal.type === 'create' ? 'Create user' : modal.type === 'edit' ? 'Save changes' : 'Reset password'}
                </button>
              </>
            )
          }
        >
          {modal.type === 'delete' ? (
            <div className="admin-delete-copy" data-testid="admin-delete-confirm">
              <p>Delete <strong>{modal.user.name || modal.user.email}</strong> ({modal.user.email})?</p>
              <div className="callout danger">
                <Icon name="alert" size={16} />
                <div><strong>This deletes their account and workspace data.</strong> Their statements, transactions, categories, rules and settings will be permanently removed. This cannot be undone.</div>
              </div>
              {error ? (
                <div className="auth-error" data-testid="admin-error" role="alert" data-error-code={error.code || undefined}>
                  <Icon name="alert" size={15} /><span>{error.message}</span>
                </div>
              ) : null}
            </div>
          ) : (
            <form id="admin-user-form" className="admin-form" data-testid="admin-user-form" noValidate onSubmit={handleSave}>
              {modal.type === 'reset' ? (
                <div className="admin-form-note">Resetting password for <strong>{modal.user.email}</strong>.</div>
              ) : null}
              {modal.type !== 'reset' ? (
                <>
                  <div className="field">
                    <label htmlFor="admin-name">Name <span className="auth-optional">(optional)</span></label>
                    <input
                      id="admin-name"
                      className={'input' + (fieldError('name') ? ' invalid' : '')}
                      data-testid="admin-name"
                      name="name"
                      type="text"
                      autoComplete="off"
                      maxLength={120}
                      placeholder="Name"
                      value={form.name}
                      disabled={busy}
                      onChange={(e) => update('name', e.target.value)}
                      onBlur={() => setFormTouched((prev) => ({ ...prev, name: true }))}
                    />
                    {fieldError('name') ? <span className="field-error" data-testid="admin-name-error">{fieldError('name')}</span> : null}
                  </div>
                  <div className="field">
                    <label htmlFor="admin-email">Email</label>
                    <input
                      id="admin-email"
                      className={'input' + (fieldError('email') ? ' invalid' : '')}
                      data-testid="admin-email"
                      name="email"
                      type="email"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="user@example.com"
                      value={form.email}
                      disabled={busy}
                      onChange={(e) => update('email', e.target.value)}
                      onBlur={() => setFormTouched((prev) => ({ ...prev, email: true }))}
                      aria-invalid={fieldError('email') ? 'true' : undefined}
                    />
                    {fieldError('email') ? <span className="field-error" data-testid="admin-email-error">{fieldError('email')}</span> : null}
                  </div>
                </>
              ) : null}
              {modal.type === 'create' || modal.type === 'reset' ? (
                <div className="field">
                  <label htmlFor="admin-password">{modal.type === 'reset' ? 'New password' : 'Password'}</label>
                  <div className="password-wrap">
                    <input
                      id="admin-password"
                      className={'input' + (fieldError('password') ? ' invalid' : '')}
                      data-testid="admin-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={form.password}
                      disabled={busy}
                      onChange={(e) => update('password', e.target.value)}
                      onBlur={() => setFormTouched((prev) => ({ ...prev, password: true }))}
                      aria-invalid={fieldError('password') ? 'true' : undefined}
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      data-testid="admin-toggle-password"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
                    </button>
                  </div>
                  <div className="password-hint-block">
                    <AdminPasswordStrength password={form.password} />
                    <span className="hint">Use 8–128 characters. Share it with the user securely.</span>
                  </div>
                  {fieldError('password') ? <span className="field-error" data-testid="admin-password-error">{fieldError('password')}</span> : null}
                </div>
              ) : null}
              {modal.type === 'create' ? (
                <div className="field">
                  <label htmlFor="admin-role">Role</label>
                  <select id="admin-role" className="select" data-testid="admin-role" name="role" value={form.role} disabled={busy} onChange={(e) => update('role', e.target.value)}>
                    <option value="user">User — personal workspace</option>
                    <option value="admin">Admin — manages accounts only</option>
                  </select>
                </div>
              ) : null}
              {modal.type === 'edit' ? (
                <div className="admin-form-row">
                  <div className="field">
                    <label htmlFor="admin-role">Role</label>
                    <select id="admin-role" className="select" data-testid="admin-role" name="role" value={form.role} disabled={busy} onChange={(e) => update('role', e.target.value)}>
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="admin-status">Status</label>
                    <select id="admin-status" className="select" data-testid="admin-status" name="status" value={form.status} disabled={busy} onChange={(e) => update('status', e.target.value)}>
                      <option value="active">Active</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  </div>
                </div>
              ) : null}
              {error ? (
                <div className="auth-error" data-testid="admin-error" role="alert" data-error-code={error.code || undefined}>
                  <Icon name="alert" size={15} /><span>{error.message}</span>
                </div>
              ) : null}
            </form>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
