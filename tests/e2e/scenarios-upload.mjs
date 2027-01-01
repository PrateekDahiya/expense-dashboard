/* FinLens E2E scenarios — E2E-09 .. E2E-15 (uploads, duplicates, months/reports, PDF gating, exports) */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  test, openApp, loadSample, assertStats, waitDashboardReady, clickChart, waitModal, modalTitle,
  closeModal, waitModalClosed, waitPendingItems, getState, navTo, uploadFile, exportOnce, saveDownload,
  fileStartsWith, ROOT,
  DEC_STATS, JAN_STATS, FEB_STATS, MAR_STATS, NOV_STATS, OCT_STATS,
  assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater, assertMatch
} from './harness.mjs';
import { TEST_PDF_PASSWORD, TEST_PDF_WRONG_PASSWORD } from './fixtures.mjs';

const require = createRequire(import.meta.url);

async function importJanCsv(t) {
  const page = t.page;
  await uploadFile(t, t.fixtures.csvJan);
  await page.waitForSelector('#pv-month', { timeout: 15000 });
  await page.click('#pv-import');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Dashboard' && document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'January 2026', null, { timeout: 10000 });
  await waitDashboardReady(page);
}

/* ----- E2E-09 ----- */
test('E2E-09', 'Upload CSV via file input: preview, metadata edit, import, dashboard totals for new month', async (t) => {
  const page = t.page;
  await openApp(t);
  await navTo(t, 'upload');
  await page.waitForSelector('#dropzone');
  assertIncludes(await page.locator('#dropzone').innerText(), 'Drop your statement here', 'dropzone landing text');
  assertEq(await page.locator('#file-input').count(), 1, 'file input exists');

  await page.setInputFiles('#file-input', t.fixtures.csvJan);
  await page.waitForSelector('#pv-month', { timeout: 15000 });

  assertIncludes(await page.locator('.file-summary').innerText(), 'statement_jan_2026.csv', 'file summary filename');
  assertIncludes(await page.locator('.file-summary').innerText(), 'CSV', 'file summary format label');
  assertEq(await page.locator('.file-summary .badge-info').innerText(), 'Preview', 'preview badge');
  assertIncludes(await page.locator('.file-summary').innerText(), 'Change file', 'change file button');
  assertNotIncludes(await page.locator('.file-summary').innerText(), 'tabular-v1', 'internal parser id not shown as visible copy');
  assertEq(await page.locator('.preview-table tbody tr').count(), 12, 'preview shows 12 rows');
  assertEq(await page.locator('#pv-included-count').innerText(), '12', 'preview included count');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹32,350.00', 'preview included debits');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹97,850.00', 'preview included credits');
  assertEq(await page.locator('#pv-month').inputValue(), '2026-01', 'report month detected');
  assertEq(await page.locator('#pv-from').inputValue(), '2026-01-01', 'period from detected');
  assertEq(await page.locator('#pv-to').inputValue(), '2026-01-31', 'period to detected');
  assertEq(await page.locator('#pv-bank').inputValue(), 'HDFC Bank', 'bank detected');
  assertEq(await page.locator('#pv-account').inputValue(), 'HDFC Bank ••••9012', 'account label detected');
  assertEq(await page.locator('#pv-opening').inputValue(), '50000.00', 'opening balance detected');
  assertEq(await page.locator('#pv-closing').inputValue(), '115500.00', 'closing balance detected');
  assertEq(await page.locator('#pv-opening-src').innerText(), 'Statement', 'opening source statement');
  assertEq(await page.locator('#pv-closing-src').innerText(), 'Statement', 'closing source statement');
  assertNotIncludes(await page.locator('.preview-warnings').innerText(), 'duplicate', 'no duplicate banner on fresh upload');
  assertNotIncludes(await page.locator('.preview-warnings').innerText(), 'spans more than one month', 'no multi-month warning');
  assertEq(await page.locator('.preview-table .badge-positive').count(), 12, 'all rows marked New');
  const firstRow = await page.locator('.preview-table tbody tr').first().innerText();
  assertIncludes(firstRow, 'NEFT CR SALARY JAN 2026 ACME CORP', 'first row narration');
  assertIncludes(firstRow, '₹85,000.00', 'first row credit');
  assertIncludes(firstRow, 'UTR20260101001', 'first row reference');
  const previewText = await page.locator('.preview-table').innerText();
  assertIncludes(previewText, 'UPI/DR/510008/SELF TRANSFER TO OWN ACCOUNT', 'internal transfer debit present');
  assertIncludes(previewText, 'UPI/CR/510009/SELF TRANSFER FROM OWN ACCOUNT', 'internal transfer credit present');
  assertIncludes(previewText, 'AMAZON REFUND', 'refund row present');

  // Metadata edit: opening balance -> Manual source (same value, still reconciled) + account label
  await page.fill('#pv-opening', '50000');
  await page.locator('#pv-opening').dispatchEvent('change');
  await page.waitForFunction(() => { const el = document.querySelector('#pv-opening-src'); return el && el.textContent.trim() === 'Manual'; }, null, { timeout: 4000 });
  assertEq(await page.locator('#pv-opening').inputValue(), '50000.00', 'opening balance value kept after manual edit');
  assertEq(await page.locator('#pv-closing-src').innerText(), 'Statement', 'closing source stays Statement');
  assertEq(await page.locator('.preview-table tbody tr').count(), 12, 'rows intact after metadata edit');
  await page.fill('#pv-account', 'Test Savings ••••9012');
  await page.locator('#pv-account').dispatchEvent('input');
  await t.screenshot('e2e-09-preview.png');

  // Import
  await page.click('#pv-import');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Dashboard' && document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'January 2026', null, { timeout: 10000 });
  await waitDashboardReady(page);

  assertEq(await page.locator('#month-select').inputValue(), '2026-01', 'active month switched to Jan 2026');
  const opts = await page.locator('#month-select option').allInnerTexts();
  assertEq(opts.length, 1, 'one month in selector');
  assertIncludes(opts[0], 'January 2026', 'selector option month');
  assertIncludes(opts[0], '12 txns', 'selector option txn count');
  assertIncludes(opts[0], '2 pending', 'selector option pending count');
  await assertStats(page, JAN_STATS, 'Jan 2026');
  const reconText = await page.locator('.recon-banner').innerText();
  assert(await page.locator('.recon-banner').evaluate((el) => el.classList.contains('is-reconciled')), 'Jan reconciled');
  assertIncludes(reconText, 'Opening ₹50,000.00 + Credits ₹97,850.00 − Debits ₹32,350.00 = ₹1,15,500.00', 'Jan reconciliation equation');
  assertIncludes(await page.locator('#toast-root').innerText(), 'Imported 12 transactions', 'import toast');

  // New month dashboard content
  await waitPendingItems(page, 2);
  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'nav pending badge 2');
  assertIncludes(await page.locator('.ready-chip').innerText(), '2 to confirm', 'ready chip pending 2');
  const heroText = await page.locator('.dash-hero').innerText();
  assertIncludes(heroText, 'Test Savings ••••9012', 'edited account label shown on dashboard');
  assertEq(await page.locator('.dash-hero .badge-sample').count(), 0, 'no sample badge for imported data');
  const panelText = await page.locator('#pending-panel').innerText();
  assertIncludes(panelText, 'RAHUL SHARMA', 'imported pending RAHUL');
  assertIncludes(panelText, 'NEFT CR FREELANCE PROJECT PAYMENT', 'imported pending freelance credit');
  assertTextIncludes(panelText, 'Personal transfers · 2', '2 personal transfer candidates');

  const st = await getState(page);
  assertEq(st.statements.length, 1, 'one statement imported');
  const stmt = st.statements[0];
  assertEq(stmt.meta.reportMonth, '2026-01', 'statement report month');
  assertEq(stmt.meta.accountLabel, 'Test Savings ••••9012', 'statement account label from metadata editor');
  assertEq(stmt.meta.openingBalanceSource, 'manual', 'opening balance source manual');
  assertEq(stmt.meta.openingBalancePaise, 5000000, 'opening balance paise');
  assertEq(stmt.format, 'csv', 'statement format csv');
  assertEq(stmt.transactions.length, 12, '12 imported transactions');
  assertEq(stmt.isSample, false, 'imported statement not flagged sample');
  const selfDebit = stmt.transactions.find((x) => x.description.includes('SELF TRANSFER TO OWN ACCOUNT'));
  const selfCredit = stmt.transactions.find((x) => x.description.includes('SELF TRANSFER FROM OWN ACCOUNT'));
  assertEq(selfDebit.categoryId, 'internal-transfer', 'self transfer debit categorized internal-transfer');
  assertEq(selfCredit.categoryId, 'internal-transfer', 'self transfer credit categorized internal-transfer');
  const freelance = stmt.transactions.find((x) => x.description.includes('FREELANCE'));
  assertEq(freelance.status, 'needs_review', 'freelance credit needs review (not guessed)');
  assertEq(freelance.categoryId, null, 'freelance credit has no category');
  assertEq(freelance.suggestedCategoryId, 'personal-transfers-received', 'freelance credit suggestion only');
});

