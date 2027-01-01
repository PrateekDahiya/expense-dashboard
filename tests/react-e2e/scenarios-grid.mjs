/* React E2E scenarios R08, R23, R24: AG Grid behavior, simplified names, multi-select + grid */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import {
  test, openApp, loadSample, waitDashboardReady, waitGrid, getState, waitState, navTo,
  gridInfo, setGridFilter, closeFilterPopup, openMonthFilter, closeMonthFilter, closeModal,
  waitModal, waitModalClosed, exportOnce, saveDownload, ROOT, centerRow, actionButton, clickMonthOption,
  assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater
} from './harness.mjs';

const require = createRequire(import.meta.url);

async function headerFilterFill(page, tableId, colId, value) {
  await page.click('.ag-header-cell[col-id="' + colId + '"] .ag-header-cell-filter-button');
  await page.waitForSelector('.ag-popup .ag-filter', { timeout: 4000 });
  const input = page.locator('.ag-popup .ag-filter input[placeholder="Filter..."]').first();
  await input.fill(value);
  await input.press('Enter');
  await page.waitForTimeout(350);
  await closeFilterPopup(page);
}

async function clearMainFilters(page, tableId) {
  for (let i = 0; i < 5; i++) {
    if (!(await page.locator('[data-testid="tx-clear-' + tableId + '"]').count())) break;
    await page.click('[data-testid="tx-clear-' + tableId + '"]');
    await page.waitForTimeout(120);
  }
}

