/* FinLens — MySQL persistence layer (mysql2/promise pool, schema, transactional state storage). */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const storage = require(path.join(__dirname, '..', 'js', 'storage.js'));

export const SCHEMA_VERSION = 1;
export const WRITE_LOCK_NAME = 'finlens_state_write';
export const WRITE_LOCK_TIMEOUT_SECONDS = 10;
export const STATE_TABLES = ['transactions', 'statements', 'custom_categories', 'rules', 'settings', 'meta'];

export class FinLensDbError extends Error {
  constructor(message, code, cause) {
    super(message);
    this.name = 'FinLensDbError';
    this.code = code || 'db_error';
    if (cause) this.cause = cause;
  }
}

export function isFinLensDbError(err) {
  return err instanceof FinLensDbError;
}

function normalizeMessage(message) {
  return String(message === undefined || message === null ? '' : message).replace(/\s+/g, ' ').trim();
}

const UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH',
  'PROTOCOL_CONNECTION_LOST', 'PROTOCOL_SEQUENCE_TIMEOUT', 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR',
  'PROTOCOL_ENQUEUE_AFTER_QUIT', 'ER_CON_COUNT_ERROR', 'ER_SERVER_SHUTDOWN', 'ER_ACCESS_DENIED_ERROR',
  'ER_HOST_NOT_PRIVILEGED', 'ER_HOST_IS_BLOCKED', 'ER_BAD_DB_ERROR', 'HANDSHAKE_SSL_ERROR', 'DEPTH_ZERO_SELF_SIGNED_CERT'
]);

export function classifyDbError(err) {
  if (err instanceof FinLensDbError) return err;
  const code = err && err.code ? String(err.code) : '';
  const raw = err && err.message ? String(err.message) : String(err || 'Unknown database error');
  const lower = raw.toLowerCase();
  if (code === 'ER_LOCK_WAIT_TIMEOUT' || code === 'ER_LOCK_DEADLOCK' || lower.includes('deadlock')) {
    return new FinLensDbError('Database operation could not complete because of a lock conflict: ' + normalizeMessage(raw), 'db_error', err);
  }
  if (UNAVAILABLE_CODES.has(code) || lower.includes('pool is closed') || lower.includes('connect econnrefused') || lower.includes('connection is in closed state')) {
    return new FinLensDbError('Database is unavailable. Make sure the local MySQL instance is running (start it with "npm start" or "npm run db:start").', 'db_unavailable', err);
  }
  const suffix = code ? ' (' + code + ')' : '';
  return new FinLensDbError('Database operation failed' + suffix + ': ' + normalizeMessage(raw), 'db_error', err);
}

function invalidState(message) {
  return new FinLensDbError(normalizeMessage(message || 'State is invalid.'), 'invalid_state');
}