/* ----- E2E-10 ----- */
test('E2E-10', 'Upload XLSX and text PDF fixtures: preview, metadata, import, dashboard totals', async (t) => {
  const page = t.page;
  await openApp(t);

  // XLSX February 2026
  await uploadFile(t, t.fixtures.xlsxFeb);
  await page.waitForSelector('#pv-month', { timeout: 15000 });
  assertIncludes(await page.locator('.file-summary').innerText(), 'statement_feb_2026.xlsx', 'xlsx file name');
  assertIncludes(await page.locator('.file-summary').innerText(), 'XLSX', 'xlsx format label');
  assertEq(await page.locator('.file-summary .badge-info').innerText(), 'Preview', 'xlsx preview badge');
  assertEq(await page.locator('.preview-table tbody tr').count(), 7, 'xlsx preview rows');
  assertEq(await page.locator('#pv-included-count').innerText(), '7', 'xlsx included count');
  assertEq(await page.locator('#pv-month').inputValue(), '2026-02', 'xlsx report month');
  assertEq(await page.locator('#pv-from').inputValue(), '2026-02-01', 'xlsx period from');
  assertEq(await page.locator('#pv-to').inputValue(), '2026-02-28', 'xlsx period to');
  assertEq(await page.locator('#pv-bank').inputValue(), 'HDFC Bank', 'xlsx bank');
  assertEq(await page.locator('#pv-opening').inputValue(), '115500.00', 'xlsx opening');
  assertEq(await page.locator('#pv-closing').inputValue(), '182980.00', 'xlsx closing');
  assertEq(await page.locator('#pv-opening-src').innerText(), 'Statement', 'xlsx opening source');
  assertEq(await page.locator('#pv-closing-src').innerText(), 'Statement', 'xlsx closing source');
  assertNotIncludes(await page.locator('.preview-warnings').innerText(), 'spans more than one month', 'xlsx no multi-month warning');
  assertIncludes(await page.locator('.preview-table tbody tr').first().innerText(), '01 Feb 2026', 'xlsx date normalized from real date cell');
  await page.click('#pv-import');
  await page.waitForFunction(() => document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'February 2026', null, { timeout: 10000 });
  await waitDashboardReady(page);
  await assertStats(page, FEB_STATS, 'Feb 2026');
  assertEq(await page.locator('.recon-title').innerText(), 'Reconciled', 'Feb reconciled');
  await waitPendingItems(page, 1);
  assertIncludes(await page.locator('#pending-panel').innerText(), 'NEFT CR FREELANCE PROJECT PAYMENT', 'Feb pending freelance credit');
  const stX = await getState(page);
  assertEq(stX.statements.length, 1, 'one xlsx statement');
  assertEq(stX.statements[0].format, 'xlsx', 'xlsx format recorded');
  assertEq(stX.statements[0].parser, 'excel/tabular-v1', 'xlsx parser recorded');
  assertEq(stX.statements[0].extraction.sheetName, 'Transactions', 'xlsx chosen sheet recorded');
  assertEq(stX.statements[0].transactions.length, 7, 'xlsx imported row count');

  // Text PDF March 2026 (PDF.js worker served over http)
  await uploadFile(t, t.fixtures.pdfMar);
  await page.waitForSelector('#pv-month', { timeout: 20000 });
  const fileMeta = await page.locator('.file-summary').innerText();
  assertIncludes(fileMeta, 'statement_mar_2026.pdf', 'pdf file name');
  assertIncludes(fileMeta, 'PDF', 'pdf format label');
  assertNotIncludes(fileMeta, 'pdf/column-header-v1', 'internal parser id not shown as visible copy');
  assertEq(await page.locator('.preview-table tbody tr').count(), 8, 'pdf preview rows');
  assertEq(await page.locator('#pv-included-count').innerText(), '8', 'pdf included count');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹26,630.00', 'pdf included debits');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹85,750.00', 'pdf included credits');
  assertEq(await page.locator('#pv-month').inputValue(), '2026-03', 'pdf report month');
  assertEq(await page.locator('#pv-from').inputValue(), '2026-03-01', 'pdf period from');
  assertEq(await page.locator('#pv-to').inputValue(), '2026-03-31', 'pdf period to');
  assertEq(await page.locator('#pv-bank').inputValue(), 'HDFC Bank', 'pdf bank metadata');
  assertEq(await page.locator('#pv-opening').inputValue(), '182980.00', 'pdf opening metadata');
  assertEq(await page.locator('#pv-closing').inputValue(), '242100.00', 'pdf closing metadata');
  assertEq(await page.locator('#pv-opening-src').innerText(), 'Statement', 'pdf opening source statement');
  assertEq(await page.locator('#pv-closing-src').innerText(), 'Statement', 'pdf closing source statement');
  assertNotIncludes(await page.locator('.preview-warnings').innerText(), 'fallback text layout', 'pdf uses column layout (no fallback warning)');
  assertNotIncludes(await page.locator('.preview-warnings').innerText(), 'duplicate', 'pdf no duplicate warning');
  const pdfRow1 = await page.locator('.preview-table tbody tr').first().innerText();
  assertIncludes(pdfRow1, 'NEFT CR SALARY MAR 2026 ACME CORP', 'pdf row narration');
  assertIncludes(pdfRow1, '₹85,000.00', 'pdf row credit');
  assertIncludes(pdfRow1, 'UTR20260301001', 'pdf row reference');
  const pdfText = await page.locator('.preview-table').innerText();
  assertIncludes(pdfText, '20 Mar 2026', 'pdf date parsed');
  assertIncludes(pdfText, 'RAHUL SHARMA', 'pdf row with personal name preserved');
  assertIncludes(pdfText, '530007', 'pdf reference column parsed');
  await t.screenshot('e2e-10-pdf-preview.png');

  await page.click('#pv-import');
  await page.waitForFunction(() => document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'March 2026', null, { timeout: 10000 });
  await waitDashboardReady(page);
  await assertStats(page, MAR_STATS, 'Mar 2026');
  assertEq(await page.locator('.recon-title').innerText(), 'Reconciled', 'Mar reconciled');
  await waitPendingItems(page, 1);
  assertIncludes(await page.locator('#pending-panel').innerText(), 'RAHUL SHARMA', 'Mar pending RAHUL');
  const opts = await page.locator('#month-select option').allInnerTexts();
  assertEq(opts.length, 2, 'two months available after xlsx + pdf imports');
  assertIncludes(opts[0], 'March 2026', 'March newest first');
  assertIncludes(opts[1], 'February 2026', 'February second');

  const st = await getState(page);
  assertEq(st.statements.length, 2, 'two statements stored');
  const mar = st.statements.find((s) => s.meta.reportMonth === '2026-03');
  assert(mar, 'March statement exists');
  assertEq(mar.format, 'pdf', 'pdf format recorded');
  assertEq(mar.parser, 'pdf/column-header-v1', 'pdf parser recorded');
  assertEq(mar.transactions.length, 8, 'pdf imported row count');
  assertEq(mar.meta.openingBalancePaise, 18298000, 'pdf opening balance paise');
  assertEq(mar.meta.closingBalancePaise, 24210000, 'pdf closing balance paise');
  const marSalary = mar.transactions.find((x) => x.date === '2026-03-01');
  assertEq(marSalary.description, 'NEFT CR SALARY MAR 2026 ACME CORP', 'pdf narration exact');
  assertEq(marSalary.creditPaise, 8500000, 'pdf salary credit paise');
  assertEq(marSalary.reference, 'UTR20260301001', 'pdf reference exact');
});

