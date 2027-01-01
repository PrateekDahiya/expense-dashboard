/* FinLens E2E scenarios — E2E-01 .. E2E-08 (onboarding, dashboard, charts, pending, edit, categories, rules, filters) */
import {
  test, openApp, loadSample, assertStats, readStats, chartCount, waitDashboardReady, clickChart,
  waitModal, modalTitle, closeModal, waitModalClosed, waitPendingItems, getState, navTo,
  DEC_STATS, STAT_LABELS, assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes, assertGreater
} from './harness.mjs';

/* ----- E2E-01 ----- */
test('E2E-01', 'First load: onboarding, load sample, populated dashboard, 5 canvases, pending panel, visual regressions', async (t) => {
  const page = t.page;
  await openApp(t);
  assert(await page.locator('#onboard-sample').isVisible(), 'onboarding: sample button visible');
  assert(await page.locator('#onboard-upload').isVisible(), 'onboarding: upload button visible');
  assertEq(await page.locator('.stat-grid').count(), 0, 'onboarding: no stat grid');
  assertEq(await page.locator('.chart-grid canvas').count(), 0, 'onboarding: no charts');
  assert(await page.locator('#month-picker-wrap').isHidden(), 'onboarding: month picker hidden');
  assertIncludes(await page.locator('#view-root').innerText(), 'See your month at a glance.', 'onboarding headline');

  await page.click('#onboard-sample');
  await waitDashboardReady(page);
  await t.screenshot('e2e-01-dashboard.png');

  const stats = await readStats(page);
  assertEq(stats.length, 8, 'dashboard: 8 stat cards');
  assertEq(await page.locator('.chart-grid canvas').count(), 5, 'dashboard: 5 chart canvases');
  assertEq(await chartCount(page), 5, 'dashboard: 5 live Chart.js instances');
  assert(await page.locator('#pending-panel').isVisible(), 'dashboard: pending panel visible');
  assertEq(await page.locator('.pending-item').count(), 3, 'dashboard: 3 pending items');
  assertEq(await page.locator('.recon-title').innerText(), 'Reconciled', 'dashboard: reconciled title');
  assertIncludes(await page.locator('.ready-chip').innerText(), '3 to confirm', 'dashboard: readiness chip');
  assertEq(await page.locator('#month-select').inputValue(), '2025-12', 'dashboard: active month');
  assertEq(await page.locator('.dash-hero h2').innerText(), 'December 2025', 'dashboard: month heading');
  const monthOptions = await page.locator('#month-select option').allInnerTexts();
  assertEq(monthOptions.length, 3, 'dashboard: 3 months in selector');
  assertIncludes(monthOptions[0], 'December 2025', 'selector first option');
  assertIncludes(monthOptions[0], '28 txn', 'selector txn count');
  assertIncludes(monthOptions[0], '3 pending', 'selector pending count');
  assertIncludes(await page.locator('.hero-meta').innerText(), 'Sample data', 'sample badge in hero');
  assertIncludes(await page.locator('.hero-meta').innerText(), 'HDFC Bank ••••4821', 'account chip in hero');
  assertGreater(await page.locator('.badge-sample').count(), 1, 'sample badges present');
  assertEq(await page.locator('#nav-pending-badge').innerText(), '3', 'nav pending badge');

  // Regression: horizontal chart category y-ticks must not be skipped
  const tickInfo = await page.evaluate(() => {
    const chart = Chart.getChart(document.getElementById('chart-category'));
    return { autoSkip: chart.options.scales.y.ticks.autoSkip, tickCount: chart.scales.y.ticks.length, labelCount: chart.data.labels.length };
  });
  assertEq(tickInfo.autoSkip, false, 'category chart y ticks autoSkip');
  assertEq(tickInfo.tickCount, tickInfo.labelCount, 'category chart renders one tick per category');

  // Regression: desktop sidebar close X hidden; month picker only on month-aware views
  assert(!(await page.locator('#sidebar-close').isVisible()), 'desktop sidebar close X hidden');
  assert(await page.locator('#month-picker-wrap').isVisible(), 'dashboard: month picker visible');
  await navTo(t, 'settings');
  await page.waitForSelector('.settings-grid');
  assert(!(await page.locator('#month-picker-wrap').isVisible()), 'settings: month picker hidden');
  await navTo(t, 'upload');
  await page.waitForSelector('#dropzone');
  assert(!(await page.locator('#month-picker-wrap').isVisible()), 'upload: month picker hidden');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  assert(await page.locator('#month-picker-wrap').isVisible(), 'dashboard: month picker visible again');
});

