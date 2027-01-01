/* FinLens React E2E — deterministic fixture generator (CSV, XLSX, PDF, failing files).
 * Writes into tests/react-e2e/fixtures/ (git-ignored). Run via react-e2e.mjs or `node tests/react-e2e/fixtures.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

export const FIXTURE_DIR = path.join(__dirname, 'fixtures');

export const FIXTURE_NAMES = {
  csvJan: 'statement_jan_2026.csv',
  xlsxFeb: 'statement_feb_2026.xlsx',
  pdfMar: 'statement_mar_2026.pdf',
  pdfAprEncrypted: 'statement_apr_2026_encrypted.pdf',
  blankPdf: 'blank_scanned.pdf',
  malformedCsv: 'malformed_amount.csv',
  textCsv: 'random_text.csv'
};

export const TEST_PDF_PASSWORD = 'finlens-test-pass';
export const TEST_PDF_WRONG_PASSWORD = 'wrong-finlens-pass';

export const APR_PDF_META = {
  bank: 'HDFC Bank',
  account: '123456789012',
  periodFrom: '01/04/2026',
  periodTo: '30/04/2026',
  opening: '242100.00',
  closing: '303600.00'
};

export const APR_PDF_ROWS = [
  { date: '01/04/2026', desc: 'NEFT CR SALARY APR 2026 ACME CORP', debit: '', credit: '85000.00', balance: '327100.00', ref: 'UTR20260401001' },
  { date: '02/04/2026', desc: 'UPI/DR/540001/RENT/HOUSE OWNER/HDFC', debit: '18000.00', credit: '', balance: '309100.00', ref: '540001' },
  { date: '03/04/2026', desc: 'UPI/DR/540002/TIFFIN SERVICE/YESB', debit: '3000.00', credit: '', balance: '306100.00', ref: '540002' },
  { date: '05/04/2026', desc: 'UPI/DR/540003/BIGBASKET', debit: '2500.00', credit: '', balance: '303600.00', ref: '540003' }
];

export const JAN_CSV = [
  'HDFC Bank Statement',
  'Account Number: 123456789012',
  'Statement Period: 01/01/2026 to 31/01/2026',
  'Opening Balance: 50000.00',
  'Closing Balance: 115500.00',
  'Date,Narration,Debit,Credit,Balance,Reference',
  '01/01/2026,NEFT CR SALARY JAN 2026 ACME CORP,,85000.00,135000.00,UTR20260101001',
  '02/01/2026,UPI/DR/510001/RENT/HOUSE OWNER/HDFC,18000.00,,117000.00,510001',
  '03/01/2026,UPI/DR/510002/TIFFIN SERVICE/YESB,3000.00,,114000.00,510002',
  '05/01/2026,UPI/DR/510003/BLINKIT/YESB,2400.00,,111600.00,510003',
  '06/01/2026,UPI/DR/510004/SWIGGY/YESB,650.00,,110950.00,510004',
  '07/01/2026,UPI/DR/510005/UBER INDIA/YESB,300.00,,110650.00,510005',
  '09/01/2026,UPI/CR/510006/AMAZON REFUND,,850.00,111500.00,510006',
  '10/01/2026,UPI/DR/510007/RAHUL SHARMA/HDFC/PAYMENT,1200.00,,110300.00,510007',
  '12/01/2026,UPI/DR/510008/SELF TRANSFER TO OWN ACCOUNT,5000.00,,105300.00,510008',
  '15/01/2026,UPI/CR/510009/SELF TRANSFER FROM OWN ACCOUNT,,5000.00,110300.00,510009',
  '20/01/2026,NEFT CR FREELANCE PROJECT PAYMENT,,7000.00,117300.00,UTR20260120002',
  '25/01/2026,UPI/DR/510010/BIGBASKET,1800.00,,115500.00,510010',
  ''
].join('\r\n');

export const FEB_XLSX_ROWS = [
  ['Date', 'Narration', 'Debit', 'Credit', 'Balance', 'Reference'],
  ['2026-02-01', 'NEFT CR SALARY FEB 2026 ACME CORP', null, 85000, 200500, 'UTR20260201001'],
  ['2026-02-02', 'UPI/DR/520001/RENT/HOUSE OWNER/HDFC', 18000, null, 182500, '520001'],
  ['2026-02-03', 'UPI/DR/520002/TIFFIN SERVICE/YESB', 3000, null, 179500, '520002'],
  ['2026-02-05', 'UPI/DR/520003/BLINKIT/YESB', 2600, null, 176900, '520003'],
  ['2026-02-07', 'UPI/DR/520004/ZOMATO', 520, null, 176380, '520004'],
  ['2026-02-10', 'UPI/CR/520005/AMAZON REFUND', null, 600, 176980, '520005'],
  ['2026-02-20', 'NEFT CR FREELANCE PROJECT PAYMENT', null, 6000, 182980, 'UTR20260220002']
];

export const MAR_PDF_META = {
  bank: 'HDFC Bank',
  account: '123456789012',
  periodFrom: '01/03/2026',
  periodTo: '31/03/2026',
  opening: '182980.00',
  closing: '242100.00'
};

export const MAR_PDF_ROWS = [
  { date: '01/03/2026', desc: 'NEFT CR SALARY MAR 2026 ACME CORP', debit: '', credit: '85000.00', balance: '267980.00', ref: 'UTR20260301001' },
  { date: '02/03/2026', desc: 'UPI/DR/530001/RENT/HOUSE OWNER/HDFC', debit: '18000.00', credit: '', balance: '249980.00', ref: '530001' },
  { date: '03/03/2026', desc: 'UPI/DR/530002/TIFFIN SERVICE/YESB', debit: '3000.00', credit: '', balance: '246980.00', ref: '530002' },
  { date: '05/03/2026', desc: 'UPI/DR/530003/BLINKIT/YESB', debit: '2450.00', credit: '', balance: '244530.00', ref: '530003' },
  { date: '08/03/2026', desc: 'UPI/DR/530004/UBER INDIA/YESB', debit: '280.00', credit: '', balance: '244250.00', ref: '530004' },
  { date: '12/03/2026', desc: 'UPI/CR/530005/AMAZON REFUND', debit: '', credit: '750.00', balance: '245000.00', ref: '530005' },
  { date: '20/03/2026', desc: 'UPI/DR/530006/RAHUL SHARMA/HDFC/PAYMENT', debit: '1000.00', credit: '', balance: '244000.00', ref: '530006' },
  { date: '25/03/2026', desc: 'UPI/DR/530007/BIGBASKET', debit: '1900.00', credit: '', balance: '242100.00', ref: '530007' }
];

function makePdfMar() {
  const { jsPDF } = require('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(MAR_PDF_META.bank, 40, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const metaLines = [
    'Account Number: ' + MAR_PDF_META.account,
    'Statement Period: ' + MAR_PDF_META.periodFrom + ' to ' + MAR_PDF_META.periodTo,
    'Opening Balance: ' + MAR_PDF_META.opening,
    'Closing Balance: ' + MAR_PDF_META.closing
  ];
  let y = 58;
  for (const line of metaLines) { doc.text(line, 40, y); y += 14; }

  const COLS = { date: 40, desc: 110, debitRight: 390, creditRight: 470, balanceRight: 560, ref: 600 };
  const headerY = 128;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Date', COLS.date, headerY);
  doc.text('Narration', COLS.desc, headerY);
  doc.text('Debit', COLS.debitRight, headerY, { align: 'right' });
  doc.text('Credit', COLS.creditRight, headerY, { align: 'right' });
  doc.text('Balance', COLS.balanceRight, headerY, { align: 'right' });
  doc.text('Reference', COLS.ref, headerY);
  doc.setLineWidth(0.6);
  doc.line(40, headerY + 5, 800, headerY + 5);
  doc.setFont('helvetica', 'normal');
  let rowY = headerY + 20;
  for (const r of MAR_PDF_ROWS) {
    doc.text(r.date, COLS.date, rowY);
    doc.text(r.desc, COLS.desc, rowY);
    if (r.debit) doc.text(r.debit, COLS.debitRight, rowY, { align: 'right' });
    if (r.credit) doc.text(r.credit, COLS.creditRight, rowY, { align: 'right' });
    doc.text(r.balance, COLS.balanceRight, rowY, { align: 'right' });
    doc.text(r.ref, COLS.ref, rowY);
    rowY += 18;
  }
  return Buffer.from(doc.output('arraybuffer'));
}

function drawStatementPdf(doc, meta, rows) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(meta.bank, 40, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const metaLines = [
    'Account Number: ' + meta.account,
    'Statement Period: ' + meta.periodFrom + ' to ' + meta.periodTo,
    'Opening Balance: ' + meta.opening,
    'Closing Balance: ' + meta.closing
  ];
  let y = 58;
  for (const line of metaLines) { doc.text(line, 40, y); y += 14; }

  const COLS = { date: 40, desc: 110, debitRight: 390, creditRight: 470, balanceRight: 560, ref: 600 };
  const headerY = 128;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Date', COLS.date, headerY);
  doc.text('Narration', COLS.desc, headerY);
  doc.text('Debit', COLS.debitRight, headerY, { align: 'right' });
  doc.text('Credit', COLS.creditRight, headerY, { align: 'right' });
  doc.text('Balance', COLS.balanceRight, headerY, { align: 'right' });
  doc.text('Reference', COLS.ref, headerY);
  doc.setLineWidth(0.6);
  doc.line(40, headerY + 5, 800, headerY + 5);
  doc.setFont('helvetica', 'normal');
  let rowY = headerY + 20;
  for (const r of rows) {
    doc.text(r.date, COLS.date, rowY);
    doc.text(r.desc, COLS.desc, rowY);
    if (r.debit) doc.text(r.debit, COLS.debitRight, rowY, { align: 'right' });
    if (r.credit) doc.text(r.credit, COLS.creditRight, rowY, { align: 'right' });
    doc.text(r.balance, COLS.balanceRight, rowY, { align: 'right' });
    doc.text(r.ref, COLS.ref, rowY);
    rowY += 18;
  }
}

function makePdfAprEncrypted() {
  const { jsPDF } = require('jspdf');
  const doc = new jsPDF({
    unit: 'pt',
    format: 'a4',
    orientation: 'landscape',
    encryption: {
      userPassword: TEST_PDF_PASSWORD,
      ownerPassword: TEST_PDF_PASSWORD,
      userPermissions: ['print', 'copy']
    }
  });
  drawStatementPdf(doc, APR_PDF_META, APR_PDF_ROWS);
  return Buffer.from(doc.output('arraybuffer'));
}

function makeBlankPdf() {
  const { jsPDF } = require('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(230, 230, 230);
  doc.rect(60, 60, 400, 260, 'F');
  doc.setDrawColor(120, 120, 120);
  doc.rect(60, 60, 400, 260, 'S');
  return Buffer.from(doc.output('arraybuffer'));
}

function makeXlsxFeb() {
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();
  const cover = XLSX.utils.aoa_to_sheet([
    ['HDFC Bank Statement'],
    ['Account Number: 123456789012'],
    ['Statement Period: 01/02/2026 to 28/02/2026'],
    ['Opening Balance: 115500.00'],
    ['Closing Balance: 182980.00']
  ]);
  XLSX.utils.book_append_sheet(wb, cover, 'Cover');
  const txnRows = [
    ['HDFC Bank Statement'],
    ['Account Number: 123456789012'],
    ['Statement Period: 01/02/2026 to 28/02/2026'],
    ['Opening Balance: 115500.00'],
    ['Closing Balance: 182980.00'],
    FEB_XLSX_ROWS[0]
  ];
  for (const row of FEB_XLSX_ROWS.slice(1)) {
    const [iso, desc, debit, credit, balance, ref] = row;
    const [yy, mm, dd] = iso.split('-').map(Number);
    txnRows.push([new Date(yy, mm - 1, dd), desc, debit, credit, balance, ref]);
  }
  const txSheet = XLSX.utils.aoa_to_sheet(txnRows, { cellDates: true });
  XLSX.utils.book_append_sheet(wb, txSheet, 'Transactions');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'buffer', cellDates: true });
}

export function ensureFixtures() {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  const files = {};
  files.csvJan = path.join(FIXTURE_DIR, FIXTURE_NAMES.csvJan);
  fs.writeFileSync(files.csvJan, JAN_CSV, 'utf8');
  files.xlsxFeb = path.join(FIXTURE_DIR, FIXTURE_NAMES.xlsxFeb);
  fs.writeFileSync(files.xlsxFeb, makeXlsxFeb());
  files.pdfMar = path.join(FIXTURE_DIR, FIXTURE_NAMES.pdfMar);
  fs.writeFileSync(files.pdfMar, makePdfMar());
  files.pdfAprEncrypted = path.join(FIXTURE_DIR, FIXTURE_NAMES.pdfAprEncrypted);
  fs.writeFileSync(files.pdfAprEncrypted, makePdfAprEncrypted());
  files.blankPdf = path.join(FIXTURE_DIR, FIXTURE_NAMES.blankPdf);
  fs.writeFileSync(files.blankPdf, makeBlankPdf());
  files.malformedCsv = path.join(FIXTURE_DIR, FIXTURE_NAMES.malformedCsv);
  fs.writeFileSync(files.malformedCsv, [
    'Date,Narration,Debit,Credit,Balance',
    '05/01/2026,UPI/DR/999001/BLINKIT/YESB,12abc,,1000.00',
    '06/01/2026,UPI/DR/999002/SWIGGY/YESB,500.00,,500.00',
    ''
  ].join('\r\n'), 'utf8');
  files.textCsv = path.join(FIXTURE_DIR, FIXTURE_NAMES.textCsv);
  fs.writeFileSync(files.textCsv, 'hello world\nthis is not a bank statement\njust,some,random,text\n', 'utf8');
  return files;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (invokedDirectly) {
  const files = ensureFixtures();
  console.log('Fixtures written:', files);
}
