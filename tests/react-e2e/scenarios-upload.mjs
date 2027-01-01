/* React E2E scenarios R09–R13: uploads, metadata, failing files, password PDF, duplicate override */
import {
  test, openApp, loadSample, assertStats, waitDashboardReady, waitGrid, getState, waitState, navTo,
  uploadSelected, saveDownload, DEC_STATS, JAN_STATS, FEB_STATS, MAR_STATS, APR_STATS,
  assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater, assertMatch
} from './harness.mjs';
import { TEST_PDF_PASSWORD, TEST_PDF_WRONG_PASSWORD } from '../e2e/fixtures.mjs';

async function waitDashboardMonth(page, title) {
  await page.waitForFunction((expected) => {
    const h = document.querySelector('[data-testid="dash-month-title"]');
    return window.location.hash === '#/dashboard' && h && h.textContent.trim() === expected;
  }, title, { timeout: 12000 });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
}

async function uploadAndWaitPreview(t, filePath, timeout = 15000) {
  const page = t.page;
  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="file-input"]', filePath);
  await page.waitForSelector('[data-testid="pv-month"]', { timeout });
}

/* ----- R09 ----- */
test('R09', 'Upload CSV via file input: preview, metadata edit, import, January dashboard totals', async (t) => {
  const page = t.page;
  await openApp(t);
  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="dropzone"]');
  assertIncludes(await page.locator('[data-testid="dropzone"]').innerText(), 'Drop your statement here', 'dropzone text');
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.csvJan);
  await page.waitForSelector('[data-testid="pv-month"]', { timeout: 15000 });

  assertEq((await page.locator('[data-testid="pv-file-name"]').innerText()).trim(), 'statement_jan_2026.csv', 'preview filename');
  assertIncludes(await page.locator('[data-testid="pv-file-meta"]').innerText(), 'CSV', 'preview format');
  assertEq((await page.locator('[data-testid="pv-badge"]').innerText()).trim(), 'Preview', 'preview badge');
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 12, 'preview 12 rows');
  assertEq((await page.locator('[data-testid="pv-extracted"]').innerText()).trim(), '12', 'extracted count');
  assertEq((await page.locator('[data-testid="pv-included-count"]').innerText()).trim(), '12', 'included count');
  assertIncludes(await page.locator('.stat-chips').innerText(), '₹32,350.00', 'preview included debits');
  assertIncludes(await page.locator('.stat-chips').innerText(), '₹97,850.00', 'preview included credits');
  assertEq(await page.locator('[data-testid="pv-month"]').inputValue(), '2026-01', 'detected month');
  assertEq(await page.locator('[data-testid="pv-from"]').inputValue(), '2026-01-01', 'period from');
  assertEq(await page.locator('[data-testid="pv-to"]').inputValue(), '2026-01-31', 'period to');
  assertEq(await page.locator('[data-testid="pv-bank"]').inputValue(), 'HDFC Bank', 'bank detected');
  assertEq(await page.locator('[data-testid="pv-account"]').inputValue(), 'HDFC Bank ••••9012', 'account detected');
  assertEq(await page.locator('[data-testid="pv-opening"]').inputValue(), '50000.00', 'opening detected');
  assertEq(await page.locator('[data-testid="pv-closing"]').inputValue(), '115500.00', 'closing detected');
  assertEq((await page.locator('[data-testid="pv-opening-source"]').innerText()).trim(), 'Statement', 'opening source statement');
  assertEq((await page.locator('[data-testid="pv-closing-source"]').innerText()).trim(), 'Statement', 'closing source statement');
  assertEq(await page.locator('[data-testid="dup-banner"]').count(), 0, 'no duplicate banner on fresh upload');
  assertEq((await page.locator('[data-testid="pv-badge-0"]').innerText()).trim(), 'New', 'first row new');
  const firstRow = await page.locator('[data-testid="pv-row-0"]').innerText();
  assertIncludes(firstRow, 'NEFT CR SALARY JAN 2026 ACME CORP', 'first row original narration');
  assertIncludes(firstRow, '₹85,000.00', 'first row credit');
  assertIncludes(firstRow, 'UTR20260101001', 'first row reference');

  await page.fill('[data-testid="pv-opening"]', '50000');
  await page.locator('[data-testid="pv-opening"]').blur();
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="pv-opening-source"]'); return el && el.textContent.trim() === 'Manual'; }, null, { timeout: 4000 });
  assertEq((await page.locator('[data-testid="pv-closing-source"]').innerText()).trim(), 'Statement', 'closing source stays Statement');
  await page.fill('[data-testid="pv-account"]', 'Test Savings ••••9012');
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 12, 'rows intact after metadata edit');
  await t.screenshot('r09-preview.png');

  await page.click('[data-testid="pv-import"]');
  await waitDashboardMonth(page, 'January 2026');
  assertEq((await page.locator('[data-testid="dash-month-title"]').innerText()).trim(), 'January 2026', 'Jan title');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), 'January 2026', 'month trigger Jan');
  await assertStats(page, JAN_STATS, 'Jan 2026');
  assert(await page.locator('[data-testid="recon-banner"]').evaluate((el) => el.classList.contains('is-reconciled')), 'Jan reconciled');
  assertIncludes(await page.locator('[data-testid="recon-detail"]').innerText(), 'Opening ₹50,000.00 + Credits ₹97,850.00 − Debits ₹32,350.00 = ₹1,15,500.00', 'Jan recon equation');
  assertEq(await page.locator('.pending-item').count(), 2, 'Jan 2 pending');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '2', 'nav badge 2');
  assertIncludes(await page.locator('.hero-meta').innerText(), 'Test Savings ••••9012', 'edited account label on dashboard');
  assert(!(await page.locator('.hero-meta').innerText()).includes('Sample data'), 'no sample badge for imported data');
  assertIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Imported 12 transactions', 'import toast');

  const st = await getState(page);
  assertEq(st.statements.length, 1, '1 statement imported');
  const stmt = st.statements[0];
  assertEq(stmt.meta.reportMonth, '2026-01', 'statement month');
  assertEq(stmt.meta.accountLabel, 'Test Savings ••••9012', 'account label saved');
  assertEq(stmt.meta.openingBalanceSource, 'manual', 'opening source manual');
  assertEq(stmt.meta.openingBalancePaise, 5000000, 'opening paise');
  assertEq(stmt.format, 'csv', 'format csv');
  assertEq(stmt.transactions.length, 12, '12 txns imported');
  assertEq(stmt.isSample, false, 'imported not sample');
  const selfDebit = stmt.transactions.find((x) => x.description.includes('SELF TRANSFER TO OWN ACCOUNT'));
  const selfCredit = stmt.transactions.find((x) => x.description.includes('SELF TRANSFER FROM OWN ACCOUNT'));
  assertEq(selfDebit.categoryId, 'internal-transfer', 'self transfer debit category');
  assertEq(selfCredit.categoryId, 'internal-transfer', 'self transfer credit category');
  const freelance = stmt.transactions.find((x) => x.description.includes('FREELANCE'));
  assertEq(freelance.status, 'needs_review', 'freelance needs review');
  assertEq(freelance.suggestedCategoryId, 'personal-transfers-received', 'freelance suggestion only');
});

