/* React E2E scenarios R01–R07: onboarding, dashboard, charts, pending edits, custom categories, rules */
import {
  test, openApp, loadSample, assertStats, assertReconciled, chartCount, waitDashboardReady, waitGrid, clickChart, chartTooltipLines,
  waitModal, modalTitle, closeModal, waitModalClosed, getState, waitState, navTo, centerRow, actionButton,
  DEC_STATS, OCT_STATS,
  assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater
} from './harness.mjs';

async function pendingIds(page) {
  return page.evaluate(() => {
    const s = window.FinLens.react.getState();
    const sum = window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths);
    return sum.pending.all.map((t) => t.id);
  });
}

/* ----- R01 ----- */
test('R01', 'First load: onboarding, load sample, populated React dashboard, charts, pending panel, no desktop hamburger', async (t) => {
  const page = t.page;
  await openApp(t);
  assert(await page.locator('[data-testid="onboarding"]').isVisible(), 'onboarding visible');
  assert(await page.locator('[data-testid="onboard-sample"]').isVisible(), 'sample button visible');
  assert(await page.locator('[data-testid="onboard-upload"]').isVisible(), 'upload button visible');
  assertEq(await page.locator('.stat-grid').count(), 0, 'onboarding: no stat grid');
  assertEq(await page.locator('.chart-grid .chart-card').count(), 0, 'onboarding: no charts');
  assert(!(await page.locator('[data-testid="month-filter-btn"]').count()), 'onboarding: no month filter');
  assertIncludes(await page.locator('[data-testid="view-root"]').innerText(), 'See your month at a glance.', 'onboarding headline');
  assert(!(await page.locator('[data-testid="menu-toggle"]').isVisible()), 'desktop: hamburger hidden');
  assert(!(await page.locator('[data-testid="sidebar-close"]').isVisible()), 'desktop: drawer close hidden');

  await page.click('[data-testid="onboard-sample"]');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await t.screenshot('r01-dashboard-light.png');

  const stats = await page.locator('.stat-grid .stat-card').count();
  assertEq(stats, 8, 'dashboard: 8 stat cards');
  assertEq(await page.locator('.chart-grid canvas').count(), 5, 'dashboard: 5 chart canvases');
  assertEq(await chartCount(page), 5, 'dashboard: 5 Chart.js instances');
  const axisTickLabels = await page.evaluate(() => {
    const chart = Chart.getChart(document.querySelector('[data-testid="chart-income-expense"]'));
    return (chart.scales.y.ticks || []).map((tick) => String(tick.label || ''));
  });
  assert(axisTickLabels.includes('₹10k') && axisTickLabels.includes('₹90k'), `chart axis uses k for thousands (got ${JSON.stringify(axisTickLabels)})`);
  assert(!axisTickLabels.some((l) => l.endsWith('Cr')), `₹94k-scale chart axis does not show Cr (got ${JSON.stringify(axisTickLabels)})`);
  assert(axisTickLabels.filter((l) => l.endsWith('L')).every((l) => l === '₹1L'), `L only appears at the ₹1L tick, not on smaller values (got ${JSON.stringify(axisTickLabels)})`);
  assertEq(await page.locator('.pending-item').count(), 3, 'dashboard: 3 pending items');
  await assertReconciled(page, null, 'dashboard');
  await page.locator('[data-testid="stat-opening"]').hover();
  await page.waitForTimeout(250);
  assert(await page.locator('[data-testid="stat-opening"]').evaluate((el) => getComputedStyle(el).transform !== 'none'), 'stat cards have a visible hover lift effect');
  assertIncludes(await page.locator('[data-testid="ready-chip"]').innerText(), '3 to confirm', 'dashboard: ready chip');
  assertEq((await page.locator('[data-testid="dash-month-title"]').innerText()).trim(), 'December 2025', 'dashboard month title');
  assertEq((await page.locator('[data-testid="month-filter-btn"] .month-trigger-label').innerText()).trim(), 'December 2025', 'month trigger label');
  assertIncludes(await page.locator('.hero-meta').innerText(), 'Sample data', 'sample badge in hero');
  assertIncludes(await page.locator('.hero-meta').innerText(), 'HDFC Bank', 'account chip in hero');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '3', 'nav pending badge');
  assertEq((await page.locator('[data-testid="transactions-subtitle"]').count()), 0, 'dashboard has no transactions subtitle');

  const tickInfo = await page.evaluate(() => {
    const chart = Chart.getChart(document.querySelector('[data-testid="chart-category"]'));
    return { autoSkip: chart.options.scales.y.ticks.autoSkip, tickCount: chart.scales.y.ticks.length, labelCount: chart.data.labels.length };
  });
  assertEq(tickInfo.autoSkip, false, 'category chart y ticks autoSkip');
  assertEq(tickInfo.tickCount, tickInfo.labelCount, 'one y tick per category');

  const history = await page.evaluate(() => {
    const api = window.FinLens.grids['dashboard-history'];
    return { displayed: api.getDisplayedRowCount(), pageSize: api.paginationGetPageSize(), pages: api.paginationGetTotalPages(), rowsOnPage: document.querySelectorAll('[data-testid="dashboard-history-grid"] .ag-center-cols-container .ag-row').length };
  });
  assertEq(history.displayed, 28, 'history grid 28 rows');
  assertEq(history.pageSize, 10, 'history page size 10');
  assertEq(history.pages, 3, 'history 3 pages');
  assertEq(history.rowsOnPage, 10, 'history page 1 has 10 DOM rows');
});

