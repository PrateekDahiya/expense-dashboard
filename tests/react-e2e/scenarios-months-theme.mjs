/* React E2E scenarios R14–R19: multi-month selection, PDF gating, exports, theme/sidebar, hash routing */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import {
  test, openApp, loadSample, assertStats, assertReconciled, waitDashboardReady, waitGrid, getState, waitState, navTo,
  openMonthFilter, closeMonthFilter,   waitModal, closeModal, waitModalClosed, exportOnce, saveDownload, fileStartsWith,
  clickMonthOption, waitSidebarWidth, chartTooltipLines,
  DEC_STATS, NOV_DEC_STATS, OCT_DEC_STATS,
  assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater, assertMatch
} from './harness.mjs';

const require = createRequire(import.meta.url);

async function pendingInfo(page) {
  return page.evaluate(() => {
    const s = window.FinLens.react.getState();
    return window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths).pending.all.map((t) => ({ id: t.id, debit: t.debitPaise > 0 }));
  });
}

function firstRgbBrightness(str) {
  const m = String(str || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
}

async function themeSnapshot(page) {
  return page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const sidebar = document.querySelector('[data-testid="sidebar"]');
    const ag = document.querySelector('[data-testid="dashboard-history-grid"] .ag-root-wrapper');
    const sb = getComputedStyle(sidebar);
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      sidebarBgImage: sb.backgroundImage,
      sidebarBgColor: sb.backgroundColor,
      sidebarColor: sb.color,
      sidebarBgToken: cs.getPropertyValue('--sidebar-bg').trim(),
      agBg: ag ? getComputedStyle(ag).backgroundColor : null
    };
  });
}

