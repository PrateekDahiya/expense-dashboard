/* FinLens — HTTP server (API + safe static serving) built on Node's built-in http module. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import {
  createPool, ensureSchema, readState, replaceState, resetState, resetAllData, dbInfo,
  classifyDbError, FinLensDbError, stateIsEmpty, storageHelpers
} from './db.mjs';
import {
  AuthError, isAuthError,
  getAuthStatus, createAdmin, registerUser, adminCreateUser, authenticate,
  createSession, getSessionUser, getSessionToken, deleteSession,
  listUsers, updateUser, deleteUser,
  serializeSessionCookie, clearSessionCookie
} from './auth.mjs';

const __filename = fileURLToPath(import.meta.url);
const SERVER_DIR = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(SERVER_DIR, '..');

export const JSON_BODY_LIMIT = 10 * 1024 * 1024;
const MAX_DRAIN_BYTES = 128 * 1024 * 1024;
const SCHEMA_VERSION = 1;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.wasm': 'application/wasm'
};

function mimeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function baseSecurityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
}

function sendJson(res, status, body, extraHeaders = {}) {
  if (res.writableEnded) return;
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store'
  }, baseSecurityHeaders(), extraHeaders);
  try {
    res.writeHead(status, headers);
    res.end(payload);
  } catch (e) { try { res.destroy(); } catch (e2) { /* ignore */ } }
}

function sendText(res, status, text, extraHeaders = {}) {
  if (res.writableEnded) return;
  const payload = Buffer.from(String(text), 'utf8');
  const headers = Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store'
  }, baseSecurityHeaders(), extraHeaders);
  try {
    res.writeHead(status, headers);
    res.end(payload);
  } catch (e) { try { res.destroy(); } catch (e2) { /* ignore */ } }
}

function apiError(code, message) {
  return { ok: false, error: { code, message } };
}

function errorStatusFor(err) {
  if (err instanceof FinLensDbError) {
    if (err.code === 'invalid_state') return 400;
    if (err.code === 'invalid_input') return 400;
    if (err.code === 'reset_forbidden') return 403;
    if (err.code === 'db_busy') return 503;
    if (err.code === 'db_unavailable') return 503;
    return 500;
  }
  return 500;
}

function errorPayloadFor(err) {
  if (err instanceof FinLensDbError) {
    return apiError(err.code, err.message);
  }
  return apiError('internal_error', 'Unexpected server error.');
}

function sendApiFailure(res, err, context) {
  if (isAuthError(err)) {
    sendJson(res, err.status || 400, apiError(err.code || 'invalid_input', err.message || 'Invalid request.'));
    return;
  }
  const status = errorStatusFor(err);
  const payload = errorPayloadFor(err);
  if (!(err instanceof FinLensDbError)) {
    console.error('[finlens] ' + context + ' failed: ' + (err && err.message ? err.message : String(err)));
  }
  sendJson(res, status, payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    let size = 0;
    let tooLarge = Number.isFinite(declared) && declared > JSON_BODY_LIMIT;
    const chunks = [];
    let settled = false;
    const done = (err, value) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(value);
    };
    req.on('data', (chunk) => {
      size += chunk.length;
      if (tooLarge || size > JSON_BODY_LIMIT) {
        tooLarge = true;
        chunks.length = 0;
        if (size > MAX_DRAIN_BYTES) {
          done(Object.assign(new Error('Body exceeds drain limit.'), { code: 'payload_too_large' }));
          try { req.destroy(); } catch (e) { /* ignore */ }
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) done(Object.assign(new Error('Payload too large.'), { code: 'payload_too_large' }));
      else done(null, Buffer.concat(chunks));
    });
    req.on('error', (err) => done(Object.assign(err, { code: 'request_error' })));
    req.on('aborted', () => done(Object.assign(new Error('Request aborted.'), { code: 'client_aborted' })));
  });
}

async function readJsonBody(req, res) {
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') {
    try { req.resume(); } catch (e) { /* ignore */ }
    sendJson(res, 415, apiError('unsupported_media_type', 'Content-Type must be application/json.'));
    return null;
  }
  let raw;
  try {
    raw = await readBody(req);
  } catch (err) {
    if (err && err.code === 'payload_too_large') {
      sendJson(res, 413, apiError('payload_too_large', 'Request body exceeds the 10 MB limit.'));
    } else if (err && err.code === 'client_aborted') {
      try { res.destroy(); } catch (e) { /* ignore */ }
    } else {
      sendJson(res, 400, apiError('invalid_json', 'Request body could not be read.'));
    }
    return null;
  }
  let body;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    sendJson(res, 400, apiError('invalid_json', 'Request body is not valid JSON.'));
    return null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, apiError('invalid_input', 'Request body must be a JSON object.'));
    return null;
  }
  return body;
}