/* ----- R10 ----- */
test('R10', 'Upload XLSX and text PDF fixtures: preview metadata, import, dashboard totals', async (t) => {
  const page = t.page;
  await openApp(t);

  await uploadAndWaitPreview(t, t.fixtures.xlsxFeb);
  assertEq((await page.locator('[data-testid="pv-file-name"]').innerText()).trim(), 'statement_feb_2026.xlsx', 'xlsx filename');
  assertIncludes(await page.locator('[data-testid="pv-file-meta"]').innerText(), 'XLSX', 'xlsx format meta');
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 7, 'xlsx 7 rows');
  assertEq((await page.locator('[data-testid="pv-included-count"]').innerText()).trim(), '7', 'xlsx included 7');
  assertEq(await page.locator('[data-testid="pv-month"]').inputValue(), '2026-02', 'xlsx month');
  assertEq(await page.locator('[data-testid="pv-from"]').inputValue(), '2026-02-01', 'xlsx from');
  assertEq(await page.locator('[data-testid="pv-to"]').inputValue(), '2026-02-28', 'xlsx to');
  assertEq(await page.locator('[data-testid="pv-bank"]').inputValue(), 'HDFC Bank', 'xlsx bank');
  assertEq(await page.locator('[data-testid="pv-opening"]').inputValue(), '115500.00', 'xlsx opening');
  assertEq(await page.locator('[data-testid="pv-closing"]').inputValue(), '182980.00', 'xlsx closing');
  assertIncludes(await page.locator('[data-testid="pv-row-0"]').innerText(), '01 Feb 2026', 'xlsx date normalized');
  await page.click('[data-testid="pv-import"]');
  await waitDashboardMonth(page, 'February 2026');
  await assertStats(page, FEB_STATS, 'Feb 2026');
  assertEq((await page.locator('[data-testid="recon-title"]').innerText()).trim(), 'Reconciled', 'Feb reconciled');
  assertEq(await page.locator('.pending-item').count(), 1, 'Feb pending 1');
  let st = await getState(page);
  assertEq(st.statements.length, 1, 'one xlsx statement');
  assertEq(st.statements[0].format, 'xlsx', 'xlsx format recorded');
  assertEq(st.statements[0].extraction.sheetName, 'Transactions', 'xlsx sheet recorded');
  assertEq(st.statements[0].transactions.length, 7, 'xlsx txn count');

  await uploadAndWaitPreview(t, t.fixtures.pdfMar, 25000);
  assertEq((await page.locator('[data-testid="pv-file-name"]').innerText()).trim(), 'statement_mar_2026.pdf', 'pdf filename');
  assertIncludes(await page.locator('[data-testid="pv-file-meta"]').innerText(), 'PDF', 'pdf format meta');
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 8, 'pdf 8 rows');
  assertEq((await page.locator('[data-testid="pv-included-count"]').innerText()).trim(), '8', 'pdf included 8');
  assertIncludes(await page.locator('.stat-chips').innerText(), '₹26,630.00', 'pdf included debits');
  assertIncludes(await page.locator('.stat-chips').innerText(), '₹85,750.00', 'pdf included credits');
  assertEq(await page.locator('[data-testid="pv-month"]').inputValue(), '2026-03', 'pdf month');
  assertEq(await page.locator('[data-testid="pv-from"]').inputValue(), '2026-03-01', 'pdf from');
  assertEq(await page.locator('[data-testid="pv-to"]').inputValue(), '2026-03-31', 'pdf to');
  assertEq(await page.locator('[data-testid="pv-opening"]').inputValue(), '182980.00', 'pdf opening');
  assertEq(await page.locator('[data-testid="pv-closing"]').inputValue(), '242100.00', 'pdf closing');
  const pdfText = await page.locator('[data-testid="preview-table"]').innerText();
  assertIncludes(pdfText, 'NEFT CR SALARY MAR 2026 ACME CORP', 'pdf salary narration');
  assertIncludes(pdfText, 'RAHUL SHARMA', 'pdf personal name preserved');
  assertIncludes(pdfText, '20 Mar 2026', 'pdf date parsed');
  await page.click('[data-testid="pv-import"]');
  await waitDashboardMonth(page, 'March 2026');
  await assertStats(page, MAR_STATS, 'Mar 2026');
  assertEq((await page.locator('[data-testid="recon-title"]').innerText()).trim(), 'Reconciled', 'Mar reconciled');
  assertEq(await page.locator('.pending-item').count(), 1, 'Mar pending 1');
  st = await getState(page);
  assertEq(st.statements.length, 2, 'two statements stored');
  const mar = st.statements.find((s) => s.meta.reportMonth === '2026-03');
  assertEq(mar.format, 'pdf', 'pdf format recorded');
  assertEq(mar.transactions.length, 8, 'pdf txn count');
  const marSalary = mar.transactions.find((x) => x.date === '2026-03-01');
  assertEq(marSalary.description, 'NEFT CR SALARY MAR 2026 ACME CORP', 'pdf original narration exact');
  assertEq(marSalary.creditPaise, 8500000, 'pdf salary paise');
  assertEq(marSalary.reference, 'UTR20260301001', 'pdf reference exact');

  await page.click('[data-testid="month-filter-btn"]');
  await page.waitForSelector('[data-testid="month-filter-panel"]');
  const opts = await page.locator('[data-testid^="month-option-"]').count();
  assertEq(opts, 2, 'two months after imports');
  const panelText = await page.locator('[data-testid="month-filter-panel"]').innerText();
  assertIncludes(panelText, 'March 2026', 'March in month panel');
  assertIncludes(panelText, 'February 2026', 'February in month panel');
  await page.keyboard.press('Escape');
});

