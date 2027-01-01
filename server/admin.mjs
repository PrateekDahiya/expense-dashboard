/* FinLens — managed local MySQL lifecycle, app user/DB provisioning, schema setup, CLI. */
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mysql from 'mysql2/promise';
import mysqlBase from 'mysql2';
import { loadConfig, describeMissingMysql, PROTECTED_DATABASES, ENV_PATH, ENV_EXAMPLE_PATH } from './config.mjs';
import { createPool, ensureSchema, dbInfo, FinLensDbError } from './db.mjs';

const __filename = fileURLToPath(import.meta.url);
const SERVER_DIR = path.dirname(__filename);
const LOCK_PATH = path.join(SERVER_DIR, '.mysql-admin.lock');
const START_TIMEOUT_MS = 30000;
const STOP_TIMEOUT_MS = 30000;

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function tailFile(filePath, maxChars = 1200) {
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    const trimmed = text.trim();
    return trimmed.length > maxChars ? trimmed.slice(trimmed.length - maxChars) : trimmed;
  } catch (e) {
    return '';
  }
}

function isLoopbackHost(host) {
  return ['127.0.0.1', 'localhost', '::1'].indexOf(String(host || '').toLowerCase()) !== -1;
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (e) {
    return !!(e && e.code === 'EPERM');
  }
}

function lockIsStale() {
  try {
    const stat = fs.statSync(LOCK_PATH);
    const ageMs = Date.now() - stat.mtimeMs;
    if (ageMs > 180000) return true;
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8')); } catch (e) { return ageMs > 5000; }
    if (!raw || !raw.pid) return true;
    if (Date.now() - (raw.at || 0) > 180000) return true;
    return !isPidAlive(raw.pid);
  } catch (e) {
    return true;
  }
}

async function withAdminLock(fn) {
  const started = Date.now();
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(LOCK_PATH, 'wx');
      try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() })); } catch (e) { /* ignore */ }
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
      if (lockIsStale()) {
        try { fs.unlinkSync(LOCK_PATH); } catch (e2) { /* ignore */ }
        await delay(50);
        continue;
      }
      if (Date.now() - started > 60000) {
        throw new Error('Timed out waiting for another FinLens database admin operation to finish. If no other operation is running, delete server/.mysql-admin.lock and retry.');
      }
      await delay(150);
    }
  }
  try {
    return await fn();
  } finally {
    try { fs.closeSync(fd); } catch (e) { /* ignore */ }
    try { fs.unlinkSync(LOCK_PATH); } catch (e) { /* ignore */ }
  }
}

function isInitialized(cfg) {
  try {
    const mysqlDir = path.join(cfg.mysql.dataDir, 'mysql');
    return fs.statSync(mysqlDir).isDirectory();
  } catch (e) {
    return false;
  }
}

async function tryRootConnect(port, timeoutMs = 1500) {
  let conn = null;
  try {
    conn = await mysql.createConnection({
      host: '127.0.0.1', port, user: 'root', password: '', connectTimeout: timeoutMs
    });
    const [rows] = await conn.query('SELECT VERSION() AS version');
    return { ok: true, version: rows && rows[0] ? rows[0].version : null };
  } catch (err) {
    return { ok: false, code: (err && err.code) || '', message: (err && err.message) || String(err) };
  } finally {
    if (conn) { try { await conn.end(); } catch (e) { /* ignore */ } }
  }
}