/* ----- R14 ----- */
test('R14', 'Multi-month popover: custom UI, guard, aggregation, reports restriction, transactions, exports, persistence, keyboard/outside', async (t) => {
  const page = t.page;
  await loadSample(t);
  assertEq(await page.locator('select#month-select').count(), 0, 'no native month select');
  assertEq(await page.locator('[data-testid="month-filter-btn"]').evaluate((el) => el.tagName), 'BUTTON', 'month trigger is a button');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), 'December 2025', 'initial trigger label');

  await openMonthFilter(page);
  assertEq(await page.locator('[data-testid^="month-option-"]').count(), 3, '3 months in popover');
  const panelText = await page.locator('[data-testid="month-filter-panel"]').innerText();
  assertIncludes(panelText, 'December 2025', 'Dec in popover');
  assertIncludes(panelText, '28 txns', 'Dec txn count');
  assertIncludes(panelText, '3 pending', 'Dec pending pill');
  assert(await page.locator('[data-testid="month-option-2025-12"]').isDisabled(), 'last selected month checkbox disabled');
  assert(await page.locator('[data-testid="month-option-2025-12"]').isChecked(), 'Dec checked');

  await clickMonthOption(page, '2025-11');
  assertEq(await page.locator('[data-testid="month-filter-panel"]').count(), 1, 'popover stays open after selecting');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), 'Dec + Nov 2025', 'trigger combined label');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Nov 2025', 'combined dashboard title starts Nov 2025');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Dec 2025', 'combined dashboard title ends Dec 2025');
  await assertStats(page, NOV_DEC_STATS, 'Nov+Dec');
  const multiTip = await chartTooltipLines(page, 'chart-category', 0);
  assert(multiTip && multiTip.some((l) => l.includes('Rent') && l.includes('₹36,000.00') && l.includes('(2 txns)')), `multi-month category tooltip shows combined Rent amount (got ${JSON.stringify(multiTip)})`);
  assertIncludes(await page.locator('.dash-sub').innerText(), '54 transactions', 'combined txn count');
  assertIncludes(await page.locator('.dash-sub').innerText(), '2 statements', 'combined statement count');
  assertEq(await page.locator('.pending-item').count(), 3, 'pending aggregated across selection');
  assertIncludes(await page.locator('[data-testid="recon-chip"]').innerText(), '2 months', 'recon chip notes 2 months');
  await assertReconciled(page, null, 'Nov+Dec');

  // Outside click closes
  await page.locator('[data-testid="dash-month-title"]').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="month-filter-panel"]'), null, { timeout: 3000 });

  // Select all -> three months
  await openMonthFilter(page);
  await page.click('[data-testid="month-select-all"]');
  await waitState(page, () => window.FinLens.react.getState().settings.selectedMonths.length === 3);
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Oct 2025', 'three-month title starts Oct 2025');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Dec 2025', 'three-month title ends Dec 2025');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), '3 months', '3 months trigger label');
  await assertStats(page, OCT_DEC_STATS, 'Oct+Nov+Dec');

  // Latest only -> Dec, last-month guard
  await page.click('[data-testid="month-latest-only"]');
  await page.waitForFunction(() => {
    const s = window.FinLens.react.getState();
    return s.settings.selectedMonths.length === 1 && s.settings.selectedMonths[0] === '2025-12';
  }, null, { timeout: 5000 });
  assertEq((await page.locator('[data-testid="dash-month-title"]').innerText()).trim(), 'December 2025', 'latest only title');
  assert(await page.locator('[data-testid="month-option-2025-12"]').isDisabled(), 'only selected month disabled');
  assertIncludes(await page.locator('.month-panel-foot').innerText(), '1 of 3 months selected', 'panel footer counts');
  await closeMonthFilter(page);

  // Keyboard: ArrowDown opens, Escape closes and focuses trigger
  await page.focus('[data-testid="month-filter-btn"]');
  await page.keyboard.press('ArrowDown');
  await page.waitForSelector('[data-testid="month-filter-panel"]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid="month-filter-panel"]'), null, { timeout: 3000 });
  assertEq(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid')), 'month-filter-btn', 'focus returns to month trigger');

  // Select Nov again and reload: persistence
  await clickMonthOption(page, '2025-11');
  await closeMonthFilter(page);
  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Nov 2025', 'combined selection persists after reload (Nov)');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Dec 2025', 'combined selection persists after reload (Dec)');
  await assertStats(page, NOV_DEC_STATS, 'Nov+Dec after reload');

  // Reports restricted to selected months
  await navTo(t, 'reports');
  await page.waitForSelector('[data-testid="reports-kpis"]');
  const kpis = await page.locator('[data-testid="reports-kpis"]').innerText();
  assertIncludes(kpis, 'Months tracked', 'reports KPI label');
  assertIncludes(kpis, '₹44,165.50', 'average monthly expenses for 2 selected months');
  assertIncludes(kpis, '+₹53,893.50', 'average net cash flow for 2 selected months');
  assertEq(await page.locator('[data-testid^="report-row-"]').count(), 2, 'reports comparison has 2 rows');
  assertEq(await page.locator('[data-testid="report-row-2025-10"]').count(), 0, 'October excluded from reports');
  assert(await page.locator('[data-testid="report-row-2025-12"]').count() === 1, 'Dec in reports');
  assert(await page.locator('[data-testid="report-row-2025-11"]').count() === 1, 'Nov in reports');
  const comparisons = await page.locator('[data-testid="reports-comparison"]').innerText();
  assertNotIncludes(comparisons, 'October 2025', 'comparison table has no October');
  const trendTable = await page.locator('[data-testid="reports-trend-table"]').innerText();
  assertTextIncludes(trendTable, 'Nov 2025', 'trend table Nov column');
  assertTextIncludes(trendTable, 'Dec 2025', 'trend table Dec column');
  assertNotIncludes(trendTable.toUpperCase(), 'OCT 2025', 'trend table no Oct column');

  // Transactions combined + multi-month CSV
  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  const sub = await page.locator('[data-testid="transactions-subtitle"]').innerText();
  assertIncludes(sub, '2 months', 'transactions subtitle 2 months');
  assertIncludes(sub, '54 transactions', 'transactions 54');
  assertIncludes(sub, '3 pending', 'transactions 3 pending');
  assertEq((await page.evaluate(() => window.FinLens.grids.transactions.getDisplayedRowCount())), 54, 'grid combined 54 rows');
  const csvDl = await exportOnce(page, () => page.click('[data-testid="transactions-export-csv"]'));
  assertEq(csvDl.suggestedFilename(), 'FinLens_Transactions_2025-11_to_2025-12.csv', 'multi-month CSV filename');
  const csvAbs = await saveDownload(csvDl, 'r14-transactions-2025-11_to_2025-12.csv');
  const csvText = fs.readFileSync(csvAbs, 'utf8').replace(/^\uFEFF/, '');
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  assertEq(lines.length, 55, 'multi-month CSV 1 header + 54 rows');
  assertIncludes(lines[0], 'Date,Description,Simplified Name,Channel', 'multi-month CSV header');
  assert(csvText.includes('2025-11') && csvText.includes('2025-12'), 'CSV contains rows from both months');

  // PDF chooser from combined dashboard
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  await page.click('[data-testid="download-pdf"]');
  await waitModal(page, 'pdf-chooser');
  assert(await page.locator('[data-testid="pdf-month-2025-12"]').isDisabled(), 'Dec PDF disabled due to pending');
  assert(!(await page.locator('[data-testid="pdf-month-2025-11"]').isDisabled()), 'Nov PDF enabled');
  assertEq((await page.locator('.modal h2').innerText()).trim(), 'Choose a month for the PDF', 'chooser title');
  await closeModal(page);
  await t.screenshot('r14-combined.png');
});