/* ----- R02 ----- */
test('R02', 'December 2025 reconciliation, stat values, pending panel and sample flags', async (t) => {
  const page = t.page;
  await loadSample(t);
  await assertStats(page, DEC_STATS, 'Dec 2025');
  await assertReconciled(page, 'Opening ₹1,56,256.00 + Credits ₹97,889.00 − Debits ₹45,045.00 = ₹2,09,100.00', 'Dec 2025');
  assertEq(await page.locator('[data-testid="recon-diff"]').count(), 0, 'no mismatch difference when reconciled');
  const strip = await page.locator('[data-testid="stat-strip"]').innerText();
  assertIncludes(strip, 'Net spending', 'net spending label');
  assertIncludes(strip, '+₹42,696.00', 'net spending value');
  assertNotIncludes(strip, 'Own-account transfers', 'no own-account transfers in December');

  assertIncludes(await page.locator('[data-testid="spotlight-rent"]').innerText(), '₹18,000.00', 'rent total');
  assertIncludes(await page.locator('[data-testid="spotlight-tiffin"]').innerText(), '₹3,000.00', 'tiffin total');
  const breakdown = await page.locator('[data-testid="other-expenses-card"]').innerText();
  assertIncludes(breakdown, '₹24,045.00', 'other expenses total');
  assertIncludes(breakdown, '13 categories', 'other expense categories');
  assertNotIncludes(breakdown, 'Rent\n', 'breakdown excludes Rent row');

  const pending = await page.locator('[data-testid="pending-panel"]').innerText();
  assertTextIncludes(pending, 'Personal transfers · 2', 'pending personal count');
  assertTextIncludes(pending, 'Uncategorized · 1', 'pending uncategorized count');
  assertIncludes(pending, 'Rahul Sharma', 'pending simplified RAHUL');
  assertIncludes(pending, 'Priya Nair', 'pending simplified PRIYA');
  assertIncludes(pending, 'ABC Local Store', 'pending simplified POS');
  assertIncludes(pending, '-₹1,500.00', 'pending RAHUL amount');
  assertIncludes(pending, '+₹1,200.00', 'pending PRIYA amount');
  assertTextIncludes(pending, 'Suggested: Personal Transfers', 'pending suggestion');
  assertTextIncludes(pending, 'No suggestion', 'pending no suggestion');
  assertEq(await page.locator('.recent-card .mini-txn').count(), 6, 'recent transactions 6');
  assertIncludes(await page.locator('.recent-card').innerText(), 'Cult Fit', 'recent simplified name');

  const categoryTip = await chartTooltipLines(page, 'chart-category', 0);
  assert(categoryTip && categoryTip.some((l) => l.includes('Rent') && l.includes('₹18,000.00') && l.includes('(1 txn)')), `category-wise expense tooltip uses amount, not bar index (got ${JSON.stringify(categoryTip)})`);

  const catChartInfo = await page.evaluate(() => {
    const chart = Chart.getChart(document.querySelector('[data-testid="chart-category"]'));
    const s = window.FinLens.react.getState();
    const summary = window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths);
    return { labels: (chart.data.labels || []).slice(), fullCount: (summary.expenseDistribution || []).length };
  });
  assert(catChartInfo.fullCount > 8, `sample has more than 8 expense categories (got ${catChartInfo.fullCount})`);
  assertEq(catChartInfo.labels.length, 9, 'category chart defaults to top 8 + Other');
  assertEq(catChartInfo.labels[0], 'Rent', 'category chart default first label Rent');
  assertEq(catChartInfo.labels[8], 'Other', 'category chart default last label Other');
  await page.click('[data-testid="category-show-all"]');
  await page.waitForFunction((n) => {
    const c = Chart.getChart(document.querySelector('[data-testid="chart-category"]'));
    return !!(c && c.data.labels && c.data.labels.length === n);
  }, catChartInfo.fullCount, { timeout: 4000 });
  const allLabels = await page.evaluate(() => Chart.getChart(document.querySelector('[data-testid="chart-category"]')).data.labels.slice());
  assert(!allLabels.includes('Other'), 'show all restores full category list without Other');
  assertEq(await page.locator('[data-testid="category-show-all"]').getAttribute('aria-pressed'), 'true', 'show all toggle pressed');
  await page.click('[data-testid="category-show-all"]');
  await page.waitForFunction(() => {
    const c = Chart.getChart(document.querySelector('[data-testid="chart-category"]'));
    return !!(c && c.data.labels && c.data.labels.length === 9 && c.data.labels[8] === 'Other');
  }, null, { timeout: 4000 });

  const breakdownBars = await page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="other-expenses-card"] .breakdown-row')).map((row) => {
    const bar = row.querySelector('.breakdown-bar').getBoundingClientRect();
    const fill = row.querySelector('.breakdown-bar-fill').getBoundingClientRect();
    const pct = parseFloat((row.querySelector('.breakdown-pct') || {}).textContent || '0');
    return { barW: bar.width, fillW: fill.width, pct };
  }));
  assert(breakdownBars.length > 0, 'Other Expenses breakdown rows present');
  assert(breakdownBars.every((b) => b.barW > 0 && b.fillW > 0), `every Other Expenses progress line is filled (${JSON.stringify(breakdownBars.slice(0, 4))})`);
  assert(breakdownBars.every((b) => Math.abs((b.fillW / b.barW) * 100 - Math.max(2, Math.min(100, b.pct))) <= 2), `progress line widths match displayed percentages (${JSON.stringify(breakdownBars.slice(0, 4))})`);

  const layoutInfo = await page.evaluate(() => {
    const breakdown = document.querySelector('.breakdown-layout').getBoundingClientRect();
    const recent = document.querySelector('[data-testid="recent-card"]').getBoundingClientRect();
    const historyHead = Array.from(document.querySelectorAll('.section-head')).find((el) => /Complete Transaction History/.test(el.textContent || ''));
    const headRect = historyHead ? historyHead.getBoundingClientRect() : null;
    return { breakdownTop: breakdown.top, breakdownBottom: breakdown.bottom, recentTop: recent.top, recentHeight: recent.height, historyTop: headRect ? headRect.top : null };
  });
  assert(layoutInfo.recentHeight > 100, 'Recent Transactions card visible in balanced layout');
  assert(layoutInfo.recentTop > layoutInfo.breakdownTop && layoutInfo.recentTop < layoutInfo.breakdownBottom, 'Recent Transactions sits beside Other Expenses in balanced columns');
  assert(layoutInfo.historyTop !== null && layoutInfo.historyTop - layoutInfo.breakdownBottom >= 12, 'Balanced breakdown and Complete History are separated by a visible margin');
  assertIncludes(await page.locator('.income-card').innerText(), 'Only the Total Income group counts as income.', 'income note');

  const info = await page.evaluate(() => {
    const s = window.FinLens.react.getState();
    return {
      stmts: s.statements.length,
      sampleStmts: s.statements.every((st) => st.isSample === true),
      sampleTxns: s.statements.every((st) => st.transactions.every((tx) => tx.isSample === true)),
      months: s.settings.selectedMonths.slice(),
      active: s.settings.activeMonth
    };
  });
  assertEq(info.stmts, 3, '3 sample statements');
  assert(info.sampleStmts, 'sample statement flags');
  assert(info.sampleTxns, 'sample transaction flags');
  assertEq(JSON.stringify(info.months), JSON.stringify(['2025-12']), 'selected months default Dec');
  assertEq(info.active, '2025-12', 'active month Dec');

  const otherExpected = await page.evaluate(() => {
    const s = window.FinLens.react.getState();
    const summary = window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths);
    return summary.expenseDistribution.slice(8).reduce((n, b) => n + b.count, 0);
  });
  const otherLabels = await page.evaluate(() => Chart.getChart(document.querySelector('[data-testid="chart-category"]')).data.labels.slice());
  await clickChart(t, 'chart-category', 0, otherLabels.length - 1);
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'Other expenses', 'Other drill title');
  assertEq(await page.locator('[data-testid="drill-item"]').count(), otherExpected, 'Other drill lists all remaining category transactions');
  await page.click('[data-testid="drill-open-transactions"]');
  await waitState(page, () => window.location.hash === '#/transactions' && !!(window.FinLens.grids && window.FinLens.grids.transactions));
  await waitGrid(page, 'transactions', 1);
  await page.waitForFunction((n) => window.FinLens.grids.transactions.getDisplayedRowCount() === n, otherExpected, { timeout: 5000 });
  assertIncludes(await page.locator('.filter-chip').first().innerText(), 'Categories:', 'Other drill opens Transactions with remaining-category filter chip');
});

