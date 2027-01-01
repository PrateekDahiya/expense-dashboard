#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const unitDir = path.join(rootDir, 'tests', 'unit');
const resultsDir = path.join(rootDir, 'test-results');
const summaryPath = path.join(resultsDir, 'unit-summary.json');

function color(code, text) {
  if (!process.stdout.isTTY) return text;
  return '\x1b[' + code + 'm' + text + '\x1b[0m';
}

function collectIds(name) {
  const ids = new Set();
  const re = /\b(?:EXT|DUP|CAT|FIN|EXP|INT|STOR)-\d{2}\b/g;
  let m;
  while ((m = re.exec(name)) !== null) ids.add(m[0]);
  return Array.from(ids);
}

async function main() {
  const files = fs.existsSync(unitDir)
    ? fs.readdirSync(unitDir).filter(function (f) { return f.endsWith('.test.mjs'); }).sort()
    : [];
  if (!files.length) {
    console.error('No test files found in tests/unit');
    process.exit(1);
  }

  const collected = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(unitDir, file)).href);
    const register = mod.default;
    if (typeof register !== 'function') {
      collected.push({ file, name: file + ' (no default export)', fn: null, error: true });
      continue;
    }
    const api = {
      test(name, fn) { collected.push({ file, name, fn }); },
      skip(name, reason) { collected.push({ file, name, skip: reason || 'skipped' }); }
    };
    try {
      register(api);
    } catch (e) {
      collected.push({ file, name: file + ' registration failed', error: true, err: e });
    }
  }

  console.log('FinLens core tests (unit / integration / export)');
  console.log('Runner: node tests/run-tests.mjs');
  console.log('Test files: ' + files.length + ' · tests: ' + collected.length);
  console.log('');

  let passed = 0, failed = 0, skipped = 0;
  const failures = [];
  const coverage = {};

  function noteCoverage(name, status) {
    for (const id of collectIds(name)) {
      if (!coverage[id]) coverage[id] = { passed: 0, failed: 0, skipped: 0 };
      coverage[id][status]++;
    }
  }

  for (const t of collected) {
    if (t.error) {
      failed++;
      failures.push({ test: t.name, message: String((t.err && t.err.message) || 'test registration failed') });
      console.log(color(31, 'FAIL') + ' ' + t.name + ' — registration failed');
      if (t.err) console.log('     ' + String(t.err.stack || t.err).split('\n').slice(0, 4).join('\n     '));
      continue;
    }
    if (t.skip) {
      skipped++;
      noteCoverage(t.name, 'skipped');
      console.log(color(33, 'SKIP') + ' ' + t.name + ' — ' + t.skip);
      continue;
    }
    const start = Date.now();
    try {
      await t.fn();
      passed++;
      noteCoverage(t.name, 'passed');
      const ms = Date.now() - start;
      console.log(color(32, 'PASS') + ' ' + t.name + (ms > 250 ? ' (' + ms + ' ms)' : ''));
    } catch (e) {
      failed++;
      noteCoverage(t.name, 'failed');
      const msg = String((e && e.message) || e);
      failures.push({ test: t.name, message: msg });
      console.log(color(31, 'FAIL') + ' ' + t.name);
      console.log('     ' + msg.split('\n').slice(0, 12).join('\n     '));
      if (e && e.stack) {
        const stackLine = String(e.stack).split('\n').find(function (l) { return l.indexOf('tests') !== -1 || l.indexOf('tests\\') !== -1; });
        if (stackLine) console.log('     at ' + stackLine.trim());
      }
    }
  }

  const sortedCoverage = {};
  Object.keys(coverage).sort().forEach(function (id) { sortedCoverage[id] = coverage[id]; });

  console.log('');
  console.log('Total: ' + passed + ' passed, ' + failed + ' failed, ' + skipped + ' skipped');
  const summary = {
    command: 'node tests/run-tests.mjs',
    passed,
    failed,
    skipped,
    failures,
    coverageSummary: sortedCoverage
  };
  try {
    fs.mkdirSync(resultsDir, { recursive: true });
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log('Summary written to test-results/unit-summary.json');
  } catch (e) {
    console.error('Could not write test summary: ' + e.message);
  }

  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch(function (e) {
  console.error(e);
  process.exit(1);
});