function tcpPortInUse(port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    let settled = false;
    const finish = (inUse) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch (e) { /* ignore */ }
      resolve(inUse);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function portConflictError(port, probe) {
  const detail = probe && probe.code ? ' (' + probe.code + ')' : '';
  return new Error(
    'Port ' + port + ' on 127.0.0.1 is already in use by another service' + detail +
    '. FinLens could not verify it as its managed MySQL instance (root with empty password did not connect). ' +
    'Stop the conflicting service, or set FINLENS_MYSQL_PORT (and FINLENS_DB_PORT) to a free port, or use external mode with FINLENS_DB_EXTERNAL=1 and "npm run setup-external".'
  );
}

function initializeDataDir(cfg) {
  const dataDir = cfg.mysql.dataDir;
  const errorLog = cfg.mysql.errorLog;
  fs.mkdirSync(dataDir, { recursive: true });
  const entries = fs.readdirSync(dataDir).filter((name) => name !== 'error.log');
  if (entries.length > 0 && !isInitialized(cfg)) {
    throw new Error(
      'The managed MySQL data directory "' + dataDir + '" is not empty but does not contain an initialized MySQL system schema. ' +
      'Run "npm run db:reset -- --yes" to recreate it, or remove the directory manually.'
    );
  }
  const result = spawnSync(cfg.mysql.mysqldPath, [
    '--initialize-insecure',
    '--basedir=' + cfg.mysql.baseDir,
    '--datadir=' + dataDir,
    '--log-error=' + errorLog
  ], { windowsHide: true, encoding: 'utf8', timeout: 120000 });
  if (result.error) {
    throw new Error('Failed to run mysqld for initialization: ' + result.error.message);
  }
  if (result.status !== 0) {
    const tail = tailFile(errorLog);
    throw new Error('MySQL initialization failed (exit code ' + result.status + ').' + (tail ? ' Error log: ' + tail : ''));
  }
  if (!isInitialized(cfg)) {
    const tail = tailFile(errorLog);
    throw new Error('MySQL initialization finished but the data directory is incomplete.' + (tail ? ' Error log: ' + tail : ''));
  }
}

async function startManaged(cfg) {
  const port = cfg.mysql.port;
  const probe = await tryRootConnect(port);
  if (probe.ok) return { started: false, running: true, version: probe.version };

  if (probe.code === 'ER_ACCESS_DENIED_ERROR') throw portConflictError(port, probe);
  if (probe.code !== 'ECONNREFUSED') {
    const inUse = await tcpPortInUse(port);
    if (inUse) throw portConflictError(port, probe);
  }

  if (!cfg.mysql.mysqldPath) throw new Error(describeMissingMysql(cfg));
  if (!cfg.mysql.baseDir) {
    throw new Error('Could not determine the MySQL base directory. Set FINLENS_MYSQL_BASEDIR to your MySQL install directory (containing a share/ folder).');
  }
  const dataDir = cfg.mysql.dataDir;
  const errorLog = cfg.mysql.errorLog;

  const args = [
    '--basedir=' + cfg.mysql.baseDir,
    '--datadir=' + dataDir,
    '--port=' + String(port),
    '--bind-address=127.0.0.1',
    '--mysqlx=0',
    '--skip-log-bin',
    '--log-error=' + errorLog,
    '--character-set-server=utf8mb4',
    '--collation-server=utf8mb4_unicode_ci',
    '--pid-file=' + path.join(dataDir, 'mysqld.pid')
  ];

  let child;
  try {
    child = spawn(cfg.mysql.mysqldPath, args, { detached: true, stdio: 'ignore', windowsHide: true });
  } catch (err) {
    throw new Error('Failed to launch managed mysqld: ' + err.message);
  }
  let exited = null;
  let spawnError = null;
  child.once('error', (err) => { spawnError = err; });
  child.once('exit', (code, signal) => { exited = code === null ? (signal || 'signal') : code; });
  child.unref();

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await delay(300);
    if (spawnError) throw new Error('Failed to launch managed mysqld: ' + spawnError.message);
    if (exited !== null) {
      const tail = tailFile(errorLog);
      throw new Error('Managed mysqld exited before becoming ready (exit ' + exited + ').' + (tail ? ' Error log: ' + tail : ''));
    }
    const attempt = await tryRootConnect(port, 1000);
    if (attempt.ok) return { started: true, running: true, version: attempt.version };
  }
  const tail = tailFile(errorLog);
  throw new Error('Timed out after ' + Math.round(START_TIMEOUT_MS / 1000) + 's waiting for managed MySQL on 127.0.0.1:' + port + '.' + (tail ? ' Error log: ' + tail : ''));
}

export async function ensureEnvFile() {
  if (fs.existsSync(ENV_PATH)) {
    const raw = fs.readFileSync(ENV_PATH, 'utf8');
    if (/^\s*FINLENS_DB_PASSWORD\s*=\s*\S+/m.test(raw)) return { created: false, envPath: ENV_PATH };
    throw new Error('server/.env exists but FINLENS_DB_PASSWORD is empty. Delete server/.env and run "npm run db:init" to regenerate credentials (or set FINLENS_DB_PASSWORD in the environment).');
  }
  const password = crypto.randomBytes(24).toString('hex');
  const content = [
    '# FinLens local backend configuration (generated; git-ignored; do not commit).',
    'FINLENS_DB_HOST=127.0.0.1',
    'FINLENS_DB_PORT=3307',
    'FINLENS_DB_USER=finlens',
    'FINLENS_DB_PASSWORD=' + password,
    'FINLENS_DB_NAME=finlens',
    'FINLENS_HTTP_HOST=127.0.0.1',
    'FINLENS_HTTP_PORT=4173',
    'FINLENS_MYSQL_PORT=3307',
    ''
  ].join('\n');
  fs.writeFileSync(ENV_PATH, content, { encoding: 'utf8', mode: 0o600 });
  return { created: true, envPath: ENV_PATH };
}

