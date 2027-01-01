import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../store.jsx';
import { Icon } from '../icons.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(mode, form) {
  const name = form.name.trim();
  const email = form.email.trim();
  if (mode !== 'login' && name.length > 120) return 'Name must be at most 120 characters.';
  if (!email) return 'Enter your email address.';
  if (!EMAIL_RE.test(email)) return 'Enter a valid email address.';
  if (mode === 'login') {
    if (!form.password) return 'Enter your password.';
    return '';
  }
  if (form.password.length < 8) return 'Password must be at least 8 characters.';
  if (form.password.length > 128) return 'Password must be at most 128 characters.';
  if (form.password !== form.confirm) return 'Passwords do not match.';
  return '';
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

function PasswordStrength({ password, testId }) {
  const score = passwordScore(password);
  const label = password ? STRENGTH_LABELS[score] : 'Use at least 8 characters';
  return (
    <div className={'password-strength' + (password ? ' score-' + score : '')} data-testid={testId} data-score={score} aria-live="polite">
      <div className="password-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <span key={n} className={'password-bar' + (score >= n ? ' on' : '')} />)}
      </div>
      <span className="password-strength-label">{label}</span>
    </div>
  );
}

export default function AuthView() {
  const { authStatus, authBusy, setupAdmin, register, login } = useApp();
  const hasAdmin = !!(authStatus && authStatus.hasAdmin);
  const hasUsers = !!(authStatus && authStatus.hasUsers);
  const [mode, setMode] = useState(() => (hasAdmin ? 'login' : 'setup'));
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (hasAdmin && mode === 'setup') setMode('login');
  }, [hasAdmin, mode]);

  const heading = useMemo(() => {
    if (mode === 'setup') return 'Create the administrator account';
    if (mode === 'register') return 'Create your account';
    return 'Welcome back';
  }, [mode]);

  const sub = useMemo(() => {
    if (mode === 'setup') return 'One-time setup for this FinLens installation.';
    if (mode === 'register') return 'Your own private workspace on this computer.';
    return 'Sign in to your FinLens workspace.';
  }, [mode]);

  function switchMode(next) {
    if (next === mode) return;
    setMode(next);
    setError('');
    setShowPassword(false);
    setShowConfirm(false);
    setTouched({});
    setSubmitted(false);
    setForm((prev) => ({ ...prev, password: '', confirm: '' }));
  }

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function showFieldError(field) {
    return !!(submitted || touched[field]);
  }

  const fieldErrors = useMemo(() => {
    const out = {};
    const email = form.email.trim();
    if (!email) out.email = 'Enter your email address.';
    else if (!EMAIL_RE.test(email)) out.email = 'Enter a valid email address.';
    if (mode === 'login') {
      if (!form.password) out.password = 'Enter your password.';
    } else {
      if (form.password.length > 0 && form.password.length < 8) out.password = 'Password must be at least 8 characters.';
      else if (form.password.length > 128) out.password = 'Password must be at most 128 characters.';
      if (form.confirm.length > 0 && form.password !== form.confirm) out.confirm = 'Passwords do not match.';
    }
    if (mode !== 'login' && form.name.trim().length > 120) out.name = 'Name must be at most 120 characters.';
    return out;
  }, [form, mode]);

  async function onSubmit(e) {
    e.preventDefault();
    if (authBusy) return;
    setSubmitted(true);
    const message = validate(mode, form);
    if (message) {
      setError(message);
      return;
    }
    setError('');
    const payload = { name: form.name.trim(), email: form.email.trim(), password: form.password };
    let res;
    if (mode === 'setup') res = await setupAdmin(payload);
    else if (mode === 'register') res = await register(payload);
    else res = await login({ email: payload.email, password: payload.password });
    if (res && !res.ok) setError(res.error || 'Something went wrong. Please try again.');
  }

  const submitLabel = mode === 'setup' ? 'Create administrator' : mode === 'register' ? 'Create account' : 'Sign in';
  const emailError = showFieldError('email') ? fieldErrors.email : '';
  const passwordError = showFieldError('password') ? fieldErrors.password : '';
  const confirmError = showFieldError('confirm') ? fieldErrors.confirm : '';
  const nameError = showFieldError('name') ? fieldErrors.name : '';

  return (
    <div className="auth-screen" data-testid="auth-screen">
      <div className="auth-shell">
        <section className="auth-hero">
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true">F</span>
            <div className="auth-brand-text">
              <span className="auth-brand-name">FinLens</span>
              <span className="auth-brand-tag">Personal finance · Local only</span>
            </div>
          </div>
          <h1>Your money, privately organized.</h1>
          <p className="auth-hero-sub">Bank statement analysis that stays on this computer. Each account gets its own isolated workspace in local MySQL.</p>
          <ul className="auth-points">
            <li><span className="auth-point-icon"><Icon name="shield" size={16} /></span><div><strong>Local by design</strong><span>Nothing leaves this machine.</span></div></li>
            <li><span className="auth-point-icon"><Icon name="wallet" size={16} /></span><div><strong>Separate workspaces</strong><span>Transactions are scoped to your account.</span></div></li>
            <li><span className="auth-point-icon"><Icon name="users" size={16} /></span><div><strong>Clear roles</strong><span>Admins manage accounts, not transactions.</span></div></li>
          </ul>
        </section>

        <section className="auth-card card">
          <div className="auth-card-head">
            {mode === 'setup' && !hasUsers ? <span className="badge primary auth-kicker">First-time setup</span> : null}
            {mode === 'setup' && hasUsers ? <span className="badge primary auth-kicker">Administrator setup</span> : null}
            <h2>{heading}</h2>
            <p>{sub}</p>
          </div>

          {mode === 'setup' ? (
            <div className="callout info auth-setup-notice" data-testid="auth-setup-notice">
              <Icon name="shield" size={16} />
              <div><strong>Administrators manage users only.</strong> They can create, disable or delete accounts, but they cannot view, open or change any user's transactions, statements or financial totals.</div>
            </div>
          ) : null}

          {mode !== 'setup' && !hasAdmin ? (
            <div className="auth-admin-callout">
              <div><strong>No administrator exists yet.</strong><span>Set up the first admin account to manage users.</span></div>
              <button type="button" className="btn secondary sm" data-testid="auth-switch-admin" onClick={() => switchMode('setup')}>Admin setup</button>
            </div>
          ) : null}

          <form className="auth-form" data-testid={'auth-mode-' + mode} noValidate onSubmit={onSubmit}>
            {mode !== 'login' ? (
              <div className="field">
                <label htmlFor="auth-name">Name <span className="auth-optional">(optional)</span></label>
                <input
                  id="auth-name"
                  className="input auth-input"
                  data-testid="auth-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  placeholder="Your name"
                  value={form.name}
                  disabled={authBusy}
                  onChange={(e) => update('name', e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                />
                {nameError ? <span className="field-error" data-testid="auth-name-error">{nameError}</span> : null}
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                className={'input auth-input' + (emailError ? ' invalid' : '')}
                data-testid="auth-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete={mode === 'login' ? 'username' : 'email'}
                autoCapitalize="none"
                spellCheck={false}
                placeholder="you@example.com"
                value={form.email}
                disabled={authBusy}
                onChange={(e) => update('email', e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                aria-invalid={emailError ? 'true' : undefined}
              />
              {emailError ? <span className="field-error" data-testid="auth-email-error">{emailError}</span> : null}
            </div>
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <div className="password-wrap">
                <input
                  id="auth-password"
                  className={'input auth-input' + (passwordError ? ' invalid' : '')}
                  data-testid="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'login' ? 'Your password' : 'At least 8 characters'}
                  value={form.password}
                  disabled={authBusy}
                  onChange={(e) => update('password', e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                  aria-invalid={passwordError ? 'true' : undefined}
                />
                <button
                  type="button"
                  className="password-toggle"
                  data-testid="auth-toggle-password"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
              {mode !== 'login' ? (
                <div className="password-hint-block">
                  <PasswordStrength password={form.password} testId="auth-password-strength" />
                  <span className="hint">Use 8–128 characters. Mix letters, numbers or symbols for a stronger password.</span>
                </div>
              ) : null}
              {passwordError ? <span className="field-error" data-testid="auth-password-error">{passwordError}</span> : null}
            </div>
            {mode !== 'login' ? (
              <div className="field">
                <label htmlFor="auth-confirm">Confirm password</label>
                <div className="password-wrap">
                  <input
                    id="auth-confirm"
                    className={'input auth-input' + (confirmError ? ' invalid' : '')}
                    data-testid="auth-confirm"
                    name="confirm"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={form.confirm}
                    disabled={authBusy}
                    onChange={(e) => update('confirm', e.target.value)}
                    onBlur={() => setTouched((prev) => ({ ...prev, confirm: true }))}
                    aria-invalid={confirmError ? 'true' : undefined}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    data-testid="auth-toggle-confirm-password"
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showConfirm}
                    onClick={() => setShowConfirm((v) => !v)}
                  >
                    <Icon name={showConfirm ? 'eyeOff' : 'eye'} size={16} />
                  </button>
                </div>
                {confirmError ? <span className="field-error" data-testid="auth-confirm-error">{confirmError}</span> : null}
              </div>
            ) : null}

            {error ? (
              <div className="auth-error" data-testid="auth-error" role="alert">
                <Icon name="alert" size={15} /><span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              className="btn primary lg auth-submit"
              data-testid={mode === 'setup' ? 'setup-admin-submit' : 'auth-submit'}
              disabled={authBusy}
            >
              {authBusy ? <><span className="spinner auth-spinner" aria-hidden="true" /> Please wait…</> : <>{submitLabel}<Icon name="arrowRight" size={16} /></>}
            </button>
          </form>

          <div className="auth-switch">
            {mode === 'login' ? (
              <>
                <span>New to FinLens?</span>
                <button type="button" className="link-btn" data-testid="auth-switch-register" onClick={() => switchMode('register')}>Create an account</button>
              </>
            ) : null}
            {mode === 'register' ? (
              <>
                <span>Already have an account?</span>
                <button type="button" className="link-btn" data-testid="auth-switch-login" onClick={() => switchMode('login')}>Sign in</button>
              </>
            ) : null}
            {mode === 'setup' ? (
              <>
                <span>Already registered?</span>
                <button type="button" className="link-btn" data-testid="auth-switch-login" onClick={() => switchMode('login')}>Sign in</button>
                <span className="auth-switch-sep" aria-hidden="true">·</span>
                <button type="button" className="link-btn" data-testid="auth-switch-register" onClick={() => switchMode('register')}>Create a user account</button>
              </>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