/* ----- E2E-02 ----- */
test('E2E-02', 'Reconciliation cards and fixture numbers for December 2025 sample month', async (t) => {
  const page = t.page;
  await loadSample(t);
  await assertStats(page, DEC_STATS, 'Dec 2025');

  const recon = await page.locator('.recon-banner').innerText();
  assert(await page.locator('.recon-banner').evaluate((el) => el.classList.contains('is-reconciled')), 'banner has is-reconciled class');
  assertIncludes(recon, 'Opening ₹1,56,256.00 + Credits ₹97,889.00 − Debits ₹45,045.00 = ₹2,09,100.00', 'reconciliation equation');
  assertNotIncludes(recon, 'matching the statement closing balance', 'reconciled copy stays terse');
  assertEq(await page.locator('.recon-diff').count(), 0, 'no mismatch difference shown when reconciled');

  const strip = await page.locator('.stat-strip').innerText();
  assertIncludes(strip, 'Net spending', 'net spending strip label');
  assertIncludes(strip, '+₹42,696.00', 'net spending after refunds & reimbursements (45045 - 1599 - 750)');
  assertNotIncludes(strip, 'Own-account transfers', 'zero internal transfers strip item is hidden in December');
  assertNotIncludes(strip, 'Internal transfers', 'old verbose internal transfers strip item removed');

  const rentCard = await page.locator('.spotlight-card.rent').innerText();
  assertIncludes(rentCard, 'Rent', 'rent card title');
  assertIncludes(rentCard, '₹18,000.00', 'rent total');
  assertIncludes(rentCard, '1 payment', 'rent count');
  assertIncludes(rentCard, 'In Total Expenses, not in Other Expenses.', 'rent note');
  assertNotIncludes(rentCard, 'Dedicated rent section', 'rent meta copy removed');
  const tiffinCard = await page.locator('.spotlight-card.tiffin').innerText();
  assertIncludes(tiffinCard, '₹3,000.00', 'tiffin total');
  assertIncludes(tiffinCard, '1 payment', 'tiffin count');

  // Other expenses breakdown excludes rent/tiffin: 45,045 - 18,000 - 3,000 = 24,045
  const breakdownCard = page.locator('.breakdown-card');
  const breakdownHead = await breakdownCard.locator('.card-head').innerText();
  assertIncludes(breakdownHead, 'Other Expenses', 'other expenses card title');
  assertIncludes(breakdownHead, 'Excludes Rent & Tiffin.', 'other expenses subtitle');
  assertEq(await breakdownCard.locator('.card-head .badge').count(), 0, 'duplicate total badge removed from card head');
  assertIncludes(await breakdownCard.locator('.breakdown-summary').innerText(), '₹24,045.00', 'breakdown summary total');
  assertIncludes(await breakdownCard.locator('.breakdown-summary').innerText(), '13 categories', 'breakdown category count');
  const bRows = await breakdownCard.locator('.breakdown-row').allInnerTexts();
  const bNames = bRows.map((r) => r.split('\n')[0].trim());
  assert(!bNames.some((n) => /^Rent\b/.test(n)), 'breakdown excludes Rent');
  assert(!bNames.some((n) => /^Tiffin\b/.test(n)), 'breakdown excludes Tiffin');
  assert(bNames.some((n) => n === 'Pending'), 'breakdown includes short Pending group');
  assert(!bNames.some((n) => n.includes('Pending clarification')), 'old verbose pending bucket label not shown in UI');
  assertEq(await breakdownCard.locator('.breakdown-note').count(), 0, 'redundant breakdown footer note removed');
  const pendingRowIdx = bNames.findIndex((n) => n === 'Pending');
  await breakdownCard.locator('[data-breakdown-toggle="' + pendingRowIdx + '"]').click();
  await breakdownCard.locator('.breakdown-row[data-breakdown-row="' + pendingRowIdx + '"] .breakdown-txns:not([hidden])').waitFor({ timeout: 3000 });
  const pendingBreakdownText = await breakdownCard.locator('.breakdown-row[data-breakdown-row="' + pendingRowIdx + '"] .breakdown-txns').innerText();
  assertIncludes(pendingBreakdownText, 'RAHUL SHARMA', 'expanded pending breakdown lists RAHUL SHARMA');
  assertIncludes(pendingBreakdownText, 'ABC LOCAL STORE', 'expanded pending breakdown lists POS ABC LOCAL STORE');
  assertIncludes(pendingBreakdownText, '₹1,500.00', 'expanded pending breakdown amount');

  // Income & refund summary tie-out
  const incomeCard = page.locator('.income-card');
  const incomeText = await incomeCard.innerText();
  assertIncludes(incomeText, 'Salary', 'income summary salary row');
  assertIncludes(incomeText, '₹85,000.00', 'salary amount');
  assertIncludes(incomeText, 'Freelance / Other Income', 'freelance row');
  assertIncludes(incomeText, '₹9,000.00', 'freelance amount');
  assertIncludes(incomeText, 'Bank Interest', 'interest row');
  assertIncludes(incomeText, '₹340.00', 'interest amount');
  assertIncludes(incomeText, 'Refunds', 'refunds row');
  assertIncludes(incomeText, '₹1,599.00', 'refunds amount');
  assertIncludes(incomeText, 'Reimbursements', 'reimbursements row');
  assertIncludes(incomeText, '₹750.00', 'reimbursements amount');
  assertIncludes(incomeText, 'Pending credits (not income)', 'pending credits row');
  assertIncludes(incomeText, '₹1,200.00', 'pending credits amount');
  assertIncludes(incomeText, 'Total Credits', 'total credits row');
  assertIncludes(incomeText, '₹97,889.00', 'total credits amount');
  assertIncludes(await incomeCard.locator('.card-head').innerText(), 'Income & Refunds', 'income card title');
  assertIncludes(incomeText, 'Only the Total Income group counts as income.', 'income note');
  assertNotIncludes(incomeText, 'Other Credits\n0 txns', 'zero-count income rows are hidden');

  // Pending clarifications panel detail (labels are styled uppercase; compare case-insensitively)
  const panelText = await page.locator('#pending-panel').innerText();
  assertIncludes(await page.locator('#pending-panel .card-head').innerText(), '3 to confirm', 'pending panel title count');
  assertIncludes(panelText, "Pick a category for each — FinLens doesn't guess.", 'pending panel subtitle');
  assertTextIncludes(panelText, 'Personal transfers · 2', 'personal transfers group count');
  assertTextIncludes(panelText, 'Uncategorized · 1', 'other uncategorized group count');
  assertIncludes(panelText, 'RAHUL SHARMA', 'pending RAHUL SHARMA');
  assertIncludes(panelText, '-₹1,500.00', 'pending RAHUL amount');
  assertIncludes(panelText, 'PRIYA NAIR', 'pending PRIYA NAIR');
  assertIncludes(panelText, '+₹1,200.00', 'pending PRIYA amount');
  assertIncludes(panelText, 'ABC LOCAL STORE', 'pending POS');
  assertIncludes(panelText, '-₹350.00', 'pending POS amount');
  assertTextIncludes(panelText, 'Suggested: Personal Transfers', 'pending suggestion personal transfers');
  assertTextIncludes(panelText, 'Suggested: Personal Transfers Received', 'pending suggestion personal transfers received');
  assertTextIncludes(panelText, 'No suggestion', 'pending no-suggestion badge for POS');
  assertNotIncludes(panelText, 'Pending confirmation', 'per-row Pending confirmation badge removed');
  assertNotIncludes(panelText, 'not applied', 'per-row "not applied" text removed');
  assertEq(await page.locator('#pending-panel .pending-item .pending-suggest').first().getAttribute('title'), 'Suggestion only — not applied', 'suggestion tooltip explains it is not applied');

  // Recent transactions + complete history
  assertEq(await page.locator('.recent-card .mini-txn').count(), 6, 'recent transactions shows 6');
  const history = page.locator('#dashboard-history-section');
  assertEq(await history.locator('tbody tr[data-txn-id]').count(), 10, 'history page 1 has 10 rows');
  assertIncludes(await history.locator('.table-foot').innerText(), 'Showing 1–10 of 28 · Page 1 of 3', 'history pager text');

  // Sample flags in state
  const flags = await page.evaluate(() => {
    const s = window.FinLens.app.getState();
    return {
      stmts: s.statements.every((st) => st.isSample === true),
      txns: s.statements.every((st) => st.transactions.every((tx) => tx.isSample === true)),
      count: s.statements.length
    };
  });
  assert(flags.stmts, 'all sample statements flagged isSample');
  assert(flags.txns, 'all sample transactions flagged isSample');
  assertEq(flags.count, 3, '3 sample statements');
});

