const S = () => window.FinLens.storage;

const NETWORK_ERROR = 'Could not reach the local FinLens server. Make sure it is running, then retry.';

async function requestJson(method, path, body) {
  const init = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' }
  };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, init);
  } catch (e) {
    return { ok: false, status: 0, code: 'network_error', error: NETWORK_ERROR };
  }
  let data = null;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = null;
  }
  if (res.ok && data && data.ok === true) {
    return { ok: true, status: res.status, data };
  }
  const err = data && data.error;
  const code = (err && typeof err === 'object' && err.code) || (err && typeof err === 'string' ? 'error' : 'http_error');
  const message = (err && typeof err === 'object' && err.message)
    || (typeof err === 'string' ? err : '')
    || ('The local FinLens server returned HTTP ' + res.status + '.');
  return { ok: false, status: res.status, code, error: message, data };
}

export async function loadServerState() {
  return S().loadState();
}

export async function saveServerState(state) {
  return S().saveState(state);
}

export async function getAuthStatus() {
  return requestJson('GET', '/api/auth/status');
}

export async function setupAdmin(input) {
  return requestJson('POST', '/api/auth/setup-admin', input || {});
}

export async function register(input) {
  return requestJson('POST', '/api/auth/register', input || {});
}

export async function login(input) {
  return requestJson('POST', '/api/auth/login', input || {});
}

export async function logout() {
  return requestJson('POST', '/api/auth/logout');
}

export async function getMe() {
  return requestJson('GET', '/api/auth/me');
}

export async function listUsers() {
  return requestJson('GET', '/api/admin/users');
}

export async function createUser(input) {
  return requestJson('POST', '/api/admin/users', input || {});
}

export async function updateUser(id, patch) {
  return requestJson('PATCH', '/api/admin/users/' + encodeURIComponent(id), patch || {});
}

export async function deleteUser(id) {
  return requestJson('DELETE', '/api/admin/users/' + encodeURIComponent(id));
}
