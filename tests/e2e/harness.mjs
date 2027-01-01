/* FinLens E2E — shared harness: assertions, browser helpers, scenario registry, runner */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..', '..');
export const E2E_RESULTS_DIR = path.join(ROOT, 'test-results', 'e2e');

/* ------------------------------ assertions ------------------------------ */

export function fail(msg) { throw new Error(msg); }
export function assert(cond, msg) { if (!cond) fail(msg); }
export function assertEq(actual, expected, msg) {
  if (actual !== expected) fail(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
export function assertIncludes(haystack, needle, msg) {
  const h = String(haystack === null || haystack === undefined ? '' : haystack);
  if (!h.includes(needle)) fail(`${msg}: expected text to include ${JSON.stringify(needle)}; got ${JSON.stringify(h.slice(0, 500))}`);
}
export function assertTextIncludes(haystack, needle, msg) {
  const norm = (s) => String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').toLowerCase();
  if (!norm(haystack).includes(norm(needle))) fail(`${msg}: expected text to include (case/whitespace-insensitive) ${JSON.stringify(needle)}; got ${JSON.stringify(String(haystack).slice(0, 600))}`);
}
export function assertNotIncludes(haystack, needle, msg) {
  const h = String(haystack === null || haystack === undefined ? '' : haystack);
  if (h.includes(needle)) fail(`${msg}: expected text NOT to include ${JSON.stringify(needle)}; got ${JSON.stringify(h.slice(0, 500))}`);
}
export function assertMatch(value, regex, msg) {
  if (!regex.test(String(value))) fail(`${msg}: ${JSON.stringify(String(value).slice(0, 250))} did not match ${regex}`);
}
export function assertGreater(actual, threshold, msg) {
  if (!(Number(actual) > threshold)) fail(`${msg}: expected > ${threshold}, got ${actual}`);
}

/* ------------------------------ shared constants ------------------------------ */

export const DEC_STATS = {
  'Opening Balance': '₹1,56,256.00',
  'Total Credits': '₹97,889.00',
  'Total Debits': '₹45,045.00',
  'Total Income': '₹94,340.00',
  'Total Refunds': '₹1,599.00',
  'Total Expenses': '₹45,045.00',
  'Closing Balance': '₹2,09,100.00',
  'Net Cash Flow': '+₹52,844.00'
};
export const STAT_LABELS = ['Opening Balance', 'Total Credits', 'Total Debits', 'Total Income', 'Total Refunds', 'Total Expenses', 'Closing Balance', 'Net Cash Flow'];

export const NOV_STATS = {
  'Opening Balance': '₹1,01,313.00',
  'Total Credits': '₹98,229.00',
  'Total Debits': '₹43,286.00',
  'Total Income': '₹94,830.00',
  'Total Refunds': '₹1,299.00',
  'Total Expenses': '₹43,286.00',
  'Closing Balance': '₹1,56,256.00',
  'Net Cash Flow': '+₹54,943.00'
};
export const OCT_STATS = {
  'Opening Balance': '₹42,500.00',
  'Total Credits': '₹96,819.00',
  'Total Debits': '₹38,006.00',
  'Total Income': '₹93,320.00',
  'Total Refunds': '₹899.00',
  'Total Expenses': '₹38,006.00',
  'Closing Balance': '₹1,01,313.00',
  'Net Cash Flow': '+₹58,813.00'
};
export const JAN_STATS = {
  'Opening Balance': '₹50,000.00',
  'Total Credits': '₹97,850.00',
  'Total Debits': '₹32,350.00',
  'Total Income': '₹85,000.00',
  'Total Refunds': '₹850.00',
  'Total Expenses': '₹27,350.00',
  'Closing Balance': '₹1,15,500.00',
  'Net Cash Flow': '+₹65,500.00'
};
export const FEB_STATS = {
  'Opening Balance': '₹1,15,500.00',
  'Total Credits': '₹91,600.00',
  'Total Debits': '₹24,120.00',
  'Total Income': '₹85,000.00',
  'Total Refunds': '₹600.00',
  'Total Expenses': '₹24,120.00',
  'Closing Balance': '₹1,82,980.00',
  'Net Cash Flow': '+₹67,480.00'
};
export const MAR_STATS = {
  'Opening Balance': '₹1,82,980.00',
  'Total Credits': '₹85,750.00',
  'Total Debits': '₹26,630.00',
  'Total Income': '₹85,000.00',
  'Total Refunds': '₹750.00',
  'Total Expenses': '₹26,630.00',
  'Closing Balance': '₹2,42,100.00',
  'Net Cash Flow': '+₹59,120.00'
};

/* ------------------------------ page helpers ------------------------------ */

export async function waitAppReady(page) {
  await page.waitForFunction(() => {
    const app = window.FinLens && window.FinLens.app;
    const root = document.querySelector('#view-root');
    if (!app || !root || !root.children.length) return false;
    if (typeof app.getConnectionStatus === 'function') return app.getConnectionStatus() === 'ready';
    return true;
  }, null, { timeout: 15000 });
}

export async function openApp(t, opts = {}) {
  const url = opts.file ? t.fileUrl : (opts.path || (t.baseUrl + '/index.html'));
  await t.page.goto(url, { waitUntil: 'load' });
  if (opts.waitForReady === false) {
    await t.page.waitForFunction(() => window.FinLens && window.FinLens.app && document.querySelector('#view-root') && document.querySelector('#view-root').children.length > 0, null, { timeout: 10000 });
    return;
  }
  await waitAppReady(t.page);
}

export async function loadSample(t) {
  await openApp(t);
  await t.page.click('#onboard-sample');
  await t.page.waitForSelector('.stat-grid', { timeout: 10000 });
  await t.page.waitForFunction(() => typeof Chart !== 'undefined' && !!Chart.getChart(document.getElementById('chart-income-expense')), null, { timeout: 10000 });
}

export async function readStats(page) {
  return page.locator('.stat-grid .stat-card').evaluateAll((cards) => cards.map((c) => ({
    label: (c.querySelector('.stat-label') && c.querySelector('.stat-label').textContent || '').trim(),
    value: (c.querySelector('.stat-value') && c.querySelector('.stat-value').textContent || '').trim(),
    help: (c.querySelector('.stat-help') && c.querySelector('.stat-help').textContent || '').trim()
  })));
}

export async function assertStats(page, expected, prefix) {
  const stats = await readStats(page);
  assertEq(stats.length, 8, `${prefix}: stat card count`);
  const labels = stats.map((s) => s.label);
  for (const l of STAT_LABELS) assert(labels.includes(l), `${prefix}: missing stat card "${l}" (got ${labels.join(', ')})`);
  const map = {};
  stats.forEach((s) => { map[s.label] = s.value; });
  for (const [label, value] of Object.entries(expected)) {
    assertEq(map[label], value, `${prefix}: stat "${label}"`);
  }
}

export async function chartCount(page) {
  return page.evaluate(() => {
    const ids = ['chart-income-expense', 'chart-expense-dist', 'chart-cashflow', 'chart-debit-credit', 'chart-category'];
    return ids.filter((id) => { const c = document.getElementById(id); return !!(c && window.Chart && Chart.getChart(c)); }).length;
  });
}

export async function waitDashboardReady(page) {
  await page.waitForSelector('.stat-grid', { timeout: 10000 });
  await page.waitForFunction(() => typeof Chart !== 'undefined' && !!Chart.getChart(document.getElementById('chart-income-expense')), null, { timeout: 10000 });
}

export async function clickChart(t, id, datasetIndex, index) {
  const page = t.page;
  await page.evaluate((cid) => { const el = document.getElementById(cid); if (el) el.scrollIntoView({ block: 'center', inline: 'center' }); }, id);
  await page.waitForTimeout(140);
  const box = await page.locator('#' + id).boundingBox();
  assert(box && box.width > 0 && box.height > 0, `chart ${id} is not visible for clicking`);
  const info = await page.evaluate(({ cid, datasetIndex, index }) => {
    const cv = document.getElementById(cid);
    const chart = window.Chart && Chart.getChart(cv);
    if (!chart) return { error: 'no chart instance' };
    const meta = chart.getDatasetMeta(datasetIndex);
    const el = meta && meta.data ? meta.data[index] : null;
    if (!el) return { error: 'no element at index', count: meta && meta.data ? meta.data.length : 0 };
    let pt = null;
    if (typeof el.getCenterPoint === 'function') { try { pt = el.getCenterPoint(); } catch (e) { /* fallback */ } }
    if (!pt && typeof el.tooltipPosition === 'function') { try { pt = el.tooltipPosition(true); } catch (e) { /* fallback */ } }
    if (!pt) pt = { x: el.x, y: el.y };
    return { x: pt.x, y: pt.y, cw: chart.width || cv.clientWidth, labels: (chart.data.labels || []).slice(), datasets: (chart.data.datasets || []).map((d) => d.label) };
  }, { cid: id, datasetIndex, index });
  assert(!info.error, `chart ${id} dataset ${datasetIndex} index ${index}: ${info.error}`);
  const scale = box.width / info.cw;
  await page.mouse.click(box.x + info.x * scale, box.y + info.y * scale);
  await page.waitForTimeout(300);
  return info;
}

export async function waitModal(page) {
  await page.waitForSelector('#modal-root .modal', { timeout: 5000 });
}
export async function modalTitle(page) {
  return (await page.locator('#modal-title').innerText()).trim();
}
export async function closeModal(page) {
  if (await page.locator('#modal-root .modal').count()) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#modal-root .modal'), null, { timeout: 4000 });
  }
}
export async function waitModalClosed(page) {
  await page.waitForFunction(() => !document.querySelector('#modal-root .modal'), null, { timeout: 6000 });
}

export async function waitPendingItems(page, n) {
  await page.waitForFunction((expected) => document.querySelectorAll('.pending-item').length === expected, n, { timeout: 6000 });
}

export async function getState(page) {
  return page.evaluate(() => window.FinLens.app.getState());
}

export async function navTo(t, view) {
  const page = t.page;
  await waitAppReady(page);
  await page.evaluate((v) => { const btn = document.querySelector('#main-nav [data-view="' + v + '"]'); if (btn) btn.click(); else window.FinLens.app.navigate(v); }, view);
  const title = { dashboard: 'Dashboard', upload: 'Upload Statement', transactions: 'Transactions', categories: 'Categories & Rules', reports: 'Monthly Reports', settings: 'Settings' }[view];
  await page.waitForFunction((expected) => { const el = document.getElementById('view-title'); return el && el.textContent.trim() === expected && document.getElementById('view-root').children.length > 0; }, title, { timeout: 6000 });
}

export async function uploadFile(t, filePath, expect = 'preview') {
  const page = t.page;
  await navTo(t, 'upload');
  await page.waitForSelector('#file-input', { state: 'attached', timeout: 5000 });
  await page.setInputFiles('#file-input', filePath);
  if (expect === 'preview') {
    await page.waitForSelector('#pv-month', { timeout: 20000 });
  } else {
    await page.waitForSelector('#pv-month, .error-panel', { timeout: 20000 });
  }
}

export async function exportOnce(page, trigger) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 20000 }),
    trigger()
  ]);
  return download;
}