export async function ensureManagedInstance(options = {}) {
  const wantStart = options.start !== false;
  const cfg = loadConfig();
  if (cfg.db.external) {
    throw new Error('FINLENS_DB_EXTERNAL=1 is set, so the managed MySQL instance is disabled. Unset FINLENS_DB_EXTERNAL to use the managed instance, or run "npm run setup-external" for your external server.');
  }
  if (!cfg.mysql.mysqldPath) throw new Error(describeMissingMysql(cfg));

  return withAdminLock(async () => {
    if (!isInitialized(cfg)) initializeDataDir(cfg);
    if (wantStart) {
      const started = await startManaged(cfg);
      return {
        ok: true,
        host: '127.0.0.1',
        port: cfg.mysql.port,
        dataDir: cfg.mysql.dataDir,
        initialized: true,
        running: true,
        started: !!started.started,
        serverVersion: started.version || null
      };
    }
    return {
      ok: true,
      host: '127.0.0.1',
      port: cfg.mysql.port,
      dataDir: cfg.mysql.dataDir,
      initialized: true,
      running: false,
      started: false,
      serverVersion: null
    };
  });
}

async function stopManagedInner(cfg) {
  if (cfg.db.external) {
    return { ok: true, running: false, stopped: false, port: cfg.mysql.port, note: 'external mode: managed instance is not used' };
  }
  const port = cfg.mysql.port;
  const probe = await tryRootConnect(port);
  if (!probe.ok) {
    return { ok: true, running: false, stopped: false, port, note: 'managed instance is not running' };
  }
  let pid = null;
  try {
    const rawPid = fs.readFileSync(path.join(cfg.mysql.dataDir, 'mysqld.pid'), 'utf8').trim();
    if (/^\d+$/.test(rawPid)) pid = Number(rawPid);
  } catch (e) { /* pid file unavailable */ }
  let conn = null;
  try {
    conn = await mysql.createConnection({ host: '127.0.0.1', port, user: 'root', password: '', connectTimeout: 3000 });
    try {
      await conn.query('SHUTDOWN');
    } catch (e) {
      if (!/connection|closed|lost|shutdown/i.test(String(e && e.message))) throw e;
    }
  } catch (err) {
    throw new Error('Could not shut down the managed MySQL instance on 127.0.0.1:' + port + ': ' + (err && err.message ? err.message : err));
  } finally {
    if (conn) { try { await conn.end(); } catch (e) { /* ignore */ } }
  }
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await delay(250);
    const portFree = !(await tcpPortInUse(port, 600));
    const processGone = !(pid && isPidAlive(pid));
    if (portFree && processGone) {
      await delay(250);
      return { ok: true, running: false, stopped: true, port };
    }
  }
  throw new Error('Timed out after ' + Math.round(STOP_TIMEOUT_MS / 1000) + 's waiting for managed MySQL on 127.0.0.1:' + port + ' to stop.');
}

export async function stopManagedInstance() {
  const cfg = loadConfig();
  return withAdminLock(async () => stopManagedInner(cfg));
}

