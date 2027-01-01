/* FinLens React E2E shared harness: assertions, React/AG Grid helpers, scenario registry, runner */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..', '..');
export const E2E_RESULTS_DIR = path.join(ROOT, 'test-results', 'react-e2e');

/* ------------------------------ assertions ------------------------------ */

export function fail(msg) { throw new Error(msg); }
export function assert(cond, msg) { if (!cond) fail(msg); }
export function assertEq(actual, expected, msg) {
  if (actual !== expected) fail(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
export function assertIncludes(haystack, needle, msg) {
  const h = String(haystack === null || haystack === undefined ? '' : haystack);
  if (!h.includes(needle)) fail(`${msg}: expected text to include ${JSON.stringify(needle)}; got ${JSON.stringify(h.slice(0, 700))}`);
}
export function assertTextIncludes(haystack, needle, msg) {
  const norm = (s) => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').toLowerCase();
  if (!norm(haystack).includes(norm(needle))) fail(`${msg}: expected text to include (case/whitespace-insensitive) ${JSON.stringify(needle)}; got ${JSON.stringify(String(haystack).slice(0, 700))}`);
}
export function assertNotIncludes(haystack, needle, msg) {
  const h = String(haystack === null || haystack === undefined ? '' : haystack);
  if (h.includes(needle)) fail(`${msg}: expected text NOT to include ${JSON.stringify(needle)}; got ${JSON.stringify(h.slice(0, 700))}`);
}
export function assertMatch(value, regex, msg) {
  if (!regex.test(String(value))) fail(`${msg}: ${JSON.stringify(String(value).slice(0, 300))} did not match ${regex}`);
}
export function assertGreater(actual, threshold, msg) {
  if (!(Number(actual) > threshold)) fail(`${msg}: expected > ${threshold}, got ${actual}`);
}

/* ------------------------------ shared constants ------------------------------ */

export const DEC_STATS = {
  'Opening Balance': '₹1,56,256.00', 'Total Credits': '₹97,889.00', 'Total Debits': '₹45,045.00',
  'Total Income': '₹94,340.00', 'Total Refunds': '₹1,599.00', 'Total Expenses': '₹45,045.00',
  'Closing Balance': '₹2,09,100.00', 'Net Cash Flow': '+₹52,844.00'
};
export const NOV_STATS = {
  'Opening Balance': '₹1,01,313.00', 'Total Credits': '₹98,229.00', 'Total Debits': '₹43,286.00',
  'Total Income': '₹94,830.00', 'Total Refunds': '₹1,299.00', 'Total Expenses': '₹43,286.00',
  'Closing Balance': '₹1,56,256.00', 'Net Cash Flow': '+₹54,943.00'
};
export const OCT_STATS = {
  'Opening Balance': '₹42,500.00', 'Total Credits': '₹96,819.00', 'Total Debits': '₹38,006.00',
  'Total Income': '₹93,320.00', 'Total Refunds': '₹899.00', 'Total Expenses': '₹38,006.00',
  'Closing Balance': '₹1,01,313.00', 'Net Cash Flow': '+₹58,813.00'
};
export const NOV_DEC_STATS = {
  'Opening Balance': '₹2,57,569.00', 'Total Credits': '₹1,96,118.00', 'Total Debits': '₹88,331.00',
  'Total Income': '₹1,89,170.00', 'Total Refunds': '₹2,898.00', 'Total Expenses': '₹88,331.00',
  'Closing Balance': '₹3,65,356.00', 'Net Cash Flow': '+₹1,07,787.00'
};
export const OCT_DEC_STATS = {
  'Opening Balance': '₹3,00,069.00', 'Total Credits': '₹2,92,937.00', 'Total Debits': '₹1,26,337.00',
  'Total Income': '₹2,82,490.00', 'Total Refunds': '₹3,797.00', 'Total Expenses': '₹1,26,337.00',
  'Closing Balance': '₹4,66,669.00', 'Net Cash Flow': '+₹1,66,600.00'
};
export const JAN_STATS = {
  'Opening Balance': '₹50,000.00', 'Total Credits': '₹97,850.00', 'Total Debits': '₹32,350.00',
  'Total Income': '₹85,000.00', 'Total Refunds': '₹850.00', 'Total Expenses': '₹27,350.00',
  'Closing Balance': '₹1,15,500.00', 'Net Cash Flow': '+₹65,500.00'
};
export const FEB_STATS = {
  'Opening Balance': '₹1,15,500.00', 'Total Credits': '₹91,600.00', 'Total Debits': '₹24,120.00',
  'Total Income': '₹85,000.00', 'Total Refunds': '₹600.00', 'Total Expenses': '₹24,120.00',
  'Closing Balance': '₹1,82,980.00', 'Net Cash Flow': '+₹67,480.00'
};
export const MAR_STATS = {
  'Opening Balance': '₹1,82,980.00', 'Total Credits': '₹85,750.00', 'Total Debits': '₹26,630.00',
  'Total Income': '₹85,000.00', 'Total Refunds': '₹750.00', 'Total Expenses': '₹26,630.00',
  'Closing Balance': '₹2,42,100.00', 'Net Cash Flow': '+₹59,120.00'
};
export const APR_STATS = {
  'Opening Balance': '₹2,42,100.00', 'Total Credits': '₹85,000.00', 'Total Debits': '₹23,500.00',
  'Total Income': '₹85,000.00', 'Total Refunds': '₹0.00', 'Total Expenses': '₹23,500.00',
  'Closing Balance': '₹3,03,600.00', 'Net Cash Flow': '+₹61,500.00'
};

export const CHART_IDS = ['chart-income-expense', 'chart-expense-dist', 'chart-cashflow', 'chart-debit-credit', 'chart-category'];

/* ------------------------------ page helpers ------------------------------ */

export async function waitAppReady(page) {
  await page.waitForFunction(() => {
    const root = document.querySelector('[data-testid="view-root"]');
    if (!root || !root.children.length) return false;
    if (window.FinLens && window.FinLens.react && window.FinLens.react.getState()) return true;
    return false;
  }, null, { timeout: 15000 });
}

export async function openApp(t, opts = {}) {
  const page = t.page;
  const url = t.baseUrl + '/' + (opts.hash || '');
  await page.goto(url, { waitUntil: 'load' });
  await waitAppReady(page);
}

export const E2E_USER = { name: 'E2E User', email: 'e2e-user@finlens.test', password: 'finlens-e2e-pass' };

export async function waitAuthReady(page) {
  await page.waitForSelector('[data-testid="auth-screen"]', { timeout: 15000 });
}

export async function waitAdminReady(page) {
  await page.waitForSelector('[data-testid="admin-view"]', { timeout: 15000 });
  await page.waitForFunction(() => {
    const u = window.FinLens && window.FinLens.react && window.FinLens.react.getUser && window.FinLens.react.getUser();
    return !!(u && u.role === 'admin');
  }, null, { timeout: 10000 });
}

export async function openAuth(t) {
  const page = t.page;
  await page.goto(t.baseUrl + '/', { waitUntil: 'load' });
  await waitAuthReady(page);
}

export async function apiAuthPost(context, baseUrl, path, data) {
  const res = await context.request.post(baseUrl + path, data === undefined ? {} : { data });
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  return { ok: res.ok(), status: res.status(), body };
}

export async function apiRegister(context, baseUrl, user) {
  return apiAuthPost(context, baseUrl, '/api/auth/register', user);
}

export async function apiLogin(context, baseUrl, credentials) {
  return apiAuthPost(context, baseUrl, '/api/auth/login', credentials);
}

export async function apiLogout(context, baseUrl) {
  const res = await context.request.post(baseUrl + '/api/auth/logout');
  let body = null;
  try { body = await res.json(); } catch (e) { body = null; }
  return { ok: res.ok(), status: res.status(), body };
}

export async function waitDashboardReady(page) {
  await page.waitForSelector('.stat-grid', { timeout: 10000 });
  await page.waitForFunction(() => {
    const c = document.querySelector('[data-testid="chart-income-expense"]');
    return !!(c && window.Chart && Chart.getChart(c));
  }, null, { timeout: 10000 });
}

export async function waitGrid(page, tableId, minRows = 1) {
  await page.waitForFunction(({ id, n }) => {
    const api = window.FinLens && window.FinLens.grids && window.FinLens.grids[id];
    return !!(api && api.getDisplayedRowCount() >= n && document.querySelector('[data-testid="' + id + '-grid"] .ag-row'));
  }, { id: tableId, n: minRows }, { timeout: 12000 });
}

export async function loadSample(t) {
  await openApp(t);
  await pageClick(t.page, '[data-testid="onboard-sample"]');
  await waitDashboardReady(t.page);
  await waitGrid(t.page, 'dashboard-history', 1);
}

async function pageClick(page, selector) {
  await page.waitForSelector(selector, { timeout: 10000 });
  await page.click(selector);
}

export async function assertReconciled(page, expectedDetail, prefix) {
  await page.waitForSelector('[data-testid="recon-chip"]', { timeout: 6000 });
  const chip = page.locator('[data-testid="recon-chip"]');
  assert(await chip.isVisible(), `${prefix}: reconciled status chip visible`);
  assertIncludes(await chip.innerText(), 'Reconciled', `${prefix}: chip says Reconciled`);
  assertEq(await page.locator('[data-testid="recon-banner"]').count(), 0, `${prefix}: no persistent reconciled banner`);
  if (expectedDetail) {
    assertIncludes(await chip.getAttribute('title'), expectedDetail, `${prefix}: chip tooltip equation`);
  }
}

export async function readStats(page) {
  return page.locator('.stat-grid .stat-card').evaluateAll((cards) => cards.map((c) => ({
    label: (c.querySelector('.stat-label') && c.querySelector('.stat-label').textContent || '').trim(),
    value: (c.querySelector('.stat-value') && c.querySelector('.stat-value').textContent || '').trim()
  })));
}

export async function assertStats(page, expected, prefix) {
  const stats = await readStats(page);
  assertEq(stats.length, 8, `${prefix}: stat card count`);
  const map = {};
  stats.forEach((s) => { map[s.label] = s.value; });
  for (const [label, value] of Object.entries(expected)) assertEq(map[label], value, `${prefix}: stat "${label}"`);
}

export async function chartCount(page) {
  return page.evaluate((ids) => ids.filter((id) => {
    const c = document.querySelector('[data-testid="' + id + '"]');
    return !!(c && window.Chart && Chart.getChart(c));
  }).length, CHART_IDS);
}

export async function chartTooltipLines(page, testId, index, datasetIndex = 0) {
  return page.evaluate(({ id, index, datasetIndex }) => {
    const chart = Chart.getChart(document.querySelector('[data-testid="' + id + '"]'));
    if (!chart) return null;
    const lines = [];
    chart.tooltip.setActiveElements([{ datasetIndex, index }], { x: 0, y: 0 });
    chart.tooltip.update(true);
    (chart.tooltip.body || []).forEach((b) => (b.lines || []).forEach((l) => lines.push(l)));
    chart.tooltip.setActiveElements([], { x: 0, y: 0 });
    chart.tooltip.update(true);
    return lines;
  }, { id: testId, index, datasetIndex });
}

export async function clickChart(t, id, datasetIndex, index) {
  const page = t.page;
  await page.evaluate((cid) => {
    const el = document.querySelector('[data-testid="' + cid + '"]');
    if (el) el.scrollIntoView({ block: 'center', inline: 'center' });
  }, id);
  await page.waitForTimeout(160);
  const box = await page.locator('[data-testid="' + id + '"]').boundingBox();
  assert(box && box.width > 0 && box.height > 0, `chart ${id} is not visible for clicking`);
  const info = await page.evaluate(({ cid, datasetIndex, index }) => {
    const cv = document.querySelector('[data-testid="' + cid + '"]');
    const chart = window.Chart && Chart.getChart(cv);
    if (!chart) return { error: 'no chart instance' };
    const meta = chart.getDatasetMeta(datasetIndex);
    const el = meta && meta.data ? meta.data[index] : null;
    if (!el) return { error: 'no element at index', count: meta && meta.data ? meta.data.length : 0 };
    let pt = null;
    if (typeof el.getCenterPoint === 'function') { try { pt = el.getCenterPoint(); } catch (e) { /* fallback */ } }
    if (!pt && typeof el.tooltipPosition === 'function') { try { pt = el.tooltipPosition(true); } catch (e) { /* fallback */ } }
    if (!pt) pt = { x: el.x, y: el.y };
    return { x: pt.x, y: pt.y, cw: chart.width || cv.clientWidth, labels: (chart.data.labels || []).slice() };
  }, { cid: id, datasetIndex, index });
  assert(!info.error, `chart ${id} dataset ${datasetIndex} index ${index}: ${info.error}`);
  const scale = box.width / info.cw;
  await page.mouse.click(box.x + info.x * scale, box.y + info.y * scale);
  await page.waitForTimeout(300);
  return info;
}

export async function waitModal(page, testId) {
  const sel = testId ? '[data-testid="' + testId + '"]' : '.modal-backdrop .modal';
  await page.waitForSelector(sel, { timeout: 5000 });
  return sel;
}
export async function modalTitle(page) {
  return (await page.locator('.modal-backdrop .modal h2').first().innerText()).trim();
}
export async function closeModal(page) {
  if (await page.locator('.modal-backdrop .modal').count()) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal-backdrop .modal'), null, { timeout: 4000 });
  }
}
export async function waitModalClosed(page) {
  await page.waitForFunction(() => !document.querySelector('.modal-backdrop .modal'), null, { timeout: 6000 });
}

export async function getState(page) {
  return page.evaluate(() => window.FinLens.react.getState());
}

export async function waitState(page, fn, arg) {
  await page.waitForFunction(fn, arg, { timeout: 8000 });
}

const VIEW_SELECTORS = {
  dashboard: '[data-testid="onboarding"], .stat-grid',
  upload: '[data-testid="dropzone"], [data-testid="error-panel"], [data-testid="preview-actions"], [data-testid="parsing-card"]',
  transactions: '[data-testid="transactions-empty"], [data-testid="transactions-grid"]',
  categories: '.category-grid',
  reports: '[data-testid="reports-empty"], [data-testid="reports-kpis"]',
  settings: '.settings-grid'
};

export async function navTo(t, view) {
  const page = t.page;
  const mobileNav = await page.locator('[data-testid="menu-toggle"]').isVisible().catch(() => false);
  if (mobileNav && !(await page.locator('[data-testid="sidebar"].open').count())) {
    await page.click('[data-testid="menu-toggle"]');
    await page.waitForSelector('[data-testid="sidebar"].open', { timeout: 4000 });
  }
  await page.waitForSelector('[data-testid="nav-' + view + '"]', { timeout: 8000 });
  await page.click('[data-testid="nav-' + view + '"]');
  await page.waitForFunction(({ v, sel }) => {
    return window.location.hash === '#/' + v && !!document.querySelector(sel);
  }, { v: view, sel: VIEW_SELECTORS[view] }, { timeout: 10000 });
  if (mobileNav) {
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="sidebar"]');
      return el && !el.classList.contains('open') && el.getBoundingClientRect().right <= 1;
    }, null, { timeout: 5000 });
  }
  if (view === 'dashboard' && await page.locator('.stat-grid').count()) await waitDashboardReady(page);
}