/* ----- R15 ----- */
test('R15', 'PDF gating while pending; resolve all pending; download valid PDF; multi-month chooser exports per month', async (t) => {
  const page = t.page;
  await loadSample(t);
  const pdfBtn = page.locator('[data-testid="download-pdf"]');
  assert(await pdfBtn.isDisabled(), 'PDF disabled while pending');
  assertEq(await pdfBtn.getAttribute('title'), 'Resolve 3 pending items to unlock the report.', 'PDF disabled title');
  assertIncludes(await page.locator('[data-testid="ready-chip"]').innerText(), '3 to confirm', 'ready chip 3');

  let pending = await pendingInfo(page);
  for (const p of pending) {
    await page.locator('[data-testid="pending-categorize-' + p.id + '"]').scrollIntoViewIfNeeded();
    await page.click('[data-testid="pending-categorize-' + p.id + '"]');
    await waitModal(page, 'edit-category-modal');
    const target = p.debit ? 'personal-transfers' : 'personal-transfers-received';
    await page.selectOption('[data-testid="edit-category-select"]', target);
    await page.click('[data-testid="edit-save"]');
    await waitModalClosed(page);
    await page.waitForFunction(() => {
      const s = window.FinLens.react.getState();
      return window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths).pendingCount === 0 ||
        document.querySelectorAll('.pending-item').length < 3;
    }, null, { timeout: 5000 });
  }
  await page.waitForFunction(() => !document.getElementById('pending-panel') && !document.querySelector('[data-testid="pending-panel"]'), null, { timeout: 6000 });
  assert(!(await pdfBtn.isDisabled()), 'PDF enabled after resolving all pending');
  assertIncludes(await page.locator('[data-testid="ready-chip"]').innerText(), 'Ready for report', 'ready chip after resolving');
  assertIncludes(await pdfBtn.getAttribute('title'), 'Download the PDF report for December 2025', 'enabled PDF title');
  assertEq(await page.locator('[data-testid="nav-pending-badge"]').count(), 0, 'nav pending badge gone');
  assertEq((await getState(page)).rules.length, 0, 'no rules created by plain selection');
  await t.screenshot('r15-ready.png');

  const dl = await exportOnce(page, () => pdfBtn.click());
  assertEq(dl.suggestedFilename(), 'FinLens_Report_2025-12.pdf', 'December PDF filename');
  const abs = await saveDownload(dl, 'r15-report-2025-12.pdf');
  assertGreater(fs.statSync(abs).size, 20 * 1024, 'PDF size > 20 KB');
  assert(fileStartsWith(abs, '%PDF'), 'PDF starts with %PDF');
  const buf = fs.readFileSync(abs);
  assertIncludes(buf.slice(Math.max(0, buf.length - 64)).toString('latin1'), '%%EOF', 'PDF ends with %%EOF');
  assertMatch(await page.locator('[data-testid="toast-root"]').innerText(), /Report downloaded · \d+ pages/, 'PDF toast with page count');

  // Multi-month: both months ready -> one combined PDF download (no chooser)
  await clickMonthOption(page, '2025-11');
  await closeMonthFilter(page);
  assert(!(await pdfBtn.isDisabled()), 'multi-month PDF button enabled');
  assertIncludes(await pdfBtn.getAttribute('title'), 'Download combined PDF report for 2 months', 'combined PDF button title');
  const multiDl = await exportOnce(page, () => pdfBtn.click());
  assertEq(multiDl.suggestedFilename(), 'FinLens_Report_2025-11_to_2025-12.pdf', 'combined multi-month PDF filename');
  const multiAbs = await saveDownload(multiDl, 'r15-report-2025-11_to_2025-12.pdf');
  assert(fileStartsWith(multiAbs, '%PDF'), 'combined PDF starts with %PDF');
  assertEq(await page.locator('[data-testid="pdf-chooser"]').count(), 0, 'no chooser when all selected months are ready');
  const singleStat = fs.statSync(abs);
  const multiStat = fs.statSync(multiAbs);
  assert(multiStat.size > singleStat.size, `combined PDF is larger than a single month (${multiStat.size} vs ${singleStat.size})`);
  const multiBuf = fs.readFileSync(multiAbs);
  assertIncludes(multiBuf.slice(Math.max(0, multiBuf.length - 64)).toString('latin1'), '%%EOF', 'combined PDF ends with %%EOF');
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
  async function readPdfInfo(buffer) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      pages.push((tc.items || []).map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim());
    }
    const numPages = doc.numPages;
    await doc.destroy();
    return { numPages, pages, text: pages.join(' ') };
  }
  const singlePdf = await readPdfInfo(fs.readFileSync(abs));
  const multiPdf = await readPdfInfo(multiBuf);
  assertGreater(multiPdf.numPages, 1, 'combined PDF has multiple pages');
  assert(multiPdf.numPages >= singlePdf.numPages, 'combined PDF spans at least as many pages as one month');
  assertIncludes(multiPdf.text, 'Combined Financial Report', 'combined PDF has combined report title');
  assertIncludes(multiPdf.text, 'November 2025', 'combined PDF includes November 2025');
  assertIncludes(multiPdf.text, 'December 2025', 'combined PDF includes December 2025');
  assertIncludes(multiPdf.text, 'Complete Combined Transaction History', 'combined PDF includes combined transaction history');
  assertEq(multiPdf.pages.filter((txt) => txt.replace(/\s+/g, '').includes('FinLens·CombinedFinancialReport')).length, multiPdf.numPages, 'combined footer on every page');
  assertMatch(await page.locator('[data-testid="toast-root"]').innerText(), /Reports downloaded · \d+ pages/, 'combined PDF toast with page count');
  assertEq(JSON.stringify((await getState(page)).settings.selectedMonths), JSON.stringify(['2025-12', '2025-11']), 'selection unchanged after exports');
});

