/* FinLens — real MySQL backend API/persistence tests (npm run test:db).
 * Uses the managed local MySQL instance on 127.0.0.1:3307 and database finlens_test.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');
const RESULTS_DIR = path.join(ROOT, 'test-results');
const SUMMARY_PATH = path.join(RESULTS_DIR, 'db-summary.json');
const REPORT_DIR = path.join(RESULTS_DIR, 'db');
const REPORT_PATH = path.join(REPORT_DIR, 'report.json');

process.env.FINLENS_DB_NAME = 'finlens_test';
process.env.FINLENS_HTTP_PORT = '0';

const require = createRequire(import.meta.url);
const storage = require(path.join(ROOT, 'js', 'storage.js'));
const demo = require(path.join(ROOT, 'js', 'demo.js'));
const categoryEngine = require(path.join(ROOT, 'js', 'categorization', 'categoryEngine.js'));

const admin = await import('../../server/admin.mjs');
const configMod = await import('../../server/config.mjs');
const db = await import('../../server/db.mjs');
const appMod = await import('../../server/app.mjs');
const authMod = await import('../../server/auth.mjs');
const cryptoMod = await import('node:crypto');

const ctx = {
  cfg: null,
  dbConfig: null,
  adminPool: null,
  app: null,
  user: null,
  userCookie: '',
  adminUser: null,
  adminCookie: ''
};

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function parseJsonColumn(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') { try { return JSON.parse(value); } catch (e) { return value; } }
  return value;
}

async function sql(query, params = []) {
  const [rows] = await ctx.adminPool.query(query, params);
  return rows;
}

async function api(method, apiPath, opts = {}) {
  const init = { method };
  const headers = Object.assign({}, opts.headers || {});
  if (opts.cookie) headers.Cookie = opts.cookie;
  else if (opts.auth !== false && ctx.userCookie) headers.Cookie = ctx.userCookie;
  if (Object.keys(headers).length > 0) init.headers = headers;
  if (opts.body !== undefined) init.body = opts.body;
  const res = await fetch(ctx.app.url + apiPath, init);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
  return { status: res.status, headers: res.headers, text, json };
}

function setCookiesFrom(res) {
  if (res.headers && typeof res.headers.getSetCookie === 'function') {
    const list = res.headers.getSetCookie();
    if (Array.isArray(list) && list.length) return list;
  }
  const single = res.headers && typeof res.headers.get === 'function' ? res.headers.get('set-cookie') : null;
  return single ? [single] : [];
}

function sessionTokenFrom(res) {
  const cookies = setCookiesFrom(res);
  for (const c of cookies) {
    const first = String(c).split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0 && first.slice(0, eq).trim() === 'finlens_session') return first.slice(eq + 1).trim();
  }
  return null;
}

function sessionCookieFrom(res) {
  const token = sessionTokenFrom(res);
  return token ? 'finlens_session=' + token : '';
}

function jsonPostHeaders(cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  return headers;
}

async function registerViaApi(email, options = {}) {
  const password = options.password || 'TestPass123!';
  const name = options.name === undefined ? 'DB Test User' : options.name;
  const res = await api('POST', '/api/auth/register', {
    auth: false,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  });
  return { res, cookie: sessionCookieFrom(res), token: sessionTokenFrom(res), user: res.json && res.json.user };
}

async function setupAdminViaApi(email, options = {}) {
  const password = options.password || 'AdminPass123!';
  const name = options.name === undefined ? 'DB Admin' : options.name;
  const res = await api('POST', '/api/auth/setup-admin', {
    auth: false,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  });
  return { res, cookie: sessionCookieFrom(res), token: sessionTokenFrom(res), user: res.json && res.json.user };
}

async function loginViaApi(email, password) {
  const res = await api('POST', '/api/auth/login', {
    auth: false,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return { res, cookie: sessionCookieFrom(res), token: sessionTokenFrom(res), user: res.json && res.json.user };
}

async function resetAllAndClear() {
  await db.resetAllData(ctx.adminPool);
  ctx.user = null;
  ctx.userCookie = '';
  ctx.adminUser = null;
  ctx.adminCookie = '';
}

async function createRegularTestUser() {
  const reg = await registerViaApi('db-user@example.test', { name: 'DB Test User', password: 'TestPass123!' });
  assert.equal(reg.res.status, 200, 'register regular user: ' + reg.res.text);
  assert.ok(reg.cookie, 'register returns session cookie');
  ctx.user = reg.user;
  ctx.userCookie = reg.cookie;
  return reg;
}

async function insertLegacyStateFixture() {
  const meta = JSON.stringify({ reportMonth: '2025-10', periodFrom: '2025-10-01', periodTo: '2025-10-31', bankName: 'Legacy Bank', accountLabel: 'Legacy Account', openingBalancePaise: 100000, closingBalancePaise: 50000 });
  await sql(
    "INSERT INTO statements (id, user_id, file_name, format, file_size, imported_at, parser, is_sample, report_month, meta, extraction, sort_order) VALUES ('st_legacy_2025_10', NULL, 'legacy-oct-2025.pdf', 'pdf', 4321, '2026-01-01T00:00:00.000Z', 'pdf/legacy', 0, '2025-10', ?, NULL, 0)",
    [meta]
  );
  await sql(
    "INSERT INTO transactions (id, user_id, statement_id, month_key, date, date_raw, description, debit_paise, credit_paise, balance_paise, balance_raw, reference, raw, category_id, category_source, category_confidence, category_reason, suggested_category_id, clarification_type, status, source, categorized_at, duplicate_suspect, duplicate_of, is_sample, sort_order, balance_for) VALUES ('txn_legacy_2025_10_001', NULL, 'st_legacy_2025_10', '2025-10', '2025-10-05', '05/10/2025', 'Legacy Rent Payment', 50000, 0, 50000, '500.00', 'LEG-1', '{}', 'rent', 'rule', 'high', 'legacy rule', NULL, NULL, 'categorized', 'rule', '2026-01-01T00:00:00.000Z', 0, NULL, 0, 0, 'pdf-col')"
  );
  await sql(
    "INSERT INTO transactions (id, user_id, statement_id, month_key, date, date_raw, description, debit_paise, credit_paise, balance_paise, balance_raw, reference, raw, category_id, category_source, category_confidence, category_reason, suggested_category_id, clarification_type, status, source, categorized_at, duplicate_suspect, duplicate_of, is_sample, sort_order, balance_for) VALUES ('txn_legacy_2025_10_002', NULL, 'st_legacy_2025_10', '2025-10', '2025-10-10', '10/10/2025', 'Legacy Salary Credit', 0, 100000, 150000, '1500.00', 'LEG-2', '{}', 'income', NULL, NULL, NULL, NULL, NULL, 'categorized', 'user', '2026-01-01T00:00:00.000Z', 0, NULL, 0, 1, 'pdf-col')"
  );
  await sql(
    "INSERT INTO custom_categories (id, user_id, name, kind, color, sort_order, description, created_at, sort_index) VALUES ('cat_legacy_fitness', NULL, 'Legacy Fitness', 'expense', '#0ea5e9', 205, 'Legacy category', '2026-01-01T00:00:00.000Z', 0)"
  );
  await sql(
    "INSERT INTO rules (id, user_id, pattern, match_type, direction, category_id, created_at, enabled, sort_index) VALUES ('rule_legacy_rent', NULL, 'LEGACY RENT', 'contains', 'debit', 'rent', '2026-01-01T00:00:00.000Z', 1, 0)"
  );
  await sql('DELETE FROM settings WHERE id = 1');
  await sql(
    "INSERT INTO settings (id, theme, date_order, active_month, account_label, selected_months, sidebar_mode) VALUES (1, 'dark', 'MDY', '2025-11', 'Legacy Label', ?, 'compact')",
    [JSON.stringify(['2025-11', '2025-10'])]
  );
}

function getState() { return api('GET', '/api/state'); }

function putState(state) {
  return api('PUT', '/api/state', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state }) });
}

function rawRequest(rawPath, method = 'GET', extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: ctx.app.port, path: rawPath, method,
      headers: Object.assign({ Host: '127.0.0.1' }, extraHeaders)
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

function makeTxn(fields) {
  return {
    id: fields.id,
    statementId: fields.statementId,
    monthKey: fields.monthKey === undefined ? null : fields.monthKey,
    date: fields.date,
    dateRaw: fields.dateRaw === undefined ? null : fields.dateRaw,
    description: fields.description,
    debitPaise: fields.debitPaise === undefined ? 0 : fields.debitPaise,
    creditPaise: fields.creditPaise === undefined ? 0 : fields.creditPaise,
    balancePaise: fields.balancePaise === undefined ? null : fields.balancePaise,
    balanceRaw: fields.balanceRaw === undefined ? null : fields.balanceRaw,
    reference: fields.reference === undefined ? null : fields.reference,
    raw: fields.raw === undefined ? {} : fields.raw,
    categoryId: fields.categoryId === undefined ? null : fields.categoryId,
    categorySource: fields.categorySource === undefined ? null : fields.categorySource,
    categoryConfidence: fields.categoryConfidence === undefined ? null : fields.categoryConfidence,
    categoryReason: fields.categoryReason === undefined ? null : fields.categoryReason,
    suggestedCategoryId: fields.suggestedCategoryId === undefined ? null : fields.suggestedCategoryId,
    clarificationType: fields.clarificationType === undefined ? null : fields.clarificationType,
    status: fields.status === undefined ? 'uncategorized' : fields.status,
    source: fields.source === undefined ? null : fields.source,
    categorizedAt: fields.categorizedAt === undefined ? null : fields.categorizedAt,
    duplicateSuspect: !!fields.duplicateSuspect,
    duplicateOf: fields.duplicateOf === undefined ? null : fields.duplicateOf,
    isSample: !!fields.isSample,
    balanceFor: fields.balanceFor === undefined ? null : fields.balanceFor
  };
}

function buildRichState() {
  const state = clone(demo.buildSampleState());
  const [oct, nov, dec] = state.statements;

  oct.fileName = 'hdfc-oct-2025-₹.csv';
  oct.fileSize = 18234;
  oct.extraction = {
    warnings: ['₹ symbol normalised in one cell', 'Duplicate row kept by override'],
    rowIssues: [],
    pages: null,
    sheetName: null,
    layout: 'sample/demo'
  };
  oct.meta.accountLabel = 'HDFC ••••4821 (Oct main)';

  const txnA = oct.transactions[4];
  Object.assign(txnA, {
    description: 'UPI/DR/410004/SWIGGY "INSTAMART" — ₹1,250\nSecond line \'quoted\' / café',
    categoryReason: 'Matched rule: "SWIGGY"\nwith ₹ symbol ✓\ttab',
    balancePaise: null,
    balanceRaw: null,
    reference: 'UTR-₹-412345678901',
    raw: {
      cells: ['07/10/2025', 'UPI/DR/410004/SWIGGY', '540.00', '₹ notes\nline2'],
      row: 6,
      nested: { list: [1, 2.5, true, null, 'ü'] }
    },
    balanceFor: 'pdf-col',
    clarificationType: 'personal-transfer',
    status: 'needs_review',
    categoryId: null,
    categorySource: null,
    categoryConfidence: null,
    suggestedCategoryId: 'food-delivery',
    source: null,
    categorizedAt: null,
    duplicateSuspect: true,
    duplicateOf: 'txn_sample_2025_10_006',
    isSample: false
  });

  const txnB = oct.transactions[1];
  Object.assign(txnB, {
    debitPaise: 123456789012345,
    creditPaise: 0,
    balancePaise: 987654321098765,
    balanceRaw: '9876543210987.65',
    balanceFor: 'pdf-fallback',
    categoryId: 'rent',
    categorySource: 'rule',
    categoryConfidence: 'high',
    categoryReason: 'Large paise value test with "quotes" and ₹ symbol',
    status: 'categorized',
    source: 'rule',
    categorizedAt: '2026-01-02T12:00:00.000Z',
    reference: 'REF-BIG-1',
    clarificationType: 'unknown',
    raw: { note: 'big-value', cells: [], amounts: [123456789012345, 0, 987654321098765] },
    duplicateSuspect: false,
    duplicateOf: null,
    isSample: false
  });

  const txnC = oct.transactions[2];
  delete txnC.balanceFor;
  txnC.description = 'UPI/DR/410002/TIFFIN SERVICE \'MESS\' — café \u00e9\n';
  txnC.balancePaise = null;

  nov.extraction = {
    warnings: ['November statement has mixed narration styles'],
    rowIssues: [],
    pages: null,
    sheetName: null,
    layout: 'sample/demo'
  };

  const extraStatement = {
    id: 'st_extra_2025_11',
    fileName: 'hdfc-nov-2025-extra.pdf',
    format: 'pdf',
    fileSize: 98765,
    importedAt: '2026-01-02T11:30:00.000Z',
    parser: 'pdf/column-header-v1',
    isSample: false,
    meta: {
      reportMonth: '2025-11',
      periodFrom: '2025-11-01',
      periodTo: '2025-11-30',
      bankName: 'HDFC Bank',
      accountLabel: 'Extra PDF ••••9999',
      openingBalancePaise: 500000,
      openingBalanceSource: 'statement',
      closingBalancePaise: 425000,
      closingBalanceSource: 'derived',
      multiMonth: false
    },
    transactions: [
      makeTxn({
        id: 'txn_extra_2025_11_001',
        statementId: 'st_extra_2025_11',
        monthKey: '2025-11',
        date: '2025-11-05',
        dateRaw: '05/11/2025',
        description: 'NEFT DR/ACME "VENDOR" — ₹12,345.67\nGST included',
        debitPaise: 1234567,
        creditPaise: 0,
        balancePaise: 7654321,
        balanceRaw: '76543.21',
        reference: 'NEFT-2025-11-0001',
        raw: { page: 1, line: 12, lines: ['line one', 'line two ₹'], text: 'raw\nline' },
        suggestedCategoryId: 'rent',
        clarificationType: 'unknown',
        status: 'uncategorized',
        balanceFor: 'pdf-col'
      }),
      makeTxn({
        id: 'txn_extra_2025_11_002',
        statementId: 'st_extra_2025_11',
        monthKey: '2025-11',
        date: '2025-11-20',
        dateRaw: '20/11/2025',
        description: 'UPI/CR/411099/AMAZON REFUND/₹',
        debitPaise: 0,
        creditPaise: 50000,
        balancePaise: null,
        balanceRaw: null,
        reference: null,
        raw: { page: 1, line: 40, lines: ['refund'], text: 'refund' },
        categoryId: 'refunds',
        categorySource: 'user',
        categoryConfidence: 'high',
        categoryReason: 'Set by user',
        suggestedCategoryId: null,
        clarificationType: null,
        status: 'categorized',
        source: 'user',
        categorizedAt: '2026-01-02T13:45:00.000Z',
        duplicateSuspect: false,
        duplicateOf: null,
        isSample: false,
        balanceFor: 'pdf-fallback'
      })
    ],
    extraction: {
      warnings: ['One row had a wrapped narration; joined two lines.'],
      rowIssues: [],
      pages: 2,
      sheetName: null,
      layout: 'pdf/column-header'
    }
  };

  state.statements = [oct, nov, extraStatement, dec];
  state.settings = {
    theme: 'dark',
    dateOrder: 'MDY',
    activeMonth: '2025-11',
    accountLabel: 'HDFC ••••4821 (₹ test profile)'
  };
  state.customCategories = [
    categoryEngine.makeCustomCategory({ id: 'cat_gym', name: 'Gym & Fitness', kind: 'expense', color: '#0ea5e9', order: 305, description: 'Memberships and fitness classes.' }),
    categoryEngine.makeCustomCategory({ id: 'cat_freelance_inc', name: 'Freelance ₹ Income', kind: 'income', color: '#16a34a', order: 110, description: 'Side project revenue.' }),
    categoryEngine.makeCustomCategory({ id: 'cat_internal_xfer', name: 'Own Account Transfer', kind: 'excluded', color: '#64748b', order: 390, description: 'Transfers between own accounts.' })
  ];
  state.rules = [
    categoryEngine.makeRule({ id: 'rule_gym', pattern: 'CULT FIT', match: 'contains', direction: 'debit', categoryId: 'cat_gym', createdAt: '2026-01-02T10:00:04.000Z', enabled: true }),
    categoryEngine.makeRule({ id: 'rule_zomato_regex', pattern: 'ZOMATO|SWIGGY', match: 'regex', direction: 'debit', categoryId: 'groceries', createdAt: '2026-01-02T10:00:03.000Z', enabled: true }),
    categoryEngine.makeRule({ id: 'rule_refund_equals', pattern: 'AMAZON REFUND', match: 'equals', direction: 'credit', categoryId: 'refunds', createdAt: '2026-01-02T10:00:02.000Z', enabled: false }),
    categoryEngine.makeRule({ id: 'rule_rent_starts', pattern: 'RENT/HOUSE', match: 'startsWith', direction: 'debit', categoryId: 'rent', createdAt: '2026-01-02T10:00:01.000Z', enabled: true })
  ];
  return state;
}

function normalizeState(state) {
  const out = clone(state);
  out.customCategories = (out.customCategories || []).map((c) => {
    const cat = {
      id: c.id,
      name: c.name,
      kind: c.kind,
      color: c.color,
      order: c.order === undefined ? null : c.order,
      builtin: false,
      description: c.description === undefined ? null : c.description
    };
    if (c.createdAt !== undefined && c.createdAt !== null) cat.createdAt = c.createdAt;
    return cat;
  });
  out.rules = (out.rules || []).map((r) => ({
    id: r.id,
    pattern: r.pattern,
    match: r.match,
    direction: r.direction,
    categoryId: r.categoryId,
    createdAt: r.createdAt === undefined ? null : r.createdAt,
    enabled: r.enabled === undefined ? true : !!r.enabled
  }));
  out.settings = Object.assign({}, out.settings);
  if (!Array.isArray(out.settings.selectedMonths)) out.settings.selectedMonths = [];
  if (out.settings.sidebarMode === undefined || out.settings.sidebarMode === null) out.settings.sidebarMode = 'expanded';
  out.statements = (out.statements || []).map((s) => {
    const stmt = {
      id: s.id,
      fileName: s.fileName === undefined ? '' : s.fileName,
      format: s.format === undefined ? '' : s.format,
      fileSize: s.fileSize === undefined ? 0 : s.fileSize,
      importedAt: s.importedAt === undefined ? null : s.importedAt,
      parser: s.parser === undefined ? null : s.parser,
      isSample: !!s.isSample,
      meta: s.meta,
      transactions: (s.transactions || []).map((t) => {
        const txn = Object.assign({}, t);
        delete txn.included;
        if (txn.balanceFor === undefined) txn.balanceFor = null;
        return txn;
      }),
      extraction: s.extraction === undefined ? null : s.extraction
    };
    return stmt;
  });
  return out;
}

function buildSecondUserState() {
  const state = storage.defaultState();
  state.settings = {
    theme: 'light',
    dateOrder: 'MDY',
    activeMonth: '2025-12',
    accountLabel: 'Second User Workspace',
    selectedMonths: ['2025-12'],
    sidebarMode: 'compact'
  };
  state.statements = [{
    id: 'st_b_2025_12',
    fileName: 'second-user-dec-2025.pdf',
    format: 'pdf',
    fileSize: 2048,
    importedAt: '2026-01-02T00:00:00.000Z',
    parser: 'pdf/test',
    isSample: false,
    meta: {
      reportMonth: '2025-12',
      periodFrom: '2025-12-01',
      periodTo: '2025-12-31',
      bankName: 'Second Bank',
      accountLabel: 'Second Account',
      openingBalancePaise: 100000,
      closingBalancePaise: 87655
    },
    transactions: [
      makeTxn({
        id: 'txn_b_2025_12_001',
        statementId: 'st_b_2025_12',
        monthKey: '2025-12',
        date: '2025-12-05',
        dateRaw: '05/12/2025',
        description: 'Second user coffee',
        debitPaise: 12345,
        creditPaise: 0,
        balancePaise: 87655,
        balanceRaw: '876.55',
        reference: 'B-REF-1',
        raw: { user: 'B' },
        status: 'uncategorized'
      })
    ],
    extraction: null
  }];
  return state;
}

const tests = [];
function test(id, name, fn, meta = {}) {
  tests.push({ id, name, fn, area: meta.area || 'general' });
}

/* ------------------------------------------------------------------ */
/* Tests                                                              */
/* ------------------------------------------------------------------ */

