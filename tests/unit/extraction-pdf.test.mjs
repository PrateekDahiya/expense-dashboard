import assert from 'node:assert/strict';
import { parser, pdfjs, quietAsync, categoryEngine, calculations, storage } from '../helpers/load-core.mjs';
import { makeColumnPdf, makeFallbackPdf, makeBlankPdf, makeEncryptedColumnPdf, makeSbiSummaryPdf, parsePdfQuiet } from '../helpers/fixtures.mjs';

export default function (t) {
  t.test('EXT-11 Multi-page PDF column-header layout extracts rows, continuation line and metadata', async function () {
    const res = await parsePdfQuiet(makeColumnPdf());
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.layout, 'column-header-v1');
    assert.equal(d.format, 'pdf');
    assert.equal(d.extraction.pages, 2);
    assert.equal(d.transactions.length, 4, JSON.stringify(d.transactions.map(function (x) { return x.description; })));
    const [a, b, c, e] = d.transactions;
    assert.equal(a.date, '2025-11-04');
    assert.equal(a.dateRaw, '04/11/2025');
    assert.equal(a.description, 'UPI/DR/123456/SWIGGY\nSECOND LINE OF NARRATION');
    assert.equal(a.debitPaise, 24500);
    assert.equal(a.creditPaise, 0);
    assert.equal(a.balancePaise, 12475500);
    assert.equal(b.date, '2025-11-05');
    assert.equal(b.description, 'NEFT CR SALARY ACME');
    assert.equal(b.creditPaise, 5000000);
    assert.equal(b.balancePaise, 17475500);
    assert.equal(c.date, '2025-11-06');
    assert.equal(c.description, 'UPI/DR/654321/RENT/HOUSE OWNER');
    assert.equal(c.debitPaise, 1800000);
    assert.equal(c.balancePaise, 15675500);
    assert.equal(e.date, '2025-11-07');
    assert.equal(e.description, 'UPI/CR/777/AMAZON REFUND');
    assert.equal(e.creditPaise, 50000);
    assert.equal(e.balancePaise, 15725500);
    assert.equal(d.meta.bankName, 'HDFC Bank');
    assert.equal(d.meta.accountLabel, 'HDFC Bank ••••4321');
    assert.equal(d.meta.periodFrom, '2025-11-01');
    assert.equal(d.meta.periodTo, '2025-11-30');
    assert.equal(d.meta.openingBalancePaise, 12500000);
    assert.equal(d.meta.openingBalanceSource, 'statement');
    assert.equal(d.meta.closingBalancePaise, 15725500);
    assert.equal(d.meta.closingBalanceSource, 'statement');
    assert.equal(d.meta.reportMonth, '2025-11');
    assert.ok(!(d.extraction.warnings || []).some(function (w) { return /fallback/i.test(w); }));
  });

  t.test('EXT-12 PDF fallback date-first layout extracts rows with fallback warning and credit-word direction', async function () {
    const res = await parsePdfQuiet(makeFallbackPdf());
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.layout, 'date-first-v1');
    assert.ok(d.extraction.warnings.some(function (w) { return /fallback text layout/i.test(w); }));
    assert.equal(d.meta.bankName, 'HDFC Bank');
    assert.equal(d.meta.periodFrom, '2025-11-01');
    assert.equal(d.meta.periodTo, '2025-11-30');
    assert.equal(d.transactions.length, 3);
    const [a, b, c] = d.transactions;
    assert.equal(a.date, '2025-11-01');
    assert.equal(a.description, 'NEFT CR SALARY ACME');
    assert.equal(a.creditPaise, 5000000);
    assert.equal(a.debitPaise, 0);
    assert.equal(a.balancePaise, 17500000);
    assert.equal(b.date, '2025-11-02');
    assert.equal(b.description, 'UPI/DR/412345678901/SWIGGY');
    assert.equal(b.debitPaise, 24500);
    assert.equal(b.creditPaise, 0);
    assert.equal(b.balancePaise, 17475500);
    assert.equal(b.reference, '412345678901');
    assert.equal(c.date, '2025-11-03');
    assert.equal(c.description, 'NEFT CR REIMBURSEMENT');
    assert.equal(c.debitPaise, 0);
    assert.equal(c.creditPaise, 100000);
    assert.equal(c.balancePaise, 17575500);
    assert.equal(d.meta.openingBalancePaise, 12500000);
    assert.equal(d.meta.openingBalanceSource, 'derived');
    assert.equal(d.meta.closingBalancePaise, 17575500);
    assert.equal(d.meta.closingBalanceSource, 'derived');
    assert.ok(d.extraction.warnings.some(function (w) { return /Opening balance was not in the statement/i.test(w); }));
  });

  t.test('EXT-13 Blank/image-only PDF with no text layer fails with pdf_scanned_or_no_text and no import', async function () {
    const res = await parsePdfQuiet(makeBlankPdf());
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'pdf_scanned_or_no_text');
    assert.match(res.error.message, /no readable text layer/i);
    assert.ok((res.error.suggestions || []).some(function (s) { return /OCR|CSV/i.test(s); }));
    assert.equal(res.draft, undefined);

    const viaOrchestrator = await quietAsync(function () {
      return parser.parseFile({ name: 'scan.pdf', arrayBuffer: makeBlankPdf(), size: 1000, pdfjs: pdfjs, dateOrder: 'DMY' });
    });
    assert.equal(viaOrchestrator.ok, false);
    assert.equal(viaOrchestrator.error.code, 'pdf_scanned_or_no_text');
  });

  t.test('EXT-24 Password-protected PDF: requires password, rejects wrong password, unlocks with correct password, and never stores/echoes the password', async function () {
    const PASS = 'finlens-unit-test-pass';
    const WRONG = 'definitely-not-the-password';

    const noPass = await parsePdfQuiet(makeEncryptedColumnPdf(PASS));
    assert.equal(noPass.ok, false);
    assert.equal(noPass.error.code, 'pdf_password_required');
    assert.equal(noPass.error.requiresPassword, true);
    assert.match(noPass.error.message, /password-protected/i);
    assert.equal(noPass.draft, undefined);
    assert.ok(!JSON.stringify(noPass.error).includes(PASS));

    const wrong = await parsePdfQuiet(makeEncryptedColumnPdf(PASS), { password: WRONG });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.error.code, 'pdf_password_incorrect');
    assert.equal(wrong.error.requiresPassword, true);
    assert.match(wrong.error.message, /did not unlock/i);
    assert.equal(wrong.draft, undefined);
    assert.ok(!JSON.stringify(wrong.error).includes(WRONG), 'attempted password must not be echoed in errors');
    assert.ok(!JSON.stringify(wrong.error).includes(PASS));

    const unlocked = await parsePdfQuiet(makeEncryptedColumnPdf(PASS), { password: PASS });
    assert.equal(unlocked.ok, true, unlocked.ok ? '' : JSON.stringify(unlocked.error));
    const d = unlocked.draft;
    assert.equal(d.layout, 'column-header-v1');
    assert.equal(d.transactions.length, 4);
    assert.equal(d.transactions[0].date, '2025-11-04');
    assert.equal(d.transactions[0].description, 'UPI/DR/123456/SWIGGY');
    assert.equal(d.transactions[0].debitPaise, 24500);
    assert.equal(d.transactions[1].creditPaise, 5000000);
    assert.equal(d.meta.openingBalancePaise, 12500000);
    assert.equal(d.meta.closingBalancePaise, 15725500);
    assert.equal(d.meta.reportMonth, '2025-11');
    assert.ok(!JSON.stringify(d).includes(PASS), 'password must never appear in parsed draft data');

    // Orchestrator dispatcher passes the optional in-memory password through to the PDF parser.
    const viaParserNoPass = await quietAsync(function () {
      const buf = makeEncryptedColumnPdf(PASS);
      return parser.parseFile({ name: 'protected.pdf', arrayBuffer: buf, size: buf.byteLength, pdfjs: pdfjs, dateOrder: 'DMY' });
    });
    assert.equal(viaParserNoPass.ok, false);
    assert.equal(viaParserNoPass.error.code, 'pdf_password_required');
    const viaParserUnlocked = await quietAsync(function () {
      const buf = makeEncryptedColumnPdf(PASS);
      return parser.parseFile({ name: 'protected.pdf', arrayBuffer: buf, size: buf.byteLength, pdfjs: pdfjs, dateOrder: 'DMY', password: PASS });
    });
    assert.equal(viaParserUnlocked.ok, true, viaParserUnlocked.ok ? '' : JSON.stringify(viaParserUnlocked.error));
    assert.equal(viaParserUnlocked.draft.transactions.length, 4);
    assert.ok(!JSON.stringify(viaParserUnlocked.draft).includes(PASS));
  });

  t.test('EXT-25 SBI Statement Summary template: multi-page rows, continuation lines, metadata, summary cross-check and reconciliation', async function () {
    const res = await parsePdfQuiet(makeSbiSummaryPdf());
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.layout, 'sbi-summary-v1');
    assert.equal(d.parser, 'pdf/sbi-summary-v1');
    assert.equal(d.transactions.length, 4, JSON.stringify(d.extraction && d.extraction.warnings));
    const [a, b, c, e] = d.transactions;
    assert.equal(a.date, '2026-12-01');
    assert.equal(a.description, 'UPI/DR/412345678901/ZEPTO/YESB\nMARKET/PAYMENT\nWDL TFR');
    assert.equal(a.debitPaise, 125000);
    assert.equal(a.creditPaise, 0);
    assert.equal(a.balancePaise, 9875000);
    assert.equal(a.reference, null);
    assert.equal(b.date, '2026-12-02');
    assert.equal(b.description, 'NEFT CR SALARY ACME CORP\nJAN 2026');
    assert.equal(b.debitPaise, 0);
    assert.equal(b.creditPaise, 5000000);
    assert.equal(b.balancePaise, 14875000);
    assert.equal(c.date, '2026-12-03');
    assert.equal(c.description, 'UPI/DR/412345678903/RENT/HOUSE OWNER\nHOUSE OWNER');
    assert.equal(c.debitPaise, 1800000);
    assert.equal(c.balancePaise, 13075000);
    assert.equal(e.date, '2026-12-04');
    assert.equal(e.description, 'UPI/DR/412345678904/BIGBASKET/YESB');
    assert.equal(e.debitPaise, 75000);
    assert.equal(e.balancePaise, 13000000);

    assert.equal(d.meta.bankName, 'State Bank of India');
    assert.match(d.meta.accountLabel, /8901$/);
    assert.equal(d.meta.periodFrom, '2026-12-01');
    assert.equal(d.meta.periodTo, '2026-12-31');
    assert.equal(d.meta.reportMonth, '2026-12');
    assert.equal(d.meta.openingBalancePaise, 10000000);
    assert.equal(d.meta.openingBalanceSource, 'statement');
    assert.equal(d.meta.closingBalancePaise, 13000000);
    assert.equal(d.meta.closingBalanceSource, 'statement');
    assert.ok(!(d.extraction.warnings || []).some(function (w) { return /could not be read for cross-checking/i.test(w); }));

    const txns = categoryEngine.categorizeAll(d.transactions, [], []);
    const byCat = {};
    txns.forEach(function (t) { byCat[t.categoryId] = (byCat[t.categoryId] || 0) + 1; });
    assert.equal(byCat.groceries, 2);
    assert.equal(byCat.salary, 1);
    assert.equal(byCat.rent, 1);
    const state = {
      schemaVersion: 1,
      statements: [{ id: 'st_sbi_synth', fileName: 'sbi-summary.pdf', format: 'pdf', fileSize: 1000, importedAt: '2026-12-31T00:00:00.000Z', parser: d.parser, isSample: false, meta: d.meta, transactions: txns, extraction: d.extraction }],
      customCategories: [], rules: [],
      settings: { theme: 'system', dateOrder: 'DMY', activeMonth: '2026-12', accountLabel: '' }
    };
    assert.equal(storage.validateState(state).ok, true, storage.validateState(state).error || '');
    const s = calculations.summarizeMonth(state, '2026-12');
    assert.equal(s.totalDebitsPaise, 2000000);
    assert.equal(s.totalCreditsPaise, 5000000);
    assert.equal(s.totalIncomePaise, 5000000);
    assert.equal(s.totalExpensesPaise, 2000000);
    assert.equal(s.rentPaise, 1800000);
    assert.equal(s.otherExpensesPaise, 200000);
    assert.equal(s.openingBalancePaise, 10000000);
    assert.equal(s.closingBalancePaise, 13000000);
    assert.equal(s.netCashFlowPaise, 3000000);
    assert.equal(s.reconStatus, 'reconciled');
    assert.equal(s.differencePaise, 0);
    assert.equal(s.integrityWarnings.length, 0);

    // Printed summary totals that disagree with extracted rows must block import (fail closed, no adjustment).
    const bad = await parsePdfQuiet(makeSbiSummaryPdf({ summaryCredits: '49,999.00' }));
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, 'row_errors');
    assert.equal(bad.draft, undefined);
    assert.match((bad.error.details || []).join('\n'), /Statement Summary/i);
    assert.match((bad.error.details || []).join('\n'), /did not match|do not match/i);

    const badCount = await parsePdfQuiet(makeSbiSummaryPdf({ summaryDrCount: '2' }));
    assert.equal(badCount.ok, false);
    assert.equal(badCount.error.code, 'row_errors');
    assert.match((badCount.error.details || []).join('\n'), /Printed summary/i);
  });
}
