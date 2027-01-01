/* FinLens — PDF statement parser (PDF.js text geometry → modular layout registry) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'), require('./tabular.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.pdfParser = factory(root.FinLens.utils, root.FinLens.tabular);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, tabular) {
  'use strict';

  function fail(code, message, extra) {
    return { ok: false, error: Object.assign({ code: code, message: message, details: [], warnings: [], suggestions: [] }, extra || {}) };
  }

  function getPdfjs(opts) {
    if (opts && opts.pdfjs) return opts.pdfjs;
    if (typeof root !== 'undefined' && root.pdfjsLib) return root.pdfjsLib;
    if (typeof globalThis !== 'undefined' && globalThis.pdfjsLib) return globalThis.pdfjsLib;
    return null;
  }

  /* ------------------------- text extraction ------------------------- */

  async function loadDocument(bytes, pdfjs, password) {
    try {
      var params = { data: bytes, isEvalSupported: false, useWorkerFetch: false, verbosity: 0 };
      // The password is supplied only for this in-memory unlock attempt; it is never stored, logged or echoed in errors.
      if (typeof password === 'string' && password.length > 0) params.password = password;
      var task = pdfjs.getDocument(params);
      return { ok: true, doc: await task.promise };
    } catch (e) {
      var name = e && e.name || '';
      var msg = String(e && e.message || e || 'Unknown PDF error');
      if (name === 'PasswordException' || /password/i.test(msg)) {
        var hadPassword = typeof password === 'string' && password.length > 0;
        var code = hadPassword ? 'pdf_password_incorrect' : 'pdf_password_required';
        var message = hadPassword ? 'That password did not unlock this PDF. Check it and try again.' : 'This PDF is password-protected. Enter its password to unlock it.';
        var err = fail(code, message, {
          requiresPassword: true,
          suggestions: hadPassword ? ['Re-enter the PDF password exactly as provided by your bank (passwords are case-sensitive).'] : ['Enter the PDF password in the password field on this page. The password is used only to unlock the file and is not saved.']
        });
        err.error.requiresPassword = true;
        return { ok: false, error: err.error };
      }
      if (name === 'InvalidPDFException' || /invalid pdf|structure|format/i.test(msg)) {
        return { ok: false, error: fail('pdf_invalid', 'This file is not a valid or readable PDF.', { details: [msg] }).error };
      }
      return { ok: false, error: fail('pdf_engine_unavailable', 'The PDF reader could not start in this browser.', { details: [msg], suggestions: ['Export the statement as CSV or Excel from your bank and upload that instead.', 'Reload the page and try again.'] }).error };
    }
  }

  function lineKey(text, y) {
    return utils.normalizeText(text) + '|' + Math.round(y / 3);
  }

  async function extractLines(doc) {
    var allLines = [];
    var totalChars = 0;
    var totalItems = 0;
    var pages = doc.numPages;
    for (var p = 1; p <= pages; p++) {
      var page = await doc.getPage(p);
      var viewport = page.getViewport({ scale: 1 });
      var tc = await page.getTextContent();
      var items = [];
      (tc.items || []).forEach(function (it) {
        if (!it || typeof it.str !== 'string') return;
        var s = it.str;
        if (!s.trim()) return;
        var tr = it.transform || [10, 0, 0, 10, 0, 0];
        var h = Math.abs(tr[3]) || it.height || 10;
        var w = typeof it.width === 'number' ? it.width : s.length * h * 0.5;
        items.push({ str: s, x: tr[4], y: tr[5], w: w, h: h, xEnd: tr[4] + w });
        totalChars += s.replace(/\s+/g, '').length;
        totalItems++;
      });
      if (!items.length) continue;
      items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
      var pageLines = [];
      items.forEach(function (it) {
        var target = null;
        for (var li = pageLines.length - 1; li >= 0 && li >= pageLines.length - 8; li--) {
          var ln = pageLines[li];
          var tol = Math.max(2.0, 0.35 * Math.min(ln.h, it.h));
          if (Math.abs(ln.y - it.y) <= tol) { target = ln; break; }
        }
        if (!target) { target = { page: p, y: it.y, h: it.h, items: [], pageHeight: viewport.height, pageWidth: viewport.width }; pageLines.push(target); }
        target.items.push(it);
        if (it.h > target.h) target.h = it.h;
      });
      pageLines.forEach(function (ln) {
        ln.items.sort(function (a, b) { return a.x - b.x; });
        ln.text = ln.items.map(function (i) { return i.str; }).join(' ').replace(/[\s\u00a0]+/g, ' ').trim();
        ln.x0 = ln.items[0].x;
        ln.x1 = Math.max.apply(null, ln.items.map(function (i) { return i.xEnd; }));
      });
      pageLines.sort(function (a, b) { return b.y - a.y || a.x0 - b.x0; });
      pageLines.forEach(function (l, idx) { l.pageIndex = idx; allLines.push(l); });
    }
    // Repeated page headers/footers (same text + vertical position on multiple pages)
    var counts = {};
    allLines.forEach(function (ln) { var k = lineKey(ln.text, ln.y); if (!counts[k]) counts[k] = {}; counts[k][ln.page] = true; });
    allLines.forEach(function (ln) {
      var k = lineKey(ln.text, ln.y);
      ln.repeatedKey = counts[k] && Object.keys(counts[k]).length >= 2 && pages >= 2;
    });
    return { lines: allLines, totalChars: totalChars, totalItems: totalItems, pages: pages };
  }

  function looksLikeTransactionStart(text, dateOrder) {
    var m = text.match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3,9}[\s\-.,]+\d{2,4})\b/);
    if (!m) return false;
    return utils.parseDateValue(m[1], dateOrder).ok;
  }

  function shouldSkipRepeated(line, dateOrder) {
    if (!line.repeatedKey) return false;
    if (looksLikeTransactionStart(line.text, dateOrder)) return false;
    return true;
  }

  /* ------------------------- SBI summary layout ------------------------- */

  // State Bank of India "Statement Summary" PDFs use a fixed visual template on A4 portrait:
  // two date columns at the left, a multi-line narration column, a reference column, Debit / Credit /
  // Balance columns right-aligned, and a printed Statement Summary table at the end. Some pages do not
  // repeat the column headings, so this layout maps items by measured x-position bands derived from the
  // 595pt-wide template. It activates only when the SBI / Statement Summary / Brought Forward markers
  // are present, and it cross-checks extracted totals against the printed summary before accepting rows.

  function detectSbiSummaryLayout(lines) {
    var hasSummary = false, hasBrought = false, hasSbi = false, hasBalanceHeader = false;
    lines.forEach(function (l) {
      if (!l || !l.text) return;
      if (/statement\s+summary/i.test(l.text)) hasSummary = true;
      if (/brought\s+forward/i.test(l.text) && /closing\s+balance/i.test(l.text)) hasBrought = true;
      if (/state\s+bank\s+of\s+india|\bsbi\b/i.test(l.text)) hasSbi = true;
      if (/^balance$/i.test(l.text) && (l.items || []).length <= 2) hasBalanceHeader = true;
    });
    return hasSummary && hasBrought && (hasSbi || hasBalanceHeader);
  }

  function parseBalanceToken(tok) {
    var r = utils.parseAmount(tok);
    if (!r || !r.ok) return null;
    var neg = r.negative || r.drcr === 'DR';
    return neg ? -r.paise : r.paise;
  }

  function parseCountToken(tok) {
    var s = String(tok === null || tok === undefined ? '' : tok).replace(/,/g, '').trim();
    if (!/^\d+$/.test(s)) return null;
    return Number(s);
  }

  function collapseSpaces(s) { return String(s || '').replace(/[\s\u00a0]+/g, ' ').trim(); }

  function extractSbiMeta(lines, dateOrder) {
    var out = { periodFrom: null, periodTo: null, openingBalancePaise: null, closingBalancePaise: null, summary: null };
    // Statement period line: "Statement From : 01-12-2026 to 31-12-2026"
    for (var i = 0; i < lines.length && (!out.periodFrom || !out.periodTo); i++) {
      var t = lines[i].text || '';
      if (!/statement\s+from|statement\s+period|period\s+from/i.test(t)) continue;
      var re = /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})\b/g;
      var m, dates = [];
      while ((m = re.exec(t)) !== null) { var pd = utils.parseDateValue(m[1], dateOrder); if (pd.ok && dates.indexOf(pd.iso) === -1) dates.push(pd.iso); }
      if (dates.length >= 2) { dates.sort(); out.periodFrom = dates[0]; out.periodTo = dates[dates.length - 1]; }
    }
    // Printed Statement Summary table: label row followed by a values row on the same page.
    for (var li = 0; li < lines.length; li++) {
      var ln = lines[li];
      if (!/brought\s+forward/i.test(ln.text) || !/closing\s+balance/i.test(ln.text) || !/total\s+debits/i.test(ln.text)) continue;
      var valLine = null;
      for (var j = li + 1; j < Math.min(li + 5, lines.length); j++) {
        if (lines[j].page !== ln.page) break;
        if (lines[j].y >= ln.y) continue;
        if ((lines[j].items || []).length >= 6) { valLine = lines[j]; break; }
      }
      if (!valLine) break;
      var tokens = valLine.items.slice().sort(function (a, b) { return a.x - b.x; }).map(function (it) { return it.str.trim(); }).filter(Boolean);
      if (tokens.length < 6) break;
      var opening = parseBalanceToken(tokens[0]);
      var drCount = parseCountToken(tokens[1]);
      var crCount = parseCountToken(tokens[2]);
      var totalDebits = parseAmountMagnitude(tokens[3]);
      var totalCredits = parseAmountMagnitude(tokens[4]);
      var closing = parseBalanceToken(tokens[5]);
      if (opening !== null && closing !== null && totalDebits !== null && totalCredits !== null && drCount !== null && crCount !== null) {
        out.openingBalancePaise = opening;
        out.closingBalancePaise = closing;
        out.summary = { openingPaise: opening, closingPaise: closing, totalDebitsPaise: totalDebits, totalCreditsPaise: totalCredits, debitCount: drCount, creditCount: crCount };
      }
      break;
    }
    // "Clear Balance" in the account summary is the closing balance if the printed summary was not parsed.
    if (out.closingBalancePaise === null) {
      for (var ci = 0; ci < lines.length; ci++) {
        if (!/clear\s+balance/i.test(lines[ci].text || '')) continue;
        var cm = lines[ci].text.match(/clear\s+balance\s*[:\-]?\s*([\d,]+(?:\.\d{1,2})?)\s*(cr|dr)?/i);
        if (cm) { var cv = parseBalanceToken(cm[1] + (cm[2] || '')); if (cv !== null) { out.closingBalancePaise = cv; break; } }
      }
    }
    return out;
  }

  function parseAmountMagnitude(tok) {
    var r = utils.parseAmount(tok);
    return r && r.ok ? r.paise : null;
  }

  function parseSbiSummaryLayout(lines, ctx) {
    if (!detectSbiSummaryLayout(lines)) return { ok: false, reason: 'not_sbi' };
    var dateOrder = ctx.dateOrder;
    var sbiMeta = extractSbiMeta(lines, dateOrder);
    var firstWidthLine = lines.find(function (l) { return l.pageWidth; });
    var scale = (firstWidthLine ? firstWidthLine.pageWidth : 595) / 595;
    // Bands measured on the 595pt template; scaled for other page sizes.
    function bandOf(x) {
      var t = x / scale;
      if (t < 60) return 'date';
      if (t < 115) return 'valueDate';
      if (t < 300) return 'desc';
      if (t < 335) return 'reference';
      if (t < 405) return 'debit';
      if (t < 480) return 'credit';
      return 'balance';
    }
    function cellText(list) { return collapseSpaces(list.join(' ')); }
    function isPlaceholder(s) { return !s || /^[-–—]+$/.test(s); }

    var txns = [], issues = [], warnings = [], lastTxn = null;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln || !ln.items || !ln.items.length) continue;
      var text = ln.text || '';
      if (/statement\s+summary/i.test(text)) break; // Summary table and disclaimers follow; already parsed above.
      if (/^page\s+no\.?\s*\d+/i.test(text)) continue;
      if (/^continued\b/i.test(text)) continue;
      if (/^balance$/i.test(text) && ln.items.length <= 2) continue;
      if (ln.repeatedKey && !looksLikeTransactionStart(text, dateOrder)) continue;

      var buckets = { date: [], desc: [], reference: [], debit: [], credit: [], balance: [] };
      ln.items.slice().sort(function (a, b) { return a.x - b.x; }).forEach(function (it) {
        var b = bandOf(it.x);
        if (buckets[b]) buckets[b].push(it.str);
      });
      var dateText = cellText(buckets.date);
      var desc = cellText(buckets.desc);
      var dateRes = dateText ? utils.parseDateValue(dateText, dateOrder) : { ok: false };

      if (!dateRes.ok) {
        // A date-looking value in the date column with amount data is a malformed transaction row.
        // Header text that happens to sit in the date band (no digits) is not treated as a transaction.
        if (dateText && /\d/.test(dateText) && (buckets.debit.length || buckets.credit.length)) {
          issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not read transaction date "' + dateText + '".', raw: text, amountBearing: true });
          lastTxn = null;
          continue;
        }
        // Continuation of the previous narration (SBI wraps narrations over several visual lines).
        if (lastTxn && desc) {
          lastTxn.description += '\n' + desc;
          lastTxn.raw.lines.push(desc);
        }
        continue;
      }

      var debitRaw = cellText(buckets.debit), creditRaw = cellText(buckets.credit), balanceRaw = cellText(buckets.balance);
      var refRaw = cellText(buckets.reference);
      var debitRes = isPlaceholder(debitRaw) ? null : utils.parseAmount(debitRaw);
      var creditRes = isPlaceholder(creditRaw) ? null : utils.parseAmount(creditRaw);
      var issue = null;
      var direction = null, amountPaise = 0;
      if (debitRaw && !isPlaceholder(debitRaw) && (!debitRes || !debitRes.ok)) issue = 'Could not read the debit amount "' + debitRaw + '".';
      else if (creditRaw && !isPlaceholder(creditRaw) && (!creditRes || !creditRes.ok)) issue = 'Could not read the credit amount "' + creditRaw + '".';
      else if (debitRes && creditRes && debitRes.paise > 0 && creditRes.paise > 0) issue = 'Both debit and credit contain an amount on the same row.';
      else if (debitRes && debitRes.paise > 0 && debitRes.drcr !== 'CR') { direction = 'debit'; amountPaise = debitRes.paise; }
      else if (creditRes && creditRes.paise > 0 && creditRes.drcr !== 'DR') { direction = 'credit'; amountPaise = creditRes.paise; }
      if (issue) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: issue, raw: text, amountBearing: true });
        lastTxn = null;
        continue;
      }
      if (!direction) {
        warnings.push('Page ' + ln.page + ': zero amount row skipped.');
        lastTxn = null;
        continue;
      }
      if (!desc) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Transaction description is empty.', raw: text, amountBearing: true });
        lastTxn = null;
        continue;
      }
      var balPaise = null;
      if (!isPlaceholder(balanceRaw)) {
        balPaise = parseBalanceToken(balanceRaw);
        if (balPaise === null) {
          issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not read the running balance "' + balanceRaw + '".', raw: text, amountBearing: true });
          lastTxn = null;
          continue;
        }
      }
      var ref = !isPlaceholder(refRaw) ? refRaw : null;
      var txn = tabular.makeTransaction({
        date: dateRes.iso, dateRaw: dateText, description: desc,
        debitPaise: direction === 'debit' ? amountPaise : 0, creditPaise: direction === 'credit' ? amountPaise : 0,
        balancePaise: balPaise, balanceRaw: isPlaceholder(balanceRaw) ? null : balanceRaw, reference: ref,
        raw: { page: ln.page, line: ln.pageIndex + 1, lines: [desc], text: text }, balanceFor: 'sbi-summary'
      });
      txns.push(txn); lastTxn = txn;
    }

    // Cross-check against the printed Statement Summary. Any difference blocks import; rows are never adjusted.
    if (!sbiMeta.summary) {
      warnings.push('The printed Statement Summary could not be read for cross-checking. Opening/closing balances were taken from the account summary or derived from running balances; verify the preview carefully.');
    }
    if (sbiMeta.summary) {
      var sumDebits = 0, sumCredits = 0, drCount = 0, crCount = 0;
      txns.forEach(function (t) { sumDebits += t.debitPaise; sumCredits += t.creditPaise; if (t.debitPaise > 0) drCount++; if (t.creditPaise > 0) crCount++; });
      var sm = sbiMeta.summary;
      if (sumDebits !== sm.totalDebitsPaise || sumCredits !== sm.totalCreditsPaise || drCount !== sm.debitCount || crCount !== sm.creditCount) {
        issues.push({
          page: lines.length ? lines[lines.length - 1].page : 1, line: 0, amountBearing: true, raw: '[statement summary cross-check]',
          message: 'Extracted transactions do not match the printed Statement Summary, so nothing was imported. Printed summary: debits ' + utils.formatINR(sm.totalDebitsPaise) + ' in ' + sm.debitCount + ' rows, credits ' + utils.formatINR(sm.totalCreditsPaise) + ' in ' + sm.creditCount + ' rows. Extracted: debits ' + utils.formatINR(sumDebits) + ' in ' + drCount + ' rows, credits ' + utils.formatINR(sumCredits) + ' in ' + crCount + ' rows.'
        });
      }
    }
    var meta = {};
    if (sbiMeta.periodFrom && sbiMeta.periodTo) { meta.periodFrom = sbiMeta.periodFrom; meta.periodTo = sbiMeta.periodTo; }
    if (sbiMeta.openingBalancePaise !== null) { meta.openingBalancePaise = sbiMeta.openingBalancePaise; meta.openingBalanceSource = 'statement'; }
    if (sbiMeta.closingBalancePaise !== null) { meta.closingBalancePaise = sbiMeta.closingBalancePaise; meta.closingBalanceSource = 'statement'; }
    return { ok: true, detected: true, layout: 'sbi-summary-v1', transactions: txns, issues: issues, warnings: warnings, meta: meta };
  }

  /* ------------------------- column header layout ------------------------- */

  function classifyHeaderItem(text) {
    var h = tabular.normHeader(text);
    if (!h) return null;
    if (h === 'date' || /txn date|transaction date|tran date|posting date|post date|booking date|book date/.test(h)) return 'date';
    if (/value date|value dt/.test(h)) return 'ignore';
    if (/^(sr|s|sl|serial) no$|^sr$|^sl$|^#$|^no$/.test(h)) return 'ignore';
    if (/balance/.test(h)) return 'balance';
    if (/(debit|withdrawal|withdrawals|paid out|payments?)/.test(h) && !/(credit|deposit)/.test(h)) return 'debit';
    if (/(credit|deposit|deposits|paid in|receipts?)/.test(h) && !/(debit|withdrawal)/.test(h)) return 'credit';
    if (/^(dr|cr|dr cr|cr dr|d c|type|txn type|transaction type|indicator)$/.test(h)) return 'ignore';
    if (/description|narration|particulars|remarks|details|narrative|payee/.test(h) && !/ref|cheque|chq|code|type/.test(h)) return 'desc';
    if (/utr|ref no|reference|cheque|chq|transaction id|txn id|instrument/.test(h)) return 'reference';
    if (/(amount|amt)/.test(h) && !/balance/.test(h)) return 'amount';
    return null;
  }

  function findColumnHeader(lines, ctx) {
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln.items || ln.items.length < 3) continue;
      var anchors = [];
      var seen = {};
      ln.items.forEach(function (it) {
        var key = classifyHeaderItem(it.str);
        if (!key) return;
        if (key !== 'ignore') {
          // If the same item text maps to a real column, later duplicate header items (e.g. repeated mentions) are ignored.
          if (seen[key] !== undefined) return;
          seen[key] = anchors.length;
        }
        anchors.push({ key: key, x: it.x, text: it.str });
      });
      var realKeys = {};
      anchors.forEach(function (a) { if (a.key !== 'ignore') realKeys[a.key] = true; });
      var hasAmounts = (realKeys.debit && realKeys.credit) || realKeys.amount;
      if (realKeys.date && realKeys.desc && hasAmounts) {
        anchors.sort(function (a, b) { return a.x - b.x; });
        return { lineIndex: i, line: ln, anchors: anchors };
      }
    }
    return null;
  }

  function assignCells(line, anchors) {
    var cells = {};
    anchors.forEach(function (a, i) {
      if (a.key === 'ignore') return;
      if (cells[a.key] === undefined) cells[a.key] = [];
    });
    line.items.forEach(function (it) {
      var center = it.x + it.w / 2;
      var idx = 0;
      for (var i = 0; i < anchors.length; i++) {
        var left = i === 0 ? -Infinity : (anchors[i - 1].x + anchors[i].x) / 2;
        var right = i === anchors.length - 1 ? Infinity : (anchors[i].x + anchors[i + 1].x) / 2;
        if (center >= left && center < right) { idx = i; break; }
        if (i === anchors.length - 1) idx = i;
      }
      var key = anchors[idx].key;
      if (key === 'ignore') return;
      if (!cells[key]) cells[key] = [];
      cells[key].push(it.str);
    });
    var out = {};
    Object.keys(cells).forEach(function (k) { out[k] = cells[k].join(' ').replace(/[\s\u00a0]+/g, ' ').trim(); });
    return out;
  }

  function parseAmountColumn(cells, hasDebitCredit, allowIndicator, context) {
    // Returns {ok, direction, paise, balancePaise, warnings:[], error}
    var warnings = [];
    var direction = null, amountPaise = 0, issue = null;
    var debitCell = (cells.debit || '').trim();
    var creditCell = (cells.credit || '').trim();
    var amountCell = (cells.amount || '').trim();
    if (hasDebitCredit) {
      var dRes = debitCell ? utils.parseAmount(debitCell) : null;
      var cRes = creditCell ? utils.parseAmount(creditCell) : null;
      if (debitCell && (!dRes || !dRes.ok)) issue = 'Could not read the debit amount "' + debitCell + '".';
      else if (creditCell && (!cRes || !cRes.ok)) issue = 'Could not read the credit amount "' + creditCell + '".';
      else if (dRes && cRes && dRes.paise > 0 && cRes.paise > 0) issue = 'Both debit and credit contain an amount on the same row.';
      else if (dRes && dRes.paise > 0) {
        direction = dRes.drcr === 'CR' ? 'credit' : 'debit'; amountPaise = dRes.paise;
        if (dRes.negative) warnings.push('Negative value in the debit column was stored as a positive debit amount.');
        if (dRes.drcr === 'CR') warnings.push('Debit-column amount with a Cr suffix was treated as a credit.');
        if (dRes.warning) warnings.push(dRes.warning);
      } else if (cRes && cRes.paise > 0) {
        direction = cRes.drcr === 'DR' ? 'debit' : 'credit'; amountPaise = cRes.paise;
        if (cRes.negative) warnings.push('Negative value in the credit column was stored as a positive credit amount.');
        if (cRes.drcr === 'DR') warnings.push('Credit-column amount with a Dr suffix was treated as a debit.');
        if (cRes.warning) warnings.push(cRes.warning);
      } else if (!issue) {
        return { ok: true, zero: true, warnings: warnings };
      }
    } else {
      if (!amountCell) issue = 'This row has no amount.';
      else {
        var aRes = utils.parseAmount(amountCell);
        if (!aRes.ok) issue = 'Could not read the amount "' + amountCell + '".';
        else if (aRes.paise === 0) return { ok: true, zero: true, warnings: warnings };
        else {
          if (aRes.drcr) direction = aRes.drcr === 'CR' ? 'credit' : 'debit';
          else if (aRes.negative) direction = 'debit';
          else issue = 'Amount direction is ambiguous (no Dr/Cr suffix or sign). This row was not guessed.';
          amountPaise = aRes.paise;
          if (aRes.warning) warnings.push(aRes.warning);
          if (aRes.negative && direction) warnings.push('Negative amount was stored as a positive ' + direction + ' of the same magnitude.');
        }
      }
    }
    if (issue) return { ok: false, error: issue, warnings: warnings };
    var balPaise = null, balRaw = null;
    var balCell = (cells.balance || '').trim();
    if (balCell) {
      var bRes = utils.parseAmount(balCell);
      if (!bRes.ok) return { ok: false, error: 'Could not read the running balance "' + balCell + '".', warnings: warnings };
      balPaise = bRes.negative ? -bRes.paise : bRes.paise;
      balRaw = balCell;
      if (bRes.warning) warnings.push(bRes.warning);
    }
    return { ok: true, zero: false, direction: direction, amountPaise: amountPaise, balancePaise: balPaise, balanceRaw: balRaw, warnings: warnings };
  }

  function parseColumnHeaderLayout(lines, ctx) {
    var headerInfo = findColumnHeader(lines, ctx);
    if (!headerInfo) return { ok: false, reason: 'no_header' };
    var anchors = headerInfo.anchors;
    var hasDC = anchors.some(function (a) { return a.key === 'debit'; }) && anchors.some(function (a) { return a.key === 'credit'; });
    var hasAmount = anchors.some(function (a) { return a.key === 'amount'; });
    var txns = [], issues = [], warnings = [], lastTxn = null;

    for (var i = headerInfo.lineIndex + 1; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln.text) continue;
      if (shouldSkipRepeated(ln, ctx.dateOrder)) continue;
      // Repeated column header on later pages
      var hdrItems = ln.items || [];
      if (hdrItems.length >= 3) {
        var probe = [];
        hdrItems.forEach(function (it) { var k = classifyHeaderItem(it.str); if (k) probe.push(k); });
        if (probe.indexOf('date') !== -1 && probe.indexOf('desc') !== -1 && (probe.indexOf('debit') !== -1 || probe.indexOf('amount') !== -1)) continue;
      }
      if (tabular.FOOTER_RE.test(ln.text)) continue;
      if (/^\s*(?:total|totals|grand\s+total)\b/i.test(ln.text)) continue;
      var cells = assignCells(ln, anchors);
      var dateCell = (cells.date || '').trim();
      var descCell = (cells.desc || '').trim();
      var amountCellsPresent = !!(cells.debit || cells.credit || cells.amount || cells.balance);
      var dateRes = dateCell ? utils.parseDateValue(dateCell, ctx.dateOrder) : { ok: false, error: 'No date in the date column' };

      if (!dateRes.ok) {
        if (amountCellsPresent) {
          // Could be a wrapped continuation line carrying amounts with no date: accept only if previous row has no balance/amount and values parse as balance.
          issues.push({ page: ln.page, line: ln.pageIndex + 1, message: (dateCell ? 'Could not read date "' + dateCell + '"' : 'Missing date') + ' on a row containing amounts.', raw: ln.text, amountBearing: true });
        } else if (descCell && lastTxn) {
          lastTxn.description += '\n' + descCell;
          lastTxn.raw.lines.push(descCell);
        }
        continue;
      }
      var parsed = parseAmountColumn(cells, hasDC, hasAmount, ctx);
      if (parsed.zero) {
        warnings.push('Page ' + ln.page + ': zero amount row skipped.');
        continue;
      }
      if (!parsed.ok) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: parsed.error, raw: ln.text, amountBearing: true });
        continue;
      }
      if (!descCell) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Transaction description is empty.', raw: ln.text, amountBearing: true });
        continue;
      }
      parsed.warnings.forEach(function (w) { if (warnings.indexOf(w) === -1) warnings.push(w); });
      var ref = (cells.reference || '').trim();
      if (!ref) ref = tabular.extractReferenceFromNarration(descCell) || '';
      var txn = tabular.makeTransaction({
        date: dateRes.iso, dateRaw: dateCell, description: descCell,
        debitPaise: parsed.direction === 'debit' ? parsed.amountPaise : 0,
        creditPaise: parsed.direction === 'credit' ? parsed.amountPaise : 0,
        balancePaise: parsed.balancePaise, balanceRaw: parsed.balanceRaw,
        reference: ref || null, raw: { page: ln.page, line: ln.pageIndex + 1, lines: [ln.text], text: ln.text }, balanceFor: 'pdf-col'
      });
      txns.push(txn); lastTxn = txn;
    }
    return { ok: true, layout: 'column-header-v1', transactions: txns, issues: issues, warnings: warnings };
  }

  /* ------------------------- date-first fallback layout ------------------------- */

  function isNumericToken(tok) {
    return /^(?:₹|rs\.?|inr)?\(?-?[\d][\d,]*(?:\.\d{1,2})?\)?(?:dr|cr)?\.?$/i.test(tok);
  }

  function parseDateFirstLayout(lines, ctx) {
    var txns = [], issues = [], warnings = [], lastTxn = null;
    var datePrefix = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-][A-Za-z]{3,9}[\s\-.,]+\d{2,4})\s+(.*)$/;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (!ln.text) continue;
      if (shouldSkipRepeated(ln, ctx.dateOrder)) continue;
      if (tabular.FOOTER_RE.test(ln.text)) continue;
      var m = ln.text.match(datePrefix);
      if (!m) {
        // Continuation text only when the line does not contain amounts and is not a header.
        var toksProbe = ln.text.trim().split(/\s+/);
        if (lastTxn && !toksProbe.some(isNumericToken) && !/^(date|narration|description|particulars|debit|credit|balance|ref)/i.test(ln.text)) {
          lastTxn.description += '\n' + ln.text.trim();
          lastTxn.raw.lines.push(ln.text.trim());
        }
        continue;
      }
      var dateRes = utils.parseDateValue(m[1], ctx.dateOrder);
      if (!dateRes.ok) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not read date "' + m[1] + '".', raw: ln.text, amountBearing: true });
        continue;
      }
      var restText = m[2].trim();
      var tokens = restText.split(/\s+/);
      var trailing = [];
      while (tokens.length && isNumericToken(tokens[tokens.length - 1])) {
        trailing.unshift(tokens.pop());
      }
      if (!trailing.length) {
        // No amount tokens: ignore summary/header lines; a date without amounts is an issue only if it has no letters context.
        if (lastTxn && restText && /^[A-Za-z]/.test(restText)) { lastTxn.description += '\n' + restText; lastTxn.raw.lines.push(restText); continue; }
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Dated row has no amount at the end.', raw: ln.text, amountBearing: false });
        continue;
      }
      if (trailing.length > 2) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not reliably separate amount and balance (more than two trailing numbers).', raw: ln.text, amountBearing: true });
        continue;
      }
      var amountTok = trailing[0];
      var balanceTok = trailing.length === 2 ? trailing[1] : null;
      var aRes = utils.parseAmount(amountTok);
      if (!aRes.ok) { issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not read amount "' + amountTok + '".', raw: ln.text, amountBearing: true }); continue; }
      if (aRes.paise === 0) { warnings.push('Page ' + ln.page + ': zero amount row skipped.'); continue; }
      var direction = null;
      if (aRes.drcr) direction = aRes.drcr === 'CR' ? 'credit' : 'debit';
      else if (aRes.negative) direction = 'debit';
      else if (/(?:^|[^A-Za-z])(?:cr|credit|deposits?)(?=[^A-Za-z]|$)/i.test(tokens.join(' '))) direction = 'credit';
      if (!direction) {
        issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Amount direction is ambiguous (no Dr/Cr suffix or sign) in the fallback text layout.', raw: ln.text, amountBearing: true });
        continue;
      }
      var balPaise = null, balRaw = null;
      if (balanceTok) {
        var bRes = utils.parseAmount(balanceTok);
        if (!bRes.ok) { issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Could not read balance "' + balanceTok + '".', raw: ln.text, amountBearing: true }); continue; }
        balPaise = bRes.negative ? -bRes.paise : bRes.paise; balRaw = balanceTok;
      }
      var desc = tokens.join(' ').trim();
      if (!desc) { issues.push({ page: ln.page, line: ln.pageIndex + 1, message: 'Transaction description is empty.', raw: ln.text, amountBearing: true }); continue; }
      if (aRes.warning) warnings.push(aRes.warning);
      if (aRes.negative) warnings.push('Negative amount was stored as a positive ' + direction + ' of the same magnitude.');
      var txn = tabular.makeTransaction({
        date: dateRes.iso, dateRaw: m[1], description: desc,
        debitPaise: direction === 'debit' ? aRes.paise : 0, creditPaise: direction === 'credit' ? aRes.paise : 0,
        balancePaise: balPaise, balanceRaw: balRaw, reference: tabular.extractReferenceFromNarration(desc),
        raw: { page: ln.page, line: ln.pageIndex + 1, lines: [ln.text], text: ln.text }, balanceFor: 'pdf-fallback'
      });
      txns.push(txn); lastTxn = txn;
    }
    return { ok: true, layout: 'date-first-v1', transactions: txns, issues: issues, warnings: warnings };
  }

  var LAYOUTS = [
    { id: 'sbi-summary-v1', parse: parseSbiSummaryLayout },
    { id: 'column-header-v1', parse: parseColumnHeaderLayout },
    { id: 'date-first-v1', parse: parseDateFirstLayout }
  ];

  /**
   * Parse a PDF buffer. options: {pdfjs, dateOrder, password}
   * `password` (optional) is used only for the in-memory PDF.js unlock attempt and is never persisted or logged.
   */
  async function parsePdfBuffer(arrayBuffer, options) {
    var opts = options || {};
    var pdfjs = getPdfjs(opts);
    if (!pdfjs) return fail('pdf_engine_unavailable', 'The PDF reader is not loaded. Reload the application and try again.');
    var bytes;
    try { bytes = arrayBuffer instanceof Uint8Array ? new Uint8Array(arrayBuffer) : new Uint8Array(arrayBuffer); } catch (e) { return fail('pdf_read_failed', 'The PDF file could not be read.'); }
    if (!bytes.length) return fail('empty_file', 'The PDF file is empty.');

    var loaded = await loadDocument(bytes, pdfjs, opts.password);
    if (!loaded.ok) return { ok: false, error: loaded.error };
    var doc = loaded.doc;
    var extracted;
    try { extracted = await extractLines(doc); } catch (e) {
      return fail('pdf_read_failed', 'Text could not be extracted from the PDF.', { details: [String(e && e.message || e)] });
    }
    var lines = extracted.lines;
    var pages = extracted.pages;
    if (!extracted.totalItems || extracted.totalChars === 0 || (extracted.totalChars / Math.max(1, pages)) < 40) {
      return fail('pdf_scanned_or_no_text', 'This PDF has no readable text layer. It may be a scanned image or photo.', {
        details: ['Text characters found: ' + extracted.totalChars + ' across ' + pages + ' page(s).'],
        suggestions: ['FinLens does not run OCR on scanned statements.', 'Download the CSV or Excel statement from your bank and upload that instead.', 'If the PDF is text-based, make sure it is not corrupted or an image-only export.']
      });
    }

    var dateOrder = opts.dateOrder === 'MDY' ? 'MDY' : 'DMY';
    var ctx = { dateOrder: dateOrder, pages: pages };
    var meta = tabular.extractMetadataFromLines(lines.filter(function (l) { return !shouldSkipRepeated(l, dateOrder); }).map(function (l) { return l.text; }), dateOrder);
    var layoutResult = null;
    var tried = [];
    for (var i = 0; i < LAYOUTS.length; i++) {
      var res = LAYOUTS[i].parse(lines, ctx);
      tried.push(LAYOUTS[i].id + ':' + (res.ok ? res.transactions.length + ' rows' : res.reason || 'failed'));
      // A layout that positively recognised the statement template is authoritative even when it reports
      // row issues or zero rows; otherwise the orchestrator would hide its diagnostics behind a fallback.
      if (res.ok && res.detected) { layoutResult = res; break; }
      if (res.ok && res.transactions.length > 0) { layoutResult = res; break; }
      if (res.ok && res.transactions.length === 0) {
        // Remember an empty first-layout result; fallback may still find rows.
        if (!layoutResult) layoutResult = res;
      }
    }
    if (!layoutResult) {
      return fail('pdf_no_transactions', 'No transaction table could be identified in this PDF.', {
        details: ['Layouts tried: ' + tried.join('; ') + '.'],
        suggestions: ['FinLens could not match this bank\'s PDF layout. Export the statement as CSV or Excel from your bank and upload that instead.', 'You can also extend the PDF layout registry for this bank (see docs/03-parsing-strategy.md).']
      });
    }
    if (layoutResult.meta) {
      Object.keys(layoutResult.meta).forEach(function (k) {
        if (layoutResult.meta[k] !== null && layoutResult.meta[k] !== undefined) meta[k] = layoutResult.meta[k];
      });
    }
    var usedFallback = layoutResult.layout === 'date-first-v1';
    if (layoutResult.issues && layoutResult.issues.length) {
      var list = layoutResult.issues.slice(0, 8).map(function (x) { return 'Page ' + x.page + ', line ' + x.line + ': ' + x.message; });
      return fail('row_errors', 'Some PDF rows could not be read reliably, so nothing was imported.', {
        details: list.concat(layoutResult.issues.length > 8 ? ['…and ' + (layoutResult.issues.length - 8) + ' more row issue(s).'] : []),
        rowIssues: layoutResult.issues, warnings: layoutResult.warnings,
        suggestions: ['Upload the CSV or Excel version of this statement for exact extraction.', 'If you know this bank\'s PDF layout, every row must line up under columns or end with an amount and balance.']
      });
    }
    if (!layoutResult.transactions.length) {
      return fail('pdf_no_transactions', 'No transactions were found in this PDF.', {
        details: ['Layout: ' + layoutResult.layout + '.', 'Text layer characters: ' + extracted.totalChars + '.'],
        suggestions: ['Export the statement as CSV or Excel from your bank and upload that instead.']
      });
    }
    var warnings = (layoutResult.warnings || []).slice();
    if (usedFallback) warnings.unshift('Used the fallback text layout because no column header table was found. Verify every row in the preview.');
    var draft = tabular.finalizeDraft({
      transactions: layoutResult.transactions, meta: meta, dateOrder: dateOrder, warnings: warnings,
      format: 'pdf', parser: 'pdf/' + layoutResult.layout, pages: pages, layout: 'pdf/' + layoutResult.layout
    });
    draft.layout = layoutResult.layout;
    return { ok: true, draft: draft };
  }

  return {
    parsePdfBuffer: parsePdfBuffer, LAYOUTS: LAYOUTS,
    _internals: { extractLines: extractLines, findColumnHeader: findColumnHeader, assignCells: assignCells, classifyHeaderItem: classifyHeaderItem }
  };
});