export function createPool(dbConfig) {
  if (!dbConfig || typeof dbConfig !== 'object') throw new Error('createPool requires a dbConfig object.');
  const database = dbConfig.name || dbConfig.database;
  if (!database || !/^[A-Za-z0-9_]{1,64}$/.test(String(database))) {
    throw new Error('Invalid or missing database name in dbConfig.');
  }
  return mysql.createPool({
    host: dbConfig.host || '127.0.0.1',
    port: Number(dbConfig.port || 3307),
    user: dbConfig.user || 'finlens',
    password: dbConfig.password === undefined ? '' : String(dbConfig.password),
    database,
    waitForConnections: true,
    connectionLimit: 8,
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z',
    multipleStatements: false,
    connectTimeout: 5000,
    enableKeepAlive: true
  });
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS meta (
    k VARCHAR(64) NOT NULL,
    v VARCHAR(255) NULL,
    PRIMARY KEY (k)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(40) NOT NULL,
    name VARCHAR(120) NOT NULL DEFAULT '',
    email VARCHAR(191) NOT NULL,
    email_normalized VARCHAR(191) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    last_login_at DATETIME(3) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_email_normalized (email_normalized)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash CHAR(64) NOT NULL,
    user_id VARCHAR(40) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    last_seen_at DATETIME(3) NULL,
    PRIMARY KEY (token_hash),
    KEY idx_user_sessions_user_expires (user_id, expires_at),
    CONSTRAINT fk_user_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id VARCHAR(40) NOT NULL,
    theme VARCHAR(10) NOT NULL DEFAULT 'system',
    date_order VARCHAR(3) NOT NULL DEFAULT 'DMY',
    active_month CHAR(7) NULL,
    account_label VARCHAR(120) NOT NULL DEFAULT '',
    selected_months JSON NULL,
    sidebar_mode VARCHAR(12) NOT NULL DEFAULT 'expanded',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_settings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS settings (
    id TINYINT NOT NULL,
    theme VARCHAR(10) NOT NULL DEFAULT 'system',
    date_order VARCHAR(3) NOT NULL DEFAULT 'DMY',
    active_month CHAR(7) NULL,
    account_label VARCHAR(120) NOT NULL DEFAULT '',
    selected_months JSON NULL,
    sidebar_mode VARCHAR(12) NOT NULL DEFAULT 'expanded',
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS statements (
    id VARCHAR(64) NOT NULL,
    user_id VARCHAR(40) NULL,
    file_name VARCHAR(512) NOT NULL DEFAULT '',
    format VARCHAR(16) NOT NULL DEFAULT '',
    file_size BIGINT NOT NULL DEFAULT 0,
    imported_at VARCHAR(40) NULL,
    parser VARCHAR(96) NULL,
    is_sample TINYINT(1) NOT NULL DEFAULT 0,
    report_month CHAR(7) NOT NULL,
    meta JSON NOT NULL,
    extraction JSON NULL,
    sort_order INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_statements_report_month (report_month),
    KEY idx_statements_sort_order (sort_order),
    KEY idx_statements_user (user_id, sort_order)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id VARCHAR(64) NOT NULL,
    user_id VARCHAR(40) NULL,
    statement_id VARCHAR(64) NOT NULL,
    month_key CHAR(7) NULL,
    date CHAR(10) NOT NULL,
    date_raw VARCHAR(64) NULL,
    description TEXT NOT NULL,
    debit_paise BIGINT NOT NULL DEFAULT 0,
    credit_paise BIGINT NOT NULL DEFAULT 0,
    balance_paise BIGINT NULL,
    balance_raw VARCHAR(64) NULL,
    reference VARCHAR(191) NULL,
    raw JSON NULL,
    category_id VARCHAR(64) NULL,
    category_source VARCHAR(16) NULL,
    category_confidence VARCHAR(16) NULL,
    category_reason TEXT NULL,
    suggested_category_id VARCHAR(64) NULL,
    clarification_type VARCHAR(32) NULL,
    status VARCHAR(20) NULL,
    source VARCHAR(16) NULL,
    categorized_at VARCHAR(40) NULL,
    duplicate_suspect TINYINT(1) NOT NULL DEFAULT 0,
    duplicate_of VARCHAR(64) NULL,
    is_sample TINYINT(1) NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0,
    balance_for VARCHAR(32) NULL,
    PRIMARY KEY (id),
    KEY idx_transactions_statement_sort (statement_id, sort_order),
    KEY idx_transactions_month_key (month_key),
    KEY idx_transactions_category_id (category_id),
    KEY idx_transactions_user (user_id, sort_order),
    CONSTRAINT fk_transactions_statement FOREIGN KEY (statement_id) REFERENCES statements (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS custom_categories (
    id VARCHAR(64) NOT NULL,
    user_id VARCHAR(40) NULL,
    name VARCHAR(80) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    color CHAR(7) NOT NULL,
    sort_order INT NULL,
    description TEXT NULL,
    created_at VARCHAR(40) NULL,
    sort_index INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_custom_categories_sort_index (sort_index),
    KEY idx_custom_categories_user (user_id, sort_index)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS rules (
    id VARCHAR(64) NOT NULL,
    user_id VARCHAR(40) NULL,
    pattern VARCHAR(255) NOT NULL,
    match_type VARCHAR(16) NOT NULL,
    direction VARCHAR(8) NOT NULL,
    category_id VARCHAR(64) NOT NULL,
    created_at VARCHAR(40) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    sort_index INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    KEY idx_rules_sort_index (sort_index),
    KEY idx_rules_user (user_id, sort_index)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

const ADDITIVE_SETTINGS_COLUMNS = [
  { name: 'selected_months', ddl: 'ALTER TABLE settings ADD COLUMN selected_months JSON NULL' },
  { name: 'sidebar_mode', ddl: "ALTER TABLE settings ADD COLUMN sidebar_mode VARCHAR(12) NOT NULL DEFAULT 'expanded'" }
];

const ADDITIVE_STATE_COLUMNS = [
  {
    table: 'statements',
    column: 'user_id',
    columnDdl: 'ALTER TABLE statements ADD COLUMN user_id VARCHAR(40) NULL',
    indexName: 'idx_statements_user',
    indexDdl: 'ALTER TABLE statements ADD INDEX idx_statements_user (user_id, sort_order)'
  },
  {
    table: 'transactions',
    column: 'user_id',
    columnDdl: 'ALTER TABLE transactions ADD COLUMN user_id VARCHAR(40) NULL',
    indexName: 'idx_transactions_user',
    indexDdl: 'ALTER TABLE transactions ADD INDEX idx_transactions_user (user_id, sort_order)'
  },
  {
    table: 'custom_categories',
    column: 'user_id',
    columnDdl: 'ALTER TABLE custom_categories ADD COLUMN user_id VARCHAR(40) NULL',
    indexName: 'idx_custom_categories_user',
    indexDdl: 'ALTER TABLE custom_categories ADD INDEX idx_custom_categories_user (user_id, sort_index)'
  },
  {
    table: 'rules',
    column: 'user_id',
    columnDdl: 'ALTER TABLE rules ADD COLUMN user_id VARCHAR(40) NULL',
    indexName: 'idx_rules_user',
    indexDdl: 'ALTER TABLE rules ADD INDEX idx_rules_user (user_id, sort_index)'
  }
];

async function tableColumnSet(conn, table) {
  const [rows] = await conn.query(
    'SELECT COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table]
  );
  return new Set((rows || []).map((row) => String(row.columnName || row.COLUMN_NAME || row.column_name || '').toLowerCase()));
}

async function tableIndexSet(conn, table) {
  const [rows] = await conn.query(
    'SELECT DISTINCT INDEX_NAME AS indexName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table]
  );
  return new Set((rows || []).map((row) => String(row.indexName || row.INDEX_NAME || row.index_name || '').toLowerCase()));
}

export async function ensureSchema(pool) {
  let conn;
  try {
    conn = await pool.getConnection();
    for (const sql of DDL) await conn.query(sql);
    const existingSettingsColumns = await tableColumnSet(conn, 'settings');
    for (const column of ADDITIVE_SETTINGS_COLUMNS) {
      if (!existingSettingsColumns.has(column.name)) {
        await conn.query(column.ddl);
        existingSettingsColumns.add(column.name);
      }
    }
    for (const table of ['statements', 'transactions', 'custom_categories', 'rules']) {
      const columns = await tableColumnSet(conn, table);
      const spec = ADDITIVE_STATE_COLUMNS.find((item) => item.table === table);
      if (!spec) continue;
      if (!columns.has(spec.column)) {
        await conn.query(spec.columnDdl);
        columns.add(spec.column);
      }
      const indexes = await tableIndexSet(conn, table);
      if (!indexes.has(spec.indexName.toLowerCase())) {
        await conn.query(spec.indexDdl);
      }
    }
    await conn.query(
      "INSERT INTO meta (k, v) VALUES ('schema_version', ?) ON DUPLICATE KEY UPDATE v = ?",
      [String(SCHEMA_VERSION), String(SCHEMA_VERSION)]
    );
  } catch (err) {
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

function parseJsonColumn(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (e) { return value; }
  }
  if (Buffer.isBuffer(value)) {
    try { return JSON.parse(value.toString('utf8')); } catch (e) { return value.toString('utf8'); }
  }
  return value;
}

function toJsonParam(value) {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

function boolToInt(v) { return v ? 1 : 0; }

function numOrZero(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function stateIsEmpty(state) {
  const s = state && state.settings ? state.settings : {};
  const noData = (!state || !state.statements || state.statements.length === 0) &&
    (!state || !state.customCategories || state.customCategories.length === 0) &&
    (!state || !state.rules || state.rules.length === 0);
  const defaultSettings = s.theme === 'system' && s.dateOrder === 'DMY' &&
    (s.activeMonth === null || s.activeMonth === undefined) &&
    (!s.accountLabel || s.accountLabel === '') &&
    (s.selectedMonths === undefined || (Array.isArray(s.selectedMonths) && s.selectedMonths.length === 0)) &&
    (s.sidebarMode === undefined || s.sidebarMode === 'expanded');
  return noData && defaultSettings;
}

export function computeBytes(state) {
  return Buffer.byteLength(JSON.stringify(state), 'utf8');
}

class StoreReader {
  constructor(pool, userId) {
    this.pool = pool;
    this.userId = userId;
  }

  async read() {
    let statementRows, transactionRows, categoryRows, ruleRows, settingsRows;
    try {
      const [st] = await this.pool.query(
        'SELECT id, file_name, format, file_size, imported_at, parser, is_sample, report_month, meta, extraction, sort_order FROM statements WHERE user_id = ? ORDER BY sort_order ASC, id ASC',
        [this.userId]
      );
      statementRows = st;
      const [tx] = await this.pool.query(
        'SELECT id, statement_id, month_key, date, date_raw, description, debit_paise, credit_paise, balance_paise, balance_raw, reference, raw, category_id, category_source, category_confidence, category_reason, suggested_category_id, clarification_type, status, source, categorized_at, duplicate_suspect, duplicate_of, is_sample, sort_order, balance_for FROM transactions WHERE user_id = ? ORDER BY sort_order ASC, id ASC',
        [this.userId]
      );
      transactionRows = tx;
      const [cc] = await this.pool.query(
        'SELECT id, name, kind, color, sort_order, description, created_at, sort_index FROM custom_categories WHERE user_id = ? ORDER BY sort_index ASC, id ASC',
        [this.userId]
      );
      categoryRows = cc;
      const [rl] = await this.pool.query(
        'SELECT id, pattern, match_type, direction, category_id, created_at, enabled, sort_index FROM rules WHERE user_id = ? ORDER BY sort_index ASC, id ASC',
        [this.userId]
      );
      ruleRows = rl;
      const [se] = await this.pool.query(
        'SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode, updated_at FROM user_settings WHERE user_id = ? LIMIT 1',
        [this.userId]
      );
      settingsRows = se;
    } catch (err) {
      throw classifyDbError(err);
    }

    const transactionsByStatement = new Map();
    for (const row of transactionRows) {
      const txn = {
        id: row.id,
        statementId: row.statement_id,
        monthKey: row.month_key,
        date: row.date,
        dateRaw: row.date_raw,
        description: row.description,
        debitPaise: Number(row.debit_paise),
        creditPaise: Number(row.credit_paise),
        balancePaise: row.balance_paise === null || row.balance_paise === undefined ? null : Number(row.balance_paise),
        balanceRaw: row.balance_raw,
        reference: row.reference,
        raw: parseJsonColumn(row.raw),
        categoryId: row.category_id,
        categorySource: row.category_source,
        categoryConfidence: row.category_confidence,
        categoryReason: row.category_reason,
        suggestedCategoryId: row.suggested_category_id,
        clarificationType: row.clarification_type,
        status: row.status,
        source: row.source,
        categorizedAt: row.categorized_at,
        duplicateSuspect: !!row.duplicate_suspect,
        duplicateOf: row.duplicate_of,
        isSample: !!row.is_sample,
        balanceFor: row.balance_for
      };
      if (!transactionsByStatement.has(row.statement_id)) transactionsByStatement.set(row.statement_id, []);
      transactionsByStatement.get(row.statement_id).push(txn);
    }

    const statements = statementRows.map((row) => ({
      id: row.id,
      fileName: row.file_name,
      format: row.format,
      fileSize: Number(row.file_size),
      importedAt: row.imported_at,
      parser: row.parser,
      isSample: !!row.is_sample,
      meta: parseJsonColumn(row.meta),
      transactions: transactionsByStatement.get(row.id) || [],
      extraction: parseJsonColumn(row.extraction)
    }));

    const customCategories = categoryRows.map((row) => {
      const cat = {
        id: row.id,
        name: row.name,
        kind: row.kind,
        color: row.color,
        order: row.sort_order === null || row.sort_order === undefined ? null : Number(row.sort_order),
        builtin: false,
        description: row.description
      };
      if (row.created_at !== null && row.created_at !== undefined) cat.createdAt = row.created_at;
      return cat;
    });

    const rules = ruleRows.map((row) => ({
      id: row.id,
      pattern: row.pattern,
      match: row.match_type,
      direction: row.direction,
      categoryId: row.category_id,
      createdAt: row.created_at,
      enabled: !!row.enabled
    }));

    const settingsRow = settingsRows[0] || null;
    const selectedMonthsValue = settingsRow ? parseJsonColumn(settingsRow.selected_months) : null;
    const selectedMonths = Array.isArray(selectedMonthsValue)
      ? selectedMonthsValue.filter((m) => typeof m === 'string')
      : [];
    const sidebarMode = settingsRow && settingsRow.sidebar_mode === 'compact' ? 'compact' : 'expanded';
    const settings = settingsRow ? {
      theme: settingsRow.theme,
      dateOrder: settingsRow.date_order,
      activeMonth: settingsRow.active_month === undefined ? null : settingsRow.active_month,
      accountLabel: settingsRow.account_label === undefined || settingsRow.account_label === null ? '' : settingsRow.account_label,
      selectedMonths,
      sidebarMode
    } : { theme: 'system', dateOrder: 'DMY', activeMonth: null, accountLabel: '', selectedMonths: [], sidebarMode: 'expanded' };

    const state = {
      schemaVersion: SCHEMA_VERSION,
      statements,
      customCategories,
      rules,
      settings
    };
    const empty = stateIsEmpty(state);
    let updatedAt = null;
    if (settingsRow && settingsRow.updated_at) {
      const d = settingsRow.updated_at instanceof Date ? settingsRow.updated_at : new Date(settingsRow.updated_at);
      if (!Number.isNaN(d.getTime())) updatedAt = d.toISOString();
    }
    // For a never-written/reset database there is no stored timestamp; report the read time so the
    // storage metadata always carries a valid ISO timestamp as promised by the API contract.
    if (updatedAt === null) updatedAt = new Date().toISOString();
    return { state, empty, bytes: computeBytes(state), updatedAt };
  }
}

function requireUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new FinLensDbError('A user id is required for state operations.', 'invalid_input');
  }
  return userId;
}

export async function readState(pool, userId) {
  return new StoreReader(pool, requireUserId(userId)).read();
}

const STATEMENT_COLUMNS = [
  'id', 'user_id', 'file_name', 'format', 'file_size', 'imported_at', 'parser', 'is_sample',
  'report_month', 'meta', 'extraction', 'sort_order'
];

const TRANSACTION_COLUMNS = [
  'id', 'user_id', 'statement_id', 'month_key', 'date', 'date_raw', 'description',
  'debit_paise', 'credit_paise', 'balance_paise', 'balance_raw', 'reference', 'raw',
  'category_id', 'category_source', 'category_confidence', 'category_reason',
  'suggested_category_id', 'clarification_type', 'status', 'source', 'categorized_at',
  'duplicate_suspect', 'duplicate_of', 'is_sample', 'sort_order', 'balance_for'
];

const CATEGORY_COLUMNS = ['id', 'user_id', 'name', 'kind', 'color', 'sort_order', 'description', 'created_at', 'sort_index'];
const RULE_COLUMNS = ['id', 'user_id', 'pattern', 'match_type', 'direction', 'category_id', 'created_at', 'enabled', 'sort_index'];

function chunked(rows, size) {
  const out = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

async function bulkInsert(conn, table, columns, rows, chunkSize = 200) {
  if (!rows.length) return [];
  const colSql = columns.join(', ');
  const rowPlaceholder = '(' + columns.map(() => '?').join(', ') + ')';
  for (const chunk of chunked(rows, chunkSize)) {
    const sql = 'INSERT INTO ' + table + ' (' + colSql + ') VALUES ' + chunk.map(() => rowPlaceholder).join(', ');
    const params = [];
    for (const row of chunk) for (const v of row) params.push(v);
    await conn.query(sql, params);
  }
  return [];
}

function buildStatementRows(state, userId) {
  const rows = [];
  const txnRowsByStatement = new Map();
  state.statements.forEach((s, statementIndex) => {
    const meta = s.meta === undefined ? null : s.meta;
    const extraction = s.extraction === undefined ? null : s.extraction;
    rows.push([
      String(s.id),
      userId,
      s.fileName === undefined || s.fileName === null ? '' : String(s.fileName),
      s.format === undefined || s.format === null ? '' : String(s.format),
      s.fileSize === undefined || s.fileSize === null ? 0 : Number(s.fileSize),
      s.importedAt === undefined || s.importedAt === null ? null : String(s.importedAt),
      s.parser === undefined || s.parser === null ? null : String(s.parser),
      boolToInt(s.isSample),
      String(meta && meta.reportMonth ? meta.reportMonth : ''),
      meta === null ? null : JSON.stringify(meta),
      extraction === null ? null : JSON.stringify(extraction),
      statementIndex
    ]);
    const txns = Array.isArray(s.transactions) ? s.transactions : [];
    const txnRows = txns.map((t, txnIndex) => [
      String(t.id),
      userId,
      String(s.id),
      t.monthKey === undefined || t.monthKey === null ? null : String(t.monthKey),
      String(t.date),
      t.dateRaw === undefined || t.dateRaw === null ? null : String(t.dateRaw),
      String(t.description),
      numOrZero(t.debitPaise),
      numOrZero(t.creditPaise),
      t.balancePaise === undefined || t.balancePaise === null ? null : Number(t.balancePaise),
      t.balanceRaw === undefined || t.balanceRaw === null ? null : (typeof t.balanceRaw === 'string' ? t.balanceRaw : String(t.balanceRaw)),
      t.reference === undefined || t.reference === null ? null : String(t.reference),
      t.raw === undefined || t.raw === null ? null : JSON.stringify(t.raw),
      t.categoryId === undefined ? null : t.categoryId,
      t.categorySource === undefined ? null : t.categorySource,
      t.categoryConfidence === undefined ? null : t.categoryConfidence,
      t.categoryReason === undefined ? null : t.categoryReason,
      t.suggestedCategoryId === undefined ? null : t.suggestedCategoryId,
      t.clarificationType === undefined ? null : t.clarificationType,
      t.status === undefined ? null : t.status,
      t.source === undefined ? null : t.source,
      t.categorizedAt === undefined ? null : t.categorizedAt,
      boolToInt(t.duplicateSuspect),
      t.duplicateOf === undefined ? null : t.duplicateOf,
      boolToInt(t.isSample),
      txnIndex,
      t.balanceFor === undefined || t.balanceFor === null ? null : String(t.balanceFor)
    ]);
    txnRowsByStatement.set(String(s.id), txnRows);
  });
  const allTxnRows = [];
  for (const rowsForStatement of txnRowsByStatement.values()) {
    for (const r of rowsForStatement) allTxnRows.push(r);
  }
  return { statementRows: rows, transactionRows: allTxnRows };
}

function buildCategoryRows(state, userId) {
  return state.customCategories.map((c, index) => [
    String(c.id),
    userId,
    String(c.name),
    String(c.kind),
    String(c.color),
    c.order === undefined || c.order === null ? null : Number(c.order),
    c.description === undefined ? null : c.description,
    c.createdAt === undefined || c.createdAt === null ? null : String(c.createdAt),
    index
  ]);
}

function buildRuleRows(state, userId) {
  return state.rules.map((r, index) => [
    String(r.id),
    userId,
    String(r.pattern),
    String(r.match),
    String(r.direction),
    String(r.categoryId),
    r.createdAt === undefined || r.createdAt === null ? null : String(r.createdAt),
    boolToInt(r.enabled === undefined ? true : r.enabled),
    index
  ]);
}

export async function replaceState(pool, userId, state) {
  const uid = requireUserId(userId);
  const valid = storage.validateState(state);
  if (!valid || !valid.ok) throw invalidState(valid && valid.error ? valid.error : 'State is invalid.');
  const bytes = computeBytes(state);
  const now = new Date();
  const updatedAt = now.toISOString();
  const { statementRows, transactionRows } = buildStatementRows(state, uid);
  const categoryRows = buildCategoryRows(state, uid);
  const ruleRows = buildRuleRows(state, uid);

  let conn;
  let lockAcquired = false;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw classifyDbError(err);
  }
  try {
    let lockRes;
    try {
      const [rows] = await conn.query('SELECT GET_LOCK(?, ?) AS acquired', [WRITE_LOCK_NAME, WRITE_LOCK_TIMEOUT_SECONDS]);
      lockRes = rows && rows[0] ? rows[0].acquired : null;
    } catch (err) {
      throw classifyDbError(err);
    }
    if (lockRes === 0 || lockRes === '0') {
      throw new FinLensDbError('The database is busy saving another change. Please retry in a moment.', 'db_busy');
    }
    if (lockRes !== 1 && lockRes !== '1') {
      throw new FinLensDbError('Could not acquire the database state write lock.', 'db_busy');
    }
    lockAcquired = true;

    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM transactions WHERE user_id = ?', [uid]);
      await conn.query('DELETE FROM statements WHERE user_id = ?', [uid]);
      await conn.query('DELETE FROM custom_categories WHERE user_id = ?', [uid]);
      await conn.query('DELETE FROM rules WHERE user_id = ?', [uid]);
      const s = state.settings || {};
      const selectedMonths = Array.isArray(s.selectedMonths) ? s.selectedMonths : [];
      const sidebarMode = s.sidebarMode === 'compact' ? 'compact' : 'expanded';
      const activeMonth = s.activeMonth === undefined ? null : s.activeMonth;
      const accountLabel = s.accountLabel || '';
      await conn.query(
        'INSERT INTO user_settings (user_id, theme, date_order, active_month, account_label, selected_months, sidebar_mode, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
        'ON DUPLICATE KEY UPDATE theme = ?, date_order = ?, active_month = ?, account_label = ?, selected_months = ?, sidebar_mode = ?, updated_at = ?',
        [
          uid, s.theme, s.dateOrder, activeMonth, accountLabel, JSON.stringify(selectedMonths), sidebarMode, now,
          s.theme, s.dateOrder, activeMonth, accountLabel, JSON.stringify(selectedMonths), sidebarMode, now
        ]
      );
      await bulkInsert(conn, 'statements', STATEMENT_COLUMNS, statementRows);
      await bulkInsert(conn, 'transactions', TRANSACTION_COLUMNS, transactionRows);
      await bulkInsert(conn, 'custom_categories', CATEGORY_COLUMNS, categoryRows);
      await bulkInsert(conn, 'rules', RULE_COLUMNS, ruleRows);
      await conn.commit();
    } catch (err) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
      throw classifyDbError(err);
    }
    return { bytes, updatedAt };
  } finally {
    if (lockAcquired) {
      try { await conn.query('SELECT RELEASE_LOCK(?)', [WRITE_LOCK_NAME]); } catch (e) { /* ignore */ }
    }
    try { conn.release(); } catch (e) { /* ignore */ }
  }
}

export async function resetState(pool, userId) {
  const uid = requireUserId(userId);
  const state = storage.defaultState();
  const result = await replaceState(pool, uid, state);
  return { state, bytes: result.bytes, updatedAt: result.updatedAt };
}

export const TEST_DATABASES = ['finlens_test', 'finlens_e2e'];

export async function resetAllData(pool) {
  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SELECT DATABASE() AS dbName');
    const dbName = rows && rows[0] ? String(rows[0].dbName || '') : '';
    if (TEST_DATABASES.indexOf(dbName) === -1) {
      throw new FinLensDbError('resetAllData is only allowed on test databases (finlens_test / finlens_e2e).', 'reset_forbidden');
    }
    await conn.beginTransaction();
    await conn.query('DELETE FROM transactions');
    await conn.query('DELETE FROM statements');
    await conn.query('DELETE FROM custom_categories');
    await conn.query('DELETE FROM rules');
    await conn.query('DELETE FROM user_settings');
    await conn.query('DELETE FROM user_sessions');
    await conn.query('DELETE FROM users');
    await conn.query('DELETE FROM settings');
    await conn.commit();
    return { ok: true, database: dbName };
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (e) { /* ignore */ } }
    if (err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

export async function ping(pool) {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.query('SELECT 1 AS ok');
    return true;
  } catch (err) {
    throw classifyDbError(err);
  } finally {
    if (conn) { try { conn.release(); } catch (e) { /* ignore */ } }
  }
}

export async function dbInfo(pool) {
  try {
    const [rows] = await pool.query('SELECT VERSION() AS serverVersion, DATABASE() AS dbName');
    const row = rows && rows[0] ? rows[0] : {};
    return { serverVersion: row.serverVersion || null, database: row.dbName || null };
  } catch (err) {
    throw classifyDbError(err);
  }
}

export { storage as storageHelpers };
