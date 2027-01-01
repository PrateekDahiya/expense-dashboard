/* FinLens E2E scenarios — E2E-16 .. E2E-20 (theme, settings, mobile, server-required/clear failure, programmatic PDF guard) */
import fs from 'node:fs';
import path from 'node:path';
import {
  test, openApp, loadSample, assertStats, chartCount, waitDashboardReady, waitModal, modalTitle,
  closeModal, waitModalClosed, getState, navTo, exportOnce, saveDownload, ROOT,
  DEC_STATS,
  assert, assertEq, assertIncludes, assertNotIncludes, assertTextIncludes, assertGreater, assertMatch
} from './harness.mjs';

/* ----- E2E-16 ----- */
test('E2E-16', 'Theme toggle light/dark/system persists after reload; charts rebuild without errors', async (t) => {
  const page = t.page;
  await loadSample(t);
  const initial = await page.evaluate(() => ({ dataTheme: document.documentElement.getAttribute('data-theme'), setting: window.FinLens.app.getState().settings.theme }));
  assertEq(initial.setting, 'system', 'sample default theme setting is system');
  assertEq(initial.dataTheme, 'light', 'system resolves to light in light color scheme');
  assertEq(await chartCount(page), 5, '5 charts on initial dashboard');

  // system -> light
  await page.click('#theme-toggle');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'light', null, { timeout: 4000 });
  assertEq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'data-theme light');
  assertIncludes(await page.locator('#theme-toggle').getAttribute('title'), 'Theme: Light', 'theme button title light');
  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.waitForFunction(() => !!window.Chart && !!Chart.getChart(document.getElementById('chart-income-expense')), null, { timeout: 5000 });

  // light -> dark
  await page.click('#theme-toggle');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'dark', null, { timeout: 4000 });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark' && !!window.Chart && !!Chart.getChart(document.getElementById('chart-income-expense')), null, { timeout: 5000 });
  assertEq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'data-theme dark');
  assertIncludes(await page.locator('#theme-toggle').getAttribute('title'), 'Theme: Dark', 'theme button title dark');
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert(lightBg !== darkBg, `body background changes between light (${lightBg}) and dark (${darkBg})`);
  assertEq(await chartCount(page), 5, 'charts rebuilt after theme change');
  assertEq(await page.locator('.chart-grid canvas').count(), 5, '5 canvases after theme change');
  await t.screenshot('e2e-16-dark-dashboard.png');

  // Reload keeps dark theme and charts
  await page.reload({ waitUntil: 'load' });
  await waitDashboardReady(page);
  assertEq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'dark theme persisted after reload');
  assertEq(await page.evaluate(() => window.FinLens.app.getState().settings.theme), 'dark', 'dark setting persisted after reload');
  assertEq(await chartCount(page), 5, '5 charts after reload in dark');

  // Reports charts rebuild in dark theme
  await navTo(t, 'reports');
  await page.waitForSelector('.report-chart-grid');
  await page.waitForFunction(() => ['report-income-expense', 'report-net', 'report-rent-tiffin', 'report-category-trends'].every((id) => { const c = document.getElementById(id); return c && window.Chart && Chart.getChart(c); }), null, { timeout: 8000 });
  assertEq(await page.locator('.report-chart-grid canvas').count(), 4, 'reports 4 charts in dark theme');
  assertEq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'theme stays dark on reports');

  // Settings radio card reflects dark; toggle back to system via settings radio
  await navTo(t, 'settings');
  await page.waitForSelector('input[name="theme-radio"]');
  assert(await page.isChecked('input[name="theme-radio"][value="dark"]'), 'settings dark radio checked');
  await page.check('input[name="theme-radio"][value="system"]');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'system', null, { timeout: 4000 });
  assertEq(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light', 'system resolves back to light');
  await page.reload({ waitUntil: 'load' });
  await navTo(t, 'settings');
  await page.waitForSelector('input[name="theme-radio"]');
  assert(await page.isChecked('input[name="theme-radio"][value="system"]'), 'settings system radio checked after reload');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  assertEq(await chartCount(page), 5, '5 charts back in system theme');

  // Cycle back to light through the toggle: system -> light -> dark -> system
  await page.click('#theme-toggle');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'light', null, { timeout: 4000 });
  await page.click('#theme-toggle');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'dark', null, { timeout: 4000 });
  await page.click('#theme-toggle');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.theme === 'system', null, { timeout: 4000 });
  await page.waitForFunction(() => !!window.Chart && !!Chart.getChart(document.getElementById('chart-income-expense')), null, { timeout: 5000 });
  assertEq(await chartCount(page), 5, '5 charts after full theme cycle');
});