/* ----- R11 ----- */
test('R11', 'Failing uploads (malformed CSV, random text, scanned PDF) show typed errors and leave state unchanged', async (t) => {
  const page = t.page;
  await loadSample(t);
  const snapshot = async () => page.evaluate(() => {
    const s = window.FinLens.react.getState();
    const sum = window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths);
    return { stmts: s.statements.length, txns: s.statements.reduce((n, x) => n + x.transactions.length, 0), pending: sum.pendingCount, selected: s.settings.selectedMonths.join(','), rules: s.rules.length, custom: s.customCategories.length };
  });
  const before = await snapshot();
  assertEq(before.stmts, 3, 'baseline 3 statements');
  assertEq(before.txns, 79, 'baseline 79 transactions');
  assertEq(before.pending, 3, 'baseline 3 pending');
  const unchanged = async (label) => assertEq(JSON.stringify(await snapshot()), JSON.stringify(before), label + ': state unchanged');

  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.malformedCsv);
  await page.waitForSelector('[data-testid="error-panel"]', { timeout: 12000 });
  assertEq((await page.locator('[data-testid="error-code"]').innerText()).trim(), 'row_errors', 'malformed CSV code');
  const malText = await page.locator('[data-testid="error-panel"]').innerText();
  assertIncludes(malText, "Couldn't read this statement", 'malformed heading');
  assertIncludes(malText, 'No data was changed. Nothing was imported.', 'fixed-state note');
  assertIncludes(malText, 'Row 2', 'malformed row number');
  assertIncludes(malText, '12abc', 'malformed offending value');
  await unchanged('malformed CSV');
  await t.screenshot('r11-error.png');
  await page.click('[data-testid="err-choose"]');
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 5000 });
  assertEq(await page.locator('[data-testid="error-panel"]').count(), 0, 'choose another returns dropzone');

  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.textCsv);
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="error-code"]'); return el && el.textContent.trim() === 'no_header'; }, null, { timeout: 12000 });
  const textText = await page.locator('[data-testid="error-panel"]').innerText();
  assertIncludes(textText, 'No transaction table header was found', 'random text message');
  await unchanged('random text CSV');
  await page.click('[data-testid="err-settings"]');
  await page.waitForFunction(() => window.location.hash === '#/settings' && !!document.querySelector('.settings-grid'), null, { timeout: 5000 });

  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.blankPdf);
  await page.waitForSelector('[data-testid="error-panel"]', { timeout: 25000 });
  assertEq((await page.locator('[data-testid="error-code"]').innerText()).trim(), 'pdf_scanned_or_no_text', 'blank PDF code');
  const blankText = await page.locator('[data-testid="error-panel"]').innerText();
  assertIncludes(blankText, 'no readable text layer', 'blank PDF message');
  assertIncludes(blankText, 'Text characters found: 0', 'blank PDF diagnostic');
  assertTextIncludes(blankText, 'OCR', 'blank PDF suggestion');
  await unchanged('blank PDF');
  await page.click('[data-testid="err-choose"]');
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 5000 });
  assertEq(await page.locator('[data-testid="error-panel"]').count(), 0, 'blank PDF returns to dropzone');
});

