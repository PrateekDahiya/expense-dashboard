/* FinLens — Excel (.xlsx/.xls) statement parser via SheetJS → shared tabular normalizer */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'), require('./tabular.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.excelParser = factory(root.FinLens.utils, root.FinLens.tabular);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, tabular) {
  'use strict';

  function getXLSX(opts) {
    if (opts && opts.XLSX) return opts.XLSX;
    if (typeof root !== 'undefined' && root.XLSX) return root.XLSX;
    if (typeof globalThis !== 'undefined' && globalThis.XLSX) return globalThis.XLSX;
    if (typeof require === 'function') {
      try { return require('xlsx'); } catch (e) { return null; }
    }
    return null;
  }

  function parseWorkbook(arrayBuffer, options) {
    var opts = options || {};
    var XLSX = getXLSX(opts);
    if (!XLSX) return tabular.fail('excel_engine_unavailable', 'The Excel engine is not loaded. Reload the application and try again.');
    var format = opts.format === 'xls' ? 'xls' : 'xlsx';
    var dateOrder = opts.dateOrder === 'MDY' ? 'MDY' : 'DMY';
    var workbook;
    try {
      workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array', cellDates: false, cellNF: false, cellText: false });
    } catch (e) {
      var msg = String(e && e.message || e);
      if (/password|encrypt/i.test(msg)) return tabular.fail('excel_password_protected', 'This Excel workbook is password-protected. Remove the password and upload it again.');
      return tabular.fail('excel_read_failed', 'The Excel workbook could not be read: ' + msg, { suggestions: ['Make sure the file is a valid .xlsx or .xls statement exported by your bank.'] });
    }
    var names = (workbook && workbook.SheetNames) || [];
    if (!names.length) return tabular.fail('excel_empty', 'The Excel workbook contains no sheets.');

    var candidates = [];
    var sheetDiagnostics = [];
    names.forEach(function (name) {
      var ws = workbook.Sheets[name];
      if (!ws) return;
      var matrix;
      try {
        matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
      } catch (e) { sheetDiagnostics.push({ sheet: name, error: e.message }); return; }
      if (!matrix || matrix.length < 2) { sheetDiagnostics.push({ sheet: name, rows: matrix ? matrix.length : 0 }); return; }
      var info = tabular.headerScoreMatrix(matrix);
      if (info.headerIndex >= 0) {
        candidates.push({ name: name, matrix: matrix, score: info.score + Math.min(info.dateRows, 25), dateRows: info.dateRows });
      } else {
        sheetDiagnostics.push({ sheet: name, rows: matrix.length, headerFound: false });
      }
    });
    candidates.sort(function (a, b) { return b.score - a.score; });

    if (!candidates.length) {
      return tabular.fail('no_header', 'No transaction table was found in any worksheet.', {
        details: ['Sheets checked: ' + names.map(function (n) { return '"' + n + '"'; }).join(', ') + '.', 'No sheet had a row with Date, Description and Debit/Credit (or Amount) headings.'],
        suggestions: ['Open the workbook and confirm the transaction table has proper column headings.', 'If the workbook has a password or is corrupted, re-export it from your bank.']
      });
    }

    var firstError = null;
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      var result = tabular.parseMatrix(cand.matrix, {
        dateOrder: dateOrder, format: format, parser: 'excel/tabular-v1',
        sheetName: cand.name, layout: 'excel/' + cand.name
      });
      if (result.ok) {
        result.draft.extraction.sheetName = cand.name;
        return result;
      }
      if (!firstError) {
        firstError = result.error;
        firstError.details = (firstError.details || []).concat(['Best matching sheet: "' + cand.name + '".']);
      }
    }
    return { ok: false, error: firstError };
  }

  return { parseWorkbook: parseWorkbook };
});
