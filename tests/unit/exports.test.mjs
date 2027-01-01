import assert from 'node:assert/strict';
import {
  exportsApi, calculations, utils, storage, demo, csvParser,
  XLSX, jsPDF, autoTable, fonts
} from '../helpers/load-core.mjs';
import {
  workedExampleState, bigReportState, makeState, makeStatement, txn,
  extractPdf, bufFromString, resolvePendingForMonth
} from '../helpers/fixtures.mjs';

function exportFixtureState() {
  const txns = [
    txn({ id: 't_exp_1', date: '2025-11-01', dateRaw: '01/11/2025', description: 'UPI/DR/1/RENT/HOUSE OWNER', debitPaise: 1200000, creditPaise: 0, balancePaise: 3800000, balanceRaw: '38000.00', reference: null, categoryId: 'rent', categorySource: 'user', source: 'user', status: 'categorized' }),
    txn({ id: 't_exp_2', date: '2025-11-02', dateRaw: '02/11/2025', description: 'CAFE, "THE" CORNER\nSECOND LINE', debitPaise: 24550, creditPaise: 0, balancePaise: 3775450, balanceRaw: '37754.50', reference: null, categoryId: 'food-dining', categorySource: 'builtin', source: 'builtin', status: 'categorized' }),
    txn({ id: 't_exp_3', date: '2025-11-03', dateRaw: '03/11/2025', description: 'NEFT CR SALARY ACME CORP', debitPaise: 0, creditPaise: 5000000, balancePaise: 8775450, balanceRaw: '87754.50', reference: 'UTR123456789012', categoryId: 'salary', categorySource: 'builtin', source: 'builtin', status: 'categorized' }),
    txn({ id: 't_exp_4', date: '2025-11-04', dateRaw: '04/11/2025', description: 'UPI/DR/2/RANDOM PERSON', debitPaise: 50000, creditPaise: 0, balancePaise: 8725450, balanceRaw: '87254.50', reference: null, categoryId: null, categorySource: null, source: null, status: 'needs_review', suggestedCategoryId: 'personal-transfers', clarificationType: 'personal-transfer', categoryConfidence: 'low' })
  ];
  const st = makeStatement({
    id: 'st_export', fileName: 'export-test.csv', format: 'csv',
    meta: {
      reportMonth: '2025-11', periodFrom: '2025-11-01', periodTo: '2025-11-30',
      openingBalancePaise: 5000000, openingBalanceSource: 'statement',
      closingBalancePaise: 8725450, closingBalanceSource: 'statement'
    },
    transactions: txns
  });
  return makeState({ statements: [st] });
}

function multiMonthExportState() {
  const nov = makeStatement({
    id: 'st_exp_nov', fileName: 'nov-export.csv', format: 'csv',
    meta: {
      reportMonth: '2025-11', periodFrom: '2025-11-01', periodTo: '2025-11-30',
      openingBalancePaise: 5000000, openingBalanceSource: 'statement',
      closingBalancePaise: 8800000, closingBalanceSource: 'statement'
    },
    transactions: [
      txn({ id: 't_mm_n1', date: '2025-11-01', dateRaw: '01/11/2025', description: 'UPI/DR/1/RENT/HOUSE OWNER', debitPaise: 1200000, creditPaise: 0, balancePaise: 3800000, balanceRaw: '38000.00', categoryId: 'rent', categorySource: 'user', source: 'user', status: 'categorized' }),
      txn({ id: 't_mm_n2', date: '2025-11-03', dateRaw: '03/11/2025', description: 'NEFT CR SALARY NOV 2025 ACME CORP', debitPaise: 0, creditPaise: 5000000, balancePaise: 8800000, balanceRaw: '88000.00', reference: 'UTR-NOV-1', categoryId: 'salary', categorySource: 'builtin', source: 'builtin', status: 'categorized' })
    ]
  });
  const dec = makeStatement({
    id: 'st_exp_dec', fileName: 'dec-export.csv', format: 'csv',
    meta: {
      reportMonth: '2025-12', periodFrom: '2025-12-01', periodTo: '2025-12-31',
      openingBalancePaise: 8800000, openingBalanceSource: 'statement',
      closingBalancePaise: 13762000, closingBalanceSource: 'statement'
    },
    transactions: [
      txn({ id: 't_mm_d1', date: '2025-12-02', dateRaw: '02/12/2025', description: 'UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR', debitPaise: 38000, creditPaise: 0, balancePaise: 8762000, balanceRaw: '87620.00', categoryId: 'food-dining', categorySource: 'builtin', source: 'builtin', status: 'categorized' }),
      txn({ id: 't_mm_d2', date: '2025-12-03', dateRaw: '03/12/2025', description: 'NEFT CR SALARY DEC 2025 ACME CORP 0097690162095 WDL TFR', debitPaise: 0, creditPaise: 5000000, balancePaise: 13762000, balanceRaw: '137620.00', reference: 'UTR-DEC-1', categoryId: 'salary', categorySource: 'builtin', source: 'builtin', status: 'categorized' })
    ]
  });
  return makeState({ statements: [nov, dec] });
}

function pdfOptions(state, monthKey) {
  return {
    state, monthKey, jsPDF: { jsPDF }, autoTable, fonts,
    generatedAt: '2026-01-01T00:00:00.000Z'
  };
}

function findSummaryValue(rows, label) {
  const row = rows.find(function (r) { return String(r[0]) === label; });
  assert.ok(row, 'Summary row not found: ' + label);
  return row[1];
}

