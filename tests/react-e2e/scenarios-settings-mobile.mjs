/* React E2E scenarios R20–R22: settings/backup/clear, mobile layout, server-required and save failure */
import fs from 'node:fs';
import path from 'node:path';
import {
  test, openApp, loadSample, assertStats, waitDashboardReady, waitGrid, getState, waitState, navTo,
  waitModal, modalTitle, closeModal, waitModalClosed, exportOnce, saveDownload, openMonthFilter, closeMonthFilter,
  clickMonthOption,
  statCardsStacked, noHorizontalOverflow, E2E_RESULTS_DIR,
  DEC_STATS, assert, assertEq, assertIncludes, assertNotIncludes, assertTextIncludes, assertGreater, assertMatch
} from './harness.mjs';

/* ----- R20 ----- */
test('R20', 'Settings: MySQL info, date order persistence, backup export/import, statement delete, clear-all CLEAR gate', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'settings');
  const view = await page.locator('[data-testid="view-root"]').innerText();
  assertIncludes(view, 'Storage & backup', 'storage card heading');
  assertTextIncludes(view, 'Saved in local MySQL. Nothing leaves this computer.', 'MySQL description');
  assertIncludes(view, '3 statements · 0 rules · 0 custom categories', 'storage summary');
  assertNotIncludes(view, 'localStorage', 'no localStorage claims');
  assertEq((await page.locator('[data-testid="settings-db-status"]').innerText()).trim(), 'MySQL connected', 'db status chip');
  assertEq((await page.locator('[data-testid="storage-engine"]').innerText()).trim(), 'MySQL', 'storage engine');
  assertEq((await page.locator('[data-testid="storage-database"]').innerText()).trim(), 'finlens_e2e', 'storage database');
  assertMatch((await page.locator('[data-testid="storage-server"]').innerText()).trim(), /^127\.0\.0\.1:\d+$/, 'storage server host:port');
  assertMatch((await page.locator('[data-testid="storage-bytes"]').innerText()).trim(), /\d/, 'storage bytes shown');
  assertMatch((await page.locator('[data-testid="storage-schema"]').innerText()).trim(), /^schema v1$/, 'storage schema v1');
  assertEq(await page.locator('[data-testid="settings-statements"] tbody tr').count(), 3, '3 statements listed');

  // Date order persists
  await page.click('[data-testid="dateorder-card-MDY"]');
  await waitState(page, () => window.FinLens.react.getState().settings.dateOrder === 'MDY');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.FinLens.react && window.FinLens.react.getState && window.FinLens.react.getState() && window.location.hash === '#/settings', null, { timeout: 10000 });
  await page.waitForSelector('.settings-grid');
  assert(await page.locator('[data-testid="dateorder-card-MDY"] input').isChecked(), 'MDY radio checked after reload');
  await page.click('[data-testid="dateorder-card-DMY"]');
  await waitState(page, () => window.FinLens.react.getState().settings.dateOrder === 'DMY');

  // Backup export
  const dl = await exportOnce(page, () => page.click('[data-testid="settings-backup-export"]'));
  assertMatch(dl.suggestedFilename(), /^FinLens_Backup_\d{4}-\d{2}-\d{2}\.json$/, 'backup filename');
  const backupAbs = await saveDownload(dl, 'r20-backup.json');
  const backup = JSON.parse(fs.readFileSync(backupAbs, 'utf8'));
  assertEq(backup.schemaVersion, 1, 'backup schemaVersion');
  assertEq(backup.statements.length, 3, 'backup 3 statements');
  assertEq(backup.statements.reduce((n, s) => n + s.transactions.length, 0), 79, 'backup 79 transactions');
  assertEq(backup.settings.dateOrder, 'DMY', 'backup dateOrder');
  assertEq(backup.settings.selectedMonths.join(','), '2025-12', 'backup selectedMonths');
  assertEq(backup.settings.sidebarMode, 'expanded', 'backup sidebarMode');

  // Delete November statement
  const stBefore = await getState(page);
  const novId = stBefore.statements.find((s) => s.meta.reportMonth === '2025-11').id;
  await page.click('[data-testid="stmt-delete-' + novId + '"]');
  await waitModal(page, 'confirm-dialog');
  assertEq(await modalTitle(page), 'Delete this statement?', 'delete statement modal title');
  const modalText = await page.locator('.modal').innerText();
  assertIncludes(modalText, 'Sample_HDFC_Nov_2025.csv', 'delete modal names file');
  assertIncludes(modalText, '26 transactions', 'delete modal names txn count');
  await page.click('[data-testid="stmt-delete-confirm"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().statements.length === 2);
  assertEq(await page.locator('[data-testid="settings-statements"] tbody tr').count(), 2, 'settings shows 2 statements');
  const stAfter = await getState(page);
  assert(!stAfter.statements.some((s) => s.meta.reportMonth === '2025-11'), 'November removed from state');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await assertStats(page, DEC_STATS, 'Dec after delete');
  assertEq(await page.locator('.pending-item').count(), 3, 'pending recalculated after delete');
  await openMonthFilter(page);
  assertEq(await page.locator('[data-testid^="month-option-"]').count(), 2, 'month panel now 2 months');
  assertNotIncludes(await page.locator('[data-testid="month-filter-panel"]').innerText(), 'November 2025', 'November gone from month panel');
  await closeMonthFilter(page);

  // Import backup restores all three statements
  await navTo(t, 'settings');
  await page.waitForSelector('[data-testid="settings-backup-file"]', { state: 'attached' });
  await page.setInputFiles('[data-testid="settings-backup-file"]', backupAbs);
  await waitModal(page, 'confirm-dialog');
  assertEq(await modalTitle(page), 'Replace data with this backup?', 'backup import modal title');
  const importText = await page.locator('.modal').innerText();
  assertIncludes(importText, '3 statements', 'backup import confirm statements');
  assertIncludes(importText, '79 transactions', 'backup import confirm txns');
  assertTextIncludes(importText, 'replaces everything currently in MySQL', 'backup import MySQL warning');
  await page.click('[data-testid="backup-confirm"]');
  await waitModalClosed(page);
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await waitState(page, () => window.FinLens.react.getState().statements.length === 3);
  assertIncludes(await page.locator('[data-testid="toast-root"]').innerText(), 'Backup restored · 3 statements', 'backup restored toast');
  await openMonthFilter(page);
  assertEq(await page.locator('[data-testid^="month-option-"]').count(), 3, 'month panel restored to 3 months');
  await closeMonthFilter(page);

  // Clear all data with CLEAR gating
  await navTo(t, 'settings');
  await page.click('[data-testid="settings-clear"]');
  await waitModal(page, 'clear-modal');
  assertEq(await modalTitle(page), 'Clear all data?', 'clear modal title');
  const clearText = await page.locator('.modal').innerText();
  assertIncludes(clearText, 'Removes everything from MySQL. This cannot be undone.', 'clear modal MySQL warning');
  assertIncludes(clearText, 'Export a backup first', 'clear modal backup reminder');
  assert(await page.locator('[data-testid="clear-confirm-btn"]').isDisabled(), 'clear confirm disabled initially');
  await page.fill('[data-testid="clear-confirm-input"]', 'CLEAR');
  assert(!(await page.locator('[data-testid="clear-confirm-btn"]').isDisabled()), 'clear confirm enabled after CLEAR');
  await page.click('[data-testid="clear-confirm-btn"]');
  await waitModalClosed(page);
  await page.waitForSelector('[data-testid="onboarding"]', { timeout: 6000 });
  assert(await page.locator('[data-testid="onboarding"], [data-testid="onboarding"]').first().isVisible(), 'onboarding after clear');
  const cleared = await getState(page);
  assertEq(cleared.statements.length, 0, 'statements cleared');
  assertEq(cleared.rules.length, 0, 'rules cleared');
  assertEq(cleared.customCategories.length, 0, 'custom categories cleared');
  assertEq(cleared.settings.selectedMonths.length, 0, 'selected months cleared');
  assertEq(cleared.settings.activeMonth, null, 'active month cleared');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-testid="onboarding"]', { timeout: 8000 });
  assertEq(await page.locator('[data-testid="month-filter-btn"]').count(), 0, 'month filter hidden on cleared workspace');
  await t.screenshot('r20-cleared.png');
});

