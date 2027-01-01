import assert from 'node:assert/strict';
import {
  parser, categoryEngine, calculations, duplicates, exportsApi, utils,
  XLSX, jsPDF, autoTable, fonts
} from '../helpers/load-core.mjs';
import {
  bufFromString, makeState, makeStatement, extractPdf
} from '../helpers/fixtures.mjs';

const CSV = [
  'HDFC Bank',
  'Account No: XXXXXX4321',
  'Statement Period: 01/11/2025 to 30/11/2025',
  '"Opening Balance: 50,000.00"',
  'Date,Narration,Debit,Credit,Balance',
  '01/11/2025,NEFT CR SALARY NOV 2025 ACME CORP,,50000.00,100000.00',
  '02/11/2025,UPI/DR/100001/RENT/HOUSE OWNER,12000.00,,88000.00',
  '03/11/2025,UPI/DR/100002/TIFFIN SERVICE,2500.00,,85500.00',
  '04/11/2025,UPI/DR/100003/BLINKIT,1000.00,,84500.00',
  '05/11/2025,UPI/CR/100004/AMAZON REFUND,,500.00,85000.00',
  '06/11/2025,UPI/DR/100005/RANDOM PERSON,1000.00,,84000.00',
  '07/11/2025,UPI/DR/100006/OWN ACCOUNT SWEEP TO,5000.00,,79000.00',
  '08/11/2025,UPI/CR/100007/OWN ACCOUNT SWEEP FROM,,5000.00,84000.00',
  '"Closing Balance: 84,000.00"',
].join('\n');

async function importCsvFlow() {
  const parsed = await parser.parseFile({
    name: 'hdfc-nov-2025.csv',
    arrayBuffer: bufFromString(CSV),
    size: CSV.length,
    dateOrder: 'DMY'
  });
  assert.equal(parsed.ok, true, parsed.ok ? '' : JSON.stringify(parsed.error));
  const draft = parsed.draft;
  const state = makeState({ statements: [] });
  const categorized = categoryEngine.categorizeAll(draft.transactions, state.rules, state);
  const stId = 'st_int_1';
  categorized.forEach(function (tx) {
    tx.statementId = stId;
    tx.monthKey = draft.meta.reportMonth;
  });
  const statement = makeStatement({
    id: stId,
    fileName: 'hdfc-nov-2025.csv',
    format: draft.format,
    parser: draft.parser,
    meta: draft.meta,
    transactions: categorized,
    isSample: false
  });
  state.statements.push(statement);
  state.settings.activeMonth = draft.meta.reportMonth;
  return { state, draft, statement };
}

function resolvePending(state, monthKey) {
  const s = state.statements.find(function (x) { return x.meta.reportMonth === monthKey; });
  let changed = 0;
  s.transactions = s.transactions.map(function (tx) {
    if (tx.status === 'categorized') return tx;
    const catId = tx.suggestedCategoryId || (tx.debitPaise > 0 ? 'other-expenses' : 'other-credits');
    const updated = categoryEngine.applyUserCategory(tx, catId, state, { source: 'user', now: '2026-01-01T00:00:00.000Z' });
    if (updated) changed++;
    return updated || tx;
  });
  return changed;
}

function pdfOpts(state) {
  return { state, monthKey: '2025-11', jsPDF: { jsPDF }, autoTable, fonts, generatedAt: '2026-01-01T00:00:00.000Z' };
}