/* ----- R12 ----- */
test('R12', 'Password-protected PDF: prompt, validation, wrong/correct retries, import, password never stored or echoed', async (t) => {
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

  await openApp(t);
  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="dropzone"]');
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.pdfAprEncrypted);
  await page.waitForSelector('[data-testid="error-panel"]', { timeout: 25000 });
  await page.waitForSelector('[data-testid="pdf-password-form"]');
  assertIncludes(await page.locator('[data-testid="error-panel"] h3').innerText(), 'This PDF needs a password', 'required-password heading');
  assertEq((await page.locator('[data-testid="error-code"]').innerText()).trim(), 'pdf_password_required', 'required-password code');
  assertEq(await page.locator('[data-testid="pv-month"]').count(), 0, 'no preview while prompting');
  assertEq(await page.locator('[data-testid="pv-import"]').count(), 0, 'no import while prompting');

  const attrs = await page.locator('[data-testid="pdf-password"]').evaluate((el) => ({
    type: el.type, autocomplete: el.getAttribute('autocomplete'), autocapitalize: el.getAttribute('autocapitalize'),
    spellcheck: el.getAttribute('spellcheck'), value: el.value, focused: document.activeElement === el,
    placeholder: el.getAttribute('placeholder')
  }));
  assertEq(attrs.type, 'password', 'password input type');
  assertEq(attrs.autocomplete, 'off', 'autocomplete off');
  assertEq(attrs.autocapitalize, 'off', 'autocapitalize off');
  assertEq(attrs.spellcheck, 'false', 'spellcheck false');
  assertEq(attrs.value, '', 'password input starts empty');
  assertEq(attrs.placeholder, 'Enter password', 'password placeholder');
  assert(attrs.focused, 'password input focused');
  const help = await page.locator('#pdf-password-help').innerText();
  assertTextIncludes(help, 'Used only to unlock this PDF', 'password helper');
  assertTextIncludes(help, 'Never saved to the database, browser or logs', 'password never saved helper');

  await page.click('[data-testid="pdf-unlock-btn"]');
  await page.waitForSelector('[data-testid="pdf-password-empty-error"]');
  assertIncludes(await page.locator('[data-testid="pdf-password-empty-error"]').innerText(), 'Enter the PDF password.', 'empty password error');
  assertEq(await page.locator('[data-testid="pdf-password"]').inputValue(), '', 'input stays empty');
  assertEq(await page.locator('[data-testid="parsing-card"]').count(), 0, 'no parsing on empty password');

  await page.fill('[data-testid="pdf-password"]', wrongPassword);
  await page.click('[data-testid="pdf-unlock-btn"]');
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="error-code"]'); return el && el.textContent.trim() === 'pdf_password_incorrect'; }, null, { timeout: 25000 });
  await page.waitForSelector('[data-testid="pdf-password-form"]');
  assertIncludes(await page.locator('[data-testid="error-panel"] h3').innerText(), 'Could not unlock this PDF', 'wrong password heading');
  assertEq(await page.locator('[data-testid="pdf-password"]').inputValue(), '', 'input emptied after wrong password');
  assertEq(await page.locator('[data-testid="pv-month"]').count(), 0, 'no preview after wrong password');
  assertNotIncludes(await page.locator('body').innerHTML(), wrongPassword, 'wrong password not in DOM');
  assertNotIncludes(JSON.stringify(await getState(page)), wrongPassword, 'wrong password not in state');

  await page.fill('[data-testid="pdf-password"]', password);
  await page.click('[data-testid="pdf-unlock-btn"]');
  await page.waitForSelector('[data-testid="pv-month"]', { timeout: 25000 });
  assertEq(await page.locator('[data-testid="pdf-password"]').count(), 0, 'password input removed after unlock');
  assertEq((await page.locator('[data-testid="pv-file-name"]').innerText()).trim(), 'statement_apr_2026_encrypted.pdf', 'encrypted filename');
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 4, 'encrypted preview 4 rows');
  assertEq(await page.locator('[data-testid="pv-month"]').inputValue(), '2026-04', 'April month');
  assertEq(await page.locator('[data-testid="pv-opening"]').inputValue(), '242100.00', 'April opening');
  assertEq(await page.locator('[data-testid="pv-closing"]').inputValue(), '303600.00', 'April closing');
  const previewText = await page.locator('[data-testid="preview-table"]').innerText();
  assertIncludes(previewText, 'NEFT CR SALARY APR 2026 ACME CORP', 'April salary row');
  assertIncludes(previewText, 'RENT/HOUSE OWNER/HDFC', 'April rent row');
  assertIncludes(previewText, '05 Apr 2026', 'April date parsed');
  assertNotIncludes(await page.locator('body').innerHTML(), password, 'correct password not in preview DOM');
  await t.screenshot('r12-unlocked.png');

  await page.click('[data-testid="pv-import"]');
  await waitDashboardMonth(page, 'April 2026');
  await assertStats(page, APR_STATS, 'Apr 2026');
  assertEq((await page.locator('[data-testid="recon-title"]').innerText()).trim(), 'Reconciled', 'April reconciled');
  assertEq(await page.locator('.pending-item').count(), 0, 'April no pending');
  assertIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Imported 4 transactions', 'April import toast');
  const st = await getState(page);
  assertEq(st.statements.length, 1, 'one statement imported');
  const stmt = st.statements[0];
  assertEq(stmt.meta.reportMonth, '2026-04', 'April report month');
  assertEq(stmt.format, 'pdf', 'April pdf format');
  assertEq(stmt.transactions.length, 4, 'April 4 transactions');
  assertNotIncludes(JSON.stringify(st), password, 'state has no correct password');
  assertNotIncludes(JSON.stringify(st), wrongPassword, 'state has no wrong password');

  const dbText = await (await fetch(t.baseUrl + '/api/state')).text();
  assertIncludes(dbText, '2026-04', 'API persisted April statement');
  assertNotIncludes(dbText, password, 'API/MySQL state has no password');
  assertNotIncludes(dbText, wrongPassword, 'API/MySQL state has no wrong password');
  const storage = await page.evaluate(() => ({ ls: localStorage.length, ss: sessionStorage.length, lsText: JSON.stringify(localStorage), ssText: JSON.stringify(sessionStorage) }));
  assertEq(storage.ls, 0, 'localStorage empty');
  assertEq(storage.ss, 0, 'sessionStorage empty');
  const html = await page.content();
  assertNotIncludes(html, password, 'HTML has no password');
  assertNotIncludes(html, wrongPassword, 'HTML has no wrong password');
  for (const r of requests) {
    assertNotIncludes(r.url, password, 'request URL no password');
    assertNotIncludes(r.url, wrongPassword, 'request URL no wrong password');
    if (r.body) {
      assertNotIncludes(r.body, password, 'request body no password');
      assertNotIncludes(r.body, wrongPassword, 'request body no wrong password');
    }
  }
  assert(requests.some((r) => r.url.includes('/api/state')), 'state requests tracked');
  assertNotIncludes(consoleTexts.join('\n'), password, 'console no password');
  assertNotIncludes(consoleTexts.join('\n'), wrongPassword, 'console no wrong password');

  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await assertStats(page, APR_STATS, 'Apr after reload');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), 'April 2026', 'April active after reload');
  assertNotIncludes(await page.content(), password, 'HTML after reload has no password');

  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.pdfAprEncrypted);
  await page.waitForSelector('[data-testid="pdf-password-form"]', { timeout: 25000 });
  await page.fill('[data-testid="pdf-password"]', wrongPassword);
  await page.click('[data-testid="err-choose"]');
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 5000 });
  await page.waitForTimeout(500);
  assertEq(await page.locator('[data-testid="pdf-password-form"]').count(), 0, 'password prompt cleared');
  assertEq(await page.locator('[data-testid="parsing-card"]').count(), 0, 'no auto retry after cancel');
  assertEq(await page.locator('[data-testid="pv-month"]').count(), 0, 'no preview after cancel');
  assertNotIncludes(await page.content(), wrongPassword, 'wrong password not retained after cancel');
  assertEq((await getState(page)).statements.length, 1, 'state unchanged after cancelled second upload');
  t.notes.push('R12: encrypted PDF prompt/wrong/correct/import verified; password absent from MySQL state, browser storage, DOM, requests, console and toasts.');
});