/* ----- R16 ----- */
test('R16', 'CSV and Excel exports single and multi-month from dashboard and transactions; Simplified Name/Channel columns', async (t) => {
  const page = t.page;
  await loadSample(t);
  await page.click('[data-testid="export-toggle"]');
  await page.waitForSelector('[data-testid="export-menu"]');
  assertEq(await page.locator('[data-testid="export-toggle"]').getAttribute('aria-expanded'), 'true', 'export menu expanded');
  let dl = await exportOnce(page, () => page.click('[data-testid="export-csv"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-12.csv', 'dashboard CSV filename');
  let abs = await saveDownload(dl, 'r16-dashboard-2025-12.csv');
  let csv = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  assertEq(csv.split(/\r?\n/).filter((l) => l.trim()).length, 29, 'dashboard CSV 29 lines');
  assertIncludes(csv.split(/\r?\n/)[0], 'Date,Description,Simplified Name,Channel,Debit (INR),Credit (INR),Category', 'CSV header includes simplified columns');
  assertIncludes(csv, 'UPI/DR/412021/ZOMATO,Zomato,UPI,', 'CSV original narration + simplified name + channel');
  assert(csv.split(/\r?\n/).some((l) => l.includes('UPI/DR/412021/ZOMATO') && l.includes('Zomato')), 'CSV row has original + Simplified Name');
  assertIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'CSV downloaded', 'CSV toast');

  await page.click('[data-testid="export-toggle"]');
  dl = await exportOnce(page, () => page.click('[data-testid="export-xlsx"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-12.xlsx', 'dashboard Excel filename');
  abs = await saveDownload(dl, 'r16-dashboard-2025-12.xlsx');
  assertGreater(fs.statSync(abs).size, 2000, 'Excel size plausible');
  assert(fileStartsWith(abs, 'PK'), 'Excel is PK zip');
  const XLSX = require('xlsx');
  let wb = XLSX.read(fs.readFileSync(abs), { type: 'buffer' });
  assert(wb.SheetNames.includes('Summary') && wb.SheetNames.includes('Transactions'), 'Excel has Summary and Transactions sheets');
  let rows = XLSX.utils.sheet_to_json(wb.Sheets['Transactions'], { header: 1, raw: false, defval: '' });
  assertEq(rows.length, 29, 'Excel Transactions header + 28 rows');
  assertEq(await page.locator('[data-testid="export-menu"]').count(), 0, 'export menu closes after download');

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  dl = await exportOnce(page, () => page.click('[data-testid="transactions-export-csv"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-12.csv', 'transactions CSV filename');
  abs = await saveDownload(dl, 'r16-transactions-2025-12.csv');
  assertEq(fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).length, 29, 'transactions CSV 29 lines');
  dl = await exportOnce(page, () => page.click('[data-testid="transactions-export-xlsx"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-12.xlsx', 'transactions Excel filename');
  abs = await saveDownload(dl, 'r16-transactions-2025-12.xlsx');
  assert(fileStartsWith(abs, 'PK'), 'transactions Excel is PK zip');
  assertGreater(fs.statSync(abs).size, 2000, 'transactions Excel size plausible');

  // Multi-month exports from Transactions
  await clickMonthOption(page, '2025-11');
  await closeMonthFilter(page);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 54, null, { timeout: 5000 });
  dl = await exportOnce(page, () => page.click('[data-testid="transactions-export-csv"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-11_to_2025-12.csv', 'multi-month CSV filename');
  abs = await saveDownload(dl, 'r16-transactions-2025-11_to_2025-12.csv');
  csv = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  const mlines = csv.split(/\r?\n/).filter((l) => l.trim());
  assertEq(mlines.length, 55, 'multi-month CSV header + 54 rows');
  assert(mlines.some((l) => l.includes(',2025-11,')), 'multi-month CSV includes November row');
  assert(mlines.some((l) => l.includes(',2025-12,')), 'multi-month CSV includes December row');

  dl = await exportOnce(page, () => page.click('[data-testid="transactions-export-xlsx"]'));
  assertEq(dl.suggestedFilename(), 'FinLens_Transactions_2025-11_to_2025-12.xlsx', 'multi-month Excel filename');
  abs = await saveDownload(dl, 'r16-transactions-2025-11_to_2025-12.xlsx');
  wb = XLSX.read(fs.readFileSync(abs), { type: 'buffer' });
  rows = XLSX.utils.sheet_to_json(wb.Sheets['Transactions'], { header: 1, raw: false, defval: '' });
  assertEq(rows.length, 55, 'multi-month Excel header + 54 rows');
  const h = rows[0];
  assert(h.indexOf('Simplified Name') === h.indexOf('Description') + 1 && h.indexOf('Channel') === h.indexOf('Description') + 2, 'multi-month Excel simplified columns after Description');
  const flat = rows.map((r) => r.join(' | ')).join('\n');
  assertIncludes(flat, '2025-11', 'multi-month Excel has Nov');
  assertIncludes(flat, '2025-12', 'multi-month Excel has Dec');
});

/* ----- R17 ----- */
test('R17', 'Theme light/dark/system applies to app, sidebar and grid; persists; compact sidebar in both themes', async (t) => {
  const page = t.page;
  await loadSample(t);
  let st = await getState(page);
  assertEq(st.settings.theme, 'system', 'default theme setting system');
  let light = await themeSnapshot(page);
  assertEq(light.theme, 'light', 'system resolves light in light color scheme');
  assertEq(await chartCountLocal(page), 5, '5 charts light');
  const lightSidebarBrightness = firstRgbBrightness(light.sidebarBgImage || light.sidebarBgColor);
  assert(lightSidebarBrightness !== null && lightSidebarBrightness > 180, `light sidebar background is light (got ${light.sidebarBgImage})`);
  const lightBodyBrightness = firstRgbBrightness(light.bodyBg);
  assert(lightBodyBrightness > 180, 'light body background is light');
  const lightAgBrightness = firstRgbBrightness(light.agBg);
  assert(lightAgBrightness === null || lightAgBrightness > 180, `light grid background is light (got ${light.agBg})`);

  await page.click('[data-testid="theme-toggle"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'light');
  await page.click('[data-testid="theme-toggle"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'dark');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
  assertNotIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Theme:', 'theme change does not toast by default');
  await page.waitForTimeout(350);
  const dark = await themeSnapshot(page);
  assertEq(dark.theme, 'dark', 'data-theme dark');
  assert(dark.bodyBg !== light.bodyBg, 'body background changes between themes');
  assert(dark.sidebarBgImage !== light.sidebarBgImage, 'sidebar gradient differs between themes');
  assert(dark.sidebarColor !== light.sidebarColor, 'sidebar text color differs');
  const darkSidebarBrightness = firstRgbBrightness(dark.sidebarBgImage || dark.sidebarBgColor);
  assert(darkSidebarBrightness !== null && darkSidebarBrightness < 80, `dark sidebar is deep navy (got ${dark.sidebarBgImage})`);
  assert(dark.agBg !== light.agBg, 'AG Grid background changes between themes');
  const darkAgBrightness = firstRgbBrightness(dark.agBg);
  assert(darkAgBrightness !== null && darkAgBrightness < 90, `dark grid background is dark (got ${dark.agBg})`);
  assertEq(await chartCountLocal(page), 5, '5 charts rebuilt dark');
  await page.waitForTimeout(350);
  await t.screenshot('r17-dark.png');

  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  assertEq((await getState(page)).settings.theme, 'dark', 'dark setting persists');
  assertEq((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))), 'dark', 'dark data-theme persists');
  assertEq(await chartCountLocal(page), 5, '5 charts after reload dark');

  // Compact in dark
  await page.click('[data-testid="sidebar-toggle"]');
  await page.waitForSelector('.app-shell.sidebar-compact');
  await waitState(page, () => window.FinLens.react.getState().settings.sidebarMode === 'compact');
  await waitSidebarWidth(page, 76);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'compact width 76 dark');
  let darkCompact = await themeSnapshot(page);
  assert(darkCompact.agBg === dark.agBg, 'grid stays dark in compact');

  // Cycle dark -> system (light) while compact
  await page.click('[data-testid="theme-toggle"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'system');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 5000 });
  await page.waitForTimeout(350);
  await waitSidebarWidth(page, 76);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'compact width 76 light');
  const lightCompact = await themeSnapshot(page);
  assert(lightCompact.agBg === light.agBg, 'grid returns to light in compact');
  assert(firstRgbBrightness(lightCompact.sidebarBgImage) > 180, 'compact sidebar light in light theme');

  // Settings radio -> dark then system; persistence after reload
  await navTo(t, 'settings');
  await page.click('[data-testid="theme-card-dark"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'dark');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 5000 });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.FinLens.react && window.FinLens.react.getState() && window.location.hash === '#/settings', null, { timeout: 10000 });
  await page.waitForSelector('.settings-grid');
  assertEq((await getState(page)).settings.theme, 'dark', 'dark saved via settings radio persists');
  assert(await page.locator('[data-testid="theme-card-dark"] input').isChecked(), 'dark radio checked after reload');
  await page.click('[data-testid="theme-card-system"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'system');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light', null, { timeout: 5000 });
  await page.click('[data-testid="sidebar-toggle"]');
  await waitState(page, () => window.FinLens.react.getState().settings.sidebarMode === 'expanded');
  await waitSidebarWidth(page, 252);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 252, 'expanded width restored');

  // Config override for testing/all toasts
  await page.goto(t.baseUrl + '/?toasts=all#/dashboard', { waitUntil: 'load' });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await page.click('[data-testid="theme-toggle"]');
  await waitState(page, () => window.FinLens.react.getState().settings.theme === 'light');
  await page.waitForFunction(() => !!document.querySelector('[data-testid="toast-root"] .toast'), null, { timeout: 4000 });
  assertIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Theme: Light', 'toasts=all config enables minor toasts');
});

async function chartCountLocal(page) {
  return page.evaluate(() => ['chart-income-expense', 'chart-expense-dist', 'chart-cashflow', 'chart-debit-credit', 'chart-category'].length && (() => {
    const ids = ['chart-income-expense', 'chart-expense-dist', 'chart-cashflow', 'chart-debit-credit', 'chart-category'];
    return ids.filter((id) => { const c = document.querySelector('[data-testid="' + id + '"]'); return !!(c && window.Chart && Chart.getChart(c)); }).length;
  })());
}

/* ----- R18 ----- */
test('R18', 'Sidebar: no hamburger docked at 1440/1024; compact rail + persistence; mobile drawer always labelled even with compact pref', async (t) => {
  const page = t.page;
  await loadSample(t);
  assert(!(await page.locator('[data-testid="menu-toggle"]').isVisible()), '1440: hamburger hidden');
  assert(!(await page.locator('[data-testid="sidebar-close"]').isVisible()), '1440: close hidden');
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 252, '1440: sidebar 252');
  assert(await page.locator('[data-testid="nav-dashboard"] .nav-label').isVisible(), '1440: labels visible');

  await page.setViewportSize({ width: 1024, height: 800 });
  await page.waitForTimeout(250);
  assert(!(await page.locator('[data-testid="menu-toggle"]').isVisible()), '1024: hamburger hidden when docked');
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 252, '1024: sidebar expanded 252');

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.click('[data-testid="sidebar-toggle"]');
  await page.waitForSelector('.app-shell.sidebar-compact');
  await waitState(page, () => window.FinLens.react.getState().settings.sidebarMode === 'compact');
  await waitSidebarWidth(page, 76);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'compact width 76');
  assertNotIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Sidebar:', 'compact toggle does not toast by default');
  assertEq(await page.locator('[data-testid="nav-dashboard"] .nav-label').evaluate((el) => getComputedStyle(el).display), 'none', 'compact labels hidden');
  assertIncludes(await page.locator('[data-testid="nav-dashboard"]').getAttribute('title'), 'Dashboard', 'compact tooltip title');
  assertIncludes(await page.locator('[data-testid="nav-dashboard"]').getAttribute('aria-label'), 'Dashboard', 'compact aria label');
  assert(await page.locator('[data-testid="nav-pending-badge"]').isVisible(), 'compact pending badge visible');
  assert(await page.locator('.privacy-compact').isVisible(), 'compact shield footer visible');
  assert(!(await page.locator('.privacy-card').isVisible()), 'compact full privacy card hidden');
  assert(await page.locator('[data-testid="sidebar-user"] .sidebar-user-avatar').isVisible(), 'compact user avatar visible');
  assertIncludes(await page.locator('[data-testid="sidebar-user"]').getAttribute('title'), 'E2E User', 'compact user card tooltip title');
  await page.click('[data-testid="profile-menu-btn"]');
  await page.waitForSelector('[data-testid="profile-menu"]');
  assert(await page.locator('[data-testid="logout-btn"]').isVisible(), 'compact profile menu sign out button visible');
  assertIncludes(await page.locator('[data-testid="profile-menu"]').innerText(), 'e2e-user@finlens.test', 'compact profile menu shows email');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid="profile-menu"]'), null, { timeout: 3000 });

  await page.click('[data-testid="nav-categories"]');
  await page.waitForFunction(() => window.location.hash === '#/categories' && !!document.querySelector('.category-grid'), null, { timeout: 5000 });
  await waitSidebarWidth(page, 76);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'compact nav works');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.category-grid');
  await waitSidebarWidth(page, 76);
  assertEq((await getState(page)).settings.sidebarMode, 'compact', 'compact persists after reload');
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'compact width after reload');

  // Resize to mobile while compact pref set: drawer labels must show
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(350);
  assert(await page.locator('[data-testid="menu-toggle"]').isVisible(), 'mobile: hamburger visible');
  const closedBox = await page.locator('[data-testid="sidebar"]').boundingBox();
  assert(closedBox && closedBox.x + closedBox.width <= 1, `mobile: drawer off-canvas when closed (box ${JSON.stringify(closedBox)})`);
  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  assert(await page.locator('[data-testid="sidebar-close"]').isVisible(), 'mobile: drawer close visible');
  assert(await page.locator('[data-testid="nav-dashboard"] .nav-label').evaluate((el) => getComputedStyle(el).display !== 'none'), 'mobile: labels shown despite compact pref');
  assert(await page.locator('[data-testid="nav-dashboard"] .nav-label').isVisible(), 'mobile: label visible');
  await waitSidebarWidth(page, 268);
  assert(Math.abs((await page.locator('[data-testid="sidebar"]').boundingBox()).width - 268) < 0.5, 'mobile: drawer expanded width ~268');
  await page.click('[data-testid="sidebar-close"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="sidebar"].open'), null, { timeout: 3000 });
  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid="sidebar"].open'), null, { timeout: 3000 });
  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  await page.click('[data-testid="nav-transactions"]');
  await page.waitForFunction(() => window.location.hash === '#/transactions' && !document.querySelector('[data-testid="sidebar"].open'), null, { timeout: 5000 });
  await waitGrid(page, 'transactions', 1);

  // Back to desktop: compact preference still applies; expand restores
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.waitForTimeout(250);
  await waitSidebarWidth(page, 76);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 76, 'desktop compact preference retained');
  await page.click('[data-testid="sidebar-toggle"]');
  await page.waitForFunction(() => !document.querySelector('.app-shell.sidebar-compact'), null, { timeout: 4000 });
  await waitState(page, () => window.FinLens.react.getState().settings.sidebarMode === 'expanded');
  await waitSidebarWidth(page, 252);
  assertEq((await page.locator('[data-testid="sidebar"]').boundingBox()).width, 252, 'expanded restored');
});

