/* FinLens — CSV, Excel and PDF report exports. Pure builders accept engine deps for testability. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./utils.js'), require('./finance/calculations.js'), require('./categorization/categoryEngine.js'), require('./description.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.exports = factory(root.FinLens.utils, root.FinLens.calculations, root.FinLens.categoryEngine, root.FinLens.description);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, calculations, categoryEngine, description) {
  'use strict';

  var REPORT_VERSION = '1.0';

  function err(code, message, extra) { return { ok: false, error: Object.assign({ code: code, message: message }, extra || {}) }; }

  function reportFilename(monthKeyOrKeys, ext) {
    var raw = Array.isArray(monthKeyOrKeys) ? monthKeyOrKeys : [monthKeyOrKeys];
    var seen = {}, unique = [];
    raw.forEach(function (k) {
      if (typeof k === 'string' && k && !seen[k]) { seen[k] = true; unique.push(k); }
    });
    if (!unique.length) return 'FinLens_Report_' + (typeof monthKeyOrKeys === 'string' ? monthKeyOrKeys : '') + '.' + ext;
    if (unique.length === 1) return 'FinLens_Report_' + unique[0] + '.' + ext;
    unique.sort();
    return 'FinLens_Report_' + unique[0] + '_to_' + unique[unique.length - 1] + '.' + ext;
  }

  function txFilename(monthKeyOrKeys, ext) {
    var raw = Array.isArray(monthKeyOrKeys) ? monthKeyOrKeys : [monthKeyOrKeys];
    var seen = {}, unique = [];
    raw.forEach(function (k) {
      if (typeof k === 'string' && k && !seen[k]) { seen[k] = true; unique.push(k); }
    });
    if (!unique.length) return 'FinLens_Transactions_' + (typeof monthKeyOrKeys === 'string' ? monthKeyOrKeys : '') + '.' + ext;
    if (unique.length === 1) return 'FinLens_Transactions_' + unique[0] + '.' + ext;
    unique.sort();
    var oldest = unique[0], newest = unique[unique.length - 1];
    return 'FinLens_Transactions_' + oldest + '_to_' + newest + '.' + ext;
  }

  function resolveSelectionKeys(state, monthSelection) {
    var available = calculations.getAvailableMonths(state).map(function (m) { return m.monthKey; });
    var valid = {};
    available.forEach(function (k) { valid[k] = true; });
    var raw = typeof monthSelection === 'string' ? [monthSelection] : (Array.isArray(monthSelection) ? monthSelection : []);
    var picked = {};
    raw.forEach(function (k) { if (typeof k === 'string' && valid[k]) picked[k] = true; });
    return available.filter(function (k) { return picked[k]; });
  }

  function monthSelectionLabel(keys) {
    if (!keys.length) return '-';
    if (keys.length === 1) return utils.monthLabel(keys[0]);
    var sorted = keys.slice().sort();
    return utils.monthLabel(sorted[0]) + ' – ' + utils.monthLabel(sorted[sorted.length - 1]) + ' (' + keys.length + ' months)';
  }

  function noDataMessage(monthSelection, keys) {
    if (keys.length === 1) return 'There are no transactions to export for ' + utils.monthLabel(keys[0]) + '.';
    if (typeof monthSelection === 'string') return 'There are no transactions to export for ' + utils.monthLabel(monthSelection) + '.';
    return 'There are no transactions to export for the selected months.';
  }

  function sourceLabel(t) {
    if (t.status !== 'categorized') return t.status === 'needs_review' ? 'Needs review' : 'Uncategorized';
    if (t.categorySource === 'user' || t.source === 'user') return 'Confirmed';
    if (t.categorySource === 'rule' || t.source === 'rule') return 'Rule';
    return 'Auto';
  }

  function categoryName(t, ref) {
    if (t.status === 'categorized' && t.categoryId) {
      var c = categoryEngine.getCategory(t.categoryId, ref);
      if (c) return c.name;
    }
    return t.status === 'needs_review' ? 'Needs review' : 'Uncategorized';
  }

  function sortTxns(txns) {
    return txns.map(function (t, i) { return { t: t, i: i }; }).sort(function (a, b) {
      return String(a.t.date).localeCompare(String(b.t.date)) || a.i - b.i;
    }).map(function (x) { return x.t; });
  }

  function pctText(v) { return (Math.round(v * 10) / 10).toFixed(1) + '%'; }

  /* ------------------------------ tabular data ------------------------------ */

  function buildTransactionRows(state, monthSelection) {
    var keys = resolveSelectionKeys(state, monthSelection);
    if (!keys.length) return [];
    var summary = calculations.summarizeSelection(state, keys);
    var stmtById = {};
    summary.statements.forEach(function (s) { stmtById[s.id] = s; });
    var catRef = state;
    var singleMonth = keys.length === 1 ? keys[0] : null;
    return sortTxns(summary.transactions).map(function (t) {
      var stmt = stmtById[t.statementId] || {};
      var cat = t.status === 'categorized' && t.categoryId ? categoryEngine.getCategory(t.categoryId, catRef) : null;
      var suggested = t.suggestedCategoryId ? categoryEngine.getCategory(t.suggestedCategoryId, catRef) : null;
      var simplified = description.simplify(t.description);
      return {
        date: t.date,
        description: t.description,
        simplifiedName: simplified.display,
        channel: simplified.channel || '',
        debit: t.debitPaise > 0 ? utils.paiseToNumber(t.debitPaise) : null,
        credit: t.creditPaise > 0 ? utils.paiseToNumber(t.creditPaise) : null,
        category: categoryName(t, catRef),
        suggestedCategory: t.status !== 'categorized' && suggested ? suggested.name : '',
        balance: t.balancePaise === null || t.balancePaise === undefined ? null : utils.paiseToNumber(t.balancePaise),
        reference: t.reference || '',
        status: sourceLabel(t),
        categorySource: t.categoryId ? (t.categorySource || '') : '',
        statement: stmt.fileName || '',
        month: singleMonth || t.monthKey || (stmt.meta && stmt.meta.reportMonth) || '',
        sample: t.isSample || stmt.isSample ? 'Yes' : 'No',
        duplicateSuspect: !!t.duplicateSuspect
      };
    });
  }

  function buildTransactionsCsv(state, monthSelection, opts) {
    opts = opts || {};
    var keys = resolveSelectionKeys(state, monthSelection);
    if (!keys.length) return err('no_data', noDataMessage(monthSelection, keys));
    var summary = calculations.summarizeSelection(state, keys);
    if (!summary.hasData) return err('no_data', noDataMessage(monthSelection, keys));
    var rows = buildTransactionRows(state, monthSelection);
    var header = ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data'];
    var aoa = [header];
    rows.forEach(function (r) {
      aoa.push([
        r.date, r.description, r.simplifiedName, r.channel,
        r.debit === null ? '' : r.debit.toFixed(2),
        r.credit === null ? '' : r.credit.toFixed(2),
        r.category, r.suggestedCategory,
        r.balance === null ? '' : r.balance.toFixed(2),
        r.reference, r.status, r.categorySource, r.statement, r.month, r.sample
      ]);
    });
    var csv = utils.toCsv(aoa, { bom: opts.bom !== false });
    return { ok: true, csv: csv, filename: txFilename(keys, 'csv'), rowCount: rows.length, summary: summary, rows: rows };
  }

  function buildTransactionsWorkbook(state, monthSelection, XLSX, opts) {
    opts = opts || {};
    if (!XLSX) return err('excel_engine_unavailable', 'The Excel engine is not loaded.');
    var keys = resolveSelectionKeys(state, monthSelection);
    if (!keys.length) return err('no_data', noDataMessage(monthSelection, keys));
    var summary = calculations.summarizeSelection(state, keys);
    if (!summary.hasData) return err('no_data', noDataMessage(monthSelection, keys));
    var rows = buildTransactionRows(state, monthSelection);
    var wb = XLSX.utils.book_new();
    var generated = opts.generatedAt || new Date().toISOString();

    // Summary sheet
    var s = [];
    s.push(['FinLens — Monthly Summary']);
    if (summary.isSample) s.push(['SAMPLE DATA — demo transactions, not a real bank statement.']);
    s.push([]);
    s.push(['Month', monthSelectionLabel(keys)]);
    s.push(['Statement period', (summary.periodFrom ? utils.formatDate(summary.periodFrom) : '—') + ' – ' + (summary.periodTo ? utils.formatDate(summary.periodTo) : '—')]);
    s.push(['Generated', generated]);
    s.push(['Statements', summary.statementCount]);
    s.push([]);
    s.push(['Metric', 'Amount (INR)']);
    function money(paise) { return paise === null || paise === undefined ? 'Not available' : utils.paiseToNumber(paise); }
    s.push(['Opening Balance', money(summary.openingBalancePaise)]);
    s.push(['Total Credits', money(summary.totalCreditsPaise)]);
    s.push(['Total Debits', money(summary.totalDebitsPaise)]);
    s.push(['Total Income', money(summary.totalIncomePaise)]);
    s.push(['Total Refunds', money(summary.totalRefundsPaise)]);
    s.push(['Total Reimbursements', money(summary.totalReimbursementsPaise)]);
    s.push(['Total Expenses', money(summary.totalExpensesPaise)]);
    s.push(['Rent', money(summary.rentPaise)]);
    s.push(['Tiffin', money(summary.tiffinPaise)]);
    s.push(['Other Expenses (excl. Rent & Tiffin)', money(summary.otherExpensesPaise)]);
    s.push(['Net Spending (Expenses − Refunds − Reimbursements)', money(summary.netSpendingPaise)]);
    s.push(['Net Cash Flow (Total Credits − Total Debits)', money(summary.netCashFlowPaise)]);
    s.push(['Closing Balance (from statement)', money(summary.closingBalancePaise)]);
    s.push(['Calculated Closing (Opening + Credits − Debits)', money(summary.computedClosingPaise)]);
    s.push(['Difference (Calculated − Statement)', money(summary.differencePaise)]);
    s.push(['Reconciliation Status', summary.reconStatus]);
    s.push(['Pending Clarifications', summary.pendingCount]);
    s.push([]);
    s.push(['Pending clarifications must be resolved in FinLens before the final PDF report can be generated.']);
    var wsSummary = XLSX.utils.aoa_to_sheet(s);
    wsSummary['!cols'] = [{ wch: 48 }, { wch: 28 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

    // Rent & Tiffin sheet
    var rt = [['Section', 'Date', 'Description', 'Amount (INR)']];
    summary.rent.txns.forEach(function (t) { rt.push(['Rent', t.date, t.description, utils.paiseToNumber(t.debitPaise)]); });
    if (!summary.rent.count) rt.push(['Rent', '', 'No rent payments recorded', '']);
    summary.tiffin.txns.forEach(function (t) { rt.push(['Tiffin', t.date, t.description, utils.paiseToNumber(t.debitPaise)]); });
    if (!summary.tiffin.count) rt.push(['Tiffin', '', 'No tiffin payments recorded', '']);
    var wsRT = XLSX.utils.aoa_to_sheet(rt);
    wsRT['!cols'] = [{ wch: 12 }, { wch: 13 }, { wch: 64 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsRT, 'Rent & Tiffin');

    // Other expenses sheet
    var oe = [['Other Expenses (excluding Rent and Tiffin)'], ['Category', 'Transactions', 'Total (INR)', '% of Other Expenses']];
    summary.otherBreakdown.forEach(function (b) { oe.push([b.name, b.count, utils.paiseToNumber(b.totalPaise), pctText(b.pct)]); });
    oe.push(['TOTAL', summary.otherBreakdown.reduce(function (a, b) { return a + b.count; }, 0), utils.paiseToNumber(summary.otherExpensesPaise), summary.otherExpensesPaise > 0 ? '100.0%' : '0.0%']);
    var wsOE = XLSX.utils.aoa_to_sheet(oe);
    wsOE['!cols'] = [{ wch: 34 }, { wch: 13 }, { wch: 16 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, wsOE, 'Other Expenses');

    // Income & refunds
    var inc = [['Income & Refunds'], ['Row', 'Type', 'Transactions', 'Amount (INR)']];
    summary.income.rows.forEach(function (r) { inc.push([r.label, r.group, r.key === '__total_credits__' ? '' : r.count, utils.paiseToNumber(r.totalPaise)]); });
    var wsInc = XLSX.utils.aoa_to_sheet(inc);
    wsInc['!cols'] = [{ wch: 38 }, { wch: 12 }, { wch: 13 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsInc, 'Income & Refunds');

    // Transactions
    var header = ['Date', 'Description', 'Simplified Name', 'Channel', 'Debit (INR)', 'Credit (INR)', 'Category', 'Suggested Category', 'Balance (INR)', 'Reference', 'Status', 'Category Source', 'Statement', 'Month', 'Sample Data', 'Possible Duplicate'];
    var tx = [header];
    rows.forEach(function (r) {
      tx.push([r.date, r.description, r.simplifiedName, r.channel, r.debit, r.credit, r.category, r.suggestedCategory, r.balance, r.reference, r.status, r.categorySource, r.statement, r.month, r.sample, r.duplicateSuspect ? 'Yes' : 'No']);
    });
    var wsTx = XLSX.utils.aoa_to_sheet(tx);
    wsTx['!cols'] = [{ wch: 12 }, { wch: 68 }, { wch: 22 }, { wch: 10 }, { wch: 13 }, { wch: 13 }, { wch: 26 }, { wch: 26 }, { wch: 14 }, { wch: 18 }, { wch: 13 }, { wch: 15 }, { wch: 24 }, { wch: 10 }, { wch: 11 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsTx, 'Transactions');

    return { ok: true, workbook: wb, filename: txFilename(keys, 'xlsx'), rowCount: rows.length, sheetNames: wb.SheetNames.slice(), summary: summary };
  }

  /* ------------------------------ PDF report ------------------------------ */

  var PDF = {
    ink: [16, 24, 40], ink2: [52, 64, 84], muted: [102, 112, 133], border: [228, 231, 236],
    surface: [248, 250, 252], primary: [79, 70, 229], primarySoft: [238, 242, 255],
    positive: [6, 118, 71], positiveBg: [236, 253, 243], negative: [180, 35, 24], negativeBg: [254, 243, 242],
    warning: [181, 71, 8], warningBg: [255, 250, 235], white: [255, 255, 255], dark: [11, 18, 32],
    teal: [14, 116, 144], amber: [217, 119, 6]
  };

  function pctToMm(w, total) { return w; }

  function registerFonts(doc, fonts) {
    if (!fonts || !fonts.regular) return false;
    doc.addFileToVFS('Poppins-Regular.ttf', fonts.regular);
    doc.addFont('Poppins-Regular.ttf', 'Poppins', 'normal');
    doc.addFont('Poppins-Regular.ttf', 'Poppins', 'italic');
    var semi = fonts.semibold || fonts.bold || fonts.regular;
    doc.addFileToVFS('Poppins-SemiBold.ttf', semi);
    doc.addFont('Poppins-SemiBold.ttf', 'Poppins', 'bold');
    var heavy = fonts.bold || semi;
    doc.addFileToVFS('Poppins-Bold.ttf', heavy);
    doc.addFont('Poppins-Bold.ttf', 'Poppins', 'bolditalic');
    return true;
  }

  function setFont(doc, style, size, color) {
    doc.setFont('Poppins', style === 'heavy' ? 'bolditalic' : style === 'semibold' || style === 'bold' ? 'bold' : 'normal');
    doc.setFontSize(size || 9);
    if (color) doc.setTextColor(color[0], color[1], color[2]);
  }

  function autoTableRunner(doc, autoTableFn) {
    if (typeof autoTableFn === 'function') return function (opts) { autoTableFn(doc, opts); };
    if (typeof doc.autoTable === 'function') return function (opts) { doc.autoTable(opts); };
    return null;
  }

  function buildPdfReport(options) {
    var opts = options || {};
    var state = opts.state, monthKey = opts.monthKey;
    var summary = calculations.summarizeMonth(state, monthKey);
    if (!summary.hasData) return err('no_data', 'There is no imported statement for ' + utils.monthLabel(monthKey) + '.');
    if (summary.pendingCount > 0) {
      return err('unresolved_clarifications', 'Resolve ' + summary.pendingCount + ' pending ' + (summary.pendingCount === 1 ? 'clarification' : 'clarifications') + ' before generating the final PDF report.', { pendingCount: summary.pendingCount, summary: summary });
    }
    var jsPDFLib = opts.jsPDF || (typeof globalThis !== 'undefined' && globalThis.jspdf && globalThis.jspdf.jsPDF);
    var JSPDFClass = jsPDFLib && jsPDFLib.jsPDF ? jsPDFLib.jsPDF : jsPDFLib;
    if (typeof JSPDFClass !== 'function') return err('pdf_engine_unavailable', 'The PDF generator is not loaded.', { summary: summary });
    var fonts = opts.fonts || (typeof globalThis !== 'undefined' && globalThis.FinLensFonts);
    if (!fonts || !fonts.regular) return err('pdf_fonts_unavailable', 'The embedded INR font is not loaded, so the PDF report cannot be generated.', { summary: summary });

    var doc = new JSPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    if (!registerFonts(doc, fonts)) return err('pdf_fonts_unavailable', 'The embedded INR font could not be registered.', { summary: summary });
    var runTable = autoTableRunner(doc, opts.autoTable);
    if (!runTable) return err('pdf_engine_unavailable', 'The PDF table plugin is not loaded.', { summary: summary });

    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var M = 12, usable = pageW - M * 2, bottomLimit = pageH - 16;
    var generatedAt = opts.generatedAt || new Date().toISOString();
    var monthText = utils.monthLabel(monthKey);
    var periodText = (summary.periodFrom ? utils.formatDate(summary.periodFrom) : '—') + ' – ' + (summary.periodTo ? utils.formatDate(summary.periodTo) : '—');
    var sampleSuffix = summary.isSample ? ' · SAMPLE DATA' : '';
    var y = 16;

    doc.setProperties({ title: 'FinLens Monthly Financial Report — ' + monthText, author: 'FinLens', subject: 'Monthly bank statement analysis' + (summary.isSample ? ' (sample data)' : ''), creator: 'FinLens ' + REPORT_VERSION });

    function addPage() { doc.addPage('a4', 'landscape'); y = 19; }
    function ensure(needed) { if (y + needed > bottomLimit) { addPage(); return true; } return false; }

    function sectionTitle(num, title, subtitle) {
      ensure(subtitle ? 20 : 16);
      doc.setFillColor(PDF.primary[0], PDF.primary[1], PDF.primary[2]);
      doc.roundedRect(M, y - 4.6, 7.2, 7.2, 1.8, 1.8, 'F');
      setFont(doc, 'semibold', 8, PDF.white);
      doc.text(String(num), M + 3.6, y + 0.3, { align: 'center' });
      setFont(doc, 'heavy', 12.5, PDF.ink);
      doc.text(title, M + 10.5, y + 1);
      y += 5.2;
      if (subtitle) {
        setFont(doc, 'normal', 8, PDF.muted);
        var lines = doc.splitTextToSize(subtitle, usable);
        lines.forEach(function (line) { if (y > bottomLimit) addPage(); doc.text(line, M + 10.5, y + 1.3); y += 3.8; });
        y += 1.6;
      } else {
        y += 3.6;
      }
    }

    function drawWrapped(text, size, color, style, indent, gap) {
      setFont(doc, style || 'normal', size || 8, color || PDF.muted);
      var lines = doc.splitTextToSize(String(text), usable - (indent || 0));
      lines.forEach(function (line) {
        if (y + 4 > bottomLimit) addPage();
        doc.text(line, M + (indent || 0), y);
        y += 3.8;
      });
      y += gap === undefined ? 1.4 : gap;
    }

    function table(options) {
      var base = {
        margin: { left: M, right: M, top: 16, bottom: 16 },
        theme: 'grid',
        styles: { font: 'Poppins', fontStyle: 'normal', fontSize: 7.6, cellPadding: 2, overflow: 'linebreak', textColor: PDF.ink2, lineColor: PDF.border, lineWidth: 0.12, valign: 'middle' },
        headStyles: { font: 'Poppins', fontStyle: 'bold', fillColor: PDF.primary, textColor: PDF.white, fontSize: 7.4, cellPadding: 2.2, lineColor: PDF.primary, lineWidth: 0.12 },
        alternateRowStyles: { fillColor: [252, 253, 255] },
        footStyles: { font: 'Poppins', fontStyle: 'bold', fillColor: [241, 245, 249], textColor: PDF.ink, fontSize: 7.8, lineColor: PDF.border, lineWidth: 0.12 }
      };
      var merged = Object.assign({}, base, options);
      merged.styles = Object.assign({}, base.styles, options.styles || {});
      merged.headStyles = Object.assign({}, base.headStyles, options.headStyles || {});
      merged.alternateRowStyles = Object.assign({}, base.alternateRowStyles, options.alternateRowStyles || {});
      merged.footStyles = Object.assign({}, base.footStyles, options.footStyles || {});
      merged.margin = Object.assign({}, base.margin, options.margin || {});
      merged.startY = y;
      runTable(merged);
      var finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : y;
      y = finalY + 6;
    }

    function emptyBox(text) {
      ensure(12);
      doc.setFillColor(PDF.surface[0], PDF.surface[1], PDF.surface[2]);
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]);
      doc.roundedRect(M, y - 2, usable, 10, 2, 2, 'FD');
      setFont(doc, 'normal', 8.2, PDF.muted);
      doc.text(text, M + 4, y + 4.2);
      y += 14;
    }

    /* ---------- Cover header ---------- */
    doc.setFillColor(PDF.primary[0], PDF.primary[1], PDF.primary[2]);
    doc.roundedRect(M, 10, 8, 8, 2.2, 2.2, 'F');
    setFont(doc, 'heavy', 9, PDF.white);
    doc.text('F', M + 4, 15.5, { align: 'center' });
    setFont(doc, 'heavy', 12, PDF.ink);
    doc.text('FinLens', M + 11, 15.7);
    setFont(doc, 'semibold', 7.2, PDF.muted);
    doc.text('PERSONAL FINANCE & BANK STATEMENT ANALYZER', pageW - M, 15.2, { align: 'right' });
    doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]);
    doc.setLineWidth(0.3);
    doc.line(M, 21, pageW - M, 21);

    y = 31;
    setFont(doc, 'heavy', 21, PDF.ink);
    doc.text('Monthly Financial Report', M, y);
    y += 6.5;
    setFont(doc, 'normal', 9.5, PDF.muted);
    doc.text(monthText + '  ·  Statement period ' + periodText + '  ·  Generated ' + utils.formatDateTime(generatedAt), M, y);
    y += 5.5;
    if (summary.isSample) {
      doc.setFillColor(PDF.warningBg[0], PDF.warningBg[1], PDF.warningBg[2]);
      doc.setDrawColor(245, 200, 120);
      doc.roundedRect(M, y - 1, 151, 6.4, 1.8, 1.8, 'FD');
      setFont(doc, 'semibold', 7.4, PDF.warning);
      doc.text('SAMPLE DATA — demo statements, not a real bank statement.', M + 3, y + 3.1);
      y += 9;
    } else {
      y += 1;
    }

    // Status strip
    var status1, color1, bg1, text1;
    if (summary.reconStatus === 'reconciled') { status1 = 'RECONCILED'; color1 = PDF.positive; bg1 = PDF.positiveBg; text1 = 'Equation matches statement closing.'; }
    else if (summary.reconStatus === 'mismatch') { status1 = 'MISMATCH'; color1 = PDF.negative; bg1 = PDF.negativeBg; text1 = 'Difference ' + utils.formatINR(summary.differencePaise, { signed: true }) + ' vs closing.'; }
    else { status1 = 'RECONCILIATION UNAVAILABLE'; color1 = PDF.warning; bg1 = PDF.warningBg; text1 = 'Balance missing — see section 7.'; }
    var cardW = (usable - 4) / 2;
    doc.setFillColor(bg1[0], bg1[1], bg1[2]); doc.setDrawColor(color1[0], color1[1], color1[2]); doc.setLineWidth(0.18);
    doc.roundedRect(M, y, cardW, 13, 2.2, 2.2, 'FD');
    setFont(doc, 'semibold', 7.2, color1); doc.text('BALANCE RECONCILIATION', M + 4, y + 4.6);
    setFont(doc, 'heavy', 11, color1); doc.text(status1, M + 4, y + 10);
    setFont(doc, 'normal', 7, PDF.ink2); doc.text(doc.splitTextToSize(text1, cardW - 62)[0] || '', M + 66, y + 8.5);
    var x2 = M + cardW + 4;
    doc.setFillColor(PDF.positiveBg[0], PDF.positiveBg[1], PDF.positiveBg[2]); doc.setDrawColor(PDF.positive[0], PDF.positive[1], PDF.positive[2]);
    doc.roundedRect(x2, y, cardW, 13, 2.2, 2.2, 'FD');
    setFont(doc, 'semibold', 7.2, PDF.positive); doc.text('CLARIFICATIONS', x2 + 4, y + 4.6);
    setFont(doc, 'heavy', 11, PDF.positive); doc.text('ALL RESOLVED', x2 + 4, y + 10);
    setFont(doc, 'normal', 7, PDF.ink2); doc.text(summary.txnCount + ' transactions reviewed · ' + summary.statementCount + ' statement' + (summary.statementCount === 1 ? '' : 's'), x2 + 66, y + 8.5);
    y += 20;

    /* ---------- 1. Monthly Financial Overview ---------- */
    sectionTitle(1, 'Monthly Financial Overview', 'Every figure below comes from the imported statement values. Internal transfers are excluded from income and expenses.');
    var metrics = [
      ['Opening Balance', summary.openingBalancePaise === null ? 'Not available' : utils.formatINR(summary.openingBalancePaise), 'neutral'],
      ['Total Credits', utils.formatINR(summary.totalCreditsPaise), 'positive'],
      ['Total Debits', utils.formatINR(summary.totalDebitsPaise), 'negative'],
      ['Total Income', utils.formatINR(summary.totalIncomePaise), 'positive'],
      ['Total Refunds', utils.formatINR(summary.totalRefundsPaise), 'positive'],
      ['Total Expenses', utils.formatINR(summary.totalExpensesPaise), 'negative'],
      ['Closing Balance', summary.closingBalancePaise === null ? 'Not available' : utils.formatINR(summary.closingBalancePaise), 'neutral'],
      ['Net Cash Flow', utils.formatINR(summary.netCashFlowPaise, { signed: true }), summary.netCashFlowPaise >= 0 ? 'positive' : 'negative']
    ];
    var mw = (usable - 3 * 4) / 4, mh = 17;
    metrics.forEach(function (m, i) {
      var col = i % 4, row = Math.floor(i / 4);
      var x = M + col * (mw + 4), my = y + row * (mh + 3.5);
      doc.setFillColor(PDF.surface[0], PDF.surface[1], PDF.surface[2]);
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.15);
      doc.roundedRect(x, my, mw, mh, 2.4, 2.4, 'FD');
      setFont(doc, 'normal', 7.2, PDF.muted); doc.text(m[0], x + 4, my + 5.2);
      var c = m[2] === 'positive' ? PDF.positive : m[2] === 'negative' ? PDF.negative : PDF.ink;
      setFont(doc, 'heavy', m[1].length > 16 ? 10 : 12.2, c);
      doc.text(m[1], x + 4, my + 12.6);
    });
    y += 2 * mh + 3.5 + 6;
    drawWrapped('Total Credits ≠ Income: credits also include refunds, reimbursements, personal transfers received, internal transfers and pending credits. Total Debits ≠ Expenses: debits also include transfers between your own accounts. Rent and Tiffin are included once in Total Expenses and shown separately in sections 2 and 3. Net spending after refunds and reimbursements: ' + utils.formatINR(summary.netSpendingPaise, { signed: true }) + '.', 7.4, PDF.muted, 'normal', 0, 1.5);
    y += 2.5;

    /* ---------- 2. Rent ---------- */
    ensure(42);
    sectionTitle(2, 'Rent Expense', 'Dedicated rent section. Rent is included once in Total Expenses and excluded from the Other Expenses breakdown.');
    ensure(24);
    setFont(doc, 'heavy', 12, PDF.ink);
    doc.text(utils.formatINR(summary.rent.totalPaise), M, y + 3);
    setFont(doc, 'normal', 8, PDF.muted);
    doc.text((summary.rent.count === 1 ? '1 rent payment' : summary.rent.count + ' rent payments') + ' this month', M + 42, y + 3);
    y += 8;
    if (summary.rent.count) {
      var rentRows = sortTxns(summary.rent.txns).map(function (t) { return [utils.formatDate(t.date), t.description, utils.formatINR(t.debitPaise)]; });
      table({
        head: [['Date', 'Payment description', 'Amount']],
        body: rentRows,
        foot: [['', 'Total Rent', utils.formatINR(summary.rentPaise)]],
        columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 190 }, 2: { cellWidth: 59, halign: 'right', fontStyle: 'bold', textColor: PDF.ink } },
        styles: { fontSize: 7.5 }
      });
    } else emptyBox('No rent payments were recorded in this month.');

    /* ---------- 3. Tiffin ---------- */
    ensure(42);
    sectionTitle(3, 'Tiffin Expense', 'Dedicated tiffin/mess section. Tiffin is included once in Total Expenses and excluded from the Other Expenses breakdown.');
    ensure(24);
    setFont(doc, 'heavy', 12, PDF.ink);
    doc.text(utils.formatINR(summary.tiffin.totalPaise), M, y + 3);
    setFont(doc, 'normal', 8, PDF.muted);
    doc.text((summary.tiffin.count === 1 ? '1 tiffin payment' : summary.tiffin.count + ' tiffin payments') + ' this month', M + 42, y + 3);
    y += 8;
    if (summary.tiffin.count) {
      var tiffinRows = sortTxns(summary.tiffin.txns).map(function (t) { return [utils.formatDate(t.date), t.description, utils.formatINR(t.debitPaise)]; });
      table({
        head: [['Date', 'Payment description', 'Amount']],
        body: tiffinRows,
        foot: [['', 'Total Tiffin', utils.formatINR(summary.tiffinPaise)]],
        columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 190 }, 2: { cellWidth: 59, halign: 'right', fontStyle: 'bold', textColor: PDF.ink } },
        styles: { fontSize: 7.5 }
      });
    } else emptyBox('No tiffin payments were recorded in this month.');

    /* ---------- 4. Other Expenses ---------- */
    ensure(52);
    sectionTitle(4, 'Other Expenses Breakdown', 'All expenses except Rent and Tiffin. Percentages are of Other Expenses only, so nothing is counted twice.');
    ensure(26);
    setFont(doc, 'heavy', 12, PDF.ink);
    doc.text(utils.formatINR(summary.otherExpensesPaise), M, y + 3);
    setFont(doc, 'normal', 8, PDF.muted);
    doc.text('Total other expenses across ' + summary.otherBreakdown.length + ' categories · Rent ' + utils.formatINR(summary.rentPaise) + ' and Tiffin ' + utils.formatINR(summary.tiffinPaise) + ' are excluded', M + 42, y + 3);
    y += 8;
    if (summary.otherBreakdown.length) {
      var otherRows = summary.otherBreakdown.map(function (b) { return [b.name, String(b.count), utils.formatINR(b.totalPaise), pctText(b.pct)]; });
      table({
        head: [['Category', 'Transactions', 'Total', '% of Other Expenses']],
        body: otherRows,
        foot: [['Total Other Expenses', String(summary.otherBreakdown.reduce(function (a, b) { return a + b.count; }, 0)), utils.formatINR(summary.otherExpensesPaise), summary.otherExpensesPaise > 0 ? '100.0%' : '0.0%']],
        columnStyles: { 0: { cellWidth: 113, fontStyle: 'bold', textColor: PDF.ink }, 1: { cellWidth: 34, halign: 'right' }, 2: { cellWidth: 62, halign: 'right', fontStyle: 'bold', textColor: PDF.ink }, 3: { cellWidth: 64, halign: 'right' } },
        styles: { fontSize: 7.9 }
      });
    } else emptyBox('No other expenses were recorded in this month.');

    /* ---------- 5. Personal Transfers ---------- */
    ensure(54);
    sectionTitle(5, 'Personal Transfer Categorization', 'UPI/NEFT/IMPS narrations that looked like transfers to individuals. Each was confirmed by you or a saved rule — suggestions were never applied automatically.');
    var ptTxns = sortTxns(summary.transactions.filter(function (t) {
      return t.clarificationType === 'personal-transfer' || t.categoryId === 'personal-transfers' || t.categoryId === 'personal-transfers-received';
    }));
    if (ptTxns.length) {
      var ptRows = ptTxns.map(function (t) {
        var confirm = t.status !== 'categorized' ? 'Pending' : (t.categorySource === 'user' || t.source === 'user') ? 'User confirmed' : (t.categorySource === 'rule' || t.source === 'rule') ? 'Saved rule' : 'Auto';
        var direction = t.debitPaise > 0 ? 'Debit' : 'Credit';
        var amount = t.debitPaise > 0 ? '-' + utils.formatINR(t.debitPaise) : '+' + utils.formatINR(t.creditPaise);
        return [utils.formatDate(t.date), t.description, direction, amount, categoryName(t, state), confirm];
      });
      table({
        head: [['Date', 'Original narration', 'Dr/Cr', 'Amount', 'Confirmed category', 'Confirmation']],
        body: ptRows,
        columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 113 }, 2: { cellWidth: 16, halign: 'center' }, 3: { cellWidth: 35, halign: 'right', fontStyle: 'bold' }, 4: { cellWidth: 48, fontStyle: 'bold', textColor: PDF.ink }, 5: { cellWidth: 39 } },
        styles: { fontSize: 7.3 }
      });
    } else emptyBox('No personal transfers were identified or confirmed this month.');

    /* ---------- 6. Income & Refund Summary ---------- */
    ensure(64);
    sectionTitle(6, 'Income & Refund Summary', 'Refunds, reimbursements and personal transfers received are credits, not income. Internal transfers between own accounts are excluded from income and expenses.');
    var incRows = [];
    var incCount = 0;
    summary.income.rows.forEach(function (r) {
      if (r.key === '__income_total__' || r.key === '__total_credits__') return;
      if (r.group === 'income' && r.count === 0) return;
      if (r.group === 'credit' && r.count === 0) return;
      incRows.push([r.label, String(r.count), utils.formatINR(r.totalPaise)]);
    });
    incRows.splice(summary.income.incomeRows.filter(function (r) { return r.count > 0; }).length, 0, ['Total Income', String(summary.income.incomeTxns.length), utils.formatINR(summary.totalIncomePaise)]);
    // Count credit transactions directly for the Total Credits row.
    var creditCount = summary.transactions.filter(function (t) { return t.creditPaise > 0; }).length;
    incRows.push(['Total Credits', String(creditCount), utils.formatINR(summary.totalCreditsPaise)]);
    if (!incRows.some(function (r) { return r[0] === 'Refunds'; })) incRows.splice(incRows.length - 1, 0, ['Refunds', '0', utils.formatINR(0)]);
    if (!incRows.some(function (r) { return r[0] === 'Reimbursements'; })) incRows.splice(incRows.length - 1, 0, ['Reimbursements', '0', utils.formatINR(0)]);
    if (!incRows.some(function (r) { return r[0] === 'Personal Transfers Received'; })) incRows.splice(incRows.length - 1, 0, ['Personal Transfers Received', '0', utils.formatINR(0)]);
    table({
      head: [['Income & credits', 'Transactions', 'Amount']],
      body: incRows,
      columnStyles: { 0: { cellWidth: 170 }, 1: { cellWidth: 38, halign: 'right' }, 2: { cellWidth: 65, halign: 'right', fontStyle: 'bold', textColor: PDF.ink } },
      styles: { fontSize: 8 },
      didParseCell: function (data) {
        if (data.section !== 'body') return;
        var label = String(data.row.raw[0] || '');
        if (label === 'Total Credits') {
          data.cell.styles.fillColor = [241, 245, 249]; data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = PDF.ink;
        } else if (label === 'Total Income') {
          data.cell.styles.fillColor = PDF.positiveBg; data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = PDF.positive;
        }
      }
    });

    /* ---------- 7. Balance Reconciliation ---------- */
    ensure(92);
    sectionTitle(7, 'Balance Reconciliation', 'Opening Balance + Total Credits − Total Debits = Calculated Closing Balance. It is compared with the closing balance in your statement. Figures are never adjusted to force a match.');
    ensure(36);
    var recStatusText = summary.reconStatus === 'reconciled' ? 'Reconciled' : summary.reconStatus === 'mismatch' ? 'Mismatch — review required' : 'Full reconciliation unavailable';
    var recRows = [
      ['Opening Balance', summary.openingBalancePaise === null ? 'Not available' : utils.formatINR(summary.openingBalancePaise)],
      ['Total Credits (+)', utils.formatINR(summary.totalCreditsPaise)],
      ['Total Debits (−)', utils.formatINR(summary.totalDebitsPaise)],
      ['Calculated Closing Balance', summary.computedClosingPaise === null ? 'Not available (opening balance missing)' : utils.formatINR(summary.computedClosingPaise)],
      ['Closing Balance in Statement', summary.closingBalancePaise === null ? 'Not available' : utils.formatINR(summary.closingBalancePaise)],
      ['Difference (Calculated − Statement)', summary.differencePaise === null ? 'Not available' : utils.formatINR(summary.differencePaise, { signed: true })],
      ['Reconciliation Status', recStatusText]
    ];
    if (summary.reconStatus === 'unavailable') {
      recRows.push(['Cannot fully reconcile because', (summary.reconciliation.missing || []).map(function (m) { return m === 'opening' ? 'opening balance' : 'closing balance'; }).join(' and ') + ' unavailable']);
    }
    table({
      head: [['Reconciliation check', 'Value']],
      body: recRows,
      columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold', textColor: PDF.ink }, 1: { cellWidth: 123, halign: 'right' } },
      styles: { fontSize: 8.2 },
      didParseCell: function (data) {
        if (data.section === 'body' && data.row.index === recRows.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = summary.reconStatus === 'reconciled' ? PDF.positive : summary.reconStatus === 'mismatch' ? PDF.negative : PDF.warning;
          data.cell.styles.fillColor = summary.reconStatus === 'reconciled' ? PDF.positiveBg : summary.reconStatus === 'mismatch' ? PDF.negativeBg : PDF.warningBg;
        }
      }
    });
    (summary.reconciliation.statements || []).forEach(function (rs) {
      drawWrapped('• ' + (rs.fileName || 'Statement') + ': ' + rs.status.toUpperCase() + ' — opening ' + (rs.openingBalancePaise === null ? 'not available' : utils.formatINR(rs.openingBalancePaise)) + ', credits ' + utils.formatINR(rs.totalCreditsPaise) + ', debits ' + utils.formatINR(rs.totalDebitsPaise) + ', calculated closing ' + (rs.computedClosingPaise === null ? 'not available' : utils.formatINR(rs.computedClosingPaise)) + ', statement closing ' + (rs.closingBalancePaise === null ? 'not available' : utils.formatINR(rs.closingBalancePaise)) + ', difference ' + (rs.differencePaise === null ? 'not available' : utils.formatINR(rs.differencePaise, { signed: true })) + '.', 7.6, PDF.ink2, 'normal', 0, 0.8);
      (rs.notes || []).forEach(function (n) { drawWrapped('   ' + n, 7.2, PDF.muted, 'normal', 2, 0.5); });
      (rs.chainBreaks || []).slice(0, 12).forEach(function (b) {
        drawWrapped('   Running-balance break at ' + utils.formatDate(b.date) + ' · ' + b.description + ' — expected ' + utils.formatINR(b.expectedBalancePaise) + ', statement shows ' + utils.formatINR(b.actualBalancePaise) + ' (difference ' + utils.formatINR(b.differencePaise, { signed: true }) + ').', 7.2, PDF.warning, 'normal', 2, 0.5);
      });
      if ((rs.chainBreaks || []).length > 12) drawWrapped('   …and ' + (rs.chainBreaks.length - 12) + ' more running-balance break(s).', 7.2, PDF.muted, 'normal', 2, 0.5);
    });
    y += 2;

    /* ---------- 8. Complete Transaction History ---------- */
    addPage();
    sectionTitle(8, 'Complete Transaction History', 'Every extracted transaction for ' + monthText + ', sorted by date. Original narrations and amounts are shown exactly as imported; balances are blank when the statement did not provide them.');
    var allTxns = sortTxns(summary.transactions);
    var txRows = allTxns.map(function (t) {
      return [utils.formatDate(t.date), t.description, t.debitPaise > 0 ? utils.formatINR(t.debitPaise) : '', t.creditPaise > 0 ? utils.formatINR(t.creditPaise) : '', categoryName(t, state), t.balancePaise === null || t.balancePaise === undefined ? '—' : utils.formatINR(t.balancePaise), t.reference || '—'];
    });
    var suspectIndex = {};
    allTxns.forEach(function (t, i) { if (t.duplicateSuspect) suspectIndex[i] = true; });
    table({
      head: [['Date', 'Description', 'Debit', 'Credit', 'Category', 'Balance', 'Ref / UTR']],
      body: txRows,
      columnStyles: {
        0: { cellWidth: 21, textColor: PDF.muted }, 1: { cellWidth: 116, textColor: PDF.ink }, 2: { cellWidth: 24, halign: 'right', textColor: PDF.negative },
        3: { cellWidth: 24, halign: 'right', textColor: PDF.positive }, 4: { cellWidth: 36 }, 5: { cellWidth: 26, halign: 'right' }, 6: { cellWidth: 26, textColor: PDF.muted }
      },
      styles: { fontSize: 7.05, cellPadding: 1.55, lineColor: PDF.border, lineWidth: 0.1 },
      headStyles: { fontSize: 7.1, cellPadding: 1.9 },
      showHead: 'everyPage',
      didParseCell: function (data) {
        if (data.section === 'body' && suspectIndex[data.row.index] && data.column.index !== 2 && data.column.index !== 3) {
          data.cell.styles.fillColor = PDF.warningBg;
        }
      }
    });
    drawWrapped('End of report · ' + allTxns.length + ' transactions · ' + summary.statementCount + ' statement' + (summary.statementCount === 1 ? '' : 's') + ' · Amounts in Indian Rupees (₹).' + (summary.isSample ? ' Sample data.' : ''), 7.2, PDF.muted, 'normal', 0, 0);

    /* ---------- Footers on every page ---------- */
    var pageCount = doc.getNumberOfPages();
    for (var p = 1; p <= pageCount; p++) {
      doc.setPage(p);
      if (p > 1) {
        doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.25);
        doc.line(M, 13.2, pageW - M, 13.2);
        setFont(doc, 'semibold', 7.2, PDF.ink);
        doc.text('FinLens · Monthly Financial Report', M, 10);
        setFont(doc, 'normal', 7.2, PDF.muted);
        doc.text(monthText + sampleSuffix, pageW - M, 10, { align: 'right' });
      }
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.25);
      doc.line(M, pageH - 11.5, pageW - M, pageH - 11.5);
      setFont(doc, 'normal', 6.8, PDF.muted);
      doc.text('FinLens v' + REPORT_VERSION + ' · ' + monthText + sampleSuffix + ' · Generated locally from imported statement data', M, pageH - 7);
      doc.text('Page ' + p + ' of ' + pageCount, pageW - M, pageH - 7, { align: 'right' });
    }

    var bytes;
    try { bytes = doc.output('arraybuffer'); } catch (e) { return err('pdf_render_failed', 'The PDF could not be rendered: ' + (e && e.message || e), { summary: summary }); }
    return { ok: true, bytes: bytes, filename: reportFilename(monthKey, 'pdf'), pageCount: pageCount, summary: summary, generatedAt: generatedAt };
  }

  function combinedStatusLabel(status) {
    return status === 'reconciled' ? 'Reconciled' : status === 'mismatch' ? 'Mismatch' : 'Unavailable';
  }

  function buildCombinedPdfReport(options) {
    var opts = options || {};
    var state = opts.state;
    var rawKeys = typeof opts.monthKeys === 'string' ? [opts.monthKeys] : (Array.isArray(opts.monthKeys) ? opts.monthKeys : []);
    if (!rawKeys.length) return err('no_data', 'Select at least one month to export a combined PDF report.');
    var seen = {};
    for (var ki = 0; ki < rawKeys.length; ki++) {
      var rawKey = rawKeys[ki];
      if (typeof rawKey !== 'string' || !rawKey) return err('no_data', 'The selected months are not valid.');
      if (seen[rawKey]) return err('no_data', 'The selected months contain duplicate entries.');
      seen[rawKey] = true;
    }
    var available = {};
    calculations.getAvailableMonths(state).forEach(function (m) { available[m.monthKey] = true; });
    for (var vi = 0; vi < rawKeys.length; vi++) {
      if (!available[rawKeys[vi]]) {
        var badKey = rawKeys[vi];
        return err('no_data', 'There is no imported statement for ' + (utils.isValidMonthKey(badKey) ? utils.monthLabel(badKey) : badKey) + '.');
      }
    }
    var keys = rawKeys.slice().sort();
    var monthSummaries = keys.map(function (mk) { return calculations.summarizeMonth(state, mk); });
    for (var si = 0; si < monthSummaries.length; si++) {
      if (!monthSummaries[si].hasData) return err('no_data', 'There is no imported statement for ' + utils.monthLabel(monthSummaries[si].monthKey) + '.');
    }
    var summary = calculations.summarizeSelection(state, keys);
    if (!summary.hasData) return err('no_data', 'There are no transactions to export for the selected months.');
    var totalPending = 0;
    monthSummaries.forEach(function (s) { if (s.pendingCount > 0) totalPending += s.pendingCount; });
    if (totalPending > 0) {
      return err('unresolved_clarifications', 'Resolve ' + totalPending + ' pending ' + (totalPending === 1 ? 'clarification' : 'clarifications') + ' before generating the final PDF report.', { pendingCount: totalPending, summary: summary, monthKeys: keys });
    }

    var jsPDFLib = opts.jsPDF || (typeof globalThis !== 'undefined' && globalThis.jspdf && globalThis.jspdf.jsPDF);
    var JSPDFClass = jsPDFLib && jsPDFLib.jsPDF ? jsPDFLib.jsPDF : jsPDFLib;
    if (typeof JSPDFClass !== 'function') return err('pdf_engine_unavailable', 'The PDF generator is not loaded.', { summary: summary });
    var fonts = opts.fonts || (typeof globalThis !== 'undefined' && globalThis.FinLensFonts);
    if (!fonts || !fonts.regular) return err('pdf_fonts_unavailable', 'The embedded INR font is not loaded, so the PDF report cannot be generated.', { summary: summary });

    var doc = new JSPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    if (!registerFonts(doc, fonts)) return err('pdf_fonts_unavailable', 'The embedded INR font could not be registered.', { summary: summary });
    var runTable = autoTableRunner(doc, opts.autoTable);
    if (!runTable) return err('pdf_engine_unavailable', 'The PDF table plugin is not loaded.', { summary: summary });

    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var M = 12, usable = pageW - M * 2, bottomLimit = pageH - 16;
    var generatedAt = opts.generatedAt || new Date().toISOString();
    var rangeText = monthSelectionLabel(keys);
    var rangeSimple = keys.length === 1 ? utils.monthLabel(keys[0]) : utils.monthLabel(keys[0]) + ' – ' + utils.monthLabel(keys[keys.length - 1]);
    var monthCountText = keys.length + ' month' + (keys.length === 1 ? '' : 's');
    var periodText = (summary.periodFrom ? utils.formatDate(summary.periodFrom) : '—') + ' – ' + (summary.periodTo ? utils.formatDate(summary.periodTo) : '—');
    var sampleSuffix = summary.isSample ? ' · SAMPLE DATA' : '';
    var y = 16;

    doc.setProperties({ title: 'FinLens Combined Financial Report — ' + rangeText, author: 'FinLens', subject: 'Combined bank statement analysis' + (summary.isSample ? ' (sample data)' : ''), creator: 'FinLens ' + REPORT_VERSION });

    function addPage() { doc.addPage('a4', 'landscape'); y = 19; }
    function ensure(needed) { if (y + needed > bottomLimit) { addPage(); return true; } return false; }

    function sectionTitle(num, title, subtitle) {
      ensure(subtitle ? 20 : 16);
      doc.setFillColor(PDF.primary[0], PDF.primary[1], PDF.primary[2]);
      doc.roundedRect(M, y - 4.6, 7.2, 7.2, 1.8, 1.8, 'F');
      setFont(doc, 'semibold', 8, PDF.white);
      doc.text(String(num), M + 3.6, y + 0.3, { align: 'center' });
      setFont(doc, 'heavy', 12.5, PDF.ink);
      doc.text(title, M + 10.5, y + 1);
      y += 5.2;
      if (subtitle) {
        setFont(doc, 'normal', 8, PDF.muted);
        var lines = doc.splitTextToSize(subtitle, usable);
        lines.forEach(function (line) { if (y > bottomLimit) addPage(); doc.text(line, M + 10.5, y + 1.3); y += 3.8; });
        y += 1.6;
      } else {
        y += 3.6;
      }
    }

    function drawWrapped(text, size, color, style, indent, gap) {
      setFont(doc, style || 'normal', size || 8, color || PDF.muted);
      var lines = doc.splitTextToSize(String(text), usable - (indent || 0));
      lines.forEach(function (line) {
        if (y + 4 > bottomLimit) addPage();
        doc.text(line, M + (indent || 0), y);
        y += 3.8;
      });
      y += gap === undefined ? 1.4 : gap;
    }

    function table(options) {
      var base = {
        margin: { left: M, right: M, top: 16, bottom: 16 },
        theme: 'grid',
        styles: { font: 'Poppins', fontStyle: 'normal', fontSize: 7.6, cellPadding: 2, overflow: 'linebreak', textColor: PDF.ink2, lineColor: PDF.border, lineWidth: 0.12, valign: 'middle' },
        headStyles: { font: 'Poppins', fontStyle: 'bold', fillColor: PDF.primary, textColor: PDF.white, fontSize: 7.4, cellPadding: 2.2, lineColor: PDF.primary, lineWidth: 0.12 },
        alternateRowStyles: { fillColor: [252, 253, 255] },
        footStyles: { font: 'Poppins', fontStyle: 'bold', fillColor: [241, 245, 249], textColor: PDF.ink, fontSize: 7.8, lineColor: PDF.border, lineWidth: 0.12 }
      };
      var merged = Object.assign({}, base, options);
      merged.styles = Object.assign({}, base.styles, options.styles || {});
      merged.headStyles = Object.assign({}, base.headStyles, options.headStyles || {});
      merged.alternateRowStyles = Object.assign({}, base.alternateRowStyles, options.alternateRowStyles || {});
      merged.footStyles = Object.assign({}, base.footStyles, options.footStyles || {});
      merged.margin = Object.assign({}, base.margin, options.margin || {});
      merged.startY = y;
      runTable(merged);
      var finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : y;
      y = finalY + 6;
    }

    function emptyBox(text) {
      ensure(12);
      doc.setFillColor(PDF.surface[0], PDF.surface[1], PDF.surface[2]);
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]);
      doc.roundedRect(M, y - 2, usable, 10, 2, 2, 'FD');
      setFont(doc, 'normal', 8.2, PDF.muted);
      doc.text(text, M + 4, y + 4.2);
      y += 14;
    }

    /* ---------- Cover header ---------- */
    doc.setFillColor(PDF.primary[0], PDF.primary[1], PDF.primary[2]);
    doc.roundedRect(M, 10, 8, 8, 2.2, 2.2, 'F');
    setFont(doc, 'heavy', 9, PDF.white);
    doc.text('F', M + 4, 15.5, { align: 'center' });
    setFont(doc, 'heavy', 12, PDF.ink);
    doc.text('FinLens', M + 11, 15.7);
    setFont(doc, 'semibold', 7.2, PDF.muted);
    doc.text('PERSONAL FINANCE & BANK STATEMENT ANALYZER', pageW - M, 15.2, { align: 'right' });
    doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]);
    doc.setLineWidth(0.3);
    doc.line(M, 21, pageW - M, 21);

    y = 31;
    setFont(doc, 'heavy', 21, PDF.ink);
    doc.text('Combined Financial Report', M, y);
    y += 6.5;
    setFont(doc, 'normal', 9.5, PDF.muted);
    doc.text(rangeSimple + '  ·  ' + monthCountText + '  ·  Statement period ' + periodText + '  ·  Generated ' + utils.formatDateTime(generatedAt), M, y);
    y += 5.5;
    if (summary.isSample) {
      doc.setFillColor(PDF.warningBg[0], PDF.warningBg[1], PDF.warningBg[2]);
      doc.setDrawColor(245, 200, 120);
      doc.roundedRect(M, y - 1, 151, 6.4, 1.8, 1.8, 'FD');
      setFont(doc, 'semibold', 7.4, PDF.warning);
      doc.text('SAMPLE DATA — demo statements, not a real bank statement.', M + 3, y + 3.1);
      y += 9;
    } else {
      y += 1;
    }

    // Status strip
    var status1, color1, bg1, text1;
    if (summary.reconStatus === 'reconciled') { status1 = 'RECONCILED'; color1 = PDF.positive; bg1 = PDF.positiveBg; text1 = 'Combined equation matches statement closing.'; }
    else if (summary.reconStatus === 'mismatch') { status1 = 'MISMATCH'; color1 = PDF.negative; bg1 = PDF.negativeBg; text1 = 'Difference ' + utils.formatINR(summary.differencePaise, { signed: true }) + ' vs closing.'; }
    else { status1 = 'RECONCILIATION UNAVAILABLE'; color1 = PDF.warning; bg1 = PDF.warningBg; text1 = 'Balance missing — see section 5.'; }
    var cardW = (usable - 4) / 2;
    doc.setFillColor(bg1[0], bg1[1], bg1[2]); doc.setDrawColor(color1[0], color1[1], color1[2]); doc.setLineWidth(0.18);
    doc.roundedRect(M, y, cardW, 13, 2.2, 2.2, 'FD');
    setFont(doc, 'semibold', 7.2, color1); doc.text('BALANCE RECONCILIATION', M + 4, y + 4.6);
    setFont(doc, 'heavy', 11, color1); doc.text(status1, M + 4, y + 10);
    setFont(doc, 'normal', 7, PDF.ink2); doc.text(doc.splitTextToSize(text1, cardW - 62)[0] || '', M + 62, y + 8.5);
    var x2 = M + cardW + 4;
    doc.setFillColor(PDF.positiveBg[0], PDF.positiveBg[1], PDF.positiveBg[2]); doc.setDrawColor(PDF.positive[0], PDF.positive[1], PDF.positive[2]);
    doc.roundedRect(x2, y, cardW, 13, 2.2, 2.2, 'FD');
    setFont(doc, 'semibold', 7.2, PDF.positive); doc.text('CLARIFICATIONS', x2 + 4, y + 4.6);
    setFont(doc, 'heavy', 11, PDF.positive); doc.text('ALL RESOLVED', x2 + 4, y + 10);
    setFont(doc, 'normal', 7, PDF.ink2); doc.text(summary.txnCount + ' transactions reviewed · ' + summary.statementCount + ' statement' + (summary.statementCount === 1 ? '' : 's') + ' across ' + monthCountText, x2 + 66, y + 8.5);
    y += 20;

    /* ---------- 1. Combined Financial Overview ---------- */
    sectionTitle(1, 'Combined Financial Overview', 'Additive totals across ' + rangeText + '. Every figure comes from the imported statement values; internal transfers are excluded from income and expenses.');
    var metrics = [
      ['Opening Balance', summary.openingBalancePaise === null ? 'Not available' : utils.formatINR(summary.openingBalancePaise), 'neutral'],
      ['Total Credits', utils.formatINR(summary.totalCreditsPaise), 'positive'],
      ['Total Debits', utils.formatINR(summary.totalDebitsPaise), 'negative'],
      ['Total Income', utils.formatINR(summary.totalIncomePaise), 'positive'],
      ['Total Refunds', utils.formatINR(summary.totalRefundsPaise), 'positive'],
      ['Total Expenses', utils.formatINR(summary.totalExpensesPaise), 'negative'],
      ['Closing Balance', summary.closingBalancePaise === null ? 'Not available' : utils.formatINR(summary.closingBalancePaise), 'neutral'],
      ['Net Cash Flow', utils.formatINR(summary.netCashFlowPaise, { signed: true }), summary.netCashFlowPaise >= 0 ? 'positive' : 'negative']
    ];
    var mw = (usable - 3 * 4) / 4, mh = 17;
    metrics.forEach(function (m, i) {
      var col = i % 4, row = Math.floor(i / 4);
      var x = M + col * (mw + 4), my = y + row * (mh + 3.5);
      doc.setFillColor(PDF.surface[0], PDF.surface[1], PDF.surface[2]);
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.15);
      doc.roundedRect(x, my, mw, mh, 2.4, 2.4, 'FD');
      setFont(doc, 'normal', 7.2, PDF.muted); doc.text(m[0], x + 4, my + 5.2);
      var c = m[2] === 'positive' ? PDF.positive : m[2] === 'negative' ? PDF.negative : PDF.ink;
      setFont(doc, 'heavy', m[1].length > 16 ? 10 : 12.2, c);
      doc.text(m[1], x + 4, my + 12.6);
    });
    y += 2 * mh + 3.5 + 6;
    drawWrapped('Combined totals add up the selected months without mixing statement balances. Total Credits ≠ Income: credits also include refunds, reimbursements, personal transfers received, internal transfers and pending credits. Total Debits ≠ Expenses: debits also include transfers between your own accounts. Rent and Tiffin are included once in Total Expenses. Combined net spending after refunds and reimbursements: ' + utils.formatINR(summary.netSpendingPaise, { signed: true }) + '.', 7.4, PDF.muted, 'normal', 0, 1.5);
    y += 2.5;

    /* ---------- 2. Month-by-Month Summary ---------- */
    ensure(44);
    sectionTitle(2, 'Month-by-Month Summary', 'Each row is one selected month; the combined row adds the selected months. Opening and closing balances come from each statement.');
    var mAmtW = (usable - 30 - 26) / 8;
    var mColStyles = { 0: { cellWidth: 30, fontStyle: 'bold', textColor: PDF.ink }, 9: { cellWidth: 26, fontStyle: 'bold' } };
    for (var mc = 1; mc <= 8; mc++) mColStyles[mc] = { cellWidth: mAmtW, halign: 'right' };
    var monthTableRows = monthSummaries.map(function (s) {
      return [
        utils.monthLabel(s.monthKey),
        s.openingBalancePaise === null || s.openingBalancePaise === undefined ? '—' : utils.formatINR(s.openingBalancePaise),
        utils.formatINR(s.totalCreditsPaise),
        utils.formatINR(s.totalDebitsPaise),
        utils.formatINR(s.totalIncomePaise),
        utils.formatINR(s.totalRefundsPaise),
        utils.formatINR(s.totalExpensesPaise),
        utils.formatINR(s.netCashFlowPaise, { signed: true }),
        s.closingBalancePaise === null || s.closingBalancePaise === undefined ? '—' : utils.formatINR(s.closingBalancePaise),
        combinedStatusLabel(s.reconStatus)
      ];
    });
    var combinedSummaryRow = [
      'Combined Total',
      summary.openingBalancePaise === null ? '—' : utils.formatINR(summary.openingBalancePaise),
      utils.formatINR(summary.totalCreditsPaise),
      utils.formatINR(summary.totalDebitsPaise),
      utils.formatINR(summary.totalIncomePaise),
      utils.formatINR(summary.totalRefundsPaise),
      utils.formatINR(summary.totalExpensesPaise),
      utils.formatINR(summary.netCashFlowPaise, { signed: true }),
      summary.closingBalancePaise === null ? '—' : utils.formatINR(summary.closingBalancePaise),
      combinedStatusLabel(summary.reconStatus)
    ];
    table({
      head: [['Month', 'Opening', 'Credits', 'Debits', 'Income', 'Refunds', 'Expenses', 'Net Cash Flow', 'Closing', 'Status']],
      body: monthTableRows,
      foot: [combinedSummaryRow],
      columnStyles: mColStyles,
      styles: { fontSize: 6.9, cellPadding: 1.7 },
      headStyles: { fontSize: 6.9, cellPadding: 1.9 },
      showHead: 'everyPage',
      didParseCell: function (data) {
        if (data.section !== 'body' || data.column.index !== 9) return;
        var status = String(data.row.raw[9] || '');
        if (status === 'Reconciled') { data.cell.styles.textColor = PDF.positive; data.cell.styles.fillColor = PDF.positiveBg; }
        else if (status === 'Mismatch') { data.cell.styles.textColor = PDF.negative; data.cell.styles.fillColor = PDF.negativeBg; }
        else { data.cell.styles.textColor = PDF.warning; data.cell.styles.fillColor = PDF.warningBg; }
      }
    });

    /* ---------- 3. Spending by Category (combined) ---------- */
    ensure(48);
    sectionTitle(3, 'Spending by Category (Combined)', 'Expense categories across ' + rangeSimple + ', with one column per selected month and a combined total.');
    var trends = calculations.computeMonthlyTrends(state, keys);
    if (trends.categories.length) {
      var catFirstW = 58, catMonthW = Math.max(18, (usable - catFirstW - 34) / keys.length);
      var catTotalW = usable - catFirstW - catMonthW * keys.length;
      var catHead = ['Category'].concat(trends.months.map(function (m) { return m.shortLabel; })).concat(['Total']);
      var catStyles = { 0: { cellWidth: catFirstW, fontStyle: 'bold', textColor: PDF.ink } };
      for (var cc = 1; cc <= keys.length; cc++) catStyles[cc] = { cellWidth: catMonthW, halign: 'right' };
      catStyles[keys.length + 1] = { cellWidth: catTotalW, halign: 'right', fontStyle: 'bold', textColor: PDF.ink };
      var catBody = trends.categories.map(function (c) {
        return [c.name].concat(keys.map(function (mk) { return utils.formatINR(c.totals[mk] || 0); })).concat([utils.formatINR(c.totalPaise)]);
      });
      var catFoot = ['Total Expenses'].concat(keys.map(function (mk, idx) { return utils.formatINR(monthSummaries[idx].totalExpensesPaise); })).concat([utils.formatINR(summary.totalExpensesPaise)]);
      table({
        head: [catHead],
        body: catBody,
        foot: [catFoot],
        columnStyles: catStyles,
        styles: { fontSize: 6.9, cellPadding: 1.7 },
        headStyles: { fontSize: 6.9, cellPadding: 1.9 },
        showHead: 'everyPage'
      });
    } else emptyBox('No categorized spending was recorded in the selected months.');

    /* ---------- 4. Rent, Tiffin & Income / Refunds ---------- */
    ensure(60);
    sectionTitle(4, 'Rent, Tiffin & Income / Refunds', 'Combined rent, tiffin, income and credit summary across ' + rangeSimple + '. Rent and Tiffin are included once in Total Expenses.');
    var rtRows = [
      ['Rent', String(summary.rent.count), utils.formatINR(summary.rentPaise)],
      ['Tiffin', String(summary.tiffin.count), utils.formatINR(summary.tiffinPaise)]
    ];
    summary.income.incomeRows.forEach(function (r) {
      if (r.count > 0) rtRows.push([r.name, String(r.count), utils.formatINR(r.totalPaise)]);
    });
    rtRows.push(['Total Income', String(summary.income.incomeTxns.length), utils.formatINR(summary.totalIncomePaise)]);
    rtRows.push(['Refunds', String(summary.income.refunds.count), utils.formatINR(summary.totalRefundsPaise)]);
    rtRows.push(['Reimbursements', String(summary.income.reimbursements.count), utils.formatINR(summary.totalReimbursementsPaise)]);
    rtRows.push(['Personal Transfers Received', String(summary.income.personalReceived.count), utils.formatINR(summary.totalPersonalReceivedPaise)]);
    var creditCount = summary.transactions.filter(function (t) { return t.creditPaise > 0; }).length;
    rtRows.push(['Total Credits', String(creditCount), utils.formatINR(summary.totalCreditsPaise)]);
    table({
      head: [['Category', 'Transactions', 'Amount']],
      body: rtRows,
      columnStyles: { 0: { cellWidth: 170 }, 1: { cellWidth: 38, halign: 'right' }, 2: { cellWidth: 65, halign: 'right', fontStyle: 'bold', textColor: PDF.ink } },
      styles: { fontSize: 8 },
      didParseCell: function (data) {
        if (data.section !== 'body') return;
        var label = String(data.row.raw[0] || '');
        if (label === 'Total Credits') {
          data.cell.styles.fillColor = [241, 245, 249]; data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = PDF.ink;
        } else if (label === 'Total Income') {
          data.cell.styles.fillColor = PDF.positiveBg; data.cell.styles.fontStyle = 'bold'; data.cell.styles.textColor = PDF.positive;
        }
      }
    });

    /* ---------- 5. Balance Reconciliation (combined) ---------- */
    ensure(92);
    sectionTitle(5, 'Balance Reconciliation', 'Opening Balance + Total Credits − Total Debits = Calculated Closing Balance across the selected statements. It is compared with the closing balances in your statements and never adjusted to force a match.');
    ensure(36);
    var recStatusText = summary.reconStatus === 'reconciled' ? 'Reconciled' : summary.reconStatus === 'mismatch' ? 'Mismatch — review required' : 'Full reconciliation unavailable';
    var recRows = [
      ['Opening Balance', summary.openingBalancePaise === null ? 'Not available' : utils.formatINR(summary.openingBalancePaise)],
      ['Total Credits (+)', utils.formatINR(summary.totalCreditsPaise)],
      ['Total Debits (−)', utils.formatINR(summary.totalDebitsPaise)],
      ['Calculated Closing Balance', summary.computedClosingPaise === null ? 'Not available (opening balance missing)' : utils.formatINR(summary.computedClosingPaise)],
      ['Closing Balance in Statement', summary.closingBalancePaise === null ? 'Not available' : utils.formatINR(summary.closingBalancePaise)],
      ['Difference (Calculated − Statement)', summary.differencePaise === null ? 'Not available' : utils.formatINR(summary.differencePaise, { signed: true })],
      ['Reconciliation Status', recStatusText]
    ];
    if (summary.reconStatus === 'unavailable') {
      recRows.push(['Cannot fully reconcile because', (summary.reconciliation.missing || []).map(function (m) { return m === 'opening' ? 'opening balance' : 'closing balance'; }).join(' and ') + ' unavailable']);
    }
    table({
      head: [['Reconciliation check', 'Value']],
      body: recRows,
      columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold', textColor: PDF.ink }, 1: { cellWidth: 123, halign: 'right' } },
      styles: { fontSize: 8.2 },
      didParseCell: function (data) {
        if (data.section === 'body' && data.row.index === recRows.length - 1) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = summary.reconStatus === 'reconciled' ? PDF.positive : summary.reconStatus === 'mismatch' ? PDF.negative : PDF.warning;
          data.cell.styles.fillColor = summary.reconStatus === 'reconciled' ? PDF.positiveBg : summary.reconStatus === 'mismatch' ? PDF.negativeBg : PDF.warningBg;
        }
      }
    });
    (summary.reconciliation.statements || []).forEach(function (rs) {
      drawWrapped('• ' + (rs.fileName || 'Statement') + ': ' + rs.status.toUpperCase() + ' — opening ' + (rs.openingBalancePaise === null ? 'not available' : utils.formatINR(rs.openingBalancePaise)) + ', credits ' + utils.formatINR(rs.totalCreditsPaise) + ', debits ' + utils.formatINR(rs.totalDebitsPaise) + ', calculated closing ' + (rs.computedClosingPaise === null ? 'not available' : utils.formatINR(rs.computedClosingPaise)) + ', statement closing ' + (rs.closingBalancePaise === null ? 'not available' : utils.formatINR(rs.closingBalancePaise)) + ', difference ' + (rs.differencePaise === null ? 'not available' : utils.formatINR(rs.differencePaise, { signed: true })) + '.', 7.6, PDF.ink2, 'normal', 0, 0.8);
      (rs.notes || []).forEach(function (n) { drawWrapped('   ' + n, 7.2, PDF.muted, 'normal', 2, 0.5); });
      (rs.chainBreaks || []).slice(0, 12).forEach(function (b) {
        drawWrapped('   Running-balance break at ' + utils.formatDate(b.date) + ' · ' + b.description + ' — expected ' + utils.formatINR(b.expectedBalancePaise) + ', statement shows ' + utils.formatINR(b.actualBalancePaise) + ' (difference ' + utils.formatINR(b.differencePaise, { signed: true }) + ').', 7.2, PDF.warning, 'normal', 2, 0.5);
      });
      if ((rs.chainBreaks || []).length > 12) drawWrapped('   …and ' + (rs.chainBreaks.length - 12) + ' more running-balance break(s).', 7.2, PDF.muted, 'normal', 2, 0.5);
    });
    y += 2;

    /* ---------- 6. Complete Combined Transaction History ---------- */
    addPage();
    sectionTitle(6, 'Complete Combined Transaction History', 'Every transaction across ' + rangeSimple + ' (' + monthCountText + '), sorted chronologically. Original narrations and amounts are shown exactly as imported; balances are blank when the statement did not provide them.');
    var allTxns = sortTxns(summary.transactions);
    var stmtById = {};
    summary.statements.forEach(function (st) { stmtById[st.id] = st; });
    var txRows = allTxns.map(function (t) {
      var st = stmtById[t.statementId];
      var mk = (st && st.meta && st.meta.reportMonth) || t.monthKey || '';
      var monthShort = mk ? (utils.isValidMonthKey(mk) ? utils.monthLabel(mk, true) : String(mk)) : '—';
      return [monthShort, utils.formatDate(t.date), t.description, t.debitPaise > 0 ? utils.formatINR(t.debitPaise) : '', t.creditPaise > 0 ? utils.formatINR(t.creditPaise) : '', categoryName(t, state), t.balancePaise === null || t.balancePaise === undefined ? '—' : utils.formatINR(t.balancePaise), t.reference || '—'];
    });
    var suspectIndex = {};
    allTxns.forEach(function (t, i) { if (t.duplicateSuspect) suspectIndex[i] = true; });
    table({
      head: [['Month', 'Date', 'Description', 'Debit', 'Credit', 'Category', 'Balance', 'Ref / UTR']],
      body: txRows,
      columnStyles: {
        0: { cellWidth: 19, textColor: PDF.muted }, 1: { cellWidth: 19, textColor: PDF.muted }, 2: { cellWidth: 106, textColor: PDF.ink },
        3: { cellWidth: 23, halign: 'right', textColor: PDF.negative }, 4: { cellWidth: 23, halign: 'right', textColor: PDF.positive },
        5: { cellWidth: 33 }, 6: { cellWidth: 25, halign: 'right' }, 7: { cellWidth: 25, textColor: PDF.muted }
      },
      styles: { fontSize: 6.85, cellPadding: 1.4, lineColor: PDF.border, lineWidth: 0.1 },
      headStyles: { fontSize: 6.9, cellPadding: 1.8 },
      showHead: 'everyPage',
      didParseCell: function (data) {
        if (data.section === 'body' && suspectIndex[data.row.index] && data.column.index !== 3 && data.column.index !== 4) {
          data.cell.styles.fillColor = PDF.warningBg;
        }
      }
    });
    drawWrapped('End of report · ' + allTxns.length + ' transactions · ' + summary.statementCount + ' statement' + (summary.statementCount === 1 ? '' : 's') + ' · ' + monthCountText + ' · Amounts in Indian Rupees (₹).' + (summary.isSample ? ' Sample data.' : ''), 7.2, PDF.muted, 'normal', 0, 0);

    /* ---------- Footers on every page ---------- */
    var pageCount = doc.getNumberOfPages();
    for (var p = 1; p <= pageCount; p++) {
      doc.setPage(p);
      if (p > 1) {
        doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.25);
        doc.line(M, 13.2, pageW - M, 13.2);
        setFont(doc, 'semibold', 7.2, PDF.ink);
        doc.text('FinLens · Combined Financial Report', M, 10);
        setFont(doc, 'normal', 7.2, PDF.muted);
        doc.text(rangeSimple + sampleSuffix, pageW - M, 10, { align: 'right' });
      }
      doc.setDrawColor(PDF.border[0], PDF.border[1], PDF.border[2]); doc.setLineWidth(0.25);
      doc.line(M, pageH - 11.5, pageW - M, pageH - 11.5);
      setFont(doc, 'normal', 6.8, PDF.muted);
      doc.text('FinLens · Combined Financial Report · ' + rangeText + ' · Page ' + p + ' of ' + pageCount, M, pageH - 7);
    }

    var bytes;
    try { bytes = doc.output('arraybuffer'); } catch (e) { return err('pdf_render_failed', 'The PDF could not be rendered: ' + (e && e.message || e), { summary: summary }); }
    return { ok: true, bytes: bytes, filename: reportFilename(keys, 'pdf'), pageCount: pageCount, summary: summary, monthKeys: keys, generatedAt: generatedAt };
  }

  /* ------------------------------ browser download wrappers ------------------------------ */

  function triggerDownload(blob, filename) {
    if (typeof document === 'undefined') return;
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () { try { document.body.removeChild(a); } catch (e) {} URL.revokeObjectURL(url); }, 1500);
  }

  function downloadCsv(state, monthSelection) {
    var res = buildTransactionsCsv(state, monthSelection, { bom: true });
    if (!res.ok) return res;
    triggerDownload(new Blob([res.csv], { type: 'text/csv;charset=utf-8' }), res.filename);
    return { ok: true, filename: res.filename, rowCount: res.rowCount };
  }

  function downloadExcel(state, monthSelection) {
    var XLSX = (typeof globalThis !== 'undefined' && globalThis.XLSX) || null;
    var res = buildTransactionsWorkbook(state, monthSelection, XLSX, {});
    if (!res.ok) return res;
    var out = XLSX.write(res.workbook, { bookType: 'xlsx', type: 'array' });
    triggerDownload(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), res.filename);
    return { ok: true, filename: res.filename, rowCount: res.rowCount };
  }

  function downloadPdf(state, monthKey) {
    var jsPDFLib = (typeof globalThis !== 'undefined' && globalThis.jspdf) || null;
    var fonts = (typeof globalThis !== 'undefined' && globalThis.FinLensFonts) || null;
    var res = buildPdfReport({ state: state, monthKey: monthKey, jsPDF: jsPDFLib, fonts: fonts, autoTable: null, generatedAt: new Date().toISOString() });
    if (!res.ok) return res;
    triggerDownload(new Blob([res.bytes], { type: 'application/pdf' }), res.filename);
    return { ok: true, filename: res.filename, pageCount: res.pageCount };
  }

  return {
    REPORT_VERSION: REPORT_VERSION,
    reportFilename: reportFilename, txFilename: txFilename, sourceLabel: sourceLabel, categoryName: categoryName,
    buildTransactionRows: buildTransactionRows, buildTransactionsCsv: buildTransactionsCsv,
    buildTransactionsWorkbook: buildTransactionsWorkbook, buildPdfReport: buildPdfReport,
    buildCombinedPdfReport: buildCombinedPdfReport,
    downloadCsv: downloadCsv, downloadExcel: downloadExcel, downloadPdf: downloadPdf, triggerDownload: triggerDownload
  };
});