/* ----- R03 ----- */
test('R03', 'Chart drill-downs and cash-flow click select a single month; Open in Transactions applies filters', async (t) => {
  const page = t.page;
  await loadSample(t);

  let info = await clickChart(t, 'chart-income-expense', 0, 0);
  assertEq(info.labels[0], 'Income', 'income/expense labels');
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'Income transactions', 'income drill title');
  assertIncludes(await page.locator('[data-testid="drill-total"]').innerText(), '₹94,340.00', 'income drill total');
  assertEq(await page.locator('[data-testid="drill-item"]').count(), 3, 'income drill 3 items');
  await closeModal(page);

  await clickChart(t, 'chart-income-expense', 0, 1);
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'Expense transactions', 'expense drill title');
  assertEq(await page.locator('[data-testid="drill-item"]').count(), 22, 'expense drill 22 items');
  await closeModal(page);

  info = await clickChart(t, 'chart-expense-dist', 0, 0);
  assertEq(info.labels[0], 'Rent', 'expense distribution first slice Rent');
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'Rent', 'rent drill title');
  assertEq(await page.locator('[data-testid="drill-item"]').count(), 1, 'rent drill 1 item');
  await page.click('[data-testid="drill-open-transactions"]');
  await waitState(page, () => window.location.hash === '#/transactions' && !!window.FinLens.grids && !!window.FinLens.grids.transactions);
  await waitGrid(page, 'transactions', 1);
  await page.waitForFunction(() => window.FinLens.grids.transactions.getDisplayedRowCount() === 1, null, { timeout: 4000 });
  assertIncludes(await page.locator('.filter-chip').first().innerText(), 'Category: Rent', 'rent chip');
  assertIncludes(await page.locator('[data-testid="transactions-grid"]').innerText(), 'Rent', 'grid shows rent');
  assertEq(await page.locator('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row').count(), 1, 'drill filter shows one grid row');
  assertEq((await getState(page)).statements.length, 3, 'sample state retained');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);

  info = await clickChart(t, 'chart-category', 0, 0);
  assertEq(info.labels[0], 'Rent', 'category chart first label Rent');
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'Rent', 'category bar drill title');
  await closeModal(page);

  await clickChart(t, 'chart-debit-credit', 0, 0);
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'All debit transactions', 'debit drill title');
  assertIncludes(await page.locator('[data-testid="drill-total"]').innerText(), '₹45,045.00', 'debit drill total');
  await closeModal(page);

  await clickChart(t, 'chart-debit-credit', 0, 1);
  await waitModal(page, 'drill-modal');
  assertEq(await modalTitle(page), 'All credit transactions', 'credit drill title');
  assertIncludes(await page.locator('[data-testid="drill-total"]').innerText(), '₹97,889.00', 'credit drill total');
  await closeModal(page);

  assertEq(JSON.stringify((await getState(page)).settings.selectedMonths), JSON.stringify(['2025-12']), 'still Dec before line click');
  info = await clickChart(t, 'chart-cashflow', 0, 0);
  assertEq(info.labels[0], 'Oct 2025', 'cash-flow labels ascending');
  await page.waitForFunction(() => {
    const h = document.querySelector('[data-testid="dash-month-title"]');
    const trig = document.querySelector('[data-testid="month-filter-btn"] .month-trigger-label');
    return h && h.textContent.trim() === 'October 2025' && trig && trig.textContent.trim() === 'October 2025';
  }, null, { timeout: 6000 });
  await waitDashboardReady(page);
  assertEq(JSON.stringify((await getState(page)).settings.selectedMonths), JSON.stringify(['2025-10']), 'cash-flow click selected Oct');
  await assertStats(page, OCT_STATS, 'Oct after cash-flow click');
  assertIncludes(await page.locator('[data-testid="ready-chip"]').innerText(), 'Ready for report', 'Oct ready for report');
});