/* ----- E2E-03 ----- */
test('E2E-03', 'Chart drill-down clicks (bars/doughnuts) and cash-flow line month switch', async (t) => {
  const page = t.page;
  await loadSample(t);

  // 1) Income vs Expenses: Income bar
  let info = await clickChart(t, 'chart-income-expense', 0, 0);
  assertEq(info.labels[0], 'Income', 'income-expense labels');
  await waitModal(page);
  assertEq(await modalTitle(page), 'Income transactions', 'income drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹94,340.00', 'income drill total');
  assertEq(await page.locator('.drill-item').count(), 3, 'income drill has 3 transactions');
  assertIncludes(await page.locator('.drill-list').innerText(), 'NEFT CR SALARY DEC 2025 ACME CORP', 'income drill lists salary');
  assertIncludes(await page.locator('.drill-list').innerText(), 'NEFT CR FREELANCE PROJECT PAYMENT', 'income drill lists freelance');
  await t.screenshot('e2e-03-drilldown.png');
  await closeModal(page);

  // 2) Income vs Expenses: Expenses bar
  await clickChart(t, 'chart-income-expense', 0, 1);
  await waitModal(page);
  assertEq(await modalTitle(page), 'Expense transactions', 'expense drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹45,045.00', 'expense drill total');
  assertEq(await page.locator('.drill-item').count(), 22, 'expense drill has 22 transactions');
  assertIncludes(await page.locator('.drill-list').innerText(), 'RENT/HOUSE OWNER', 'expense drill lists rent');
  await closeModal(page);

  // 3) Expense Distribution doughnut: first slice (Rent)
  info = await clickChart(t, 'chart-expense-dist', 0, 0);
  assertEq(info.labels[0], 'Rent', 'expense distribution first slice is Rent (largest expense)');
  await waitModal(page);
  assertEq(await modalTitle(page), 'Rent', 'doughnut drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹18,000.00', 'rent drill total');
  assertEq(await page.locator('.drill-item').count(), 1, 'rent drill has 1 transaction');
  assertIncludes(await page.locator('.drill-list').innerText(), 'RENT/HOUSE OWNER', 'rent drill transaction');
  await page.click('#drill-open-txns');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Transactions' && !!document.querySelector('#transactions-search'), null, { timeout: 5000 });
  const chipTexts = await page.locator('.filter-chip').allInnerTexts();
  assert(chipTexts.some((c) => c.includes('Category: Rent')), 'drill filter chip Category: Rent');
  assert(chipTexts.some((c) => c.includes('Debits')), 'drill filter chip Debits');
  assertEq(await page.locator('#transactions-section tbody tr[data-txn-id]').count(), 1, 'drill filter shows 1 rent transaction');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);

  // 4) Category-wise horizontal bar: first bar (Rent)
  info = await clickChart(t, 'chart-category', 0, 0);
  assertEq(info.labels[0], 'Rent', 'category chart first label Rent');
  await waitModal(page);
  assertEq(await modalTitle(page), 'Rent', 'category bar drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹18,000.00', 'category bar drill total');
  assertEq(await page.locator('.drill-item').count(), 1, 'category bar drill has 1 item');
  await closeModal(page);

  // 5) Debit vs Credit doughnut: Debits slice then Credits slice
  info = await clickChart(t, 'chart-debit-credit', 0, 0);
  assertEq(info.labels[0], 'Debits', 'debit/credit labels');
  await waitModal(page);
  assertEq(await modalTitle(page), 'All debit transactions', 'debits drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹45,045.00', 'debits drill total');
  assertEq(await page.locator('.drill-item').count(), 22, 'debits drill has 22 items');
  await closeModal(page);

  await clickChart(t, 'chart-debit-credit', 0, 1);
  await waitModal(page);
  assertEq(await modalTitle(page), 'All credit transactions', 'credits drill title');
  assertIncludes(await page.locator('.drill-summary').innerText(), '₹97,889.00', 'credits drill total');
  assertEq(await page.locator('.drill-item').count(), 6, 'credits drill has 6 items');
  await closeModal(page);

  // 6) Monthly Cash Flow line click switches active month
  assertEq(await page.locator('#month-select').inputValue(), '2025-12', 'before line click month is Dec');
  info = await clickChart(t, 'chart-cashflow', 0, 0);
  assertEq(info.labels[0], 'Oct 2025', 'cash flow labels ascending');
  await page.waitForFunction(() => {
    const h = document.querySelector('.dash-hero h2');
    const sel = document.getElementById('month-select');
    return h && h.textContent.trim() === 'October 2025' && sel && sel.value === '2025-10';
  }, null, { timeout: 6000 });
  assertEq(await chartCount(page), 5, 'charts rebuilt after month switch');
  assertIncludes(await page.locator('.ready-chip').innerText(), 'Ready for report', 'October has no pending items');
});

