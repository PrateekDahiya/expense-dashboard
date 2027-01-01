/* FinLens — backend configuration loading and resolution (server-only, ESM). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(MODULE_DIR, '..');
export const ENV_PATH = path.join(REPO_ROOT, 'server', '.env');
export const ENV_EXAMPLE_PATH = path.join(REPO_ROOT, 'server', '.env.example');

export const DEFAULT_DB_HOST = '127.0.0.1';
export const DEFAULT_DB_PORT = 3307;
export const DEFAULT_DB_USER = 'finlens';
export const DEFAULT_DB_NAME = 'finlens';
export const DEFAULT_HTTP_HOST = '127.0.0.1';
export const DEFAULT_HTTP_PORT = 4173;
export const DEFAULT_MYSQL_PORT = 3307;
export const DEFAULT_DATADIR_REL = path.join('server', 'mysql-data');
export const PROTECTED_DATABASES = ['finlens', 'finlens_test', 'finlens_e2e'];

export function parseEnvText(text) {
  const out = {};
  String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) return;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return;
    let value = trimmed.slice(eq + 1).trim();
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) value = value.slice(1, -1);
    }
    out[key] = value;
  });
  return out;
}

export function readEnvFile(envPath = ENV_PATH) {
  try {
    return parseEnvText(fs.readFileSync(envPath, 'utf8'));
  } catch (e) {
    if (e && e.code === 'ENOENT') return {};
    throw e;
  }
}

function toBool(v, fallback = false) {
  if (v === undefined || v === null || v === '') return fallback;
  if (typeof v === 'boolean') return v;
  return ['1', 'true', 'yes', 'on'].indexOf(String(v).trim().toLowerCase()) !== -1;
}

function toInt(v, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function resolveFromRoot(p, root) {
  if (!p) return p;
  return path.isAbsolute(p) ? path.normalize(p) : path.resolve(root, p);
}

function candidateMysqldPaths(env, root) {
  const isWin = process.platform === 'win32';
  const exe = isWin ? 'mysqld.exe' : 'mysqld';
  const join = (...parts) => path.join(...parts);
  const candidates = [];
  const push = (p) => { if (p && candidates.indexOf(p) === -1) candidates.push(p); };

  if (env.FINLENS_MYSQLD) push(resolveFromRoot(env.FINLENS_MYSQLD, root));
  if (env.FINLENS_MYSQL_BASEDIR) {
    const base = resolveFromRoot(env.FINLENS_MYSQL_BASEDIR, root);
    push(join(base, 'bin', exe));
    push(join(base, exe));
  }
  if (isWin) {
    const roots = [
      'C:\\Program Files\\MySQL\\MySQL Server 8.0',
      'C:\\Program Files\\MySQL\\MySQL Server 8.4',
      'C:\\Program Files\\MySQL\\MySQL Server 8.1',
      'C:\\Program Files\\MySQL\\MySQL Server 9.0',
      'C:\\Program Files\\MySQL\\MySQL Server 9.1',
      'C:\\Program Files (x86)\\MySQL\\MySQL Server 8.0',
      'C:\\xampp\\mysql',
      'C:\\laragon\\bin\\mysql'
    ];
    roots.forEach((base) => push(join(base, 'bin', exe)));
  } else {
    ['/usr/local/mysql', '/usr', '/opt/homebrew/opt/mysql', '/usr/local/opt/mysql', '/opt/mysql'].forEach((base) => push(join(base, 'bin', exe)));
    push('/usr/sbin/mysqld');
    push('/usr/local/sbin/mysqld');
  }
  const pathDirs = String(env.PATH || process.env.PATH || '').split(path.delimiter).filter(Boolean);
  pathDirs.forEach((dir) => push(join(dir, exe)));
  return candidates;
}

function detectMysql(env, root) {
  const candidates = candidateMysqldPaths(env, root);
  let found = null;
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) { found = candidate; break; }
    } catch (e) { /* keep looking */ }
  }
  if (!found) {
    return { mysqldPath: null, baseDir: env.FINLENS_MYSQL_BASEDIR ? resolveFromRoot(env.FINLENS_MYSQL_BASEDIR, root) : null, checkedPaths: candidates };
  }
  let baseDir = null;
  if (env.FINLENS_MYSQL_BASEDIR) baseDir = resolveFromRoot(env.FINLENS_MYSQL_BASEDIR, root);
  if (!baseDir) {
    const dir = path.dirname(found);
    baseDir = path.basename(dir).toLowerCase() === 'bin' ? path.dirname(dir) : dir;
  }
  return { mysqldPath: found, baseDir, checkedPaths: candidates };
}

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
    this.code = 'config_error';
  }
}