/* ----- R04 ----- */
test('R04', 'Resolve pending transfer with a remembered rule from dashboard; persists after reload and is listed', async (t) => {
  const page = t.page;
  await loadSample(t);
  const ids = await pendingIds(page);
  assertEq(ids.length, 3, 'three pending at start');
  const target = ids[0];

  await page.click('[data-testid="pending-categorize-' + target + '"]');
  await waitModal(page, 'edit-category-modal');
  await page.click('[data-testid="quick-personal-transfers"]');
  assertEq(await page.locator('[data-testid="quick-personal-transfers"]').getAttribute('aria-pressed'), 'true', 'quick pick active');
  await page.check('[data-testid="edit-remember"]');
  await page.waitForSelector('[data-testid="rule-builder"]');
  const pattern = await page.locator('[data-testid="edit-rule-pattern"]').inputValue();
  assert(pattern.trim().length > 0, 'rule pattern prefilled');
  assertIncludes(await page.locator('[data-testid="rule-preview"]').innerText(), 'Personal Transfers', 'rule preview target');
  assert(await page.locator('[data-testid="edit-rule-apply"]').isChecked(), 'apply to other pending checked by default');
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().rules.length === 1);
  await waitState(page, () => window.FinLens.react.getState().statements.reduce((n, s) => n + s.transactions.filter((t) => t.status !== 'categorized').length, 0) === 2);
  assertEq(await page.locator('.pending-item').count(), 2, 'pending items decremented to 2');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '2', 'nav badge 2');

  const st = await getState(page);
  const rule = st.rules[0];
  assertEq(rule.categoryId, 'personal-transfers', 'rule target category');
  assertEq(rule.pattern, pattern.trim(), 'rule pattern saved');
  assertEq(rule.direction, 'debit', 'rule direction debit');
  const txn = st.statements.flatMap((s) => s.transactions).find((x) => x.id === target);
  assertEq(txn.categoryId, 'personal-transfers', 'target categorized');
  assertEq(txn.categorySource, 'user', 'target source user');

  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  assertEq(await page.locator('.pending-item').count(), 2, 'pending count persists after reload');
  assertEq((await getState(page)).rules.length, 1, 'rule persists after reload');

  await navTo(t, 'categories');
  await page.waitForSelector('[data-testid="rules-table"]');
  const rowText = await page.locator('[data-testid="rule-row-' + rule.id + '"]').innerText();
  assertIncludes(rowText, pattern.trim(), 'rule listed in Categories');
  assertIncludes(rowText, 'Personal Transfers', 'rule target shown');
  await t.screenshot('r04-rule-listed.png');
});

