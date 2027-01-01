/* FinLens — local multi-user authentication, sessions and admin user management (server-only, ESM). */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { classifyDbError, FinLensDbError } from './db.mjs';

const scryptAsync = promisify(crypto.scrypt);

export const LEGACY_OWNER_EMAIL = 'dahiyaprateek27@gmail.com';
export const SESSION_COOKIE_NAME = 'finlens_session';
export const SESSION_TTL_SECONDS = 604800;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export const SCRYPT_N = 16384;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_KEYLEN = 64;
export const SCRYPT_SALT_BYTES = 16;
const SCRYPT_OPTIONS = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 };

export const ROLES = ['user', 'admin'];
export const STATUSES = ['active', 'disabled'];
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_NAME_LENGTH = 120;
export const MAX_EMAIL_LENGTH = 191;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class AuthError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code || 'auth_error';
  }
}

export function isAuthError(err) {
  return err instanceof AuthError;
}

function invalidInput(message) {
  return new AuthError(400, 'invalid_input', message || 'Invalid request.');
}

function normalizeEmail(email) {
  if (typeof email !== 'string') throw invalidInput('Email address is invalid.');
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(normalized)) {
    throw invalidInput('Email address is invalid.');
  }
  return normalized;
}

function validateName(name) {
  if (name === undefined || name === null) return '';
  if (typeof name !== 'string') throw invalidInput('Name must be a string.');
  const trimmed = name.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw invalidInput('Name must be at most ' + MAX_NAME_LENGTH + ' characters.');
  }
  return trimmed;
}

function validatePassword(password) {
  if (typeof password !== 'string') throw invalidInput('Password is required.');
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw invalidInput('Password must be between ' + MIN_PASSWORD_LENGTH + ' and ' + MAX_PASSWORD_LENGTH + ' characters.');
  }
  return password;
}

function validateRole(role) {
  if (typeof role !== 'string' || ROLES.indexOf(role) === -1) {
    throw invalidInput('Role must be "user" or "admin".');
  }
  return role;
}

function validateStatus(status) {
  if (typeof status !== 'string' || STATUSES.indexOf(status) === -1) {
    throw invalidInput('Status must be "active" or "disabled".');
  }
  return status;
}

function newUserId() {
  return 'usr_' + crypto.randomBytes(16).toString('hex');
}

export async function hashPassword(password) {
  if (typeof password !== 'string') throw invalidInput('Password is required.');
  const salt = crypto.randomBytes(SCRYPT_SALT_BYTES);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('hex'), derived.toString('hex')].join('$');
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || n <= 0 || r <= 0 || p <= 0) return false;
  if (!/^[0-9a-f]+$/i.test(parts[4]) || !/^[0-9a-f]+$/i.test(parts[5])) return false;
  const salt = Buffer.from(parts[4], 'hex');
  const expected = Buffer.from(parts[5], 'hex');
  if (!salt.length || !expected.length) return false;
  try {
    const derived = await scryptAsync(password, salt, expected.length, { N: n, r, p, maxmem: 128 * 1024 * 1024 });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (e) {
    return false;
  }
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

function isoOrNull(value) {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function safeUserFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name === undefined || row.name === null ? '' : row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    createdAt: isoOrNull(row.created_at !== undefined ? row.created_at : row.createdAt),
    updatedAt: isoOrNull(row.updated_at !== undefined ? row.updated_at : row.updatedAt),
    lastLoginAt: isoOrNull(row.last_login_at !== undefined ? row.last_login_at : row.lastLoginAt)
  };
}

export function parseCookies(header) {
  const out = {};
  if (typeof header !== 'string' || !header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key) continue;
    let value = part.slice(eq + 1).trim();
    if (value.length >= 2 && value[0] === '"' && value[value.length - 1] === '"') value = value.slice(1, -1);
    try { value = decodeURIComponent(value); } catch (e) { /* keep raw */ }
    out[key] = value;
  }
  return out;
}

export function serializeSessionCookie(token, maxAgeSeconds = SESSION_TTL_SECONDS) {
  return SESSION_COOKIE_NAME + '=' + String(token) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + String(maxAgeSeconds);
}