export async function createFinLensServer(options = {}) {
  const cfg = loadConfig();
  const rawDb = Object.assign({}, cfg.db, options.dbConfig || {});
  const dbConfig = {
    host: rawDb.host || cfg.db.host,
    port: Number(rawDb.port || cfg.db.port),
    user: rawDb.user || cfg.db.user,
    password: rawDb.password === undefined ? cfg.db.password : String(rawDb.password),
    name: rawDb.name || rawDb.database || cfg.db.name
  };
  const httpHost = options.httpHost || cfg.http.host || '127.0.0.1';
  const httpPort = options.httpPort !== undefined ? Number(options.httpPort) : cfg.http.port;
  const staticRoot = path.resolve(options.rootDir || cfg.rootDir || DEFAULT_ROOT);

  const pool = createPool(dbConfig);
  let serverVersion = null;
  try {
    await ensureSchema(pool);
    const info = await dbInfo(pool);
    serverVersion = info.serverVersion;
  } catch (err) {
    try { await pool.end(); } catch (e) { /* ignore */ }
    if (err instanceof FinLensDbError) throw err;
    throw classifyDbError(err);
  }

  function buildStorage(bytes, updatedAt) {
    return {
      engine: 'mysql',
      database: dbConfig.name,
      host: dbConfig.host,
      port: dbConfig.port,
      bytes,
      updatedAt,
      serverVersion,
      schemaVersion: SCHEMA_VERSION
    };
  }

  async function handleHealth(req, res) {
    try {
      const info = await dbInfo(pool);
      sendJson(res, 200, {
        ok: true,
        service: 'finlens',
        database: 'mysql',
        dbName: info.database || dbConfig.name,
        serverVersion: info.serverVersion || serverVersion,
        schemaVersion: SCHEMA_VERSION,
        time: new Date().toISOString()
      });
    } catch (err) {
      const classified = classifyDbError(err);
      sendJson(res, 503, apiError('db_unavailable', classified.code === 'db_unavailable'
        ? classified.message
        : 'Database is unavailable. Make sure the local MySQL instance is running.'));
    }
  }

  async function handleGetState(req, res, user) {
    try {
      const result = await readState(pool, user.id);
      sendJson(res, 200, {
        ok: true,
        state: result.state,
        empty: result.empty,
        storage: buildStorage(result.bytes, result.updatedAt)
      });
    } catch (err) {
      sendApiFailure(res, classifyDbError(err), 'GET /api/state');
    }
  }

  async function handlePutState(req, res, user) {
    const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (ct !== 'application/json') {
      try { req.resume(); } catch (e) { /* ignore */ }
      sendJson(res, 415, apiError('unsupported_media_type', 'Content-Type must be application/json.'));
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (err) {
      if (err && err.code === 'payload_too_large') {
        sendJson(res, 413, apiError('payload_too_large', 'Request body exceeds the 10 MB limit.'));
      } else if (err && err.code === 'client_aborted') {
        try { res.destroy(); } catch (e) { /* ignore */ }
      } else {
        sendJson(res, 400, apiError('invalid_json', 'Request body could not be read.'));
      }
      return;
    }
    let body;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch (e) {
      sendJson(res, 400, apiError('invalid_json', 'Request body is not valid JSON.'));
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.prototype.hasOwnProperty.call(body, 'state')) {
      sendJson(res, 400, apiError('invalid_state', 'Request body must be a JSON object with a "state" property.'));
      return;
    }
    try {
      const result = await replaceState(pool, user.id, body.state);
      sendJson(res, 200, {
        ok: true,
        empty: stateIsEmpty(body.state),
        storage: buildStorage(result.bytes, result.updatedAt)
      });
    } catch (err) {
      sendApiFailure(res, err, 'PUT /api/state');
    }
  }

  async function handleDeleteState(req, res, user) {
    try {
      const result = await resetState(pool, user.id);
      sendJson(res, 200, {
        ok: true,
        empty: true,
        state: result.state,
        storage: buildStorage(result.bytes, result.updatedAt)
      });
    } catch (err) {
      sendApiFailure(res, classifyDbError(err), 'DELETE /api/state');
    }
  }

  async function currentUser(req) {
    return getSessionUser(pool, req);
  }

  async function handleAuthStatus(req, res) {
    const status = await getAuthStatus(pool);
    sendJson(res, 200, { ok: true, hasUsers: status.hasUsers, hasAdmin: status.hasAdmin });
  }

  async function handleSetupAdmin(req, res) {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const user = await createAdmin(pool, body);
    const session = await createSession(pool, user.id);
    sendJson(res, 200, { ok: true, user }, { 'Set-Cookie': serializeSessionCookie(session.token, session.maxAgeSeconds) });
  }

  async function handleRegister(req, res) {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const user = await registerUser(pool, body);
    const session = await createSession(pool, user.id);
    sendJson(res, 200, { ok: true, user }, { 'Set-Cookie': serializeSessionCookie(session.token, session.maxAgeSeconds) });
  }

  async function handleLogin(req, res) {
    const body = await readJsonBody(req, res);
    if (!body) return;
    const user = await authenticate(pool, body.email, body.password);
    const session = await createSession(pool, user.id);
    sendJson(res, 200, { ok: true, user }, { 'Set-Cookie': serializeSessionCookie(session.token, session.maxAgeSeconds) });
  }

  async function handleLogout(req, res) {
    try { req.resume(); } catch (e) { /* ignore */ }
    const token = getSessionToken(req);
    if (token) await deleteSession(pool, token);
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
  }

  async function handleMe(req, res) {
    const user = await currentUser(req);
    if (!user) {
      sendJson(res, 401, apiError('unauthenticated', 'Authentication required.'));
      return;
    }
    sendJson(res, 200, { ok: true, user });
  }

  async function requireAdmin(req, res) {
    const user = await currentUser(req);
    if (!user) {
      sendJson(res, 401, apiError('unauthenticated', 'Authentication required.'));
      return null;
    }
    if (user.role !== 'admin') {
      sendJson(res, 403, apiError('forbidden', 'Administrator access is required.'));
      return null;
    }
    return user;
  }

  async function handleAdminListUsers(req, res) {
    const adminUser = await requireAdmin(req, res);
    if (!adminUser) return;
    const users = await listUsers(pool);
    sendJson(res, 200, { ok: true, users });
  }

  async function handleAdminCreateUser(req, res) {
    const adminUser = await requireAdmin(req, res);
    if (!adminUser) return;
    const body = await readJsonBody(req, res);
    if (!body) return;
    const user = await adminCreateUser(pool, body);
    sendJson(res, 201, { ok: true, user });
  }

  async function handleAdminUpdateUser(req, res, targetId) {
    const adminUser = await requireAdmin(req, res);
    if (!adminUser) return;
    const body = await readJsonBody(req, res);
    if (!body) return;
    const user = await updateUser(pool, targetId, adminUser.id, body);
    sendJson(res, 200, { ok: true, user });
  }

  async function handleAdminDeleteUser(req, res, targetId) {
    const adminUser = await requireAdmin(req, res);
    if (!adminUser) return;
    const deleted = await deleteUser(pool, targetId, adminUser.id);
    sendJson(res, 200, { ok: true, deleted });
  }

  async function handleApi(req, res, pathname) {
    const method = String(req.method || 'GET').toUpperCase();
    if (pathname === '/api/health') {
      if (method !== 'GET') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/health.'), { Allow: 'GET' });
        return;
      }
      await handleHealth(req, res);
      return;
    }
    if (pathname === '/api/auth/status') {
      if (method !== 'GET') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/status.'), { Allow: 'GET' });
        return;
      }
      await handleAuthStatus(req, res);
      return;
    }
    if (pathname === '/api/auth/setup-admin') {
      if (method !== 'POST') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/setup-admin.'), { Allow: 'POST' });
        return;
      }
      await handleSetupAdmin(req, res);
      return;
    }
    if (pathname === '/api/auth/register') {
      if (method !== 'POST') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/register.'), { Allow: 'POST' });
        return;
      }
      await handleRegister(req, res);
      return;
    }
    if (pathname === '/api/auth/login') {
      if (method !== 'POST') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/login.'), { Allow: 'POST' });
        return;
      }
      await handleLogin(req, res);
      return;
    }
    if (pathname === '/api/auth/logout') {
      if (method !== 'POST') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/logout.'), { Allow: 'POST' });
        return;
      }
      await handleLogout(req, res);
      return;
    }
    if (pathname === '/api/auth/me') {
      if (method !== 'GET') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/auth/me.'), { Allow: 'GET' });
        return;
      }
      await handleMe(req, res);
      return;
    }
    if (pathname === '/api/admin/users') {
      if (method === 'GET') { await handleAdminListUsers(req, res); return; }
      if (method === 'POST') { await handleAdminCreateUser(req, res); return; }
      sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/admin/users.'), { Allow: 'GET, POST' });
      return;
    }
    const adminUserMatch = /^\/api\/admin\/users\/([^/]+)$/.exec(pathname);
    if (adminUserMatch) {
      let targetId;
      try { targetId = decodeURIComponent(adminUserMatch[1]); } catch (e) { targetId = adminUserMatch[1]; }
      if (!targetId) {
        sendJson(res, 404, apiError('not_found', 'Unknown API endpoint.'));
        return;
      }
      if (method === 'PATCH') { await handleAdminUpdateUser(req, res, targetId); return; }
      if (method === 'DELETE') { await handleAdminDeleteUser(req, res, targetId); return; }
      sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/admin/users/:id.'), { Allow: 'PATCH, DELETE' });
      return;
    }
    if (pathname === '/api/state') {
      if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') {
        sendJson(res, 405, apiError('method_not_allowed', 'Method ' + method + ' is not allowed for /api/state.'), { Allow: 'GET, PUT, DELETE' });
        return;
      }
      const user = await currentUser(req);
      if (!user) {
        sendJson(res, 401, apiError('unauthenticated', 'Authentication required.'));
        return;
      }
      if (user.role !== 'user') {
        sendJson(res, 403, apiError('forbidden', 'Administrators cannot access transaction data.'));
        return;
      }
      if (method === 'GET') { await handleGetState(req, res, user); return; }
      if (method === 'PUT') { await handlePutState(req, res, user); return; }
      if (method === 'DELETE') { await handleDeleteState(req, res, user); return; }
      return;
    }
    sendJson(res, 404, apiError('not_found', 'Unknown API endpoint.'));
  }

  function notFound(res) {
    try { res.setHeader('Cache-Control', 'no-store'); } catch (e) { /* ignore */ }
    sendText(res, 404, 'Not Found');
  }

  function handleStatic(req, res, pathname) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      try { req.resume(); } catch (e) { /* ignore */ }
      sendText(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
      return;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch (e) {
      sendText(res, 400, 'Bad Request');
      return;
    }
    if (decoded.indexOf('\0') !== -1) {
      sendText(res, 400, 'Bad Request');
      return;
    }
    if (decoded.indexOf('\\') !== -1) { notFound(res); return; }
    let rel = decoded;
    if (rel === '/' || rel === '') rel = '/index.html';
    const distRoot = path.join(staticRoot, 'dist');
    const isIndex = rel === '/index.html';
    const isAsset = rel.startsWith('/assets/');
    const isCoreStatic = rel.startsWith('/js/');
    if (!isIndex && !isAsset && !isCoreStatic) { notFound(res); return; }
    const segments = rel.split('/').slice(1);
    for (const seg of segments) {
      if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) { notFound(res); return; }
    }
    // The React production build lives in dist/: index.html and hashed /assets.
    // Core UMD modules, the PDF worker and fonts remain served from the repo root /js.
    const baseRoot = isCoreStatic ? staticRoot : distRoot;
    let filePath;
    try {
      filePath = isIndex ? path.resolve(distRoot, 'index.html') : path.resolve(baseRoot, '.' + rel);
    } catch (e) {
      notFound(res);
      return;
    }
    const rootPrefix = baseRoot.toLowerCase() + path.sep;
    const lower = filePath.toLowerCase();
    if (lower !== baseRoot.toLowerCase() && !lower.startsWith(rootPrefix)) { notFound(res); return; }
    if (isIndex && !fs.existsSync(filePath)) {
      sendText(res, 503, 'FinLens UI is not built yet. Run "npm run build" in the FinLens folder, then reload.');
      return;
    }

    let real;
    let realRoot;
    try {
      real = fs.realpathSync(filePath);
      realRoot = fs.realpathSync(baseRoot);
    } catch (e) {
      notFound(res);
      return;
    }
    const realLower = real.toLowerCase();
    const realRootPrefix = realRoot.toLowerCase() + path.sep;
    if (!realLower.startsWith(realRootPrefix)) { notFound(res); return; }
    const realRel = path.relative(realRoot, real).split(path.sep).join('/');
    const relAllowed = isIndex ? realRel === 'index.html' : isAsset ? realRel.startsWith('assets/') : realRel.startsWith('js/');
    if (!relAllowed) { notFound(res); return; }
    for (const seg of realRel.split('/')) {
      if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) { notFound(res); return; }
    }
    let stat;
    try { stat = fs.statSync(real); } catch (e) { notFound(res); return; }
    if (!stat.isFile()) { notFound(res); return; }

    const headers = Object.assign({
      'Content-Type': mimeFor(real),
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    }, baseSecurityHeaders());
    try {
      res.writeHead(200, headers);
    } catch (e) {
      try { res.destroy(); } catch (e2) { /* ignore */ }
      return;
    }
    if (method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(real);
    stream.on('error', () => { try { res.destroy(); } catch (e) { /* ignore */ } });
    stream.pipe(res);
  }

  async function handleRequest(req, res) {
    let urlObj;
    try {
      urlObj = new URL(String(req.url || '/'), 'http://127.0.0.1');
    } catch (e) {
      sendJson(res, 400, apiError('bad_request', 'Invalid request URL.'));
      return;
    }
    const pathname = urlObj.pathname;
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      try {
        await handleApi(req, res, pathname);
      } catch (err) {
        if (res.headersSent) { try { res.destroy(); } catch (e) { /* ignore */ } return; }
        const normalized = (err instanceof AuthError || err instanceof FinLensDbError) ? err : classifyDbError(err);
        sendApiFailure(res, normalized, String(req.method || 'GET') + ' ' + pathname);
      }
      return;
    }
    handleStatic(req, res, pathname);
  }

  const server = http.createServer((req, res) => {
    Promise.resolve()
      .then(() => handleRequest(req, res))
      .catch((err) => {
        if (res.headersSent) { try { res.destroy(); } catch (e) { /* ignore */ } return; }
        const isApi = String(req.url || '').startsWith('/api');
        if (isApi) {
          console.error('[finlens] request failed: ' + (err && err.message ? err.message : String(err)));
          sendJson(res, 500, apiError('internal_error', 'Unexpected server error.'));
        } else {
          sendText(res, 500, 'Internal Server Error');
        }
      });
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 16000;
  server.keepAliveTimeout = 5000;
  server.on('clientError', (err, socket) => {
    if (socket && socket.writable) {
      try { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); } catch (e) { /* ignore */ }
    }
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      if (err && err.code === 'EADDRINUSE') {
        reject(new Error('HTTP port ' + httpPort + ' on ' + httpHost + ' is already in use. Stop the other process or set FINLENS_HTTP_PORT to a free port.'));
      } else {
        reject(new Error('Could not start FinLens HTTP server on ' + httpHost + ':' + httpPort + ': ' + (err && err.message ? err.message : err)));
      }
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try {
      server.listen(httpPort, httpHost);
    } catch (err) {
      server.removeListener('error', onError);
      server.removeListener('listening', onListening);
      reject(err);
    }
  }).catch(async (err) => {
    try { await pool.end(); } catch (e) { /* ignore */ }
    throw err;
  });

  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : httpPort;
  const host = httpHost;
  const url = 'http://' + (host.indexOf(':') !== -1 ? '[' + host + ']' : host) + ':' + port;

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    await new Promise((resolve) => {
      let finished = false;
      const finish = () => { if (!finished) { finished = true; resolve(); } };
      try {
        server.close(() => finish());
      } catch (e) { finish(); }
      if (typeof server.closeIdleConnections === 'function') {
        try { server.closeIdleConnections(); } catch (e) { /* ignore */ }
      }
      const timer = setTimeout(() => {
        if (typeof server.closeAllConnections === 'function') {
          try { server.closeAllConnections(); } catch (e) { /* ignore */ }
        }
        finish();
      }, 400);
      if (timer && typeof timer.unref === 'function') timer.unref();
    });
    try { await pool.end(); } catch (e) { /* ignore */ }
  }

  async function resetAllAndReport() {
    const result = await resetAllData(pool);
    return { ok: true, resetAll: true, database: result.database };
  }

  async function resetStateAndReport(userId) {
    if (userId === undefined || userId === null || userId === '') {
      return resetAllAndReport();
    }
    const result = await resetState(pool, userId);
    return {
      ok: true,
      empty: true,
      state: result.state,
      storage: buildStorage(result.bytes, result.updatedAt)
    };
  }

  async function storageInfo(userId) {
    const result = await readState(pool, userId);
    let version = serverVersion;
    try {
      const info = await dbInfo(pool);
      if (info.serverVersion) version = info.serverVersion;
    } catch (e) { /* keep cached version */ }
    return {
      engine: 'mysql',
      database: dbConfig.name,
      host: dbConfig.host,
      port: dbConfig.port,
      bytes: result.bytes,
      updatedAt: result.updatedAt,
      serverVersion: version,
      schemaVersion: SCHEMA_VERSION
    };
  }

  return {
    server,
    host,
    port,
    url,
    pool,
    dbConfig,
    close,
    resetAll: resetAllAndReport,
    resetAllData: resetAllAndReport,
    resetState: resetStateAndReport,
    storageInfo,
    staticRoot,
    defaultState: () => storageHelpers.defaultState()
  };
}