test('DB-01', 'GET /api/health reports service, database and schema without secrets', async () => {
  const res = await api('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.match(String(res.headers.get('content-type')), /^application\/json/);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  const b = res.json;
  assert.equal(b.ok, true);
  assert.equal(b.service, 'finlens');
  assert.equal(b.database, 'mysql');
  assert.equal(b.dbName, 'finlens_test');
  assert.match(String(b.serverVersion), /^8\.0\./);
  assert.equal(b.schemaVersion, 1);
  assert.ok(!Number.isNaN(Date.parse(b.time)), 'time is ISO');
  assert.ok(!res.text.toLowerCase().includes('password'));
  assert.ok(!res.text.includes(ctx.cfg.db.password));
}, { area: 'api' });

test('DB-02', 'Empty database returns default state, empty:true and valid storage metadata', async () => {
  const res = await getState();
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.empty, true);
  assert.deepStrictEqual(res.json.state, storage.defaultState());
  const st = res.json.storage;
  assert.equal(st.engine, 'mysql');
  assert.equal(st.database, 'finlens_test');
  assert.equal(st.host, '127.0.0.1');
  assert.equal(st.port, 3307);
  assert.equal(st.schemaVersion, 1);
  assert.match(String(st.serverVersion), /^8\.0\./);
  assert.ok(Number.isInteger(st.bytes) && st.bytes > 0);
  assert.equal(st.bytes, Buffer.byteLength(JSON.stringify(res.json.state), 'utf8'));
  if (st.updatedAt !== null) assert.ok(!Number.isNaN(Date.parse(st.updatedAt)));
  assert.ok(!('password' in st));
}, { area: 'persistence' });

test('DB-03', 'PUT/GET rich state round-trips deep-equal with storage metadata', async () => {
  const rich = buildRichState();
  const valid = storage.validateState(rich);
  assert.equal(valid.ok, true, 'fixture state must pass validateState: ' + valid.error);
  const put = await putState(rich);
  assert.equal(put.status, 200, put.text);
  assert.equal(put.json.ok, true);
  assert.equal(put.json.empty, false);
  const putStorage = put.json.storage;
  assert.equal(putStorage.engine, 'mysql');
  assert.equal(putStorage.database, 'finlens_test');
  assert.equal(putStorage.schemaVersion, 1);
  assert.ok(Number.isInteger(putStorage.bytes) && putStorage.bytes > 0);
  assert.equal(putStorage.bytes, Buffer.byteLength(JSON.stringify(rich), 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(putStorage.updatedAt)));

  const get = await getState();
  assert.equal(get.status, 200);
  assert.equal(get.json.ok, true);
  assert.equal(get.json.empty, false);
  const expected = normalizeState(rich);
  assert.deepStrictEqual(get.json.state, expected);
  const getStorage = get.json.storage;
  assert.equal(getStorage.updatedAt, putStorage.updatedAt);
  assert.equal(getStorage.bytes, Buffer.byteLength(JSON.stringify(get.json.state), 'utf8'));
  assert.ok(getStorage.bytes > 0);
  assert.equal(getStorage.database, 'finlens_test');
  assert.equal(getStorage.engine, 'mysql');
  assert.match(String(getStorage.serverVersion), /^8\.0\./);

  // second GET is identical (stable round-trip)
  const get2 = await getState();
  assert.deepStrictEqual(get2.json.state, expected);
  assert.equal(get2.json.storage.updatedAt, getStorage.updatedAt);

  // spot checks on special fields
  const gotOct = get.json.state.statements.find((s) => s.id === 'st_sample_2025_10');
  const gotA = gotOct.transactions.find((t) => t.id === 'txn_sample_2025_10_005');
  assert.equal(gotA.description, 'UPI/DR/410004/SWIGGY "INSTAMART" — ₹1,250\nSecond line \'quoted\' / café');
  assert.equal(gotA.categoryReason, 'Matched rule: "SWIGGY"\nwith ₹ symbol ✓\ttab');
  assert.equal(gotA.clarificationType, 'personal-transfer');
  assert.equal(gotA.balancePaise, null);
  assert.equal(gotA.balanceFor, 'pdf-col');
  assert.equal(gotA.duplicateSuspect, true);
  assert.equal(gotA.duplicateOf, 'txn_sample_2025_10_006');
  assert.equal(gotA.raw.nested.list[4], 'ü');
  assert.equal(gotA.raw.cells[3], '₹ notes\nline2');
  const gotB = gotOct.transactions.find((t) => t.id === 'txn_sample_2025_10_002');
  assert.equal(gotB.debitPaise, 123456789012345);
  assert.equal(gotB.balancePaise, 987654321098765);
  assert.equal(gotB.balanceRaw, '9876543210987.65');
  assert.equal(gotB.balanceFor, 'pdf-fallback');
  assert.equal(gotB.categorizedAt, '2026-01-02T12:00:00.000Z');
  const gotC = gotOct.transactions.find((t) => t.id === 'txn_sample_2025_10_003');
  assert.equal(gotC.balanceFor, null);
  assert.equal(gotC.raw.sample, true);
  assert.equal(Object.prototype.hasOwnProperty.call(gotC, 'included'), false);
  assert.equal(get.json.state.settings.accountLabel, 'HDFC ••••4821 (₹ test profile)');
  assert.equal(get.json.state.settings.theme, 'dark');
  assert.equal(get.json.state.settings.dateOrder, 'MDY');
  assert.equal(get.json.state.settings.activeMonth, '2025-11');
  assert.deepStrictEqual(get.json.state.settings.selectedMonths, []);
  assert.equal(get.json.state.settings.sidebarMode, 'expanded');
}, { area: 'persistence' });