export function clearSessionCookie() {
  return SESSION_COOKIE_NAME + '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

export function getSessionToken(req) {
  if (!req || !req.headers) return null;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  return typeof token === 'string' && token ? token : null;
}

export async function getAuthStatus(pool) {
  try {
    const [rows] = await pool.query(
      "SELECT COUNT(*) AS users, COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admins FROM users"
    );
    const row = rows && rows[0] ? rows[0] : {};
    return { hasUsers: Number(row.users) > 0, hasAdmin: Number(row.admins) > 0 };
  } catch (err) {
    throw classifyDbError(err);
  }
}

function parseJsonValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return value; }
  }
  if (Buffer.isBuffer(value)) {
    try { return JSON.parse(value.toString('utf8')); } catch (e) { return value.toString('utf8'); }
  }
  return value;
}

export async function claimLegacyState(executor, userId, email) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (normalized !== LEGACY_OWNER_EMAIL) return { claimed: false, settingsCopied: false };
  const claimed = { statements: 0, transactions: 0, customCategories: 0, rules: 0 };
  for (const table of ['statements', 'transactions', 'custom_categories', 'rules']) {
    const [result] = await executor.query('UPDATE ' + table + ' SET user_id = ? WHERE user_id IS NULL', [userId]);
    if (table === 'statements') claimed.statements = Number(result && result.affectedRows || 0);
    else if (table === 'transactions') claimed.transactions = Number(result && result.affectedRows || 0);
    else if (table === 'custom_categories') claimed.customCategories = Number(result && result.affectedRows || 0);
    else if (table === 'rules') claimed.rules = Number(result && result.affectedRows || 0);
  }
  let settingsCopied = false;
  const [existingSettings] = await executor.query('SELECT user_id FROM user_settings WHERE user_id = ? LIMIT 1', [userId]);
  if (!existingSettings || existingSettings.length === 0) {
    const [legacyRows] = await executor.query(
      'SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode, updated_at FROM settings WHERE id = 1 LIMIT 1'
    );
    const legacy = legacyRows && legacyRows[0] ? legacyRows[0] : null;
    if (legacy) {
      const theme = typeof legacy.theme === 'string' && legacy.theme ? legacy.theme : 'system';
      const dateOrder = typeof legacy.date_order === 'string' && legacy.date_order ? legacy.date_order : 'DMY';
      const activeMonth = legacy.active_month === undefined || legacy.active_month === null ? null : String(legacy.active_month);
      const accountLabel = typeof legacy.account_label === 'string' ? legacy.account_label : '';
      const parsedSelected = parseJsonValue(legacy.selected_months);
      const selectedMonths = Array.isArray(parsedSelected) ? JSON.stringify(parsedSelected.filter((m) => typeof m === 'string')) : JSON.stringify([]);
      const sidebarMode = legacy.sidebar_mode === 'compact' ? 'compact' : 'expanded';
      const updatedAt = legacy.updated_at ? new Date(legacy.updated_at) : new Date();
      await executor.query(
        'INSERT INTO user_settings (user_id, theme, date_order, active_month, account_label, selected_months, sidebar_mode, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
        'ON DUPLICATE KEY UPDATE user_id = user_id',
        [userId, theme, dateOrder, activeMonth, accountLabel, selectedMonths, sidebarMode, updatedAt]
      );
      settingsCopied = true;
    }
  }
  return { claimed: true, settingsCopied, counts: claimed };
}

function isDuplicateEntry(err) {
  return !!err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062);
}

async function insertUserWithConnection(conn, input, role, options = {}) {
  const name = validateName(input.name);
  const email = normalizeEmail(input.email);
  const password = validatePassword(input.password);
  const passwordHash = await hashPassword(password);
  const id = newUserId();
  const now = new Date();
  try {
    await conn.query(
      'INSERT INTO users (id, name, email, email_normalized, password_hash, role, status, created_at, updated_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',
      [id, name, email, email, passwordHash, role, 'active', now, now]
    );
  } catch (err) {
    if (isDuplicateEntry(err)) throw new AuthError(409, 'duplicate_email', 'An account with this email already exists.');
    throw err;
  }
  if (options.claimLegacy && role === 'user') {
    await claimLegacyState(conn, id, email);
  }
  return {
    id,
    name,
    email,
    role,
    status: 'active',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    lastLoginAt: null
  };
}

