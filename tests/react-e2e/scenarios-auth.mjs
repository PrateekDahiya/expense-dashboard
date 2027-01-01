/* React E2E scenarios R25Ã¢â‚¬â€œR28: authentication, admin user management and account isolation */
import {
  test, openAuth, waitAuthReady, waitAdminReady, waitAppReady, waitDashboardReady, waitGrid, waitModalClosed,
  assertStats, getState, waitState, apiLogin, noHorizontalOverflow,
  DEC_STATS, assert, assertEq, assertIncludes, assertTextIncludes, assertNotIncludes
} from './harness.mjs';

async function setupAdminViaUi(page, { name, email, password }) {
  await page.waitForSelector('[data-testid="auth-mode-setup"]', { timeout: 10000 });
  if (name) await page.fill('[data-testid="auth-name"]', name);
  await page.fill('[data-testid="auth-email"]', email);
  await page.fill('[data-testid="auth-password"]', password);
  await page.fill('[data-testid="auth-confirm"]', password);
  await page.click('[data-testid="setup-admin-submit"]');
  await waitAdminReady(page);
}

async function registerViaUi(page, { name, email, password }) {
  await page.waitForSelector('[data-testid="auth-screen"]');
  if (!(await page.locator('[data-testid="auth-mode-register"]').count())) {
    await page.click('[data-testid="auth-switch-register"]');
  }
  await page.waitForSelector('[data-testid="auth-mode-register"]');
  if (name) await page.fill('[data-testid="auth-name"]', name);
  await page.fill('[data-testid="auth-email"]', email);
  await page.fill('[data-testid="auth-password"]', password);
  await page.fill('[data-testid="auth-confirm"]', password);
  await page.click('[data-testid="auth-submit"]');
}

async function loginViaUi(page, { email, password }) {
  await page.waitForSelector('[data-testid="auth-screen"]');
  if (!(await page.locator('[data-testid="auth-mode-login"]').count())) {
    await page.click('[data-testid="auth-switch-login"]');
  }
  await page.waitForSelector('[data-testid="auth-mode-login"]');
  await page.fill('[data-testid="auth-email"]', email);
  await page.fill('[data-testid="auth-password"]', password);
  await page.click('[data-testid="auth-submit"]');
}

async function openProfileMenu(page) {
  const visible = await page.locator('[data-testid="logout-btn"]').isVisible().catch(() => false);
  if (visible) return;
  await page.click('[data-testid="profile-menu-btn"]');
  await page.waitForSelector('[data-testid="profile-menu"]', { timeout: 4000 });
}

async function logoutUser(page) {
  await openProfileMenu(page);
  await page.click('[data-testid="logout-btn"]');
  await waitAuthReady(page);
}

async function findUserRow(page, email) {
  const root = '[data-testid="admin-users-table"]';
  const rowSel = root + ' [data-testid^="admin-user-row-"]';
  await page.waitForFunction((e) => {
    return Array.from(document.querySelectorAll('[data-testid="admin-users-table"] [data-testid^="admin-user-row-"]'))
      .some((r) => r.getAttribute('data-email') === e || (r.textContent || '').includes(e));
  }, email, { timeout: 10000 });
  const row = page.locator(rowSel).filter({ hasText: email }).first();
  const testId = await row.getAttribute('data-testid');
  return { row, id: String(testId || '').replace('admin-user-row-', '') };
}