export default function (t) {
  t.test('EXP-01 PDF for finalized month: landscape A4, 8 sections, ₹ values, rent/tiffin, reconciliation and all transactions', async function () {
    const state = workedExampleState({ resolvePending: true });
    const summary = calculations.summarizeMonth(state, '2025-11');
    assert.equal(summary.pendingCount, 0);
    assert.equal(summary.reconStatus, 'reconciled');
    const res = exportsApi.buildPdfReport(pdfOptions(state, '2025-11'));
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Report_2025-11.pdf');
    assert.equal(Buffer.from(new Uint8Array(res.bytes).slice(0, 5)).toString('latin1'), '%PDF-');
    assert.ok(res.pageCount >= 1);

    const pdf = await extractPdf(res.bytes);
    assert.equal(pdf.pageCount, res.pageCount);
    pdf.pages.forEach(function (p) {
      assert.ok(p.width > p.height, 'page ' + p.pageNumber + ' should be landscape');
      assert.ok(Math.abs(p.width - 841.89) < 2, 'A4 landscape width: ' + p.width);
      assert.ok(Math.abs(p.height - 595.28) < 2, 'A4 landscape height: ' + p.height);
    });

    const text = pdf.text;
    const compact = pdf.compactText;
    const headings = [
      'Monthly Financial Overview', 'Rent Expense', 'Tiffin Expense', 'Other Expenses Breakdown',
      'Personal Transfer Categorization', 'Income & Refund Summary', 'Balance Reconciliation', 'Complete Transaction History'
    ];
    headings.forEach(function (h) { assert.ok(text.includes(h), 'missing section heading: ' + h); });
    headings.forEach(function (h) { assert.ok(compact.includes(h.replace(/\s+/g, '')), 'missing compact heading: ' + h); });

    assert.ok(text.includes('November 2025'), 'month label');
    assert.ok(text.includes('Statement period'), 'period label');
    assert.ok(text.includes('01 Nov 2025'), 'period from');
    assert.ok(text.includes('30 Nov 2025'), 'period to');

    assert.ok(text.includes('₹'), 'currency symbol');
    [summary.totalExpensesPaise, summary.rentPaise, summary.tiffinPaise, summary.otherExpensesPaise, summary.totalIncomePaise, summary.totalCreditsPaise].forEach(function (paise) {
      const formatted = utils.formatINR(paise);
      assert.ok(compact.includes(formatted), 'missing INR value ' + formatted);
    });
    assert.ok(text.includes('RECONCILED'));
    assert.ok(/\bReconciled\b/.test(text), 'reconciled status row');
    assert.ok(text.includes('Difference (Calculated'));
    assert.ok(text.includes('Total Income'));
    assert.ok(text.includes('Total Credits'));

    assert.ok(compact.includes('UPI/DR/100001/RENT/HOUSEOWNER/HDFC'));
    assert.ok(compact.includes('UPI/DR/100002/TIFFINSERVICE/YESB'));
    assert.ok(text.includes('User confirmed'));
    summary.transactions.forEach(function (tx) {
      const stripped = tx.description.replace(/\s+/g, '');
      assert.ok(compact.includes(stripped), 'transaction missing from PDF: ' + tx.description);
    });
    assert.ok(!text.includes('SAMPLE DATA'), 'non-sample report must not carry sample badge');
  });

  t.test('EXP-02 PDF export is rejected while pending clarifications exist (pending debit, pending credit, sample month)', function () {
    const pendingDebit = exportsApi.buildPdfReport(pdfOptions(workedExampleState(), '2025-11'));
    assert.equal(pendingDebit.ok, false);
    assert.equal(pendingDebit.error.code, 'unresolved_clarifications');
    assert.equal(pendingDebit.error.pendingCount, 1);
    assert.match(pendingDebit.error.message, /Resolve 1 pending clarification/i);
    assert.equal(pendingDebit.bytes, undefined);

    const creditSt = makeStatement({
      id: 'st_exp02_credit', fileName: 'pending-credit.csv',
      meta: { openingBalancePaise: 100000, openingBalanceSource: 'statement', closingBalancePaise: 200000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_exp02_c', description: 'UPI/CR/1/RANDOM PERSON', debitPaise: 0, creditPaise: 100000, balancePaise: 200000, status: 'needs_review', categoryId: null, categorySource: null, source: null, suggestedCategoryId: 'personal-transfers-received', clarificationType: 'personal-transfer' })
      ]
    });
    const pendingCredit = exportsApi.buildPdfReport(pdfOptions(makeState({ statements: [creditSt] }), '2025-11'));
    assert.equal(pendingCredit.ok, false);
    assert.equal(pendingCredit.error.code, 'unresolved_clarifications');
    assert.equal(pendingCredit.error.pendingCount, 1);

    const sampleState = demo.buildSampleState();
    const decSummary = calculations.summarizeMonth(sampleState, '2025-12');
    assert.equal(decSummary.pendingCount, 3);
    const samplePending = exportsApi.buildPdfReport(pdfOptions(sampleState, '2025-12'));
    assert.equal(samplePending.ok, false);
    assert.equal(samplePending.error.code, 'unresolved_clarifications');
    assert.equal(samplePending.error.pendingCount, 3);
  });

  t.test('EXP-03 PDF with long descriptions and 120 transactions wraps, repeats headers and page numbers, stays within page bounds', async function () {
    const state = bigReportState(120);
    const res = exportsApi.buildPdfReport(pdfOptions(state, '2025-11'));
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.ok(res.pageCount >= 4, 'expected multiple pages, got ' + res.pageCount);
    const pdf = await extractPdf(res.bytes);
    assert.equal(pdf.pageCount, res.pageCount);
    const N = pdf.pageCount;
    pdf.pages.forEach(function (p) {
      assert.ok(p.width > p.height);
      assert.ok(Math.abs(p.width - 841.89) < 2);
      assert.ok(Math.abs(p.height - 595.28) < 2);
      p.items.forEach(function (it) {
        assert.ok(Number.isFinite(it.x) && it.x >= -0.5, 'item x out of bounds: ' + it.str);
        assert.ok(Number.isFinite(it.y) && it.y >= -0.5, 'item y out of bounds: ' + it.str);
        assert.ok(it.x + it.width <= p.width + 1, 'item overflows right: ' + it.str + ' x=' + it.x + ' w=' + it.width);
        assert.ok(it.y + it.height <= p.height + 1, 'item overflows top: ' + it.str + ' y=' + it.y + ' h=' + it.height);
      });
      const norm = p.text.replace(/\s+/g, ' ');
      assert.match(norm, new RegExp('Page\\s+' + p.pageNumber + '\\s+of\\s+' + N));
    });

    const compact = pdf.compactText;
    const found = new Set();
    for (let i = 0; i < 120; i++) {
      const marker = 'TXN-' + String(i).padStart(3, '0');
      if (compact.includes(marker)) found.add(marker);
    }
    assert.equal(found.size, 120, 'all 120 transaction markers should be present');
    assert.ok(compact.includes('TAILMARKEND'));
    assert.ok(compact.includes('TAILMARKLINE'));
    assert.equal((compact.match(/WRAPPEDWORD/g) || []).length, 40, 'long description must wrap without truncation');

    const txnPages = pdf.pages.filter(function (p) {
      const c = p.text.replace(/\s+/g, '');
      return /TXN-\d{3}/.test(c);
    });
    assert.ok(txnPages.length >= 3, 'transaction table should span several pages');
    txnPages.forEach(function (p) {
      assert.ok(p.text.includes('Ref / UTR'), 'repeated table header missing on page ' + p.pageNumber);
      assert.ok(p.text.includes('Description'), 'Description column header missing on page ' + p.pageNumber);
      assert.ok(p.text.includes('Balance'), 'Balance column header missing on page ' + p.pageNumber);
    });
  });

  t.test('EXP-04 PDF with unreconciled statement shows mismatch/unavailable and difference without claiming reconciled', async function () {
    const mismatchSt = makeStatement({
      id: 'st_exp04_mismatch', fileName: 'mismatch.csv',
      meta: { openingBalancePaise: 1000000, openingBalanceSource: 'statement', closingBalancePaise: 1180000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_exp04_a', description: 'NEFT CR SALARY', creditPaise: 500000, debitPaise: 0, balancePaise: 1500000, categoryId: 'salary' }),
        txn({ id: 't_exp04_b', description: 'UPI/DR/1/BLINKIT', debitPaise: 200000, creditPaise: 0, balancePaise: 1300000, categoryId: 'groceries' })
      ]
    });
    const mismatchState = makeState({ statements: [mismatchSt] });
    const ms = calculations.summarizeMonth(mismatchState, '2025-11');
    assert.equal(ms.reconStatus, 'mismatch');
    assert.equal(ms.differencePaise, 120000);
    const mres = exportsApi.buildPdfReport(pdfOptions(mismatchState, '2025-11'));
    assert.equal(mres.ok, true, mres.ok ? '' : JSON.stringify(mres.error));
    const mpdf = await extractPdf(mres.bytes);
    assert.ok(mpdf.text.includes('MISMATCH'));
    assert.match(mpdf.text, /Mismatch\s*[—–-]\s*review required/);
    const diffText = utils.formatINR(ms.differencePaise, { signed: true });
    assert.equal(diffText, '+₹1,200.00');
    assert.ok(mpdf.compactText.includes(diffText), 'difference value missing from PDF: ' + diffText);
    assert.ok(!/\bRECONCILED\b/.test(mpdf.text), 'mismatch PDF must not claim RECONCILED');
    assert.ok(!/\bReconciled\b/.test(mpdf.text), 'mismatch PDF must not show Reconciled status');

    const unavailableSt = makeStatement({
      id: 'st_exp04_unavail', fileName: 'unavailable.csv',
      meta: { openingBalancePaise: null, openingBalanceSource: null, closingBalancePaise: 1300000, closingBalanceSource: 'statement' },
      transactions: [
        txn({ id: 't_exp04_c', description: 'NEFT CR SALARY', creditPaise: 500000, debitPaise: 0, balancePaise: null, categoryId: 'salary' })
      ]
    });
    const unavailableState = makeState({ statements: [unavailableSt] });
    const us = calculations.summarizeMonth(unavailableState, '2025-11');
    assert.equal(us.reconStatus, 'unavailable');
    const ures = exportsApi.buildPdfReport(pdfOptions(unavailableState, '2025-11'));
    assert.equal(ures.ok, true, ures.ok ? '' : JSON.stringify(ures.error));
    const updf = await extractPdf(ures.bytes);
    assert.ok(updf.text.includes('RECONCILIATION UNAVAILABLE'));
    assert.ok(updf.text.includes('Full reconciliation unavailable'));
    assert.ok(updf.text.includes('Cannot fully reconcile because'));
    assert.ok(/opening balance/i.test(updf.text));
    assert.ok(!/\bRECONCILED\b/.test(updf.text));
    assert.ok(!/\bReconciled\b/.test(updf.text));
  });

  t.test('EXP-05 CSV export: header with Simplified Name/Channel, all rows, exact escaping, 2-decimal amounts, category/source columns, parseable round-trip', function () {
    const state = exportFixtureState();
    const res = exportsApi.buildTransactionsCsv(state, '2025-11');
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Transactions_2025-11.csv');
    assert.equal(res.rowCount, 4);
    assert.equal(res.csv.charCodeAt(0), 0xFEFF);
    const header = ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data'];
    const matrix = csvParser.tokenizeCSV(res.csv.slice(1), ',');
    assert.deepEqual(matrix[0], header);
    assert.equal(matrix.length, 5);
    assert.equal(matrix[1][0], '2025-11-01');
    assert.equal(matrix[1][1], 'UPI/DR/1/RENT/HOUSE OWNER');
    assert.equal(matrix[1][2], 'Rent');
    assert.equal(matrix[1][3], 'UPI');
    assert.equal(matrix[1][4], '12000.00');
    assert.equal(matrix[1][5], '');
    assert.equal(matrix[1][6], 'Rent');
    assert.equal(matrix[1][8], '38000.00');
    assert.equal(matrix[1][10], 'Confirmed');
    assert.equal(matrix[1][11], 'user');
    assert.equal(matrix[1][12], 'export-test.csv');
    assert.equal(matrix[1][13], '2025-11');
    assert.equal(matrix[1][14], 'No');
    assert.equal(matrix[2][1], 'CAFE, "THE" CORNER\nSECOND LINE');
    assert.equal(matrix[2][2], 'CAFE, "THE" CORNER SECOND LINE');
    assert.equal(matrix[2][3], '');
    assert.equal(matrix[2][4], '245.50');
    assert.equal(matrix[2][6], 'Food & Dining');
    assert.equal(matrix[2][10], 'Auto');
    assert.equal(matrix[2][11], 'builtin');
    assert.equal(matrix[3][4], '');
    assert.equal(matrix[3][5], '50000.00');
    assert.equal(matrix[3][1], 'NEFT CR SALARY ACME CORP');
    assert.equal(matrix[3][2], 'Salary Acme Corp');
    assert.equal(matrix[3][3], 'NEFT');
    assert.equal(matrix[3][6], 'Salary');
    assert.equal(matrix[3][9], 'UTR123456789012');
    assert.equal(matrix[4][1], 'UPI/DR/2/RANDOM PERSON');
    assert.equal(matrix[4][2], 'Random Person');
    assert.equal(matrix[4][3], 'UPI');
    assert.equal(matrix[4][6], 'Needs review');
    assert.equal(matrix[4][7], 'Personal Transfers');
    assert.equal(matrix[4][10], 'Needs review');
    assert.equal(matrix[4][4], '500.00');

    const roundtrip = csvParser.parseCsvText(res.csv, { dateOrder: 'DMY' });
    assert.equal(roundtrip.ok, true, roundtrip.ok ? '' : JSON.stringify(roundtrip.error));
    const parsed = roundtrip.draft.transactions;
    assert.equal(parsed.length, 4);
    const orig = calculations.summarizeMonth(state, '2025-11').transactions.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    parsed.forEach(function (p, i) {
      assert.equal(p.date, orig[i].date);
      assert.equal(p.description, orig[i].description);
      assert.equal(p.debitPaise, orig[i].debitPaise);
      assert.equal(p.creditPaise, orig[i].creditPaise);
      assert.equal(p.balancePaise, orig[i].balancePaise);
      assert.equal(p.reference, orig[i].reference);
    });
    assert.equal(parsed[1].description, 'CAFE, "THE" CORNER\nSECOND LINE');

    // Atomic state descriptions stay original (simplification is presentation/export-column only).
    assert.equal(state.statements[0].transactions[0].description, 'UPI/DR/1/RENT/HOUSE OWNER');
    assert.equal(state.statements[0].transactions[2].description, 'NEFT CR SALARY ACME CORP');

    const empty = exportsApi.buildTransactionsCsv(makeState({ statements: [] }), '2025-11');
    assert.equal(empty.ok, false);
    assert.equal(empty.error.code, 'no_data');
  });

  t.test('EXP-06 Excel export: Summary and Transactions sheets with correct row counts, values and preserved descriptions', function () {
    const state = exportFixtureState();
    const summary = calculations.summarizeMonth(state, '2025-11');
    const res = exportsApi.buildTransactionsWorkbook(state, '2025-11', XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Transactions_2025-11.xlsx');
    assert.equal(res.rowCount, 4);
    assert.ok(res.sheetNames.includes('Summary'));
    assert.ok(res.sheetNames.includes('Transactions'));
    assert.ok(res.sheetNames.includes('Rent & Tiffin'));

    const summaryRows = XLSX.utils.sheet_to_json(res.workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
    assert.equal(findSummaryValue(summaryRows, 'Month'), 'November 2025');
    assert.equal(findSummaryValue(summaryRows, 'Total Income'), utils.paiseToNumber(summary.totalIncomePaise));
    assert.equal(findSummaryValue(summaryRows, 'Total Expenses'), utils.paiseToNumber(summary.totalExpensesPaise));
    assert.equal(findSummaryValue(summaryRows, 'Total Credits'), utils.paiseToNumber(summary.totalCreditsPaise));
    assert.equal(findSummaryValue(summaryRows, 'Rent'), utils.paiseToNumber(summary.rentPaise));
    assert.equal(findSummaryValue(summaryRows, 'Tiffin'), utils.paiseToNumber(summary.tiffinPaise));
    assert.equal(findSummaryValue(summaryRows, 'Other Expenses (excl. Rent & Tiffin)'), utils.paiseToNumber(summary.otherExpensesPaise));
    assert.equal(findSummaryValue(summaryRows, 'Reconciliation Status'), 'reconciled');
    assert.equal(findSummaryValue(summaryRows, 'Pending Clarifications'), 1);
    const netRow = summaryRows.find(function (r) { return /Net Cash Flow/i.test(String(r[0])); });
    assert.ok(netRow);
    assert.equal(netRow[1], utils.paiseToNumber(summary.netCashFlowPaise));

    const txRows = XLSX.utils.sheet_to_json(res.workbook.Sheets.Transactions, { header: 1, raw: true, defval: null });
    assert.equal(txRows.length, 5);
    assert.deepEqual(txRows[0], ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data', 'Possible Duplicate']);
    assert.equal(txRows[1][0], '2025-11-01');
    assert.equal(txRows[1][1], 'UPI/DR/1/RENT/HOUSE OWNER');
    assert.equal(txRows[1][2], 'Rent');
    assert.equal(txRows[1][3], 'UPI');
    assert.equal(txRows[1][4], 12000);
    assert.equal(txRows[1][6], 'Rent');
    assert.equal(txRows[1][10], 'Confirmed');
    assert.equal(txRows[2][1], 'CAFE, "THE" CORNER\nSECOND LINE');
    assert.equal(txRows[2][2], 'CAFE, "THE" CORNER SECOND LINE');
    assert.ok(txRows[2][3] === null || txRows[2][3] === '', 'no channel for unparsed narration');
    assert.equal(txRows[2][4], 245.5);
    assert.equal(txRows[2][6], 'Food & Dining');
    assert.equal(txRows[3][1], 'NEFT CR SALARY ACME CORP');
    assert.equal(txRows[3][2], 'Salary Acme Corp');
    assert.equal(txRows[3][3], 'NEFT');
    assert.equal(txRows[3][5], 50000);
    assert.equal(txRows[3][6], 'Salary');
    assert.equal(txRows[3][9], 'UTR123456789012');
    assert.equal(txRows[4][1], 'UPI/DR/2/RANDOM PERSON');
    assert.equal(txRows[4][2], 'Random Person');
    assert.equal(txRows[4][3], 'UPI');
    assert.equal(txRows[4][6], 'Needs review');
    assert.equal(txRows[4][7], 'Personal Transfers');
    assert.equal(txRows[4][4], 500);

    const written = XLSX.write(res.workbook, { bookType: 'xlsx', type: 'buffer' });
    assert.ok(written.length > 0);
    const reread = XLSX.read(written, { type: 'buffer' });
    const rereadTx = XLSX.utils.sheet_to_json(reread.Sheets.Transactions, { header: 1, raw: true, defval: null });
    assert.equal(rereadTx.length, 5);
    assert.equal(rereadTx[2][1], 'CAFE, "THE" CORNER\nSECOND LINE');

    const empty = exportsApi.buildTransactionsWorkbook(makeState({ statements: [] }), '2025-11', XLSX, {});
    assert.equal(empty.ok, false);
    assert.equal(empty.error.code, 'no_data');
    const noEngine = exportsApi.buildTransactionsWorkbook(state, '2025-11', null, {});
    assert.equal(noEngine.ok, false);
    assert.equal(noEngine.error.code, 'excel_engine_unavailable');
  });

  t.test('EXP-07 Sample data in reports carries sample badge/notice in PDF, CSV and Excel', async function () {
    const state = demo.buildSampleState();
    assert.equal(storage.validateState(state).ok, true);
    const summary = calculations.summarizeMonth(state, '2025-11');
    assert.equal(summary.isSample, true);
    assert.equal(summary.pendingCount, 0);

    const pdfRes = exportsApi.buildPdfReport(pdfOptions(state, '2025-11'));
    assert.equal(pdfRes.ok, true, pdfRes.ok ? '' : JSON.stringify(pdfRes.error));
    const pdf = await extractPdf(pdfRes.bytes);
    assert.ok(pdf.text.includes('SAMPLE DATA'), 'sample badge/notice missing from PDF');
    assert.ok(/demo statements,\s*not a real bank statement/i.test(pdf.text));

    const csvRes = exportsApi.buildTransactionsCsv(state, '2025-11');
    assert.equal(csvRes.ok, true);
    const matrix = csvParser.tokenizeCSV(csvRes.csv.slice(1), ',');
    const header = matrix[0];
    const sampleIdx = header.indexOf('Sample Data');
    assert.ok(sampleIdx >= 0);
    assert.equal(matrix.length - 1, summary.txnCount);
    for (let i = 1; i < matrix.length; i++) assert.equal(matrix[i][sampleIdx], 'Yes');

    const wbRes = exportsApi.buildTransactionsWorkbook(state, '2025-11', XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(wbRes.ok, true);
    const summaryRows = XLSX.utils.sheet_to_json(wbRes.workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
    assert.ok(summaryRows.some(function (r) { return /SAMPLE DATA/i.test(String(r[0])); }), 'sample notice missing from Excel Summary');
    const txRows = XLSX.utils.sheet_to_json(wbRes.workbook.Sheets.Transactions, { header: 1, raw: true, defval: null });
    const sampleCol = txRows[0].indexOf('Sample Data');
    assert.ok(sampleCol >= 0);
    for (let i = 1; i < txRows.length; i++) assert.equal(txRows[i][sampleCol], 'Yes');
  });

  t.test('EXP-08 JSON backup export/import round-trip restores equal state; invalid backups rejected with messages', async function () {
    const state = demo.buildSampleState();
    state.settings.selectedMonths = ['2025-12', '2025-11'];
    state.settings.sidebarMode = 'compact';
    state.customCategories.push({ id: 'cat_pets', name: 'Pets', kind: 'expense', color: '#ff8800', order: 300, builtin: false, description: 'Pet care' });
    state.rules.push({ id: 'rule_pets', pattern: 'PET STORE', match: 'contains', direction: 'debit', categoryId: 'cat_pets', createdAt: '2026-01-01T00:00:00.000Z', enabled: true });
    assert.equal(storage.validateState(state).ok, true);

    const text = storage.exportBackup(state);
    assert.equal(typeof text, 'string');
    assert.equal(JSON.parse(text).schemaVersion, 1);
    const imported = storage.importBackup(text);
    assert.equal(imported.ok, true, imported.ok ? '' : imported.error);
    assert.deepEqual(imported.state, state);
    assert.equal(imported.state.schemaVersion, 1);

    const badJson = storage.importBackup('{not json');
    assert.equal(badJson.ok, false);
    assert.match(badJson.error, /not valid JSON/i);
    const empty = storage.importBackup('   ');
    assert.equal(empty.ok, false);
    assert.match(empty.error, /empty/i);
    const wrongVersion = storage.importBackup(JSON.stringify(Object.assign({}, state, { schemaVersion: 2 })));
    assert.equal(wrongVersion.ok, false);
    assert.match(wrongVersion.error, /Unsupported data version/i);
    const missingArrays = storage.importBackup(JSON.stringify(Object.assign({}, state, { statements: null })));
    assert.equal(missingArrays.ok, false);
    assert.match(missingArrays.error, /statements/i);

    const badTxnState = JSON.parse(JSON.stringify(state));
    badTxnState.statements[0].transactions[0].creditPaise = badTxnState.statements[0].transactions[0].debitPaise || 1;
    badTxnState.statements[0].transactions[0].debitPaise = 1;
    badTxnState.statements[0].transactions[0].creditPaise = 1;
    const badTxn = storage.importBackup(JSON.stringify(badTxnState));
    assert.equal(badTxn.ok, false);
    assert.match(badTxn.error, /exactly one positive debit or credit/i);

    const badRuleState = JSON.parse(JSON.stringify(state));
    badRuleState.rules[0].match = 'fuzzy';
    const badRule = storage.importBackup(JSON.stringify(badRuleState));
    assert.equal(badRule.ok, false);
    assert.match(badRule.error, /Rule #1 is malformed/i);

    const badCatState = JSON.parse(JSON.stringify(state));
    badCatState.customCategories[0].kind = 'system';
    const badCat = storage.importBackup(JSON.stringify(badCatState));
    assert.equal(badCat.ok, false);
    assert.match(badCat.error, /Custom category #1 is malformed/i);

    // Async server-backed persistence (MySQL via HTTP in the app). The fake backend mirrors the
    // documented backend adapter contract: {load, save, reset} returning Promises.
    const store = { value: null };
    const backend = {
      load: async function () {
        if (!store.value) return { ok: true, state: storage.defaultState(), empty: true, storage: { engine: 'mysql', bytes: 0 } };
        return { ok: true, state: JSON.parse(JSON.stringify(store.value)), empty: false, storage: { engine: 'mysql', bytes: JSON.stringify(store.value).length } };
      },
      save: async function (next) { store.value = JSON.parse(JSON.stringify(next)); return { ok: true, storage: { engine: 'mysql', bytes: JSON.stringify(next).length } }; },
      reset: async function () { store.value = null; return { ok: true, state: storage.defaultState(), empty: true, storage: { engine: 'mysql', bytes: 0 } }; }
    };
    const saved = await storage.saveState(state, backend);
    assert.equal(saved.ok, true, saved.ok ? '' : saved.error);
    assert.ok(saved.storage && saved.storage.bytes > 0);
    assert.equal(saved.storage.engine, 'mysql');
    const loaded = await storage.loadState(backend);
    assert.equal(loaded.ok, true);
    assert.equal(loaded.empty, false);
    assert.deepEqual(loaded.state, state);
    const cleared = await storage.clearState(backend);
    assert.equal(cleared.ok, true);
    const afterClear = await storage.loadState(backend);
    assert.equal(afterClear.ok, true);
    assert.equal(afterClear.empty, true);
    assert.equal(afterClear.state.statements.length, 0);

    // Invalid state is rejected locally before the backend is called.
    let saveCalls = 0;
    const spyBackend = { load: backend.load, save: async function () { saveCalls++; return { ok: true }; }, reset: backend.reset };
    const invalidState = Object.assign({}, state, { schemaVersion: 2 });
    const invalidSave = await storage.saveState(invalidState, spyBackend);
    assert.equal(invalidSave.ok, false);
    assert.match(invalidSave.error, /Unsupported data version/i);
    assert.equal(saveCalls, 0);

    // Server/network failures are surfaced, never silently treated as saved or loaded.
    const failing = {
      load: async function () { return { ok: false, error: 'MySQL connection refused', code: 'db_unavailable' }; },
      save: async function () { return { ok: false, error: 'Database write failed', code: 'db_error' }; },
      reset: async function () { return { ok: false, error: 'Database reset failed', code: 'db_error' }; }
    };
    const failedLoad = await storage.loadState(failing);
    assert.equal(failedLoad.ok, false);
    assert.match(failedLoad.error, /MySQL connection refused/);
    assert.equal(failedLoad.state.statements.length, 0);
    const failedSave = await storage.saveState(state, failing);
    assert.equal(failedSave.ok, false);
    assert.match(failedSave.error, /Database write failed/);
    const failedClear = await storage.clearState(failing);
    assert.equal(failedClear.ok, false);
    assert.match(failedClear.error, /Database reset failed/);
  });

  t.test('STOR-01 HTTP backend adapter maps GET/PUT/DELETE, validates server state, and reports network failures with npm start guidance', async function () {
    const state = demo.buildSampleState();
    state.settings.selectedMonths = ['2025-11'];
    state.settings.sidebarMode = 'compact';
    const calls = [];
    const fetchImpl = async function (url, init) {
      calls.push({ url: url, method: init.method, body: init.body });
      if (init.method === 'GET') return { ok: true, status: 200, text: async function () { return JSON.stringify({ ok: true, state: state, empty: false, storage: { engine: 'mysql', database: 'finlens', bytes: 1234 } }); } };
      if (init.method === 'PUT') {
        const body = JSON.parse(init.body);
        assert.deepEqual(body.state, state);
        return { ok: true, status: 200, text: async function () { return JSON.stringify({ ok: true, empty: false, storage: { engine: 'mysql', database: 'finlens', bytes: 1300 } }); } };
      }
      if (init.method === 'DELETE') return { ok: true, status: 200, text: async function () { return JSON.stringify({ ok: true, state: storage.defaultState(), empty: true, storage: { engine: 'mysql', database: 'finlens', bytes: 0 } }); } };
      return { ok: false, status: 405, text: async function () { return JSON.stringify({ ok: false, error: { code: 'method_not_allowed', message: 'Method not allowed' } }); } };
    };
    const backend = storage.createHttpBackend({ baseUrl: 'http://127.0.0.1:4173', fetchImpl: fetchImpl });
    assert.equal(backend.endpoint, 'http://127.0.0.1:4173/api/state');
    const loaded = await storage.loadState(backend);
    assert.equal(loaded.ok, true, loaded.ok ? '' : loaded.error);
    assert.deepEqual(loaded.state, state);
    assert.equal(loaded.storage.engine, 'mysql');
    const saved = await storage.saveState(state, backend);
    assert.equal(saved.ok, true, saved.ok ? '' : saved.error);
    assert.equal(saved.storage.bytes, 1300);
    const cleared = await storage.clearState(backend);
    assert.equal(cleared.ok, true);
    assert.ok(cleared.state && cleared.state.statements.length === 0, 'DELETE reset should return the default empty state');
    assert.deepEqual(calls.map(function (c) { return c.method; }), ['GET', 'PUT', 'DELETE']);
    assert.ok(calls.every(function (c) { return c.url === 'http://127.0.0.1:4173/api/state'; }));

    // HTTP error with a JSON error payload is surfaced.
    const httpErrorBackend = storage.createHttpBackend({ fetchImpl: async function () { return { ok: false, status: 503, text: async function () { return JSON.stringify({ ok: false, error: { code: 'db_unavailable', message: 'MySQL is not reachable' } }); } }; } });
    const httpErr = await storage.loadState(httpErrorBackend);
    assert.equal(httpErr.ok, false);
    assert.match(httpErr.error, /MySQL is not reachable/);
    assert.equal(httpErr.code, 'db_unavailable');

    // Invalid server state is rejected.
    const badStateBackend = storage.createHttpBackend({ fetchImpl: async function () { return { ok: true, status: 200, text: async function () { return JSON.stringify({ ok: true, state: { schemaVersion: 99 }, empty: false }); } }; } });
    const bad = await storage.loadState(badStateBackend);
    assert.equal(bad.ok, false);
    assert.match(bad.error, /Server returned invalid state/i);

    // Network failure / offline server guides the user to start the local server.
    const offlineBackend = storage.createHttpBackend({ fetchImpl: async function () { throw new Error('ECONNREFUSED'); } });
    const offline = await storage.loadState(offlineBackend);
    assert.equal(offline.ok, false);
    assert.match(offline.error, /npm start/);
    assert.match(offline.error, /FinLens server/i);
    const offlineSave = await storage.saveState(state, offlineBackend);
    assert.equal(offlineSave.ok, false);
    assert.match(offlineSave.error, /npm start/);

    // Non-JSON HTTP error page still produces an actionable message.
    const htmlErrorBackend = storage.createHttpBackend({ fetchImpl: async function () { return { ok: false, status: 502, text: async function () { return '<html>Bad gateway</html>'; } }; } });
    const htmlErr = await storage.loadState(htmlErrorBackend);
    assert.equal(htmlErr.ok, false);
    assert.match(htmlErr.error, /HTTP 502/);
    assert.match(htmlErr.error, /npm start/);
  });

  t.test('EXP-09 PDF layout polish: reconciliation heading and its table stay on one page; status cards use non-truncated text', async function () {
    const state = resolvePendingForMonth(demo.buildSampleState(), '2025-12');
    const res = exportsApi.buildPdfReport(pdfOptions(state, '2025-12'));
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const pdf = await extractPdf(res.bytes);

    const section7Pages = pdf.pages.filter(function (p) { return /Balance Reconciliation/.test(p.text); });
    assert.equal(section7Pages.length, 1, 'section 7 heading should appear on exactly one page');
    assert.match(section7Pages[0].text, /Reconciliation check/, 'the reconciliation table must start on the same page as its heading');
    assert.match(section7Pages[0].text, /Calculated Closing Balance/);
    assert.match(section7Pages[0].text, /Reconciled/);

    const first = pdf.pages[0].text;
    assert.match(first, /BALANCE RECONCILIATION/);
    assert.match(first, /RECONCILED/);
    assert.match(first, /Equation matches statement closing\./);
    assert.match(first, /ALL RESOLVED/);
    assert.ok(!/Equation matches the statement closing\./.test(first), 'old long status copy could overflow its card and must be gone');

    // Every history row must stay inside the landscape page margins (no table overflow past the right edge).
    const historyPages = pdf.pages.filter(function (p) { return /Complete Transaction History/.test(p.text) || /Ref \/ UTR/.test(p.text); });
    assert.ok(historyPages.length >= 2, 'complete history should start on a fresh page and repeat its header when needed');
    historyPages.forEach(function (p) {
      p.items.forEach(function (it) {
        // Stay inside the physical page (PDF.js widths can include a trailing space, so allow a small tolerance).
        if (it.width > 0) assert.ok(it.x + it.width <= p.width - 4, 'text item overflows the PDF page on page ' + p.pageNumber + ': ' + it.str);
      });
    });
  });

  t.test('EXP-10 CSV multi-month export: combined rows, months, simplified columns, range filename, single-array parity', function () {
    const state = multiMonthExportState();
    const header = ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data'];

    const multi = exportsApi.buildTransactionsCsv(state, ['2025-11', '2025-12']);
    assert.equal(multi.ok, true, multi.ok ? '' : JSON.stringify(multi.error));
    assert.equal(multi.filename, 'FinLens_Transactions_2025-11_to_2025-12.csv');
    assert.equal(multi.rowCount, 4);
    const matrix = csvParser.tokenizeCSV(multi.csv.slice(1), ',');
    assert.deepEqual(matrix[0], header);
    assert.equal(matrix.length, 5);
    assert.deepEqual(matrix.slice(1).map(function (r) { return r[0]; }), ['2025-11-01', '2025-11-03', '2025-12-02', '2025-12-03']);
    assert.deepEqual(matrix.slice(1).map(function (r) { return r[13]; }), ['2025-11', '2025-11', '2025-12', '2025-12']);
    assert.deepEqual(matrix.slice(1).map(function (r) { return r[2]; }), ['Rent', 'Salary Nov 2025 Acme Corp', 'Zomato', 'Salary Dec 2025 Acme Corp']);
    assert.deepEqual(matrix.slice(1).map(function (r) { return r[3]; }), ['UPI', 'NEFT', 'UPI', 'NEFT']);
    // Original descriptions are preserved verbatim.
    assert.equal(matrix[1][1], 'UPI/DR/1/RENT/HOUSE OWNER');
    assert.equal(matrix[2][1], 'NEFT CR SALARY NOV 2025 ACME CORP');
    assert.equal(matrix[3][1], 'UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR');
    assert.equal(matrix[4][1], 'NEFT CR SALARY DEC 2025 ACME CORP 0097690162095 WDL TFR');
    assert.equal(matrix[3][4], '380.00');
    assert.equal(matrix[4][5], '50000.00');
    // Combined summary metadata
    assert.equal(multi.summary.monthKey, null);
    assert.equal(multi.summary.isMulti, true);
    assert.deepEqual(multi.summary.selectedMonths, ['2025-12', '2025-11']);
    assert.equal(multi.summary.primaryMonth, '2025-12');
    assert.equal(multi.summary.totalCreditsPaise, 10000000);
    assert.equal(multi.summary.totalDebitsPaise, 1238000);
    assert.equal(multi.summary.statementCount, 2);
    assert.equal(multi.summary.reconStatus, 'reconciled');

    // Unordered selection produces the same rows and range filename.
    const unordered = exportsApi.buildTransactionsCsv(state, ['2025-12', '2025-11']);
    assert.equal(unordered.ok, true);
    assert.equal(unordered.filename, 'FinLens_Transactions_2025-11_to_2025-12.csv');
    assert.equal(unordered.csv, multi.csv);

    // Non-contiguous selection filename spans oldest -> newest.
    assert.equal(exportsApi.txFilename(['2025-12', '2025-10'], 'csv'), 'FinLens_Transactions_2025-10_to_2025-12.csv');
    assert.equal(exportsApi.txFilename('2025-11', 'csv'), 'FinLens_Transactions_2025-11.csv');
    assert.equal(exportsApi.txFilename(['2025-12'], 'xlsx'), 'FinLens_Transactions_2025-12.xlsx');

    // Single-month array keeps the single-month filename and rows.
    const singleArr = exportsApi.buildTransactionsCsv(state, ['2025-12']);
    assert.equal(singleArr.ok, true);
    assert.equal(singleArr.filename, 'FinLens_Transactions_2025-12.csv');
    assert.equal(singleArr.rowCount, 2);
    const singleMatrix = csvParser.tokenizeCSV(singleArr.csv.slice(1), ',');
    assert.deepEqual(singleMatrix.slice(1).map(function (r) { return r[0]; }), ['2025-12-02', '2025-12-03']);
    assert.deepEqual(singleMatrix.slice(1).map(function (r) { return r[13]; }), ['2025-12', '2025-12']);
    assert.equal(singleMatrix[1][2], 'Zomato');
    assert.equal(singleMatrix[1][3], 'UPI');

    // Single string selection unchanged.
    const singleStr = exportsApi.buildTransactionsCsv(state, '2025-11');
    assert.equal(singleStr.ok, true);
    assert.equal(singleStr.filename, 'FinLens_Transactions_2025-11.csv');
    assert.equal(singleStr.rowCount, 2);
    assert.equal(singleStr.summary.monthKey, '2025-11');

    // Row builder directly: simplified/channel added, original description kept, months per row.
    const rowSingle = exportsApi.buildTransactionRows(state, '2025-12');
    assert.equal(rowSingle.length, 2);
    rowSingle.forEach(function (r) {
      assert.equal(r.month, '2025-12');
      assert.equal(typeof r.description, 'string');
      assert.equal(typeof r.simplifiedName, 'string');
      assert.ok(r.simplifiedName.length > 0);
      assert.equal(typeof r.channel, 'string');
    });
    assert.equal(rowSingle[0].simplifiedName, 'Zomato');
    assert.equal(rowSingle[0].channel, 'UPI');
    assert.equal(rowSingle[1].simplifiedName, 'Salary Dec 2025 Acme Corp');
    assert.equal(rowSingle[1].channel, 'NEFT');
    const rowMulti = exportsApi.buildTransactionRows(state, ['2025-11', '2025-12']);
    assert.equal(rowMulti.length, 4);
    assert.deepEqual(rowMulti.map(function (r) { return r.month; }), ['2025-11', '2025-11', '2025-12', '2025-12']);
    assert.equal(rowMulti[0].simplifiedName, 'Rent');
    assert.equal(rowMulti[0].description, 'UPI/DR/1/RENT/HOUSE OWNER');

    // Unknown months / no data
    const noValid = exportsApi.buildTransactionsCsv(state, ['2024-01', '2024-02']);
    assert.equal(noValid.ok, false);
    assert.equal(noValid.error.code, 'no_data');
    assert.match(noValid.error.message, /selected months/i);
    const badSingle = exportsApi.buildTransactionsCsv(state, '2024-01');
    assert.equal(badSingle.ok, false);
    assert.equal(badSingle.error.code, 'no_data');
    assert.match(badSingle.error.message, /January 2024/);
    const emptyMulti = exportsApi.buildTransactionsCsv(makeState({ statements: [] }), ['2025-11', '2025-12']);
    assert.equal(emptyMulti.ok, false);
    assert.equal(emptyMulti.error.code, 'no_data');
    assert.deepEqual(exportsApi.buildTransactionRows(makeState({ statements: [] }), ['2025-11']), []);
  });

  t.test('EXP-11 Excel multi-month export: combined Summary values/label, combined Transactions rows with simplified columns, range filename', function () {
    const state = multiMonthExportState();
    const res = exportsApi.buildTransactionsWorkbook(state, ['2025-11', '2025-12'], XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.filename, 'FinLens_Transactions_2025-11_to_2025-12.xlsx');
    assert.equal(res.rowCount, 4);
    assert.ok(res.sheetNames.includes('Summary'));
    assert.ok(res.sheetNames.includes('Transactions'));

    const summaryRows = XLSX.utils.sheet_to_json(res.workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
    assert.equal(findSummaryValue(summaryRows, 'Month'), 'November 2025 – December 2025 (2 months)');
    assert.equal(findSummaryValue(summaryRows, 'Statements'), 2);
    assert.equal(findSummaryValue(summaryRows, 'Total Credits'), 100000);
    assert.equal(findSummaryValue(summaryRows, 'Total Debits'), 12380);
    assert.equal(findSummaryValue(summaryRows, 'Total Income'), 100000);
    assert.equal(findSummaryValue(summaryRows, 'Total Expenses'), 12380);
    assert.equal(findSummaryValue(summaryRows, 'Rent'), 12000);
    assert.equal(findSummaryValue(summaryRows, 'Reconciliation Status'), 'reconciled');
    assert.equal(findSummaryValue(summaryRows, 'Pending Clarifications'), 0);

    const txRows = XLSX.utils.sheet_to_json(res.workbook.Sheets.Transactions, { header: 1, raw: true, defval: null });
    assert.equal(txRows.length, 5);
    assert.deepEqual(txRows[0], ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data', 'Possible Duplicate']);
    assert.deepEqual(txRows.slice(1).map(function (r) { return r[0]; }), ['2025-11-01', '2025-11-03', '2025-12-02', '2025-12-03']);
    assert.deepEqual(txRows.slice(1).map(function (r) { return r[13]; }), ['2025-11', '2025-11', '2025-12', '2025-12']);
    assert.deepEqual(txRows.slice(1).map(function (r) { return r[2]; }), ['Rent', 'Salary Nov 2025 Acme Corp', 'Zomato', 'Salary Dec 2025 Acme Corp']);
    assert.deepEqual(txRows.slice(1).map(function (r) { return r[3]; }), ['UPI', 'NEFT', 'UPI', 'NEFT']);
    assert.equal(txRows[3][1], 'UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR');
    assert.equal(txRows[3][4], 380);
    assert.equal(txRows[4][5], 50000);
    assert.equal(txRows[4][9], 'UTR-DEC-1');

    const singleArr = exportsApi.buildTransactionsWorkbook(state, ['2025-12'], XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(singleArr.ok, true);
    assert.equal(singleArr.filename, 'FinLens_Transactions_2025-12.xlsx');
    assert.equal(singleArr.rowCount, 2);
    const singleSummary = XLSX.utils.sheet_to_json(singleArr.workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
    assert.equal(findSummaryValue(singleSummary, 'Month'), 'December 2025');
    assert.equal(findSummaryValue(singleSummary, 'Total Credits'), 50000);
    assert.equal(findSummaryValue(singleSummary, 'Total Debits'), 380);

    const emptyMulti = exportsApi.buildTransactionsWorkbook(makeState({ statements: [] }), ['2025-11', '2025-12'], XLSX, {});
    assert.equal(emptyMulti.ok, false);
    assert.equal(emptyMulti.error.code, 'no_data');
    assert.match(emptyMulti.error.message, /selected months/i);
    const noValid = exportsApi.buildTransactionsWorkbook(state, ['2024-01'], XLSX, {});
    assert.equal(noValid.ok, false);
    assert.equal(noValid.error.code, 'no_data');
    const noEngine = exportsApi.buildTransactionsWorkbook(state, ['2025-11', '2025-12'], null, {});
    assert.equal(noEngine.ok, false);
    assert.equal(noEngine.error.code, 'excel_engine_unavailable');
  });

  t.test('EXP-12 multi-month PDF stays per month and keeps original narrations unchanged', async function () {
    const state = multiMonthExportState();
    const pdfRes = exportsApi.buildPdfReport(pdfOptions(state, '2025-12'));
    assert.equal(pdfRes.ok, true, pdfRes.ok ? '' : JSON.stringify(pdfRes.error));
    assert.equal(pdfRes.filename, 'FinLens_Report_2025-12.pdf');
    const pdf = await extractPdf(pdfRes.bytes);
    const flat = pdf.text.replace(/\s+/g, '');
    assert.ok(flat.includes('ZOMATOL/HDFC/zomato.pay'), 'original Zomato narration preserved in PDF');
    assert.ok(flat.includes('0097690162095'), 'reference tail preserved in PDF narration');
    assert.ok(flat.includes('NEFTCRSALARYDEC2025ACMECORP0097690162095WDLTFR'), 'original salary narration preserved in PDF');
    // PDF stays on the original narration columns; simplified columns are CSV/Excel-only.
    assert.ok(!pdf.compactText.includes('SimplifiedName'));
    assert.ok(pdf.text.includes('Complete Transaction History'));
    // Multi-month CSV/Excel are combined, but PDF reports one requested month at a time.
    const novPdf = exportsApi.buildPdfReport(pdfOptions(state, '2025-11'));
    assert.equal(novPdf.ok, true, novPdf.ok ? '' : JSON.stringify(novPdf.error));
    assert.equal(novPdf.filename, 'FinLens_Report_2025-11.pdf');
    const novPdfDoc = await extractPdf(novPdf.bytes);
    assert.ok(novPdfDoc.text.includes('November 2025'));
    assert.ok(!novPdfDoc.text.includes('December 2025'));
    assert.ok(!novPdfDoc.text.replace(/\s+/g, '').includes('ZOMATOL/HDFC'));
  });

  t.test('STOR-02 settings selectedMonths/sidebarMode: defaults, validation, legacy backup normalization and round-trip', async function () {
    const def = storage.defaultState();
    assert.deepEqual(def.settings.selectedMonths, []);
    assert.equal(def.settings.sidebarMode, 'expanded');
    assert.equal(def.settings.theme, 'system');
    assert.equal(def.settings.dateOrder, 'DMY');
    assert.equal(def.settings.activeMonth, null);

    const legacy = demo.buildSampleState();
    delete legacy.settings.selectedMonths;
    delete legacy.settings.sidebarMode;
    assert.equal(storage.validateState(legacy).ok, true);
    const importedLegacy = storage.importBackup(JSON.stringify(legacy));
    assert.equal(importedLegacy.ok, true, importedLegacy.ok ? '' : importedLegacy.error);
    assert.deepEqual(importedLegacy.state.settings.selectedMonths, []);
    assert.equal(importedLegacy.state.settings.sidebarMode, 'expanded');
    assert.equal(Object.prototype.hasOwnProperty.call(legacy.settings, 'selectedMonths'), false, 'input object not mutated');

    const custom = JSON.parse(JSON.stringify(legacy));
    custom.settings.selectedMonths = ['2025-12', '2025-11'];
    custom.settings.sidebarMode = 'compact';
    assert.equal(storage.validateState(custom).ok, true);
    const imported = storage.importBackup(storage.exportBackup(custom));
    assert.equal(imported.ok, true, imported.ok ? '' : imported.error);
    assert.deepEqual(imported.state.settings.selectedMonths, ['2025-12', '2025-11']);
    assert.equal(imported.state.settings.sidebarMode, 'compact');
    assert.deepEqual(imported.state, custom);

    const emptySel = JSON.parse(JSON.stringify(custom));
    emptySel.settings.selectedMonths = [];
    assert.equal(storage.validateState(emptySel).ok, true);

    const badCases = [
      ['non-array selectedMonths', function (s) { s.settings.selectedMonths = '2025-11'; }, /Invalid selected months/i],
      ['null selectedMonths', function (s) { s.settings.selectedMonths = null; }, /Invalid selected months/i],
      ['numeric month entry', function (s) { s.settings.selectedMonths = [202512]; }, /Invalid selected month/i],
      ['out-of-range month', function (s) { s.settings.selectedMonths = ['2025-13']; }, /Invalid selected month/i],
      ['malformed month', function (s) { s.settings.selectedMonths = ['2025-1']; }, /Invalid selected month/i],
      ['duplicate month', function (s) { s.settings.selectedMonths = ['2025-11', '2025-11']; }, /Duplicate selected month/i],
      ['bad sidebarMode', function (s) { s.settings.sidebarMode = 'collapsed'; }, /Invalid sidebar mode/i],
      ['null sidebarMode', function (s) { s.settings.sidebarMode = null; }, /Invalid sidebar mode/i],
      ['numeric sidebarMode', function (s) { s.settings.sidebarMode = 1; }, /Invalid sidebar mode/i]
    ];
    badCases.forEach(function (entry) {
      const copy = JSON.parse(JSON.stringify(custom));
      entry[1](copy);
      const v = storage.validateState(copy);
      assert.equal(v.ok, false, entry[0] + ' should be rejected');
      assert.match(v.error, entry[2], entry[0]);
      const saved = storage.importBackup(JSON.stringify(copy));
      assert.equal(saved.ok, false, entry[0] + ' backup should be rejected');
    });

    const legacyBackend = { load: async function () { return { ok: true, state: JSON.parse(JSON.stringify(legacy)), empty: false }; } };
    const loaded = await storage.loadState(legacyBackend);
    assert.equal(loaded.ok, true, loaded.ok ? '' : loaded.error);
    assert.deepEqual(loaded.state.settings.selectedMonths, []);
    assert.equal(loaded.state.settings.sidebarMode, 'expanded');

    const customBackend = { load: async function () { return { ok: true, state: JSON.parse(JSON.stringify(custom)), empty: false }; } };
    const loadedCustom = await storage.loadState(customBackend);
    assert.equal(loadedCustom.ok, true);
    assert.deepEqual(loadedCustom.state.settings.selectedMonths, ['2025-12', '2025-11']);
    assert.equal(loadedCustom.state.settings.sidebarMode, 'compact');

    const badBackend = { load: async function () { const s = JSON.parse(JSON.stringify(custom)); s.settings.sidebarMode = 'weird'; return { ok: true, state: s, empty: false }; } };
    const badLoaded = await storage.loadState(badBackend);
    assert.equal(badLoaded.ok, false);
    assert.match(badLoaded.error, /Invalid sidebar mode/i);

    const badMonthsBackend = { load: async function () { const s = JSON.parse(JSON.stringify(custom)); s.settings.selectedMonths = ['nope']; return { ok: true, state: s, empty: false }; } };
    const badMonthsLoaded = await storage.loadState(badMonthsBackend);
    assert.equal(badMonthsLoaded.ok, false);
    assert.match(badMonthsLoaded.error, /Invalid selected month/i);
  });
}