export async function createAdmin(pool, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalidInput('Request body must be a JSON object.');
  validateName(input.name);
  normalizeEmail(input.email);
  validatePassword(input.password);
  let conn;
  let lockAcquired = false;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw classifyDbError(err);
  }
  try {
    const [lockRows] = await conn.query("SELECT GET_LOCK('finlens_setup_admin', 10) AS acquired");
    const acquired = lockRows && lockRows[0] ? lockRows[0].acquired : null;
    if (acquired !== 1 && acquired !== '1') {
      throw new FinLensDbError('The database is busy creating the administrator account. Please retry.', 'db_busy');
    }
    lockAcquired = true;
    const [adminRows] = await conn.query("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'");
    if (Number(adminRows && adminRows[0] ? adminRows[0].c : 0) > 0) {
      throw new AuthError(409, 'admin_exists', 'An administrator account already exists.');
    }
    await conn.beginTransaction();
    let user;
    try {
      user = await insertUserWithConnection(conn, input, 'admin', { claimLegacy: false });
      await conn.commit();
    } catch (err) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
      if (err instanceof AuthError) throw err;
      if (isDuplicateEntry(err)) throw new AuthError(409, 'duplicate_email', 'An account with this email already exists.');
      throw classifyDbError(err);
    }
    return user;
  } catch (err) {
    if (err instanceof AuthError || err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  } finally {
    if (lockAcquired) {
      try { await conn.query("SELECT RELEASE_LOCK('finlens_setup_admin')"); } catch (e) { /* ignore */ }
    }
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

async function createUserAccount(pool, input, forcedRole) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalidInput('Request body must be a JSON object.');
  const role = forcedRole !== undefined ? forcedRole : (input.role === undefined || input.role === null ? 'user' : validateRole(input.role));
  validateName(input.name);
  normalizeEmail(input.email);
  validatePassword(input.password);
  let conn;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw classifyDbError(err);
  }
  try {
    await conn.beginTransaction();
    let user;
    try {
      user = await insertUserWithConnection(conn, input, role, { claimLegacy: true });
      await conn.commit();
    } catch (err) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
      if (err instanceof AuthError) throw err;
      if (isDuplicateEntry(err)) throw new AuthError(409, 'duplicate_email', 'An account with this email already exists.');
      throw classifyDbError(err);
    }
    return user;
  } catch (err) {
    if (err instanceof AuthError || err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

export async function registerUser(pool, input) {
  return createUserAccount(pool, input, 'user');
}

export async function adminCreateUser(pool, input) {
  return createUserAccount(pool, input);
}

export const createUser = adminCreateUser;

export async function authenticate(pool, email, password) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw new AuthError(400, 'invalid_input', 'Email and password are required.');
  }
  const normalized = email.trim().toLowerCase();
  let rows;
  try {
    const [result] = await pool.query(
      'SELECT id, name, email, role, status, created_at, updated_at, last_login_at, password_hash FROM users WHERE email_normalized = ? LIMIT 1',
      [normalized]
    );
    rows = result;
  } catch (err) {
    throw classifyDbError(err);
  }
  const row = rows && rows[0] ? rows[0] : null;
  if (!row) {
    try { await scryptAsync(password, Buffer.alloc(SCRYPT_SALT_BYTES), SCRYPT_KEYLEN, SCRYPT_OPTIONS); } catch (e) { /* ignore */ }
    throw new AuthError(401, 'invalid_credentials', 'Invalid email or password.');
  }
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw new AuthError(401, 'invalid_credentials', 'Invalid email or password.');
  if (row.status !== 'active') throw new AuthError(403, 'account_disabled', 'This account has been disabled.');
  return safeUserFromRow(row);
}

export async function createSession(pool, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  try {
    await pool.query('DELETE FROM user_sessions WHERE expires_at <= ?', [now]);
    await pool.query(
      'INSERT INTO user_sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)',
      [tokenHash, userId, now, expiresAt, now]
    );
    await pool.query('UPDATE users SET last_login_at = ? WHERE id = ?', [now, userId]);
  } catch (err) {
    throw classifyDbError(err);
  }
  return { token, expiresAt: expiresAt.toISOString(), maxAgeSeconds: SESSION_TTL_SECONDS };
}