/* ----- E2E-17 ----- */
test('E2E-17', 'Settings: date order, backup export/import, statement delete and clear-all with CLEAR confirmation', async (t) => {
  const page = t.page;
  await loadSample(t);
  await navTo(t, 'settings');
  await page.waitForSelector('.settings-grid');
  const settingsText = await page.locator('#view-root').innerText();
  assertIncludes(settingsText, 'Size', 'storage size label');
  assertIncludes(settingsText, 'Storage & backup', 'storage/backup card heading');
  assertTextIncludes(settingsText, 'Saved in local MySQL. Nothing leaves this computer.', 'MySQL storage description');
  assertIncludes(settingsText, '3 statements · 0 rules · 0 custom categories', 'storage summary counts');
  assertNotIncludes(settingsText, 'statement(s)', 'summary counts use natural plurals');
  assertTextIncludes(settingsText, 'Processing · Browser + local server', 'about processing note');
  assertTextIncludes(settingsText, 'Network · Local only (127.0.0.1)', 'about network note');
  assertNotIncludes(settingsText, 'Theme choice', 'redundant theme choice row removed');
  assertNotIncludes(settingsText, 'How FinLens defines your totals', 'old definitions heading removed');
  assertIncludes(settingsText, 'MySQL database finlens_e2e', 'about storage database');
  assertNotIncludes(settingsText, 'localStorage');
  assertNotIncludes(settingsText, '5 MB');
  assertNotIncludes(settingsText, 'in this browser');
  assert(await page.locator('#settings-storage-info').isVisible(), 'MySQL storage info visible');
  assert(await page.locator('#settings-db-status').isVisible(), 'MySQL status chip visible');
  assertEq((await page.locator('#storage-engine').innerText()).trim(), 'MySQL', 'engine shown');
  assertEq((await page.locator('#storage-database').innerText()).trim(), 'finlens_e2e', 'database shown');
  assertMatch((await page.locator('#storage-server').innerText()).trim(), /^127\.0\.0\.1:\d+$/, 'server host:port shown');
  assertMatch((await page.locator('#storage-bytes').innerText()).trim(), /\d/, 'storage bytes shown');
  assertNotIncludes(await page.locator('#storage-updated').innerText(), '—', 'last saved timestamp shown');
  assertEq(await page.locator('.stmt-delete').count(), 3, '3 statements listed');

  // Date order radio persists
  await page.check('input[name="dateorder-radio"][value="MDY"]');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.dateOrder === 'MDY', null, { timeout: 4000 });
  await page.reload({ waitUntil: 'load' });
  await navTo(t, 'settings');
  await page.waitForSelector('input[name="dateorder-radio"]');
  assert(await page.isChecked('input[name="dateorder-radio"][value="MDY"]'), 'MDY radio checked after reload');
  await page.check('input[name="dateorder-radio"][value="DMY"]');
  await page.waitForFunction(() => window.FinLens.app.getState().settings.dateOrder === 'DMY', null, { timeout: 4000 });

  // Backup export
  const backupDl = await exportOnce(page, () => page.click('#settings-backup-export'));
  assertMatch(backupDl.suggestedFilename(), /^FinLens_Backup_\d{4}-\d{2}-\d{2}\.json$/, 'backup filename');
  const backupAbs = await saveDownload(backupDl, 'test-results/e2e/backup.json');
  const backup = JSON.parse(fs.readFileSync(backupAbs, 'utf8'));
  assertEq(backup.schemaVersion, 1, 'backup schema version');
  assertEq(backup.statements.length, 3, 'backup contains 3 statements');
  assertEq(backup.statements.reduce((n, s) => n + s.transactions.length, 0), 79, 'backup contains 79 transactions');
  assertEq(backup.settings.dateOrder, 'DMY', 'backup contains date order setting');

  // Delete November statement with confirmation
  const novRow = page.locator('tr', { hasText: 'Sample_HDFC_Nov_2025.csv' });
  assertEq(await novRow.count(), 1, 'November statement row found');
  await novRow.locator('.stmt-delete').click();
  await waitModal(page);
  assertEq(await modalTitle(page), 'Delete this statement?', 'delete statement confirm title');
  const delModalText = await page.locator('#modal-root .modal').innerText();
  assertIncludes(delModalText, 'Sample_HDFC_Nov_2025.csv', 'delete confirm names file');
  assertIncludes(delModalText, '26 transactions', 'delete confirm names txn count');
  await page.click('#app-confirm-btn');
  await waitModalClosed(page);
  await page.waitForFunction(() => window.FinLens.app.getState().statements.length === 2, null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelectorAll('.stmt-delete').length === 2, null, { timeout: 5000 });
  let st = await getState(page);
  assert(!st.statements.some((s) => s.meta.reportMonth === '2025-11'), 'November statement removed from state');
  assertEq(await page.locator('.stmt-delete').count(), 2, 'settings shows 2 statements');
  await navTo(t, 'dashboard');
  await waitDashboardReady(page);
  const optsAfterDelete = await page.locator('#month-select option').allInnerTexts();
  assertEq(optsAfterDelete.length, 2, 'month selector has 2 months after delete');
  assert(!optsAfterDelete.some((o) => o.includes('November 2025')), 'November removed from month selector');
  assertEq(await page.locator('#month-select').inputValue(), '2025-12', 'active month remains December');
  await assertStats(page, DEC_STATS, 'Dec after statement delete');
  assertEq(await page.locator('.pending-item').count(), 3, 'pending count recalculated after delete');

  // Import backup restores deleted statement after confirmation
  await navTo(t, 'settings');
  await page.waitForSelector('#settings-backup-file', { state: 'attached' });
  await page.setInputFiles('#settings-backup-file', backupAbs);
  await waitModal(page);
  assertEq(await modalTitle(page), 'Replace data with this backup?', 'backup import confirm title');
  const importText = await page.locator('#modal-root .modal').innerText();
  assertIncludes(importText, '3 statements', 'backup import confirm statement count');
  assertIncludes(importText, '79 transactions', 'backup import confirm txn count');
  assertTextIncludes(importText, 'replaces everything currently in MySQL', 'backup import confirm mentions MySQL');
  assertIncludes(await page.locator('#app-confirm-btn').innerText(), 'Use this backup', 'backup import confirm label');
  await page.click('#app-confirm-btn');
  await waitModalClosed(page);
  await page.waitForFunction(() => window.FinLens.app.getState().statements.length === 3, null, { timeout: 5000 });
  await waitDashboardReady(page);
  assertEq(await page.locator('#month-select option').count(), 3, 'month selector restored to 3 months');
  assertIncludes(await page.locator('#toast-root').innerText(), 'Backup restored · 3 statements', 'backup import toast');

  // Clear all data: disabled until CLEAR typed
  await navTo(t, 'settings');
  await page.waitForSelector('#settings-clear');
  await page.click('#settings-clear');
  await waitModal(page);
  assertEq(await modalTitle(page), 'Clear all data?', 'clear data modal title');
  assertIncludes(await page.locator('#modal-root .modal').innerText(), 'Removes everything from MySQL. This cannot be undone.', 'clear confirm mentions MySQL');
  assertIncludes(await page.locator('#modal-root .modal').innerText(), 'Export a backup first if you might need this data.', 'clear confirm backup reminder');
  assert(await page.locator('#clear-confirm-btn').isDisabled(), 'clear button disabled before typing CLEAR');
  await page.fill('#clear-confirm-input', 'CLEAR');
  assert(!(await page.locator('#clear-confirm-btn').isDisabled()), 'clear button enabled after typing CLEAR');
  await page.click('#clear-confirm-btn');
  await page.waitForSelector('#onboard-sample', { timeout: 6000 });
  assert(await page.locator('#onboard-sample').isVisible(), 'onboarding shown after clear all data');
  st = await getState(page);
  assertEq(st.statements.length, 0, 'statements cleared');
  assertEq(st.rules.length, 0, 'rules cleared');
  assertEq(st.customCategories.length, 0, 'custom categories cleared');
  assertEq(st.settings.activeMonth, null, 'active month cleared');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#onboard-sample', { timeout: 6000 });
  assert(await page.locator('#onboard-sample').isVisible(), 'onboarding persists after reload');
  assert(await page.locator('#month-picker-wrap').isHidden(), 'month picker hidden on cleared workspace');
});