/* ----- E2E-04 ----- */
test('E2E-04', 'Resolve pending transfer from dashboard with remember rule, persistence and rule listing', async (t) => {
  const page = t.page;
  await loadSample(t);
  assertEq(await page.locator('#nav-pending-badge').innerText(), '3', 'initial nav badge 3');

  const item = page.locator('.pending-item', { hasText: 'RAHUL SHARMA' });
  assertEq(await item.count(), 1, 'pending RAHUL SHARMA item found');
  await item.locator('[data-pending-edit]').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Categorize transaction', 'modal title');
  const suggestionText = await page.locator('#modal-root .callout-warning').innerText();
  assertIncludes(suggestionText, 'Suggestion only: Personal Transfers.', 'suggestion callout is suggestion-only');
  assertIncludes(suggestionText, 'Nothing is assigned until you save.', 'suggestion callout not applied');
  await page.selectOption('#edit-cat-select', 'personal-transfers');
  await page.check('#edit-remember');
  await page.waitForSelector('#edit-rule-builder:not([hidden])', { timeout: 3000 });
  assertEq(await page.inputValue('#edit-rule-pattern'), 'SHARMA', 'default rule pattern suggested from narration');
  const preview = await page.locator('#edit-rule-preview').innerText();
  assertIncludes(preview, 'SHARMA', 'rule preview pattern');
  assertIncludes(preview, 'Personal Transfers', 'rule preview category');
  assertIncludes(preview, 'no other pending matches', 'rule preview match count (terse copy)');
  await page.click('#edit-save');
  await waitModalClosed(page);
  await waitPendingItems(page, 2);

  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'nav badge decreases to 2');
  assertIncludes(await page.locator('.ready-chip').innerText(), '2 to confirm', 'ready chip updates');
  const savedToast = await page.locator('#toast-root').innerText();
  assertIncludes(savedToast, 'Saved as Personal Transfers', 'toast names saved category');
  assertIncludes(savedToast, 'rule added', 'toast mentions saved rule');

  const st1 = await getState(page);
  assertEq(st1.rules.length, 1, 'one rule saved');
  const rule = st1.rules[0];
  assertEq(rule.pattern, 'SHARMA', 'rule pattern');
  assertEq(rule.match, 'contains', 'rule match');
  assertEq(rule.direction, 'debit', 'rule direction');
  assertEq(rule.categoryId, 'personal-transfers', 'rule category');
  assertEq(rule.enabled, true, 'rule enabled');
  const rahul = st1.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('RAHUL SHARMA'));
  assertEq(rahul.status, 'categorized', 'RAHUL categorized');
  assertEq(rahul.categoryId, 'personal-transfers', 'RAHUL category');
  assertEq(rahul.categorySource, 'user', 'RAHUL source user');
  assertEq(rahul.debitPaise, 150000, 'RAHUL amount unchanged');

  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  assertEq(await page.locator('.pending-item').count(), 2, 'after reload pending items still 2');
  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'after reload nav badge still 2');
  const st2 = await getState(page);
  assertEq(st2.rules.length, 1, 'rule persisted after reload');
  const rahul2 = st2.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('RAHUL SHARMA'));
  assertEq(rahul2.categoryId, 'personal-transfers', 'RAHUL category persisted');
  assertEq(await page.locator('.pending-item', { hasText: 'RAHUL SHARMA' }).count(), 0, 'RAHUL no longer in pending panel');

  await navTo(t, 'categories');
  await page.waitForSelector('.category-grid');
  const ruleRows = await page.locator('.rule-pattern').allInnerTexts();
  assert(ruleRows.includes('SHARMA'), 'saved rule SHARMA listed on Categories');
  const ruleTableRow = page.locator('tr', { hasText: 'SHARMA' }).first();
  assertIncludes(await ruleTableRow.innerText(), 'Personal Transfers', 'rule row target category');
  assertIncludes(await ruleTableRow.innerText(), 'Debit only', 'rule row direction');
  assertIncludes(await ruleTableRow.innerText(), 'Enabled', 'rule row status');
  await t.screenshot('e2e-04-categories-rule.png');
});