export async function getSessionUser(pool, req) {
  const token = getSessionToken(req);
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  let rows;
  try {
    await pool.query('DELETE FROM user_sessions WHERE expires_at <= ?', [now]);
    const [result] = await pool.query(
      'SELECT u.id, u.name, u.email, u.role, u.status, u.created_at, u.updated_at, u.last_login_at, s.expires_at ' +
      'FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? LIMIT 1',
      [tokenHash]
    );
    rows = result;
  } catch (err) {
    throw classifyDbError(err);
  }
  const row = rows && rows[0] ? rows[0] : null;
  if (!row) return null;
  const expires = row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at);
  if (Number.isNaN(expires.getTime()) || expires.getTime() <= now.getTime()) {
    try { await pool.query('DELETE FROM user_sessions WHERE token_hash = ?', [tokenHash]); } catch (e) { throw classifyDbError(e); }
    return null;
  }
  if (row.status !== 'active') {
    try { await pool.query('DELETE FROM user_sessions WHERE token_hash = ?', [tokenHash]); } catch (e) { throw classifyDbError(e); }
    return null;
  }
  try {
    await pool.query('UPDATE user_sessions SET last_seen_at = ? WHERE token_hash = ?', [now, tokenHash]);
  } catch (err) {
    throw classifyDbError(err);
  }
  return safeUserFromRow(row);
}

export async function touchSession(pool, token, now = new Date()) {
  if (typeof token !== 'string' || !token) return;
  try {
    await pool.query('UPDATE user_sessions SET last_seen_at = ? WHERE token_hash = ?', [now, hashSessionToken(token)]);
  } catch (err) {
    throw classifyDbError(err);
  }
}

export async function deleteSession(pool, token) {
  if (typeof token !== 'string' || !token) return false;
  try {
    const [result] = await pool.query('DELETE FROM user_sessions WHERE token_hash = ?', [hashSessionToken(token)]);
    return Number(result && result.affectedRows || 0) > 0;
  } catch (err) {
    throw classifyDbError(err);
  }
}

export async function deleteSessionByRequest(pool, req) {
  const token = getSessionToken(req);
  if (!token) return false;
  return deleteSession(pool, token);
}

export async function listUsers(pool) {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role, status, created_at, updated_at, last_login_at FROM users ORDER BY created_at ASC, id ASC'
    );
    return (rows || []).map(safeUserFromRow);
  } catch (err) {
    throw classifyDbError(err);
  }
}

export async function getUserById(pool, userId) {
  if (typeof userId !== 'string' || !userId) return null;
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, role, status, created_at, updated_at, last_login_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    return rows && rows[0] ? safeUserFromRow(rows[0]) : null;
  } catch (err) {
    throw classifyDbError(err);
  }
}