/* ----- E2E-11 ----- */
test('E2E-11', 'Failing uploads: malformed CSV, text CSV and scanned-like PDF show typed errors, state unchanged', async (t) => {
  const page = t.page;
  await loadSample(t);
  const before = await getState(page);
  const beforeTxns = before.statements.reduce((n, s) => n + s.transactions.length, 0);
  assertEq(before.statements.length, 3, 'baseline statements 3');
  assertEq(beforeTxns, 79, 'baseline transactions 79');
  assertEq(before.settings.activeMonth, '2025-12', 'baseline active month Dec');

  const stateUnchanged = async (label) => {
    const s = await getState(page);
    assertEq(s.statements.length, before.statements.length, label + ': statements unchanged');
    assertEq(s.statements.reduce((n, x) => n + x.transactions.length, 0), beforeTxns, label + ': transactions unchanged');
    assertEq(s.settings.activeMonth, '2025-12', label + ': active month unchanged');
    const pending = await page.evaluate((mk) => window.FinLens.calculations.summarizeMonth(window.FinLens.app.getState(), mk).pendingCount, '2025-12');
    assertEq(pending, 3, label + ': pending count unchanged');
  };

  // 1) Malformed amount CSV -> row_errors
  await uploadFile(t, t.fixtures.malformedCsv, 'either');
  await page.waitForSelector('.error-panel', { timeout: 10000 });
  assertEq(await page.locator('.error-code').innerText(), 'row_errors', 'malformed CSV error code');
  assertIncludes(await page.locator('.error-panel').innerText(), "Couldn't read this statement", 'malformed CSV error title');
  assertIncludes(await page.locator('.error-panel').innerText(), 'No data was changed. Nothing was imported.', 'malformed CSV fixed-state note');
  const malText = await page.locator('.error-panel').innerText();
  assertIncludes(malText, 'Some transaction rows could not be read reliably', 'malformed CSV message');
  assertIncludes(malText, 'Row 2', 'malformed CSV row number');
  assertIncludes(malText, '12abc', 'malformed CSV offending amount');
  assertIncludes(malText, 'Nothing was imported', 'malformed CSV explains nothing imported');
  await stateUnchanged('malformed CSV');
  await t.screenshot('e2e-11-error.png');
  await page.click('#err-choose');
  await page.waitForSelector('#dropzone', { timeout: 5000 });
  assertEq(await page.locator('.error-panel').count(), 0, 'malformed CSV: choose another file returns to dropzone');

  // 2) Random text CSV -> no_header
  await page.setInputFiles('#file-input', t.fixtures.textCsv);
  await page.waitForSelector('.error-panel', { timeout: 10000 });
  assertEq(await page.locator('.error-code').innerText(), 'no_header', 'random text CSV error code');
  assertIncludes(await page.locator('.error-panel').innerText(), 'No transaction table header was found', 'random text CSV message');
  await stateUnchanged('random text CSV');
  await page.click('#err-settings');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Settings', null, { timeout: 5000 });
  assert(await page.locator('.settings-grid').isVisible(), 'error settings button opens Settings');

  // 3) Blank scanned-like PDF -> pdf_scanned_or_no_text
  await navTo(t, 'upload');
  await page.waitForSelector('#file-input', { state: 'attached' });
  await page.setInputFiles('#file-input', t.fixtures.blankPdf);
  await page.waitForSelector('.error-panel', { timeout: 20000 });
  assertEq(await page.locator('.error-code').innerText(), 'pdf_scanned_or_no_text', 'blank PDF error code');
  const blankText = await page.locator('.error-panel').innerText();
  assertIncludes(blankText, 'no readable text layer', 'blank PDF message');
  assertIncludes(blankText, 'Text characters found: 0', 'blank PDF diagnostic detail');
  assertIncludes(blankText, 'OCR', 'blank PDF suggestion mentions OCR');
  await stateUnchanged('blank PDF');
  await page.click('#err-choose');
  await page.waitForSelector('#dropzone', { timeout: 5000 });
  assertEq(await page.locator('.error-panel').count(), 0, 'blank PDF: choose another file returns to dropzone');
});