export async function uploadSelected(t, filePath) {
  const page = t.page;
  await navTo(t, 'upload');
  await page.waitForSelector('[data-testid="file-input"]', { state: 'attached', timeout: 8000 });
  await page.setInputFiles('[data-testid="file-input"]', filePath);
}

export async function exportOnce(page, trigger) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 25000 }),
    trigger()
  ]);
  return download;
}

export async function saveDownload(download, name) {
  const abs = path.join(E2E_RESULTS_DIR, 'downloads', name);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  await download.saveAs(abs);
  return abs;
}

export function fileStartsWith(filePath, prefix) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(prefix.length);
    const n = fs.readSync(fd, buf, 0, prefix.length, 0);
    return n === prefix.length && buf.equals(Buffer.from(prefix, 'latin1'));
  } finally { fs.closeSync(fd); }
}

/* ------------------------------ AG Grid helpers ------------------------------ */

export async function gridInfo(page, tableId) {
  return page.evaluate((id) => {
    const api = window.FinLens.grids[id];
    if (!api) return null;
    const rows = [];
    api.forEachNodeAfterFilterAndSort((node) => { if (node.data) rows.push({ id: node.data.id, date: node.data.date, description: node.data.original, simplified: node.data.simplified, debit: node.data.debit, credit: node.data.credit, category: node.data.categoryName, pending: node.data.pending, source: node.data.sourceLabel }); });
    return {
      displayed: api.getDisplayedRowCount(), total: api.getRowNode ? api.getRowNode.length : undefined,
      rows, page: api.paginationGetCurrentPage(), pages: api.paginationGetTotalPages(), pageSize: api.paginationGetPageSize(),
      sort: api.getColumnState().filter((c) => c.sort).map((c) => ({ colId: c.colId, sort: c.sort })),
      filter: api.getFilterModel()
    };
  }, tableId);
}