/* ----- R21 ----- */
test('R21', 'Mobile 390x844: drawer navigation, stacked cards, no page overflow, contained AG Grid scrolling, usable month filter and modal', async (t) => {
  const page = t.page;
  await openApp(t);
  await noHorizontalOverflow(page, 'onboarding mobile');
  await page.click('[data-testid="onboard-sample"]');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await page.waitForTimeout(350);
  await noHorizontalOverflow(page, 'dashboard mobile');
  await statCardsStacked(page);
  assert(await page.locator('.month-trigger-short').isVisible(), 'mobile: compact month label visible');
  assertEq((await page.locator('.month-trigger-short').innerText()).trim(), 'Dec 2025', 'mobile: short month label text');
  assert(!(await page.locator('.month-trigger-label').isVisible()), 'mobile: long month label hidden');
  await t.screenshot('r21-mobile-dashboard.png');

  const closedBox = await page.locator('[data-testid="sidebar"]').boundingBox();
  assert(closedBox && closedBox.x + closedBox.width <= 1, `drawer closed off-canvas (box ${JSON.stringify(closedBox)})`);
  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  assertEq(await page.locator('.sidebar-backdrop.show').count(), 1, 'drawer backdrop shown');
  assert(await page.locator('[data-testid="sidebar-close"]').isVisible(), 'drawer close visible');
  await page.waitForTimeout(260);
  await t.screenshot('r21-mobile-drawer.png');
  await page.click('[data-testid="nav-transactions"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="sidebar"]');
    return window.location.hash === '#/transactions' && el && !el.classList.contains('open') && el.getBoundingClientRect().right <= 1;
  }, null, { timeout: 5000 });
  await waitGrid(page, 'transactions', 1);
  await page.waitForTimeout(500);
  assert(!(await page.locator('[data-testid="tx-status-transactions"]').isVisible()), 'mobile: advanced filters collapsed by default');
  await page.click('[data-testid="tx-more-transactions"]');
  assert(await page.locator('[data-testid="tx-status-transactions"]').isVisible(), 'mobile: More filters reveals status');
  assert(await page.locator('[data-testid="tx-from-transactions"]').isVisible(), 'mobile: More filters reveals date range');
  await page.click('[data-testid="tx-more-transactions"]');
  assert(!(await page.locator('[data-testid="tx-status-transactions"]').isVisible()), 'mobile: Hide filters collapses advanced filters');
  await noHorizontalOverflow(page, 'transactions mobile');
  const gridLayout = await page.evaluate(() => {
    const host = document.querySelector('[data-testid="transactions-grid"]');
    const wrap = host.getBoundingClientRect();
    const body = host.querySelector('.ag-body-viewport');
    const hscroll = host.querySelector('.ag-body-horizontal-scroll-viewport');
    const center = host.querySelector('.ag-center-cols-viewport');
    return {
      wrapLeft: wrap.left, wrapRight: wrap.right, iw: window.innerWidth,
      bodyClient: body ? body.clientWidth : null, bodyScroll: body ? body.scrollWidth : null,
      hClient: hscroll ? hscroll.clientWidth : null, hScroll: hscroll ? hscroll.scrollWidth : null,
      centerClient: center ? center.clientWidth : null, centerScroll: center ? center.scrollWidth : null
    };
  });
  assert(gridLayout.wrapLeft >= 0 && gridLayout.wrapRight <= gridLayout.iw + 1, 'AG Grid fits mobile viewport');
  assert(
    (gridLayout.centerScroll !== null && gridLayout.centerScroll > gridLayout.centerClient) ||
    (gridLayout.hScroll !== null && gridLayout.hScroll > gridLayout.hClient) ||
    (gridLayout.bodyScroll !== null && gridLayout.bodyScroll > gridLayout.bodyClient),
    `AG Grid scrolls horizontally inside wrapper (${JSON.stringify(gridLayout)})`
  );

  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  await page.click('[data-testid="sidebar-close"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="sidebar"].open'), null, { timeout: 3000 });
  await page.click('[data-testid="menu-toggle"]');
  await page.waitForSelector('[data-testid="sidebar"].open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid="sidebar"].open'), null, { timeout: 3000 });

  const views = [
    ['upload', '[data-testid="dropzone"]'],
    ['categories', '.category-grid'],
    ['reports', '[data-testid="reports-kpis"]'],
    ['settings', '.settings-grid'],
    ['dashboard', '.stat-grid']
  ];
  for (const [view, sel] of views) {
    await navTo(t, view);
    await page.waitForSelector(sel);
    await page.waitForTimeout(350);
    if (view === 'dashboard') await waitDashboardReady(page);
    if (view === 'reports') {
      assertEq(await page.locator('.table-scroll-hint').count(), 2, 'mobile: reports tables show horizontal scroll hints');
      assert(await page.locator('.table-scroll-hint').first().isVisible(), 'mobile: reports scroll hint visible');
    }
    if (view === 'settings') {
      assert(await page.locator('.table-scroll-hint').isVisible(), 'mobile: settings statements scroll hint visible');
    }
    await noHorizontalOverflow(page, view + ' mobile');
  }

  // Month filter popover fits mobile
  await openMonthFilter(page);
  const panelBox = await page.locator('[data-testid="month-filter-panel"]').boundingBox();
  assert(panelBox && panelBox.x >= -1 && panelBox.x + panelBox.width <= 391, `month panel fits mobile width (box ${JSON.stringify(panelBox)})`);
  await clickMonthOption(page, '2025-11');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Nov 2025', 'mobile multi-select works (Nov)');
  assertIncludes(await page.locator('[data-testid="dash-month-title"]').innerText(), 'Dec 2025', 'mobile multi-select works (Dec)');
  await page.keyboard.press('Escape');

  // Pending edit modal usable on mobile
  const id = await page.evaluate(() => {
    const s = window.FinLens.react.getState();
    return window.FinLens.calculations.summarizeSelection(s, s.settings.selectedMonths).pending.all[0].id;
  });
  await page.locator('[data-testid="pending-categorize-' + id + '"]').scrollIntoViewIfNeeded();
  await page.click('[data-testid="pending-categorize-' + id + '"]');
  await waitModal(page, 'edit-category-modal');
  const modalBox = await page.locator('.modal').boundingBox();
  assert(modalBox && modalBox.x >= 0 && modalBox.x + modalBox.width <= 391, `modal fits mobile viewport (box ${JSON.stringify(modalBox)})`);
  assert(await page.locator('[data-testid="edit-save"]').isVisible(), 'modal save visible on mobile');
  assert(await page.locator('[data-testid="quick-picks"]').isVisible(), 'quick picks visible on mobile');
  await noHorizontalOverflow(page, 'modal open mobile');
  await page.selectOption('[data-testid="edit-category-select"]', 'personal-transfers');
  await page.waitForTimeout(350);
  await t.screenshot('r21-mobile-modal.png');
  await closeModal(page);
  await noHorizontalOverflow(page, 'dashboard after modal mobile');
}, { viewport: { width: 390, height: 844 } });

