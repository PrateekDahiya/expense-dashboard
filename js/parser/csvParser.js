/* FinLens — CSV statement parser (RFC-4180 tokenizer → shared tabular normalizer) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'), require('./tabular.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.csvParser = factory(root.FinLens.utils, root.FinLens.tabular);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, tabular) {
  'use strict';

  function decodeBuffer(input) {
    var bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    var text;
    try { text = new TextDecoder('utf-8').decode(bytes); } catch (e) { text = ''; }
    if (text.indexOf('\uFFFD') !== -1) {
      try {
        var alt = new TextDecoder('windows-1252').decode(bytes);
        if (alt && alt.indexOf('\uFFFD') === -1) text = alt;
      } catch (e2) { /* keep utf-8 */ }
    }
    return text.replace(/^\uFEFF/, '');
  }

  function countFields(line, delim) {
    var count = 1, inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inQuotes) {
        if (ch === '"') { if (line[i + 1] === '"') i++; else inQuotes = false; }
      } else if (ch === '"') inQuotes = true;
      else if (ch === delim) count++;
    }
    return count;
  }

  function sniffDelimiter(text) {
    var lines = text.split(/\r\n|\n|\r/).filter(function (l) { return l.trim() !== ''; }).slice(0, 30);
    var best = { delim: ',', score: -1 };
    [',', ';', '\t', '|'].forEach(function (delim) {
      var freq = {};
      var max = 0;
      lines.forEach(function (line) {
        var c = countFields(line, delim);
        if (c > 1) { freq[c] = (freq[c] || 0) + 1; if (c > max) max = c; }
      });
      var consistent = 0, mode = 0;
      Object.keys(freq).forEach(function (k) { if (freq[k] > consistent || (freq[k] === consistent && Number(k) > mode)) { consistent = freq[k]; mode = Number(k); } });
      var score = consistent * 10 + Math.min(mode, 25);
      if (score > best.score) best = { delim: delim, score: score, columns: mode };
    });
    return best;
  }

  function tokenizeCSV(text, delim) {
    var rows = [], row = [], field = '', inQuotes = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
      } else if (ch === '"' && field === '') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(field); field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function parseCsvText(text, options) {
    var opts = options || {};
    var dateOrder = opts.dateOrder === 'MDY' ? 'MDY' : 'DMY';
    if (typeof text !== 'string') return tabular.fail('empty_file', 'The file could not be decoded as text.');
    text = text.replace(/^\uFEFF/, '');
    if (!text.trim()) return tabular.fail('empty_file', 'The CSV file is empty.', { suggestions: ['Choose a CSV bank statement that contains a transaction table.'] });
    var sniff = sniffDelimiter(text);
    var delimNames = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' };
    var delimiter = opts.delimiter || sniff.delim;
    var matrix = tokenizeCSV(text, delimiter);
    if (!matrix.length) return tabular.fail('empty_file', 'The CSV file is empty.');
    var result = tabular.parseMatrix(matrix, { dateOrder: dateOrder, format: 'csv', parser: 'csv/tabular-v1', layout: 'csv/' + (delimNames[delimiter] || 'delimited') });
    if (!result.ok && result.error) {
      result.error.details = (result.error.details || []).concat(['Detected delimiter: ' + (delimNames[delimiter] || delimiter) + '; rows read: ' + matrix.length + '.']);
    }
    return result;
  }

  function parseCsvBuffer(arrayBuffer, options) {
    try {
      return parseCsvText(decodeBuffer(arrayBuffer), options);
    } catch (e) {
      return tabular.fail('csv_read_failed', 'The CSV file could not be read: ' + e.message);
    }
  }

  return { parseCsvBuffer: parseCsvBuffer, parseCsvText: parseCsvText, tokenizeCSV: tokenizeCSV, sniffDelimiter: sniffDelimiter, decodeBuffer: decodeBuffer };
});