export async function setGridFilter(page, tableId, model) {
  await page.evaluate(({ id, model }) => {
    const api = window.FinLens.grids[id];
    api.setFilterModel(model);
  }, { id: tableId, model });
}

export async function closeFilterPopup(page) {
  if (await page.locator('.ag-popup').count()) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.ag-popup'), null, { timeout: 3000 });
  }
}

export async function openMonthFilter(page) {
  if (!(await page.locator('[data-testid="month-filter-panel"]').count())) {
    await page.click('[data-testid="month-filter-btn"]');
    await page.waitForSelector('[data-testid="month-filter-panel"]', { timeout: 4000 });
  }
}
export async function closeMonthFilter(page) {
  if (await page.locator('[data-testid="month-filter-panel"]').count()) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-testid="month-filter-panel"]'), null, { timeout: 3000 });
  }
}
export async function toggleMonth(page, monthKey) {
  await openMonthFilter(page);
  const before = await page.evaluate((k) => window.FinLens.react.getState().settings.selectedMonths.includes(k), monthKey);
  await page.locator('[data-testid="month-option-' + monthKey + '"]').click();
  await page.waitForFunction(({ k, expected }) => window.FinLens.react.getState().settings.selectedMonths.includes(k) === expected, { k: monthKey, expected: !before }, { timeout: 6000 });
}

