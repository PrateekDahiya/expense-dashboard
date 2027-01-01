/* FinLens React UI browser E2E entry point (node tests/react-e2e.mjs / npm run test:e2e) */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from '../tests/serve.mjs';
import { ensureFixtures } from './react-e2e/fixtures.mjs';
import { runAll, registry, ROOT, E2E_RESULTS_DIR } from '../tests/react-e2e/harness.mjs';
import '../tests/react-e2e/scenarios-core.mjs';
import '../tests/react-e2e/scenarios-grid.mjs';
import '../tests/react-e2e/scenarios-upload.mjs';
import '../tests/react-e2e/scenarios-months-theme.mjs';
import '../tests/react-e2e/scenarios-settings-mobile.mjs';
import '../tests/react-e2e/scenarios-auth.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const RESULTS_DIR = path.join(ROOT, 'test-results');
const SUMMARY_PATH = path.join(RESULTS_DIR, 'react-e2e-summary.json');

const BROWSER_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
];

function findBrowser() {
  for (const candidate of BROWSER_CANDIDATES) if (fs.existsSync(candidate)) return candidate;
  return null;
}

async function main() {
  const startedAt = new Date();
  const t0 = Date.now();
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.rmSync(E2E_RESULTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(E2E_RESULTS_DIR, { recursive: true });

  const fixtures = ensureFixtures();
  const exePath = findBrowser();
  if (!exePath) {
    console.error('No system Chrome or Edge executable found. Checked: ' + BROWSER_CANDIDATES.join(', '));
    process.exitCode = 1;
    return;
  }
  if (!registry.length) {
    console.error('No React E2E scenarios registered.');
    process.exitCode = 1;
    return;
  }

  let server = null;
  let browser = null;
  let summary = null;
  try {
    server = await startServer({ port: 0, host: '127.0.0.1', database: 'finlens_e2e' });
    console.log(`FinLens React E2E: server ${server.url}, database ${server.database}, browser ${exePath}`);
    browser = await chromium.launch({
      executablePath: exePath,
      headless: true,
      args: ['--disable-gpu', '--no-first-run', '--no-default-browser-check']
    });
    const resetState = typeof server.resetState === 'function' ? () => server.resetState() : null;
    const run = await runAll({ browser, baseUrl: server.url, fixtures, resetState });
    summary = {
      command: 'npm run test:e2e',
      startedAt: startedAt.toISOString(),
      durationMs: Date.now() - t0,
      browser: exePath,
      baseUrl: server.url,
      backend: 'mysql',
      database: server.database || 'finlens_e2e',
      ui: 'react',
      total: run.results.length,
      passed: run.passed,
      failed: run.failed,
      skipped: run.skipped,
      failures: run.failures,
      notes: run.notes,
      screenshots: run.screenshots,
      scenarios: run.results.map((r) => ({ id: r.id, name: r.name, status: r.status, durationMs: r.durationMs, error: r.error || undefined }))
    };
  } finally {
    if (browser) { try { await browser.close(); } catch (e) { /* noop */ } }
    if (server) { try { await server.close(); } catch (e) { /* noop */ } }
  }

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2), 'utf8');

  console.log('');
  console.log('==== FinLens React E2E summary ====');
  console.log(`Passed: ${summary.passed} · Failed: ${summary.failed} · Skipped: ${summary.skipped} · Total: ${summary.total} (${summary.durationMs} ms)`);
  console.log(`Screenshots: ${summary.screenshots.length} file(s) in test-results/react-e2e/`);
  if (summary.notes.length) {
    console.log('Notes:');
    for (const n of summary.notes) console.log('  - ' + n);
  }
  if (summary.failed > 0) {
    console.log('Failures:');
    for (const f of summary.failures) {
      console.log(`  - ${f.id} ${f.name}`);
      console.log('    ' + String(f.error).split('\n').join('\n    '));
    }
  }
  console.log(`Summary written to ${path.relative(ROOT, SUMMARY_PATH)}`);
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('React E2E runner crashed:', err && err.stack || err);
  process.exitCode = 1;
});
