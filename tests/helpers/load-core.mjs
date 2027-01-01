import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function quiet(fn) {
  const origLog = console.log, origWarn = console.warn;
  console.log = function () {};
  console.warn = function () {};
  try {
    return fn();
  } finally {
    console.log = origLog;
    console.warn = origWarn;
  }
}

export async function quietAsync(fn) {
  const origLog = console.log, origWarn = console.warn;
  console.log = function () {};
  console.warn = function () {};
  try {
    return await fn();
  } finally {
    console.log = origLog;
    console.warn = origWarn;
  }
}

const pdfjs = quiet(function () { return require('pdfjs-dist/legacy/build/pdf.js'); });
const XLSX = require('xlsx');
const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable');
require('../../js/vendor/fonts/poppins-embed.js');
const fonts = globalThis.FinLensFonts;

const utils = require('../../js/utils.js');
const tabular = require('../../js/parser/tabular.js');
const csvParser = require('../../js/parser/csvParser.js');
const excelParser = require('../../js/parser/excelParser.js');
const pdfParser = require('../../js/parser/pdfParser.js');
const parser = require('../../js/parser/index.js');
const rules = require('../../js/categorization/rules.js');
const categoryEngine = require('../../js/categorization/categoryEngine.js');
const reconciliation = require('../../js/finance/reconciliation.js');
const calculations = require('../../js/finance/calculations.js');
const duplicates = require('../../js/finance/duplicates.js');
const storage = require('../../js/storage.js');
const exportsApi = require('../../js/exports.js');
const demo = require('../../js/demo.js');
const description = require('../../js/description.js');

export {
  repoRoot, pdfjs, XLSX, jsPDF, autoTable, fonts,
  utils, tabular, csvParser, excelParser, pdfParser, parser, rules, categoryEngine,
  reconciliation, calculations, duplicates, storage, exportsApi, demo, description
};