/* ----- R25 ----- */
test('R25', 'First-run admin setup, admin-only shell without financial UI, /api/state forbidden for admin, logout and login', async (t) => {
  const page = t.page;
  await openAuth(t);
  await page.waitForSelector('[data-testid="auth-mode-setup"]');
  const screenText = await page.locator('[data-testid="auth-screen"]').innerText();
  assertTextIncludes(screenText, 'administrator', 'setup screen mentions administrator');
  assertTextIncludes(screenText, 'manage users only', 'setup screen explains admin role');
  assertTextIncludes(screenText, 'cannot view', 'setup screen explains no transaction access');
  assert(await page.locator('[data-testid="auth-setup-notice"]').isVisible(), 'admin setup notice visible');
  assert(await page.locator('[data-testid="auth-switch-login"]').isVisible(), 'switch to login visible');
  assert(await page.locator('[data-testid="auth-switch-register"]').isVisible(), 'switch to register visible');
  assertEq(await page.locator('select[name="role"], [data-testid="auth-role"]').count(), 0, 'no role selector on auth screen');

  await page.fill('[data-testid="auth-email"]', 'admin@finlens.test');
  await page.fill('[data-testid="auth-password"]', 'short');
  await page.fill('[data-testid="auth-confirm"]', 'short');
  await page.click('[data-testid="setup-admin-submit"]');
  await page.waitForSelector('[data-testid="auth-error"]');
  assertIncludes(await page.locator('[data-testid="auth-error"]').innerText(), '8', 'client password length validation');

  await page.fill('[data-testid="auth-password"]', 'admin-pass-123');
  await page.fill('[data-testid="auth-confirm"]', 'different-pass');
  await page.click('[data-testid="setup-admin-submit"]');
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="auth-error"]');
    return !!(el && el.textContent.includes('do not match'));
  }, null, { timeout: 3000 });

  await page.fill('[data-testid="auth-name"]', 'Admin One');
  await page.fill('[data-testid="auth-confirm"]', 'admin-pass-123');
  await page.click('[data-testid="setup-admin-submit"]');
  await waitAdminReady(page);

  const admin = await findUserRow(page, 'admin@finlens.test');
  const rowText = await admin.row.innerText();
  assertIncludes(rowText, 'Admin One', 'admin name in table');
  assertIncludes(rowText, 'Admin', 'admin role badge');
  assertIncludes(rowText, 'Active', 'admin active status');
  assertNotIncludes(rowText, 'Never', 'admin last login recorded after setup session');

  assertEq(await page.locator('[data-testid="nav-dashboard"]').count(), 0, 'admin has no dashboard nav');
  assertEq(await page.locator('[data-testid="month-filter-btn"]').count(), 0, 'admin has no month filter');
  assertEq(await page.locator('.stat-grid').count(), 0, 'admin has no stat cards');
  assertEq(await page.locator('[data-testid="view-root"]').count(), 0, 'admin does not render user shell');
  const summaryText = await page.locator('[data-testid="admin-summary"]').innerText();
  assertIncludes(summaryText, 'Total users', 'admin summary total users chip');
  assertIncludes(summaryText, 'Admins', 'admin summary admins chip');
  assertIncludes(summaryText, 'Disabled', 'admin summary disabled chip');
  const adminInfo = await page.evaluate(() => ({
    user: window.FinLens.react.getUser(),
    state: window.FinLens.react.getState(),
    hash: window.location.hash
  }));
  assert(adminInfo.user && adminInfo.user.role === 'admin', 'getUser exposes admin user');
  assertEq(adminInfo.state, null, 'getState null for admin (no state loaded)');
  assertEq(adminInfo.hash, '#/users', 'admin hash route');
  const adminViewText = await page.locator('[data-testid="admin-view"]').innerText();
  assertNotIncludes(adminViewText, 'Ã¢â€šÂ¹', 'admin view shows no currency amounts');

  const apiResults = await page.evaluate(async () => {
    const out = {};
    const state = {
      schemaVersion: 1, statements: [], customCategories: [], rules: [],
      settings: { theme: 'system', dateOrder: 'DMY', activeMonth: null, accountLabel: '', selectedMonths: [], sidebarMode: 'expanded' }
    };
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const init = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
      if (method === 'PUT') {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify({ state });
      }
      const r = await fetch('/api/state', init);
      let body = null;
      try { body = await r.json(); } catch (e) { body = null; }
      out[method] = { status: r.status, code: body && body.error && body.error.code };
    }
    return out;
  });
  for (const method of ['GET', 'PUT', 'DELETE']) {
    assertEq(apiResults[method].status, 403, `admin /api/state ${method} returns 403`);
    assertEq(apiResults[method].code, 'forbidden', `admin /api/state ${method} forbidden code`);
  }

  await page.click('[data-testid="admin-logout"]');
  await waitAuthReady(page);
  await page.waitForSelector('[data-testid="auth-mode-login"]');
  assertEq(await page.locator('[data-testid="auth-switch-admin"]').count(), 0, 'admin setup switch hidden once an admin exists');

  await page.fill('[data-testid="auth-email"]', 'admin@finlens.test');
  await page.fill('[data-testid="auth-password"]', 'wrong-password');
  await page.click('[data-testid="auth-submit"]');
  await page.waitForSelector('[data-testid="auth-error"]');
  assertIncludes(await page.locator('[data-testid="auth-error"]').innerText(), 'Invalid email or password', 'generic invalid credentials error');

  await page.fill('[data-testid="auth-password"]', 'admin-pass-123');
  await page.click('[data-testid="auth-submit"]');
  await waitAdminReady(page);
  await findUserRow(page, 'admin@finlens.test');
}, { noAuth: true, allowedConsoleErrors: [/Failed to load resource: the server responded with a status of (401|403|409)/] });