test('DB-04', 'Normalized tables hold expected rows, values, order and schema metadata', async () => {
  const rich = buildRichState();
  const expectedTotalTxns = rich.statements.reduce((n, s) => n + s.transactions.length, 0);

  const [{ c: stmtCount }] = await sql('SELECT COUNT(*) AS c FROM statements');
  const [{ c: txnCount }] = await sql('SELECT COUNT(*) AS c FROM transactions');
  const [{ c: catCount }] = await sql('SELECT COUNT(*) AS c FROM custom_categories');
  const [{ c: ruleCount }] = await sql('SELECT COUNT(*) AS c FROM rules');
  const [{ c: settingsCount }] = await sql('SELECT COUNT(*) AS c FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  const [{ c: legacySettingsCount }] = await sql('SELECT COUNT(*) AS c FROM settings');
  assert.equal(Number(stmtCount), rich.statements.length);
  assert.equal(Number(txnCount), expectedTotalTxns);
  assert.equal(Number(catCount), rich.customCategories.length);
  assert.equal(Number(ruleCount), rich.rules.length);
  assert.equal(Number(settingsCount), 1);
  assert.equal(Number(legacySettingsCount), 0, 'legacy settings table is not written by user-scoped state writes');
  const ownedRows = await sql('SELECT COUNT(*) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id = ?) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id = ?) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id = ?) AS rules FROM statements WHERE user_id = ?', [ctx.user.id, ctx.user.id, ctx.user.id, ctx.user.id]);
  assert.equal(Number(ownedRows[0].stmts), rich.statements.length);
  assert.equal(Number(ownedRows[0].txns), expectedTotalTxns);
  assert.equal(Number(ownedRows[0].cats), rich.customCategories.length);
  assert.equal(Number(ownedRows[0].rules), rich.rules.length);

  const metaRow = await sql("SELECT v FROM meta WHERE k = 'schema_version'");
  assert.equal(metaRow.length, 1);
  assert.equal(metaRow[0].v, '1');

  const settingsRows = await sql('SELECT user_id, theme, date_order, active_month, account_label, updated_at FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.equal(settingsRows.length, 1);
  assert.equal(settingsRows[0].user_id, ctx.user.id);
  assert.equal(settingsRows[0].theme, 'dark');
  assert.equal(settingsRows[0].date_order, 'MDY');
  assert.equal(settingsRows[0].active_month, '2025-11');
  assert.equal(settingsRows[0].account_label, 'HDFC ••••4821 (₹ test profile)');
  assert.ok(settingsRows[0].updated_at instanceof Date);
  assert.ok(settingsRows[0].updated_at.getTime() > Date.UTC(2020, 0, 1));

  const stmtRows = await sql('SELECT id, sort_order, report_month, meta, extraction, file_size, is_sample, parser, format, file_name, imported_at FROM statements ORDER BY sort_order ASC');
  assert.deepStrictEqual(stmtRows.map((r) => r.id), rich.statements.map((s) => s.id));
  assert.deepStrictEqual(stmtRows.map((r) => Number(r.sort_order)), rich.statements.map((_, i) => i));
  stmtRows.forEach((row, i) => {
    const input = rich.statements[i];
    assert.equal(row.report_month, input.meta.reportMonth);
    assert.equal(Number(row.file_size), input.fileSize);
    assert.equal(!!row.is_sample, !!input.isSample);
    assert.equal(row.parser, input.parser);
    assert.equal(row.format, input.format);
    assert.equal(row.file_name, input.fileName);
    assert.equal(row.imported_at, input.importedAt);
    assert.deepStrictEqual(parseJsonColumn(row.meta), input.meta);
    assert.deepStrictEqual(parseJsonColumn(row.extraction), input.extraction);
  });

  for (const stmt of rich.statements) {
    const rows = await sql('SELECT id, sort_order FROM transactions WHERE statement_id = ? ORDER BY sort_order ASC', [stmt.id]);
    assert.deepStrictEqual(rows.map((r) => r.id), stmt.transactions.map((t) => t.id), 'transaction order for ' + stmt.id);
    assert.deepStrictEqual(rows.map((r) => Number(r.sort_order)), stmt.transactions.map((_, i) => i));
  }

  const txnA = (await sql('SELECT description, category_reason, balance_paise, balance_raw, reference, raw, clarification_type, duplicate_suspect, duplicate_of, balance_for, category_id, suggested_category_id, status, categorized_at, debit_paise, credit_paise, is_sample, month_key, date, date_raw, statement_id FROM transactions WHERE id = ?', ['txn_sample_2025_10_005']))[0];
  assert.equal(txnA.description, 'UPI/DR/410004/SWIGGY "INSTAMART" — ₹1,250\nSecond line \'quoted\' / café');
  assert.equal(txnA.category_reason, 'Matched rule: "SWIGGY"\nwith ₹ symbol ✓\ttab');
  assert.equal(txnA.balance_paise, null);
  assert.equal(txnA.balance_raw, null);
  assert.equal(txnA.reference, 'UTR-₹-412345678901');
  assert.equal(txnA.clarification_type, 'personal-transfer');
  assert.equal(Number(txnA.duplicate_suspect), 1);
  assert.equal(txnA.duplicate_of, 'txn_sample_2025_10_006');
  assert.equal(txnA.balance_for, 'pdf-col');
  assert.equal(txnA.category_id, null);
  assert.equal(txnA.suggested_category_id, 'food-delivery');
  assert.equal(txnA.status, 'needs_review');
  assert.equal(txnA.categorized_at, null);
  assert.equal(Number(txnA.debit_paise), 54000);
  assert.equal(Number(txnA.credit_paise), 0);
  assert.equal(Number(txnA.is_sample), 0);
  assert.equal(txnA.month_key, '2025-10');
  assert.equal(txnA.date, '2025-10-07');
  assert.equal(txnA.date_raw, rich.statements[0].transactions[4].dateRaw);
  assert.equal(txnA.statement_id, 'st_sample_2025_10');
  const rawA = parseJsonColumn(txnA.raw);
  assert.deepStrictEqual(rawA, rich.statements[0].transactions[4].raw);

  const txnB = (await sql('SELECT debit_paise, credit_paise, balance_paise, balance_raw, balance_for, category_source, status, source, categorized_at, clarification_type FROM transactions WHERE id = ?', ['txn_sample_2025_10_002']))[0];
  assert.equal(Number(txnB.debit_paise), 123456789012345);
  assert.equal(Number(txnB.credit_paise), 0);
  assert.equal(Number(txnB.balance_paise), 987654321098765);
  assert.equal(txnB.balance_raw, '9876543210987.65');
  assert.equal(txnB.balance_for, 'pdf-fallback');
  assert.equal(txnB.category_source, 'rule');
  assert.equal(txnB.status, 'categorized');
  assert.equal(txnB.source, 'rule');
  assert.equal(txnB.categorized_at, '2026-01-02T12:00:00.000Z');
  assert.equal(txnB.clarification_type, 'unknown');

  const txnC = (await sql('SELECT balance_for, balance_paise, description FROM transactions WHERE id = ?', ['txn_sample_2025_10_003']))[0];
  assert.equal(txnC.balance_for, null);
  assert.equal(txnC.balance_paise, null);
  assert.equal(txnC.description, 'UPI/DR/410002/TIFFIN SERVICE \'MESS\' — café \u00e9\n');

  const catRows = await sql('SELECT id, name, kind, color, sort_order, description, created_at, sort_index FROM custom_categories ORDER BY sort_index ASC');
  assert.deepStrictEqual(catRows.map((r) => r.id), rich.customCategories.map((c) => c.id));
  catRows.forEach((row, i) => {
    const input = rich.customCategories[i];
    assert.equal(row.name, input.name);
    assert.equal(row.kind, input.kind);
    assert.equal(row.color, input.color);
    assert.equal(Number(row.sort_order), input.order);
    assert.equal(row.description, input.description);
    assert.equal(Number(row.sort_index), i);
    assert.equal(row.created_at, null);
  });

  const ruleRows = await sql('SELECT id, pattern, match_type, direction, category_id, created_at, enabled, sort_index FROM rules ORDER BY sort_index ASC');
  assert.deepStrictEqual(ruleRows.map((r) => r.id), rich.rules.map((r) => r.id));
  ruleRows.forEach((row, i) => {
    const input = rich.rules[i];
    assert.equal(row.pattern, input.pattern);
    assert.equal(row.match_type, input.match);
    assert.equal(row.direction, input.direction);
    assert.equal(row.category_id, input.categoryId);
    assert.equal(row.created_at, input.createdAt);
    assert.equal(!!row.enabled, !!input.enabled);
    assert.equal(Number(row.sort_index), i);
  });

  // Table engine/charset/collation and FK cascade
  const tableRows = await sql(
    "SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN ('meta','settings','statements','transactions','custom_categories','rules')",
    [ctx.dbConfig.name]
  );
  assert.equal(tableRows.length, 6);
  for (const row of tableRows) {
    assert.equal(row.ENGINE, 'InnoDB', row.TABLE_NAME + ' engine');
    assert.equal(row.TABLE_COLLATION, 'utf8mb4_unicode_ci', row.TABLE_NAME + ' collation');
  }
  const fkRows = await sql(
    "SELECT r.DELETE_RULE AS deleteRule FROM information_schema.REFERENTIAL_CONSTRAINTS r WHERE r.CONSTRAINT_SCHEMA = ? AND r.TABLE_NAME = 'transactions' AND r.REFERENCED_TABLE_NAME = 'statements'",
    [ctx.dbConfig.name]
  );
  assert.equal(fkRows.length, 1);
  assert.equal(fkRows[0].deleteRule, 'CASCADE');
}, { area: 'schema' });

test('DB-05', 'Update, reorder and delete round-trip through normalized tables', async () => {
  const rich = buildRichState();
  const updated = clone(rich);
  const byId = Object.fromEntries(updated.statements.map((s) => [s.id, s]));
  const oct = byId.st_sample_2025_10;
  const nov = byId.st_sample_2025_11;
  const extra = byId.st_extra_2025_11;

  // drop the December statement entirely (cascade delete check)
  const kept = updated.statements.filter((s) => s.id !== 'st_sample_2025_12');
  // reorder statements: extra first, then oct, then nov
  updated.statements = [extra, oct, nov];

  // reorder transactions within oct and delete one transaction
  oct.transactions = oct.transactions.slice().reverse();
  const removedOctTxn = oct.transactions.splice(3, 1)[0];
  // remove a transaction from nov
  const removedNovTxn = nov.transactions.splice(2, 1)[0];

  // categories: edit one, remove one, add one, reorder
  updated.customCategories = updated.customCategories.map((c) => {
    if (c.id === 'cat_gym') return Object.assign({}, c, { name: 'Gym & Wellness', color: '#22c55e', order: 115, description: 'Updated description ₹' });
    return c;
  }).filter((c) => c.id !== 'cat_internal_xfer');
  updated.customCategories.push(categoryEngine.makeCustomCategory({ id: 'cat_kids', name: 'Kids & School', kind: 'expense', color: '#f97316', order: 260, description: 'School fees and supplies.' }));
  updated.customCategories = [updated.customCategories[1], updated.customCategories[0]]; // reorder array vs order field

  // rules: remove one, add a new one at the front (newest-first convention), reorder
  updated.rules = updated.rules.filter((r) => r.id !== 'rule_refund_equals');
  updated.rules.unshift(categoryEngine.makeRule({ id: 'rule_new_netflix', pattern: 'NETFLIX', match: 'contains', direction: 'debit', categoryId: 'subscriptions', createdAt: '2026-01-03T09:00:00.000Z', enabled: true }));
  updated.rules = updated.rules.slice().reverse();
  updated.settings = { theme: 'light', dateOrder: 'DMY', activeMonth: '2025-10', accountLabel: 'Updated label ₹' };

  const valid = storage.validateState(updated);
  assert.equal(valid.ok, true, 'updated state valid: ' + valid.error);

  const put = await putState(updated);
  assert.equal(put.status, 200, put.text);
  assert.equal(put.json.empty, false);
  const get = await getState();
  assert.equal(get.status, 200);
  assert.deepStrictEqual(get.json.state, normalizeState(updated));

  const stmtRows = await sql('SELECT id, sort_order FROM statements ORDER BY sort_order ASC');
  assert.deepStrictEqual(stmtRows.map((r) => r.id), updated.statements.map((s) => s.id));
  assert.deepStrictEqual(stmtRows.map((r) => Number(r.sort_order)), [0, 1, 2]);

  const [{ c: txnCount }] = await sql('SELECT COUNT(*) AS c FROM transactions');
  const expectedTxnCount = updated.statements.reduce((n, s) => n + s.transactions.length, 0);
  assert.equal(Number(txnCount), expectedTxnCount);

  const goneRows = await sql('SELECT id FROM transactions WHERE id IN (?, ?, ?)', [removedOctTxn.id, removedNovTxn.id, 'txn_sample_2025_12_001']);
  assert.equal(goneRows.length, 0);

  const decTxnCount = await sql("SELECT COUNT(*) AS c FROM transactions WHERE statement_id = 'st_sample_2025_12'");
  assert.equal(Number(decTxnCount[0].c), 0);
  const decStmt = await sql("SELECT COUNT(*) AS c FROM statements WHERE id = 'st_sample_2025_12'");
  assert.equal(Number(decStmt[0].c), 0);

  const octRows = await sql("SELECT id FROM transactions WHERE statement_id = 'st_sample_2025_10' ORDER BY sort_order ASC");
  assert.deepStrictEqual(octRows.map((r) => r.id), oct.transactions.map((t) => t.id));

  const catRows = await sql('SELECT id, name, color, sort_order, sort_index FROM custom_categories ORDER BY sort_index ASC');
  assert.deepStrictEqual(catRows.map((r) => r.id), updated.customCategories.map((c) => c.id));
  catRows.forEach((row, i) => {
    assert.equal(Number(row.sort_index), i);
    assert.equal(row.name, updated.customCategories[i].name);
    assert.equal(Number(row.sort_order), updated.customCategories[i].order);
    assert.equal(row.color, updated.customCategories[i].color);
  });
  const removedCat = await sql("SELECT COUNT(*) AS c FROM custom_categories WHERE id = 'cat_internal_xfer'");
  assert.equal(Number(removedCat[0].c), 0);

  const ruleRows = await sql('SELECT id, sort_index, enabled, match_type FROM rules ORDER BY sort_index ASC');
  assert.deepStrictEqual(ruleRows.map((r) => r.id), updated.rules.map((r) => r.id));
  ruleRows.forEach((row, i) => assert.equal(Number(row.sort_index), i));
  const removedRule = await sql("SELECT COUNT(*) AS c FROM rules WHERE id = 'rule_refund_equals'");
  assert.equal(Number(removedRule[0].c), 0);

  const settingsRows = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.equal(settingsRows[0].theme, 'light');
  assert.equal(settingsRows[0].date_order, 'DMY');
  assert.equal(settingsRows[0].active_month, '2025-10');
  assert.equal(settingsRows[0].account_label, 'Updated label ₹');
  assert.deepStrictEqual(parseJsonColumn(settingsRows[0].selected_months), []);
  assert.equal(settingsRows[0].sidebar_mode, 'expanded');
}, { area: 'persistence' });

test('DB-06', 'DELETE /api/state resets tables and returns default state', async () => {
  const res = await api('DELETE', '/api/state');
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.empty, true);
  assert.deepStrictEqual(res.json.state, storage.defaultState());
  const st = res.json.storage;
  assert.equal(st.engine, 'mysql');
  assert.equal(st.database, 'finlens_test');
  assert.equal(st.bytes, Buffer.byteLength(JSON.stringify(storage.defaultState()), 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(st.updatedAt)));

  for (const table of ['statements', 'transactions', 'custom_categories', 'rules']) {
    const [{ c }] = await sql('SELECT COUNT(*) AS c FROM ' + table + ' WHERE user_id = ?', [ctx.user.id]);
    assert.equal(Number(c), 0, table + ' must be empty after DELETE');
  }
  const settingsRows = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.equal(settingsRows.length, 1);
  assert.equal(settingsRows[0].theme, 'system');
  assert.equal(settingsRows[0].date_order, 'DMY');
  assert.equal(settingsRows[0].active_month, null);
  assert.equal(settingsRows[0].account_label, '');
  assert.deepStrictEqual(parseJsonColumn(settingsRows[0].selected_months), []);
  assert.equal(settingsRows[0].sidebar_mode, 'expanded');

  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
  assert.equal(get.json.storage.updatedAt, st.updatedAt);
}, { area: 'api' });

async function expectInvalidState(mutatorOrBody, expectedMessagePart, label) {
  const rich = mutatorOrBody && mutatorOrBody.__rawBody !== undefined ? null : buildRichState();
  let body;
  if (mutatorOrBody && mutatorOrBody.__rawBody !== undefined) {
    body = JSON.stringify(mutatorOrBody.__rawBody);
  } else {
    if (typeof mutatorOrBody === 'function') mutatorOrBody(rich);
    body = JSON.stringify({ state: rich });
  }
  const res = await api('PUT', '/api/state', { headers: { 'Content-Type': 'application/json' }, body });
  assert.equal(res.status, 400, label + ': expected 400, got ' + res.status + ' ' + res.text);
  assert.equal(res.json.ok, false, label);
  assert.equal(res.json.error.code, 'invalid_state', label);
  assert.ok(typeof res.json.error.message === 'string' && res.json.error.message.length > 0, label + ' message');
  assert.ok(!/\s{2,}/.test(res.json.error.message) && !/\n/.test(res.json.error.message), label + ' whitespace-normalised message');
  if (expectedMessagePart) assert.ok(res.json.error.message.includes(expectedMessagePart), label + ': message "' + res.json.error.message + '" should include "' + expectedMessagePart + '"');
  return res;
}

test('DB-07', 'Validation rejects transactions with both debit and credit (400 invalid_state)', async () => {
  await expectInvalidState((s) => {
    s.statements[0].transactions[0].debitPaise = 100;
    s.statements[0].transactions[0].creditPaise = 100;
  }, 'must have exactly one positive debit or credit amount', 'both debit+credit');
  await expectInvalidState((s) => {
    s.statements[0].transactions[0].debitPaise = 0;
    s.statements[0].transactions[0].creditPaise = 0;
  }, 'must have exactly one positive debit or credit amount', 'zero debit+credit');
  await expectInvalidState((s) => {
    s.statements[0].transactions[0].debitPaise = -5;
  }, 'has invalid amounts', 'negative amount');
  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
}, { area: 'validation' });

test('DB-08', 'Validation rejects unsupported schemaVersion and malformed settings (400)', async () => {
  await expectInvalidState((s) => { s.schemaVersion = 2; }, 'Unsupported data version', 'schemaVersion 2');
  await expectInvalidState((s) => { s.settings.theme = 'neon'; }, 'Invalid theme setting', 'bad theme');
  await expectInvalidState((s) => { s.settings.dateOrder = 'YMD'; }, 'Invalid date order setting', 'bad dateOrder');
  await expectInvalidState((s) => { s.settings.activeMonth = '2025-13'; }, 'Invalid active month', 'bad activeMonth');
  await expectInvalidState((s) => { s.settings.selectedMonths = '2025-11'; }, 'Invalid selected months setting', 'non-array selectedMonths');
  await expectInvalidState((s) => { s.settings.selectedMonths = ['2025-13']; }, 'Invalid selected month in settings', 'bad selectedMonths value');
  await expectInvalidState((s) => { s.settings.selectedMonths = ['2025-11', '2025-11']; }, 'Duplicate selected month', 'duplicate selectedMonths');
  await expectInvalidState((s) => { s.settings.sidebarMode = 'collapsed'; }, 'Invalid sidebar mode setting', 'bad sidebarMode');
  await expectInvalidState({ __rawBody: { state: null } }, null, 'state null');
  await expectInvalidState({ __rawBody: {} }, 'state', 'missing state property');
  await expectInvalidState({ __rawBody: [] }, 'state', 'array body');
  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
}, { area: 'validation' });

test('DB-09', 'Validation rejects bad rules and bad custom categories (400)', async () => {
  await expectInvalidState((s) => { s.rules[0].match = 'fuzzy'; }, 'Rule #1 is malformed', 'bad rule match');
  await expectInvalidState((s) => { s.rules[1].pattern = '   '; }, 'Rule #2 is malformed', 'empty rule pattern');
  await expectInvalidState((s) => { s.rules[0].direction = 'sideways'; }, 'Rule #1 is malformed', 'bad rule direction');
  await expectInvalidState((s) => { delete s.rules[0].categoryId; }, 'Rule #1 is malformed', 'missing rule categoryId');
  await expectInvalidState((s) => { s.customCategories[0].kind = 'transfer'; }, 'Custom category #1 is malformed', 'bad category kind');
  await expectInvalidState((s) => { s.customCategories[1].color = 'red'; }, 'Custom category #2 is malformed', 'bad category color');
  await expectInvalidState((s) => { s.customCategories[2].name = 42; }, 'Custom category #3 is malformed', 'non-string category name');
  await expectInvalidState((s) => { s.statements[0].meta.reportMonth = '2025-1'; }, 'invalid report month', 'bad reportMonth');
  await expectInvalidState((s) => { s.statements[0].transactions[1].id = s.statements[0].transactions[0].id; }, 'Duplicate transaction id', 'duplicate txn id');
  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
}, { area: 'validation' });

test('DB-10', 'Malformed JSON body returns 400 invalid_json', async () => {
  const cases = [
    ['{"state": {', 'incomplete json'],
    ['', 'empty body'],
    ['not json at all', 'plain text json content-type'],
    ['{"state": undefined}', 'invalid json tokens']
  ];
  for (const [body, label] of cases) {
    const res = await api('PUT', '/api/state', { headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(res.status, 400, label);
    assert.equal(res.json.ok, false, label);
    assert.equal(res.json.error.code, 'invalid_json', label);
    assert.ok(typeof res.json.error.message === 'string' && res.json.error.message.length > 0);
  }
  const get = await getState();
  assert.equal(get.json.empty, true);
}, { area: 'api' });

test('DB-11', 'Oversized JSON body over 10 MB returns 413 payload_too_large and does not change state', async () => {
  const big = 'x'.repeat(10 * 1024 * 1024 + 1024);
  const bigState = storage.defaultState();
  bigState.settings.accountLabel = 'oversized';
  const body = '{"state":' + JSON.stringify(bigState) + ',"padding":"' + big + '"}';
  assert.ok(Buffer.byteLength(body, 'utf8') > 10 * 1024 * 1024);
  const res = await api('PUT', '/api/state', { headers: { 'Content-Type': 'application/json' }, body });
  assert.equal(res.status, 413, res.text);
  assert.equal(res.json.ok, false);
  assert.equal(res.json.error.code, 'payload_too_large');
  assert.ok(typeof res.json.error.message === 'string' && res.json.error.message.length > 0);
  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
}, { area: 'api' });

test('DB-12', 'Wrong content type returns 415 without mutating state', async () => {
  const rich = buildRichState();
  for (const headers of [{ 'Content-Type': 'text/plain' }, { 'Content-Type': 'application/x-www-form-urlencoded' }, {}]) {
    const res = await api('PUT', '/api/state', { headers, body: JSON.stringify({ state: rich }) });
    assert.equal(res.status, 415, JSON.stringify(headers));
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error.code, 'unsupported_media_type');
  }
  const get = await getState();
  assert.equal(get.json.empty, true);
  assert.deepStrictEqual(get.json.state, storage.defaultState());
}, { area: 'api' });

test('DB-13', 'Unsupported methods return 405 with Allow header', async () => {
  const cases = [
    ['POST', '/api/state', 'GET, PUT, DELETE'],
    ['PATCH', '/api/state', 'GET, PUT, DELETE'],
    ['OPTIONS', '/api/state', 'GET, PUT, DELETE'],
    ['HEAD', '/api/state', 'GET, PUT, DELETE'],
    ['POST', '/api/health', 'GET'],
    ['PUT', '/api/health', 'GET'],
    ['DELETE', '/api/health', 'GET']
  ];
  for (const [method, p, allow] of cases) {
    const raw = await rawRequest(p, method);
    assert.equal(raw.status, 405, method + ' ' + p);
    assert.equal(raw.headers.allow, allow, method + ' ' + p + ' Allow');
    if (method !== 'HEAD') {
      const parsed = JSON.parse(raw.text);
      assert.equal(parsed.ok, false);
      assert.equal(parsed.error.code, 'method_not_allowed');
    }
  }
  const staticPost = await rawRequest('/index.html', 'POST');
  assert.equal(staticPost.status, 405);
  assert.equal(staticPost.headers.allow, 'GET, HEAD');
  const staticPut = await rawRequest('/js/utils.js', 'PUT');
  assert.equal(staticPut.status, 405);
  assert.equal(staticPut.headers.allow, 'GET, HEAD');
}, { area: 'api' });

test('DB-14', 'Unknown /api/* endpoints return JSON 404', async () => {
  for (const [method, p] of [['GET', '/api/unknown'], ['POST', '/api/state/extra'], ['DELETE', '/api/nope'], ['GET', '/api']]) {
    const raw = await rawRequest(p, method);
    assert.equal(raw.status, 404, method + ' ' + p);
    const parsed = JSON.parse(raw.text);
    assert.equal(parsed.ok, false);
    assert.equal(parsed.error.code, 'not_found');
    assert.match(String(raw.headers['content-type']), /^application\/json/);
    assert.equal(raw.headers['cache-control'], 'no-store');
  }
}, { area: 'api' });

test('DB-15', 'Static / and /index.html served with HTML MIME, no-cache and security headers (GET/HEAD)', async () => {
  for (const p of ['/', '/index.html']) {
    const res = await fetch(ctx.app.url + p);
    assert.equal(res.status, 200, p);
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('content-security-policy'), null, 'no CSP that might break inline app code');
    const text = await res.text();
    assert.match(text, /<html/i);
    assert.ok(text.includes('FinLens'));
    assert.ok(Number(res.headers.get('content-length')) > 1000);
  }
  const head = await fetch(ctx.app.url + '/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.ok(Number(head.headers.get('content-length')) > 1000);
  assert.equal(await head.text(), '');
  assert.equal(head.headers.get('x-content-type-options'), 'nosniff');
}, { area: 'static' });

test('DB-16', 'Static JS/vendor/font assets served with correct MIME types', async () => {
  const cases = [
    ['/js/utils.js', 'text/javascript; charset=utf-8', 'FinLens'],
    ['/js/storage.js', 'text/javascript; charset=utf-8', 'validateState'],
    ['/js/finance/calculations.js', 'text/javascript; charset=utf-8', 'summarizeSelection'],
    ['/js/vendor/pdf.worker.min.js', 'text/javascript; charset=utf-8', ''],
    ['/js/vendor/fonts/poppins-embed.js', 'text/javascript; charset=utf-8', ''],
    ['/js/parser/csvParser.js', 'text/javascript; charset=utf-8', '']
  ];
  for (const [p, mime, contains] of cases) {
    const res = await fetch(ctx.app.url + p);
    assert.equal(res.status, 200, p);
    assert.equal(res.headers.get('content-type'), mime, p);
    assert.equal(res.headers.get('cache-control'), 'no-cache', p);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', p);
    const text = await res.text();
    assert.ok(text.length > 20, p + ' non-empty');
    if (contains) assert.ok(text.includes(contains), p + ' should include ' + contains);
  }
  const ttf = await fetch(ctx.app.url + '/js/vendor/fonts/Poppins-Regular.ttf');
  assert.equal(ttf.status, 200);
  assert.equal(ttf.headers.get('content-type'), 'font/ttf');
  assert.equal(ttf.headers.get('cache-control'), 'no-cache');
  const buf = Buffer.from(await ttf.arrayBuffer());
  assert.ok(buf.length > 1000);
  assert.equal(Number(ttf.headers.get('content-length')), buf.length);

  for (const p of ['/js/does-not-exist.js', '/assets/nope.css', '/nope.html']) {
    const res = await fetch(ctx.app.url + p);
    assert.equal(res.status, 404, p);
  }
}, { area: 'static' });

test('DB-17', 'Static serving denies server/docs/tests/node_modules/config and dotfiles', async () => {
  const deniedPaths = [
    '/server/.env',
    '/server/config.mjs',
    '/server/db.mjs',
    '/server/mysql-data/',
    '/server/mysql-data/auto.cnf',
    '/package.json',
    '/package-lock.json',
    '/docs/README.md',
    '/docs/run-react-upgrade/issue-log.md',
    '/node_modules/mysql2/package.json',
    '/node_modules/mysql2/lib/connection.js',
    '/tests/server/run-db-tests.mjs',
    '/tests/unit/exports.test.mjs',
    '/test-results/unit-summary.json',
    '/.gitignore',
    '/README.md',
    '/js/.hidden.js',
    '/index.html/../package.json',
    '/assets/',
    '/server',
    '/docs'
  ];
  const password = ctx.cfg.db.password;
  for (const p of deniedPaths) {
    const res = await rawRequest(p, 'GET');
    assert.ok([400, 403, 404].includes(res.status), p + ' expected denial, got ' + res.status);
    assert.ok(!res.text.includes('FINLENS_DB_PASSWORD'), p + ' leaked env content');
    if (password) assert.ok(!res.text.includes(password), p + ' leaked password');
    assert.ok(!res.text.includes('"name": "finlens"'), p + ' leaked package.json');
    assert.ok(!res.text.includes('mysql2'), p + ' leaked node_modules');
    assert.ok(!res.text.includes('buildSampleState'), p + ' leaked tests');
  }
  // /server/.env must specifically be 404 and tiny
  const envRes = await rawRequest('/server/.env', 'GET');
  assert.equal(envRes.status, 404);
  assert.ok(envRes.text.length < 100);
  const headEnv = await rawRequest('/server/.env', 'HEAD');
  assert.equal(headEnv.status, 404);
}, { area: 'security' });

test('DB-18', 'Static serving rejects traversal attempts (plain and encoded variants)', async () => {
  const traversalPaths = [
    '/js/../package.json',
    '/js/../server/.env',
    '/assets/../server/.env',
    '/js/%2e%2e/package.json',
    '/js/%2E%2E/package.json',
    '/js/..%2fpackage.json',
    '/js/%2e%2e%2fpackage.json',
    '/js/%2e%2e%2fserver%2f.env',
    '/js/..%5cpackage.json',
    '/js/%2e%2e%5cserver%5c.env',
    '/%2e%2e/package.json',
    '/..%2fpackage.json',
    '/js/....//package.json',
    '/js/%252e%252e/package.json',
    '/js/%00utils.js',
    '/js/utils.js%00.css'
  ];
  const password = ctx.cfg.db.password;
  for (const p of traversalPaths) {
    const res = await rawRequest(p, 'GET');
    assert.ok([400, 403, 404].includes(res.status), p + ' expected denial, got ' + res.status);
    assert.ok(!res.text.includes('"name": "finlens"'), p + ' leaked package.json');
    assert.ok(!res.text.includes('FINLENS_DB_PASSWORD'), p + ' leaked env');
    if (password) assert.ok(!res.text.includes(password), p + ' leaked password');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  }
  // double-encoded traversal resolves to a literal filename inside js/ (missing) => 404
  const literal = await rawRequest('/js/%252e%252e/package.json', 'GET');
  assert.equal(literal.status, 404);
}, { area: 'security' });

test('DB-19', 'State persists across server/pool restart', async () => {
  const rich = buildRichState();
  const put = await putState(rich);
  assert.equal(put.status, 200, put.text);
  const before = await getState();
  assert.equal(before.status, 200);
  assert.deepStrictEqual(before.json.state, normalizeState(rich));

  await ctx.app.close();
  const cfg = ctx.cfg;
  const dbConfig = ctx.dbConfig;
  const next = await appMod.createFinLensServer({ dbConfig, httpPort: 0, httpHost: '127.0.0.1' });
  ctx.app = next;
  assert.notEqual(next.port, 0);

  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.dbName, 'finlens_test');

  const after = await getState();
  assert.equal(after.status, 200);
  assert.equal(after.json.empty, false);
  assert.deepStrictEqual(after.json.state, before.json.state);
  assert.equal(after.json.storage.updatedAt, before.json.storage.updatedAt);
  assert.equal(after.json.storage.bytes, before.json.storage.bytes);

  const counts = await sql('SELECT (SELECT COUNT(*) FROM statements) AS stmts, (SELECT COUNT(*) FROM transactions) AS txns, (SELECT COUNT(*) FROM rules) AS rules, (SELECT COUNT(*) FROM custom_categories) AS cats');
  assert.equal(Number(counts[0].stmts), rich.statements.length);
  assert.equal(Number(counts[0].txns), rich.statements.reduce((n, s) => n + s.transactions.length, 0));
  assert.equal(Number(counts[0].rules), rich.rules.length);
  assert.equal(Number(counts[0].cats), rich.customCategories.length);
  assert.equal(cfg.db.name, 'finlens_test', 'tests run with FINLENS_DB_NAME=finlens_test');
}, { area: 'persistence' });

test('DB-20', 'Lock contention returns 503 db_busy, concurrent GET is not blocked, then writes succeed', async () => {
  const stateA = buildRichState();
  stateA.settings.theme = 'light';
  stateA.settings.activeMonth = '2025-10';
  stateA.statements[0].transactions[0].description = 'State A first transaction';
  const stateB = buildRichState();
  stateB.settings.theme = 'system';
  stateB.settings.activeMonth = '2025-12';
  stateB.statements[0].transactions[0].description = 'State B first transaction';

  const putA = await putState(stateA);
  assert.equal(putA.status, 200, putA.text);
  assert.deepStrictEqual((await getState()).json.state, normalizeState(stateA));

  const conn = await ctx.adminPool.getConnection();
  try {
    const [lockRows] = await conn.query("SELECT GET_LOCK('finlens_state_write', 0) AS g");
    assert.equal(Number(lockRows[0].g), 1, 'test should acquire the named lock');

    const started = Date.now();
    const putPromise = putState(stateB);
    await delay(400);
    const duringRes = await getState();
    assert.equal(duringRes.status, 200);
    assert.deepStrictEqual(duringRes.json.state, normalizeState(stateA), 'GET during locked PUT sees previous committed state');
    assert.ok(Date.now() - started < 5000, 'GET during locked PUT must not block');

    const putB = await putPromise;
    assert.equal(putB.status, 503, putB.text);
    assert.equal(putB.json.ok, false);
    assert.equal(putB.json.error.code, 'db_busy');
    assert.ok(Date.now() - started >= 9000, 'lock wait should honor the 10s GET_LOCK timeout');

    await conn.query("SELECT RELEASE_LOCK('finlens_state_write') AS r");
    const afterFail = await getState();
    assert.deepStrictEqual(afterFail.json.state, normalizeState(stateA), 'failed locked PUT must not partially commit');

    const putOk = await putState(stateB);
    assert.equal(putOk.status, 200, putOk.text);
    const final = await getState();
    assert.deepStrictEqual(final.json.state, normalizeState(stateB));
  } finally {
    try { await conn.query("SELECT RELEASE_LOCK('finlens_state_write')"); } catch (e) { /* ignore */ }
    conn.release();
  }
}, { area: 'concurrency' });

test('DB-21', 'Sequential and overlapping PUTs leave one complete, consistent final state', async () => {
  const stateA = buildRichState();
  stateA.settings.theme = 'light';
  stateA.rules = stateA.rules.slice(0, 2);
  stateA.statements = stateA.statements.slice(0, 3);
  const stateB = buildRichState();
  stateB.settings.theme = 'dark';
  stateB.statements = stateB.statements.slice(0, 2);
  stateB.customCategories = stateB.customCategories.slice(0, 1);

  const seqA = await putState(stateA);
  assert.equal(seqA.status, 200, seqA.text);
  const seqB = await putState(stateB);
  assert.equal(seqB.status, 200, seqB.text);
  let get = await getState();
  assert.deepStrictEqual(get.json.state, normalizeState(stateB), 'sequential PUTs: final state is last write');

  const [resA, resB] = await Promise.all([putState(stateA), putState(stateB)]);
  assert.equal(resA.status, 200, resA.text);
  assert.equal(resB.status, 200, resB.text);
  get = await getState();
  const expectedB = normalizeState(stateB);
  const expectedA = normalizeState(stateA);
  const finalState = get.json.state;
  const isA = isDeepStrictEqual(finalState, expectedA);
  const isB = isDeepStrictEqual(finalState, expectedB);
  assert.ok(isA || isB, 'overlapping PUTs must leave either complete state A or B, not a mix');

  const chosen = isA ? stateA : stateB;
  const counts = await sql('SELECT (SELECT COUNT(*) FROM statements) AS stmts, (SELECT COUNT(*) FROM transactions) AS txns, (SELECT COUNT(*) FROM rules) AS rules, (SELECT COUNT(*) FROM custom_categories) AS cats');
  assert.equal(Number(counts[0].stmts), chosen.statements.length);
  assert.equal(Number(counts[0].txns), chosen.statements.reduce((n, s) => n + s.transactions.length, 0));
  assert.equal(Number(counts[0].rules), chosen.rules.length);
  assert.equal(Number(counts[0].cats), chosen.customCategories.length);

  // restore the full rich state for subsequent checks
  const restore = await putState(buildRichState());
  assert.equal(restore.status, 200, restore.text);
}, { area: 'concurrency' });

test('DB-22', 'Admin status reports non-secret managed instance and database information', async () => {
  const status = await admin.managedStatus();
  assert.equal(status.ok, true);
  assert.equal(status.external, false);
  assert.equal(status.initialized, true);
  assert.equal(status.running, true);
  assert.equal(status.host, '127.0.0.1');
  assert.equal(status.port, 3307);
  assert.equal(status.dataDir, ctx.cfg.mysql.dataDir);
  assert.match(String(status.serverVersion), /^8\.0\./);
  assert.equal(status.databases.finlens, true);
  assert.equal(status.databases.finlens_test, true);
  assert.equal(status.databases.finlens_e2e, true);
  assert.ok(status.userHosts.includes('127.0.0.1'));
  assert.ok(status.userHosts.includes('localhost'));
  assert.equal(status.schemaVersion, 1);
  const serialized = JSON.stringify(status);
  assert.ok(!/password/i.test(serialized), 'status must not contain password keys');
  assert.ok(!serialized.includes(ctx.cfg.db.password), 'status must not contain the app password');

  const pong = await db.ping(ctx.adminPool);
  assert.equal(pong, true);
  const info = await db.dbInfo(ctx.adminPool);
  assert.equal(info.database, 'finlens_test');
  assert.match(String(info.serverVersion), /^8\.0\./);

  const storageInfo = await ctx.app.storageInfo(ctx.user.id);
  const get = await getState();
  assert.equal(storageInfo.engine, 'mysql');
  assert.equal(storageInfo.database, 'finlens_test');
  assert.equal(storageInfo.host, '127.0.0.1');
  assert.equal(storageInfo.port, 3307);
  assert.equal(storageInfo.schemaVersion, 1);
  assert.equal(storageInfo.bytes, get.json.storage.bytes);
  assert.equal(storageInfo.updatedAt, get.json.storage.updatedAt);
  assert.ok(!JSON.stringify(storageInfo).includes(ctx.cfg.db.password));
  assert.ok(!/password/i.test(JSON.stringify(storageInfo)));
}, { area: 'admin' });

test('DB-23', 'DB unavailable reports 503 db_unavailable for health and state without leaking secrets', async () => {
  const app2 = await appMod.createFinLensServer({ dbConfig: ctx.dbConfig, httpPort: 0, httpHost: '127.0.0.1' });
  try {
    await app2.pool.end();
    const health = await fetch(app2.url + '/api/health');
    const hText = await health.text();
    assert.equal(health.status, 503);
    const hJson = JSON.parse(hText);
    assert.equal(hJson.ok, false);
    assert.equal(hJson.error.code, 'db_unavailable');
    assert.ok(typeof hJson.error.message === 'string' && hJson.error.message.length > 0);
    assert.ok(!/password/i.test(hText));
    assert.ok(!hText.includes(ctx.cfg.db.password));

    const stateRes = await fetch(app2.url + '/api/state', { headers: { Cookie: ctx.userCookie } });
    const sText = await stateRes.text();
    assert.ok([500, 503].includes(stateRes.status), 'state failure status ' + stateRes.status);
    const sJson = JSON.parse(sText);
    assert.equal(sJson.ok, false);
    assert.ok(['db_unavailable', 'db_error'].includes(sJson.error.code));
    assert.ok(!/password/i.test(sText));
    assert.ok(!sText.includes(ctx.cfg.db.password));
  } finally {
    await app2.close();
  }
}, { area: 'api' });

test('DB-24', 'Fresh schema settings includes selected_months JSON NULL and sidebar_mode VARCHAR(12) default expanded', async () => {
  const cols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, IS_NULLABLE AS isNullable, COLUMN_DEFAULT AS colDefault, CHARACTER_MAXIMUM_LENGTH AS maxLen FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings' ORDER BY ORDINAL_POSITION");
  const byName = {};
  cols.forEach((c) => { byName[String(c.name).toLowerCase()] = c; });
  assert.ok(byName.selected_months, 'selected_months column exists');
  assert.equal(String(byName.selected_months.dataType).toLowerCase(), 'json');
  assert.equal(byName.selected_months.isNullable, 'YES');
  assert.equal(byName.selected_months.colDefault, null);
  assert.ok(byName.sidebar_mode, 'sidebar_mode column exists');
  assert.equal(String(byName.sidebar_mode.dataType).toLowerCase(), 'varchar');
  assert.equal(Number(byName.sidebar_mode.maxLen), 12);
  assert.equal(byName.sidebar_mode.isNullable, 'NO');
  assert.equal(byName.sidebar_mode.colDefault, 'expanded');
  ['id', 'theme', 'date_order', 'active_month', 'account_label', 'updated_at'].forEach((n) => {
    assert.ok(byName[n], 'base column missing: ' + n);
  });

  // ensureSchema is idempotent and keeps both columns.
  await db.ensureSchema(ctx.adminPool);
  await db.ensureSchema(ctx.adminPool);
  const after = await sql("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings'");
  const names = after.map((r) => String(r.name).toLowerCase());
  assert.ok(names.includes('selected_months'));
  assert.ok(names.includes('sidebar_mode'));
  assert.equal(names.length, cols.length);
}, { area: 'schema' });

test('DB-25', 'ensureSchema migrates an existing settings table without the new columns additively, preserving data', async () => {
  const [{ c: stmtBefore }] = await sql('SELECT COUNT(*) AS c FROM statements');
  const beforeCols = await sql("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings'");
  assert.ok(beforeCols.some((c) => String(c.name).toLowerCase() === 'selected_months'));
  assert.ok(beforeCols.some((c) => String(c.name).toLowerCase() === 'sidebar_mode'));

  // Simulate the pre-upgrade settings table (base columns only) with an existing row.
  await sql('ALTER TABLE settings DROP COLUMN selected_months, DROP COLUMN sidebar_mode');
  const droppedCols = await sql("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings'");
  const droppedNames = droppedCols.map((c) => String(c.name).toLowerCase());
  assert.ok(!droppedNames.includes('selected_months'));
  assert.ok(!droppedNames.includes('sidebar_mode'));
  await sql('DELETE FROM settings WHERE id = 1');
  await sql("INSERT INTO settings (id, theme, date_order, active_month, account_label) VALUES (1, 'light', 'MDY', '2025-10', 'Legacy account label')");
  const legacyRow = await sql('SELECT theme, date_order, active_month, account_label FROM settings WHERE id = 1');
  assert.equal(legacyRow.length, 1);
  assert.equal(legacyRow[0].theme, 'light');

  // ensureSchema adds the columns without destroying existing rows.
  await db.ensureSchema(ctx.adminPool);
  const migratedCols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, COLUMN_DEFAULT AS colDefault, IS_NULLABLE AS isNullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'settings'");
  const migrated = {};
  migratedCols.forEach((c) => { migrated[String(c.name).toLowerCase()] = c; });
  assert.ok(migrated.selected_months, 'selected_months added');
  assert.equal(String(migrated.selected_months.dataType).toLowerCase(), 'json');
  assert.equal(migrated.selected_months.isNullable, 'YES');
  assert.ok(migrated.sidebar_mode, 'sidebar_mode added');
  assert.equal(String(migrated.sidebar_mode.dataType).toLowerCase(), 'varchar');
  assert.equal(migrated.sidebar_mode.colDefault, 'expanded');
  assert.equal(migrated.sidebar_mode.isNullable, 'NO');

  const rows = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM settings WHERE id = 1');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].theme, 'light');
  assert.equal(rows[0].date_order, 'MDY');
  assert.equal(rows[0].active_month, '2025-10');
  assert.equal(rows[0].account_label, 'Legacy account label');
  assert.equal(rows[0].selected_months, null);
  assert.equal(rows[0].sidebar_mode, 'expanded');

  const read = await db.readState(ctx.adminPool, ctx.user.id);
  assert.equal(read.state.settings.theme, 'dark', 'user settings are read from user_settings, not legacy settings');
  assert.equal(read.state.settings.dateOrder, 'MDY');
  assert.equal(read.state.settings.activeMonth, '2025-11');
  assert.equal(read.state.settings.accountLabel, 'HDFC ••••4821 (₹ test profile)');
  assert.deepStrictEqual(read.state.settings.selectedMonths, []);
  assert.equal(read.state.settings.sidebarMode, 'expanded');

  // Re-running ensureSchema is idempotent and leaves the migrated data untouched.
  await db.ensureSchema(ctx.adminPool);
  const rowsAgain = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM settings WHERE id = 1');
  assert.equal(rowsAgain.length, 1);
  assert.equal(rowsAgain[0].theme, 'light');
  assert.equal(rowsAgain[0].account_label, 'Legacy account label');
  assert.equal(rowsAgain[0].sidebar_mode, 'expanded');
  const [{ c: stmtAfter }] = await sql('SELECT COUNT(*) AS c FROM statements');
  assert.equal(Number(stmtAfter), Number(stmtBefore), 'statements must be preserved by the settings migration');

  await db.resetState(ctx.adminPool, ctx.user.id);
}, { area: 'schema' });

test('DB-26', 'New settings fields round-trip through PUT/GET, missing fields default on read/write, DELETE reset restores defaults', async () => {
  const resetFirst = await api('DELETE', '/api/state');
  assert.equal(resetFirst.status, 200);

  const state = buildRichState();
  state.settings.selectedMonths = ['2025-12', '2025-11'];
  state.settings.sidebarMode = 'compact';
  assert.equal(storage.validateState(state).ok, true);
  const put = await putState(state);
  assert.equal(put.status, 200, put.text);
  assert.equal(put.json.ok, true);
  const get = await getState();
  assert.equal(get.status, 200);
  assert.deepStrictEqual(get.json.state.settings.selectedMonths, ['2025-12', '2025-11']);
  assert.equal(get.json.state.settings.sidebarMode, 'compact');
  assert.deepStrictEqual(get.json.state, normalizeState(state));
  const stored = await sql('SELECT selected_months, sidebar_mode FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.deepStrictEqual(parseJsonColumn(stored[0].selected_months), ['2025-12', '2025-11']);
  assert.equal(stored[0].sidebar_mode, 'compact');

  // Order is preserved; expanded is stored explicitly.
  const reversed = clone(state);
  reversed.settings.selectedMonths = ['2025-11', '2025-12'];
  reversed.settings.sidebarMode = 'expanded';
  assert.equal((await putState(reversed)).status, 200);
  const get2 = await getState();
  assert.deepStrictEqual(get2.json.state.settings.selectedMonths, ['2025-11', '2025-12']);
  assert.equal(get2.json.state.settings.sidebarMode, 'expanded');

  // Legacy payloads without the new fields are accepted and default on read.
  const legacy = clone(state);
  delete legacy.settings.selectedMonths;
  delete legacy.settings.sidebarMode;
  assert.equal(storage.validateState(legacy).ok, true);
  const legacyPut = await putState(legacy);
  assert.equal(legacyPut.status, 200, legacyPut.text);
  const get3 = await getState();
  assert.deepStrictEqual(get3.json.state.settings.selectedMonths, []);
  assert.equal(get3.json.state.settings.sidebarMode, 'expanded');
  const stored3 = await sql('SELECT selected_months, sidebar_mode FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.deepStrictEqual(parseJsonColumn(stored3[0].selected_months), []);
  assert.equal(stored3[0].sidebar_mode, 'expanded');

  // Explicit empty selectedMonths is valid and persists.
  const emptySel = clone(state);
  emptySel.settings.selectedMonths = [];
  emptySel.settings.sidebarMode = 'compact';
  assert.equal((await putState(emptySel)).status, 200);
  const get4 = await getState();
  assert.deepStrictEqual(get4.json.state.settings.selectedMonths, []);
  assert.equal(get4.json.state.settings.sidebarMode, 'compact');

  // A separate pool reads the same persisted values (not request-cached).
  const readPool = db.createPool(ctx.dbConfig);
  try {
    const persisted = await db.readState(readPool, ctx.user.id);
    assert.deepStrictEqual(persisted.state.settings.selectedMonths, []);
    assert.equal(persisted.state.settings.sidebarMode, 'compact');
  } finally {
    await readPool.end();
  }

  // Invalid values are rejected and leave the stored settings unchanged.
  const beforeInvalid = await getState();
  await expectInvalidState((s) => { s.settings.selectedMonths = ['2025-11', '2025-11']; }, 'Duplicate selected month', 'duplicate selectedMonths');
  await expectInvalidState((s) => { s.settings.selectedMonths = '2025-11'; }, 'Invalid selected months setting', 'non-array selectedMonths');
  await expectInvalidState((s) => { s.settings.sidebarMode = 'hidden'; }, 'Invalid sidebar mode setting', 'bad sidebarMode');
  const afterInvalid = await getState();
  assert.deepStrictEqual(afterInvalid.json.state.settings, beforeInvalid.json.state.settings);

  // DELETE reset restores defaults in API responses, DB columns and fresh reads.
  const reset = await api('DELETE', '/api/state');
  assert.equal(reset.status, 200);
  assert.equal(reset.json.ok, true);
  assert.equal(reset.json.empty, true);
  assert.deepStrictEqual(reset.json.state, storage.defaultState());
  assert.deepStrictEqual(reset.json.state.settings.selectedMonths, []);
  assert.equal(reset.json.state.settings.sidebarMode, 'expanded');
  const afterReset = await getState();
  assert.deepStrictEqual(afterReset.json.state.settings.selectedMonths, []);
  assert.equal(afterReset.json.state.settings.sidebarMode, 'expanded');
  const storedReset = await sql('SELECT selected_months, sidebar_mode FROM user_settings WHERE user_id = ?', [ctx.user.id]);
  assert.deepStrictEqual(parseJsonColumn(storedReset[0].selected_months), []);
  assert.equal(storedReset[0].sidebar_mode, 'expanded');
  const resetPool = db.createPool(ctx.dbConfig);
  try {
    const persistedReset = await db.readState(resetPool, ctx.user.id);
    assert.deepStrictEqual(persistedReset.state.settings.selectedMonths, []);
    assert.equal(persistedReset.state.settings.sidebarMode, 'expanded');
  } finally {
    await resetPool.end();
  }
}, { area: 'persistence' });

test('DB-27', 'Auth status, bootstrap admin only once, register/login/logout/me, duplicate email and generic login errors', async () => {
  await resetAllAndClear();

  const status0 = await api('GET', '/api/auth/status', { auth: false });
  assert.equal(status0.status, 200);
  assert.equal(status0.json.ok, true);
  assert.equal(status0.json.hasUsers, false);
  assert.equal(status0.json.hasAdmin, false);

  const me0 = await api('GET', '/api/auth/me', { auth: false });
  assert.equal(me0.status, 401);
  assert.equal(me0.json.error.code, 'unauthenticated');
  const state0 = await api('GET', '/api/state', { auth: false });
  assert.equal(state0.status, 401);
  assert.equal(state0.json.error.code, 'unauthenticated');
  const put0 = await api('PUT', '/api/state', { auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: storage.defaultState() }) });
  assert.equal(put0.status, 401);
  const del0 = await api('DELETE', '/api/state', { auth: false });
  assert.equal(del0.status, 401);

  const reg = await registerViaApi('Alice@Example.Test', { name: 'Alice', password: 'UserPass123!' });
  assert.equal(reg.res.status, 200, reg.res.text);
  assert.equal(reg.res.json.ok, true);
  assert.equal(reg.res.json.user.role, 'user');
  assert.equal(reg.res.json.user.status, 'active');
  assert.equal(reg.res.json.user.email, 'alice@example.test');
  assert.ok(reg.cookie && reg.token);
  assert.ok(!reg.res.text.includes('password'));
  assert.ok(!reg.res.text.includes('scrypt'));

  const status1 = await api('GET', '/api/auth/status', { auth: false });
  assert.equal(status1.json.hasUsers, true);
  assert.equal(status1.json.hasAdmin, false);

  const me1 = await api('GET', '/api/auth/me', { auth: false, cookie: reg.cookie });
  assert.equal(me1.status, 200);
  assert.equal(me1.json.user.id, reg.user.id);
  assert.equal(me1.json.user.role, 'user');

  const dup = await registerViaApi('ALICE@example.test', { name: 'Alice Duplicate', password: 'UserPass123!' });
  assert.equal(dup.res.status, 409, dup.res.text);
  assert.equal(dup.res.json.ok, false);
  assert.equal(dup.res.json.error.code, 'duplicate_email');

  const wrongPass = await loginViaApi('alice@example.test', 'WrongPass999!');
  assert.equal(wrongPass.res.status, 401);
  assert.equal(wrongPass.res.json.error.code, 'invalid_credentials');
  const unknownEmail = await loginViaApi('nobody@example.test', 'WrongPass999!');
  assert.equal(unknownEmail.res.status, 401);
  assert.equal(unknownEmail.res.json.error.code, 'invalid_credentials');
  assert.equal(wrongPass.res.json.error.message, unknownEmail.res.json.error.message, 'login errors must not reveal whether the email exists');

  const adm = await setupAdminViaApi('Admin@Example.Test', { name: 'Boss', password: 'AdminPass123!' });
  assert.equal(adm.res.status, 200, adm.res.text);
  assert.equal(adm.res.json.user.role, 'admin');
  assert.equal(adm.res.json.user.email, 'admin@example.test');
  assert.ok(adm.cookie);
  const status2 = await api('GET', '/api/auth/status', { auth: false });
  assert.equal(status2.json.hasUsers, true);
  assert.equal(status2.json.hasAdmin, true);

  const setupAgain = await setupAdminViaApi('another-admin@example.test', { name: 'Another', password: 'AdminPass456!' });
  assert.equal(setupAgain.res.status, 409, setupAgain.res.text);
  assert.equal(setupAgain.res.json.error.code, 'admin_exists');

  const admLogin = await loginViaApi('admin@example.test', 'AdminPass123!');
  assert.equal(admLogin.res.status, 200, admLogin.res.text);
  assert.equal(admLogin.res.json.user.role, 'admin');
  assert.ok(admLogin.cookie && admLogin.cookie !== adm.cookie);
  const admMe = await api('GET', '/api/auth/me', { auth: false, cookie: admLogin.cookie });
  assert.equal(admMe.status, 200);
  assert.equal(admMe.json.user.id, adm.user.id);

  const logout = await api('POST', '/api/auth/logout', { auth: false, cookie: admLogin.cookie });
  assert.equal(logout.status, 200);
  assert.equal(logout.json.ok, true);
  const clearSetCookie = setCookiesFrom(logout).join('; ');
  assert.match(clearSetCookie, /finlens_session=/);
  assert.match(clearSetCookie, /Max-Age=0/);
  const meAfterLogout = await api('GET', '/api/auth/me', { auth: false, cookie: admLogin.cookie });
  assert.equal(meAfterLogout.status, 401, 'logout deletes the session');
  const loginAgain = await loginViaApi('admin@example.test', 'AdminPass123!');
  assert.equal(loginAgain.res.status, 200);

  ctx.user = reg.user;
  ctx.userCookie = reg.cookie;
  ctx.adminUser = adm.user;
  ctx.adminCookie = loginAgain.cookie;
}, { area: 'auth' });

test('DB-28', 'Registration validation, scrypt password hashing, session cookie attributes, token hashing and expiry', async () => {
  await resetAllAndClear();
  const invalidCases = [
    ['short password', { name: 'Short', email: 'short@example.test', password: '1234567' }],
    ['long password', { name: 'Long', email: 'long@example.test', password: 'x'.repeat(129) }],
    ['non-string password', { name: 'Type', email: 'type@example.test', password: 12345678 }],
    ['bad email', { name: 'Bad Email', email: 'not-an-email', password: 'ValidPass123!' }],
    ['long name', { name: 'n'.repeat(121), email: 'longname@example.test', password: 'ValidPass123!' }],
    ['non-string name', { name: 42, email: 'nonstring@example.test', password: 'ValidPass123!' }],
    ['missing password', { name: 'Missing', email: 'missing@example.test' }]
  ];
  for (const [label, body] of invalidCases) {
    const res = await api('POST', '/api/auth/register', { auth: false, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(res.status, 400, label + ': ' + res.text);
    assert.equal(res.json.ok, false, label);
    assert.equal(res.json.error.code, 'invalid_input', label);
  }
  const invalidWrongContentType = await api('POST', '/api/auth/register', { auth: false, headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(invalidWrongContentType.status, 415);
  assert.equal(invalidWrongContentType.json.error.code, 'unsupported_media_type');
  const [{ c: usersAfterInvalid }] = await sql('SELECT COUNT(*) AS c FROM users');
  assert.equal(Number(usersAfterInvalid), 0, 'invalid registrations must not create users');

  const password = 'CorrectHorse9!';
  const reg = await registerViaApi('Mixed.Case@Example.Test', { name: 'Mixed Case', password });
  assert.equal(reg.res.status, 200, reg.res.text);
  assert.equal(reg.user.email, 'mixed.case@example.test');
  assert.ok(reg.token);
  assert.ok(!reg.res.text.includes(reg.token), 'session token is not returned in JSON body');
  assert.ok(!reg.res.text.includes(password), 'password is not returned');

  const userCookies = setCookiesFrom(reg.res);
  assert.equal(userCookies.length, 1, 'one session cookie set');
  const cookie = userCookies[0];
  assert.match(cookie, /^finlens_session=[^;]+; HttpOnly; SameSite=Lax; Path=\/; Max-Age=604800$/);
  assert.ok(!/;\s*Secure/i.test(cookie), 'cookie must not set Secure on local HTTP');

  const userRows = await sql('SELECT id, name, email, email_normalized, password_hash, role, status, last_login_at FROM users WHERE id = ?', [reg.user.id]);
  assert.equal(userRows.length, 1);
  assert.equal(userRows[0].email, 'mixed.case@example.test');
  assert.equal(userRows[0].email_normalized, 'mixed.case@example.test');
  assert.equal(userRows[0].role, 'user');
  assert.equal(userRows[0].status, 'active');
  assert.ok(userRows[0].last_login_at instanceof Date, 'last_login_at set after auto-login');
  const hash = String(userRows[0].password_hash);
  assert.match(hash, /^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.notEqual(hash, password);
  assert.ok(!hash.includes(password));
  assert.equal(await authMod.verifyPassword(password, hash), true);
  assert.equal(await authMod.verifyPassword('WrongPassword1!', hash), false);
  assert.equal(await authMod.verifyPassword(password, 'scrypt$bad$format'), false);

  const tokenHash = cryptoMod.createHash('sha256').update(reg.token, 'utf8').digest('hex');
  const sessions = await sql('SELECT token_hash, user_id, created_at, expires_at, last_seen_at FROM user_sessions WHERE user_id = ?', [reg.user.id]);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].token_hash, tokenHash);
  assert.equal(sessions[0].token_hash.length, 64);
  assert.notEqual(sessions[0].token_hash, reg.token, 'only the session token hash is stored');
  assert.ok(!JSON.stringify(sessions[0]).includes(reg.token));
  const ttlMs = sessions[0].expires_at.getTime() - sessions[0].created_at.getTime();
  assert.ok(Math.abs(ttlMs - 7 * 24 * 60 * 60 * 1000) < 5000, 'session expires in 7 days, got ' + ttlMs);
  assert.ok(sessions[0].last_seen_at instanceof Date);

  const me = await api('GET', '/api/auth/me', { auth: false, cookie: reg.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.id, reg.user.id);
  assert.ok(!me.text.includes('password') && !me.text.includes('scrypt'));
  const seenRows = await sql('SELECT last_seen_at FROM user_sessions WHERE token_hash = ?', [tokenHash]);
  assert.ok(seenRows[0].last_seen_at instanceof Date);

  const login2 = await loginViaApi('mixed.case@example.test', password);
  assert.equal(login2.res.status, 200, login2.res.text);
  assert.ok(login2.token && login2.token !== reg.token);
  const tokenHash2 = cryptoMod.createHash('sha256').update(login2.token, 'utf8').digest('hex');
  const logout = await api('POST', '/api/auth/logout', { auth: false, cookie: login2.cookie });
  assert.equal(logout.status, 200);
  const clearCookie = setCookiesFrom(logout).join('; ');
  assert.match(clearCookie, /finlens_session=; HttpOnly; SameSite=Lax; Path=\/; Max-Age=0/);
  const afterLogoutRows = await sql('SELECT token_hash FROM user_sessions WHERE token_hash = ?', [tokenHash2]);
  assert.equal(afterLogoutRows.length, 0, 'logout removes the session row');
  assert.equal((await api('GET', '/api/auth/me', { auth: false, cookie: login2.cookie })).status, 401);

  const login3 = await loginViaApi('mixed.case@example.test', password);
  assert.equal(login3.res.status, 200, login3.res.text);
  const tokenHash3 = cryptoMod.createHash('sha256').update(login3.token, 'utf8').digest('hex');
  await sql("UPDATE user_sessions SET expires_at = '2000-01-01 00:00:00.000' WHERE token_hash = ?", [tokenHash3]);
  const expiredMe = await api('GET', '/api/auth/me', { auth: false, cookie: login3.cookie });
  assert.equal(expiredMe.status, 401, 'expired session is rejected');
  const expiredRows = await sql('SELECT token_hash FROM user_sessions WHERE token_hash = ?', [tokenHash3]);
  assert.equal(expiredRows.length, 0, 'expired session is cleaned up');
}, { area: 'auth' });

test('DB-29', 'Disabled user cannot login or use existing sessions; re-enabling restores access', async () => {
  await resetAllAndClear();
  const adm = await setupAdminViaApi('admin-disable@example.test', { password: 'AdminPass123!' });
  assert.equal(adm.res.status, 200, adm.res.text);
  const reg = await registerViaApi('disabled-user@example.test', { name: 'Disabled User', password: 'UserPass123!' });
  assert.equal(reg.res.status, 200, reg.res.text);
  const user = reg.user;
  const userCookie = reg.cookie;

  const disableRes = await api('PATCH', '/api/admin/users/' + encodeURIComponent(user.id), {
    cookie: adm.cookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'disabled' })
  });
  assert.equal(disableRes.status, 200, disableRes.text);
  assert.equal(disableRes.json.user.status, 'disabled');

  const meDisabled = await api('GET', '/api/auth/me', { auth: false, cookie: userCookie });
  assert.equal(meDisabled.status, 401, 'disabled user existing session rejected');
  const stateDisabled = await api('GET', '/api/state', { auth: false, cookie: userCookie });
  assert.equal(stateDisabled.status, 401);
  const [{ c: sessionCount }] = await sql('SELECT COUNT(*) AS c FROM user_sessions WHERE user_id = ?', [user.id]);
  assert.equal(Number(sessionCount), 0, 'sessions removed when user is disabled');

  const loginCorrect = await loginViaApi('disabled-user@example.test', 'UserPass123!');
  assert.equal(loginCorrect.res.status, 403, loginCorrect.res.text);
  assert.equal(loginCorrect.res.json.error.code, 'account_disabled');
  assert.equal(loginCorrect.cookie, '');
  const loginWrong = await loginViaApi('disabled-user@example.test', 'WrongPass999!');
  assert.equal(loginWrong.res.status, 401, 'wrong password remains generic 401 even when disabled');
  assert.equal(loginWrong.res.json.error.code, 'invalid_credentials');

  const enableRes = await api('PATCH', '/api/admin/users/' + encodeURIComponent(user.id), {
    cookie: adm.cookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'active' })
  });
  assert.equal(enableRes.status, 200, enableRes.text);
  assert.equal(enableRes.json.user.status, 'active');
  const loginAgain = await loginViaApi('disabled-user@example.test', 'UserPass123!');
  assert.equal(loginAgain.res.status, 200, loginAgain.res.text);
  const meAgain = await api('GET', '/api/auth/me', { auth: false, cookie: loginAgain.cookie });
  assert.equal(meAgain.status, 200);
  assert.equal(meAgain.json.user.id, user.id);
}, { area: 'auth' });

test('DB-30', 'Admin gets 403 on /api/state and admin user APIs expose only safe fields', async () => {
  await resetAllAndClear();
  const adm = await setupAdminViaApi('safe-admin@example.test', { name: 'Safe Admin', password: 'AdminPass123!' });
  assert.equal(adm.res.status, 200, adm.res.text);
  const reg = await registerViaApi('safe-user@example.test', { name: 'Safe User', password: 'UserPass123!' });
  assert.equal(reg.res.status, 200, reg.res.text);
  const rich = buildRichState();
  const put = await api('PUT', '/api/state', { cookie: reg.cookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: rich }) });
  assert.equal(put.status, 200, put.text);

  const getStateAsAdmin = await api('GET', '/api/state', { cookie: adm.cookie });
  assert.equal(getStateAsAdmin.status, 403, getStateAsAdmin.text);
  assert.equal(getStateAsAdmin.json.error.code, 'forbidden');
  const putStateAsAdmin = await api('PUT', '/api/state', {
    cookie: adm.cookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: storage.defaultState() })
  });
  assert.equal(putStateAsAdmin.status, 403);
  assert.equal(putStateAsAdmin.json.error.code, 'forbidden');
  const deleteStateAsAdmin = await api('DELETE', '/api/state', { cookie: adm.cookie });
  assert.equal(deleteStateAsAdmin.status, 403);
  assert.equal(deleteStateAsAdmin.json.error.code, 'forbidden');
  const userStateAfter = await api('GET', '/api/state', { cookie: reg.cookie });
  assert.equal(userStateAfter.status, 200);
  assert.deepStrictEqual(userStateAfter.json.state, normalizeState(rich), 'admin state calls must not mutate user data');

  const list = await api('GET', '/api/admin/users', { cookie: adm.cookie });
  assert.equal(list.status, 200, list.text);
  assert.equal(list.json.ok, true);
  assert.ok(Array.isArray(list.json.users));
  assert.equal(list.json.users.length, 2);
  const expectedKeys = ['createdAt', 'email', 'id', 'lastLoginAt', 'name', 'role', 'status', 'updatedAt'];
  for (const u of list.json.users) {
    assert.deepStrictEqual(Object.keys(u).sort(), expectedKeys);
    assert.equal(typeof u.id, 'string');
    assert.equal(typeof u.email, 'string');
    assert.ok(!('password' in u) && !('passwordHash' in u) && !('password_hash' in u));
    assert.ok(!('sessions' in u) && !('token' in u));
  }
  const listText = list.text.toLowerCase();
  for (const forbidden of ['password', 'passwd', 'scrypt', 'token', 'session', 'debit', 'credit', 'balance', 'amount', 'transaction', 'statement']) {
    assert.ok(!listText.includes(forbidden), 'admin user list must not expose "' + forbidden + '"');
  }

  const userList = await api('GET', '/api/admin/users', { cookie: reg.cookie });
  assert.equal(userList.status, 403);
  assert.equal(userList.json.error.code, 'forbidden');
  const unauthList = await api('GET', '/api/admin/users', { auth: false });
  assert.equal(unauthList.status, 401);
  assert.equal(unauthList.json.error.code, 'unauthenticated');
  const userCreate = await api('POST', '/api/admin/users', {
    cookie: reg.cookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Nope', email: 'nope@example.test', password: 'ValidPass123!' })
  });
  assert.equal(userCreate.status, 403);
}, { area: 'auth' });

