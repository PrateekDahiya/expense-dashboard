import assert from 'node:assert/strict';
import {
  exportsApi, calculations, utils, demo, jsPDF, autoTable, fonts
} from '../helpers/load-core.mjs';
import {
  makeState, makeStatement, txn, extractPdf
} from '../helpers/fixtures.mjs';

function combinedFixtureState() {
  const nov = makeStatement({
    id: 'st_c_nov', fileName: 'nov-2025.csv', format: 'csv',
    meta: {
      reportMonth: '2025-11', periodFrom: '2025-11-01', periodTo: '2025-11-30',
      openingBalancePaise: 5000000, openingBalanceSource: 'statement',
      closingBalancePaise: 8370000, closingBalanceSource: 'statement'
    },
    transactions: [
      txn({ id: 't_c_nov_salary', date: '2025-11-01', dateRaw: '01/11/2025', description: 'NEFT CR SALARY NOV 2025 ACME CORP', debitPaise: 0, creditPaise: 5000000, balancePaise: 10000000, reference: 'UTR-NOV-SAL', categoryId: 'salary', categorySource: 'builtin', source: 'builtin' }),
      txn({ id: 't_c_nov_rent', date: '2025-11-02', dateRaw: '02/11/2025', description: 'NOV RENT HOUSE OWNER TRANSFER', debitPaise: 1200000, creditPaise: 0, balancePaise: 8800000, categoryId: 'rent', categorySource: 'user', source: 'user' }),
      txn({ id: 't_c_nov_tiffin', date: '2025-11-03', dateRaw: '03/11/2025', description: 'NOV TIFFIN MESS PAYMENT', debitPaise: 250000, creditPaise: 0, balancePaise: 8550000, categoryId: 'tiffin', categorySource: 'builtin', source: 'builtin' }),
      txn({ id: 't_c_nov_groceries', date: '2025-11-04', dateRaw: '04/11/2025', description: 'NOV BLINKIT GROCERIES ORDER', debitPaise: 300000, creditPaise: 0, balancePaise: 8250000, categoryId: 'groceries', categorySource: 'builtin', source: 'builtin' }),
      txn({ id: 't_c_nov_refund', date: '2025-11-05', dateRaw: '05/11/2025', description: 'NOV AMAZON REFUND CREDIT', debitPaise: 0, creditPaise: 120000, balancePaise: 8370000, reference: 'REF-NOV-1', categoryId: 'refunds', categorySource: 'builtin', source: 'builtin' })
    ]
  });
  const dec = makeStatement({
    id: 'st_c_dec', fileName: 'dec-2025.csv', format: 'csv',
    meta: {
      reportMonth: '2025-12', periodFrom: '2025-12-01', periodTo: '2025-12-31',
      openingBalancePaise: 8370000, openingBalanceSource: 'statement',
      closingBalancePaise: 11882000, closingBalanceSource: 'statement'
    },
    transactions: [
      txn({ id: 't_c_dec_salary', date: '2025-12-01', dateRaw: '01/12/2025', description: 'NEFT CR SALARY DEC 2025 ACME CORP', debitPaise: 0, creditPaise: 5000000, balancePaise: 13370000, reference: 'UTR-DEC-SAL', categoryId: 'salary', categorySource: 'builtin', source: 'builtin' }),
      txn({ id: 't_c_dec_rent', date: '2025-12-02', dateRaw: '02/12/2025', description: 'DEC RENT HOUSE OWNER TRANSFER', debitPaise: 1200000, creditPaise: 0, balancePaise: 12170000, categoryId: 'rent', categorySource: 'user', source: 'user' }),
      txn({ id: 't_c_dec_tiffin', date: '2025-12-03', dateRaw: '03/12/2025', description: 'DEC TIFFIN MESS PAYMENT', debitPaise: 250000, creditPaise: 0, balancePaise: 11920000, categoryId: 'tiffin', categorySource: 'builtin', source: 'builtin' }),
      txn({ id: 't_c_dec_food', date: '2025-12-04', dateRaw: '04/12/2025', description: 'UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay', debitPaise: 38000, creditPaise: 0, balancePaise: 11882000, reference: 'UTR-DEC-FOOD', categoryId: 'food-dining', categorySource: 'builtin', source: 'builtin' })
    ]
  });
  return makeState({ statements: [nov, dec] });
}

function combinedPdfOptions(state, monthKeys) {
  return {
    state, monthKeys, jsPDF: { jsPDF }, autoTable, fonts,
    generatedAt: '2026-01-01T00:00:00.000Z'
  };
}