/* ----- R26 ----- */
test('R26', 'Register user A, add sample data, user B gets an empty isolated workspace, switching back to A restores A data', async (t) => {
  const page = t.page;
  await openAuth(t);
  await registerViaUi(page, { name: 'User A', email: 'a@finlens.test', password: 'user-a-pass-123' });
  await waitAppReady(page);
  assert(await page.locator('[data-testid="onboarding"]').isVisible(), 'user A onboarding visible');
  const cardText = await page.locator('[data-testid="sidebar-user"]').innerText();
  assertIncludes(cardText, 'User A', 'sidebar user card name');
  assertIncludes(cardText, 'User', 'sidebar user card role');
  assertEq(await page.locator('[data-testid="logout-btn"]').count(), 0, 'sign out hidden until profile menu opens');
  await page.click('[data-testid="profile-menu-btn"]');
  await page.waitForSelector('[data-testid="profile-menu"]');
  assertEq(await page.locator('[data-testid="profile-menu-btn"]').getAttribute('aria-expanded'), 'true', 'profile menu expanded');
  const menuText = await page.locator('[data-testid="profile-menu"]').innerText();
  assertIncludes(menuText, 'a@finlens.test', 'profile menu email');
  assertIncludes(menuText, 'User', 'profile menu role');
  assert(await page.locator('[data-testid="logout-btn"]').isVisible(), 'sidebar sign out button visible in profile menu');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('[data-testid="profile-menu"]'), null, { timeout: 3000 });
  assertEq(await page.locator('[data-testid="profile-menu-btn"]').getAttribute('aria-expanded'), 'false', 'profile menu collapsed after Escape');
  await page.click('[data-testid="profile-menu-btn"]');
  await page.waitForSelector('[data-testid="profile-menu"]');
  await page.locator('[data-testid="dash-month-title"], [data-testid="onboarding"]').first().click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="profile-menu"]'), null, { timeout: 3000 });

  await page.click('[data-testid="onboard-sample"]');
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await assertStats(page, DEC_STATS, 'User A Dec stats');
  assertEq((await getState(page)).statements.length, 3, 'User A has sample statements');

  await logoutUser(page);
  await page.waitForSelector('[data-testid="auth-screen"]');
  await registerViaUi(page, { name: 'User B', email: 'b@finlens.test', password: 'user-b-pass-123' });
  await waitAppReady(page);
  assert(await page.locator('[data-testid="onboarding"]').isVisible(), 'user B onboarding visible (empty workspace)');
  assertEq(await page.locator('.stat-grid').count(), 0, 'user B has no dashboard stats');
  const bState = await getState(page);
  assertEq(bState.statements.length, 0, 'user B sees no statements');
  assertEq(bState.rules.length, 0, 'user B sees no rules');
  assertEq(bState.customCategories.length, 0, 'user B sees no custom categories');
  const bApiText = await page.evaluate(async () => {
    const r = await fetch('/api/state', { credentials: 'same-origin' });
    return await r.text();
  });
  assertNotIncludes(bApiText, 'Sample_HDFC', 'user B API state does not expose user A statements');
  assertNotIncludes(bApiText, '2025-12', 'user B API state has no user A month data');

  await logoutUser(page);
  await loginViaUi(page, { email: 'a@finlens.test', password: 'user-a-pass-123' });
  await waitAppReady(page);
  await waitDashboardReady(page);
  await waitGrid(page, 'dashboard-history', 1);
  await assertStats(page, DEC_STATS, 'User A restored Dec stats');
  assertEq((await getState(page)).statements.length, 3, 'User A data restored after re-login');
  assertIncludes(await page.locator('[data-testid="sidebar-user"]').innerText(), 'User A', 'User A sidebar card restored');
}, { noAuth: true, allowedConsoleErrors: [/Failed to load resource: the server responded with a status of (401|403|409)/] });