/* ----- R13 ----- */
test('R13', 'Re-upload same CSV: strong duplicates excluded by default, import disabled, Include override works, cancel safe', async (t) => {
  const page = t.page;
  await openApp(t);
  await uploadAndWaitPreview(t, t.fixtures.csvJan);
  await page.click('[data-testid="pv-import"]');
  await waitDashboardMonth(page, 'January 2026');
  assertEq((await getState(page)).statements.length, 1, 'Jan imported');

  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="file-input"]', t.fixtures.csvJan);
  await page.waitForSelector('[data-testid="pv-month"]', { timeout: 15000 });
  assertEq(await page.locator('[data-testid^="pv-row-"]').count(), 12, 're-upload preview 12 rows');
  assertEq((await page.locator('[data-testid="pv-included-count"]').innerText()).trim(), '0', 'included count 0');
  assertEq(await page.locator('[data-testid^="pv-include-"]:checked').count(), 0, 'no rows checked by default');
  assertEq(await page.locator('[data-testid="dup-banner"]').count(), 1, 'duplicate banner visible');
  assertIncludes(await page.locator('[data-testid="dup-banner"]').innerText(), '12 duplicate rows found.', 'duplicate banner count');
  const badgeTexts = await page.locator('[data-testid^="pv-badge-"]').allInnerTexts();
  assertEq(badgeTexts.filter((x) => x.trim() === 'Duplicate · excluded').length, 12, 'all 12 rows labelled Duplicate excluded');
  assert(await page.locator('[data-testid="pv-import"]').isDisabled(), 'import disabled at 0');
  assertEq((await page.locator('[data-testid="pv-import-label"]').innerText()).trim(), 'Import 0 transactions', 'import label 0');
  assertIncludes(await page.locator('.stat-chips').innerText(), '₹0.00', 'included debits/credits zero');
  assertIncludes(await page.locator('[data-testid="pv-more-info"]').innerText(), '0 of 12 rows selected.', 'more info 0 of 12');

  await page.check('[data-testid="pv-include-0"]');
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="pv-included-count"]'); return el && el.textContent.trim() === '1'; }, null, { timeout: 3000 });
  assert(!(await page.locator('[data-testid="pv-import"]').isDisabled()), 'import enabled on override');
  assertEq((await page.locator('[data-testid="pv-import-label"]').innerText()).trim(), 'Import 1 transaction', 'override label');
  assertEq((await page.locator('[data-testid="pv-badge-0"]').innerText()).trim(), 'Duplicate · included', 'override badge');
  assertIncludes(await page.locator('[data-testid="pv-override-note"]').innerText(), '1 strong duplicate included by override.', 'override note');
  await t.screenshot('r13-duplicates.png');
  await page.uncheck('[data-testid="pv-include-0"]');
  await page.waitForFunction(() => { const el = document.querySelector('[data-testid="pv-included-count"]'); return el && el.textContent.trim() === '0'; }, null, { timeout: 3000 });
  assert(await page.locator('[data-testid="pv-import"]').isDisabled(), 'import disabled after uncheck');

  await page.click('[data-testid="pv-cancel"]');
  await page.waitForSelector('[data-testid="dropzone"]', { timeout: 5000 });
  const st = await getState(page);
  assertEq(st.statements.length, 1, 'still 1 statement after cancel');
  assertEq(st.statements[0].transactions.length, 12, 'still 12 transactions');
});