export async function managedStatus() {
  const cfg = loadConfig();
  const status = {
    ok: true,
    external: !!cfg.db.external,
    host: '127.0.0.1',
    port: cfg.mysql.port,
    dataDir: cfg.mysql.dataDir,
    mysqldPath: cfg.mysql.mysqldPath || null,
    initialized: isInitialized(cfg),
    running: false,
    serverVersion: null,
    appUser: cfg.db.user,
    dbName: cfg.db.name,
    dbHost: cfg.db.host,
    dbPort: cfg.db.port,
    envFileExists: fs.existsSync(ENV_PATH),
    databases: {},
    userHosts: [],
    schemaVersion: null,
    schemaInitialized: false
  };
  PROTECTED_DATABASES.forEach((name) => { status.databases[name] = false; });

  let conn = null;
  try {
    if (cfg.db.external) {
      conn = await mysql.createConnection({
        host: cfg.db.host, port: cfg.db.port, user: cfg.db.user, password: cfg.db.password,
        database: cfg.db.name, connectTimeout: 2500
      });
      status.running = true;
      const [vrows] = await conn.query('SELECT VERSION() AS version, DATABASE() AS db');
      status.serverVersion = vrows[0] ? vrows[0].version : null;
      status.databases[cfg.db.name] = true;
      try {
        const [mrows] = await conn.query("SELECT v FROM meta WHERE k = 'schema_version' LIMIT 1");
        if (mrows[0]) { status.schemaVersion = Number(mrows[0].v); status.schemaInitialized = true; }
      } catch (e) { /* schema not ensured yet */ }
    } else if (status.initialized) {
      const probe = await tryRootConnect(cfg.mysql.port, 2500);
      if (probe.ok) {
        status.running = true;
        status.serverVersion = probe.version || null;
        conn = await mysql.createConnection({ host: '127.0.0.1', port: cfg.mysql.port, user: 'root', password: '', connectTimeout: 3000 });
        const [dbRows] = await conn.query('SHOW DATABASES');
        const present = new Set(dbRows.map((r) => Object.values(r)[0]));
        PROTECTED_DATABASES.forEach((name) => { status.databases[name] = present.has(name); });
        try {
          const [userRows] = await conn.query('SELECT Host FROM mysql.user WHERE User = ? ORDER BY Host', [cfg.db.user]);
          status.userHosts = userRows.map((r) => r.Host);
        } catch (e) { /* ignore */ }
        if (status.databases[cfg.db.name]) {
          try {
            const [mrows] = await conn.query('SELECT v FROM `' + cfg.db.name + '`.meta WHERE k = ? LIMIT 1', ['schema_version']);
            if (mrows[0]) { status.schemaVersion = Number(mrows[0].v); status.schemaInitialized = true; }
          } catch (e) { /* table not created yet */ }
        }
      }
    }
  } catch (err) {
    status.lastError = (err && err.message) ? String(err.message) : String(err);
  } finally {
    if (conn) { try { await conn.end(); } catch (e) { /* ignore */ } }
  }
  return status;
}

function validDatabaseName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(name);
}