/* ----- E2E-12 ----- */
test('E2E-12', 'Re-upload same CSV: all rows strong duplicates excluded by default, import disabled, override works', async (t) => {
  const page = t.page;
  await openApp(t);
  await importJanCsv(t);
  assertEq(await page.locator('#month-select').inputValue(), '2026-01', 'Jan imported and active');

  await navTo(t, 'upload');
  await page.waitForSelector('#file-input', { state: 'attached' });
  await page.setInputFiles('#file-input', t.fixtures.csvJan);
  await page.waitForSelector('#pv-month', { timeout: 15000 });
  assertEq(await page.locator('.preview-table tbody tr').count(), 12, 're-upload preview has 12 rows');
  assertEq(await page.locator('#pv-included-count').innerText(), '0', 're-upload included count 0');
  assertEq(await page.locator(':scope [data-pv-include]:checked').count(), 0, 'no duplicate rows checked by default');
  assertEq(await page.locator('.preview-table .badge-warning').count(), 12, 'all 12 rows flagged as duplicates');
  const dupTableText = await page.locator('.preview-table').innerText();
  assertEq((dupTableText.match(/Duplicate · excluded/g) || []).length, 12, 'all 12 rows labelled Duplicate · excluded');
  const dupReasonLines = await page.locator('.preview-table .desc-meta').count();
  assertEq(dupReasonLines, 0, 'long duplicate reason lines are no longer shown under every row');
  assertIncludes(await page.locator('.preview-table .badge-warning').first().getAttribute('title'), 'Duplicate of an existing transaction', 'full duplicate reason kept as badge tooltip');
  const warnText = await page.locator('.preview-warnings').innerText();
  assertIncludes(warnText, '12 duplicate rows found.', 'duplicate banner count');
  assertIncludes(warnText, 'Strong matches (same reference or balance) are unticked; possible duplicates stay ticked for review.', 'duplicate banner explanation');
  assert((await page.locator('#pv-import').isDisabled()), 'import button disabled with 0 rows included');
  assertEq(await page.locator('#pv-import-label').innerText(), 'Import 0 transactions', 'import button label shows 0');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹0.00', 'included debits/credits are zero');
  assertIncludes(await page.locator('#pv-more-info').innerText(), '0 of 12 rows selected.', 'preview more info text');
  assertIncludes(await page.locator('#pv-override-note').innerText(), 'Nothing is saved yet.', 'preview override placeholder text');
  await t.screenshot('e2e-12-duplicates.png');

  // Override a strong duplicate: include checkbox enables import
  await page.check('[data-pv-include="0"]');
  await page.waitForFunction(() => document.getElementById('pv-included-count').textContent === '1', null, { timeout: 3000 });
  assertEq(await page.locator('#pv-import-label').innerText(), 'Import 1 transaction', 'label updates on override');
  assert(!(await page.locator('#pv-import').isDisabled()), 'import enabled on override');
  assertIncludes(await page.locator('#pv-override-note').innerText(), '1 strong duplicate included by override.', 'override note mentions audit trail');
  assertIncludes(await page.locator('.preview-table tbody tr').first().innerText(), 'Duplicate · included', 'row badge shows override');
  assertNotIncludes(await page.locator('.preview-table tbody tr').first().innerText(), 'by override', 'short badge copy');
  await page.uncheck('[data-pv-include="0"]');
  await page.waitForFunction(() => document.getElementById('pv-included-count').textContent === '0', null, { timeout: 3000 });
  assert(await page.locator('#pv-import').isDisabled(), 'import disabled after unchecking override');

  // Cancel leaves state unchanged
  await page.click('#pv-cancel');
  await page.waitForSelector('#dropzone', { timeout: 5000 });
  const s = await getState(page);
  assertEq(s.statements.length, 1, 'still one statement after cancelling re-upload');
  assertEq(s.statements[0].transactions.length, 12, 'still 12 transactions, no silent doubling');
});

