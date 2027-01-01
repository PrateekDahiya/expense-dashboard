/* FinLens — real backend test/dev server launcher for browser E2E tests.
 * Starts server/app.mjs against a real local MySQL database (finlens_e2e by default).
 * Usage: node tests/serve.mjs [port]   (dev mode; PORT env or 4173 default)
 * Programmatic: import { startServer, startTestServer, stopTestServer } from './serve.mjs'
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT = path.resolve(__dirname, '..');

async function ensureLocalDatabase(database, opts = {}) {
  const configMod = await import('../server/config.mjs');
  const config = typeof configMod.loadConfig === 'function' ? configMod.loadConfig(opts.configOverrides) : configMod.getConfig();
  if (config && config.db && !config.db.external) {
    const adminMod = await import('../server/admin.mjs');
    if (typeof adminMod.ensureManagedInstance === 'function') {
      await adminMod.ensureManagedInstance({ start: true });
    }
    if (typeof adminMod.ensureDatabases === 'function') {
      await adminMod.ensureDatabases({ databases: ['finlens', 'finlens_test', database] });
    }
  }
  return config;
}

export async function startServer(options = {}) {
  const database = options.database || 'finlens_e2e';
  const host = options.host || '127.0.0.1';
  const port = options.port === undefined ? 0 : options.port;

  process.env.FINLENS_DB_NAME = database;
  process.env.FINLENS_HTTP_HOST = host;
  if (options.port !== undefined) process.env.FINLENS_HTTP_PORT = String(port);
  else if (!process.env.FINLENS_HTTP_PORT) process.env.FINLENS_HTTP_PORT = '0';

  const config = await ensureLocalDatabase(database, options);

  const appMod = await import('../server/app.mjs');
  if (!appMod || typeof appMod.createFinLensServer !== 'function') {
    throw new Error('server/app.mjs does not export createFinLensServer');
  }
  const dbConfig = Object.assign({}, (config && config.db) || {}, { name: database });
  const started = await appMod.createFinLensServer({
    dbConfig,
    httpPort: options.port !== undefined ? port : 0,
    httpHost: host
  });
  if (!started || !started.url) throw new Error('createFinLensServer did not return a server handle');
  const handle = {
    server: started.server,
    host: started.host || host,
    port: started.port,
    url: started.url,
    pool: started.pool,
    database,
    resetAll: typeof started.resetAll === 'function' ? function () { return started.resetAll(); } : null,
    resetAllData: typeof started.resetAllData === 'function' ? function () { return started.resetAllData(); } : null,
    resetState: typeof started.resetState === 'function' ? function (userId) { return started.resetState(userId); } : null,
    storageInfo: typeof started.storageInfo === 'function' ? function (userId) { return started.storageInfo(userId); } : null,
    close: async function () {
      if (typeof started.close === 'function') await started.close();
    }
  };
  return handle;
}

export const startTestServer = startServer;

export async function stopTestServer(handle) {
  if (handle && typeof handle.close === 'function') await handle.close();
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (invokedDirectly) {
  const portArg = process.argv[2] || process.env.PORT || 4173;
  const port = Number(portArg);
  const database = process.env.FINLENS_DB_NAME || 'finlens';
  startServer({ port: Number.isFinite(port) ? port : 4173, host: '127.0.0.1', database })
    .then((s) => {
      console.log(`FinLens server running at ${s.url} (database: ${s.database}, real MySQL backend)`);
      const shutdown = async () => { try { await s.close(); } catch (e) { /* noop */ } process.exit(0); };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => { console.error('Failed to start FinLens server:', err && err.stack || err); process.exitCode = 1; });
}
