import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';
import { Modal } from '../components/Modal.jsx';
import { formatDateTime } from '../lib/format.js';
import { listUsers, createUser, updateUser, deleteUser } from '../api.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

  function openCreate() {
    setError(null);
    setForm({ name: '', email: '', password: '', role: 'user', status: 'active' });
    setModal({ type: 'create' });
  }

  function openEdit(user) {
    setError(null);
    setForm({ name: user.name || '', email: user.email || '', password: '', role: user.role || 'user', status: user.status || 'active' });
    setModal({ type: 'edit', user });
  }

  function openReset(user) {
    setError(null);
    setForm({ name: user.name || '', email: user.email || '', password: '', role: user.role || 'user', status: user.status || 'active' });
    setModal({ type: 'reset', user });
  }

  function openDelete(user) {
    setError(null);
    setModal({ type: 'delete', user });
  }

  function closeModal() {
    if (busy) return;
    setModal(null);
    setError(null);
  }

  async function handleSave(e) {
    if (e) e.preventDefault();
    if (busy || !modal) return;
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

        <div className="admin-table-wrap">
          {loading ? (
            <div className="admin-loading"><span className="spinner" aria-hidden="true" /> Loading users…</div>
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
                      <td className="admin-email-cell">{u.email}</td>
                      <td><span className={'badge ' + (u.role === 'admin' ? 'primary' : 'neutral')}>{u.role === 'admin' ? 'Admin' : 'User'}</span></td>
                      <td><span className={'badge ' + (active ? 'good' : 'bad')}>{active ? 'Active' : 'Disabled'}</span></td>
                      <td className="admin-date-cell">{u.createdAt ? formatDateTime(u.createdAt) : '—'}</td>
                      <td className="admin-date-cell">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never'}</td>
                      <td>
                        <div className="admin-row-actions">
                          <button type="button" className="btn secondary sm" data-testid={'admin-edit-' + u.id} onClick={() => openEdit(u)} disabled={busy} title={'Edit ' + u.email}>
                            <Icon name="edit" size={14} /><span>Edit</span>
                          </button>
                          <button type="button" className="btn secondary sm" data-testid={'admin-reset-' + u.id} onClick={() => openReset(u)} disabled={busy} title={'Reset password for ' + u.email}>
                            <Icon name="key" size={14} /><span>Reset password</span>
                          </button>
                          <button type="button" className="btn secondary sm" data-testid={'admin-toggle-' + u.id} onClick={() => toggleStatus(u)} disabled={busy} title={(active ? 'Disable ' : 'Enable ') + u.email}>
                            {active ? 'Disable' : 'Enable'}
                          </button>
                          <button type="button" className="btn outline-danger sm" data-testid={'admin-delete-' + u.id} onClick={() => openDelete(u)} disabled={busy} title={'Delete ' + u.email}>
                            <Icon name="trash" size={14} /><span>Delete</span>
                          </button>
                        </div>
                      </td>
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
                    <input id="admin-name" className="input" data-testid="admin-name" name="name" type="text" autoComplete="off" maxLength={120} placeholder="Name" value={form.name} disabled={busy} onChange={(e) => update('name', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="admin-email">Email</label>
                    <input id="admin-email" className="input" data-testid="admin-email" name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="user@example.com" value={form.email} disabled={busy} onChange={(e) => update('email', e.target.value)} />
                  </div>
                </>
              ) : null}
              {modal.type === 'create' || modal.type === 'reset' ? (
                <div className="field">
                  <label htmlFor="admin-password">{modal.type === 'reset' ? 'New password' : 'Password'}</label>
                  <input id="admin-password" className="input" data-testid="admin-password" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} disabled={busy} onChange={(e) => update('password', e.target.value)} />
                  <span className="hint">Use 8–128 characters. Share it with the user securely.</span>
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