/* ----- E2E-18 ----- */
test('E2E-18', 'Mobile 390x844: drawer navigation, stacked cards, no horizontal overflow, usable modal', async (t) => {
  const page = t.page;
  const noOverflow = async (label) => {
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: window.innerWidth }));
    assert(m.sw <= m.iw + 1, `${label}: documentElement.scrollWidth ${m.sw} <= innerWidth ${m.iw}`);
    assert(m.bw <= m.iw + 1, `${label}: body.scrollWidth ${m.bw} <= innerWidth ${m.iw}`);
  };
  await openApp(t);
  await noOverflow('onboarding mobile');
  await page.click('#onboard-sample');
  await waitDashboardReady(page);
  await page.waitForTimeout(350);
  await noOverflow('dashboard mobile');
  await t.screenshot('e2e-18-mobile-dashboard.png');

  // Cards stack in one column at 390px
  const layout = await page.evaluate(() => {
    const iw = window.innerWidth;
    const rects = (sel) => Array.from(document.querySelectorAll(sel)).map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; });
    return { iw, stat: rects('.stat-card'), charts: rects('.chart-card') };
  });
  assertGreater(layout.stat.length, 7, 'stat cards present');
  assert(layout.stat.every((r) => r.left >= -1 && r.right <= layout.iw + 1), 'stat cards fit viewport width');
  assert(layout.stat[1].top >= layout.stat[0].bottom - 1, 'stat cards stack vertically at 390px');
  assert(layout.charts.length >= 4, 'chart cards present');
  assert(layout.charts.every((r) => r.left >= -1 && r.right <= layout.iw + 1), 'chart cards fit viewport width');
  assert(layout.charts[1].top >= layout.charts[0].bottom - 1, 'chart cards stack vertically');
  assert(!(await page.locator('#sidebar').evaluate((el) => el.classList.contains('open'))), 'drawer closed initially on mobile');
  const closedBox = await page.locator('#sidebar').boundingBox();
  assert(closedBox && closedBox.x + closedBox.width <= 1, `drawer is off-canvas while closed (box ${closedBox && JSON.stringify(closedBox)})`);

  // Hamburger opens drawer; nav works; drawer closes
  assert(await page.locator('#menu-toggle').isVisible(), 'hamburger visible on mobile');
  await page.click('#menu-toggle');
  await page.waitForFunction(() => document.getElementById('sidebar').classList.contains('open'), null, { timeout: 3000 });
  assert(!(await page.locator('#sidebar-backdrop').getAttribute('hidden') !== null), 'drawer backdrop shown');
  assert(await page.locator('#sidebar-close').isVisible(), 'drawer close button visible when open');
  await page.waitForTimeout(260);
  await t.screenshot('e2e-18-mobile-drawer.png');
  await page.click('#main-nav [data-view="transactions"]');
  await page.waitForFunction(() => document.getElementById('view-title').textContent.trim() === 'Transactions' && !document.getElementById('sidebar').classList.contains('open'), null, { timeout: 5000 });
  assertEq(await page.locator('#sidebar-backdrop').getAttribute('hidden') !== null, true, 'backdrop hidden after navigation');
  await page.waitForSelector('#transactions-search');
  await noOverflow('transactions mobile');

  // Close button closes drawer
  await page.click('#menu-toggle');
  await page.waitForFunction(() => document.getElementById('sidebar').classList.contains('open'), null, { timeout: 3000 });
  await page.click('#sidebar-close');
  await page.waitForFunction(() => !document.getElementById('sidebar').classList.contains('open'), null, { timeout: 3000 });
  // Escape closes drawer
  await page.click('#menu-toggle');
  await page.waitForFunction(() => document.getElementById('sidebar').classList.contains('open'), null, { timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('sidebar').classList.contains('open'), null, { timeout: 3000 });

  // No horizontal overflow across all views
  const views = [
    ['upload', '#dropzone'],
    ['transactions', '#transactions-search'],
    ['categories', '.category-grid'],
    ['reports', '.report-chart-grid'],
    ['settings', '.settings-grid'],
    ['dashboard', '.stat-grid']
  ];
  for (const [view, sel] of views) {
    await page.evaluate((v) => window.FinLens.app.navigate(v), view);
    await page.waitForFunction((expected) => { const el = document.getElementById('view-title'); return el && document.getElementById('view-root').querySelector(expected); }, sel, { timeout: 6000 });
    await page.waitForTimeout(320);
    if (view === 'dashboard') await waitDashboardReady(page);
    if (view === 'reports') await page.waitForTimeout(500);
    await noOverflow(view + ' mobile');
  }

  // Pending edit modal usable on mobile
  const editBtn = page.locator('[data-pending-edit]').first();
  assert(await editBtn.isVisible(), 'pending Categorize button visible on mobile dashboard');
  await editBtn.click();
  await waitModal(page);
  const modalBox = await page.locator('#modal-root .modal').boundingBox();
  assert(modalBox && modalBox.x >= 0 && modalBox.x + modalBox.width <= 391, `modal fits mobile viewport horizontally (x=${modalBox && modalBox.x}, w=${modalBox && modalBox.width})`);
  assert(modalBox.y >= 0, 'modal starts within viewport');
  assert(await page.locator('#edit-save').isVisible(), 'modal save button visible');
  await page.selectOption('#edit-cat-select', 'personal-transfers');
  assert(await page.locator('#edit-save').isEnabled(), 'modal save button enabled');
  await noOverflow('modal open mobile');
  await closeModal(page);
  await noOverflow('dashboard after modal mobile');
}, { viewport: { width: 390, height: 844 } });