/* ----- E2E-13 ----- */
test('E2E-13', 'Multi-month switching, differing dashboard values, Monthly Reports charts/tables and month links', async (t) => {
  const page = t.page;
  await loadSample(t);
  await assertStats(page, DEC_STATS, 'Dec start');
  assertIncludes(await page.locator('#month-select option').nth(1).innerText(), 'November 2025', 'month selector has November');

  // Switch to November via selector (no re-upload)
  await page.selectOption('#month-select', '2025-11');
  await page.waitForFunction(() => { const h = document.querySelector('.dash-hero h2'); return h && h.textContent.trim() === 'November 2025'; }, null, { timeout: 6000 });
  await waitDashboardReady(page);
  await assertStats(page, NOV_STATS, 'Nov 2025');
  assertEq(await page.locator('#pending-panel').count(), 0, 'November has no pending panel');
  assertIncludes(await page.locator('.ready-chip').innerText(), 'Ready for report', 'November ready for report');
  assert(!(await page.locator('#dash-pdf').isDisabled()), 'November PDF button enabled');
  assert(await page.locator('.recon-banner').evaluate((el) => el.classList.contains('is-reconciled')), 'November reconciled');

  // Switch to October
  await page.selectOption('#month-select', '2025-10');
  await page.waitForFunction(() => { const h = document.querySelector('.dash-hero h2'); return h && h.textContent.trim() === 'October 2025'; }, null, { timeout: 6000 });
  await waitDashboardReady(page);
  await assertStats(page, OCT_STATS, 'Oct 2025');
  assertEq(await page.locator('#pending-panel').count(), 0, 'October has no pending panel');

  // Monthly Reports
  await navTo(t, 'reports');
  await page.waitForSelector('.report-chart-grid');
  await page.waitForFunction(() => ['report-income-expense', 'report-net', 'report-rent-tiffin', 'report-category-trends'].every((id) => { const c = document.getElementById(id); return c && window.Chart && Chart.getChart(c); }), null, { timeout: 8000 });
  assertEq(await page.locator('.report-chart-grid canvas').count(), 4, 'reports has 4 chart canvases');
  const kpiText = await page.locator('.kpi-strip').innerText();
  assertIncludes(kpiText, 'Months tracked', 'KPI months tracked');
  assertIncludes(kpiText, '3', 'KPI months value');
  assertIncludes(kpiText, '₹42,112.33', 'KPI average monthly expenses');
  assertIncludes(kpiText, '+₹55,533.33', 'KPI average net cash flow');
  assertIncludes(kpiText, '₹63,000.00', 'KPI rent + tiffin total');
  assertIncludes(kpiText, 'Rent ₹54,000.00 · Tiffin ₹9,000.00', 'KPI rent/tiffin split');

  const compareRows = page.locator('.report-table tbody tr');
  assertEq(await compareRows.count(), 3, 'comparison table has 3 month rows');
  const decRow = await page.locator('.report-table tbody tr', { hasText: 'December 2025' }).innerText();
  for (const needle of ['₹94,340.00', '₹45,045.00', '₹1,599.00', '+₹52,844.00', '₹18,000.00', '₹3,000.00', '₹24,045.00', '₹1,759.00', '-₹2,099.00']) {
    assertIncludes(decRow, needle, `Dec comparison row contains ${needle}`);
  }
  const novRow = await page.locator('.report-table tbody tr', { hasText: 'November 2025' }).innerText();
  assertIncludes(novRow, '+₹5,280.00', 'Nov MoM expense change');
  assertIncludes(novRow, '-₹3,870.00', 'Nov MoM net cash flow change');
  const octRow = await page.locator('.report-table tbody tr', { hasText: 'October 2025' }).innerText();
  assertIncludes(octRow, '—', 'Oct MoM change shows dash (no prior month)');
  assertNotIncludes(octRow, '₹5,280.00', 'Oct row does not borrow Nov changes');

  // Category trend table
  const trendRows = page.locator('.trend-table tbody tr');
  assertGreater(await trendRows.count(), 5, 'trend table has multiple category rows');
  const rentRow = await page.locator('.trend-table tbody tr', { hasText: 'Rent' }).first().innerText();
  assertIncludes(rentRow, '₹18,000.00', 'Rent Oct/Nov/Dec value');
  assertIncludes(rentRow, '₹54,000.00', 'Rent trend total');
  const tiffinRow = await page.locator('.trend-table tbody tr', { hasText: 'Tiffin' }).first().innerText();
  assertIncludes(tiffinRow, '₹9,000.00', 'Tiffin trend total');
  const grocRow = await page.locator('.trend-table tbody tr', { hasText: 'Groceries' }).first().innerText();
  for (const needle of ['₹4,025.00', '₹4,900.00', '₹6,540.00', '₹15,465.00']) assertIncludes(grocRow, needle, `Groceries trend row contains ${needle}`);
  const tfoot = await page.locator('.trend-table tfoot').innerText();
  assertIncludes(tfoot, 'Total Expenses', 'trend table total row label');
  assertIncludes(tfoot, '₹1,26,337.00', 'trend table total expenses across months');
  await t.screenshot('e2e-13-reports.png');

  // Month link opens dashboard for that month
  await page.click('[data-open-month="2025-10"]');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Dashboard' && document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'October 2025', null, { timeout: 6000 });
  await waitDashboardReady(page);
  assertEq(await page.locator('#month-select').inputValue(), '2025-10', 'month link switched active month');
  await assertStats(page, OCT_STATS, 'Oct after month link');

  // Report chart click switches month too
  await navTo(t, 'reports');
  await page.waitForSelector('.report-chart-grid');
  await page.waitForFunction(() => !!Chart.getChart(document.getElementById('report-income-expense')), null, { timeout: 6000 });
  await clickChart(t, 'report-income-expense', 0, 1);
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Dashboard' && document.getElementById('month-select').value === '2025-11' && document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'November 2025', null, { timeout: 6000 });
  await waitDashboardReady(page);
  await assertStats(page, NOV_STATS, 'Nov after report chart click');
});

/* ----- E2E-14 ----- */
test('E2E-14', 'PDF button gated while pending; after resolving all pending, PDF downloads as valid non-empty file', async (t) => {
  const page = t.page;
  await loadSample(t);
  assert(await page.locator('#dash-pdf').isDisabled(), 'PDF button disabled while pending');
  const reason = await page.locator('#dash-pdf').evaluate((el) => el.parentElement.getAttribute('title'));
  assertEq(reason, 'Resolve 3 pending items to unlock the report.', 'PDF disabled reason title');
  assertIncludes(await page.locator('.ready-chip').innerText(), '3 to confirm', '3 to confirm chip');

  for (const [needle, cat] of [['RAHUL SHARMA', 'personal-transfers'], ['PRIYA NAIR', 'personal-transfers-received'], ['ABC LOCAL STORE', 'other-expenses']]) {
    const item = page.locator('.pending-item', { hasText: needle });
    assertEq(await item.count(), 1, `pending item ${needle} found`);
    await item.locator('[data-pending-edit]').click();
    await waitModal(page);
    await page.selectOption('#edit-cat-select', cat);
    await page.click('#edit-save');
    await waitModalClosed(page);
  }
  await page.waitForFunction(() => !document.getElementById('pending-panel'), null, { timeout: 6000 });
  assert(!(await page.locator('#dash-pdf').isDisabled()), 'PDF button enabled after resolving all pending');
  assertIncludes(await page.locator('.ready-chip').innerText(), 'Ready for report', 'ready chip after resolution');
  assert(await page.locator('#dash-pdf').evaluate((el) => el.parentElement.getAttribute('title')).then((v) => String(v).includes('Download the PDF report for December 2025')), 'enabled PDF button title describes download');
  await t.screenshot('e2e-14-ready.png');

  const dl = await exportOnce(page, () => page.click('#dash-pdf'));
  assertEq(dl.suggestedFilename(), 'FinLens_Report_2025-12.pdf', 'suggested PDF filename');
  const abs = await saveDownload(dl, 'test-results/e2e/report-2025-12.pdf');
  const stat = fs.statSync(abs);
  assertGreater(stat.size, 20 * 1024, 'PDF file size > 20 KB');
  assert(fileStartsWith(abs, '%PDF'), 'PDF file starts with %PDF');
  const buf = fs.readFileSync(abs);
  assertIncludes(buf.slice(Math.max(0, buf.length - 64)).toString('latin1'), '%%EOF', 'PDF ends with %%EOF');
  const pdfToast = await page.locator('#toast-root').innerText();
  assertIncludes(pdfToast, 'Report downloaded · ', 'PDF download toast');
  assertMatch(pdfToast, /Report downloaded · \d+ pages/, 'PDF download toast shows page count');
  assertEqualPendingBadgeHidden(await page.locator('#nav-pending-badge').getAttribute('hidden'));
});

function assertEqualPendingBadgeHidden(hiddenValue) {
  assert(hiddenValue !== null, 'nav pending badge hidden after all pending resolved');
}