/* ----- R27 ----- */
test('R27', 'Admin creates user, resets password, disables/enables, deletes user; self and last-admin guards shown', async (t) => {
  const page = t.page;
  await openAuth(t);
  await setupAdminViaUi(page, { name: 'Admin Two', email: 'admin2@finlens.test', password: 'admin2-pass-123' });
  await findUserRow(page, 'admin2@finlens.test');

  await page.click('[data-testid="admin-add-user"]');
  await page.waitForSelector('[data-testid="admin-modal"]');
  await page.waitForSelector('[data-testid="admin-user-form"]');
  await page.fill('[data-testid="admin-name"]', 'Managed User');
  await page.fill('[data-testid="admin-email"]', 'managed@finlens.test');
  assertEq(await page.locator('[data-testid="admin-password"]').getAttribute('type'), 'password', 'admin password hidden by default');
  await page.click('[data-testid="admin-toggle-password"]');
  assertEq(await page.locator('[data-testid="admin-password"]').getAttribute('type'), 'text', 'admin password show toggle reveals value');
  await page.click('[data-testid="admin-toggle-password"]');
  assertEq(await page.locator('[data-testid="admin-password"]').getAttribute('type'), 'password', 'admin password toggle hides again');
  await page.fill('[data-testid="admin-password"]', 'managed-pass-1');
  assert(await page.locator('[data-testid="admin-password-strength"]').isVisible(), 'admin password strength hint visible');
  await page.selectOption('[data-testid="admin-role"]', 'user');
  await page.click('[data-testid="admin-save"]');
  await waitModalClosed(page);
  const managed = await findUserRow(page, 'managed@finlens.test');
  assertTextIncludes(await managed.row.innerText(), 'Managed User', 'created user row');
  assertIncludes(await managed.row.innerText(), 'User', 'created role user');
  assertIncludes(await managed.row.innerText(), 'Active', 'created active');

  await page.click('[data-testid="admin-add-user"]');
  await page.waitForSelector('[data-testid="admin-user-form"]');
  await page.fill('[data-testid="admin-name"]', 'Duplicate');
  await page.fill('[data-testid="admin-email"]', 'managed@finlens.test');
  await page.fill('[data-testid="admin-password"]', 'managed-pass-9');
  await page.click('[data-testid="admin-save"]');
  await page.waitForSelector('[data-testid="admin-error"]');
  assertTextIncludes(await page.locator('[data-testid="admin-error"]').innerText(), 'already exists', 'duplicate email error shown');
  await page.click('[data-testid="admin-cancel"]');
  await waitModalClosed(page);

  await page.click('[data-testid="admin-reset-' + managed.id + '"]');
  await page.waitForSelector('[data-testid="admin-user-form"]');
  await page.fill('[data-testid="admin-password"]', 'managed-pass-2');
  await page.click('[data-testid="admin-save"]');
  await waitModalClosed(page);

  await page.click('[data-testid="admin-toggle-' + managed.id + '"]');
  await page.waitForFunction((id) => {
    const row = document.querySelector('[data-testid="admin-user-row-' + id + '"]');
    return !!(row && row.textContent.includes('Disabled'));
  }, managed.id, { timeout: 8000 });

  const browser = t.context.browser();
  const probeDisabled = await browser.newContext();
  const disabledLogin = await apiLogin(probeDisabled, t.baseUrl, { email: 'managed@finlens.test', password: 'managed-pass-2' });
  await probeDisabled.close();
  assertEq(disabledLogin.status, 403, 'disabled user login rejected');
  assertEq(disabledLogin.body && disabledLogin.body.error && disabledLogin.body.error.code, 'account_disabled', 'disabled login error code');

  await page.click('[data-testid="admin-toggle-' + managed.id + '"]');
  await page.waitForFunction((id) => {
    const row = document.querySelector('[data-testid="admin-user-row-' + id + '"]');
    return !!(row && row.textContent.includes('Active'));
  }, managed.id, { timeout: 8000 });

  const probeOld = await browser.newContext();
  const oldLogin = await apiLogin(probeOld, t.baseUrl, { email: 'managed@finlens.test', password: 'managed-pass-1' });
  await probeOld.close();
  assertEq(oldLogin.status, 401, 'old password rejected after reset');

  const probeEnabled = await browser.newContext();
  const enabledLogin = await apiLogin(probeEnabled, t.baseUrl, { email: 'managed@finlens.test', password: 'managed-pass-2' });
  await probeEnabled.close();
  assertEq(enabledLogin.status, 200, 'enabled user logs in with reset password');
  assertEq(enabledLogin.body && enabledLogin.body.user && enabledLogin.body.user.role, 'user', 'managed account role stays user');

  await page.click('[data-testid="admin-delete-' + managed.id + '"]');
  await page.waitForSelector('[data-testid="admin-delete-confirm"]');
  const deleteText = await page.locator('[data-testid="admin-modal"]').innerText();
  assertIncludes(deleteText, 'managed@finlens.test', 'delete confirm names user email');
  assertTextIncludes(deleteText, 'workspace data', 'delete confirm warns about workspace data');
  await page.click('[data-testid="admin-confirm-delete"]');
  await waitModalClosed(page);
  await page.waitForFunction((id) => !document.querySelector('[data-testid="admin-user-row-' + id + '"]'), managed.id, { timeout: 8000 });
  const listAfterDelete = await page.evaluate(async () => {
    const r = await fetch('/api/admin/users', { credentials: 'same-origin' });
    return await r.json();
  });
  assertEq(listAfterDelete.users.length, 1, 'only admin remains after delete');
  assertEq(listAfterDelete.users[0].email, 'admin2@finlens.test', 'remaining user is signed-in admin');

  assertTextIncludes(await page.locator('[data-testid="admin-guard-note"]').innerText(), 'at least one active administrator', 'last admin guard note visible');
  const admin = await findUserRow(page, 'admin2@finlens.test');

  await page.click('[data-testid="admin-edit-' + admin.id + '"]');
  await page.waitForSelector('[data-testid="admin-user-form"]');
  await page.selectOption('[data-testid="admin-role"]', 'user');
  await page.click('[data-testid="admin-save"]');
  await page.waitForSelector('[data-testid="admin-error"]');
  assertTextIncludes(await page.locator('[data-testid="admin-error"]').innerText(), 'cannot demote your own', 'self demote guard error shown');
  await page.click('[data-testid="admin-cancel"]');
  await waitModalClosed(page);

  await page.click('[data-testid="admin-toggle-' + admin.id + '"]');
  await page.waitForSelector('[data-testid="admin-error"]');
  assertTextIncludes(await page.locator('[data-testid="admin-error"]').innerText(), 'cannot disable your own', 'self disable guard error shown');
  assertTextIncludes(await page.locator('[data-testid="admin-user-row-' + admin.id + '"]').innerText(), 'Active', 'self admin remains active');

  await page.click('[data-testid="admin-delete-' + admin.id + '"]');
  await page.waitForSelector('[data-testid="admin-delete-confirm"]');
  await page.click('[data-testid="admin-confirm-delete"]');
  await page.waitForSelector('[data-testid="admin-error"]');
  assertTextIncludes(await page.locator('[data-testid="admin-error"]').innerText(), 'cannot delete your own', 'self delete guard error shown');
  await page.click('[data-testid="admin-cancel"]');
  await waitModalClosed(page);
  await findUserRow(page, 'admin2@finlens.test');
}, { noAuth: true, allowedConsoleErrors: [/Failed to load resource: the server responded with a status of (401|403|409)/] });

