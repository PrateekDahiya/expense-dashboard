/* FinLens — parser orchestrator: routes files by extension and returns a typed draft or error */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('../utils.js'), require('./tabular.js'), require('./csvParser.js'), require('./excelParser.js'), require('./pdfParser.js')
    );
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.parser = factory(root.FinLens.utils, root.FinLens.tabular, root.FinLens.csvParser, root.FinLens.excelParser, root.FinLens.pdfParser);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, tabular, csvParser, excelParser, pdfParser) {
  'use strict';

  var MAX_BYTES = 25 * 1024 * 1024;
  var ACCEPTED = ['pdf', 'csv', 'xls', 'xlsx'];

  function extensionOf(name) {
    var s = String(name || '').toLowerCase();
    var idx = s.lastIndexOf('.');
    return idx === -1 ? '' : s.slice(idx + 1);
  }

  /**
   * Parse an uploaded file buffer.
   * input: { arrayBuffer, name, size, dateOrder, pdfjs, XLSX }
   */
  async function parseFile(input) {
    input = input || {};
    var name = input.name || 'statement';
    var ext = extensionOf(name);
    var byteLength = input.arrayBuffer && (input.arrayBuffer.byteLength || input.arrayBuffer.length) || 0;
    var size = typeof input.size === 'number' ? input.size : byteLength;
    if (ACCEPTED.indexOf(ext) === -1) {
      return tabular.fail('unsupported_file_type', 'Unsupported file type' + (ext ? ' (.' + ext + ')' : '') + '.', {
        details: ['Accepted formats: PDF, CSV, XLS and XLSX.'],
        suggestions: ['Export your statement from the bank in one of these formats and try again.']
      });
    }
    if (!input.arrayBuffer || size <= 0) {
      return tabular.fail('empty_file', 'This file is empty.', { suggestions: ['Choose a non-empty statement file.'] });
    }
    if (size > MAX_BYTES) {
      return tabular.fail('file_too_large', 'This file is larger than 25 MB.', { details: ['File size: ' + utils.formatBytes(size) + '.'], suggestions: ['Upload a smaller monthly statement file.'] });
    }
    var opts = { dateOrder: input.dateOrder, pdfjs: input.pdfjs, XLSX: input.XLSX, password: typeof input.password === 'string' ? input.password : undefined };
    try {
      if (ext === 'csv') return csvParser.parseCsvBuffer(input.arrayBuffer, opts);
      if (ext === 'xlsx' || ext === 'xls') {
        opts.format = ext;
        return excelParser.parseWorkbook(input.arrayBuffer, opts);
      }
      if (ext === 'pdf') return await pdfParser.parsePdfBuffer(input.arrayBuffer, opts);
    } catch (e) {
      return tabular.fail('parse_failed', 'The statement could not be parsed: ' + String(e && e.message || e), {
        suggestions: ['Try exporting the statement again as CSV or Excel from your bank.']
      });
    }
    return tabular.fail('unsupported_file_type', 'Unsupported file type.');
  }

  return {
    parseFile: parseFile, ACCEPTED: ACCEPTED, MAX_BYTES: MAX_BYTES,
    parseCsvText: csvParser.parseCsvText, parseCsvBuffer: csvParser.parseCsvBuffer,
    parseWorkbook: excelParser.parseWorkbook, parsePdfBuffer: pdfParser.parsePdfBuffer,
    tabular: tabular, csv: csvParser, excel: excelParser, pdf: pdfParser
  };
});