test('DB-31', 'Admin user CRUD, password reset, delete cleanup, self guards and last-admin guards', async () => {
  await resetAllAndClear();
  const adm = await setupAdminViaApi('admin-a@example.test', { name: 'Admin A', password: 'AdminPass123!' });
  assert.equal(adm.res.status, 200, adm.res.text);
  const adminA = adm.user;
  const adminCookie = adm.cookie;

  const createRes = await api('POST', '/api/admin/users', {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Managed User', email: 'Managed@Example.Test', password: 'ManagedPass1!' })
  });
  assert.equal(createRes.status, 201, createRes.text);
  assert.equal(createRes.json.ok, true);
  const managed = createRes.json.user;
  assert.equal(managed.role, 'user');
  assert.equal(managed.status, 'active');
  assert.equal(managed.email, 'managed@example.test');
  assert.deepStrictEqual(Object.keys(managed).sort(), ['createdAt', 'email', 'id', 'lastLoginAt', 'name', 'role', 'status', 'updatedAt']);

  const createAdminB = await api('POST', '/api/admin/users', {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Admin B', email: 'admin-b@example.test', password: 'AdminBPass1!', role: 'admin' })
  });
  assert.equal(createAdminB.status, 201, createAdminB.text);
  const adminB = createAdminB.json.user;
  assert.equal(adminB.role, 'admin');

  const dup = await api('POST', '/api/admin/users', {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Dup', email: 'MANAGED@example.test', password: 'ManagedPass2!' })
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'duplicate_email');
  for (const [label, body] of [
    ['missing password', { name: 'X', email: 'missingpass@example.test' }],
    ['bad role', { name: 'X', email: 'badrole@example.test', password: 'ValidPass123!', role: 'superuser' }],
    ['bad email', { name: 'X', email: 'bad-email', password: 'ValidPass123!' }]
  ]) {
    const r = await api('POST', '/api/admin/users', { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(r.status, 400, label + ': ' + r.text);
    assert.equal(r.json.error.code, 'invalid_input', label);
  }
  const wrongContentType = await api('POST', '/api/admin/users', { cookie: adminCookie, headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongContentType.status, 415);

  const patchUrl = '/api/admin/users/' + encodeURIComponent(managed.id);
  const patch1 = await api('PATCH', patchUrl, {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Managed Updated', email: 'managed2@example.test', status: 'disabled' })
  });
  assert.equal(patch1.status, 200, patch1.text);
  assert.equal(patch1.json.user.name, 'Managed Updated');
  assert.equal(patch1.json.user.email, 'managed2@example.test');
  assert.equal(patch1.json.user.status, 'disabled');

  const patchBack = await api('PATCH', patchUrl, {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'active', role: 'admin' })
  });
  assert.equal(patchBack.status, 200, patchBack.text);
  assert.equal(patchBack.json.user.role, 'admin');
  const patchBackUser = await api('PATCH', patchUrl, {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'user', password: 'NewManagedPass2!' })
  });
  assert.equal(patchBackUser.status, 200, patchBackUser.text);
  assert.equal(patchBackUser.json.user.role, 'user');
  assert.ok(!patchBackUser.text.toLowerCase().includes('password') && !patchBackUser.text.includes('scrypt'));

  const oldLogin = await loginViaApi('managed2@example.test', 'ManagedPass1!');
  assert.equal(oldLogin.res.status, 401);
  const newLogin = await loginViaApi('managed2@example.test', 'NewManagedPass2!');
  assert.equal(newLogin.res.status, 200, newLogin.res.text);
  assert.equal(newLogin.user.id, managed.id);

  const rich = buildRichState();
  const managedPut = await api('PUT', '/api/state', { cookie: newLogin.cookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: rich }) });
  assert.equal(managedPut.status, 200, managedPut.text);

  const dupPatch = await api('PATCH', patchUrl, {
    cookie: adminCookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ADMIN-A@example.test' })
  });
  assert.equal(dupPatch.status, 409);
  assert.equal(dupPatch.json.error.code, 'duplicate_email');
  const badRolePatch = await api('PATCH', patchUrl, { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'owner' }) });
  assert.equal(badRolePatch.status, 400);
  const badStatusPatch = await api('PATCH', patchUrl, { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'paused' }) });
  assert.equal(badStatusPatch.status, 400);
  const notFoundPatch = await api('PATCH', '/api/admin/users/usr_does_not_exist', { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'X' }) });
  assert.equal(notFoundPatch.status, 404);
  assert.equal(notFoundPatch.json.error.code, 'not_found');
  const notFoundDelete = await api('DELETE', '/api/admin/users/usr_does_not_exist', { cookie: adminCookie });
  assert.equal(notFoundDelete.status, 404);

  const selfPatchUrl = '/api/admin/users/' + encodeURIComponent(adminA.id);
  const selfDemote = await api('PATCH', selfPatchUrl, { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'user' }) });
  assert.equal(selfDemote.status, 409);
  assert.equal(selfDemote.json.error.code, 'self_action_forbidden');
  const selfDisable = await api('PATCH', selfPatchUrl, { cookie: adminCookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'disabled' }) });
  assert.equal(selfDisable.status, 409);
  assert.equal(selfDisable.json.error.code, 'self_action_forbidden');
  const selfDelete = await api('DELETE', selfPatchUrl, { cookie: adminCookie });
  assert.equal(selfDelete.status, 409);
  assert.equal(selfDelete.json.error.code, 'self_delete_forbidden');

  const deleteManaged = await api('DELETE', patchUrl, { cookie: adminCookie });
  assert.equal(deleteManaged.status, 200, deleteManaged.text);
  assert.equal(deleteManaged.json.ok, true);
  assert.equal(deleteManaged.json.deleted.id, managed.id);
  assert.ok(!deleteManaged.text.toLowerCase().includes('password') && !deleteManaged.text.includes('scrypt'));
  const [{ c: managedUsers }] = await sql('SELECT COUNT(*) AS c FROM users WHERE id = ?', [managed.id]);
  assert.equal(Number(managedUsers), 0, 'deleted user removed');
  for (const table of ['statements', 'transactions', 'custom_categories', 'rules', 'user_settings', 'user_sessions']) {
    const [{ c }] = await sql('SELECT COUNT(*) AS c FROM ' + table + ' WHERE user_id = ?', [managed.id]);
    assert.equal(Number(c), 0, table + ' rows removed for deleted user');
  }
  const deletedLogin = await loginViaApi('managed2@example.test', 'NewManagedPass2!');
  assert.equal(deletedLogin.res.status, 401);
  const deletedCookieMe = await api('GET', '/api/auth/me', { auth: false, cookie: newLogin.cookie });
  assert.equal(deletedCookieMe.status, 401);
  const deletedCookieState = await api('GET', '/api/state', { auth: false, cookie: newLogin.cookie });
  assert.equal(deletedCookieState.status, 401);

  // Last active admin guard (direct module call with a non-self actor that is not an active admin).
  await sql("UPDATE users SET status = 'disabled' WHERE id = ?", [adminB.id]);
  await assert.rejects(
    () => authMod.updateUser(ctx.adminPool, adminA.id, adminB.id, { role: 'user' }),
    (err) => err && err.code === 'last_admin_guard' && err.status === 409,
    'last active admin cannot be demoted'
  );
  await assert.rejects(
    () => authMod.updateUser(ctx.adminPool, adminA.id, adminB.id, { status: 'disabled' }),
    (err) => err && err.code === 'last_admin_guard' && err.status === 409,
    'last active admin cannot be disabled'
  );
  await assert.rejects(
    () => authMod.deleteUser(ctx.adminPool, adminA.id, adminB.id),
    (err) => err && err.code === 'last_admin_guard' && err.status === 409,
    'last active admin cannot be deleted'
  );
}, { area: 'auth' });