/* ----- R28 ----- */
test('R28', 'Mobile 390x844: auth screens usable without overflow; admin shell contained table scrolling', async (t) => {
  const page = t.page;
  await openAuth(t);
  await page.waitForSelector('[data-testid="auth-mode-setup"]');
  await page.waitForTimeout(150);
  await noHorizontalOverflow(page, 'auth setup mobile');
  assertEq(await page.locator('[data-testid="auth-password"]').getAttribute('type'), 'password', 'mobile auth password hidden by default');
  await page.click('[data-testid="auth-toggle-password"]');
  assertEq(await page.locator('[data-testid="auth-password"]').getAttribute('type'), 'text', 'mobile auth password toggle shows value');
  await page.click('[data-testid="auth-toggle-password"]');
  assertEq(await page.locator('[data-testid="auth-password"]').getAttribute('type'), 'password', 'mobile auth password toggle hides again');
  assert(await page.locator('[data-testid="auth-password-strength"]').isVisible(), 'mobile auth strength hint visible');
  await t.screenshot('r28-auth-setup-mobile.png');

  await page.click('[data-testid="auth-switch-login"]');
  await page.waitForSelector('[data-testid="auth-mode-login"]');
  await noHorizontalOverflow(page, 'auth login mobile');

  await page.click('[data-testid="auth-switch-admin"]');
  await page.waitForSelector('[data-testid="auth-mode-setup"]');
  await page.fill('[data-testid="auth-name"]', 'Mobile Admin');
  await page.fill('[data-testid="auth-email"]', 'mobile-admin@finlens.test');
  await page.fill('[data-testid="auth-password"]', 'mobile-admin-pass');
  await page.fill('[data-testid="auth-confirm"]', 'mobile-admin-pass');
  await page.click('[data-testid="setup-admin-submit"]');
  await waitAdminReady(page);
  await findUserRow(page, 'mobile-admin@finlens.test');
  await page.waitForTimeout(150);
  await noHorizontalOverflow(page, 'admin mobile');
  const mobileAdminLayout = await page.evaluate(() => {
    const table = document.querySelector('[data-testid="admin-users-table"] table');
    const cards = Array.from(document.querySelectorAll('.admin-user-card')).map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width, text: el.textContent || '' };
    });
    return { table: !!table, cards, iw: window.innerWidth };
  });
  assert(!mobileAdminLayout.table, 'mobile admin hides the desktop table');
  assert(mobileAdminLayout.cards.length > 0, 'mobile admin renders stacked user cards');
  assert(mobileAdminLayout.cards.every((c) => c.left >= -1 && c.right <= mobileAdminLayout.iw + 1 && c.width > 200), 'mobile admin cards fit viewport');
  assert(mobileAdminLayout.cards.some((c) => c.text.includes('mobile-admin@finlens.test')), 'mobile admin card shows full email');
  await t.screenshot('r28-admin-mobile.png');

  await page.click('[data-testid="admin-logout"]');
  await waitAuthReady(page);
  await page.waitForSelector('[data-testid="auth-mode-login"]');
  await noHorizontalOverflow(page, 'auth login after logout mobile');
  await page.click('[data-testid="auth-switch-register"]');
  await page.waitForSelector('[data-testid="auth-mode-register"]');
  await noHorizontalOverflow(page, 'auth register mobile');
  await registerViaUi(page, { name: 'Mobile User', email: 'mobile-user@finlens.test', password: 'mobile-user-pass' });
  await waitAppReady(page);
  assert(await page.locator('[data-testid="onboarding"]').isVisible(), 'mobile registered user reaches onboarding');
  await page.waitForTimeout(200);
  await noHorizontalOverflow(page, 'mobile user onboarding');
}, { viewport: { width: 390, height: 844 }, noAuth: true, allowedConsoleErrors: [/Failed to load resource: the server responded with a status of (401|403|409)/] });