/* ----- E2E-05 ----- */
test('E2E-05', 'Edit category from Transactions: Auto -> Confirmed badges, save-as-rule, pending row categorize', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'transactions');
  await page.waitForSelector('#transactions-search');

  await page.fill('#transactions-search', 'ZOMATO');
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 1, null, { timeout: 4000 });
  let row = page.locator('#transactions-section tbody tr[data-txn-id]').first();
  assertIncludes(await row.innerText(), 'UPI/DR/412021/ZOMATO', 'ZOMATO row description');
  assertIncludes(await row.innerText(), 'Food & Dining', 'ZOMATO initial category');
  assertIncludes(await row.innerText(), 'AUTO', 'ZOMATO initial Auto badge');
  assertEq(await row.locator('.source-tag.auto').count(), 1, 'initial source tag auto');
  await row.locator('[data-action="edit-txn"]').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Edit category', 'edit modal title for categorized txn');
  assertEq(await page.inputValue('#edit-cat-select'), 'food-dining', 'modal preselects current category');
  const debitQuickIds = await page.locator('#edit-quick-cats [data-quick-cat]').evaluateAll((btns) => btns.map((b) => b.getAttribute('data-quick-cat')));
  for (const id of ['uber-rapido', 'food-dining', 'family', 'groceries', 'personal-transfers', 'rent', 'tiffin']) {
    assert(debitQuickIds.includes(id), 'debit quick picks include ' + id);
  }
  assertEq(await page.getAttribute('#edit-quick-cats [data-quick-cat="food-dining"]', 'aria-pressed'), 'true', 'current category quick pick is highlighted');
  await page.click('#edit-quick-cats [data-quick-cat="uber-rapido"]');
  assertEq(await page.inputValue('#edit-cat-select'), 'uber-rapido', 'Uber / Rapido quick pick selects its category');
  assertEq(await page.getAttribute('#edit-quick-cats [data-quick-cat="uber-rapido"]', 'aria-pressed'), 'true', 'clicked quick pick is highlighted');
  assertEq(await page.getAttribute('#edit-quick-cats [data-quick-cat="food-dining"]', 'aria-pressed'), 'false', 'previous quick pick is no longer highlighted');
  await page.click('#edit-quick-cats [data-quick-cat="family"]');
  assertEq(await page.inputValue('#edit-cat-select'), 'family', 'Family quick pick selects its category');
  await page.click('#edit-quick-cats [data-quick-cat="food-dining"]');
  assertEq(await page.inputValue('#edit-cat-select'), 'food-dining', 'Food & Dining quick pick reselects its category');
  await page.selectOption('#edit-cat-select', 'other-expenses');
  assertEq(await page.getAttribute('#edit-quick-cats [data-quick-cat="food-dining"]', 'aria-pressed'), 'false', 'manual select clears quick-pick highlight');
  await page.check('#edit-remember');
  await page.waitForSelector('#edit-rule-builder:not([hidden])');
  assertEq(await page.inputValue('#edit-rule-pattern'), 'ZOMATO', 'ZOMATO default rule pattern');
  assertIncludes(await page.locator('#edit-rule-preview').innerText(), 'Other Expenses', 'rule preview target Other Expenses');
  await page.click('#edit-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => {
    const r = document.querySelector('#transactions-section tbody tr[data-txn-id]');
    return r && r.textContent.includes('Other Expenses') && !!r.querySelector('.source-tag.user');
  }, null, { timeout: 5000 });
  row = page.locator('#transactions-section tbody tr[data-txn-id]').first();
  assertIncludes(await row.innerText(), 'Other Expenses', 'ZOMATO updated category');
  assertEq(await row.locator('.source-tag.user').count(), 1, 'ZOMATO Confirmed source tag');
  assertIncludes(await row.innerText(), '₹520.00', 'ZOMATO amount unchanged');
  assertIncludes(await row.innerText(), 'UPI/DR/412021/ZOMATO', 'ZOMATO original narration unchanged');

  const st1 = await getState(page);
  const zomato = st1.statements.flatMap((s) => s.transactions).find((x) => x.description === 'UPI/DR/412021/ZOMATO');
  assertEq(zomato.categoryId, 'other-expenses', 'state ZOMATO category');
  assertEq(zomato.categorySource, 'user', 'state ZOMATO source user');
  assertEq(zomato.status, 'categorized', 'state ZOMATO categorized');
  assertEq(zomato.debitPaise, 52000, 'state ZOMATO amount unchanged');
  assertEq(st1.rules.length, 1, 'one saved rule after save-as-rule');
  assertEq(st1.rules[0].pattern, 'ZOMATO', 'rule pattern');
  assertEq(st1.rules[0].categoryId, 'other-expenses', 'rule category');
  assertEq(st1.rules[0].direction, 'debit', 'rule direction');

  await navTo(t, 'categories');
  await page.waitForSelector('.category-grid');
  const ruleRow = page.locator('tr', { hasText: 'ZOMATO' }).first();
  assertIncludes(await ruleRow.innerText(), 'Other Expenses', 'ZOMATO rule appears with target category');
  assertIncludes(await ruleRow.innerText(), 'Debit only', 'ZOMATO rule direction shown');

  await navTo(t, 'transactions');
  await page.waitForSelector('#transactions-search');
  await page.fill('#transactions-search', '');
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 28, null, { timeout: 4000 });
  await page.selectOption('#transactions-status', 'pending');
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 3, null, { timeout: 4000 });
  const posRow = page.locator('#transactions-section tbody tr[data-txn-id]', { hasText: 'ABC LOCAL STORE' });
  assertEq(await posRow.count(), 1, 'pending POS row found');
  assertIncludes(await posRow.innerText(), 'Uncategorized', 'pending row initial badge');
  assertEq(await posRow.evaluate((el) => el.classList.contains('row-uncat')), true, 'pending POS row highlighted as unresolved');
  await posRow.locator('[data-action="edit-txn"]').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Categorize transaction', 'categorize modal title');
  await page.click('#edit-quick-cats [data-quick-cat="groceries"]');
  assertEq(await page.inputValue('#edit-cat-select'), 'groceries', 'pending row Groceries quick pick selects its category');
  await page.click('#edit-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 2, null, { timeout: 5000 });
  const st2 = await getState(page);
  const pos = st2.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('ABC LOCAL STORE'));
  assertEq(pos.status, 'categorized', 'POS categorized');
  assertEq(pos.categoryId, 'groceries', 'POS category groceries');
  assertEq(pos.categorySource, 'user', 'POS source user');
  assertEq(st2.rules.length, 1, 'no rule created when remember unchecked');
  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'pending badge decrements to 2');
  await page.selectOption('#transactions-status', 'all');
  await page.fill('#transactions-search', 'ABC LOCAL STORE');
  await page.waitForFunction(() => {
    const r = document.querySelector('#transactions-section tbody tr[data-txn-id]');
    return r && r.textContent.includes('Groceries') && !!r.querySelector('.source-tag.user');
  }, null, { timeout: 5000 });
  assertIncludes(await page.locator('#transactions-section tbody tr[data-txn-id]').first().innerText(), '₹350.00', 'POS amount unchanged');

  // Quick picks are direction-aware: credit transactions show income/refund shortcuts, not debit-only ones.
  await page.fill('#transactions-search', 'AMAZON REFUND');
  await page.waitForFunction(() => {
    const r = document.querySelector('#transactions-section tbody tr[data-txn-id]');
    return r && r.textContent.includes('AMAZON REFUND');
  }, null, { timeout: 4000 });
  await page.locator('#transactions-section tbody tr[data-txn-id]').first().locator('[data-action="edit-txn"]').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Edit category', 'credit edit modal title');
  const creditQuickIds = await page.locator('#edit-quick-cats [data-quick-cat]').evaluateAll((btns) => btns.map((b) => b.getAttribute('data-quick-cat')));
  for (const id of ['salary', 'freelance-other-income', 'refunds', 'reimbursements', 'personal-transfers-received', 'bank-interest', 'other-credits']) {
    assert(creditQuickIds.includes(id), 'credit quick picks include ' + id);
  }
  assert(!creditQuickIds.includes('uber-rapido') && !creditQuickIds.includes('family'), 'credit quick picks exclude debit-only categories');
  await page.click('#edit-quick-cats [data-quick-cat="salary"]');
  assertEq(await page.inputValue('#edit-cat-select'), 'salary', 'Salary quick pick selects its category for a credit');
  assertEq(await page.getAttribute('#edit-quick-cats [data-quick-cat="salary"]', 'aria-pressed'), 'true', 'credit quick pick highlighted');
  await page.click('.modal-foot [data-modal-close]');
  await waitModalClosed(page);
  const stAfterCancel = await getState(page);
  const refundTxn = stAfterCancel.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('AMAZON REFUND'));
  assertEq(refundTxn.categoryId, 'refunds', 'quick picks alone do not save; category unchanged after Cancel');
});