/* ----- R05 ----- */
test('R05', 'Edit category from AG Grid rows and pending rows with quick picks; confirmed source and badges update', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);

  const rowRahul = centerRow(page, 'transactions', 'txn_sample_2025_12_016');
  await rowRahul.scrollIntoViewIfNeeded();
  await actionButton(page, 'transactions', 'txn_sample_2025_12_016').click();
  await waitModal(page, 'edit-category-modal');
  assertIncludes(await page.locator('.txn-context-title').innerText(), 'Rahul Sharma', 'edit modal simplified title');
  assertIncludes(await page.locator('.txn-context').innerText(), 'UPI/DR/412015/RAHUL SHARMA/HDFC/PAYMENT', 'edit modal original narration');
  await page.click('[data-testid="quick-personal-transfers"]');
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await waitState(page, () => {
    const t = window.FinLens.react.getState().statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_016');
    return t.categoryId === 'personal-transfers' && t.categorySource === 'user';
  });
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_016"]');
    return el && /Personal Transfers/i.test(el.textContent) && /Confirmed/i.test(el.textContent);
  }, null, { timeout: 5000 });
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '2', 'pending badge 2');

  const rowPriya = centerRow(page, 'transactions', 'txn_sample_2025_12_017');
  await rowPriya.scrollIntoViewIfNeeded();
  await actionButton(page, 'transactions', 'txn_sample_2025_12_017').click();
  await waitModal(page, 'edit-category-modal');
  await page.click('[data-testid="quick-personal-transfers-received"]');
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_017"]');
    return el && /Personal Transfers Received/i.test(el.textContent) && /Confirmed/i.test(el.textContent);
  }, null, { timeout: 5000 });
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '1', 'pending badge 1');

  const rowZomato = centerRow(page, 'transactions', 'txn_sample_2025_12_024');
  await rowZomato.scrollIntoViewIfNeeded();
  await actionButton(page, 'transactions', 'txn_sample_2025_12_024').click();
  await waitModal(page, 'edit-category-modal');
  await page.click('[data-testid="quick-family"]');
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_024"]');
    return el && /Family/i.test(el.textContent) && /Confirmed/i.test(el.textContent);
  }, null, { timeout: 5000 });
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '1', 'pending badge stays 1');

  const st = await getState(page);
  const z = st.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024');
  assertEq(z.description, 'UPI/DR/412021/ZOMATO', 'original description unchanged');
  assertEq(z.categorySource, 'user', 'Zomato source confirmed');
  await t.screenshot('r05-grid-edited.png');
});

