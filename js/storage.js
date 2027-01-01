/* FinLens — state validation, backup/restore and async HTTP persistence backed by the local MySQL server */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.storage = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA_VERSION = 1;
  var DEFAULT_TIMEOUT_MS = 12000;
  var SERVER_HINT = 'Make sure the local FinLens server and MySQL are running (run "npm start" in the FinLens project folder), then retry.';

  function defaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      statements: [],
      customCategories: [],
      rules: [],
      settings: { theme: 'system', dateOrder: 'DMY', activeMonth: null, accountLabel: '', selectedMonths: [], sidebarMode: 'expanded' }
    };
  }

  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

  function validateState(obj) {
    if (!isObj(obj)) return { ok: false, error: 'Backup is not a FinLens data object.' };
    if (obj.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: 'Unsupported data version (expected schema ' + SCHEMA_VERSION + ').' };
    if (!Array.isArray(obj.statements) || !Array.isArray(obj.customCategories) || !Array.isArray(obj.rules)) return { ok: false, error: 'Backup is missing one of: statements, customCategories, rules.' };
    if (!isObj(obj.settings)) return { ok: false, error: 'Backup is missing settings.' };
    if (['system', 'light', 'dark'].indexOf(obj.settings.theme) === -1) return { ok: false, error: 'Invalid theme setting.' };
    if (['DMY', 'MDY'].indexOf(obj.settings.dateOrder) === -1) return { ok: false, error: 'Invalid date order setting.' };
    if (obj.settings.activeMonth !== null && obj.settings.activeMonth !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(obj.settings.activeMonth)) return { ok: false, error: 'Invalid active month in settings.' };
    if (obj.settings.selectedMonths !== undefined) {
      if (!Array.isArray(obj.settings.selectedMonths)) return { ok: false, error: 'Invalid selected months setting.' };
      var selectedSeen = {};
      for (var sm = 0; sm < obj.settings.selectedMonths.length; sm++) {
        var monthValue = obj.settings.selectedMonths[sm];
        if (typeof monthValue !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthValue)) return { ok: false, error: 'Invalid selected month in settings.' };
        if (selectedSeen[monthValue]) return { ok: false, error: 'Duplicate selected month "' + monthValue + '" in settings.' };
        selectedSeen[monthValue] = true;
      }
    }
    if (obj.settings.sidebarMode !== undefined && ['expanded', 'compact'].indexOf(obj.settings.sidebarMode) === -1) return { ok: false, error: 'Invalid sidebar mode setting.' };
    var ids = {};
    for (var i = 0; i < obj.statements.length; i++) {
      var s = obj.statements[i];
      if (!isObj(s) || typeof s.id !== 'string' || !isObj(s.meta) || !Array.isArray(s.transactions)) return { ok: false, error: 'Statement #' + (i + 1) + ' is malformed.' };
      if (ids[s.id]) return { ok: false, error: 'Duplicate statement id "' + s.id + '".' };
      ids[s.id] = true;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.meta.reportMonth || '')) return { ok: false, error: 'Statement "' + (s.fileName || s.id) + '" has an invalid report month.' };
      var txnIds = {};
      for (var j = 0; j < s.transactions.length; j++) {
        var t = s.transactions[j];
        if (!isObj(t) || typeof t.id !== 'string' || typeof t.date !== 'string' || typeof t.description !== 'string') return { ok: false, error: 'A transaction in statement "' + (s.fileName || s.id) + '" is malformed.' };
        if (txnIds[t.id]) return { ok: false, error: 'Duplicate transaction id in statement "' + (s.fileName || s.id) + '".' };
        txnIds[t.id] = true;
        if (!(Number.isInteger(t.debitPaise) && t.debitPaise >= 0) || !(Number.isInteger(t.creditPaise) && t.creditPaise >= 0)) return { ok: false, error: 'Transaction "' + t.id + '" has invalid amounts.' };
        if ((t.debitPaise > 0) === (t.creditPaise > 0)) return { ok: false, error: 'Transaction "' + t.id + '" must have exactly one positive debit or credit amount.' };
        if (t.balancePaise !== null && t.balancePaise !== undefined && !Number.isInteger(t.balancePaise)) return { ok: false, error: 'Transaction "' + t.id + '" has an invalid balance.' };
      }
    }
    for (var c = 0; c < obj.customCategories.length; c++) {
      var cat = obj.customCategories[c];
      if (!isObj(cat) || typeof cat.id !== 'string' || typeof cat.name !== 'string' || ['expense', 'income', 'excluded'].indexOf(cat.kind) === -1 || !/^#[0-9a-fA-F]{6}$/.test(cat.color || '')) return { ok: false, error: 'Custom category #' + (c + 1) + ' is malformed.' };
    }
    for (var r = 0; r < obj.rules.length; r++) {
      var rule = obj.rules[r];
      if (!isObj(rule) || typeof rule.pattern !== 'string' || !rule.pattern.trim() || typeof rule.categoryId !== 'string' || ['contains', 'equals', 'startsWith', 'regex'].indexOf(rule.match) === -1 || ['any', 'debit', 'credit'].indexOf(rule.direction) === -1) return { ok: false, error: 'Rule #' + (r + 1) + ' is malformed.' };
    }
    return { ok: true, state: obj };
  }

  function exportBackup(state) {
    return JSON.stringify(state, null, 2);
  }

  function normalizeSettings(settings) {
    if (!settings || typeof settings !== 'object') return settings;
    settings.accountLabel = settings.accountLabel || '';
    if (settings.activeMonth === undefined) settings.activeMonth = null;
    if (!Array.isArray(settings.selectedMonths)) settings.selectedMonths = [];
    if (settings.sidebarMode === undefined || settings.sidebarMode === null) settings.sidebarMode = 'expanded';
    return settings;
  }

  function importBackup(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'The backup file is empty.' };
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { ok: false, error: 'The backup file is not valid JSON.' }; }
    var valid = validateState(parsed);
    if (!valid.ok) return { ok: false, error: valid.error };
    normalizeSettings(parsed.settings);
    return { ok: true, state: parsed };
  }

  function byteSize(json) {
    try { return new Blob([json]).size; } catch (e) { return (json || '').length * 2; }
  }

  function storageEstimate(state) {
    var json = JSON.stringify(state || defaultState());
    return { bytes: byteSize(json), text: json };
  }

  /* ------------------------------ HTTP backend ------------------------------ */

  function friendlyNetworkError() {
    return 'Could not reach the local FinLens server. ' + SERVER_HINT;
  }

  function friendlyTimeoutError() {
    return 'The local FinLens server did not respond in time. ' + SERVER_HINT;
  }

  function friendlyServerUnreachable() {
    return 'Could not reach the local FinLens server. ' + SERVER_HINT;
  }

  function createHttpBackend(opts) {
    opts = opts || {};
    var baseUrl = typeof opts.baseUrl === 'string' ? opts.baseUrl.replace(/\/+$/, '') : '';
    var fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    var timeoutMs = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
    var endpoint = baseUrl + '/api/state';

    function readJson(res) {
      try {
        if (res && typeof res.text === 'function') {
          return Promise.resolve(res.text()).then(function (text) {
            if (!text) return null;
            try { return JSON.parse(text); } catch (e) { return { __parseError: true }; }
          }, function () { return null; });
        }
        if (res && typeof res.json === 'function') return Promise.resolve(res.json()).catch(function () { return null; });
        if (res && res.body && typeof res.body === 'object') return Promise.resolve(res.body);
      } catch (e) { /* fall through */ }
      return Promise.resolve(null);
    }

    function parseResponse(res) {
      var status = typeof res.status === 'number' ? res.status : (res.ok ? 200 : 0);
      return readJson(res).then(function (data) {
        var httpOk = res.ok === true || (res.ok === undefined && status >= 200 && status < 300);
        if (!httpOk) {
          var msg = null, code = 'http_error';
          if (data && data.error) {
            if (typeof data.error === 'string') msg = data.error;
            else if (data.error.message) { msg = data.error.message; code = data.error.code || code; }
          }
          if (!msg) msg = 'The local FinLens server returned HTTP ' + (status || 'error') + '. ' + SERVER_HINT;
          return { ok: false, error: msg, code: code };
        }
        if (!data || data.ok !== true) {
          var emsg = data && data.error && data.error.message ? data.error.message : friendlyServerUnreachable();
          var ecode = data && data.error && data.error.code ? data.error.code : 'server_error';
          return { ok: false, error: emsg, code: ecode };
        }
        return { ok: true, data: data };
      }, function () {
        return { ok: false, error: friendlyNetworkError(), code: 'network_error' };
      });
    }

    function request(method, body) {
      if (!fetchImpl) return Promise.resolve({ ok: false, error: friendlyServerUnreachable(), code: 'network_error' });
      var controller = null;
      try { if (typeof AbortController === 'function') controller = new AbortController(); } catch (e) { controller = null; }
      var init = { method: method, headers: { 'Accept': 'application/json' } };
      if (body !== undefined) {
        var json;
        try { json = JSON.stringify(body); } catch (e) { return Promise.resolve({ ok: false, error: 'State could not be serialized.', code: 'serialize_error' }); }
        init.headers['Content-Type'] = 'application/json';
        init.body = json;
      }
      if (controller) init.signal = controller.signal;
      var fetchPromise;
      try {
        fetchPromise = Promise.resolve(fetchImpl(endpoint, init)).then(function (res) { return { res: res }; }, function (err) { return { err: err }; });
      } catch (e) {
        return Promise.resolve({ ok: false, error: friendlyNetworkError(), code: 'network_error' });
      }
      var timer = null;
      var timeoutPromise = new Promise(function (resolve) {
        timer = setTimeout(function () {
          try { if (controller) controller.abort(); } catch (e) { /* noop */ }
          resolve({ timedOut: true });
        }, timeoutMs);
      });
      return Promise.race([fetchPromise, timeoutPromise]).then(function (outcome) {
        if (timer) clearTimeout(timer);
        if (outcome.timedOut) return { ok: false, error: friendlyTimeoutError(), code: 'timeout' };
        if (outcome.err) return { ok: false, error: friendlyNetworkError(), code: 'network_error' };
        if (!outcome.res) return { ok: false, error: friendlyNetworkError(), code: 'network_error' };
        return parseResponse(outcome.res);
      });
    }

    function load() {
      return request('GET').then(function (r) {
        if (!r.ok) return { ok: false, error: r.error, code: r.code };
        return { ok: true, state: r.data.state, empty: r.data.empty === true, storage: r.data.storage || null };
      });
    }

    function save(state) {
      return request('PUT', { state: state }).then(function (r) {
        if (!r.ok) return { ok: false, error: r.error, code: r.code };
        return { ok: true, storage: r.data.storage || null, empty: r.data.empty === true };
      });
    }

    function reset() {
      return request('DELETE').then(function (r) {
        if (!r.ok) return { ok: false, error: r.error, code: r.code };
        return { ok: true, state: r.data.state, empty: r.data.empty === true, storage: r.data.storage || null };
      });
    }

    return { load: load, save: save, reset: reset, baseUrl: baseUrl, endpoint: endpoint };
  }

  var defaultBackend = null;
  function getDefaultBackend() {
    if (!defaultBackend) defaultBackend = createHttpBackend();
    return defaultBackend;
  }

  async function loadState(backend) {
    var b = backend || getDefaultBackend();
    if (!b || typeof b.load !== 'function') {
      return { ok: false, state: defaultState(), error: 'No storage backend is available. ' + SERVER_HINT };
    }
    var res;
    try { res = await b.load(); } catch (e) {
      return { ok: false, state: defaultState(), error: friendlyNetworkError(), code: 'network_error' };
    }
    if (!res || !res.ok) {
      return {
        ok: false,
        state: defaultState(),
        error: (res && res.error) || 'Could not load data from the local FinLens server. ' + SERVER_HINT,
        code: res && res.code
      };
    }
    var valid = validateState(res.state);
    if (!valid.ok) return { ok: false, state: defaultState(), error: 'Server returned invalid state: ' + valid.error, code: 'invalid_state' };
    var parsed = res.state;
    normalizeSettings(parsed.settings);
    return { ok: true, state: parsed, empty: res.empty === true, storage: res.storage || null };
  }

  async function saveState(state, backend) {
    var valid = validateState(state);
    if (!valid.ok) return { ok: false, error: valid.error };
    try { JSON.stringify(state); } catch (e) { return { ok: false, error: 'State could not be serialized.' }; }
    var b = backend || getDefaultBackend();
    if (!b || typeof b.save !== 'function') {
      return { ok: false, error: 'No storage backend is available. ' + SERVER_HINT };
    }
    var res;
    try { res = await b.save(state); } catch (e) {
      return { ok: false, error: friendlyNetworkError(), code: 'network_error' };
    }
    if (!res || !res.ok) {
      return {
        ok: false,
        error: (res && res.error) || 'Could not save your changes to the local FinLens server. ' + SERVER_HINT,
        code: res && res.code
      };
    }
    return { ok: true, storage: res.storage || null };
  }

  async function clearState(backend) {
    var b = backend || getDefaultBackend();
    if (!b || typeof b.reset !== 'function') {
      return { ok: false, error: 'No storage backend is available. ' + SERVER_HINT };
    }
    var res;
    try { res = await b.reset(); } catch (e) {
      return { ok: false, error: friendlyNetworkError(), code: 'network_error' };
    }
    if (!res || !res.ok) {
      return {
        ok: false,
        error: (res && res.error) || 'Could not clear data on the local FinLens server. ' + SERVER_HINT,
        code: res && res.code
      };
    }
    return { ok: true, state: res.state, storage: res.storage || null };
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    defaultState: defaultState,
    validateState: validateState,
    createHttpBackend: createHttpBackend,
    loadState: loadState,
    saveState: saveState,
    clearState: clearState,
    exportBackup: exportBackup,
    importBackup: importBackup,
    storageEstimate: storageEstimate
  };
});
