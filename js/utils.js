/* FinLens — shared pure utilities (money, dates, text, CSV, DOM-free helpers) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.utils = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH_INDEX = {};
  MONTHS.forEach(function (m, i) { MONTH_INDEX[m.toLowerCase()] = i + 1; MONTHS_SHORT.forEach(function () {}); });
  MONTHS_SHORT.forEach(function (m, i) { MONTH_INDEX[m.toLowerCase()] = i + 1; });
  MONTH_INDEX.sept = 9;

  function pad2(n) { return String(n).padStart(2, '0'); }

  function isValidDateParts(y, m, d) {
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function isoFromParts(y, m, d) {
    return String(y).padStart(4, '0') + '-' + pad2(m) + '-' + pad2(d);
  }

  function normalizeYear(y) {
    var n = Number(y);
    if (y.length === 2) return n >= 70 ? 1900 + n : 2000 + n;
    return n;
  }

  function excelSerialToParts(serial) {
    var days = Math.floor(serial);
    var ms = Date.UTC(1899, 11, 30) + days * 86400000;
    var dt = new Date(ms);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  /**
   * Parse a date value into ISO (YYYY-MM-DD). Returns {ok, iso, raw} or {ok:false, error}.
   * dateOrder: 'DMY' (default) or 'MDY' for ambiguous numeric dates.
   */
  function parseDateValue(value, dateOrder) {
    var order = dateOrder === 'MDY' ? 'MDY' : 'DMY';
    if (value === null || value === undefined) return { ok: false, error: 'Empty date' };
    var raw;
    if (value instanceof Date) {
      if (isNaN(value.getTime())) return { ok: false, error: 'Invalid date value' };
      var isoD = isoFromParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
      return { ok: true, iso: isoD, raw: isoD };
    }
    if (typeof value === 'number') {
      if (!isFinite(value)) return { ok: false, error: 'Invalid date number' };
      raw = String(value);
      if (value >= 20000 && value <= 80000) {
        var p = excelSerialToParts(value);
        if (isValidDateParts(p.y, p.m, p.d)) return { ok: true, iso: isoFromParts(p.y, p.m, p.d), raw: isoFromParts(p.y, p.m, p.d) };
      }
      if (Number.isInteger(value) && value >= 19000101 && value <= 29991231) {
        var compact = String(value);
        var r = parseDateString(compact, order);
        if (r.ok) { r.raw = compact; return r; }
      }
      return { ok: false, error: 'Unrecognized numeric date' };
    }
    var s = String(value).trim();
    raw = s;
    if (!s) return { ok: false, error: 'Empty date' };
    var r2 = parseDateString(s, order);
    if (r2.ok) { r2.raw = raw; return r2; }
    return { ok: false, error: r2.error || 'Unrecognized date format' };
  }

  function parseDateString(s, order) {
    var m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/))) {
      var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      return isValidDateParts(y, mo, d) ? { ok: true, iso: isoFromParts(y, mo, d) } : { ok: false, error: 'Invalid calendar date' };
    }
    if ((m = s.match(/^(\d{8})$/))) {
      var c = m[1];
      var y4 = Number(c.slice(0, 4));
      if (y4 >= 1900 && y4 <= 2200) {
        var mo4 = Number(c.slice(4, 6)), d4 = Number(c.slice(6, 8));
        if (isValidDateParts(y4, mo4, d4)) return { ok: true, iso: isoFromParts(y4, mo4, d4) };
      }
      var dd = Number(c.slice(0, 2)), mm = Number(c.slice(2, 4)), yy = Number(c.slice(4, 8));
      if (isValidDateParts(yy, mm, dd) && yy >= 1900 && yy <= 2200) return { ok: true, iso: isoFromParts(yy, mm, dd) };
      return { ok: false, error: 'Invalid compact date' };
    }
    if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/))) {
      var a = Number(m[1]), b = Number(m[2]), yr = normalizeYear(m[3]);
      var day = order === 'MDY' ? b : a;
      var month = order === 'MDY' ? a : b;
      if (isValidDateParts(yr, month, day)) return { ok: true, iso: isoFromParts(yr, month, day) };
      return { ok: false, error: 'Invalid calendar date for ' + order + ' order' };
    }
    if ((m = s.match(/^(\d{1,2})[\s\-./]+([A-Za-z]{3,9})[\s\-./,]+(\d{2,4})$/))) {
      var mon = MONTH_INDEX[m[2].toLowerCase()];
      var dayN = Number(m[1]), yearN = normalizeYear(m[3]);
      if (mon && isValidDateParts(yearN, mon, dayN)) return { ok: true, iso: isoFromParts(yearN, mon, dayN) };
      return { ok: false, error: 'Invalid named-month date' };
    }
    return { ok: false, error: 'Unrecognized date format' };
  }

  function monthKeyFromISO(iso) {
    return iso && /^\d{4}-\d{2}/.test(iso) ? iso.slice(0, 7) : null;
  }

  function isValidMonthKey(key) {
    return typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function monthRange(monthKey) {
    if (!isValidMonthKey(monthKey)) return null;
    var y = Number(monthKey.slice(0, 4)), m = Number(monthKey.slice(5, 7));
    var last = daysInMonth(y, m);
    return { from: monthKey + '-01', to: monthKey + '-' + pad2(last) };
  }

  function addMonths(monthKey, delta) {
    if (!isValidMonthKey(monthKey)) return null;
    var idx = Number(monthKey.slice(0, 4)) * 12 + (Number(monthKey.slice(5, 7)) - 1) + delta;
    return String(Math.floor(idx / 12)).padStart(4, '0') + '-' + pad2((idx % 12) + 1);
  }

  function formatDate(iso, style) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
    var y = iso.slice(0, 4), m = Number(iso.slice(5, 7)), d = iso.slice(8, 10);
    if (style === 'long') return Number(d) + ' ' + MONTHS[m - 1] + ' ' + y;
    if (style === 'iso') return iso.slice(0, 10);
    return d + ' ' + MONTHS_SHORT[m - 1] + ' ' + y;
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    var dt = new Date(iso);
    if (isNaN(dt.getTime())) return '—';
    return formatDate(isoFromParts(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())) + ', ' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
  }

  function monthLabel(monthKey, short) {
    if (!isValidMonthKey(monthKey)) return '—';
    var y = monthKey.slice(0, 4), m = Number(monthKey.slice(5, 7));
    return (short ? MONTHS_SHORT[m - 1] : MONTHS[m - 1]) + ' ' + y;
  }

  function todayISO() {
    var d = new Date();
    return isoFromParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  /* ------------------------------ money ------------------------------ */

  function paiseFromDecimalString(str, opts) {
    opts = opts || {};
    str = String(str).trim();
    if (!/^\d+(\.\d+)?$/.test(str)) return { ok: false, error: 'Invalid number' };
    var parts = str.split('.');
    var intPart = parts[0];
    var frac = parts[1] || '';
    var warning = null;
    if (frac.length > 2) {
      var roundUp = Number(frac.charAt(2)) >= 5;
      frac = frac.slice(0, 2);
      if (roundUp) {
        var bumped = Number(frac || '0') + 1;
        if (bumped >= 100) {
          frac = '00';
          intPart = String(Number(intPart) + 1);
        } else {
          frac = pad2(bumped);
        }
      } else {
        frac = frac.padEnd(2, '0');
      }
      warning = 'Amount had more than 2 decimals and was rounded to the nearest paise.';
    } else {
      frac = frac.padEnd(2, '0');
    }
    var intNum = Number(intPart);
    var total = intNum * 100 + Number(frac);
    if (!Number.isSafeInteger(total)) return { ok: false, error: 'Amount is too large' };
    return { ok: true, paise: total, warning: warning };
  }

  /**
   * Parse an amount cell into {ok, paise, negative, drcr, warning}. paise is always a magnitude.
   * Supports ₹/Rs/INR, commas (Indian or Western), parentheses, decimal comma, Dr/Cr suffix or prefix.
   */
  function parseAmount(value) {
    if (value === null || value === undefined || value === '') return { ok: false, error: 'Empty amount' };
    if (typeof value === 'number') {
      if (!isFinite(value)) return { ok: false, error: 'Invalid amount' };
      // Numeric cells (for example Excel amounts) are rounded once to the nearest paise without emitting
      // the "more than 2 decimals" warning that applies to over-precise text values.
      var paise = Math.round((Math.abs(value) + Number.EPSILON) * 100);
      if (!Number.isSafeInteger(paise)) return { ok: false, error: 'Amount is too large' };
      return { ok: true, paise: paise, negative: value < 0 && paise > 0, drcr: null, warning: null };
    }
    var raw = String(value).trim();
    if (!raw) return { ok: false, error: 'Empty amount' };
    var s = raw;
    var drcr = null;
    var warning = null;
    var mm = s.match(/^(dr|cr)\.?\s+/i);
    if (mm && /\d/.test(s.slice(mm[0].length))) {
      drcr = mm[1].toUpperCase();
      s = s.slice(mm[0].length).trim();
    }
    mm = s.match(/\s*(dr|cr)\.?$/i);
    if (mm) {
      var before = s.slice(0, mm.index);
      if (/[\d)]\s*$/.test(before)) {
        drcr = mm[1].toUpperCase();
        s = before.trim();
      }
    }
    var negative = false;
    if (/^\(.*\)$/.test(s)) {
      warning = 'Parentheses treated as a negative amount.';
      negative = true;
      s = s.slice(1, -1).trim();
    }
    // Currency tokens and whitespace
    s = s.replace(/(?:₹|rs\.?|inr|\$)/gi, '').replace(/[\s\u00a0]/g, '');
    if (s.charAt(0) === '-') { negative = true; s = s.slice(1); }
    else if (s.charAt(0) === '+') { s = s.slice(1); }
    if (s.charAt(s.length - 1) === '-') { negative = true; s = s.slice(0, -1); }
    if (!s) return { ok: false, error: 'No digits in amount' };
    var hasComma = s.indexOf(',') !== -1, hasDot = s.indexOf('.') !== -1;
    if (hasComma && hasDot) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(/,/g, '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (hasComma) {
      if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
      else if (/^\d{1,3}(,\d{2,3})+$/.test(s) || /^\d+(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else return { ok: false, error: 'Unrecognized comma grouping' };
    }
    if ((s.match(/\./g) || []).length > 1) return { ok: false, error: 'Unrecognized decimal format' };
    var parsed = paiseFromDecimalString(s);
    if (!parsed.ok) return parsed;
    if (parsed.warning) warning = warning ? warning + ' ' + parsed.warning : parsed.warning;
    if (parsed.paise === 0) negative = false;
    return { ok: true, paise: parsed.paise, negative: negative, drcr: drcr, warning: warning };
  }

  function paiseToNumber(paise) { return (Number(paise) || 0) / 100; }

  function paiseToDecimalString(paise) {
    var n = Number(paise) || 0;
    var neg = n < 0; n = Math.abs(Math.round(n));
    var s = Math.floor(n / 100) + '.' + pad2(n % 100);
    return (neg ? '-' : '') + s;
  }

  function formatINR(paise, opts) {
    opts = opts || {};
    var n = Number(paise) || 0;
    var neg = n < 0;
    var abs = Math.abs(Math.round(n));
    var whole = Math.floor(abs / 100), frac = abs % 100;
    var grouped;
    try {
      grouped = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(whole + frac / 100);
    } catch (e) {
      grouped = String(whole) + '.' + pad2(frac);
    }
    var body = '₹' + grouped;
    if (neg) return '-' + body;
    if (opts.signed) return '+' + body;
    return body;
  }

  function formatINRShort(paise) {
    var n = Number(paise) || 0;
    var neg = n < 0; var abs = Math.abs(n);
    var sign = neg ? '-' : '';
    var v;
    if (abs >= 1000000000) v = (abs / 1000000000).toFixed(abs % 1000000000 === 0 ? 0 : 1) + 'Cr';
    else if (abs >= 10000000) v = (abs / 10000000).toFixed(abs >= 100000000 ? 0 : 1) + 'Cr';
    else if (abs >= 100000) v = (abs / 100000).toFixed(abs >= 10000000 ? 0 : 1) + 'L';
    else if (abs >= 1000) v = (abs / 1000).toFixed(abs >= 100000 ? 0 : 1) + 'k';
    else return sign + '₹' + Math.round(abs / 100);
    return sign + '₹' + v.replace(/\.0(?=[A-Za-z])/, '');
  }

  function formatNumber(n, decimals) {
    try {
      return new Intl.NumberFormat('en-IN', { minimumFractionDigits: decimals || 0, maximumFractionDigits: decimals || 0 }).format(Number(n) || 0);
    } catch (e) { return String(n); }
  }

  /* ------------------------------ text ------------------------------ */

  function normalizeText(str) {
    var s = String(str === null || str === undefined ? '' : str).toUpperCase();
    var matches = s.match(/[\p{L}\p{N}]+/gu);
    return matches ? matches.join(' ') : '';
  }

  function upperRaw(str) {
    return String(str === null || str === undefined ? '' : str).toUpperCase().replace(/[\s\u00a0]+/g, ' ').trim();
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeCsvField(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCsv(rows, opts) {
    opts = opts || {};
    var lines = rows.map(function (row) { return row.map(escapeCsvField).join(','); });
    return (opts.bom ? '\uFEFF' : '') + lines.join('\r\n') + (opts.trailingNewline === false ? '' : '\r\n');
  }

  function uid(prefix) {
    var id;
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') {
      id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    } else {
      id = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    }
    return (prefix ? prefix + '_' : '') + id;
  }

  function deepClone(obj) {
    if (obj === undefined) return undefined;
    return JSON.parse(JSON.stringify(obj));
  }

  function sum(arr, fn) {
    var total = 0;
    for (var i = 0; i < arr.length; i++) total += fn ? (Number(fn(arr[i], i)) || 0) : (Number(arr[i]) || 0);
    return total;
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  function hostnameOf(url) {
    try { return new URL(url).hostname; } catch (e) { return ''; }
  }

  function parseBoolLoose(v) {
    if (typeof v === 'boolean') return v;
    var s = String(v || '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'y';
  }

  return {
    MONTHS: MONTHS, MONTHS_SHORT: MONTHS_SHORT,
    pad2: pad2, isValidDateParts: isValidDateParts, isoFromParts: isoFromParts,
    parseDateValue: parseDateValue, monthKeyFromISO: monthKeyFromISO, isValidMonthKey: isValidMonthKey,
    daysInMonth: daysInMonth, monthRange: monthRange, addMonths: addMonths,
    formatDate: formatDate, formatDateTime: formatDateTime, monthLabel: monthLabel, todayISO: todayISO,
    parseAmount: parseAmount, parseAmountToPaise: parseAmount,
    paiseToNumber: paiseToNumber, paiseToDecimalString: paiseToDecimalString,
    formatINR: formatINR, formatINRShort: formatINRShort, formatNumber: formatNumber,
    normalizeText: normalizeText, upperRaw: upperRaw,
    escapeHtml: escapeHtml, escapeCsvField: escapeCsvField, toCsv: toCsv,
    uid: uid, deepClone: deepClone, sum: sum, formatBytes: formatBytes,
    parseBoolLoose: parseBoolLoose, hostnameOf: hostnameOf
  };
});