export async function ensureDatabases(options = {}) {
  const cfg = loadConfig();
  if (cfg.db.external) {
    throw new Error('ensureDatabases provisions the managed local instance only. FINLENS_DB_EXTERNAL=1 is set; for an external server create the database yourself and run "npm run setup-external".');
  }
  const databases = Array.isArray(options.databases) && options.databases.length ? options.databases : PROTECTED_DATABASES.slice();
  for (const name of databases) {
    if (!validDatabaseName(name)) throw new Error('Invalid database name "' + name + '". Use only letters, digits and underscores.');
  }
  const appUser = String(options.user || cfg.db.user || '');
  if (!/^[A-Za-z0-9_]{1,32}$/.test(appUser)) throw new Error('Invalid app database user "' + appUser + '".');
  const appPassword = options.password !== undefined ? String(options.password) : String(cfg.db.password || '');
  if (!appPassword) {
    throw new Error('FINLENS_DB_PASSWORD is not set. Run "npm run db:init" to generate server/.env credentials (or set FINLENS_DB_PASSWORD).');
  }

  let conn;
  try {
    conn = await mysql.createConnection({ host: '127.0.0.1', port: cfg.mysql.port, user: 'root', password: '', connectTimeout: 5000 });
  } catch (err) {
    throw new Error('Could not connect to the managed MySQL instance as root on 127.0.0.1:' + cfg.mysql.port + ' (' + (err && err.code ? err.code : (err && err.message)) + '). Start it with "npm run db:start" or "npm run db:init".');
  }
  const created = [];
  const hosts = ['127.0.0.1', 'localhost'];
  if (!isLoopbackHost(cfg.db.host) && hosts.indexOf(String(cfg.db.host).toLowerCase()) === -1) hosts.push('%');
  try {
    const [dbRows] = await conn.query('SHOW DATABASES');
    const present = new Set(dbRows.map((r) => Object.values(r)[0]));
    for (const name of databases) {
      if (!present.has(name)) created.push(name);
      await conn.query('CREATE DATABASE IF NOT EXISTS `' + name + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    }
    const userSql = mysqlBase.escape(appUser);
    const passSql = mysqlBase.escape(appPassword);
    for (const host of hosts) {
      const account = userSql + '@' + mysqlBase.escape(host);
      await conn.query('CREATE USER IF NOT EXISTS ' + account + ' IDENTIFIED BY ' + passSql);
      await conn.query('ALTER USER ' + account + ' IDENTIFIED BY ' + passSql);
      for (const name of databases) {
        await conn.query(
          'GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON `' + name + '`.* TO ' + account
        );
      }
    }
  } catch (err) {
    throw new Error('Failed to provision FinLens databases/app user: ' + (err && err.message ? err.message : err));
  } finally {
    try { await conn.end(); } catch (e) { /* ignore */ }
  }
  return {
    ok: true,
    port: cfg.mysql.port,
    databases: databases.slice(),
    created,
    user: appUser,
    hosts
  };
}

function normalizeDbConfig(dbConfig) {
  if (!dbConfig || typeof dbConfig !== 'object') throw new Error('ensureSchemaFor requires a dbConfig object.');
  const database = dbConfig.name || dbConfig.database;
  if (!validDatabaseName(database)) throw new Error('Invalid database name "' + (database || '') + '". Use only letters, digits and underscores.');
  return {
    host: dbConfig.host || '127.0.0.1',
    port: Number(dbConfig.port || 3307),
    user: dbConfig.user || 'finlens',
    password: dbConfig.password === undefined ? '' : String(dbConfig.password),
    name: database
  };
}

export async function ensureSchemaFor(dbConfig) {
  const normalized = normalizeDbConfig(dbConfig);
  const pool = createPool(normalized);
  try {
    await ensureSchema(pool);
    const info = await dbInfo(pool);
    return {
      ok: true,
      database: info.database || normalized.name,
      host: normalized.host,
      port: normalized.port,
      serverVersion: info.serverVersion,
      schemaVersion: 1
    };
  } catch (err) {
    if (err instanceof FinLensDbError && err.code === 'db_unavailable') {
      throw new Error('Could not connect to MySQL database "' + normalized.name + '" at ' + normalized.host + ':' + normalized.port + '. Make sure the managed instance is running ("npm run db:start" / "npm start") or check your external DB settings. ' + err.message);
    }
    if (err && (err.code === 'ER_BAD_DB_ERROR' || /unknown database/i.test(String(err.message)))) {
      throw new Error('Database "' + normalized.name + '" does not exist on ' + normalized.host + ':' + normalized.port + '. Create it (utf8mb4) with an admin account first, or let "npm start" provision the managed instance.');
    }
    if (err && (err.code === 'ER_ACCESS_DENIED_ERROR' || /access denied/i.test(String(err.message)))) {
      throw new Error('MySQL rejected the configured credentials for user "' + normalized.user + '" on ' + normalized.host + ':' + normalized.port + '. Check FINLENS_DB_USER / FINLENS_DB_PASSWORD (server/.env) or rerun "npm run db:init" for the managed instance.');
    }
    throw err;
  } finally {
    try { await pool.end(); } catch (e) { /* ignore */ }
  }
}

export async function setupExternal() {
  const cfg = loadConfig();
  if (!cfg.db.external) {
    throw new Error('setup-external requires FINLENS_DB_EXTERNAL=1. Set it in the environment (or server/.env) along with FINLENS_DB_HOST, FINLENS_DB_PORT, FINLENS_DB_USER, FINLENS_DB_PASSWORD and FINLENS_DB_NAME, then run "npm run setup-external" again.');
  }
  if (!cfg.db.user) throw new Error('FINLENS_DB_USER is required for external setup.');
  const result = await ensureSchemaFor({ ...cfg.db, name: cfg.db.name });
  return { ...result, external: true };
}

async function removeDataDir(dataDir) {
  const deadline = Date.now() + 15000;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 150 });
      return;
    } catch (e) {
      lastErr = e;
      if (!e || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(e.code)) throw e;
      await delay(400);
    }
  }
  throw new Error('Could not remove the managed MySQL data directory "' + dataDir + '" (files may still be locked by a running mysqld process): ' + (lastErr && lastErr.message ? lastErr.message : lastErr));
}

export async function resetManagedInstance(options = {}) {
  if (!options.yes) {
    throw new Error('reset deletes the managed MySQL data directory and all FinLens databases. Re-run with "--yes" (e.g. "npm run db:reset -- --yes") to confirm.');
  }
  return withAdminLock(async () => {
    const cfg = loadConfig();
    if (cfg.db.external) throw new Error('resetManagedInstance only applies to the managed local instance (FINLENS_DB_EXTERNAL is enabled).');
    if (!cfg.mysql.mysqldPath) throw new Error(describeMissingMysql(cfg));
    await stopManagedInner(cfg);
    await removeDataDir(cfg.mysql.dataDir);
    initializeDataDir(cfg);
    await startManaged(cfg);
    await ensureDatabases({ databases: PROTECTED_DATABASES.slice() });
    const schemas = [];
    for (const name of PROTECTED_DATABASES) {
      const res = await ensureSchemaFor({ ...cfg.db, name, password: cfg.db.password });
      schemas.push(res.database);
    }
    return {
      ok: true,
      reset: true,
      host: '127.0.0.1',
      port: cfg.mysql.port,
      dataDir: cfg.mysql.dataDir,
      databases: PROTECTED_DATABASES.slice(),
      schemas,
      user: cfg.db.user
    };
  });
}

