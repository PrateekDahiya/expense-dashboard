/* FinLens — application server entry point (npm start). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { ensureManagedInstance, ensureDatabases, ensureSchemaFor, ensureEnvFile } from './admin.mjs';
import { createFinLensServer } from './app.mjs';

const __filename = fileURLToPath(import.meta.url);

async function main() {
  const cfg = loadConfig();
  if (!cfg.db.external) {
    if (!fs.existsSync(cfg.envPath)) {
      await ensureEnvFile();
      return main();
    }
    if (!cfg.db.password) {
      throw new Error('server/.env is missing FINLENS_DB_PASSWORD (or FINLENS_DB_PASSWORD is set to an empty value). Run "npm run db:init" to regenerate credentials, or set FINLENS_DB_PASSWORD.');
    }
    await ensureManagedInstance({ start: true });
    await ensureDatabases();
    for (const name of ['finlens', 'finlens_test', 'finlens_e2e']) {
      await ensureSchemaFor({ ...cfg.db, name });
    }
  } else {
    await ensureSchemaFor({ ...cfg.db, name: cfg.db.name });
  }

  const app = await createFinLensServer({ dbConfig: cfg.db, httpPort: cfg.http.port, httpHost: cfg.http.host });

  process.stdout.write('FinLens is running at ' + app.url + ' (database: ' + cfg.db.name + ' on ' + cfg.db.host + ':' + cfg.db.port + ', MySQL)\n');
  process.stdout.write('Press Ctrl+C to stop the web server (the managed MySQL instance keeps running; use "npm run db:stop" to stop it).\n');

  let stopping = false;
  async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    process.stdout.write('\nStopping FinLens web server (' + signal + ')...\n');
    try { await app.close(); } catch (e) { /* ignore */ }
    process.exit(0);
  }
  process.on('SIGINT', () => { shutdown('SIGINT'); });
  process.on('SIGTERM', () => { shutdown('SIGTERM'); });
  process.on('SIGHUP', () => { shutdown('SIGHUP'); });
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    const invoked = fs.realpathSync(path.resolve(process.argv[1])).toLowerCase();
    const self = fs.realpathSync(__filename).toLowerCase();
    return invoked === self;
  } catch (e) {
    return path.resolve(process.argv[1]).toLowerCase() === path.resolve(__filename).toLowerCase();
  }
}

if (isDirectRun()) {
  main().catch((err) => {
    process.stderr.write('FinLens server failed to start: ' + (err && err.message ? err.message : String(err)) + '\n');
    process.exit(1);
  });
}

export { main };
