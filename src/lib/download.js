import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { PDFDocument } from 'pdf-lib';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    try { document.body.removeChild(a); } catch (e) { /* noop */ }
    URL.revokeObjectURL(url);
  }, 1500);
}

function asSelection(monthSelection) {
  return Array.isArray(monthSelection) ? monthSelection.slice() : [monthSelection];
}

export function exportCsv(state, monthSelection) {
  const res = window.FinLens.exports.buildTransactionsCsv(state, asSelection(monthSelection), { bom: true });
  if (!res.ok) return res;
  triggerDownload(new Blob([res.csv], { type: 'text/csv;charset=utf-8' }), res.filename);
  return { ok: true, filename: res.filename, rowCount: res.rowCount };
}

export function exportExcel(state, monthSelection) {
  const res = window.FinLens.exports.buildTransactionsWorkbook(state, asSelection(monthSelection), XLSX, {});
  if (!res.ok) return res;
  const out = XLSX.write(res.workbook, { bookType: 'xlsx', type: 'array' });
  triggerDownload(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), res.filename);
  return { ok: true, filename: res.filename, rowCount: res.rowCount };
}

export function exportPdfForMonth(state, monthKey) {
  const res = window.FinLens.exports.buildPdfReport({
    state: state,
    monthKey: monthKey,
    jsPDF: { jsPDF },
    autoTable: autoTable,
    fonts: window.FinLensFonts,
    generatedAt: new Date().toISOString()
  });
  if (!res.ok) return res;
  triggerDownload(new Blob([res.bytes], { type: 'application/pdf' }), res.filename);
  return { ok: true, filename: res.filename, pageCount: res.pageCount };
}

export async function exportPdfForMonths(state, monthSelection) {
  const keys = Array.from(new Set(asSelection(monthSelection).filter((k) => typeof k === 'string' && k))).sort();
  if (!keys.length) return { ok: false, error: { code: 'no_data', message: 'Select at least one month to export a PDF report.' } };
  try {
    const merged = await PDFDocument.create();
    let pageCount = 0;
    for (const monthKey of keys) {
      const res = window.FinLens.exports.buildPdfReport({
        state,
        monthKey,
        jsPDF: { jsPDF },
        autoTable,
        fonts: window.FinLensFonts,
        generatedAt: new Date().toISOString()
      });
      if (!res.ok) return res;
      const src = await PDFDocument.load(res.bytes);
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((page) => merged.addPage(page));
      pageCount += pages.length;
    }
    const bytes = await merged.save();
    const filename = window.FinLens.exports.reportFilename(keys, 'pdf');
    triggerDownload(new Blob([bytes], { type: 'application/pdf' }), filename);
    return { ok: true, filename, pageCount, monthKeys: keys };
  } catch (e) {
    return { ok: false, error: { code: 'pdf_merge_failed', message: 'The PDF reports could not be combined: ' + (e && e.message || e) } };
  }
}

export function exportBackup(state) {
  const json = window.FinLens.storage.exportBackup(state);
  triggerDownload(new Blob([json], { type: 'application/json' }), 'FinLens_Backup_' + window.FinLens.utils.todayISO() + '.json');
}