/* ----- R19 ----- */
test('R19', 'Hash routing: all tabs update hash, refresh keeps tab, deep links, invalid hash normalizes, upload refresh clean, back/forward', async (t) => {
  const page = t.page;
  await loadSample(t);
  const tabs = [
    ['dashboard', 'Dashboard'],
    ['upload', 'Upload Statement'],
    ['transactions', 'Transactions'],
    ['categories', 'Categories & Rules'],
    ['reports', 'Monthly Reports'],
    ['settings', 'Settings']
  ];
  for (const [view, title] of tabs) {
    await navTo(t, view);
    assertEq(await page.evaluate(() => window.location.hash), '#/' + view, view + ': hash updated');
    assertEq((await page.locator('.topbar-title h1').innerText()).trim(), title, view + ': topbar title');
  }

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  await page.reload({ waitUntil: 'load' });
  await waitGrid(page, 'transactions', 25);
  assertEq(await page.evaluate(() => window.location.hash), '#/transactions', 'refresh keeps transactions hash');
  assertEq((await page.locator('.topbar-title h1').innerText()).trim(), 'Transactions', 'refresh keeps transactions view');
  assertEq((await getState(page)).statements.length, 3, 'state reloaded from MySQL');

  await page.goto(t.baseUrl + '/#/reports', { waitUntil: 'load' });
  await waitState(page, () => window.FinLens.react && window.FinLens.react.getState && window.FinLens.react.getState() && !!document.querySelector('[data-testid="reports-kpis"]'));
  assertEq(await page.evaluate(() => window.location.hash), '#/reports', 'deep link reports');
  assertEq((await page.locator('.topbar-title h1').innerText()).trim(), 'Monthly Reports', 'deep link title');
  assertEq(await page.locator('[data-testid="view-root"]').getByText('Add a second month to unlock comparisons.').count(), 1, 'single-month reports hint shown only once');

  await page.goto(t.baseUrl + '/#/not-a-view', { waitUntil: 'load' });
  await waitDashboardReady(page);
  assertEq(await page.evaluate(() => window.location.hash), '#/dashboard', 'invalid hash normalized to dashboard');
  assertEq((await page.locator('.topbar-title h1').innerText()).trim(), 'Dashboard', 'invalid hash shows dashboard');

  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="dropzone"]');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="dropzone"]');
  assertEq(await page.evaluate(() => window.location.hash), '#/upload', 'upload refresh keeps hash');
  assertEq(await page.locator('[data-testid="preview-actions"]').count(), 0, 'upload refresh resets to clean landing');

  await page.evaluate(() => { window.location.hash = '#/transactions'; });
  await waitGrid(page, 'transactions', 25);
  await page.evaluate(() => { window.location.hash = '#/settings'; });
  await page.waitForSelector('.settings-grid');
  await page.goBack();
  await waitGrid(page, 'transactions', 25);
  assertEq(await page.evaluate(() => window.location.hash), '#/transactions', 'back returns to transactions hash');
  assertEq((await page.locator('.topbar-title h1').innerText()).trim(), 'Transactions', 'back updates view');
  await page.goForward();
  await page.waitForSelector('.settings-grid');
  assertEq(await page.evaluate(() => window.location.hash), '#/settings', 'forward returns to settings hash');
  assertEq((await page.locator('.topbar-title h1').innerText()).trim(), 'Settings', 'forward updates view');
});
