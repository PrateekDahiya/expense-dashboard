import {
  quietAsync, jsPDF, pdfjs, pdfParser, categoryEngine, utils
} from './load-core.mjs';

export function bufFromString(str) {
  const bytes = new TextEncoder().encode(str);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

export function csvBuffer(rows) {
  return bufFromString(rows.join('\r\n') + '\r\n');
}

export function txn(overrides = {}) {
  const base = {
    id: 'txn_default',
    statementId: 'st_default',
    monthKey: '2025-11',
    date: '2025-11-04',
    dateRaw: '04/11/2025',
    description: 'TEST TRANSACTION',
    debitPaise: 10000,
    creditPaise: 0,
    balancePaise: null,
    balanceRaw: null,
    reference: null,
    raw: {},
    categoryId: 'other-expenses',
    categorySource: 'builtin',
    categoryConfidence: 'high',
    categoryReason: 'test fixture',
    suggestedCategoryId: null,
    clarificationType: null,
    status: 'categorized',
    source: 'builtin',
    categorizedAt: null,
    duplicateSuspect: false,
    duplicateOf: null,
    included: true,
    isSample: false
  };
  return Object.assign(base, overrides);
}

export function makeStatement(opts = {}) {
  const id = opts.id || 'st_default';
  const meta = Object.assign({
    reportMonth: '2025-11',
    periodFrom: '2025-11-01',
    periodTo: '2025-11-30',
    bankName: 'HDFC Bank',
    accountLabel: 'HDFC Bank ••••4321',
    openingBalancePaise: null,
    openingBalanceSource: null,
    closingBalancePaise: null,
    closingBalanceSource: null,
    multiMonth: false
  }, opts.meta || {});
  const transactions = (opts.transactions || []).map(function (t) {
    return Object.assign({}, t, {
      statementId: id,
      monthKey: meta.reportMonth
    });
  });
  return {
    id,
    fileName: opts.fileName || 'statement.csv',
    format: opts.format || 'csv',
    fileSize: opts.fileSize || 0,
    importedAt: opts.importedAt || '2026-01-01T00:00:00.000Z',
    parser: opts.parser || 'test/fixture',
    isSample: !!opts.isSample,
    meta,
    transactions,
    extraction: opts.extraction || { warnings: [], rowIssues: [], pages: null, sheetName: null, layout: 'test/fixture' }
  };
}

export function makeState(opts = {}) {
  const statements = opts.statements || [];
  const settings = Object.assign({
    theme: 'system',
    dateOrder: 'DMY',
    activeMonth: statements.length ? statements[0].meta.reportMonth : null,
    accountLabel: ''
  }, opts.settings || {});
  return {
    schemaVersion: 1,
    statements,
    customCategories: opts.customCategories || [],
    rules: opts.rules || [],
    settings
  };
}

export function workedExampleState(opts = {}) {
  const assertTxn = function (fields) {
    return txn(Object.assign({
      statementId: 'st_worked',
      monthKey: '2025-11',
      categoryConfidence: 'high',
      categoryReason: 'worked example fixture',
      isSample: false
    }, fields));
  };
  let txns = [
    assertTxn({ id: 't_01_salary', date: '2025-11-01', description: 'NEFT CR SALARY NOV 2025 ACME CORP', debitPaise: 0, creditPaise: 5000000, balancePaise: 6000000, categoryId: 'salary', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_02_rent', date: '2025-11-02', description: 'UPI/DR/100001/RENT/HOUSE OWNER/HDFC', debitPaise: 1200000, creditPaise: 0, balancePaise: 4800000, categoryId: 'rent', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_03_tiffin', date: '2025-11-03', description: 'UPI/DR/100002/TIFFIN SERVICE/YESB', debitPaise: 250000, creditPaise: 0, balancePaise: 4550000, categoryId: 'tiffin', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_04_groceries', date: '2025-11-04', description: 'UPI/DR/100003/BLINKIT/YESB', debitPaise: 300000, creditPaise: 0, balancePaise: 4250000, categoryId: 'groceries', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_05_refund', date: '2025-11-05', description: 'UPI/CR/100004/AMAZON REFUND', debitPaise: 0, creditPaise: 120000, balancePaise: 4370000, categoryId: 'refunds', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_06_friend_in', date: '2025-11-06', description: 'UPI/CR/100005/RANDOM PERSON RECEIVED', debitPaise: 0, creditPaise: 200000, balancePaise: 4570000, categoryId: 'personal-transfers-received', categorySource: 'user', source: 'user', clarificationType: 'personal-transfer' }),
    assertTxn({ id: 't_07_friend_out', date: '2025-11-07', description: 'UPI/DR/100006/RANDOM PERSON SENT', debitPaise: 150000, creditPaise: 0, balancePaise: 4420000, categoryId: 'personal-transfers', categorySource: 'user', source: 'user', clarificationType: 'personal-transfer' }),
    assertTxn({ id: 't_08_internal_in', date: '2025-11-08', description: 'UPI/CR/100007/OWN ACCOUNT SWEEP FROM', debitPaise: 0, creditPaise: 500000, balancePaise: 4920000, categoryId: 'internal-transfer', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({ id: 't_09_internal_out', date: '2025-11-09', description: 'UPI/DR/100008/OWN ACCOUNT SWEEP TO', debitPaise: 500000, creditPaise: 0, balancePaise: 4420000, categoryId: 'internal-transfer', categorySource: 'builtin', source: 'builtin' }),
    assertTxn({
      id: 't_10_pending', date: '2025-11-10', description: 'UPI/DR/100009/RANDOM PERSON/HDFC',
      debitPaise: 50000, creditPaise: 0, balancePaise: 4370000,
      status: 'needs_review', categoryId: null, categorySource: null, source: null,
      categoryConfidence: 'low', suggestedCategoryId: 'personal-transfers', clarificationType: 'personal-transfer',
      categoryReason: 'Transfer-like debit with no explicit purpose.'
    })
  ];
  if (opts.resolvePending) {
    txns = txns.map(function (t) {
      if (t.status === 'categorized') return t;
      const updated = categoryEngine.applyUserCategory(t, 'personal-transfers', { customCategories: [] }, { source: 'user', now: '2026-01-01T00:00:00.000Z' });
      return updated || t;
    });
  }
  const statement = makeStatement({
    id: 'st_worked',
    fileName: 'worked-nov-2025.csv',
    format: 'csv',
    meta: {
      reportMonth: '2025-11',
      periodFrom: '2025-11-01',
      periodTo: '2025-11-30',
      openingBalancePaise: 1000000,
      openingBalanceSource: 'statement',
      closingBalancePaise: 4370000,
      closingBalanceSource: 'statement'
    },
    transactions: txns
  });
  return makeState({ statements: [statement] });
}

export function resolvePendingForMonth(state, monthKey, opts = {}) {
  const cloned = JSON.parse(JSON.stringify(state));
  cloned.statements.forEach(function (s) {
    if (!s.meta || s.meta.reportMonth !== monthKey) return;
    s.transactions = s.transactions.map(function (t) {
      if (t.status === 'categorized' && t.categoryId) return t;
      const defaultCat = t.debitPaise > 0
        ? (t.suggestedCategoryId || 'other-expenses')
        : (t.suggestedCategoryId || 'other-credits');
      const updated = categoryEngine.applyUserCategory(t, opts.categoryId || defaultCat, cloned, {
        source: 'user', now: opts.now || '2026-01-01T00:00:00.000Z'
      });
      return updated || t;
    });
  });
  return cloned;
}

export function bigReportState(count = 120) {
  const opening = 10000000;
  let totalCredits = 0;
  let totalDebits = 0;
  const txns = [];
  for (let i = 0; i < count; i++) {
    const day = String((i % 28) + 1).padStart(2, '0');
    const isCredit = i % 5 === 0;
    const debit = isCredit ? 0 : (10000 + i * 137);
    const credit = isCredit ? (500000 + i * 100) : 0;
    totalCredits += credit;
    totalDebits += debit;
    let desc;
    if (i === 3) {
      desc = 'TXN-' + String(i).padStart(3, '0') + ' LONG DESCRIPTION ' + new Array(40).fill('WRAPPEDWORD').join(' ') + ' TAILMARKEND';
    } else if (i === 7) {
      desc = 'TXN-' + String(i).padStart(3, '0') + ' CAFE "QUOTED", COMMA\nSECOND LINE TAILMARKLINE';
    } else {
      desc = 'TXN-' + String(i).padStart(3, '0') + ' UPI/DR/123456/MERCHANT ' + String(i).padStart(3, '0');
    }
    txns.push(txn({
      id: 't_big_' + i,
      date: '2025-11-' + day,
      dateRaw: day + '/11/2025',
      description: desc,
      debitPaise: debit,
      creditPaise: credit,
      balancePaise: null,
      reference: i % 4 === 0 ? 'REF' + i : null,
      categoryId: isCredit ? 'salary' : (i % 3 === 0 ? 'food-dining' : 'groceries'),
      status: 'categorized',
      categorySource: 'builtin',
      source: 'builtin',
      isSample: false
    }));
  }
  const closing = opening + totalCredits - totalDebits;
  const statement = makeStatement({
    id: 'st_big',
    fileName: 'big-nov-2025.csv',
    meta: {
      reportMonth: '2025-11',
      periodFrom: '2025-11-01',
      periodTo: '2025-11-30',
      openingBalancePaise: opening,
      openingBalanceSource: 'statement',
      closingBalancePaise: closing,
      closingBalanceSource: 'statement'
    },
    transactions: txns
  });
  return makeState({ statements: [statement] });
}

/* --------------------------- PDF statement fixtures --------------------------- */

function setCols(doc, y, cols) {
  doc.setFontSize(10);
  doc.text('Date', cols.dateX, y);
  doc.text('Narration', cols.descX, y);
  doc.text('Debit', cols.debitX, y, { align: 'right' });
  doc.text('Credit', cols.creditX, y, { align: 'right' });
  doc.text('Balance', cols.balanceX, y, { align: 'right' });
}

function drawRow(doc, y, cols, date, desc, debit, credit, balance) {
  doc.setFontSize(10);
  doc.text(date, cols.dateX, y);
  doc.text(desc, cols.descX, y);
  if (debit) doc.text(debit, cols.debitX, y, { align: 'right' });
  if (credit) doc.text(credit, cols.creditX, y, { align: 'right' });
  if (balance) doc.text(balance, cols.balanceX, y, { align: 'right' });
}

export function makeColumnPdf() {
  const cols = { dateX: 12, descX: 55, debitX: 175, creditX: 215, balanceX: 255 };
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(10);
  doc.text('HDFC Bank', 12, 12);
  doc.text('Account No: XXXXXX4321', 12, 17);
  doc.text('Statement Period: 01/11/2025 to 30/11/2025', 12, 22);
  doc.text('Opening Balance: 1,25,000.00', 12, 27);
  let y = 42;
  setCols(doc, y, cols);
  y += 8;
  drawRow(doc, y, cols, '04/11/2025', 'UPI/DR/123456/SWIGGY', '245.00', '', '1,24,755.00');
  y += 8;
  doc.setFontSize(10);
  doc.text('SECOND LINE OF NARRATION', cols.descX, y);
  y += 8;
  drawRow(doc, y, cols, '05/11/2025', 'NEFT CR SALARY ACME', '', '50,000.00', '1,74,755.00');

  doc.addPage('a4', 'landscape');
  y = 42;
  setCols(doc, y, cols);
  y += 8;
  drawRow(doc, y, cols, '06/11/2025', 'UPI/DR/654321/RENT/HOUSE OWNER', '18,000.00', '', '1,56,755.00');
  y += 8;
  drawRow(doc, y, cols, '07/11/2025', 'UPI/CR/777/AMAZON REFUND', '', '500.00', '1,57,255.00');
  y += 10;
  doc.setFontSize(10);
  doc.text('Closing Balance: 1,57,255.00', 12, y);
  return doc.output('arraybuffer');
}

export function makeFallbackPdf() {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(10);
  doc.text('HDFC Bank Statement for November 2025', 12, 14);
  doc.text('Statement Period: 01/11/2025 to 30/11/2025', 12, 20);
  const lines = [
    '01/11/2025 NEFT CR SALARY ACME 50000.00Cr 175000.00',
    '02/11/2025 UPI/DR/412345678901/SWIGGY -245.00 174755.00',
    '03/11/2025 NEFT CR REIMBURSEMENT 1000.00 175755.00'
  ];
  let y = 42;
  lines.forEach(function (line) {
    doc.text(line, 12, y);
    y += 9;
  });
  return doc.output('arraybuffer');
}

export function makeBlankPdf() {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  return doc.output('arraybuffer');
}

// Synthetic password-protected text PDF using the same column layout as makeColumnPdf().
// The password is a test-only constant supplied by the caller; never use a real bank password here.
export function makeEncryptedColumnPdf(password) {
  const cols = { dateX: 12, descX: 55, debitX: 175, creditX: 215, balanceX: 255 };
  const doc = new jsPDF({
    orientation: 'landscape', unit: 'mm', format: 'a4',
    encryption: { userPassword: password, ownerPassword: password, userPermissions: ['print'] }
  });
  doc.setFontSize(10);
  doc.text('HDFC Bank', 12, 12);
  doc.text('Account No: XXXXXX4321', 12, 17);
  doc.text('Statement Period: 01/11/2025 to 30/11/2025', 12, 22);
  doc.text('Opening Balance: 1,25,000.00', 12, 27);
  let y = 42;
  setCols(doc, y, cols);
  y += 8;
  drawRow(doc, y, cols, '04/11/2025', 'UPI/DR/123456/SWIGGY', '245.00', '', '1,24,755.00');
  y += 8;
  drawRow(doc, y, cols, '05/11/2025', 'NEFT CR SALARY ACME', '', '50,000.00', '1,74,755.00');
  y += 8;
  drawRow(doc, y, cols, '06/11/2025', 'UPI/DR/654321/RENT/HOUSE OWNER', '18,000.00', '', '1,56,755.00');
  y += 8;
  drawRow(doc, y, cols, '07/11/2025', 'UPI/CR/777/AMAZON REFUND', '', '500.00', '1,57,255.00');
  y += 10;
  doc.text('Closing Balance: 1,57,255.00', 12, y);
  return doc.output('arraybuffer');
}

// Synthetic SBI "Statement Summary" style PDF (portrait A4, 595pt template). Mimics the measured
// x-position bands and the printed summary cross-check without containing any real bank data.
// opts.summaryCredits / opts.summaryDebits / opts.summaryDrCount can override printed summary values
// to exercise the fail-closed cross-check.
export function makeSbiSummaryPdf(opts = {}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const x = { date: 9.5, value: 29, desc: 48.5, ref: 107, debit: 134, credit: 158, balance: 198 };
  const set8 = function () { doc.setFontSize(8); };
  const row = function (y, date, desc, debit, credit, balance) {
    set8();
    doc.text(date, x.date, y);
    doc.text(date, x.value, y);
    doc.text(desc, x.desc, y);
    doc.text('-', x.ref, y);
    doc.text(debit || '-', x.debit, y, { align: 'right' });
    doc.text(credit || '-', x.credit, y, { align: 'right' });
    doc.text(balance, x.balance, y, { align: 'right' });
  };
  doc.setFontSize(10);
  doc.text('State Bank of India', 10, 10);
  doc.setFontSize(8);
  doc.text('Account Number : 12345678901', 120, 14);
  doc.text('Statement From : 01-12-2026 to 31-12-2026', 60, 18);
  doc.text('Balance', x.balance, 35, { align: 'right' });

  let y = 48;
  row(y, '01/12/2026', 'UPI/DR/412345678901/ZEPTO/YESB', '1,250.00', '', '98,750.00');
  y += 5.5; set8(); doc.text('MARKET/PAYMENT', x.desc, y);
  y += 5; doc.text('WDL TFR', x.desc, y);
  y += 5.5;
  row(y, '02/12/2026', 'NEFT CR SALARY ACME CORP', '', '50,000.00', '1,48,750.00');
  doc.text('Page no. 1', 95, 292);

  doc.addPage('a4', 'portrait');
  set8(); doc.text('Balance', x.balance, 18, { align: 'right' });
  let y2 = 30;
  doc.text('JAN 2026', x.desc, y2); // continuation of the NEFT credit across the page break
  y2 += 7;
  row(y2, '03/12/2026', 'UPI/DR/412345678903/RENT/HOUSE OWNER', '18,000.00', '', '1,30,750.00');
  y2 += 5.5; set8(); doc.text('HOUSE OWNER', x.desc, y2);
  y2 += 5.5;
  row(y2, '04/12/2026', 'UPI/DR/412345678904/BIGBASKET/YESB', '750.00', '', '1,30,000.00');

  y2 = 230;
  set8();
  doc.text('Statement Summary : 01-12-2026 To 31-12-2026', 65, y2);
  const labels = ['Brought Forward', 'Dr Count', 'Cr Count', 'Total Debits', 'Total Credits', 'Closing Balance'];
  const labelX = [7.8, 43.8, 63.2, 85.8, 119.6, 162.3];
  const valueX = [13.9, 50.1, 70.5, 92.4, 126.7, 169.0];
  labels.forEach(function (l, i) { doc.text(l, labelX[i], y2 + 10); });
  const values = [
    '1,00,000.00CR', String(opts.summaryDrCount || '3'), String(opts.summaryCrCount || '1'),
    String(opts.summaryDebits || '20,000.00'), String(opts.summaryCredits || '50,000.00'), String(opts.summaryClosing || '1,30,000.00CR')
  ];
  values.forEach(function (v, i) { doc.text(v, valueX[i], y2 + 20); });
  doc.text('Page no. 2', 95, 292);
  return doc.output('arraybuffer');
}

export async function parsePdfQuiet(buffer, options = {}) {
  const opts = Object.assign({ pdfjs, dateOrder: 'DMY' }, options);
  if (!opts.pdfjs) opts.pdfjs = pdfjs;
  return await quietAsync(function () { return pdfParser.parsePdfBuffer(buffer, opts); });
}

export async function extractPdf(bufferOrBytes) {
  const bytes = bufferOrBytes instanceof Uint8Array ? bufferOrBytes : new Uint8Array(bufferOrBytes);
  return await quietAsync(async function () {
    const task = pdfjs.getDocument({ data: bytes, verbosity: 0 });
    const doc = await task.promise;
    const pages = [];
    const textParts = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const it of (tc.items || [])) {
        if (!it || typeof it.str !== 'string') continue;
        const tr = it.transform || [10, 0, 0, 10, 0, 0];
        items.push({
          str: it.str,
          x: tr[4],
          y: tr[5],
          width: typeof it.width === 'number' ? it.width : 0,
          height: typeof it.height === 'number' ? it.height : 0
        });
      }
      const text = items.map(function (i) { return i.str; }).join(' ').replace(/\s+/g, ' ').trim();
      pages.push({ pageNumber: p, width: vp.width, height: vp.height, text, items });
      textParts.push(text);
    }
    try { await doc.destroy(); } catch (e) { /* ignore */ }
    const text = textParts.join(' ');
    return {
      pageCount: pages.length,
      pages,
      text,
      compactText: text.replace(/\s+/g, '')
    };
  });
}

/* Mirrors the import decision application in src/views/UploadView.jsx#importDraft (UI-owned file). */
export function applyImportDecisions(incoming, decisions, includeFlags) {
  const included = [];
  incoming.forEach(function (t, i) {
    if (!includeFlags[i]) return;
    const r = decisions[i] || null;
    const clone = JSON.parse(JSON.stringify(t));
    if (r && r.strength === 'weak') {
      clone.duplicateSuspect = true;
      clone.duplicateOf = r.duplicateOf || null;
    } else {
      clone.duplicateSuspect = false;
      clone.duplicateOf = null;
    }
    if (r && r.strength === 'strong') {
      clone.raw = Object.assign({}, clone.raw || {}, { duplicateOverride: true, duplicateReason: r.reason });
    }
    included.push(clone);
  });
  return included;
}

export function collectNonFinite(value, path, out, seen) {
  path = path || 'root';
  out = out || [];
  seen = seen || new Set();
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(path + '=' + String(value));
    return out;
  }
  if (!value || typeof value !== 'object') return out;
  if (seen.has(value)) return out;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach(function (v, i) { collectNonFinite(v, path + '[' + i + ']', out, seen); });
  } else {
    Object.keys(value).forEach(function (k) { collectNonFinite(value[k], path + '.' + k, out, seen); });
  }
  return out;
}

export function normText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

export function pad2(n) { return utils.pad2(n); }