/* ----- E2E-15 ----- */
test('E2E-15', 'CSV and Excel export downloads from dashboard and transactions', async (t) => {
  const page = t.page;
  await loadSample(t);

  // Dashboard export menu
  await page.click('#export-toggle');
  assert(await page.locator('#export-menu').evaluate((el) => el.classList.contains('open')), 'dashboard export menu opens');
  const csvDl = await exportOnce(page, () => page.click('#export-csv'));
  assertEq(csvDl.suggestedFilename(), 'FinLens_Transactions_2025-12.csv', 'dashboard CSV filename');
  const csvAbs = await saveDownload(csvDl, 'test-results/e2e/export-dashboard-2025-12.csv');
  const csvText = fs.readFileSync(csvAbs, 'utf8');
  assertIncludes(csvText, 'Date,Description,Debit (INR),Credit (INR),Category,Suggested Category,Balance (INR),Reference,Status,Category Source,Statement,Month,Sample Data', 'CSV header');
  const csvLines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  assertEq(csvLines.length, 1 + 28, 'CSV has header + 28 transactions');
  assertIncludes(csvText, 'NEFT CR SALARY DEC 2025 ACME CORP', 'CSV contains salary narration');
  assertIncludes(csvText, '85000.00', 'CSV contains amount with 2 decimals');
  assertIncludes(await page.locator('#toast-root').innerText(), 'CSV downloaded', 'CSV toast');

  await page.click('#export-toggle');
  const xlsxDl = await exportOnce(page, () => page.click('#export-xlsx'));
  assertEq(xlsxDl.suggestedFilename(), 'FinLens_Transactions_2025-12.xlsx', 'dashboard Excel filename');
  const xAbs = await saveDownload(xlsxDl, 'test-results/e2e/export-dashboard-2025-12.xlsx');
  const xStat = fs.statSync(xAbs);
  assertGreater(xStat.size, 2000, 'Excel file size plausible');
  assert(fileStartsWith(xAbs, 'PK'), 'Excel file is a ZIP (PK)');
  const XLSX = require('xlsx');
  const wb = XLSX.read(fs.readFileSync(xAbs), { type: 'buffer' });
  assert(wb.SheetNames.includes('Summary'), 'Excel has Summary sheet');
  assert(wb.SheetNames.includes('Transactions'), 'Excel has Transactions sheet');
  const txSheet = wb.Sheets['Transactions'];
  const txRows = XLSX.utils.sheet_to_json(txSheet, { header: 1, raw: false });
  assertEq(txRows.length, 1 + 28, 'Excel Transactions sheet has header + 28 rows');
  const txFlat = txRows.map((r) => r.join(' | ')).join('\n');
  assertIncludes(txFlat, 'NEFT CR SALARY DEC 2025 ACME CORP', 'Excel contains salary narration');
  assertIncludes(txFlat, 'RENT/HOUSE OWNER/HDFC', 'Excel contains rent narration');

  // Transactions view exports
  await navTo(t, 'transactions');
  await page.waitForSelector('#tx-export-csv');
  const txCsvDl = await exportOnce(page, () => page.click('#tx-export-csv'));
  assertEq(txCsvDl.suggestedFilename(), 'FinLens_Transactions_2025-12.csv', 'transactions CSV filename');
  const txCsvAbs = await saveDownload(txCsvDl, 'test-results/e2e/export-transactions-2025-12.csv');
  const txCsvLines = fs.readFileSync(txCsvAbs, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  assertEq(txCsvLines.length, 1 + 28, 'transactions view CSV has header + 28 rows');
  const txXlsxDl = await exportOnce(page, () => page.click('#tx-export-xlsx'));
  assertEq(txXlsxDl.suggestedFilename(), 'FinLens_Transactions_2025-12.xlsx', 'transactions Excel filename');
  const txXAbs = await saveDownload(txXlsxDl, 'test-results/e2e/export-transactions-2025-12.xlsx');
  assert(fileStartsWith(txXAbs, 'PK'), 'transactions view Excel is PK zip');
  assertGreater(fs.statSync(txXAbs).size, 2000, 'transactions view Excel size plausible');
});

/* ----- E2E-21 ----- */
const APR_STATS = {
  'Opening Balance': '₹2,42,100.00',
  'Total Credits': '₹85,000.00',
  'Total Debits': '₹23,500.00',
  'Total Income': '₹85,000.00',
  'Total Refunds': '₹0.00',
  'Total Expenses': '₹23,500.00',
  'Closing Balance': '₹3,03,600.00',
  'Net Cash Flow': '+₹61,500.00'
};

test('E2E-21', 'Password-protected PDF asks for password on the site, retries, imports, and never stores the password', async (t) => {
  const page = t.page;
  const password = TEST_PDF_PASSWORD;
  const wrongPassword = TEST_PDF_WRONG_PASSWORD;

  const requests = [];
  const consoleTexts = [];
  page.on('request', (req) => {
    let body = '';
    try { body = req.postData() || ''; } catch (e) { body = ''; }
    requests.push({ url: req.url(), method: req.method(), body });
  });
  page.on('console', (msg) => { consoleTexts.push(msg.text()); });

  const expectPrompt = async (heading, code) => {
    await page.waitForSelector('.error-panel', { timeout: 20000 });
    await page.waitForSelector('#pdf-password-form', { timeout: 5000 });
    assertIncludes(await page.locator('.error-panel h3').innerText(), heading, 'password error heading');
    assertEq(await page.locator('.error-code').innerText(), code, 'password error code');
    assertEq(await page.locator('#pv-month').count(), 0, 'no preview while prompting for password');
    assertEq(await page.locator('#pv-import').count(), 0, 'no import button while prompting for password');
    assertEq(await page.locator('#dropzone').count(), 0, 'dropzone hidden while prompting for password');
  };

  await openApp(t);
  await navTo(t, 'upload');
  await page.waitForSelector('#dropzone');

  // 1) Upload encrypted fixture -> password prompt (no password supplied yet)
  await page.setInputFiles('#file-input', t.fixtures.pdfAprEncrypted);
  await page.waitForSelector('.error-panel', { timeout: 20000 });
  await page.waitForSelector('#pdf-password-form', { timeout: 5000 });
  assertIncludes(await page.locator('.error-panel h3').innerText(), 'This PDF needs a password', 'required-password heading');
  assertEq(await page.locator('.error-code').innerText(), 'pdf_password_required', 'required-password error code');
  assertTextIncludes(await page.locator('.error-panel').innerText(), 'This PDF is password-protected. Enter its password to unlock it.', 'server-provided password-required message');

  const inputAttrs = await page.locator('#pdf-password').evaluate((el) => ({
    id: el.id,
    type: el.type,
    autocomplete: el.getAttribute('autocomplete'),
    autocapitalize: el.getAttribute('autocapitalize'),
    spellcheck: el.getAttribute('spellcheck'),
    value: el.value,
    label: (document.querySelector('label[for="pdf-password"]') || {}).textContent || '',
    help: (document.getElementById('pdf-password-help') || {}).textContent || '',
    focused: document.activeElement === el
  }));
  assertEq(inputAttrs.type, 'password', 'password input type is password');
  assertEq(inputAttrs.autocomplete, 'off', 'password input autocomplete off');
  assertEq(inputAttrs.autocapitalize, 'off', 'password input autocapitalize off');
  assertEq(inputAttrs.spellcheck, 'false', 'password input spellcheck false');
  assertEq(inputAttrs.value, '', 'password input starts empty');
  assertIncludes(inputAttrs.label, 'PDF password', 'password field label');
  assertTextIncludes(inputAttrs.help, 'used only to unlock this PDF', 'helper text: in-memory unlock only');
  assertTextIncludes(inputAttrs.help, 'never saved to the database, browser or logs', 'helper text: never saved');
  assertNotIncludes(inputAttrs.help, 'entered only on this page', 'old verbose password helper copy removed');
  assertEq(await page.getAttribute('#pdf-password', 'placeholder'), 'Enter password', 'password placeholder');
  assert(inputAttrs.focused, 'password input is focused when prompt renders');
  assertEq(await page.locator('#pdf-unlock-btn').count(), 1, 'unlock submit button present');
  await t.screenshot('e2e-21-password-prompt.png');

  // 2) Empty password submit -> inline validation, no parsing attempt
  await page.click('#pdf-unlock-btn');
  await page.waitForSelector('#pdf-password-error:not([hidden])', { timeout: 3000 });
  assertIncludes(await page.locator('#pdf-password-error').innerText(), 'Enter the PDF password before unlocking', 'empty password inline error');
  assertEq(await page.locator('.parsing-card').count(), 0, 'no parsing state for empty password');
  assertEq(await page.locator('#pdf-password-form').count(), 1, 'prompt stays visible after empty submit');
  assertEq(await page.locator('#pdf-password').inputValue(), '', 'input stays empty after empty submit');
  assertEq(await page.locator('.error-code').innerText(), 'pdf_password_required', 'error code unchanged after empty submit');
  assertEq(await page.evaluate(() => document.activeElement && document.activeElement.id), 'pdf-password', 'focus stays on password input after empty submit');

  // 3) Wrong synthetic password -> incorrect-password prompt, input emptied, attempted password never echoed
  await page.fill('#pdf-password', wrongPassword);
  await page.press('#pdf-password', 'Enter');
  await page.waitForFunction(() => { const el = document.querySelector('.error-code'); return el && el.textContent.trim() === 'pdf_password_incorrect'; }, null, { timeout: 20000 });
  await page.waitForSelector('#pdf-password-form', { timeout: 5000 });
  assertIncludes(await page.locator('.error-panel h3').innerText(), 'Could not unlock this PDF', 'incorrect-password heading');
  assertTextIncludes(await page.locator('.error-panel').innerText(), 'That password did not unlock this PDF. Check it and try again.', 'incorrect-password message');
  assertEq(await page.locator('#pdf-password').inputValue(), '', 'password input emptied after incorrect attempt');
  assertEq(await page.evaluate(() => document.activeElement && document.activeElement.id), 'pdf-password', 'password input refocused after incorrect attempt');
  assertEq(await page.locator('#pv-month').count(), 0, 'no preview after incorrect password');
  assertEq(await page.locator('#pv-import').count(), 0, 'no import button after incorrect password');
  assertNotIncludes(await page.locator('body').innerHTML(), wrongPassword, 'attempted password not echoed in DOM');
  assertNotIncludes(await page.locator('body').innerText(), wrongPassword, 'attempted password not shown in visible text');
  assertNotIncludes(JSON.stringify(await getState(page)), wrongPassword, 'attempted password not in app state');

  // 4) Correct synthetic password -> preview of April 2026 statement
  await page.fill('#pdf-password', password);
  await page.click('#pdf-unlock-btn');
  await page.waitForSelector('#pv-month', { timeout: 20000 });
  assertEq(await page.locator('#pdf-password').count(), 0, 'password input removed from DOM after submit');
  assertEq(await page.locator('#pdf-password-form').count(), 0, 'password form removed from DOM after submit');
  assertIncludes(await page.locator('.file-summary').innerText(), 'statement_apr_2026_encrypted.pdf', 'encrypted pdf file name');
  assertIncludes(await page.locator('.file-summary').innerText(), 'PDF', 'encrypted pdf format label');
  assertEq(await page.locator('.file-summary .badge-info').innerText(), 'Preview', 'encrypted pdf preview badge');
  assertEq(await page.locator('.preview-table tbody tr').count(), 4, 'encrypted pdf preview rows');
  assertEq(await page.locator('#pv-included-count').innerText(), '4', 'encrypted pdf included count');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹23,500.00', 'encrypted pdf included debits');
  assertIncludes(await page.locator('.preview-stat-row').innerText(), '₹85,000.00', 'encrypted pdf included credits');
  assertEq(await page.locator('#pv-month').inputValue(), '2026-04', 'encrypted pdf report month');
  assertEq(await page.locator('#pv-from').inputValue(), '2026-04-01', 'encrypted pdf period from');
  assertEq(await page.locator('#pv-to').inputValue(), '2026-04-30', 'encrypted pdf period to');
  assertEq(await page.locator('#pv-bank').inputValue(), 'HDFC Bank', 'encrypted pdf bank');
  assertEq(await page.locator('#pv-opening').inputValue(), '242100.00', 'encrypted pdf opening');
  assertEq(await page.locator('#pv-closing').inputValue(), '303600.00', 'encrypted pdf closing');
  assertEq(await page.locator('#pv-opening-src').innerText(), 'Statement', 'encrypted pdf opening source');
  assertEq(await page.locator('#pv-closing-src').innerText(), 'Statement', 'encrypted pdf closing source');
  const previewText = await page.locator('.preview-table').innerText();
  assertIncludes(previewText, 'NEFT CR SALARY APR 2026 ACME CORP', 'salary row present');
  assertIncludes(previewText, 'RENT/HOUSE OWNER/HDFC', 'rent row present');
  assertIncludes(previewText, 'TIFFIN SERVICE', 'tiffin row present');
  assertIncludes(previewText, 'BIGBASKET', 'groceries row present');
  assertIncludes(previewText, '05 Apr 2026', 'date parsed from encrypted pdf');
  assertNotIncludes(await page.locator('body').innerHTML(), password, 'correct password not present in preview DOM');
  assertNotIncludes(await page.locator('body').innerText(), password, 'correct password not present in visible preview text');
  await t.screenshot('e2e-21-unlocked-preview.png');

  // 5) Import -> dashboard April 2026
  await page.click('#pv-import');
  await page.waitForFunction(() => document.querySelector('.dash-hero h2') && document.querySelector('.dash-hero h2').textContent.trim() === 'April 2026', null, { timeout: 10000 });
  await waitDashboardReady(page);
  assertEq(await page.locator('#month-select').inputValue(), '2026-04', 'active month switched to April 2026');
  await assertStats(page, APR_STATS, 'Apr 2026');
  assert(await page.locator('.recon-banner').evaluate((el) => el.classList.contains('is-reconciled')), 'April reconciled');
  assertEq(await page.locator('.recon-title').innerText(), 'Reconciled', 'April reconciled title');
  assertEq(await page.locator('.pending-item').count(), 0, 'no pending items for April statement');
  assertIncludes(await page.locator('.ready-chip').innerText(), 'Ready for report', 'April ready for report');
  assertIncludes(await page.locator('#toast-root').innerText(), 'Imported 4 transactions', 'import toast for April');
  assertNotIncludes(await page.locator('#toast-root').innerText(), password, 'import toast does not contain password');

  const st = await getState(page);
  assertEq(st.statements.length, 1, 'one statement imported');
  const stmt = st.statements[0];
  assertEq(stmt.meta.reportMonth, '2026-04', 'statement report month April 2026');
  assertEq(stmt.format, 'pdf', 'statement format pdf');
  assertEq(stmt.parser, 'pdf/column-header-v1', 'statement parser recorded');
  assertEq(stmt.transactions.length, 4, 'four transactions imported');
  assertEq(stmt.meta.openingBalancePaise, 24210000, 'opening balance paise');
  assertEq(stmt.meta.closingBalancePaise, 30360000, 'closing balance paise');
  const stText = JSON.stringify(st);
  assertNotIncludes(stText, password, 'app state does not contain password');
  assertNotIncludes(stText, wrongPassword, 'app state does not contain attempted password');

  // 6) Privacy assertions: DB state, browser storage, DOM, network requests, console
  const dbRes = await fetch(t.baseUrl + '/api/state');
  const dbText = await dbRes.text();
  assertIncludes(dbText, '2026-04', 'API state persisted April statement');
  assertNotIncludes(dbText, password, 'MySQL /api/state does not contain password');
  assertNotIncludes(dbText, wrongPassword, 'MySQL /api/state does not contain attempted password');
  const pageStateText = await page.evaluate(async () => {
    const r = await fetch('/api/state');
    return await r.text();
  });
  assertNotIncludes(pageStateText, password, 'in-page fetch /api/state does not contain password');

  const storage = await page.evaluate(() => ({ ls: localStorage.length, ss: sessionStorage.length, lsText: JSON.stringify(localStorage), ssText: JSON.stringify(sessionStorage) }));
  assertEq(storage.ls, 0, 'localStorage has 0 entries');
  assertEq(storage.ss, 0, 'sessionStorage has 0 entries');
  assertNotIncludes(storage.lsText, password, 'localStorage does not contain password');
  assertNotIncludes(storage.ssText, password, 'sessionStorage does not contain password');

  const html = await page.content();
  assertNotIncludes(html, password, 'page HTML does not contain password');
  assertNotIncludes(html, wrongPassword, 'page HTML does not contain attempted password');
  assertNotIncludes(await page.locator('body').innerText(), password, 'page text does not contain password');

  const bodyRequests = requests.filter((r) => r.body && r.body.length);
  for (const r of requests) {
    assertNotIncludes(r.url, password, `request URL (${r.method} ${r.url}) does not contain password`);
    assertNotIncludes(r.url, wrongPassword, `request URL (${r.method} ${r.url}) does not contain attempted password`);
    if (r.body) {
      assertNotIncludes(r.body, password, `request body (${r.method} ${r.url}) does not contain password`);
      assertNotIncludes(r.body, wrongPassword, `request body (${r.method} ${r.url}) does not contain attempted password`);
    }
  }
  assert(requests.some((r) => r.url.includes('/api/state')), 'state requests tracked');
  assert(bodyRequests.length > 0, 'at least one request with a body tracked (state save)');
  assertNotIncludes(consoleTexts.join('\n'), password, 'console output does not contain password');
  assertNotIncludes(consoleTexts.join('\n'), wrongPassword, 'console output does not contain attempted password');

  // 7) Reload after import keeps April statement from MySQL; password still absent
  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  assertEq(await page.locator('#month-select').inputValue(), '2026-04', 'April remains active month after reload');
  assertIncludes(await page.locator('.dash-hero h2').innerText(), 'April 2026', 'April dashboard after reload');
  await assertStats(page, APR_STATS, 'Apr 2026 after reload');
  assertNotIncludes(await page.content(), password, 'page HTML after reload does not contain password');
  const dbAfterReload = await (await fetch(t.baseUrl + '/api/state')).text();
  assertNotIncludes(dbAfterReload, password, 'MySQL /api/state after reload does not contain password');
  const storageAfterReload = await page.evaluate(() => ({ ls: localStorage.length, ss: sessionStorage.length }));
  assertEq(storageAfterReload.ls, 0, 'localStorage still empty after reload');
  assertEq(storageAfterReload.ss, 0, 'sessionStorage still empty after reload');

  // 8) Choose another file from the prompt clears pending buffer/state and does not remember a typed password
  await navTo(t, 'upload');
  await page.waitForSelector('#dropzone');
  await page.setInputFiles('#file-input', t.fixtures.pdfAprEncrypted);
  await page.waitForSelector('#pdf-password-form', { timeout: 20000 });
  await page.fill('#pdf-password', wrongPassword);
  await page.click('#err-choose');
  await page.waitForSelector('#dropzone', { timeout: 5000 });
  assertEq(await page.locator('.error-panel').count(), 0, 'choose another file returns to clean dropzone');
  assertEq(await page.locator('#pdf-password-form').count(), 0, 'password form removed after choose another file');
  assertNotIncludes(await page.content(), wrongPassword, 'typed password not retained after choose another file');
  await page.waitForTimeout(600);
  assertEq(await page.locator('#dropzone').count(), 1, 'dropzone stays visible (no auto retry after cancel)');
  assertEq(await page.locator('.parsing-card').count(), 0, 'no parsing started after choose another file');
  assertEq(await page.locator('#pv-month').count(), 0, 'no preview after choose another file');

  await page.setInputFiles('#file-input', t.fixtures.pdfAprEncrypted);
  await expectPrompt('This PDF needs a password', 'pdf_password_required');
  assertEq(await page.locator('#pdf-password').inputValue(), '', 'fresh prompt has empty password input (nothing remembered)');
  assertEq(await page.evaluate(() => document.activeElement && document.activeElement.id), 'pdf-password', 'fresh prompt focuses empty password input');
  assertNotIncludes(await page.content(), wrongPassword, 'previous typed password not present in fresh prompt');
  assertNotIncludes(await page.content(), password, 'correct password not present in fresh prompt');
  assertEq(await page.locator('.parsing-card').count(), 0, 'no automatic parsing with a remembered password');

  await page.click('#err-choose');
  await page.waitForSelector('#dropzone', { timeout: 5000 });
  const stAfter = await getState(page);
  assertEq(stAfter.statements.length, 1, 'cancelled password upload leaves imported state unchanged');
  const dbFinal = await (await fetch(t.baseUrl + '/api/state')).text();
  assertNotIncludes(dbFinal, password, 'final MySQL /api/state does not contain password');
  assertNotIncludes(dbFinal, wrongPassword, 'final MySQL /api/state does not contain attempted password');
  t.notes.push('E2E-21: encrypted PDF prompt, empty validation, wrong password retry, correct unlock, import; password absent from MySQL state, storage, DOM, requests, console, and toasts.');
});