/* ----- R08 ----- */
test('R08', 'AG Grid: sorting, column filters, number filter, pagination/page size, combined main filters, empty state, pending styling', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);

  let info = await gridInfo(page, 'transactions');
  assertEq(info.displayed, 28, 'grid has 28 rows');
  assertEq(info.pageSize, 25, 'default page size 25');
  assertEq(info.pages, 2, '2 pages');
  assertEq(info.page, 0, 'page 1');
  assertGreater(await page.locator('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row').count(), 0, 'page 1 rows rendered');
  const pager1 = await page.locator('.ag-paging-panel').innerText();
  assertIncludes(pager1, '1 to 25 of 28', 'pager shows 1 to 25 of 28');
  assertIncludes(pager1, 'Page 1 of 2', 'pager shows page 1 of 2');
  assertIncludes(await page.locator('[data-testid="tx-meta-transactions"]').innerText(), '28', 'tx meta total 28');
  assertEq(await page.locator('[data-testid="tx-meta-transactions"] strong').first().innerText(), '28', 'tx meta visible 28');
  assertEq(await page.locator('.ag-center-cols-container .ag-row.row-pending').count(), 2, 'two needs-review rows styled');
  assertEq(await page.locator('.ag-center-cols-container .ag-row.row-uncat').count(), 1, 'one uncategorized row styled');
  const gridTextLayout = await page.evaluate(() => {
    const suggestions = Array.from(document.querySelectorAll('[data-testid="transactions-grid"] .cell-cat .small'));
    const orig = document.querySelector('[data-testid="transactions-grid"] .cell-orig');
    return {
      suggestionOverflow: suggestions.some((el) => el.scrollWidth > el.clientWidth + 1),
      origHeight: orig ? orig.getBoundingClientRect().height : 0
    };
  });
  assert(!gridTextLayout.suggestionOverflow, 'category suggestion text is not clipped horizontally');
  assert(gridTextLayout.origHeight >= 22, `Original button hit area is at least 22px high (got ${gridTextLayout.origHeight})`);

  // Pagination via UI next/previous
  await page.click('.ag-paging-button[aria-label="Next Page"]');
  await page.waitForFunction(() => {
    const p = document.querySelector('.ag-paging-panel');
    return p && /26 to 28 of 28/.test(p.textContent) && /Page 2 of 2/.test(p.textContent);
  }, null, { timeout: 4000 });
  assertGreater(await page.locator('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row').count(), 0, 'page 2 rows rendered');
  assertEq((await gridInfo(page, 'transactions')).page, 1, 'API page 2');
  await page.click('.ag-paging-button[aria-label="Previous Page"]');
  await page.waitForFunction(() => {
    const p = document.querySelector('.ag-paging-panel');
    return p && /1 to 25 of 28/.test(p.textContent);
  }, null, { timeout: 4000 });

  // Page size selector UI (25 -> 10)
  await page.click('.ag-paging-page-size .ag-picker-field-wrapper');
  await page.waitForSelector('.ag-select-list-item');
  await page.locator('.ag-select-list-item').first().click();
  await page.waitForFunction(() => {
    const p = document.querySelector('.ag-paging-panel');
    return p && /1 to 10 of 28/.test(p.textContent) && /Page 1 of 3/.test(p.textContent);
  }, null, { timeout: 4000 });
  assertEq((await gridInfo(page, 'transactions')).pageSize, 10, 'page size changed to 10');
  assertGreater(await page.locator('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row').count(), 0, 'rows rendered at page size 10');

  // Column sorting via header click: Debit asc then desc
  const debitHeader = page.locator('.ag-header-cell[col-id="debit"]');
  await debitHeader.locator('.ag-header-cell-text').click();
  await page.waitForFunction(() => document.querySelector('.ag-header-cell[col-id="debit"]').getAttribute('aria-sort') === 'ascending', null, { timeout: 4000 });
  info = await gridInfo(page, 'transactions');
  assert(info.sort.some((s) => s.colId === 'debit' && s.sort === 'asc'), 'debit sort asc in column state');
  await debitHeader.locator('.ag-header-cell-text').click();
  await page.waitForFunction(() => document.querySelector('.ag-header-cell[col-id="debit"]').getAttribute('aria-sort') === 'descending', null, { timeout: 4000 });
  info = await gridInfo(page, 'transactions');
  assert(info.sort.some((s) => s.colId === 'debit' && s.sort === 'desc'), 'debit sort desc in column state');
  const nonNullDebits = info.rows.map((r) => r.debit).filter((v) => v !== null && v !== undefined);
  for (let i = 1; i < nonNullDebits.length; i++) assert(nonNullDebits[i - 1] >= nonNullDebits[i], 'debits sorted descending');
  assertEq(info.rows[0].debit, 18000, 'top debit row is rent 18000');

  // Column text filter via AG Grid header filter UI: Description contains Zomato
  await headerFilterFill(page, 'transactions', 'description', 'Zomato');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 1, null, { timeout: 5000 });
  info = await gridInfo(page, 'transactions');
  assertEq(info.rows[0].simplified, 'Zomato', 'description column filter finds simplified Zomato');
  assertIncludes(await page.locator('[data-testid="transactions-grid"]').innerText(), 'Zomato', 'Zomato rendered');
  assertIncludes(await page.locator('.ag-paging-panel').innerText(), '1 to 1 of 1', 'pager reflects column filter');
  assertIncludes(await page.locator('[data-testid="tx-meta-transactions"]').innerText(), '1', 'tx meta reflects column filter');
  await page.fill('[data-testid="tx-search-transactions"]', 'ABC');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 0, null, { timeout: 4000 });
  await page.waitForSelector('[data-testid="transactions-grid-empty"]', { timeout: 4000 });
  assertIncludes(await page.locator('[data-testid="transactions-grid"]').innerText(), 'No transactions match.', 'empty overlay shown');
  await clearMainFilters(page, 'transactions');
  await setGridFilter(page, 'transactions', null);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 28, null, { timeout: 5000 });

  // Number filter via AG Grid filter model: debit > 2500
  await setGridFilter(page, 'transactions', { debit: { filterType: 'number', type: 'greaterThan', filter: 2500 } });
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 4, null, { timeout: 5000 });
  info = await gridInfo(page, 'transactions');
  assert(info.rows.every((r) => r.debit > 2500), 'number filter keeps only debit > 2500');
  await setGridFilter(page, 'transactions', null);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 28, null, { timeout: 5000 });

  // Main filters above grid
  await page.selectOption('[data-testid="tx-category-transactions"]', '__pending__');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 3, null, { timeout: 4000 });
  info = await gridInfo(page, 'transactions');
  assert(info.rows.every((r) => r.pending), 'pending category filter only pending rows');
  await clearMainFilters(page, 'transactions');

  await page.click('[data-testid="tx-direction-transactions-credit"]');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 6, null, { timeout: 4000 });
  assert((await gridInfo(page, 'transactions')).rows.every((r) => r.credit > 0), 'credit direction filter');
  await clearMainFilters(page, 'transactions');

  await page.selectOption('[data-testid="tx-status-transactions"]', 'needs_review');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 2, null, { timeout: 4000 });
  assert((await gridInfo(page, 'transactions')).rows.every((r) => r.pending), 'needs_review status filter pending rows');
  await clearMainFilters(page, 'transactions');

  await page.fill('[data-testid="tx-from-transactions"]', '2025-12-27');
  await page.fill('[data-testid="tx-to-transactions"]', '2025-12-29');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 3, null, { timeout: 4000 });
  const dateRows = (await gridInfo(page, 'transactions')).rows;
  assert(dateRows.every((r) => r.date >= '2025-12-27' && r.date <= '2025-12-29'), 'date range filter');
  await clearMainFilters(page, 'transactions');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 28, null, { timeout: 4000 });
  assertEq(await page.locator('.filter-chip').count(), 0, 'no chips after clear');
  const totalsText = await page.locator('[data-testid="tx-totals-transactions"]').innerText();
  assertIncludes(totalsText, 'Debits', 'filtered totals show debits');
  assertIncludes(totalsText, 'Credits', 'filtered totals show credits');
  assertIncludes(totalsText, 'Net', 'filtered totals show net');
  assertIncludes(totalsText, '₹45,045.00', 'filtered totals debit amount');
  assertIncludes(totalsText, '₹97,889.00', 'filtered totals credit amount');
  assertIncludes(totalsText, '+₹52,844.00', 'filtered totals net amount');
  assert(await page.locator('[data-testid="tx-density-transactions"]').isVisible(), 'density toggle visible in toolbar');
  assertEq(await page.locator('[data-testid="tx-density-transactions"]').getAttribute('aria-pressed'), 'false', 'comfortable density default');
  const comfortableRowHeight = await page.evaluate(() => {
    const row = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row');
    return row ? row.getBoundingClientRect().height : 0;
  });
  assert(Math.abs(comfortableRowHeight - 64) <= 2, `default row height is 64 (got ${comfortableRowHeight})`);
  await page.click('[data-testid="tx-density-transactions"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="transactions-grid"]').classList.contains('density-compact'), null, { timeout: 4000 });
  await page.waitForFunction(() => {
    const row = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row');
    return !!(row && Math.abs(row.getBoundingClientRect().height - 54) <= 2);
  }, null, { timeout: 4000 });
  assertEq(await page.locator('[data-testid="tx-density-transactions"]').getAttribute('aria-pressed'), 'true', 'compact density pressed');
  assertEq(await page.evaluate(() => window.FinLens.react.getState().settings.gridDensity), undefined, 'density is session-only and not persisted in state');
  await page.click('[data-testid="tx-density-transactions"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="transactions-grid"]').classList.contains('density-compact'), null, { timeout: 4000 });
  await t.screenshot('r08-grid.png');
});