test('DB-32', 'Two users have isolated state and DELETE /api/state resets only the caller state', async () => {
  await resetAllAndClear();
  const regA = await registerViaApi('iso-a@example.test', { name: 'Iso A', password: 'UserPassA1!' });
  assert.equal(regA.res.status, 200, regA.res.text);
  const regB = await registerViaApi('iso-b@example.test', { name: 'Iso B', password: 'UserPassB1!' });
  assert.equal(regB.res.status, 200, regB.res.text);
  const userA = regA.user;
  const userB = regB.user;
  const richA = buildRichState();
  const stateB = buildSecondUserState();
  assert.equal(storage.validateState(stateB).ok, true, 'second user fixture state validates');

  const putA = await api('PUT', '/api/state', { cookie: regA.cookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: richA }) });
  assert.equal(putA.status, 200, putA.text);
  const getB0 = await api('GET', '/api/state', { cookie: regB.cookie });
  assert.equal(getB0.status, 200);
  assert.equal(getB0.json.empty, true, 'second user starts with default empty state');
  assert.deepStrictEqual(getB0.json.state, storage.defaultState());
  const putB = await api('PUT', '/api/state', { cookie: regB.cookie, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: stateB }) });
  assert.equal(putB.status, 200, putB.text);

  const getA = await api('GET', '/api/state', { cookie: regA.cookie });
  const getB = await api('GET', '/api/state', { cookie: regB.cookie });
  assert.deepStrictEqual(getA.json.state, normalizeState(richA));
  assert.deepStrictEqual(getB.json.state, normalizeState(stateB));

  const countA = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id = ?) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id = ?) AS txns FROM user_settings WHERE user_id = ?', [userA.id, userA.id, userA.id]);
  const countB = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id = ?) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id = ?) AS txns FROM user_settings WHERE user_id = ?', [userB.id, userB.id, userB.id]);
  assert.equal(Number(countA[0].stmts), richA.statements.length);
  assert.equal(Number(countB[0].stmts), 1);
  assert.equal(Number(countA[0].txns), richA.statements.reduce((n, s) => n + s.transactions.length, 0));
  assert.equal(Number(countB[0].txns), 1);
  const settingsCount = await sql('SELECT user_id FROM user_settings WHERE user_id IN (?, ?) ORDER BY user_id', [userA.id, userB.id]);
  assert.equal(settingsCount.length, 2);

  const delA = await api('DELETE', '/api/state', { cookie: regA.cookie });
  assert.equal(delA.status, 200, delA.text);
  assert.deepStrictEqual(delA.json.state, storage.defaultState());
  const getBAfter = await api('GET', '/api/state', { cookie: regB.cookie });
  assert.deepStrictEqual(getBAfter.json.state, normalizeState(stateB), 'DELETE only resets the caller state');
  const getAAfter = await api('GET', '/api/state', { cookie: regA.cookie });
  assert.deepStrictEqual(getAAfter.json.state, storage.defaultState());
  const [{ c: bStmtsAfter }] = await sql('SELECT COUNT(*) AS c FROM statements WHERE user_id = ?', [userB.id]);
  const [{ c: aStmtsAfter }] = await sql('SELECT COUNT(*) AS c FROM statements WHERE user_id = ?', [userA.id]);
  assert.equal(Number(bStmtsAfter), 1);
  assert.equal(Number(aStmtsAfter), 0);

  const delB = await api('DELETE', '/api/state', { cookie: regB.cookie });
  assert.equal(delB.status, 200);
  const getBFinal = await api('GET', '/api/state', { cookie: regB.cookie });
  assert.deepStrictEqual(getBFinal.json.state, storage.defaultState());
}, { area: 'auth' });