/* ----- E2E-19 ----- */
test('E2E-19', 'Server required: file:// shows connection error, offline route abort recovers via Retry, clear failure leaves data intact', async (t) => {
  const page = t.page;

  // 1) file:// is no longer supported: index.html loads but API persistence needs the HTTP server
  await page.goto(t.fileUrl, { waitUntil: 'load' });
  await page.waitForSelector('#connection-error', { timeout: 10000 });
  assert(await page.locator('#connection-error').isVisible(), 'file:// shows connection error panel');
  const fileErrText = await page.locator('#connection-error').innerText();
  assertIncludes(fileErrText, "Can't reach the local server", 'file:// error heading');
  assertTextIncludes(fileErrText, 'local FinLens server', 'file:// error mentions local server');
  assertTextIncludes(fileErrText, 'MySQL', 'file:// error mentions MySQL');
  assertIncludes(fileErrText, 'npm start', 'file:// error includes npm start hint');
  assertIncludes(await page.locator('#retry-connect').innerText(), 'Retry', 'retry button short label');
  assert(await page.locator('#retry-connect').isVisible(), 'file:// retry button visible');
  assertEq(await page.locator('#onboard-sample').count(), 0, 'file:// onboarding not shown while disconnected');
  assertEq(await page.locator('.stat-grid').count(), 0, 'file:// no dashboard while disconnected');
  assertIncludes(await page.locator('#view-title').innerText(), 'Connection error', 'file:// header shows connection error');
  await t.screenshot('e2e-19-file-connection-error.png');
  await page.click('#retry-connect');
  await page.waitForSelector('#connection-error', { timeout: 10000 });
  assert(await page.locator('#retry-connect').isVisible(), 'retry button reappears after failed file:// retry');

  // 2) Served app with /api/state unreachable: connection error + Retry recovers when API is reachable
  await page.route('**/api/state', (route) => route.abort());
  await page.goto(t.baseUrl + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#connection-error', { timeout: 10000 });
  const servedErr = await page.locator('#connection-error').innerText();
  assertTextIncludes(servedErr, 'Could not reach the local FinLens server', 'offline error explains server unreachable');
  assertIncludes(servedErr, 'npm start', 'offline error includes setup hint');
  assertEq(await page.locator('#onboard-sample').count(), 0, 'offline: onboarding hidden');
  const offlineState = await page.evaluate(() => ({ status: window.FinLens.app.getConnectionStatus(), storage: window.FinLens.app.getStorageInfo() }));
  assertEq(offlineState.status, 'error', 'app connection status error');
  assertEq(offlineState.storage, null, 'no storage info while offline');
  await t.screenshot('e2e-19-offline.png');
  await page.unroute('**/api/state');
  await page.click('#retry-connect');
  await page.waitForSelector('#onboard-sample', { timeout: 10000 });
  assertEq(await page.locator('#connection-error').count(), 0, 'connection error cleared after retry');
  const readyState = await page.evaluate(() => ({ status: window.FinLens.app.getConnectionStatus(), info: window.FinLens.app.getStorageInfo() }));
  assertEq(readyState.status, 'ready', 'app ready after retry');
  assert(readyState.info && readyState.info.engine === 'mysql', 'storage info engine mysql after retry');
  assertEq(readyState.info && readyState.info.database, 'finlens_e2e', 'storage info database finlens_e2e');

  // 3) Real MySQL flow works after recovery
  await page.click('#onboard-sample');
  await waitDashboardReady(page);
  await assertStats(page, DEC_STATS, 'served sample Dec 2025');
  assertEq(await page.locator('.pending-item').count(), 3, 'sample pending items loaded through MySQL');

  // 4) Clear failure (PUT /api/state aborted): error toast, modal stays, data unchanged
  await navTo(t, 'settings');
  await page.waitForSelector('#settings-clear');
  await page.route('**/api/state', (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
  await page.click('#settings-clear');
  await waitModal(page);
  await page.fill('#clear-confirm-input', 'CLEAR');
  await page.click('#clear-confirm-btn');
  await page.waitForFunction(() => {
    const b = document.querySelector('#clear-confirm-btn');
    const toast = document.querySelector('#toast-root');
    return b && !b.disabled && toast && /local FinLens server/i.test(toast.textContent);
  }, null, { timeout: 8000 });
  const failToast = await page.locator('#toast-root').innerText();
  assertIncludes(failToast, 'Could not reach the local FinLens server', 'clear failure error toast');
  assertEq(await page.locator('#modal-root .modal').count(), 1, 'clear modal stays open after save failure');
  let st = await getState(page);
  assertEq(st.statements.length, 3, 'statements unchanged after failed clear');
  assertEq(st.settings.activeMonth, '2025-12', 'active month unchanged after failed clear');
  await t.screenshot('e2e-19-clear-failure.png');

  // 5) Retry after the API is reachable clears through MySQL and persists after reload
  await page.unroute('**/api/state');
  await page.click('#clear-confirm-btn');
  await page.waitForSelector('#onboard-sample', { timeout: 10000 });
  st = await getState(page);
  assertEq(st.statements.length, 0, 'statements cleared after retry');
  assertEq(st.settings.activeMonth, null, 'active month reset after clear');
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#onboard-sample', { timeout: 10000 });
  assert(await page.locator('#onboard-sample').isVisible(), 'cleared workspace persists in MySQL after reload');
  t.notes.push('E2E-19: file:// connection error + retry verified; offline /api/state retry recovery verified; clear failure left data intact and retry cleared MySQL.');
}, { allowedConsoleErrors: [/Failed to load resource/i, /Failed to fetch/i, /net::ERR/i, /Fetch API cannot load/i, /URL scheme/i, /CORS/i] });

/* ----- E2E-20 ----- */
test('E2E-20', 'Programmatic PDF export guard: exportPdf with pending clarifications returns ok:false and creates no download', async (t) => {
  const page = t.page;
  await loadSample(t);
  let downloadCount = 0;
  page.on('download', () => { downloadCount += 1; });
  const result = await page.evaluate(() => {
    const res = window.FinLens.app.exportPdf('2025-12');
    return {
      ok: res && res.ok,
      code: res && res.error && res.error.code,
      message: res && res.error && res.error.message,
      pendingCount: res && res.error && res.error.pendingCount
    };
  });
  assertEq(result.ok, false, 'exportPdf returns ok:false');
  assertEq(result.code, 'unresolved_clarifications', 'exportPdf error code');
  assertIncludes(result.message, 'Resolve 3 pending clarifications before generating the final PDF report.', 'exportPdf error message');
  assertEq(result.pendingCount, 3, 'exportPdf reports pendingCount 3');
  await page.waitForTimeout(600);
  assertEq(downloadCount, 0, 'no download event triggered by guarded exportPdf');
  assertIncludes(await page.locator('#toast-root').innerText(), 'Resolve 3 pending clarifications', 'guard error toast shown');
  const st = await getState(page);
  const pending = await page.evaluate(() => window.FinLens.calculations.summarizeMonth(window.FinLens.app.getState(), '2025-12').pendingCount);
  assertEq(pending, 3, 'state still has 3 pending clarifications');
  assert(await page.locator('#pending-panel').isVisible(), 'pending panel still visible');
  assert(await page.locator('#dash-pdf').isDisabled(), 'PDF button still disabled in UI');
  assertEq(st.settings.activeMonth, '2025-12', 'active month unchanged');
});