export default function (t) {
  t.test('CPDF-01 combined PDF is one integrated report with overview, month summary, category matrix, income/rent/tiffin, reconciliation and combined history', async function () {
    const state = combinedFixtureState();
    const keys = ['2025-11', '2025-12'];
    const summary = calculations.summarizeSelection(state, keys);
    assert.equal(summary.reconStatus, 'reconciled');

    const res = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, keys));
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Report_2025-11_to_2025-12.pdf');
    assert.deepEqual(res.monthKeys, keys);
    assert.equal(res.generatedAt, '2026-01-01T00:00:00.000Z');
    assert.ok(res.pageCount >= 1);
    assert.equal(Buffer.from(new Uint8Array(res.bytes).slice(0, 5)).toString('latin1'), '%PDF-');
    assert.equal(res.summary.totalCreditsPaise, 10120000);
    assert.equal(res.summary.totalDebitsPaise, 3238000);
    assert.equal(res.summary.totalIncomePaise, 10000000);
    assert.equal(res.summary.totalRefundsPaise, 120000);
    assert.equal(res.summary.totalExpensesPaise, 3238000);
    assert.equal(res.summary.netCashFlowPaise, 6882000);
    assert.equal(res.summary.openingBalancePaise, 13370000);
    assert.equal(res.summary.closingBalancePaise, 20252000);
    assert.equal(res.summary.statementCount, 2);

    const pdf = await extractPdf(res.bytes);
    assert.equal(pdf.pageCount, res.pageCount);
    pdf.pages.forEach(function (p) {
      assert.ok(p.width > p.height, 'page ' + p.pageNumber + ' should be landscape');
      assert.ok(Math.abs(p.width - 841.89) < 2, 'A4 landscape width: ' + p.width);
      assert.ok(Math.abs(p.height - 595.28) < 2, 'A4 landscape height: ' + p.height);
      const compactPage = p.text.replace(/\s+/g, '');
      assert.ok(compactPage.includes('FinLens·CombinedFinancialReport'), 'combined footer missing on page ' + p.pageNumber);
      assert.match(p.text.replace(/\s+/g, ' '), new RegExp('Page\\s+' + p.pageNumber + '\\s+of\\s+' + pdf.pageCount));
    });

    const text = pdf.text;
    const compact = pdf.compactText;
    assert.ok(text.includes('Combined Financial Report'), 'combined title');
    assert.ok(compact.includes('FinLens·CombinedFinancialReport·November2025–December2025(2months)·Page1of' + pdf.pageCount), 'combined footer literal');

    const headings = [
      'Combined Financial Overview', 'Month-by-Month Summary', 'Spending by Category (Combined)',
      'Rent, Tiffin & Income / Refunds', 'Balance Reconciliation', 'Complete Combined Transaction History'
    ];
    headings.forEach(function (h) {
      assert.ok(compact.includes(h.replace(/\s+/g, '')), 'missing combined section heading: ' + h);
    });
    assert.ok(!text.includes('Monthly Financial Overview'), 'must not repeat per-month overview sections');
    assert.ok(!text.includes('Monthly Financial Report'), 'must not repeat per-month report blocks');

    assert.ok(text.includes('November 2025'), 'November label');
    assert.ok(text.includes('December 2025'), 'December label');
    assert.ok(compact.includes('Nov2025'), 'month short label for history/summary');
    assert.ok(compact.includes('Dec2025'), 'month short label for history/summary');
    assert.ok(text.includes('Combined Total'), 'combined totals row');
    assert.ok(text.includes('Month-by-Month Summary'));
    assert.ok(text.includes('Net Cash Flow'));

    [summary.totalCreditsPaise, summary.totalDebitsPaise, summary.totalIncomePaise, summary.totalRefundsPaise,
      summary.totalExpensesPaise, summary.openingBalancePaise, summary.closingBalancePaise,
      summary.rentPaise, summary.tiffinPaise].forEach(function (paise) {
      const formatted = utils.formatINR(paise);
      assert.ok(compact.includes(formatted), 'missing combined INR value ' + formatted);
    });
    assert.ok(compact.includes(utils.formatINR(summary.netCashFlowPaise, { signed: true })), 'combined net cash flow');

    // Category matrix: per-month values and combined totals.
    assert.ok(compact.includes('Groceries'));
    assert.ok(compact.includes('Food&Dining'));
    assert.ok(compact.includes('Rent'));
    assert.ok(compact.includes('Tiffin'));
    assert.ok(compact.includes(utils.formatINR(300000)), 'November groceries cell');
    assert.ok(compact.includes(utils.formatINR(38000)), 'December food cell');
    assert.ok(compact.includes(utils.formatINR(2400000)), 'combined rent total');
    assert.ok(compact.includes(utils.formatINR(500000)), 'combined tiffin total');

    assert.ok(text.includes('Refunds'));
    assert.ok(text.includes('Reimbursements'));
    assert.ok(text.includes('Personal Transfers Received'));
    assert.ok(text.includes('RECONCILED'));
    assert.ok(/Difference \(Calculated/.test(text));
    assert.ok(text.includes('Complete Combined Transaction History'));
    assert.ok(text.includes('Month'));
    assert.ok(text.includes('Ref / UTR'));

    // Every transaction from both months appears with original narration.
    summary.transactions.forEach(function (tx) {
      assert.ok(compact.includes(tx.description.replace(/\s+/g, '')), 'transaction missing from combined PDF: ' + tx.description);
    });
    assert.ok(compact.includes('UTR-NOV-SAL'));
    assert.ok(compact.includes('UTR-DEC-FOOD'));
    assert.ok(!text.includes('SAMPLE DATA'), 'non-sample combined report must not carry sample badge');

    // Unordered selection is normalized to chronological order and same filename.
    const reversed = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, ['2025-12', '2025-11']));
    assert.equal(reversed.ok, true, reversed.ok ? '' : JSON.stringify(reversed.error));
    assert.deepEqual(reversed.monthKeys, keys);
    assert.equal(reversed.filename, res.filename);
  });

  t.test('CPDF-02 combined PDF validation errors: empty, duplicates, unknown/invalid month, pending, engine and fonts', function () {
    const state = combinedFixtureState();

    const empty = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, []));
    assert.equal(empty.ok, false);
    assert.equal(empty.error.code, 'no_data');

    const duplicate = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, ['2025-11', '2025-11']));
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.error.code, 'no_data');

    const unknown = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, ['2025-11', '2025-10']));
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, 'no_data');
    assert.match(unknown.error.message, /October 2025/);

    const invalid = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, ['not-a-month']));
    assert.equal(invalid.ok, false);
    assert.equal(invalid.error.code, 'no_data');

    const pendingState = JSON.parse(JSON.stringify(state));
    const pendingTxn = pendingState.statements[1].transactions.find(function (x) { return x.id === 't_c_dec_food'; });
    pendingTxn.status = 'needs_review';
    pendingTxn.categoryId = null;
    pendingTxn.categorySource = null;
    pendingTxn.source = null;
    const pending = exportsApi.buildCombinedPdfReport(combinedPdfOptions(pendingState, ['2025-11', '2025-12']));
    assert.equal(pending.ok, false);
    assert.equal(pending.error.code, 'unresolved_clarifications');
    assert.equal(pending.error.pendingCount, 1);
    assert.match(pending.error.message, /Resolve 1 pending clarification/i);
    assert.equal(pending.bytes, undefined);

    const engineOff = exportsApi.buildCombinedPdfReport(Object.assign(combinedPdfOptions(state, ['2025-11', '2025-12']), { jsPDF: 123 }));
    assert.equal(engineOff.ok, false);
    assert.equal(engineOff.error.code, 'pdf_engine_unavailable');

    const fontsOff = exportsApi.buildCombinedPdfReport(Object.assign(combinedPdfOptions(state, ['2025-11', '2025-12']), { fonts: {} }));
    assert.equal(fontsOff.ok, false);
    assert.equal(fontsOff.error.code, 'pdf_fonts_unavailable');

    const singleKey = exportsApi.buildCombinedPdfReport(combinedPdfOptions(state, ['2025-12']));
    assert.equal(singleKey.ok, true, singleKey.ok ? '' : JSON.stringify(singleKey.error));
    assert.equal(singleKey.filename, 'FinLens_Report_2025-12.pdf');
    assert.deepEqual(singleKey.monthKeys, ['2025-12']);
  });

  t.test('CPDF-03 sample selection carries sample badge, spans multiple pages and footers every page; pending sample month blocks combined export', async function () {
    const sample = demo.buildSampleState();
    const res = exportsApi.buildCombinedPdfReport(combinedPdfOptions(sample, ['2025-11', '2025-10']));
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Report_2025-10_to_2025-11.pdf');
    assert.deepEqual(res.monthKeys, ['2025-10', '2025-11']);
    assert.equal(res.summary.isSample, true);
    assert.ok(res.pageCount >= 2, 'combined sample report should span multiple pages, got ' + res.pageCount);

    const pdf = await extractPdf(res.bytes);
    assert.equal(pdf.pageCount, res.pageCount);
    assert.ok(pdf.text.includes('SAMPLE DATA'), 'sample badge missing');
    assert.ok(/demo statements,\s*not a real bank statement/i.test(pdf.text));
    assert.ok(pdf.text.includes('October 2025'));
    assert.ok(pdf.text.includes('November 2025'));
    assert.ok(pdf.compactText.includes('CombinedFinancialOverview'));
    pdf.pages.forEach(function (p) {
      assert.ok(p.text.replace(/\s+/g, '').includes('FinLens·CombinedFinancialReport'), 'footer missing page ' + p.pageNumber);
      assert.match(p.text.replace(/\s+/g, ' '), new RegExp('Page\\s+' + p.pageNumber + '\\s+of\\s+' + pdf.pageCount));
    });

    const pendingAll = exportsApi.buildCombinedPdfReport(combinedPdfOptions(sample, ['2025-10', '2025-11', '2025-12']));
    assert.equal(pendingAll.ok, false);
    assert.equal(pendingAll.error.code, 'unresolved_clarifications');
    assert.equal(pendingAll.error.pendingCount, 3);
  });
}