/* ----- R06 ----- */
test('R06', 'Custom category add, assign in grid, rename/recolor, delete -> transaction pending again', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'categories');

  await page.fill('[data-testid="category-search"]', 'Groceries');
  assert(await page.locator('[data-testid="category-card-groceries"]').isVisible(), 'category search shows matching card');
  assertEq(await page.locator('[data-testid="category-card-rent"]').count(), 0, 'category search hides non-matching cards');
  await page.click('[data-testid="category-search-clear"]');
  assert(await page.locator('[data-testid="category-card-rent"]').isVisible(), 'clearing category search restores cards');

  await page.click('[data-testid="add-cat-top"]');
  await waitModal(page, 'category-modal');
  await page.fill('[data-testid="cat-name"]', 'Pet care');
  await page.click('[data-testid="cat-save"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().customCategories.length === 1);
  let st = await getState(page);
  const catId = st.customCategories[0].id;
  assertEq(st.customCategories[0].name, 'Pet care', 'custom category name');
  assertEq(st.customCategories[0].kind, 'expense', 'custom category kind');
  assert(await page.locator('[data-testid="category-card-' + catId + '"]').isVisible(), 'custom category card visible');

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  await centerRow(page, 'transactions', 'txn_sample_2025_12_024').scrollIntoViewIfNeeded();
  await actionButton(page, 'transactions', 'txn_sample_2025_12_024').click();
  await waitModal(page, 'edit-category-modal');
  await page.selectOption('[data-testid="edit-category-select"]', catId);
  await page.click('[data-testid="edit-save"]');
  await waitModalClosed(page);
  await page.waitForFunction((id) => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_024"]');
    return el && el.textContent.includes('Pet care') && /Confirmed/i.test(el.textContent);
  }, catId, { timeout: 5000 });
  st = await getState(page);
  assertEq(st.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024').categoryId, catId, 'transaction assigned custom category');

  await navTo(t, 'categories');
  await page.click('[data-testid="cat-edit-' + catId + '"]');
  await waitModal(page, 'category-modal');
  await page.fill('[data-testid="cat-name"]', 'Pet Care Plus');
  await page.click('[data-testid="cat-color-0f766e"]');
  await page.click('[data-testid="cat-save"]');
  await waitModalClosed(page);
  await waitState(page, () => {
    const c = window.FinLens.react.getState().customCategories[0];
    return c && c.name === 'Pet Care Plus';
  });
  st = await getState(page);
  assertEq(st.customCategories[0].name, 'Pet Care Plus', 'renamed custom category');
  assertEq(st.customCategories[0].color, '#0f766e', 'recolored custom category');

  await navTo(t, 'transactions');
  await waitGrid(page, 'transactions', 25);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="transactions-grid"] .ag-center-cols-container .ag-row[row-id="txn_sample_2025_12_024"]');
    return el && el.textContent.includes('Pet Care Plus');
  }, null, { timeout: 5000 });

  await navTo(t, 'categories');
  await page.click('[data-testid="cat-delete-' + catId + '"]');
  await waitModal(page, 'confirm-dialog');
  assertIncludes(await page.locator('.modal').innerText(), 'Pet Care Plus', 'delete confirm names category');
  await page.click('[data-testid="cat-delete-confirm"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().customCategories.length === 0);
  st = await getState(page);
  const tx = st.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_024');
  assertEq(tx.categoryId, null, 'deleted category cleared from transaction');
  assert(tx.status !== 'categorized' || !tx.categoryId, 'transaction pending again');
  assertEq(await page.locator('[data-testid="nav-pending-badge"]').innerText().then((v) => v.trim()), '4', 'pending badge increases to 4');
});