export async function clickMonthOption(page, monthKey) {
  await openMonthFilter(page);
  const before = await page.evaluate((k) => window.FinLens.react.getState().settings.selectedMonths.includes(k), monthKey);
  await page.locator('[data-testid="month-option-' + monthKey + '"]').click();
  await page.waitForFunction(({ k, expected }) => window.FinLens.react.getState().settings.selectedMonths.includes(k) === expected, { k: monthKey, expected: !before }, { timeout: 6000 });
}

export async function waitSidebarWidth(page, expected) {
  await page.waitForFunction((w) => {
    const el = document.querySelector('[data-testid="sidebar"]');
    return !!(el && Math.abs(el.getBoundingClientRect().width - w) <= 0.05);
  }, expected, { timeout: 5000 });
}

export function centerRow(page, tableId, id) {
  return page.locator('[data-testid="' + tableId + '-grid"] .ag-center-cols-container .ag-row[row-id="' + id + '"]');
}

export function actionButton(page, tableId, id) {
  return page.locator('[data-testid="' + tableId + '-grid"] .ag-row[row-id="' + id + '"] [data-action="edit"]');
}

export async function statCardsStacked(page) {
  const layout = await page.evaluate(() => {
    const iw = window.innerWidth;
    const rects = (sel) => Array.from(document.querySelectorAll(sel)).map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; });
    return { iw, stat: rects('.stat-grid .stat-card'), charts: rects('.chart-grid .chart-card') };
  });
  assertGreater(layout.stat.length, 7, 'stat cards present');
  assert(layout.stat.every((r) => r.left >= -1 && r.right <= layout.iw + 1), 'stat cards fit viewport width');
  assert(layout.stat[1].top >= layout.stat[0].bottom - 1, 'stat cards stack vertically');
  assertGreater(layout.charts.length, 3, 'chart cards present');
  assert(layout.charts.every((r) => r.left >= -1 && r.right <= layout.iw + 1), 'chart cards fit viewport width');
}