export default function (t) {
  t.test('INT-01 Integration CSV buffer -> parse -> categorizeAll -> state -> summarizeMonth -> reconcile -> duplicate re-upload check', async function () {
    const { state, draft, statement } = await importCsvFlow();
    assert.equal(draft.meta.reportMonth, '2025-11');
    assert.equal(draft.transactions.length, 8);
    assert.equal(draft.meta.bankName, 'HDFC Bank');
    assert.equal(draft.meta.openingBalancePaise, 5000000);
    assert.equal(draft.meta.openingBalanceSource, 'statement');
    assert.equal(draft.meta.closingBalancePaise, 8400000);
    assert.equal(draft.meta.closingBalanceSource, 'statement');
    assert.equal(statement.transactions.length, 8);

    const txns = statement.transactions;
    assert.equal(txns[0].categoryId, 'salary');
    assert.equal(txns[1].categoryId, 'rent');
    assert.equal(txns[2].categoryId, 'tiffin');
    assert.equal(txns[3].categoryId, 'groceries');
    assert.equal(txns[4].categoryId, 'refunds');
    assert.equal(txns[5].status, 'needs_review');
    assert.equal(txns[5].categoryId, null);
    assert.equal(txns[5].suggestedCategoryId, 'personal-transfers');
    assert.equal(txns[5].clarificationType, 'personal-transfer');
    assert.equal(txns[6].categoryId, 'internal-transfer');
    assert.equal(txns[7].categoryId, 'internal-transfer');

    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.txnCount, 8);
    assert.equal(s.totalCreditsPaise, 5550000);
    assert.equal(s.totalDebitsPaise, 2150000);
    assert.equal(s.totalIncomePaise, 5000000);
    assert.equal(s.totalRefundsPaise, 50000);
    assert.equal(s.totalReimbursementsPaise, 0);
    assert.equal(s.totalPersonalReceivedPaise, 0);
    assert.equal(s.pendingCreditsPaise, 0);
    assert.equal(s.excludedCreditsPaise, 500000);
    assert.equal(s.totalExpensesPaise, 1650000);
    assert.equal(s.excludedDebitsPaise, 500000);
    assert.equal(s.pendingDebitsPaise, 100000);
    assert.equal(s.rentPaise, 1200000);
    assert.equal(s.tiffinPaise, 250000);
    assert.equal(s.otherExpensesPaise, 200000);
    assert.equal(s.netSpendingPaise, 1600000);
    assert.equal(s.netCashFlowPaise, 3400000);
    assert.equal(s.openingBalancePaise, 5000000);
    assert.equal(s.closingBalancePaise, 8400000);
    assert.equal(s.computedClosingPaise, 8400000);
    assert.equal(s.differencePaise, 0);
    assert.equal(s.reconStatus, 'reconciled');
    assert.equal(s.pendingCount, 1);
    assert.equal(s.totalDebitsPaise, s.totalExpensesPaise + s.excludedDebitsPaise);
    assert.equal(s.totalCreditsPaise, s.totalIncomePaise + s.totalRefundsPaise + s.totalReimbursementsPaise + s.totalPersonalReceivedPaise + s.pendingCreditsPaise + s.excludedCreditsPaise);
    assert.equal(s.totalExpensesPaise, s.rentPaise + s.tiffinPaise + s.otherExpensesPaise);
    assert.equal(s.netCashFlowPaise, s.totalCreditsPaise - s.totalDebitsPaise);
    assert.equal(s.closingBalancePaise - s.openingBalancePaise, s.netCashFlowPaise);

    const beforeResolvePdf = exportsApi.buildPdfReport(pdfOpts(state));
    assert.equal(beforeResolvePdf.ok, false);
    assert.equal(beforeResolvePdf.error.code, 'unresolved_clarifications');
    assert.equal(beforeResolvePdf.error.pendingCount, 1);

    const parsedAgain = await parser.parseFile({
      name: 'hdfc-nov-2025.csv',
      arrayBuffer: bufFromString(CSV),
      size: CSV.length,
      dateOrder: 'DMY'
    });
    assert.equal(parsedAgain.ok, true);
    const dup = duplicates.findDuplicates(parsedAgain.draft.transactions, s.transactions);
    assert.equal(dup.results.length, 8);
    dup.results.forEach(function (r) {
      assert.ok(r);
      assert.equal(r.strength, 'strong');
      assert.equal(r.defaultInclude, false);
      assert.equal(r.duplicateOfType, 'existing');
    });
    assert.equal(dup.results.filter(function (r) { return r && r.defaultInclude !== false; }).length, 0);
  });

  t.test('INT-01 Integration resolve pending then export PDF, CSV and XLSX', async function () {
    const { state } = await importCsvFlow();
    const changed = resolvePending(state, '2025-11');
    assert.equal(changed, 1);
    const resolved = state.statements[0].transactions[5];
    assert.equal(resolved.status, 'categorized');
    assert.equal(resolved.categoryId, 'personal-transfers');
    assert.equal(resolved.source, 'user');
    assert.equal(resolved.clarificationType, 'personal-transfer');
    assert.equal(resolved.debitPaise, 100000);

    const s = calculations.summarizeMonth(state, '2025-11');
    assert.equal(s.pendingCount, 0);
    assert.equal(s.pendingDebitsPaise, 0);
    assert.equal(s.totalExpensesPaise, 1650000);
    assert.equal(s.otherExpensesPaise, 200000);
    assert.equal(s.reconStatus, 'reconciled');
    assert.equal(s.differencePaise, 0);
    assert.ok(s.otherBreakdown.some(function (b) { return b.categoryId === 'personal-transfers' && b.totalPaise === 100000; }));
    assert.ok(!s.otherBreakdown.some(function (b) { return b.pending; }));

    const pdfRes = exportsApi.buildPdfReport(pdfOpts(state));
    assert.equal(pdfRes.ok, true, pdfRes.ok ? '' : JSON.stringify(pdfRes.error));
    const pdf = await extractPdf(pdfRes.bytes);
    assert.ok(pdf.text.includes('RECONCILED'));
    const headings = ['Monthly Financial Overview', 'Rent Expense', 'Tiffin Expense', 'Other Expenses Breakdown', 'Personal Transfer Categorization', 'Income & Refund Summary', 'Balance Reconciliation', 'Complete Transaction History'];
    headings.forEach(function (h) { assert.ok(pdf.text.includes(h), 'missing heading ' + h); });
    assert.ok(pdf.text.includes('User confirmed'));
    assert.ok(pdf.compactText.includes('₹16,500.00'));
    s.transactions.forEach(function (tx) {
      assert.ok(pdf.compactText.includes(tx.description.replace(/\s+/g, '')), 'missing txn in PDF: ' + tx.description);
    });
    assert.ok(!pdf.text.includes('SAMPLE DATA'));

    const csvRes = exportsApi.buildTransactionsCsv(state, '2025-11');
    assert.equal(csvRes.ok, true);
    assert.equal(csvRes.rowCount, 8);
    assert.ok(csvRes.csv.includes('hdfc-nov-2025.csv'));
    assert.ok(csvRes.csv.includes('Personal Transfers'));

    const wbRes = exportsApi.buildTransactionsWorkbook(state, '2025-11', XLSX, { generatedAt: '2026-01-01T00:00:00.000Z' });
    assert.equal(wbRes.ok, true);
    assert.equal(wbRes.rowCount, 8);
    assert.ok(wbRes.sheetNames.includes('Summary'));
    assert.ok(wbRes.sheetNames.includes('Transactions'));
    const txRows = XLSX.utils.sheet_to_json(wbRes.workbook.Sheets.Transactions, { header: 1, raw: true, defval: null });
    assert.equal(txRows.length, 9);
    const summaryRows = XLSX.utils.sheet_to_json(wbRes.workbook.Sheets.Summary, { header: 1, raw: true, defval: null });
    const netRow = summaryRows.find(function (r) { return /Net Cash Flow/i.test(String(r[0])); });
    assert.ok(netRow);
    assert.equal(netRow[1], utils.paiseToNumber(s.netCashFlowPaise));
  });
}