/* ----- E2E-06 ----- */
test('E2E-06', 'Custom category: add, assign, rename/recolor, delete with confirmation restores pending state', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'categories');
  await page.waitForSelector('.category-grid');
  const initialCards = await page.locator('.category-card').count();

  await page.click('#add-cat-top');
  await waitModal(page);
  await page.fill('#cat-name', 'Pet Care');
  assertEq(await page.inputValue('#cat-kind'), 'expense', 'default kind expense');
  await page.click('.color-swatch[data-color="#10b981"]');
  await page.click('#cat-save');
  await waitModalClosed(page);
  await page.waitForSelector('.category-card.custom');
  assertEq(await page.locator('.category-card').count(), initialCards + 1, 'one custom category card added');
  const customCard = page.locator('.category-card.custom');
  assertIncludes(await customCard.innerText(), 'Pet Care', 'custom card name');
  assertIncludes(await customCard.innerText(), 'Expense · Custom', 'custom card kind/custom label');
  let st = await getState(page);
  assertEq(st.customCategories.length, 1, 'state custom category count');
  assertEq(st.customCategories[0].name, 'Pet Care', 'custom category name');
  assertEq(st.customCategories[0].kind, 'expense', 'custom category kind');
  assertEq(st.customCategories[0].color, '#10b981', 'custom category color');
  const catId = st.customCategories[0].id;

  await navTo(t, 'transactions');
  await page.waitForSelector('#transactions-search');
  await page.fill('#transactions-search', 'ABC LOCAL STORE');
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 1, null, { timeout: 4000 });
  await page.locator('#transactions-section [data-action="edit-txn"]').first().click();
  await waitModal(page);
  await page.selectOption('#edit-cat-select', catId);
  await page.click('#edit-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => {
    const r = document.querySelector('#transactions-section tbody tr[data-txn-id]');
    return r && r.textContent.includes('Pet Care') && !!r.querySelector('.source-tag.user');
  }, null, { timeout: 5000 });
  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'badge decremented after assigning custom category');
  st = await getState(page);
  let pos = st.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('ABC LOCAL STORE'));
  assertEq(pos.categoryId, catId, 'POS assigned custom category');
  assertEq(pos.status, 'categorized', 'POS categorized');

  await navTo(t, 'categories');
  await page.waitForSelector('.category-card.custom');
  await page.locator('.cat-edit').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Edit custom category', 'edit modal title');
  assertEq(await page.inputValue('#cat-name'), 'Pet Care', 'edit modal prefilled name');
  assertEq(await page.inputValue('#cat-color'), '#10b981', 'edit modal prefilled color');
  await page.fill('#cat-name', 'Pets & Vet');
  await page.click('.color-swatch[data-color="#ef4444"]');
  await page.click('#cat-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => { const c = document.querySelector('.category-card.custom'); return c && c.textContent.includes('Pets & Vet'); }, null, { timeout: 5000 });
  assertIncludes(await page.locator('.category-card.custom').innerText(), 'Pets & Vet', 'renamed card');
  st = await getState(page);
  assertEq(st.customCategories[0].name, 'Pets & Vet', 'state renamed category');
  assertEq(st.customCategories[0].color, '#ef4444', 'state recolored category');

  await page.locator('.cat-delete').click();
  await waitModal(page);
  assertIncludes(await modalTitle(page), 'Pets & Vet', 'delete confirm title');
  const delBody = await page.locator('#modal-root .modal-body').innerText();
  assertIncludes(delBody, '1 transaction', 'delete confirm warns about usage count');
  assertIncludes(delBody, 'Uncategorized', 'delete confirm explains reassignment');
  await page.click('#cat-delete-confirm');
  await waitModalClosed(page);
  await page.waitForFunction(() => document.querySelectorAll('.category-card.custom').length === 0, null, { timeout: 5000 });
  st = await getState(page);
  assertEq(st.customCategories.length, 0, 'custom category removed');
  pos = st.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('ABC LOCAL STORE'));
  assertEq(pos.categoryId, null, 'transaction category removed');
  assertEq(pos.status, 'uncategorized', 'transaction returned to unresolved');
  assertEq(await page.locator('#nav-pending-badge').innerText(), '3', 'pending badge increases back to 3');

  await navTo(t, 'transactions');
  await page.waitForSelector('#transactions-search');
  await page.fill('#transactions-search', 'ABC LOCAL STORE');
  await page.waitForFunction(() => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === 1, null, { timeout: 4000 });
  const rowText = await page.locator('#transactions-section tbody tr[data-txn-id]').first().innerText();
  assertIncludes(rowText, 'Uncategorized', 'POS row now Uncategorized');
  assertEq(await page.locator('#transactions-section tbody tr.row-uncat').count(), 1, 'POS row highlighted as unresolved');
  assertIncludes(await page.locator('#transactions-section tbody tr[data-txn-id]').first().innerText(), '₹350.00', 'POS amount unchanged');
});