/* ----- R23 ----- */
test('R23', 'Simplified names in UI, original narration modal, search/filter by raw, state immutable, CSV/Excel both columns', async (t) => {
  const page = t.page;
  await loadSample(t);
  const st0 = await getState(page);
  const rawZomato = st0.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024').description;
  assertEq(rawZomato, 'UPI/DR/412021/ZOMATO', 'stored description is original');

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  const row = centerRow(page, 'transactions', 'txn_sample_2025_12_024');
  await row.scrollIntoViewIfNeeded();
  assertIncludes(await row.locator('[col-id="description"]').innerText(), 'Zomato', 'grid shows simplified Zomato');
  assertTextIncludes(await row.locator('[col-id="description"]').innerText(), 'UPI', 'grid shows channel');
  await row.locator('.cell-orig').click();
  await waitModal(page, 'narration-modal');
  assertEq((await page.locator('.modal h2').innerText()).trim(), 'Original narration', 'narration modal title');
  assertEq((await page.locator('[data-testid="original-narration"]').innerText()).trim(), rawZomato, 'exact original narration shown');
  assertIncludes(await page.locator('.modal').innerText(), 'Zomato', 'modal also shows simplified title');
  await closeModal(page);

  // Main search finds original raw reference/description
  await page.fill('[data-testid="tx-search-transactions"]', '412021');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 1, null, { timeout: 4000 });
  let info = await gridInfo(page, 'transactions');
  assertEq(info.rows[0].id, 'txn_sample_2025_12_024', 'search by raw reference finds Zomato');
  assertEq(info.rows[0].simplified, 'Zomato', 'matching row simplified');
  await clearMainFilters(page, 'transactions');

  // AG Grid column filter matches original narration
  await headerFilterFill(page, 'transactions', 'description', '412021');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 1, null, { timeout: 4000 });
  assertEq((await gridInfo(page, 'transactions')).rows[0].simplified, 'Zomato', 'column filter matches raw reference');
  await setGridFilter(page, 'transactions', null);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 28, null, { timeout: 4000 });

  // Pending original viewer + recent simplified names
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  const pendingText = await page.locator('[data-testid="pending-panel"]').innerText();
  assertIncludes(pendingText, 'Rahul Sharma', 'pending simplified');
  assertNotIncludes(pendingText, 'UPI/DR/412015/RAHUL SHARMA/HDFC/PAYMENT', 'pending does not show raw narration inline');
  await page.click('[data-testid="pending-original-txn_sample_2025_12_016"]');
  await waitModal(page, 'narration-modal');
  assertEq((await page.locator('[data-testid="original-narration"]').innerText()).trim(), 'UPI/DR/412015/RAHUL SHARMA/HDFC/PAYMENT', 'pending original narration exact');
  await closeModal(page);
  const recentText = await page.locator('[data-testid="recent-card"]').innerText();
  assertIncludes(recentText, 'Cult Fit', 'recent simplified Cult Fit');
  assertIncludes(recentText, 'Freelance Project Payment', 'recent simplified freelance');
  assertNotIncludes(recentText, 'UPI/DR/412021/ZOMATO', 'recent raw narration hidden inline');

  // State description remains original after all reads
  const st1 = await getState(page);
  assertEq(st1.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024').description, rawZomato, 'state description immutable');

  // CSV export: original + Simplified Name + Channel columns
  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  const csvDl = await exportOnce(page, () => page.click('[data-testid="transactions-export-csv"]'));
  assertEq(csvDl.suggestedFilename(), 'FinLens_Transactions_2025-12.csv', 'CSV filename');
  const csvAbs = await saveDownload(csvDl, 'r23-transactions-2025-12.csv');
  const csvText = fs.readFileSync(csvAbs, 'utf8').replace(/^\uFEFF/, '');
  const header = csvText.split(/\r?\n/)[0];
  assertEq(header, 'Date,Description,Simplified Name,Channel,Debit (INR),Credit (INR),Category,Suggested Category,Balance (INR),Reference,Status,Category Source,Statement,Month,Sample Data', 'CSV header with simplified columns');
  const zLine = csvText.split(/\r?\n/).find((l) => l.includes('UPI/DR/412021/ZOMATO'));
  assert(zLine, 'CSV contains original Zomato narration');
  assertIncludes(zLine, 'Zomato', 'CSV contains simplified name');
  assertIncludes(zLine, ',UPI,', 'CSV contains channel');
  assertEq(csvText.split(/\r?\n/).filter((l) => l.trim().length > 0).length, 29, 'CSV 1 header + 28 rows');

  const xlsxDl = await exportOnce(page, () => page.click('[data-testid="transactions-export-xlsx"]'));
  assertEq(xlsxDl.suggestedFilename(), 'FinLens_Transactions_2025-12.xlsx', 'Excel filename');
  const xlsxAbs = await saveDownload(xlsxDl, 'r23-transactions-2025-12.xlsx');
  const XLSX = require('xlsx');
  const wb = XLSX.read(fs.readFileSync(xlsxAbs), { type: 'buffer' });
  assert(wb.SheetNames.includes('Transactions'), 'Excel Transactions sheet');
  const rows = XLSX.utils.sheet_to_json(wb.Sheets['Transactions'], { header: 1, raw: false, defval: '' });
  const xHeader = rows[0];
  const idxDesc = xHeader.indexOf('Description');
  const idxSimple = xHeader.indexOf('Simplified Name');
  const idxChannel = xHeader.indexOf('Channel');
  assert(idxDesc >= 0 && idxSimple >= 0 && idxChannel >= 0, 'Excel has Description, Simplified Name, Channel columns');
  assertEq(idxSimple, idxDesc + 1, 'Simplified Name immediately after Description');
  assertEq(idxChannel, idxDesc + 2, 'Channel immediately after Simplified Name');
  const xRow = rows.slice(1).find((r) => String(r[idxDesc]).includes('UPI/DR/412021/ZOMATO'));
  assert(xRow, 'Excel contains original Zomato row');
  assertEq(String(xRow[idxSimple]), 'Zomato', 'Excel Simplified Name');
  assertEq(String(xRow[idxChannel]), 'UPI', 'Excel Channel');
});