/* ----- R07 ----- */
test('R07', 'Saved rules: validation, add + apply now, toggle, edit, delete', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'categories');

  await page.click('[data-testid="add-rule-top"]');
  await waitModal(page, 'rule-modal');
  await page.click('[data-testid="rule-save"]');
  await page.waitForSelector('[data-testid="rule-error"]');
  assert((await page.locator('[data-testid="rule-error"]').innerText()).trim().length > 0, 'validation error shown');
  await page.fill('[data-testid="rule-pattern"]', 'ABC LOCAL STORE');
  await page.selectOption('[data-testid="rule-direction"]', 'debit');
  await page.selectOption('[data-testid="rule-category"]', 'other-expenses');
  assert(await page.locator('[data-testid="rule-apply-now"]').isChecked(), 'apply now checked by default');
  await page.click('[data-testid="rule-save"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().rules.length === 1);
  let st = await getState(page);
  const ruleId = st.rules[0].id;
  assertEq(st.rules[0].pattern, 'ABC LOCAL STORE', 'rule pattern');
  assertEq(st.rules[0].direction, 'debit', 'rule direction');
  assertEq(st.rules[0].categoryId, 'other-expenses', 'rule category');
  assertEq(st.rules[0].enabled, true, 'rule enabled');
  const abc = st.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_018');
  assertEq(abc.categoryId, 'other-expenses', 'apply now categorized pending POS');
  assertEq(abc.categorySource, 'rule', 'source rule');
  assertEq((await page.locator('[data-testid="nav-pending-badge"]').innerText()).trim(), '2', 'pending badge decremented');

  const toggle = page.locator('[data-testid="rule-toggle-' + ruleId + '"]');
  await toggle.click();
  await waitState(page, () => window.FinLens.react.getState().rules[0].enabled === false);
  assertEq(await toggle.getAttribute('aria-checked'), 'false', 'rule toggle off');
  await toggle.click();
  await waitState(page, () => window.FinLens.react.getState().rules[0].enabled === true);
  assertEq(await toggle.getAttribute('aria-checked'), 'true', 'rule toggle on');

  await page.click('[data-testid="rule-edit-' + ruleId + '"]');
  await waitModal(page, 'rule-modal');
  assertEq(await page.locator('[data-testid="rule-pattern"]').inputValue(), 'ABC LOCAL STORE', 'edit modal pattern prefilled');
  await page.fill('[data-testid="rule-pattern"]', 'ABC LOCAL');
  await page.click('[data-testid="rule-save"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().rules[0].pattern === 'ABC LOCAL');

  await page.click('[data-testid="rule-delete-' + ruleId + '"]');
  await waitModal(page, 'confirm-dialog');
  assertIncludes(await page.locator('.modal').innerText(), 'ABC LOCAL', 'delete dialog shows pattern');
  await page.click('[data-testid="rule-delete-confirm"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().rules.length === 0);
  st = await getState(page);
  assertEq(st.statements[2].transactions.find((x) => x.id === 'txn_sample_2025_12_018').categoryId, 'other-expenses', 'categorized transaction kept after rule delete');
  await t.screenshot('r07-categories.png');
});