/* ----- E2E-07 ----- */
test('E2E-07', 'Rules CRUD: validation, add with apply-now, toggle, edit, delete', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'categories');
  await page.waitForSelector('.category-grid');
  assertIncludes(await page.locator('.section-head', { hasText: 'Saved rules' }).innerText(), '0 rules', 'initial 0 rules');

  await page.click('#add-rule-top');
  await waitModal(page);
  await page.click('#rule-save');
  await page.waitForSelector('#rule-error:not([hidden])');
  assertIncludes(await page.locator('#rule-error-text').innerText(), 'Enter a keyword or pattern to match', 'empty pattern validation');
  await page.fill('#rule-pattern', '[');
  await page.selectOption('#rule-match', 'regex');
  await page.selectOption('#rule-direction', 'debit');
  await page.selectOption('#rule-category', 'groceries');
  await page.click('#rule-save');
  await page.waitForFunction(() => { const e = document.querySelector('#rule-error-text'); return e && e.textContent.includes('Invalid regular expression'); }, null, { timeout: 3000 });
  await closeModal(page);

  await page.click('#add-rule-top');
  await waitModal(page);
  await page.fill('#rule-pattern', 'ABC LOCAL STORE');
  await page.selectOption('#rule-match', 'contains');
  await page.selectOption('#rule-direction', 'debit');
  await page.selectOption('#rule-category', 'groceries');
  assert(await page.isChecked('#rule-apply-now'), 'apply-now checked by default');
  await page.click('#rule-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => document.querySelectorAll('[data-rule-toggle]').length === 1, null, { timeout: 5000 });
  let st = await getState(page);
  assertEq(st.rules.length, 1, 'one rule after add');
  assertEq(st.rules[0].pattern, 'ABC LOCAL STORE', 'new rule pattern');
  assertEq(st.rules[0].match, 'contains', 'new rule match');
  assertEq(st.rules[0].direction, 'debit', 'new rule direction');
  assertEq(st.rules[0].categoryId, 'groceries', 'new rule category');
  assertEq(st.rules[0].enabled, true, 'new rule enabled');
  assertIncludes(await page.locator('#toast-root').innerText(), '1 pending updated', 'apply-now toast');
  let pos = st.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('ABC LOCAL STORE'));
  assertEq(pos.status, 'categorized', 'apply-now categorized POS');
  assertEq(pos.categoryId, 'groceries', 'apply-now category groceries');
  assertEq(pos.categorySource, 'rule', 'apply-now source rule');
  assertEq(await page.locator('#nav-pending-badge').innerText(), '2', 'pending badge decrements after apply-now');

  const toggle = page.locator('[data-rule-toggle]').first();
  assertEq(await toggle.getAttribute('aria-checked'), 'true', 'toggle initially on');
  await toggle.click();
  await page.waitForFunction(() => { const el = document.querySelector('[data-rule-toggle]'); return el && el.getAttribute('aria-checked') === 'false'; }, null, { timeout: 4000 });
  st = await getState(page);
  assertEq(st.rules[0].enabled, false, 'rule disabled after toggle');
  assertIncludes(await page.locator('tr', { hasText: 'ABC LOCAL STORE' }).first().innerText(), 'Disabled', 'row shows Disabled');
  await page.locator('[data-rule-toggle]').first().click();
  await page.waitForFunction(() => { const el = document.querySelector('[data-rule-toggle]'); return el && el.getAttribute('aria-checked') === 'true'; }, null, { timeout: 4000 });
  st = await getState(page);
  assertEq(st.rules[0].enabled, true, 'rule re-enabled after toggle');
  assertIncludes(await page.locator('tr', { hasText: 'ABC LOCAL STORE' }).first().innerText(), 'Enabled', 'row shows Enabled');

  await page.locator('.rule-edit').first().click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Edit saved rule', 'edit rule modal title');
  assertEq(await page.inputValue('#rule-pattern'), 'ABC LOCAL STORE', 'edit prefilled pattern');
  await page.fill('#rule-pattern', 'LOCAL STORE');
  await page.selectOption('#rule-category', 'other-expenses');
  await page.click('#rule-save');
  await waitModalClosed(page);
  await page.waitForFunction(() => { const el = document.querySelector('.rule-pattern'); return el && el.textContent === 'LOCAL STORE'; }, null, { timeout: 5000 });
  st = await getState(page);
  assertEq(st.rules.length, 1, 'still one rule after edit');
  assertEq(st.rules[0].pattern, 'LOCAL STORE', 'edited pattern');
  assertEq(st.rules[0].categoryId, 'other-expenses', 'edited category');
  const editedRow = page.locator('tr', { hasText: 'LOCAL STORE' }).first();
  assertIncludes(await editedRow.innerText(), 'Other Expenses', 'edited row shows Other Expenses');

  await page.locator('.rule-delete').first().click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Delete this saved rule?', 'delete rule modal title');
  await page.click('#rule-delete-confirm');
  await waitModalClosed(page);
  await page.waitForFunction(() => document.querySelectorAll('[data-rule-toggle]').length === 0, null, { timeout: 5000 });
  st = await getState(page);
  assertEq(st.rules.length, 0, 'rule deleted');
  assertIncludes(await page.locator('#view-root').innerText(), 'No saved rules yet', 'empty rules message');
  pos = st.statements.flatMap((s) => s.transactions).find((x) => x.description.includes('ABC LOCAL STORE'));
  assertEq(pos.status, 'categorized', 'already-categorized txn stays categorized after rule delete');
  assertEq(pos.categoryId, 'groceries', 'already-categorized txn keeps category');
});