/* ----- R24 ----- */
test('R24', 'Multi-select + AG Grid combined: filter/sort, edit persists, pending across selection, reload, PDF chooser', async (t) => {
  const page = t.page;
  await loadSample(t);
  await clickMonthOption(page, '2025-11');
  await closeMonthFilter(page);

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  const subtitle = await page.locator('[data-testid="transactions-subtitle"]').innerText();
  assertIncludes(subtitle, '2 months', 'subtitle 2 months');
  assertIncludes(subtitle, '54 transactions', 'subtitle 54 transactions');
  assertIncludes(subtitle, '3 pending', 'subtitle 3 pending');
  let info = await gridInfo(page, 'transactions');
  assertEq(info.displayed, 54, 'grid shows 54 combined transactions');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '3', 'pending badge across selection');

  const debitHeader = page.locator('.ag-header-cell[col-id="debit"]');
  await debitHeader.locator('.ag-header-cell-text').click();
  await debitHeader.locator('.ag-header-cell-text').click();
  await page.waitForFunction(() => document.querySelector('.ag-header-cell[col-id="debit"]').getAttribute('aria-sort') === 'descending', null, { timeout: 4000 });

  await page.fill('[data-testid="tx-search-transactions"]', 'zomato');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 2, null, { timeout: 4000 });
  info = await gridInfo(page, 'transactions');
  assertEq(info.rows.length, 2, 'two Zomato rows across Nov+Dec');
  assert(info.rows.every((r) => r.simplified === 'Zomato'), 'both rows simplified Zomato');
  assertEq(info.rows.map((r) => r.date).join(','), '2025-12-25,2025-11-25', 'sorted debit desc gives Dec then Nov Zomato');

  await headerFilterFill(page, 'transactions', 'description', '412021');
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 1, null, { timeout: 4000 });
  info = await gridInfo(page, 'transactions');
  assertEq(info.rows[0].id, 'txn_sample_2025_12_024', 'combined main + column filter yields Dec Zomato');
  assertEq(info.sort[0].colId, 'debit', 'sort preserved under filters');

  await centerRow(page, 'transactions', 'txn_sample_2025_12_024').scrollIntoViewIfNeeded();
  await actionButton(page, 'transactions', 'txn_sample_2025_12_024').click();
  await waitModal(page, 'edit-category-modal');
  await page.click('[data-testid="quick-family"]');
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_024"]');
    return el && /Family/i.test(el.textContent) && /Confirmed/i.test(el.textContent);
  }, null, { timeout: 5000 });
  assertEq((await gridInfo(page, 'transactions')).displayed, 1, 'grid filter retained after edit');
  await clearMainFilters(page, 'transactions');
  await setGridFilter(page, 'transactions', null);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 54, null, { timeout: 5000 });

  await page.reload({ waitUntil: 'load' });
  await waitGrid(page, 'transactions', 25);
  assertEq(JSON.stringify((await getState(page)).settings.selectedMonths), JSON.stringify(['2025-12', '2025-11']), 'selection persists after reload');
  assertIncludes(await page.locator('[data-testid="transactions-subtitle"]').innerText(), '54 transactions', 'combined count persists');
  assertEq((await getState(page)).statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024').categoryId, 'family', 'edited category persists in combined view');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '3', 'pending count persists');

  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  assertEq((await page.locator('[data-testid="dash-month-title"]').innerText()).trim(), 'Nov 2025 – Dec 2025', 'dashboard combined title');
  const pdfBtn = page.locator('[data-testid="download-pdf"]');
  assert(!(await pdfBtn.isDisabled()), 'multi-month PDF button enabled');
  await pdfBtn.click();
  await waitModal(page, 'pdf-chooser');
  assertEq((await page.locator('.modal h2').innerText()).trim(), 'Choose a month for the PDF', 'PDF chooser title');
  assert(await page.locator('[data-testid="pdf-month-2025-12"]').isDisabled(), 'pending Dec PDF disabled in chooser');
  assert(!(await page.locator('[data-testid="pdf-month-2025-11"]').isDisabled()), 'Nov PDF enabled in chooser');
  assert(await page.locator('[data-testid="pdf-ready-all"]').isVisible(), 'Download ready months button visible in mixed pending chooser');
  assertEq(await page.locator('.modal').getByText('3 to confirm').count(), 1, 'chooser shows pending count');
  await closeModal(page);
});