test('DB-33', 'Legacy NULL state and legacy settings are claimed only by dahiyaprateek27@gmail.com via registration', async () => {
  await resetAllAndClear();
  await insertLegacyStateFixture();
  const unclaimed = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id IS NULL) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id IS NULL) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id IS NULL) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id IS NULL) AS rules');
  assert.equal(Number(unclaimed[0].stmts), 1);
  assert.equal(Number(unclaimed[0].txns), 2);
  assert.equal(Number(unclaimed[0].cats), 1);
  assert.equal(Number(unclaimed[0].rules), 1);

  const other = await registerViaApi('other-user@example.test', { name: 'Other User', password: 'OtherPass123!' });
  assert.equal(other.res.status, 200, other.res.text);
  const otherState = await api('GET', '/api/state', { cookie: other.cookie });
  assert.equal(otherState.json.empty, true, 'non-owner gets default empty state');
  assert.deepStrictEqual(otherState.json.state, storage.defaultState());
  const stillNull = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id IS NULL) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id IS NULL) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id IS NULL) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id IS NULL) AS rules');
  assert.equal(Number(stillNull[0].stmts), 1);
  assert.equal(Number(stillNull[0].txns), 2);
  assert.equal(Number(stillNull[0].cats), 1);
  assert.equal(Number(stillNull[0].rules), 1);
  const [{ c: otherSettings }] = await sql('SELECT COUNT(*) AS c FROM user_settings WHERE user_id = ?', [other.user.id]);
  assert.equal(Number(otherSettings), 0, 'non-owner does not get legacy settings copied');

  const owner = await registerViaApi('DahiyaPrateek27@Gmail.Com', { name: 'Owner', password: 'OwnerPass123!' });
  assert.equal(owner.res.status, 200, owner.res.text);
  assert.equal(owner.user.email, authMod.LEGACY_OWNER_EMAIL);
  assert.equal(owner.user.role, 'user');
  const ownerStateRes = await api('GET', '/api/state', { cookie: owner.cookie });
  assert.equal(ownerStateRes.status, 200, ownerStateRes.text);
  assert.equal(ownerStateRes.json.empty, false);
  const ownerState = ownerStateRes.json.state;
  assert.equal(ownerState.statements.length, 1);
  assert.equal(ownerState.statements[0].id, 'st_legacy_2025_10');
  assert.equal(ownerState.statements[0].transactions.length, 2);
  assert.equal(ownerState.customCategories.length, 1);
  assert.equal(ownerState.rules.length, 1);
  assert.equal(ownerState.settings.theme, 'dark');
  assert.equal(ownerState.settings.dateOrder, 'MDY');
  assert.equal(ownerState.settings.activeMonth, '2025-11');
  assert.equal(ownerState.settings.accountLabel, 'Legacy Label');
  assert.deepStrictEqual(ownerState.settings.selectedMonths, ['2025-11', '2025-10']);
  assert.equal(ownerState.settings.sidebarMode, 'compact');

  const ownerRows = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id = ?) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id = ?) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id = ?) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id = ?) AS rules', [owner.user.id, owner.user.id, owner.user.id, owner.user.id]);
  assert.equal(Number(ownerRows[0].stmts), 1);
  assert.equal(Number(ownerRows[0].txns), 2);
  assert.equal(Number(ownerRows[0].cats), 1);
  assert.equal(Number(ownerRows[0].rules), 1);
  const [{ c: legacyLeft }] = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id IS NULL) + (SELECT COUNT(*) FROM transactions WHERE user_id IS NULL) + (SELECT COUNT(*) FROM custom_categories WHERE user_id IS NULL) + (SELECT COUNT(*) FROM rules WHERE user_id IS NULL) AS c');
  assert.equal(Number(legacyLeft), 0, 'all legacy state rows claimed');
  const legacySettings = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM settings WHERE id = 1');
  assert.equal(legacySettings.length, 1, 'legacy settings table retained as migration source');
  assert.equal(legacySettings[0].theme, 'dark');
  assert.deepStrictEqual(parseJsonColumn(legacySettings[0].selected_months), ['2025-11', '2025-10']);

  const otherStateAgain = await api('GET', '/api/state', { cookie: other.cookie });
  assert.deepStrictEqual(otherStateAgain.json.state, storage.defaultState(), 'other user remains empty after owner claim');

  const conn = await ctx.adminPool.getConnection();
  try {
    await conn.beginTransaction();
    const claimAgain = await authMod.claimLegacyState(conn, owner.user.id, authMod.LEGACY_OWNER_EMAIL);
    await conn.commit();
    assert.equal(claimAgain.claimed, true);
    assert.equal(claimAgain.settingsCopied, false, 'claim is idempotent for settings');
    assert.deepStrictEqual(claimAgain.counts, { statements: 0, transactions: 0, customCategories: 0, rules: 0 });
  } finally {
    conn.release();
  }
  const [{ c: ownerSettingsCount }] = await sql('SELECT COUNT(*) AS c FROM user_settings WHERE user_id = ?', [owner.user.id]);
  assert.equal(Number(ownerSettingsCount), 1);
}, { area: 'legacy' });