/* ----- E2E-08 ----- */
test('E2E-08', 'Transactions filters, sorts, chips, empty state and dashboard history pagination', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'transactions');
  await page.waitForSelector('#transactions-search');
  const rows = () => page.locator('#transactions-section tbody tr[data-txn-id]');
  const rowCount = () => rows().count();
  const meta = async () => (await page.locator('#transactions-section .toolbar-meta').innerText()).replace(/\n/g, ' | ');
  const waitRows = (n) => page.waitForFunction((expected) => document.querySelectorAll('#transactions-section tbody tr[data-txn-id]').length === expected, n, { timeout: 5000 });

  assertEq(await rowCount(), 28, 'initial 28 transactions for December');
  assertIncludes(await meta(), 'Showing 28 of 28', 'initial meta');

  await page.fill('#transactions-search', 'SWIGGY');
  await waitRows(2);
  assertIncludes(await meta(), 'Showing 2 of 2', 'search meta shows filtered result count');
  assertNotIncludes(await meta(), 'filtered from', 'redundant filtered-from phrasing removed');
  const swiggyTexts = await rows().allInnerTexts();
  assert(swiggyTexts.every((r) => r.includes('SWIGGY')), 'search results all contain SWIGGY');
  assert(swiggyTexts.some((r) => r.includes('SWIGGY INSTAMART') && r.includes('Groceries')), 'INSTAMART categorized Groceries');
  assert(swiggyTexts.some((r) => r.includes('412005/SWIGGY/YESB') && r.includes('Food & Dining')), 'SWIGGY categorized Food & Dining');
  await page.fill('#transactions-search', '');
  await waitRows(28);

  await page.click('[data-filter-direction="debit"]');
  await waitRows(22);
  assertIncludes(await meta(), 'Debits', 'direction debit chip');
  await page.click('[data-filter-direction="credit"]');
  await waitRows(6);
  assertIncludes(await meta(), 'Credits', 'direction credit chip');
  await page.click('[data-filter-direction="all"]');
  await waitRows(28);

  await page.selectOption('#transactions-status', 'pending');
  await waitRows(3);
  const pendingRows = await rows().allInnerTexts();
  assert(pendingRows.some((r) => r.includes('RAHUL SHARMA') && r.includes('Needs review')), 'pending filter shows RAHUL needs review');
  assert(pendingRows.some((r) => r.includes('ABC LOCAL STORE') && r.includes('Uncategorized')), 'pending filter shows POS uncategorized');
  assert(pendingRows.some((r) => r.includes('PRIYA NAIR')), 'pending filter shows PRIYA');
  await page.selectOption('#transactions-status', 'auto');
  await waitRows(24);
  await page.selectOption('#transactions-status', 'user');
  await waitRows(1);
  await page.selectOption('#transactions-status', 'all');
  await waitRows(28);

  await page.selectOption('#transactions-category', 'rent');
  await waitRows(1);
  assertIncludes(await rows().first().innerText(), 'RENT/HOUSE OWNER', 'category rent row');
  await page.selectOption('#transactions-category', 'all');
  await waitRows(28);

  await page.fill('#transactions-from', '2025-12-10');
  await page.locator('#transactions-from').dispatchEvent('change');
  await page.waitForFunction(() => document.querySelector('#transactions-section .toolbar-meta').textContent.includes('From 10 Dec 2025'), null, { timeout: 4000 });
  await page.fill('#transactions-to', '2025-12-15');
  await page.locator('#transactions-to').dispatchEvent('change');
  await waitRows(6);
  assertIncludes(await meta(), 'To 15 Dec 2025', 'date range chip');
  const rangeDates = await rows().evaluateAll((trs) => trs.map((tr) => tr.querySelector('td').textContent.trim()));
  assertEq(rangeDates.length, 6, '6 rows in date range');
  assert(rangeDates.every((d) => /Dec 2025/.test(d) && Number(d.slice(0, 2)) >= 10 && Number(d.slice(0, 2)) <= 15), 'all range dates within 10–15 Dec: ' + rangeDates.join(', '));
  await page.click('[data-clear-all]');
  await waitRows(28);
  assertEq(await page.locator('.filter-chip').count(), 0, 'no chips after clear filters');
  assertEq(await page.inputValue('#transactions-from'), '', 'from date cleared');
  assertEq(await page.inputValue('#transactions-to'), '', 'to date cleared');

  await page.selectOption('#transactions-sort', 'amount_desc');
  await waitRows(28);
  assertIncludes(await rows().first().innerText(), '₹85,000.00', 'amount_desc first row salary 85,000');
  assertIncludes(await rows().nth(1).innerText(), '₹18,000.00', 'amount_desc second row rent 18,000');
  assertIncludes(await meta(), 'Custom sort', 'sort chip shown');
  await page.selectOption('#transactions-sort', 'amount_asc');
  await waitRows(28);
  assertIncludes(await rows().first().innerText(), '₹95.00', 'amount_asc first row RAPIDO 95');
  await page.selectOption('#transactions-sort', 'date_asc');
  await waitRows(28);
  assertIncludes(await rows().first().innerText(), '01 Dec 2025', 'date_asc first row 01 Dec');
  await page.selectOption('#transactions-sort', 'date_desc');
  await waitRows(28);
  assertIncludes(await rows().first().innerText(), '29 Dec 2025', 'date_desc first row 29 Dec');
  await page.selectOption('#transactions-sort', 'balance_desc');
  await waitRows(28);
  assertIncludes(await rows().first().innerText(), '₹2,41,256.00', 'balance_desc highest balance first');
  await page.click('[data-clear-filter="sort"]');
  await waitRows(28);
  assertEq(await page.inputValue('#transactions-sort'), 'date_desc', 'sort chip reset restores date_desc');
  assertEq(await page.locator('.filter-chip').count(), 0, 'no chips after sort chip cleared');

  await page.click('[data-filter-direction="credit"]');
  await waitRows(6);
  await page.click('[data-clear-filter="direction"]');
  await waitRows(28);
  assertEq(await page.locator('.filter-chip').count(), 0, 'direction chip removed');

  await page.fill('#transactions-search', 'ZZZZ-NOT-FOUND');
  await waitRows(0);
  assertIncludes(await page.locator('#transactions-section .table-empty').innerText(), 'No transactions match.', 'empty filter message');
  await page.click('[data-clear-all]');
  await waitRows(28);

  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  const hist = page.locator('#dashboard-history-section');
  assertEq(await hist.locator('tbody tr[data-txn-id]').count(), 10, 'dashboard history page 1 rows');
  assertIncludes(await hist.locator('.table-foot').innerText(), 'Showing 1–10 of 28 · Page 1 of 3', 'history page 1 text');
  assert(await hist.locator('[data-page="prev"]').isDisabled(), 'prev disabled on page 1');
  assert(!(await hist.locator('[data-page="next"]').isDisabled()), 'next enabled on page 1');
  await hist.locator('[data-page="next"]').click();
  await page.waitForFunction(() => { const f = document.querySelector('#dashboard-history-section .table-foot'); return f && f.textContent.includes('Showing 11–20 of 28 · Page 2 of 3'); }, null, { timeout: 4000 });
  assertEq(await page.locator('#dashboard-history-section tbody tr[data-txn-id]').count(), 10, 'history page 2 rows');
  assert(!(await page.locator('#dashboard-history-section [data-page="prev"]').isDisabled()), 'prev enabled on page 2');
  await page.click('#dashboard-history-section [data-page="next"]');
  await page.waitForFunction(() => { const f = document.querySelector('#dashboard-history-section .table-foot'); return f && f.textContent.includes('Showing 21–28 of 28 · Page 3 of 3'); }, null, { timeout: 4000 });
  assertEq(await page.locator('#dashboard-history-section tbody tr[data-txn-id]').count(), 8, 'history page 3 rows');
  assert(await page.locator('#dashboard-history-section [data-page="next"]').isDisabled(), 'next disabled on last page');
  await page.click('#dashboard-history-section [data-page="prev"]');
  await page.waitForFunction(() => { const f = document.querySelector('#dashboard-history-section .table-foot'); return f && f.textContent.includes('Page 2 of 3'); }, null, { timeout: 4000 });
});
