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

const ctx = {
  cfg: null,
  dbConfig: null,
  adminPool: null,
  app: null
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
  if (opts.headers) init.headers = opts.headers;
  if (opts.body !== undefined) init.body = opts.body;
  const res = await fetch(ctx.app.url + apiPath, init);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* not json */ }
  return { status: res.status, headers: res.headers, text, json };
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
  const [{ c: settingsCount }] = await sql('SELECT COUNT(*) AS c FROM settings');
  assert.equal(Number(stmtCount), rich.statements.length);
  assert.equal(Number(txnCount), expectedTotalTxns);
  assert.equal(Number(catCount), rich.customCategories.length);
  assert.equal(Number(ruleCount), rich.rules.length);
  assert.equal(Number(settingsCount), 1);

  const metaRow = await sql("SELECT v FROM meta WHERE k = 'schema_version'");
  assert.equal(metaRow.length, 1);
  assert.equal(metaRow[0].v, '1');

  const settingsRows = await sql('SELECT id, theme, date_order, active_month, account_label, updated_at FROM settings WHERE id = 1');
  assert.equal(settingsRows.length, 1);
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

  const settingsRows = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM settings WHERE id = 1');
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
    const [{ c }] = await sql('SELECT COUNT(*) AS c FROM ' + table);
    assert.equal(Number(c), 0, table + ' must be empty after DELETE');
  }
  const settingsRows = await sql('SELECT theme, date_order, active_month, account_label, selected_months, sidebar_mode FROM settings WHERE id = 1');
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
  const staticPut = await rawRequest('/js/app.js', 'PUT');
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

test('DB-16', 'Static CSS/JS/vendor/font assets served with correct MIME types', async () => {
  const cases = [
    ['/css/style.css', 'text/css; charset=utf-8', 'body'],
    ['/css/dashboard.css', 'text/css; charset=utf-8', ''],
    ['/js/app.js', 'text/javascript; charset=utf-8', 'FinLens'],
    ['/js/storage.js', 'text/javascript; charset=utf-8', 'validateState'],
    ['/js/vendor/chart.umd.min.js', 'text/javascript; charset=utf-8', ''],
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

  for (const p of ['/js/does-not-exist.js', '/css/nope.css', '/nope.html']) {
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
    '/docs/13-mysql-backend.md',
    '/docs/02-data-model.md',
    '/node_modules/mysql2/package.json',
    '/node_modules/mysql2/lib/connection.js',
    '/tests/server/run-db-tests.mjs',
    '/tests/unit/exports.test.mjs',
    '/test-results/unit-summary.json',
    '/.gitignore',
    '/PROMPT.md',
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
    '/css/../server/.env',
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
    '/js/%00app.js',
    '/js/app.js%00.css'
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

  const storageInfo = await ctx.app.storageInfo();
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

    const stateRes = await fetch(app2.url + '/api/state');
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

  const read = await db.readState(ctx.adminPool);
  assert.equal(read.state.settings.theme, 'light');
  assert.equal(read.state.settings.dateOrder, 'MDY');
  assert.equal(read.state.settings.activeMonth, '2025-10');
  assert.equal(read.state.settings.accountLabel, 'Legacy account label');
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

  await db.resetState(ctx.adminPool);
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
  const stored = await sql('SELECT selected_months, sidebar_mode FROM settings WHERE id = 1');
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
  const stored3 = await sql('SELECT selected_months, sidebar_mode FROM settings WHERE id = 1');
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
    const persisted = await db.readState(readPool);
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
  const storedReset = await sql('SELECT selected_months, sidebar_mode FROM settings WHERE id = 1');
  assert.deepStrictEqual(parseJsonColumn(storedReset[0].selected_months), []);
  assert.equal(storedReset[0].sidebar_mode, 'expanded');
  const resetPool = db.createPool(ctx.dbConfig);
  try {
    const persistedReset = await db.readState(resetPool);
    assert.deepStrictEqual(persistedReset.state.settings.selectedMonths, []);
    assert.equal(persistedReset.state.settings.sidebarMode, 'expanded');
  } finally {
    await resetPool.end();
  }
}, { area: 'persistence' });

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
  await db.resetState(ctx.adminPool);
  ctx.app = await appMod.createFinLensServer({ dbConfig: ctx.dbConfig, httpPort: 0, httpHost: '127.0.0.1' });
  const health = await api('GET', '/api/health');
  if (health.status !== 200) throw new Error('Test server health check failed: ' + health.status + ' ' + health.text);
  await ctx.app.resetState();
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