export async function saveDownload(download, relPath) {
  const abs = path.join(ROOT, relPath);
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

/* ------------------------------ registry & runner ------------------------------ */

export const registry = [];
export function test(id, name, fn, opts = {}) { registry.push(Object.assign({ id, name, fn }, opts)); }

export async function runAll({ browser, baseUrl, fileUrl, fixtures, resetState }) {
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
        viewport: def.viewport || { width: 1280, height: 900 },
        acceptDownloads: true,
        colorScheme: 'light'
      });
      page = await context.newPage();
      page.setDefaultTimeout(8000);
      page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
      page.on('pageerror', (err) => pageErrors.push(String(err && err.stack || err && err.message || err)));
      const t = {
        id: def.id, page, context, baseUrl, fileUrl, fixtures, notes,
        screenshot: async (name) => {
          const rel = 'test-results/e2e/' + name;
          const abs = path.join(ROOT, rel);
          fs.mkdirSync(path.dirname(abs), { recursive: true });
          await page.screenshot({ path: abs });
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
          const rel = 'test-results/e2e/fail-' + def.id + '.png';
          const abs = path.join(ROOT, rel);
          await page.screenshot({ path: abs });
          if (!screenshots.includes(rel)) screenshots.push(rel);
        } catch (e) { /* best effort */ }
      }
    } finally {
      result.durationMs = Date.now() - started;
      if (context) { try { await context.close(); } catch (e) { /* noop */ } }
    }
    results.push(result);
    const tag = result.status === 'passed' ? 'PASS' : 'FAIL';
    console.log(`[${tag}] ${def.id} — ${def.name} (${result.durationMs} ms)`);
    if (result.status === 'failed') {
      console.log('       ' + result.error.split('\n').join('\n       '));
    }
  }

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  return { results, passed, failed, skipped, failures, screenshots, notes };
}