test('DB-34', 'Admin-created owner account claims legacy data, but admin accounts never claim legacy data', async () => {
  await resetAllAndClear();
  await insertLegacyStateFixture();
  const adm = await setupAdminViaApi('legacy-admin@example.test', { name: 'Legacy Admin', password: 'AdminPass123!' });
  assert.equal(adm.res.status, 200, adm.res.text);
  const createOwner = await api('POST', '/api/admin/users', {
    cookie: adm.cookie,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Owner Via Admin', email: 'DAHIYAPRATEEK27@GMAIL.COM', password: 'OwnerPass123!' })
  });
  assert.equal(createOwner.status, 201, createOwner.text);
  assert.equal(createOwner.json.user.role, 'user');
  assert.equal(createOwner.json.user.email, authMod.LEGACY_OWNER_EMAIL);
  const ownerLogin = await loginViaApi(authMod.LEGACY_OWNER_EMAIL, 'OwnerPass123!');
  assert.equal(ownerLogin.res.status, 200, ownerLogin.res.text);
  const ownerState = await api('GET', '/api/state', { cookie: ownerLogin.cookie });
  assert.equal(ownerState.status, 200);
  assert.equal(ownerState.json.state.statements.length, 1);
  assert.equal(ownerState.json.state.statements[0].transactions.length, 2);
  assert.equal(ownerState.json.state.customCategories.length, 1);
  assert.equal(ownerState.json.state.rules.length, 1);
  assert.equal(ownerState.json.state.settings.theme, 'dark');
  assert.equal(ownerState.json.state.settings.accountLabel, 'Legacy Label');
  assert.deepStrictEqual(ownerState.json.state.settings.selectedMonths, ['2025-11', '2025-10']);
  assert.equal(ownerState.json.state.settings.sidebarMode, 'compact');
  const adminState = await api('GET', '/api/state', { cookie: adm.cookie });
  assert.equal(adminState.status, 403);

  // Admin accounts (even with the legacy owner email) never claim legacy data.
  await resetAllAndClear();
  await insertLegacyStateFixture();
  const ownerAdmin = await setupAdminViaApi(authMod.LEGACY_OWNER_EMAIL, { name: 'Owner Admin', password: 'AdminPass123!' });
  assert.equal(ownerAdmin.res.status, 200, ownerAdmin.res.text);
  assert.equal(ownerAdmin.user.role, 'admin');
  const stillNull = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id IS NULL) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id IS NULL) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id IS NULL) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id IS NULL) AS rules');
  assert.equal(Number(stillNull[0].stmts), 1);
  assert.equal(Number(stillNull[0].txns), 2);
  assert.equal(Number(stillNull[0].cats), 1);
  assert.equal(Number(stillNull[0].rules), 1);
  const [{ c: adminSettings }] = await sql('SELECT COUNT(*) AS c FROM user_settings WHERE user_id = ?', [ownerAdmin.user.id]);
  assert.equal(Number(adminSettings), 0, 'admin never gets legacy settings');
  const ownerAdminState = await api('GET', '/api/state', { cookie: ownerAdmin.cookie });
  assert.equal(ownerAdminState.status, 403);
  const other = await registerViaApi('other-after-admin@example.test', { name: 'Other', password: 'OtherPass123!' });
  assert.equal(other.res.status, 200, other.res.text);
  const otherState = await api('GET', '/api/state', { cookie: other.cookie });
  assert.deepStrictEqual(otherState.json.state, storage.defaultState());
  const [legacyLeft] = await sql('SELECT (SELECT COUNT(*) FROM statements WHERE user_id IS NULL) AS stmts, (SELECT COUNT(*) FROM transactions WHERE user_id IS NULL) AS txns, (SELECT COUNT(*) FROM custom_categories WHERE user_id IS NULL) AS cats, (SELECT COUNT(*) FROM rules WHERE user_id IS NULL) AS rules');
  assert.equal(Number(legacyLeft.stmts), 1, 'legacy rows stay unclaimed');
  assert.equal(Number(legacyLeft.txns), 2);
  assert.equal(Number(legacyLeft.cats), 1);
  assert.equal(Number(legacyLeft.rules), 1);
}, { area: 'legacy' });