export async function updateUser(pool, targetId, actorId, patch) {
  if (typeof targetId !== 'string' || !targetId) throw new AuthError(404, 'not_found', 'User not found.');
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalidInput('Request body must be a JSON object.');
  const hasName = Object.prototype.hasOwnProperty.call(patch, 'name');
  const hasEmail = Object.prototype.hasOwnProperty.call(patch, 'email');
  const hasRole = Object.prototype.hasOwnProperty.call(patch, 'role');
  const hasStatus = Object.prototype.hasOwnProperty.call(patch, 'status');
  const hasPassword = Object.prototype.hasOwnProperty.call(patch, 'password');

  const nextName = hasName ? validateName(patch.name) : null;
  const nextEmail = hasEmail ? normalizeEmail(patch.email) : null;
  const nextRole = hasRole ? validateRole(patch.role) : null;
  const nextStatus = hasStatus ? validateStatus(patch.status) : null;
  let nextPasswordHash = null;
  if (hasPassword) {
    const password = validatePassword(patch.password);
    nextPasswordHash = await hashPassword(password);
  }

  let conn;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw classifyDbError(err);
  }
  try {
    await conn.beginTransaction();
    let resultUser;
    try {
      const [rows] = await conn.query(
        'SELECT id, name, email, email_normalized, role, status, created_at, updated_at, last_login_at FROM users WHERE id = ? FOR UPDATE',
        [targetId]
      );
      const current = rows && rows[0] ? rows[0] : null;
      if (!current) throw new AuthError(404, 'not_found', 'User not found.');

      const self = actorId === targetId;
      let newName = current.name;
      let newEmail = current.email;
      let newEmailNorm = current.email_normalized;
      let newRole = current.role;
      let newStatus = current.status;

      if (hasName) newName = nextName;
      if (hasEmail) {
        const dupRows = await conn.query('SELECT id FROM users WHERE email_normalized = ? AND id <> ? LIMIT 1', [nextEmail, targetId]);
        if (dupRows[0] && dupRows[0].length > 0) {
          throw new AuthError(409, 'duplicate_email', 'An account with this email already exists.');
        }
        newEmail = nextEmail;
        newEmailNorm = nextEmail;
      }
      if (hasRole) {
        if (self && current.role === 'admin' && nextRole !== 'admin') {
          throw new AuthError(409, 'self_action_forbidden', 'You cannot demote your own administrator account.');
        }
        newRole = nextRole;
      }
      if (hasStatus) {
        if (self && nextStatus !== 'active') {
          throw new AuthError(409, 'self_action_forbidden', 'You cannot disable your own account.');
        }
        newStatus = nextStatus;
      }

      const wasActiveAdmin = current.role === 'admin' && current.status === 'active';
      const willBeActiveAdmin = newRole === 'admin' && newStatus === 'active';
      if (wasActiveAdmin && !willBeActiveAdmin) {
        const [countRows] = await conn.query(
          "SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?",
          [targetId]
        );
        if (Number(countRows && countRows[0] ? countRows[0].c : 0) === 0) {
          throw new AuthError(409, 'last_admin_guard', 'At least one active administrator account is required.');
        }
      }

      const now = new Date();
      if (hasPassword) {
        await conn.query(
          'UPDATE users SET name = ?, email = ?, email_normalized = ?, role = ?, status = ?, password_hash = ?, updated_at = ? WHERE id = ?',
          [newName, newEmail, newEmailNorm, newRole, newStatus, nextPasswordHash, now, targetId]
        );
      } else {
        await conn.query(
          'UPDATE users SET name = ?, email = ?, email_normalized = ?, role = ?, status = ?, updated_at = ? WHERE id = ?',
          [newName, newEmail, newEmailNorm, newRole, newStatus, now, targetId]
        );
      }
      if (newStatus === 'disabled') {
        await conn.query('DELETE FROM user_sessions WHERE user_id = ?', [targetId]);
      }
      await conn.commit();
      resultUser = {
        id: current.id,
        name: newName,
        email: newEmail,
        role: newRole,
        status: newStatus,
        createdAt: isoOrNull(current.created_at),
        updatedAt: now.toISOString(),
        lastLoginAt: isoOrNull(current.last_login_at)
      };
    } catch (err) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
      if (err instanceof AuthError) throw err;
      if (isDuplicateEntry(err)) throw new AuthError(409, 'duplicate_email', 'An account with this email already exists.');
      throw err;
    }
    return getUserById(pool, targetId) || resultUser;
  } catch (err) {
    if (err instanceof AuthError || err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

export async function resetUserPassword(pool, targetId, newPassword) {
  if (typeof targetId !== 'string' || !targetId) throw new AuthError(404, 'not_found', 'User not found.');
  validatePassword(newPassword);
  const passwordHash = await hashPassword(newPassword);
  try {
    const now = new Date();
    const [result] = await pool.query('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [passwordHash, now, targetId]);
    if (!result || Number(result.affectedRows || 0) === 0) throw new AuthError(404, 'not_found', 'User not found.');
    return getUserById(pool, targetId);
  } catch (err) {
    if (err instanceof AuthError || err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  }
}

export async function deleteUser(pool, targetId, actorId) {
  if (typeof targetId !== 'string' || !targetId) throw new AuthError(404, 'not_found', 'User not found.');
  let conn;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw classifyDbError(err);
  }
  try {
    await conn.beginTransaction();
    let target;
    try {
      const [rows] = await conn.query(
        'SELECT id, name, email, role, status, created_at, updated_at, last_login_at FROM users WHERE id = ? FOR UPDATE',
        [targetId]
      );
      const row = rows && rows[0] ? rows[0] : null;
      if (!row) throw new AuthError(404, 'not_found', 'User not found.');
      if (actorId === targetId) {
        throw new AuthError(409, 'self_delete_forbidden', 'You cannot delete your own account.');
      }
      if (row.role === 'admin' && row.status === 'active') {
        const [countRows] = await conn.query(
          "SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?",
          [targetId]
        );
        if (Number(countRows && countRows[0] ? countRows[0].c : 0) === 0) {
          throw new AuthError(409, 'last_admin_guard', 'At least one active administrator account is required.');
        }
      }
      await conn.query('DELETE FROM transactions WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM statements WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM custom_categories WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM rules WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM user_settings WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM user_sessions WHERE user_id = ?', [targetId]);
      await conn.query('DELETE FROM users WHERE id = ?', [targetId]);
      await conn.commit();
      target = safeUserFromRow(row);
    } catch (err) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
      if (err instanceof AuthError) throw err;
      throw err;
    }
    return target;
  } catch (err) {
    if (err instanceof AuthError || err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}