function usage() {
  return [
    'Usage: node server/admin.mjs <command> [options]',
    'Commands:',
    '  init             Initialize managed MySQL instance, databases, app user and schema (idempotent)',
    '  start            Start managed MySQL if needed and ensure databases/user/schema',
    '  ensure           Same as init/start',
    '  stop             Gracefully shut down the managed MySQL instance',
    '  status           Print managed instance and database status (no secrets)',
    '  reset --yes      Destructively reset the managed instance and databases',
    '  setup-external   Validate external MySQL settings (FINLENS_DB_EXTERNAL=1) and ensure schema'
  ].join('\n');
}

async function runCli(argv) {
  const command = (argv[0] || 'ensure').toLowerCase();
  const args = argv.slice(1);
  const yes = args.indexOf('--yes') !== -1 || args.indexOf('-y') !== -1;

  if (command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(usage() + '\n');
    return 0;
  }
  if (command === 'init' || command === 'start' || command === 'ensure') {
    await ensureEnvFile();
    const cfg = loadConfig();
    if (cfg.db.external) {
      throw new Error('FINLENS_DB_EXTERNAL=1 is set; the managed instance is not started. Use "npm run setup-external" to ensure the schema on your external MySQL server, then "npm start".');
    }
    const instance = await ensureManagedInstance({ start: true });
    const provisioned = await ensureDatabases({ databases: PROTECTED_DATABASES.slice() });
    for (const name of PROTECTED_DATABASES) {
      await ensureSchemaFor({ ...cfg.db, name, password: cfg.db.password });
    }
    process.stdout.write(
      'FinLens managed MySQL is ready at 127.0.0.1:' + instance.port + ' (MySQL ' + (instance.serverVersion || 'unknown') + ').\n' +
      'Databases: ' + provisioned.databases.join(', ') + ' (schema v1 ensured).\n' +
      'App user: ' + provisioned.user + ' (hosts: ' + provisioned.hosts.join(', ') + ').\n' +
      'Data directory: ' + instance.dataDir + '\n' +
      'Instance state: ' + (instance.started ? 'started now' : 'already running') + '.\n'
    );
    return 0;
  }
  if (command === 'stop') {
    const res = await stopManagedInstance();
    process.stdout.write(res.stopped
      ? 'FinLens managed MySQL stopped (port ' + res.port + ').\n'
      : 'FinLens managed MySQL was not running' + (res.port ? ' on port ' + res.port : '') + '.\n');
    return 0;
  }
  if (command === 'status') {
    const status = await managedStatus();
    process.stdout.write(JSON.stringify(status, null, 2) + '\n');
    return 0;
  }
  if (command === 'reset') {
    if (!yes) {
      process.stderr.write('reset is destructive: it stops the managed instance and deletes its data directory and FinLens databases.\nRe-run with --yes to confirm: node server/admin.mjs reset --yes\n');
      return 2;
    }
    await ensureEnvFile();
    const res = await resetManagedInstance({ yes: true });
    process.stdout.write(
      'FinLens managed MySQL reset complete at 127.0.0.1:' + res.port + '.\n' +
      'Databases recreated: ' + res.databases.join(', ') + ' (schema v1 ensured).\n' +
      'Data directory: ' + res.dataDir + '\n'
    );
    return 0;
  }
  if (command === 'setup-external') {
    const res = await setupExternal();
    process.stdout.write(
      'External MySQL connection OK (' + res.host + ':' + res.port + '), database "' + res.database + '" schema v1 ensured' +
      (res.serverVersion ? ' on MySQL ' + res.serverVersion : '') + '.\n'
    );
    return 0;
  }
  process.stderr.write('Unknown command "' + command + '".\n' + usage() + '\n');
  return 2;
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
  runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code || 0;
  }).catch((err) => {
    process.stderr.write('FinLens db admin error: ' + (err && err.message ? err.message : String(err)) + '\n');
    process.exitCode = 1;
  });
}

export { isInitialized, validDatabaseName };