export function loadConfig(overrides = {}) {
  const rootDir = overrides.rootDir ? path.resolve(overrides.rootDir) : REPO_ROOT;
  const envPath = overrides.envPath ? path.resolve(overrides.envPath) : path.join(rootDir, 'server', '.env');
  const fileEnv = readEnvFile(envPath);
  const envVal = (key, fallback) => {
    if (process.env[key] !== undefined) return process.env[key];
    if (fileEnv[key] !== undefined) return fileEnv[key];
    return fallback;
  };

  const external = overrides.db && overrides.db.external !== undefined
    ? toBool(overrides.db.external, false)
    : toBool(envVal('FINLENS_DB_EXTERNAL'), false);

  const mysqlPort = overrides.mysql && overrides.mysql.port !== undefined
    ? toInt(overrides.mysql.port, DEFAULT_MYSQL_PORT)
    : toInt(envVal('FINLENS_MYSQL_PORT'), toInt(envVal('FINLENS_DB_PORT'), DEFAULT_DB_PORT));

  const dbPortDefault = toInt(envVal('FINLENS_MYSQL_PORT'), DEFAULT_DB_PORT);
  const dbPort = overrides.db && overrides.db.port !== undefined
    ? toInt(overrides.db.port, DEFAULT_DB_PORT)
    : toInt(envVal('FINLENS_DB_PORT'), dbPortDefault);

  const dataDirRaw = (overrides.mysql && overrides.mysql.dataDir) || envVal('FINLENS_MYSQL_DATADIR', DEFAULT_DATADIR_REL);
  const dataDir = resolveFromRoot(String(dataDirRaw), rootDir);

  const detected = detectMysql({
    FINLENS_MYSQLD: envVal('FINLENS_MYSQLD'),
    FINLENS_MYSQL_BASEDIR: envVal('FINLENS_MYSQL_BASEDIR'),
    PATH: process.env.PATH
  }, rootDir);

  const mysqlBaseDirOverride = overrides.mysql && overrides.mysql.baseDir;
  const mysqlPathOverride = overrides.mysql && overrides.mysql.mysqldPath;
  const mysqldPath = mysqlPathOverride ? resolveFromRoot(mysqlPathOverride, rootDir) : detected.mysqldPath;
  let baseDir = mysqlBaseDirOverride ? resolveFromRoot(mysqlBaseDirOverride, rootDir) : detected.baseDir;
  if (mysqlPathOverride) {
    const dir = path.dirname(mysqldPath);
    baseDir = path.basename(dir).toLowerCase() === 'bin' ? path.dirname(dir) : dir;
  }

  const db = {
    host: (overrides.db && overrides.db.host) || envVal('FINLENS_DB_HOST', DEFAULT_DB_HOST),
    port: dbPort,
    user: (overrides.db && overrides.db.user) || envVal('FINLENS_DB_USER', DEFAULT_DB_USER),
    password: overrides.db && overrides.db.password !== undefined ? overrides.db.password : envVal('FINLENS_DB_PASSWORD', ''),
    name: (overrides.db && (overrides.db.name || overrides.db.database)) || envVal('FINLENS_DB_NAME', DEFAULT_DB_NAME),
    external
  };

  const http = {
    host: (overrides.http && overrides.http.host) || envVal('FINLENS_HTTP_HOST', DEFAULT_HTTP_HOST),
    port: overrides.http && overrides.http.port !== undefined ? toInt(overrides.http.port, DEFAULT_HTTP_PORT) : toInt(envVal('FINLENS_HTTP_PORT'), DEFAULT_HTTP_PORT)
  };

  if (!/^[A-Za-z0-9_]{1,64}$/.test(String(db.name))) {
    throw new ConfigError('Invalid database name "' + db.name + '". Use only letters, digits and underscores.');
  }

  return {
    db,
    http,
    mysql: {
      port: mysqlPort,
      baseDir: baseDir || null,
      dataDir,
      mysqldPath: mysqldPath || null,
      checkedPaths: detected.checkedPaths,
      errorLog: path.join(dataDir, 'error.log')
    },
    rootDir,
    envPath,
    server: {
      rootDir,
      envPath,
      envExamplePath: path.join(rootDir, 'server', '.env.example'),
      serverScript: path.join(rootDir, 'server', 'server.mjs'),
      adminScript: path.join(rootDir, 'server', 'admin.mjs')
    }
  };
}

export function getConfig() {
  return loadConfig();
}

export function describeMissingMysql(cfg) {
  const checked = (cfg.mysql.checkedPaths || []).slice(0, 12).join(', ');
  return 'Could not find a MySQL 8+ server binary (mysqld). Checked: ' + (checked || '(no candidates)') +
    '. Install MySQL 8+ or set FINLENS_MYSQL_BASEDIR (or FINLENS_MYSQLD) to your MySQL install directory/binary, or use an external MySQL server with FINLENS_DB_EXTERNAL=1 and run "npm run setup-external".';
}