/* ----- R22 ----- */
test('R22', 'Server required: connection panel when API unreachable, Retry recovers, failed save leaves state and modal intact and can retry', async (t) => {
  const page = t.page;
  await page.route('**/api/state', (route) => route.abort());
  await page.goto(t.baseUrl + '/', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="connection-panel"]', { timeout: 15000 });
  const panel = await page.locator('[data-testid="connection-panel"]').innerText();
  assertIncludes(panel, "Can't reach the local server", 'connection error heading');
  assertTextIncludes(panel, 'local FinLens server', 'connection error mentions server');
  assertTextIncludes(panel, 'MySQL', 'connection error mentions MySQL');
  assertIncludes(panel, 'npm start', 'connection error includes start hint');
  assert(await page.locator('[data-testid="retry-connect"]').isVisible(), 'Retry button visible');
  await t.screenshot('r22-offline.png');

  await page.unroute('**/api/state');
  await page.click('[data-testid="retry-connect"]');
  await page.waitForSelector('[data-testid="onboarding"]', { timeout: 12000 });
  assertEq((await getState(page)).statements.length, 0, 'empty state after reconnect');

  // Load sample, then make saves fail while adding a custom category
  await page.click('[data-testid="onboard-sample"]');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await page.route('**/api/state', (route) => route.request().method() === 'PUT' ? route.abort() : route.continue());
  await navTo(t, 'categories');
  await page.click('[data-testid="add-cat-top"]');
  await waitModal(page, 'category-modal');
  await page.fill('[data-testid="cat-name"]', 'Offline Cat');
  await page.click('[data-testid="cat-save"]');
  await page.waitForSelector('[data-testid="cat-error"]', { timeout: 10000 });
  assert((await page.locator('[data-testid="cat-error"]').innerText()).trim().length > 0, 'save error shown in modal');
  assert(await page.locator('[data-testid="category-modal"]').isVisible(), 'modal stays open after failed save');
  assertEq(await page.locator('[data-testid="cat-name"]').inputValue(), 'Offline Cat', 'entered name retained');
  assertEq((await getState(page)).customCategories.length, 0, 'state unchanged after failed save');
  assertEq(await page.locator('[data-testid="toast-root"] .toast.error').count(), 1, 'error toast shown');
  assertEq(await page.locator('.category-card.custom').count(), 0, 'no category card created');

  await page.unroute('**/api/state');
  await page.click('[data-testid="cat-save"]');
  await waitModalClosed(page);
  await waitState(page, () => window.FinLens.react.getState().customCategories.length === 1);
  const st = await getState(page);
  assertEq(st.customCategories[0].name, 'Offline Cat', 'retry save succeeds');
  assert(await page.locator('[data-testid="category-card-' + st.customCategories[0].id + '"]').isVisible(), 'category card appears after retry');
}, { allowedConsoleErrors: [/Failed to load resource/, /net::ERR_FAILED/] });