test('DB-35', 'Auth tables, state user_id columns and additive migration are idempotent', async () => {
  await resetAllAndClear();
  const expectedTables = ['users', 'user_sessions', 'user_settings'];
  for (const table of expectedTables) {
    const rows = await sql("SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?", [table]);
    assert.equal(rows.length, 1, table + ' exists');
    assert.equal(rows[0].ENGINE, 'InnoDB', table + ' engine');
    assert.equal(rows[0].TABLE_COLLATION, 'utf8mb4_unicode_ci', table + ' collation');
  }
  const userCols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, IS_NULLABLE AS isNullable, CHARACTER_MAXIMUM_LENGTH AS maxLen, COLUMN_DEFAULT AS colDefault, COLUMN_KEY AS colKey FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'");
  const userColMap = {};
  userCols.forEach((c) => { userColMap[String(c.name).toLowerCase()] = c; });
  for (const name of ['id', 'name', 'email', 'email_normalized', 'password_hash', 'role', 'status', 'created_at', 'updated_at', 'last_login_at']) {
    assert.ok(userColMap[name], 'users column ' + name);
  }
  assert.equal(String(userColMap.id.dataType).toLowerCase(), 'varchar');
  assert.equal(Number(userColMap.id.maxLen), 40);
  assert.equal(userColMap.id.colKey, 'PRI');
  assert.equal(Number(userColMap.email.maxLen), 191);
  assert.equal(Number(userColMap.email_normalized.maxLen), 191);
  assert.equal(Number(userColMap.password_hash.maxLen), 255);
  assert.equal(userColMap.role.colDefault, 'user');
  assert.equal(userColMap.status.colDefault, 'active');
  assert.equal(userColMap.last_login_at.isNullable, 'YES');

  const emailUniques = await sql("SELECT INDEX_NAME AS indexName, NON_UNIQUE AS nonUnique FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME IN ('email','email_normalized') AND NON_UNIQUE = 0");
  assert.ok(emailUniques.length >= 2, 'email and email_normalized are unique');

  const sessionCols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, CHARACTER_MAXIMUM_LENGTH AS maxLen, COLUMN_KEY AS colKey FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions'");
  const sessionMap = {};
  sessionCols.forEach((c) => { sessionMap[String(c.name).toLowerCase()] = c; });
  assert.equal(String(sessionMap.token_hash.dataType).toLowerCase(), 'char');
  assert.equal(Number(sessionMap.token_hash.maxLen), 64);
  assert.equal(sessionMap.token_hash.colKey, 'PRI');
  const sessionFk = await sql("SELECT DELETE_RULE AS deleteRule FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND REFERENCED_TABLE_NAME = 'users'");
  assert.equal(sessionFk.length, 1);
  assert.equal(sessionFk[0].deleteRule, 'CASCADE');

  const settingsCols = await sql("SELECT COLUMN_NAME AS name, COLUMN_KEY AS colKey FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_settings'");
  const settingsMap = {};
  settingsCols.forEach((c) => { settingsMap[String(c.name).toLowerCase()] = c; });
  assert.equal(settingsMap.user_id.colKey, 'PRI');
  for (const name of ['theme', 'date_order', 'active_month', 'account_label', 'selected_months', 'sidebar_mode', 'updated_at']) {
    assert.ok(settingsMap[name], 'user_settings column ' + name);
  }
  const settingsFk = await sql("SELECT DELETE_RULE AS deleteRule FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'user_settings' AND REFERENCED_TABLE_NAME = 'users'");
  assert.equal(settingsFk.length, 1);
  assert.equal(settingsFk[0].deleteRule, 'CASCADE');

  const stateTables = ['statements', 'transactions', 'custom_categories', 'rules'];
  const indexNames = {
    statements: 'idx_statements_user',
    transactions: 'idx_transactions_user',
    custom_categories: 'idx_custom_categories_user',
    rules: 'idx_rules_user'
  };
  for (const table of stateTables) {
    const cols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, IS_NULLABLE AS isNullable, CHARACTER_MAXIMUM_LENGTH AS maxLen FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'user_id'", [table]);
    assert.equal(cols.length, 1, table + ' user_id exists');
    assert.equal(String(cols[0].dataType).toLowerCase(), 'varchar');
    assert.equal(Number(cols[0].maxLen), 40);
    assert.equal(cols[0].isNullable, 'YES', table + ' user_id nullable');
    const idx = await sql("SELECT DISTINCT INDEX_NAME AS indexName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'user_id'", [table]);
    assert.ok(idx.map((r) => String(r.indexName).toLowerCase()).includes(indexNames[table]), table + ' user index exists');
  }

  await sql("INSERT INTO statements (id, user_id, file_name, format, file_size, imported_at, parser, is_sample, report_month, meta, extraction, sort_order) VALUES ('st_migration_probe', NULL, 'migration-probe.pdf', 'pdf', 77, '2026-01-01T00:00:00.000Z', 'pdf/test', 0, '2025-09', '{}', NULL, 0)");
  await sql("INSERT INTO rules (id, user_id, pattern, match_type, direction, category_id, created_at, enabled, sort_index) VALUES ('rule_migration_probe', NULL, 'MIGRATION', 'contains', 'debit', 'rent', '2026-01-01T00:00:00.000Z', 1, 0)");
  for (const table of stateTables) {
    await sql('ALTER TABLE ' + table + ' DROP INDEX ' + indexNames[table] + ', DROP COLUMN user_id');
  }
  for (const table of stateTables) {
    const cols = await sql("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'user_id'", [table]);
    assert.equal(cols.length, 0, table + ' simulated pre-upgrade without user_id');
  }
  await db.ensureSchema(ctx.adminPool);
  for (const table of stateTables) {
    const cols = await sql("SELECT COLUMN_NAME AS name, DATA_TYPE AS dataType, IS_NULLABLE AS isNullable, CHARACTER_MAXIMUM_LENGTH AS maxLen FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'user_id'", [table]);
    assert.equal(cols.length, 1, table + ' user_id re-added');
    assert.equal(String(cols[0].dataType).toLowerCase(), 'varchar');
    assert.equal(Number(cols[0].maxLen), 40);
    assert.equal(cols[0].isNullable, 'YES');
    const idx = await sql("SELECT DISTINCT INDEX_NAME AS indexName FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'user_id'", [table]);
    assert.ok(idx.map((r) => String(r.indexName).toLowerCase()).includes(indexNames[table]), table + ' user index re-added');
  }
  const probeRows = await sql("SELECT id, user_id, file_name FROM statements WHERE id = 'st_migration_probe'");
  assert.equal(probeRows.length, 1, 'existing state row preserved by additive migration');
  assert.equal(probeRows[0].file_name, 'migration-probe.pdf');
  assert.equal(probeRows[0].user_id, null);
  const ruleProbe = await sql("SELECT id, user_id, pattern FROM rules WHERE id = 'rule_migration_probe'");
  assert.equal(ruleProbe.length, 1);
  assert.equal(ruleProbe[0].pattern, 'MIGRATION');
  assert.equal(ruleProbe[0].user_id, null);

  const snapshot = async () => {
    const rows = await sql("SELECT TABLE_NAME AS t, INDEX_NAME AS i FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('statements','transactions','custom_categories','rules','users','user_sessions','user_settings') ORDER BY TABLE_NAME, INDEX_NAME");
    return JSON.stringify(rows);
  };
  const beforeRepeat = await snapshot();
  await db.ensureSchema(ctx.adminPool);
  await db.ensureSchema(ctx.adminPool);
  const afterRepeat = await snapshot();
  assert.equal(afterRepeat, beforeRepeat, 'repeated ensureSchema keeps indexes unchanged');
  const metaRow = await sql("SELECT v FROM meta WHERE k = 'schema_version'");
  assert.equal(metaRow[0].v, '1');

  await db.resetAllData(ctx.adminPool);
}, { area: 'schema' });

/* ------------------------------------------------------------------ */
/* Runner                                                             */
/* ------------------------------------------------------------------ */

async function setup() {
  ctx.cfg = configMod.loadConfig();
  if (ctx.cfg.db.external) {
    throw new Error('DB tests require the managed local MySQL instance (FINLENS_DB_EXTERNAL must be 0).');
  }
  await admin.ensureManagedInstance({ start: true });
  await admin.ensureDatabases({ databases: ['finlens', 'finlens_test', 'finlens_e2e'] });
  ctx.dbConfig = Object.assign({}, ctx.cfg.db, { name: 'finlens_test' });
  await admin.ensureSchemaFor(ctx.dbConfig);
  ctx.adminPool = db.createPool(ctx.dbConfig);
  await db.ensureSchema(ctx.adminPool);
  await db.resetAllData(ctx.adminPool);
  ctx.app = await appMod.createFinLensServer({ dbConfig: ctx.dbConfig, httpPort: 0, httpHost: '127.0.0.1' });
  const health = await api('GET', '/api/health');
  if (health.status !== 200) throw new Error('Test server health check failed: ' + health.status + ' ' + health.text);
  await createRegularTestUser();
}

async function teardown() {
  if (ctx.app) { try { await ctx.app.close(); } catch (e) { /* ignore */ } ctx.app = null; }
  if (ctx.adminPool) { try { await ctx.adminPool.end(); } catch (e) { /* ignore */ } ctx.adminPool = null; }
}

function coverageFromResults(results) {
  const coverage = {};
  for (const r of results) {
    if (!coverage[r.area]) coverage[r.area] = { passed: 0, failed: 0, skipped: 0, tests: [] };
    coverage[r.area][r.status] += 1;
    coverage[r.area].tests.push(r.id);
  }
  return coverage;
}

async function main() {
  const startedAt = Date.now();
  const results = [];
  let setupError = null;
  try {
    await setup();
  } catch (e) {
    setupError = e;
    console.error('Test setup failed: ' + (e && e.message ? e.message : String(e)));
    if (e && e.details) console.error(e.details);
  }

  if (!setupError) {
    for (const t of tests) {
      const t0 = Date.now();
      try {
        await t.fn();
        results.push({ id: t.id, name: t.name, area: t.area, status: 'passed', durationMs: Date.now() - t0 });
        console.log('PASS ' + t.id + ' ' + t.name + ' (' + (Date.now() - t0) + ' ms)');
      } catch (e) {
        const message = String((e && e.stack) || e);
        results.push({ id: t.id, name: t.name, area: t.area, status: 'failed', durationMs: Date.now() - t0, error: message });
        console.log('FAIL ' + t.id + ' ' + t.name + ' (' + (Date.now() - t0) + ' ms)');
        console.log('     ' + String((e && e.message) || e).split('\n').slice(0, 12).join('\n     '));
      }
    }
  }
  await teardown();

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length + (setupError ? 1 : 0);
  const skipped = 0;
  const failures = results.filter((r) => r.status === 'failed').map((r) => ({ test: r.id + ' ' + r.name, message: r.error }));
  if (setupError) failures.push({ test: 'setup', message: String(setupError && setupError.stack ? setupError.stack : setupError) });

  const summary = {
    command: 'node tests/server/run-db-tests.mjs',
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    database: 'finlens_test',
    managedInstance: { host: '127.0.0.1', port: 3307, leftRunning: true },
    passed,
    failed,
    skipped,
    failures,
    coverage: coverageFromResults(results)
  };

  console.log('');
  console.log('Total: ' + passed + ' passed, ' + failed + ' failed, ' + skipped + ' skipped');
  try {
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
    fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(REPORT_PATH, JSON.stringify({ summary: { passed, failed, skipped, durationMs: summary.durationMs }, results }, null, 2) + '\n', 'utf8');
    console.log('Summary written to test-results/db-summary.json');
  } catch (e) {
    console.error('Could not write test summary: ' + e.message);
  }
  process.exitCode = failed > 0 ? 1 : 0;
}

main().then(() => {
  setTimeout(() => process.exit(process.exitCode || 0), 100);
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
