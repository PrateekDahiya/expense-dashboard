/* FinLens — shared tabular statement normalizer (used by CSV and Excel parsers) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.tabular = factory(root.FinLens.utils);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils) {
  'use strict';

  var BANK_PATTERNS = [
    ['HDFC Bank', /hdfc\s*bank/i],
    ['State Bank of India', /state\s*bank\s*of\s*india|\bsbi\b/i],
    ['ICICI Bank', /icici\s*bank/i],
    ['Axis Bank', /axis\s*bank/i],
    ['Kotak Mahindra Bank', /kotak\s*(?:mahindra)?\s*bank/i],
    ['Yes Bank', /\byes\s*bank\b/i],
    ['Punjab National Bank', /punjab\s*national\s*bank|\bpnh\s*bank\b/i],
    ['Bank of Baroda', /bank\s*of\s*baroda/i],
    ['Canara Bank', /canara\s*bank/i],
    ['Union Bank of India', /union\s*bank\s*of\s*india/i],
    ['IndusInd Bank', /indusind\s*bank/i],
    ['IDFC FIRST Bank', /idfc\s*first\s*bank/i],
    ['Federal Bank', /federal\s*bank/i],
    ['Bank of Maharashtra', /bank\s*of\s*maharashtra/i],
    ['Indian Bank', /\bindian\s*bank\b/i],
    ['AU Small Finance Bank', /\bau\s*small\s*finance\s*bank\b/i],
    ['Airtel Payments Bank', /airtel\s*payments\s*bank/i],
    ['Paytm Payments Bank', /paytm\s*payments\s*bank/i]
  ];

  var FOOTER_RE = /(?:closing\s+bal(?:ance)?|opening\s+bal(?:ance)?|balance\s+c\/?f|balance\s+b\/?f|c\/?f\s+bal(?:ance)?|b\/?f\s+bal(?:ance)?|statement\s+summary|generated\s+on|system[\s-]+generated|computer[\s-]+generated|this\s+is\s+a\s+(?:computer|system)|page\s+\d+\s+of\s+\d+|grand\s+total|total\s+(?:debits?|credits?|withdrawals?|deposits?)|end\s+of\s+statement|registered\s+office|customer\s+care|please\s+examine)/i;

  var DATE_TOKEN_RE = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3,9}[\s\-,]+\d{2,4})\b/g;

  function normHeader(v) {
    return String(v === null || v === undefined ? '' : v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function cellToString(cell) {
    if (cell === null || cell === undefined) return '';
    if (cell instanceof Date) {
      var r = utils.parseDateValue(cell);
      return r.ok ? r.iso : '';
    }
    if (typeof cell === 'number') return Number.isInteger(cell) ? String(cell) : String(cell);
    return String(cell);
  }

  function mapHeaderRow(row) {
    var candidates = { date: [], desc: [], debit: [], credit: [], amount: [], indicator: [], balance: [], reference: [], valueDate: [] };
    (row || []).forEach(function (cell, idx) {
      var h = normHeader(cell);
      if (!h) return;
      var hContains = ' ' + h + ' ';
      if (/date/.test(h)) {
        if (/value date|value dt/.test(h) || /posting date|post date/.test(h)) {
          candidates.valueDate.push({ idx: idx, p: 80 });
        } else if (h === 'date' || /txn date|transaction date|tran date|txn dt|book date|booking date|entry date/.test(h)) {
          candidates.date.push({ idx: idx, p: h === 'date' ? 100 : 96 });
        } else if (!/due date|statement date|generated/.test(h)) {
          candidates.date.push({ idx: idx, p: 60 });
        }
        return;
      }
      if (/^(description|narration|particulars|transaction details|transaction remarks|transaction description|remarks|details|narrative|transaction narration|txn description|payee|merchant)$/.test(h) ||
          /(narration|particulars|description|remarks|narrative)/.test(h)) {
        if (!/type|ref|cheque|chq|code|instrument/.test(h)) candidates.desc.push({ idx: idx, p: /^(description|narration|particulars|transaction details|remarks|details)$/.test(h) ? 100 : 80 });
        return;
      }
      if (h === 'dr' || h === 'cr' || /^dr cr\b|^cr dr\b|^drcr\b|^d c$|^c d$/.test(h)) {
        if (/indicator|type|flag/.test(h) || h === 'dr cr' || h === 'cr dr' || h === 'drcr' || h === 'd c' || h === 'c d') {
          candidates.indicator.push({ idx: idx, p: 90 });
          return;
        }
      }
      if (/^(type|transaction type|txn type|dr\/?cr type|debit\/credit|cr\/dr)$/.test(h)) { candidates.indicator.push({ idx: idx, p: 85 }); return; }
      if (/balance/.test(h)) { candidates.balance.push({ idx: idx, p: 100 }); return; }
      if (/(utr|^ref\b|ref no|reference|cheque|chq|transaction id|txn id|instrument no|instrument number)/.test(h)) {
        if (!/status|date|type/.test(h)) { candidates.reference.push({ idx: idx, p: 90 }); return; }
      }
      var isDebitWord = /(^|\s)(debit|withdrawal|withdrawals|dr|paid out|payments?|wdl)(\s|$)/.test(h) && !/credit|deposit|balance|indicator|type/.test(h);
      var isCreditWord = /(^|\s)(credit|deposit|deposits|cr|paid in|receipts?)(\s|$)/.test(h) && !/debit|withdrawal|balance|indicator|type/.test(h);
      if (isDebitWord) { candidates.debit.push({ idx: idx, p: /amount|amt/.test(h) || h === 'debit' || h === 'withdrawal' ? 100 : 80 }); return; }
      if (isCreditWord) { candidates.credit.push({ idx: idx, p: /amount|amt/.test(h) || h === 'credit' || h === 'deposit' ? 100 : 80 }); return; }
      if (/(^|\s)(amount|amt)(\s|$)/.test(h)) {
        if (!/balance|opening|closing/.test(h)) candidates.amount.push({ idx: idx, p: h === 'amount' || h === 'amt' || h === 'transaction amount' ? 100 : 85 });
      }
    });
    function best(list) {
      if (!list.length) return null;
      list.sort(function (a, b) { return b.p - a.p || a.idx - b.idx; });
      return list[0].idx;
    }
    var map = { date: best(candidates.date), desc: best(candidates.desc), debit: best(candidates.debit), credit: best(candidates.credit), amount: best(candidates.amount), indicator: best(candidates.indicator), balance: best(candidates.balance), reference: best(candidates.reference) };
    if (map.date === null) map.date = best(candidates.valueDate);
    // Ensure no duplicate index ownership (except explicit debit/credit sharing is never valid).
    var used = {};
    ['date', 'desc', 'balance', 'reference', 'indicator', 'amount', 'debit', 'credit'].forEach(function (k) {
      if (map[k] !== null && map[k] !== undefined) {
        whetherUsed(k);
      }
    });
    function whetherUsed(k) { if (map[k] === null || map[k] === undefined) return; if (used[map[k]] && used[map[k]] !== k) { map[k] = null; } else if (!used[map[k]]) { used[map[k]] = k; } }
    return map;
  }

  function headerScore(map) {
    if (!map) return 0;
    var hasAmounts = (map.debit !== null && map.credit !== null) || map.amount !== null;
    if (map.date === null || map.desc === null || !hasAmounts) return 0;
    var score = 10 + (map.debit !== null && map.credit !== null ? 30 : 12);
    if (map.balance !== null) score += 5;
    if (map.reference !== null) score += 2;
    if (map.indicator !== null) score += 2;
    return score;
  }

  function findHeader(matrix) {
    var best = null;
    var limit = Math.min(matrix.length, 40);
    for (var i = 0; i < limit; i++) {
      var row = matrix[i];
      if (!row || !row.length) continue;
      var map = mapHeaderRow(row);
      var score = headerScore(map);
      if (score > 0 && (!best || score > best.score)) best = { headerIndex: i, map: map, score: score };
    }
    return best;
  }

  function headerScoreMatrix(matrix) {
    var h = findHeader(matrix);
    if (!h) return { headerIndex: -1, score: 0, dateRows: 0, map: null };
    var dateRows = 0;
    for (var i = h.headerIndex + 1; i < matrix.length && i < h.headerIndex + 80; i++) {
      var row = matrix[i] || [];
      var res = utils.parseDateValue(row[h.map.date], 'DMY');
      if (res.ok) dateRows++;
    }
    return { headerIndex: h.headerIndex, score: h.score, dateRows: dateRows, map: h.map };
  }

  function amountAfterLabel(line, re) {
    var m = re.exec(line);
    if (!m) return null;
    var rest = line.slice(m.index + m[0].length);
    rest = rest.replace(/^[\s:|\-=]+/, '');
    rest = rest.replace(/^(?:as\s+on|on|dated|upto|up\s+to)?\s*\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}\s*/i, '');
    var am = rest.match(/(?:₹|rs\.?|inr)?\s*\(?-?[\d][\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:dr|cr)\.?)?/i);
    if (!am) return null;
    var p = utils.parseAmount(am[0]);
    if (!p.ok) return null;
    return p.negative ? -p.paise : p.paise;
  }

  var OPENING_RE = /(?:opening\s+bal(?:ance)?|balance\s+b\/?f|b\/?f\s+bal(?:ance)?)/i;
  var CLOSING_RE = /(?:closing\s+bal(?:ance)?|balance\s+c\/?f|c\/?f\s+bal(?:ance)?)/i;

  /**
   * Extract statement metadata from non-transaction text lines (tabular preamble/footer or full PDF text).
   */
  function extractMetadataFromLines(lines, dateOrder) {
    var meta = { bankName: null, accountLabel: '', periodFrom: null, periodTo: null, openingBalancePaise: null, closingBalancePaise: null, openingBalanceSource: null, closingBalanceSource: null };
    var order = dateOrder === 'MDY' ? 'MDY' : 'DMY';
    (lines || []).forEach(function (line, idx) {
      line = String(line || '').replace(/\s+/g, ' ').trim();
      if (!line) return;
      if (!meta.bankName && idx < 40) {
        for (var b = 0; b < BANK_PATTERNS.length; b++) {
          if (BANK_PATTERNS[b][1].test(line)) { meta.bankName = BANK_PATTERNS[b][0]; break; }
        }
      }
      if (!meta.accountLabel) {
        var acc = line.match(/(?:account\s*(?:no\.?|number|#)?|a\/c\s*(?:no\.?)?|acct\.?\s*(?:no\.?)?)\s*[:\-|#]*\s*([Xx*\d][Xx*\d\- ]{2,24})/i);
        if (acc) {
          var rawAcc = acc[1].replace(/\s+/g, '');
          var digits = rawAcc.replace(/\D/g, '');
          if (digits.length >= 4) {
            var last4 = digits.slice(-4);
            meta.accountLabel = (meta.bankName ? meta.bankName + ' ' : '') + '••••' + last4;
          }
        }
      }
      if (meta.openingBalancePaise === null) {
        var ob = amountAfterLabel(line, OPENING_RE);
        if (ob !== null) { meta.openingBalancePaise = ob; meta.openingBalanceSource = 'statement'; }
      }
      if (meta.closingBalancePaise === null) {
        var cb = amountAfterLabel(line, CLOSING_RE);
        if (cb !== null) { meta.closingBalancePaise = cb; meta.closingBalanceSource = 'statement'; }
      }
      if ((!meta.periodFrom || !meta.periodTo) && /(statement\s*period|statement\s*from|statement\s*for|period\s*(?:from|:)|from\s*date|for\s*the\s*(?:month|period)|from\s+\d|between\s+\d)/i.test(line)) {
        DATE_TOKEN_RE.lastIndex = 0;
        var dates = [];
        var dm;
        while ((dm = DATE_TOKEN_RE.exec(line)) !== null) {
          var pd = utils.parseDateValue(dm[0], order);
          if (pd.ok && dates.indexOf(pd.iso) === -1) dates.push(pd.iso);
        }
        if (dates.length >= 2) {
          var a = dates[0], b = dates[1];
          if (a > b) { var t = a; a = b; b = t; }
          if (!meta.periodFrom) meta.periodFrom = a;
          if (!meta.periodTo) meta.periodTo = b;
        } else {
          var my = line.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[,\s]+(\d{4})\b/i);
          if (my) {
            var mi = utils.MONTHS.findIndex(function (m) { return m.toLowerCase() === my[1].toLowerCase() || m.slice(0, 3).toLowerCase() === my[1].slice(0, 3).toLowerCase(); }) + 1;
            if (mi > 0) {
              var y = Number(my[2]);
              if (!meta.periodFrom) meta.periodFrom = y + '-' + utils.pad2(mi) + '-01';
              if (!meta.periodTo) meta.periodTo = y + '-' + utils.pad2(mi) + '-' + utils.pad2(utils.daysInMonth(y, mi));
            }
          }
        }
      }
    });
    return meta;
  }

  function makeTransaction(fields) {
    var f = fields || {};
    return {
      id: f.id || utils.uid('txn'),
      statementId: f.statementId || null,
      monthKey: f.monthKey || null,
      date: f.date, dateRaw: f.dateRaw || f.date,
      description: f.description,
      debitPaise: f.debitPaise || 0, creditPaise: f.creditPaise || 0,
      balancePaise: f.balancePaise === undefined ? null : f.balancePaise,
      balanceRaw: f.balanceRaw === undefined ? null : f.balanceRaw,
      reference: f.reference || null,
      raw: f.raw || {},
      categoryId: null, categorySource: null, categoryConfidence: null, categoryReason: null,
      suggestedCategoryId: null, clarificationType: null,
      status: 'uncategorized', source: null, categorizedAt: null,
      duplicateSuspect: false, duplicateOf: null, included: true, isSample: !!f.isSample,
      balanceFor: f.balanceFor || null
    };
  }

  /**
   * Finalize transactions + metadata into a statement draft. Shared by CSV/Excel/PDF.
   */
  function finalizeDraft(params) {
    var p = params || {};
    var txns = (p.transactions || []).map(function (t) { return Object.assign({}, t); });
    var meta = Object.assign({ bankName: null, accountLabel: '', periodFrom: null, periodTo: null, openingBalancePaise: null, openingBalanceSource: null, closingBalancePaise: null, closingBalanceSource: null }, p.meta || {});
    var warnings = (p.warnings || []).slice();
    function addWarning(w) { if (w && warnings.indexOf(w) === -1) warnings.push(w); }

    var mk = (p.reportMonth && utils.isValidMonthKey(p.reportMonth)) ? p.reportMonth :
      (meta.periodFrom && utils.monthKeyFromISO(meta.periodFrom)) ||
      (meta.periodTo && utils.monthKeyFromISO(meta.periodTo)) ||
      (txns[0] && utils.monthKeyFromISO(txns[0].date)) || null;

    if (meta.openingBalancePaise === null && txns.length && txns[0].balancePaise !== null) {
      meta.openingBalancePaise = txns[0].balancePaise - txns[0].creditPaise + txns[0].debitPaise;
      meta.openingBalanceSource = 'derived';
      addWarning('Opening balance was not in the statement; it was derived from the first transaction and its running balance.');
    }
    if (meta.closingBalancePaise === null && txns.length && txns[txns.length - 1].balancePaise !== null) {
      meta.closingBalancePaise = txns[txns.length - 1].balancePaise;
      meta.closingBalanceSource = 'derived';
      addWarning('Closing balance was not in the statement; it was derived from the last transaction and its running balance.');
    }
    if (meta.openingBalancePaise !== null && !meta.openingBalanceSource) meta.openingBalanceSource = 'statement';
    if (meta.closingBalancePaise !== null && !meta.closingBalanceSource) meta.closingBalanceSource = 'statement';
    meta.reportMonth = mk;

    var multiMonth = !!(meta.periodFrom && meta.periodTo && utils.monthKeyFromISO(meta.periodFrom) !== utils.monthKeyFromISO(meta.periodTo));
    if (multiMonth) addWarning('The statement period spans more than one month (' + utils.formatDate(meta.periodFrom) + ' – ' + utils.formatDate(meta.periodTo) + '). All transactions will be assigned to the report month you choose.');

    txns.forEach(function (t) { t.monthKey = mk; t.included = true; });

    return {
      format: p.format || 'csv',
      parser: p.parser || 'tabular-v1',
      suggestedMonthKey: mk,
      multiMonth: multiMonth,
      meta: meta,
      transactions: txns,
      extraction: {
        warnings: warnings,
        rowIssues: p.rowIssues || [],
        pages: p.pages || null,
        sheetName: p.sheetName || null,
        layout: p.layout || null
      },
      stats: { parsedCount: txns.length, skippedCount: p.skippedCount || 0, rowIssueCount: (p.rowIssues || []).length, pageCount: p.pages || null }
    };
  }

  function fail(code, message, extra) {
    return { ok: false, error: Object.assign({ code: code, message: message, details: [], warnings: [], suggestions: [] }, extra || {}) };
  }

  function extractReferenceFromNarration(description) {
    var s = String(description || '');
    if (!s) return null;
    var labelled = s.match(/\b(?:UTR|REF(?:ERENCE)?(?:\s*NO\.?)?|RRN|TXN\s*ID)\b\s*[:.#\/-]?\s*([A-Za-z0-9]{6,22})(?![A-Za-z0-9])/i);
    if (labelled) return labelled[1];
    if (/\b(?:UPI|NEFT|IMPS|RTGS|MMT)\b/i.test(s)) {
      var twelve = s.match(/(?:^|[^0-9])(\d{12})(?![0-9])/);
      if (twelve) return twelve[1];
    }
    return null;
  }

  function isFooterOrMeta(joined, hasValidDate) {
    if (FOOTER_RE.test(joined)) return true;
    if (!hasValidDate && /^\s*(?:total|totals|summary)\b/i.test(joined)) return true;
    return false;
  }

  /**
   * Parse a raw matrix (array of rows) into a statement draft.
   * options: {dateOrder, format, parser, layout, sheetName}
   */
  function parseMatrix(matrix, options) {
    var opts = options || {};
    var dateOrder = opts.dateOrder === 'MDY' ? 'MDY' : 'DMY';
    var format = opts.format || 'csv';
    if (!Array.isArray(matrix) || !matrix.length) return fail('empty_file', 'The file is empty.', { suggestions: ['Choose a CSV or Excel statement that contains a transaction table.'] });

    var header;
    try { header = findHeader(matrix); } catch (e) { return fail('parse_failed', 'Could not inspect the file structure: ' + e.message); }
    if (!header) {
      return fail('no_header', 'No transaction table header was found.', {
        details: ['Expected columns such as Date, Description/Narration, Debit/Withdrawal, Credit/Deposit and optionally Balance/Reference.', 'The first 40 rows were checked.'],
        suggestions: ['Use a CSV or Excel export from your bank that includes column headings.', 'If this is a PDF, upload the PDF itself so the PDF layout parser can read it.']
      });
    }

    var map = header.map;
    var rows = matrix;
    var txns = [];
    var warnings = [];
    var rowIssues = [];
    var skipped = 0;
    var candidatesSeen = 0;

    function addWarning(w) { if (w && warnings.indexOf(w) === -1) warnings.push(w); }

    // Metadata lines come from rows that are not transaction candidates (preamble + footer).
    var metaLines = [];
    for (var mi = 0; mi < rows.length; mi++) {
      if (mi === header.headerIndex) continue;
      var mrow = rows[mi] || [];
      var mjoined = mrow.map(cellToString).join(' ').trim();
      if (!mjoined) continue;
      var mDate = utils.parseDateValue(mrow[map.date], dateOrder);
      if (mi < header.headerIndex || !mDate.ok) metaLines.push(mjoined);
    }
    var metaRaw = extractMetadataFromLines(metaLines, dateOrder);
    var meta = {
      bankName: metaRaw.bankName, accountLabel: metaRaw.accountLabel,
      periodFrom: metaRaw.periodFrom, periodTo: metaRaw.periodTo,
      openingBalancePaise: metaRaw.openingBalancePaise, openingBalanceSource: metaRaw.openingBalanceSource,
      closingBalancePaise: metaRaw.closingBalancePaise, closingBalanceSource: metaRaw.closingBalanceSource
    };

    var lastTxn = null;
    var rowNumberBase = 1; // human-friendly: spreadsheets row 1 = index 0

    for (var r = header.headerIndex + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var cells = row.map(cellToString);
      var joined = cells.map(function (c) { return c.trim(); }).filter(Boolean).join(' ');
      if (!joined) continue;
      var humanRow = r + rowNumberBase;
      var dateCellRaw = row[map.date];
      var dateRes = utils.parseDateValue(dateCellRaw, dateOrder);
      var dateCellEmpty = dateCellRaw === null || dateCellRaw === undefined || String(dateCellRaw).trim() === '';

      if (isFooterOrMeta(joined, dateRes.ok)) { skipped++; continue; }

      var debitCell = map.debit !== null ? cells[map.debit].trim() : '';
      var creditCell = map.credit !== null ? cells[map.credit].trim() : '';
      var amountCell = map.amount !== null ? cells[map.amount].trim() : '';
      var hasAnyAmountCell = !!(debitCell || creditCell || amountCell);

      if (!dateRes.ok) {
        if (dateCellEmpty && !hasAnyAmountCell) {
          // Continuation of previous narration
          var contText = map.desc !== null ? cells[map.desc] : '';
          if (contText && contText.trim() && lastTxn) {
            lastTxn.description += '\n' + contText.trim();
            lastTxn.raw.cells = (lastTxn.raw.cells || []).concat(['[continuation] ' + contText.trim()]);
          } else if (contText && contText.trim()) {
            skipped++;
          }
          continue;
        }
        if (dateCellEmpty && hasAnyAmountCell) {
          if (!lastTxn) {
            rowIssues.push({ row: humanRow, message: 'Transaction row has no date and no previous date to carry forward.', raw: cells, amountBearing: true });
            candidatesSeen++;
            continue;
          }
          dateRes = { ok: true, iso: lastTxn.date, raw: lastTxn.dateRaw };
          addWarning('Row ' + humanRow + ': date was blank, so the previous transaction date (' + utils.formatDate(lastTxn.date) + ') was carried forward.');
        } else {
          // Non-empty invalid date cell: amount-bearing rows block import; pure text rows are ignored.
          if (hasAnyAmountCell || /\d/.test(cells[map.date] || '') || /^\s*(?:total|totals)\b/i.test(joined)) {
            candidatesSeen++;
            // An amount row with a date-looking cell that failed parsing is a real issue.
            rowIssues.push({ row: humanRow, message: 'Invalid transaction date "' + (dateCellRaw instanceof Date ? 'Date object' : String(dateCellRaw)) + '".', raw: cells, amountBearing: hasAnyAmountCell });
          } else {
            skipped++;
          }
          continue;
        }
      }

      candidatesSeen++;
      var direction = null;
      var amountPaise = 0;
      var issueMsg = null;

      if (map.debit !== null && map.credit !== null) {
        var dRes = debitCell ? utils.parseAmount(debitCell) : null;
        var cRes = creditCell ? utils.parseAmount(creditCell) : null;
        if (debitCell && (!dRes || !dRes.ok)) issueMsg = 'Could not read the debit amount "' + debitCell + '".';
        else if (creditCell && (!cRes || !cRes.ok)) issueMsg = 'Could not read the credit amount "' + creditCell + '".';
        else if (dRes && cRes && dRes.paise > 0 && cRes.paise > 0) issueMsg = 'Both debit and credit contain an amount for the same row.';
        else if (dRes && dRes.paise > 0) {
          direction = dRes.drcr === 'CR' ? 'credit' : 'debit';
          amountPaise = dRes.paise;
          if (dRes.negative) addWarning('Row ' + humanRow + ': negative value in the debit column was stored as a positive debit amount.');
          if (dRes.drcr === 'CR') addWarning('Row ' + humanRow + ': amount in the debit column carried a Cr suffix; treated as a credit.');
          if (dRes.warning) addWarning('Row ' + humanRow + ': ' + dRes.warning);
        } else if (cRes && cRes.paise > 0) {
          direction = cRes.drcr === 'DR' ? 'debit' : 'credit';
          amountPaise = cRes.paise;
          if (cRes.negative) addWarning('Row ' + humanRow + ': negative value in the credit column was stored as a positive credit amount.');
          if (cRes.drcr === 'DR') addWarning('Row ' + humanRow + ': amount in the credit column carried a Dr suffix; treated as a debit.');
          if (cRes.warning) addWarning('Row ' + humanRow + ': ' + cRes.warning);
        } else {
          addWarning('Row ' + humanRow + ': zero amount row skipped.');
          skipped++;
          continue;
        }
      } else if (map.amount !== null) {
        var aRes = amountCell ? utils.parseAmount(amountCell) : null;
        if (!amountCell) issueMsg = 'This row has no amount.';
        else if (!aRes || !aRes.ok) issueMsg = 'Could not read the amount "' + amountCell + '".';
        else if (aRes.paise === 0) {
          addWarning('Row ' + humanRow + ': zero amount row skipped.');
          skipped++;
          continue;
        } else {
          var indText = map.indicator !== null ? cells[map.indicator].trim() : '';
          var indDir = null;
          if (indText) {
            if (/^(dr|debit|withdrawal|wdl|w\/d|d)\b/i.test(indText) || /debit|withdraw/i.test(indText)) indDir = 'debit';
            else if (/^(cr|credit|deposit|c)\b/i.test(indText) || /credit|deposit/i.test(indText)) indDir = 'credit';
          }
          if (indDir) direction = indDir;
          else if (aRes.drcr) direction = aRes.drcr === 'CR' ? 'credit' : 'debit';
          else if (aRes.negative) direction = 'debit';
          else issueMsg = 'Amount direction is ambiguous (no Dr/Cr indicator, suffix or sign). This row was not guessed.';
          amountPaise = aRes.paise;
          if (direction && aRes.warning) addWarning('Row ' + humanRow + ': ' + aRes.warning);
          if (direction && aRes.negative) addWarning('Row ' + humanRow + ': negative amount was stored as a positive ' + direction + ' of the same magnitude.');
        }
      } else {
        issueMsg = 'No debit, credit or amount column was mapped.';
      }

      if (issueMsg) {
        rowIssues.push({ row: humanRow, message: issueMsg, raw: cells, amountBearing: true });
        continue;
      }

      var desc = map.desc !== null ? cells[map.desc] : '';
      if (!desc || !desc.trim()) {
        rowIssues.push({ row: humanRow, message: 'Transaction description is empty.', raw: cells, amountBearing: true });
        continue;
      }

      var balPaise = null;
      var balRaw = null;
      if (map.balance !== null) {
        var bCell = cells[map.balance].trim();
        if (bCell) {
          var bRes = utils.parseAmount(bCell);
          if (!bRes.ok) {
            rowIssues.push({ row: humanRow, message: 'Could not read the running balance "' + bCell + '".', raw: cells, amountBearing: true });
            continue;
          }
          balPaise = bRes.negative ? -bRes.paise : bRes.paise;
          balRaw = bCell;
          if (bRes.warning) addWarning('Row ' + humanRow + ': ' + bRes.warning);
        }
      }
      var ref = map.reference !== null ? cells[map.reference].trim() : '';
      if (!ref) ref = extractReferenceFromNarration(desc) || '';
      var rawCells = row.map(function (c) { return cellToString(c); });
      var txn = makeTransaction({
        date: dateRes.iso, dateRaw: dateRes.raw, description: desc,
        debitPaise: direction === 'debit' ? amountPaise : 0,
        creditPaise: direction === 'credit' ? amountPaise : 0,
        balancePaise: balPaise, balanceRaw: balRaw, reference: ref || null,
        raw: { cells: rawCells, row: humanRow }
      });
      txns.push(txn);
      lastTxn = txn;
    }

    if (rowIssues.length) {
      var firstIssues = rowIssues.slice(0, 8).map(function (x) { return 'Row ' + x.row + ': ' + x.message; });
      return fail('row_errors', 'Some transaction rows could not be read reliably, so nothing was imported.', {
        details: firstIssues.concat(rowIssues.length > 8 ? ['…and ' + (rowIssues.length - 8) + ' more row issue(s).'] : []),
        rowIssues: rowIssues,
        warnings: warnings,
        suggestions: ['Check the listed rows in your file. Amounts, dates and directions must be unambiguous.', 'Re-export the statement as CSV or Excel from your bank and try again.']
      });
    }
    if (!txns.length) {
      return fail('no_transactions', 'No transactions were found in this file.', {
        details: ['The header was found at row ' + (header.headerIndex + 1) + ', but no valid transaction rows followed it.'],
        warnings: warnings,
        suggestions: ['Make sure the file contains transaction rows below the column headings.', 'If your statement is in another sheet, upload that sheet or save it as a separate file.']
      });
    }

    var draft = finalizeDraft({
      transactions: txns, meta: meta, dateOrder: dateOrder, warnings: warnings, rowIssues: [], skippedCount: skipped,
      format: format, parser: opts.parser || (format === 'xlsx' || format === 'xls' ? 'excel/tabular-v1' : 'csv/tabular-v1'),
      sheetName: opts.sheetName || null, layout: opts.layout || (format + '/tabular')
    });
    return { ok: true, draft: draft };
  }

  return {
    BANK_PATTERNS: BANK_PATTERNS,
    mapHeaderRow: mapHeaderRow, headerScore: headerScore, findHeader: findHeader, headerScoreMatrix: headerScoreMatrix,
    extractMetadataFromLines: extractMetadataFromLines, finalizeDraft: finalizeDraft, makeTransaction: makeTransaction,
    parseMatrix: parseMatrix, normHeader: normHeader, cellToString: cellToString, fail: fail, FOOTER_RE: FOOTER_RE,
    extractReferenceFromNarration: extractReferenceFromNarration
  };
});