export async function noHorizontalOverflow(page, label) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: window.innerWidth }));
  assert(m.sw <= m.iw + 1, `${label}: documentElement.scrollWidth ${m.sw} <= innerWidth ${m.iw}`);
  assert(m.bw <= m.iw + 1, `${label}: body.scrollWidth ${m.bw} <= innerWidth ${m.iw}`);
}

/* ------------------------------ registry & runner ------------------------------ */

export const registry = [];
export function test(id, name, fn, opts = {}) { registry.push(Object.assign({ id, name, fn }, opts)); }

export async function runAll({ browser, baseUrl, fixtures, resetState }) {
  fs.mkdirSync(E2E_RESULTS_DIR, { recursive: true });
  const results = [];
  const failures = [];
  const screenshots = [];
  const notes = [];

  const resetBackend = async () => {
    if (typeof resetState === 'function') {
      const r = await resetState();
      if (r && r.ok === false) throw new Error('Backend resetState failed: ' + (r.error && r.error.message || r.error || 'unknown error'));
      return;
    }
    const res = await fetch(baseUrl + '/api/state', { method: 'DELETE' });
    if (!res.ok) throw new Error('Backend reset failed: HTTP ' + res.status);
  };

  for (const def of registry) {
    const started = Date.now();
    const result = { id: def.id, name: def.name, status: 'passed', durationMs: 0, error: null };
    let context = null;
    let page = null;
    const consoleErrors = [];
    const pageErrors = [];
    try {
      await resetBackend();
      context = await browser.newContext({
        viewport: def.viewport || { width: 1440, height: 950 },
        acceptDownloads: true,
        colorScheme: def.colorScheme || 'light'
      });
      if (!def.noAuth) {
        const reg = await context.request.post(baseUrl + '/api/auth/register', { data: E2E_USER });
        if (!reg.ok()) {
          const detail = await reg.text().catch(() => '');
          fail('Auto-register E2E user failed: HTTP ' + reg.status() + ' ' + detail);
        }
        const cookies = await context.cookies();
        if (!cookies.some((c) => c.name === 'finlens_session')) fail('Auto-register did not set the finlens_session cookie');
      }
      page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
      page.on('pageerror', (err) => pageErrors.push(String(err && err.stack || err && err.message || err)));
      const t = {
        id: def.id, page, context, baseUrl, fixtures, notes,
        screenshot: async (name) => {
          const rel = 'test-results/react-e2e/' + name;
          const abs = path.join(ROOT, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          await page.screenshot({ path: abs, fullPage: false });
          if (!screenshots.includes(rel)) screenshots.push(rel);
          return rel;
        }
      };
      await def.fn(t);
      if (pageErrors.length) fail('Unexpected page error(s):\n' + pageErrors.join('\n'));
      const allowed = Array.isArray(def.allowedConsoleErrors) ? def.allowedConsoleErrors : [];
      const unexpectedConsole = consoleErrors.filter((text) => !allowed.some((rx) => (rx instanceof RegExp ? rx.test(text) : String(text).includes(rx))));
      if (unexpectedConsole.length) fail('Unexpected console error(s):\n' + unexpectedConsole.join('\n'));
    } catch (err) {
      result.status = 'failed';
      result.error = String(err && err.message || err);
      if (err && err.stack) result.stack = String(err.stack).split('\n').slice(0, 8).join('\n');
      failures.push({ id: def.id, name: def.name, error: result.error });
      if (page && !page.isClosed()) {
        try {
          const rel = 'test-results/react-e2e/fail-' + def.id + '.png';
          const abs = path.join(ROOT, rel);
          await page.screenshot({ path: abs, fullPage: false });
          if (!screenshots.includes(rel)) screenshots.push(rel);
          console.log('       screenshot: ' + rel);
        } catch (e) { /* best effort */ }
      }
    } finally {
      result.durationMs = Date.now() - started;
      if (context) { try { await context.close(); } catch (e) { /* noop */ } }
    }
    results.push(result);
    const tag = result.status === 'passed' ? 'PASS' : 'FAIL';
    console.log(`[${tag}] ${def.id} — ${def.name} (${result.durationMs} ms)`);
    if (result.status === 'failed') console.log('       ' + result.error.split('\n').join('\n       '));
  }

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  return { results, passed, failed, skipped, failures, screenshots, notes };
}
