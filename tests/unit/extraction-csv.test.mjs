import assert from 'node:assert/strict';
import { utils, csvParser, parser, XLSX } from '../helpers/load-core.mjs';
import { bufFromString } from '../helpers/fixtures.mjs';

export default function (t) {
  t.test('EXT-01 Standard CSV parses rows, ISO dates, exact paise, balances and reference', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance,Reference',
      '04/11/2025,UPI/DR/123456/SWIGGY,245.00,,99754.50,UTR001',
      '05/11/2025,NEFT CR SALARY ACME,,50000.00,149754.50,UTR002'
    ].join('\r\n');
    const res = csvParser.parseCsvBuffer(bufFromString(csv), { dateOrder: 'DMY' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.format, 'csv');
    assert.equal(d.transactions.length, 2);
    const [a, b] = d.transactions;
    assert.equal(a.date, '2025-11-04');
    assert.equal(a.dateRaw, '04/11/2025');
    assert.equal(a.description, 'UPI/DR/123456/SWIGGY');
    assert.equal(a.debitPaise, 24500);
    assert.equal(a.creditPaise, 0);
    assert.equal(a.balancePaise, 9975450);
    assert.equal(a.balanceRaw, '99754.50');
    assert.equal(a.reference, 'UTR001');
    assert.equal(b.date, '2025-11-05');
    assert.equal(b.debitPaise, 0);
    assert.equal(b.creditPaise, 5000000);
    assert.equal(b.balancePaise, 14975450);
    assert.equal(b.reference, 'UTR002');
    assert.equal(d.meta.openingBalancePaise, 9999950);
    assert.equal(d.meta.openingBalanceSource, 'derived');
    assert.equal(d.meta.closingBalancePaise, 14975450);
    assert.equal(d.meta.closingBalanceSource, 'derived');
    assert.equal(d.meta.reportMonth, '2025-11');
  });

  t.test('EXT-02 CSV metadata rows (opening/closing/period/account) are detected and sourced', function () {
    const csv = [
      'HDFC Bank',
      'Account No: XXXXXX1234',
      'Statement Period: 01/11/2025 to 30/11/2025',
      '"Opening Balance: 25,000.00"',
      'Date,Narration,Debit,Credit,Balance',
      '02/11/2025,UPI/DR/1/SWIGGY,245.00,,24755.00',
      '03/11/2025,NEFT CR SALARY ACME,,10000.00,34755.00',
      '"Closing Balance: 34,755.00"',
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.transactions.length, 2);
    assert.equal(d.meta.bankName, 'HDFC Bank');
    assert.equal(d.meta.accountLabel, 'HDFC Bank ••••1234');
    assert.equal(d.meta.periodFrom, '2025-11-01');
    assert.equal(d.meta.periodTo, '2025-11-30');
    assert.equal(d.meta.openingBalancePaise, 2500000);
    assert.equal(d.meta.openingBalanceSource, 'statement');
    assert.equal(d.meta.closingBalancePaise, 3475500);
    assert.equal(d.meta.closingBalanceSource, 'statement');
    assert.equal(d.meta.reportMonth, '2025-11');
    assert.equal(d.multiMonth, false);
  });

  t.test('EXT-03 Single Amount column with Dr/Cr indicator column sets directions, positives, no zero rows', function () {
    const csv = [
      'Date,Description,Amount,Dr/Cr',
      '04/11/2025,UPI/DR/RENT/HOUSE,12000.00,DR',
      '05/11/2025,NEFT CR SALARY ACME,50000.00,CR',
      '06/11/2025,UPI/DR/BLINKIT,1000.00,Debit',
      '07/11/2025,UPI/CR/REFUND,500.00,Credit'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const txns = res.draft.transactions;
    assert.equal(txns.length, 4);
    assert.deepEqual(txns.map(function (x) { return x.debitPaise; }), [1200000, 0, 100000, 0]);
    assert.deepEqual(txns.map(function (x) { return x.creditPaise; }), [0, 5000000, 0, 50000]);
    txns.forEach(function (x) {
      assert.ok((x.debitPaise > 0) !== (x.creditPaise > 0));
      assert.ok((x.debitPaise > 0 ? x.debitPaise : x.creditPaise) > 0);
    });
  });

  t.test('EXT-04 Amount column with Dr/Cr suffix sets directions', function () {
    const csv = [
      'Date,Narration,Amount',
      '04/11/2025,SWIGGY,245.00 Dr',
      '05/11/2025,SALARY,50000.00 Cr'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const [a, b] = res.draft.transactions;
    assert.equal(a.debitPaise, 24500);
    assert.equal(a.creditPaise, 0);
    assert.equal(b.debitPaise, 0);
    assert.equal(b.creditPaise, 5000000);
  });

  t.test('EXT-05 Single signed Amount column without indicator: negative is debit, positive is rejected as ambiguous', function () {
    const neg = csvParser.parseCsvText([
      'Date,Description,Amount',
      '04/11/2025,REFUND SHOP,-100.00'
    ].join('\n'), {});
    assert.equal(neg.ok, true, neg.ok ? '' : JSON.stringify(neg.error));
    assert.equal(neg.draft.transactions.length, 1);
    assert.equal(neg.draft.transactions[0].debitPaise, 10000);
    assert.equal(neg.draft.transactions[0].creditPaise, 0);
    assert.ok(neg.draft.extraction.warnings.some(function (w) { return /negative amount was stored as a positive debit/i.test(w); }));

    const pos = csvParser.parseCsvText([
      'Date,Description,Amount',
      '04/11/2025,SWIGGY,245.00'
    ].join('\n'), {});
    assert.equal(pos.ok, false);
    assert.equal(pos.error.code, 'row_errors');
    assert.ok(pos.error.rowIssues.length >= 1);
    assert.ok(pos.error.rowIssues.some(function (r) { return /ambiguous/i.test(r.message); }));
    assert.equal(pos.draft, undefined);
  });

  t.test('EXT-06 Withdrawal/Deposit columns with DD-MMM-YYYY dates map and preserve dateRaw', function () {
    const csv = [
      'Date,Particulars,Withdrawal,Deposit,Balance',
      '04-Nov-2025,UPI/DR/1/SWIGGY,245.00,,99755.00',
      '05-Nov-2025,NEFT CR SALARY ACME,,50000.00,149755.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const [a, b] = res.draft.transactions;
    assert.equal(a.date, '2025-11-04');
    assert.equal(a.dateRaw, '04-Nov-2025');
    assert.equal(a.debitPaise, 24500);
    assert.equal(a.creditPaise, 0);
    assert.equal(b.date, '2025-11-05');
    assert.equal(b.dateRaw, '05-Nov-2025');
    assert.equal(b.debitPaise, 0);
    assert.equal(b.creditPaise, 5000000);
  });

  t.test('EXT-07 Semicolon and tab delimiters; quoted commas, escaped quotes and embedded newlines preserved', function () {
    const semi = [
      'Date;Narration;Debit;Credit;Balance',
      '04/11/2025;"SWIGGY, BANGALORE";245.00;;99755.00',
      '05/11/2025;"HE SAID ""HELLO""";100.00;;99655.00',
      '06/11/2025;"LINE ONE',
      'LINE TWO";50.00;;99605.00'
    ].join('\n');
    const resSemi = csvParser.parseCsvText(semi, {});
    assert.equal(resSemi.ok, true, resSemi.ok ? '' : JSON.stringify(resSemi.error));
    assert.equal(resSemi.draft.extraction.layout, 'csv/semicolon');
    const txns = resSemi.draft.transactions;
    assert.equal(txns.length, 3);
    assert.equal(txns[0].description, 'SWIGGY, BANGALORE');
    assert.equal(txns[0].debitPaise, 24500);
    assert.equal(txns[1].description, 'HE SAID "HELLO"');
    assert.equal(txns[1].debitPaise, 10000);
    assert.equal(txns[2].description, 'LINE ONE\nLINE TWO');
    assert.equal(txns[2].debitPaise, 5000);

    const tab = [
      'Date\tNarration\tDebit\tCredit\tBalance',
      '04/11/2025\tUPI/DR/1/TAB SHOP\t245.00\t\t99755.00',
      '05/11/2025\tNEFT CR SALARY ACME\t\t50000.00\t149755.00'
    ].join('\n');
    const resTab = csvParser.parseCsvText(tab, {});
    assert.equal(resTab.ok, true, resTab.ok ? '' : JSON.stringify(resTab.error));
    assert.equal(resTab.draft.extraction.layout, 'csv/tab');
    assert.equal(resTab.draft.transactions.length, 2);
    assert.equal(resTab.draft.transactions[0].description, 'UPI/DR/1/TAB SHOP');
    assert.equal(resTab.draft.transactions[1].creditPaise, 5000000);
  });

  t.test('EXT-08 Currency formatting, parentheses negative warning, Cr suffix and spaces', function () {
    const a1 = utils.parseAmount('₹ 1,23,456.78');
    assert.equal(a1.ok, true);
    assert.equal(a1.paise, 12345678);
    assert.equal(a1.negative, false);
    const a2 = utils.parseAmount('(500.00)');
    assert.equal(a2.ok, true);
    assert.equal(a2.paise, 50000);
    assert.equal(a2.negative, true, 'parentheses must mean a negative magnitude');
    assert.match(a2.warning, /Parentheses/i);
    const a3 = utils.parseAmount('1,234.50 Cr');
    assert.equal(a3.ok, true);
    assert.equal(a3.paise, 123450);
    assert.equal(a3.drcr, 'CR');
    const a4 = utils.parseAmount('  ₹  1,000.50  ');
    assert.equal(a4.ok, true);
    assert.equal(a4.paise, 100050);
    const a5 = utils.parseAmount('1.234,56');
    assert.equal(a5.ok, true);
    assert.equal(a5.paise, 123456);

    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,UPI/DR/1/BIG SHOP,"₹ 1,23,456.78",,"₹ 1,50,000.00"',
      '05/11/2025,UPI/DR/2/FEE,"(500.00)",,"₹ 1,49,500.00"',
      '06/11/2025,REFUND CREDIT,,"1,200.00 Cr","₹ 1,50,700.00"'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const txns = res.draft.transactions;
    assert.equal(txns[0].debitPaise, 12345678);
    assert.equal(txns[0].creditPaise, 0);
    assert.equal(txns[1].debitPaise, 50000);
    assert.equal(txns[1].balancePaise, 14950000);
    assert.equal(txns[2].debitPaise, 0);
    assert.equal(txns[2].creditPaise, 120000);
    assert.ok(res.draft.extraction.warnings.some(function (w) { return /Parentheses/i.test(w); }));
    assert.ok(res.draft.extraction.warnings.some(function (w) { return /negative value in the debit column/i.test(w); }));
  });

  t.test('EXT-15 Headerless CSV fails with typed no_header error explaining no table was found', function () {
    const csv = [
      '04/11/2025,UPI/DR/1/SWIGGY,245.00,,99755.00',
      '05/11/2025,NEFT CR SALARY ACME,,50000.00,149755.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'no_header');
    assert.match(res.error.message, /no transaction table header/i);
    assert.ok((res.error.details || []).some(function (d) { return /Date|Narration|Debit/i.test(d); }));
  });

  t.test('EXT-16 One malformed amount row among good rows blocks import with a row issue', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,GOOD ROW,245.00,,99755.00',
      '05/11/2025,BAD ROW,abc,,99655.00',
      '06/11/2025,GOOD ROW 2,100.00,,99555.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, false);
    assert.equal(res.error.code, 'row_errors');
    assert.equal(res.draft, undefined);
    assert.equal(res.error.rowIssues.length, 1);
    assert.equal(res.error.rowIssues[0].row, 3);
    assert.match(res.error.rowIssues[0].message, /debit amount/i);
    assert.ok(res.error.details.some(function (d) { return /Row 3/.test(d); }));
  });

  t.test('EXT-17 Blank/continuation rows attach correctly and footer totals are ignored', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,UPI/DR/1/SWIGGY,245.00,,99755.00',
      ',EXTRA NARRATION LINE,,,',
      ',UPI/DR/2/BLINKIT,100.00,,99655.00',
      '"Closing Balance: 99,655.00"',
      'Total Debit, 345.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const txns = res.draft.transactions;
    assert.equal(txns.length, 2);
    assert.equal(txns[0].description, 'UPI/DR/1/SWIGGY\nEXTRA NARRATION LINE');
    assert.equal(txns[1].description, 'UPI/DR/2/BLINKIT');
    assert.equal(txns[1].date, '2025-11-04');
    assert.equal(txns[1].dateRaw, '04/11/2025');
    assert.ok(res.draft.extraction.warnings.some(function (w) { return /carried forward/i.test(w); }));
    assert.equal(res.draft.meta.closingBalancePaise, 9965500);
    assert.equal(res.draft.meta.closingBalanceSource, 'statement');
    assert.ok(txns.every(function (x) { return !/Total Debit|Closing Balance/.test(x.description); }));
  });

  t.test('EXT-18 Negative values in Debit/Credit columns become positive magnitudes with warnings; zero rows skipped', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,NEG IN DEBIT,-500.00,,99500.00',
      '05/11/2025,NEG IN CREDIT,,-200.00,99700.00',
      '06/11/2025,ZERO ROW,0.00,0.00,99700.00',
      '07/11/2025,GOOD ROW,100.00,,99600.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const txns = res.draft.transactions;
    assert.equal(txns.length, 3);
    assert.equal(txns[0].debitPaise, 50000);
    assert.equal(txns[0].creditPaise, 0);
    assert.equal(txns[1].debitPaise, 0);
    assert.equal(txns[1].creditPaise, 20000);
    assert.equal(txns[2].debitPaise, 10000);
    const warnings = res.draft.extraction.warnings.join(' | ');
    assert.match(warnings, /negative value in the debit column/i);
    assert.match(warnings, /negative value in the credit column/i);
    assert.match(warnings, /zero amount row skipped/i);
    assert.equal(res.draft.stats.skippedCount, 1);
  });

  t.test('EXT-19 Multi-month statement period sets multiMonth, warning and start month', function () {
    const csv = [
      'Statement Period: 01/10/2025 to 30/11/2025',
      'Date,Narration,Debit,Credit,Balance',
      '15/10/2025,OCT TXN,100.00,,9900.00',
      '10/11/2025,NOV TXN,200.00,,9700.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.meta.periodFrom, '2025-10-01');
    assert.equal(d.meta.periodTo, '2025-11-30');
    assert.equal(d.suggestedMonthKey, '2025-10');
    assert.equal(d.meta.reportMonth, '2025-10');
    assert.equal(d.multiMonth, true);
    assert.ok(d.extraction.warnings.some(function (w) { return /more than one month/i.test(w); }));
    assert.ok(d.transactions.every(function (x) { return x.monthKey === '2025-10'; }));
  });

  t.test('EXT-20 Opening/closing derived from running balances when metadata absent; otherwise null', function () {
    const withBal = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,SWIGGY,245.00,,99754.50',
      '05/11/2025,SALARY,,50000.00,149754.50'
    ].join('\n');
    const a = csvParser.parseCsvText(withBal, {});
    assert.equal(a.ok, true, a.ok ? '' : JSON.stringify(a.error));
    assert.equal(a.draft.meta.openingBalancePaise, 9999950);
    assert.equal(a.draft.meta.openingBalanceSource, 'derived');
    assert.equal(a.draft.meta.closingBalancePaise, 14975450);
    assert.equal(a.draft.meta.closingBalanceSource, 'derived');
    assert.ok(a.draft.extraction.warnings.some(function (w) { return /Opening balance was not in the statement/i.test(w); }));
    assert.ok(a.draft.extraction.warnings.some(function (w) { return /Closing balance was not in the statement/i.test(w); }));

    const noBal = [
      'Date,Narration,Debit,Credit',
      '04/11/2025,SWIGGY,245.00,',
      '05/11/2025,SALARY,,50000.00'
    ].join('\n');
    const b = csvParser.parseCsvText(noBal, {});
    assert.equal(b.ok, true, b.ok ? '' : JSON.stringify(b.error));
    assert.equal(b.draft.meta.openingBalancePaise, null);
    assert.equal(b.draft.meta.openingBalanceSource, null);
    assert.equal(b.draft.meta.closingBalancePaise, null);
    assert.equal(b.draft.meta.closingBalanceSource, null);
    assert.ok(b.draft.transactions.every(function (x) { return x.balancePaise === null; }));
  });

  t.test('EXT-21 Same-day identical amounts with different balances are all kept and not deduped', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,UPI/DR/123/SHOP,100.00,,9900.00',
      '04/11/2025,UPI/DR/123/SHOP,100.00,,9800.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.draft.transactions.length, 2);
    assert.equal(res.draft.transactions[0].balancePaise, 990000);
    assert.equal(res.draft.transactions[1].balancePaise, 980000);
  });

  t.test('EXT-22 Reference extracted from narration (labelled, 12-digit UPI/NEFT) without altering description', function () {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '04/11/2025,UPI/DR/412345678901/SWIGGY,245.00,,99755.00',
      '05/11/2025,NEFT CR SALARY ACME UTR 123456789012,,50000.00,149755.00',
      '06/11/2025,UPI/DR/123/SWIGGY REF 987654321,100.00,,149655.00',
      '07/11/2025,UPI/DR/123/SWIGGY,100.00,,149555.00'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, {});
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const txns = res.draft.transactions;
    assert.equal(txns[0].reference, '412345678901');
    assert.equal(txns[0].description, 'UPI/DR/412345678901/SWIGGY');
    assert.equal(txns[1].reference, '123456789012');
    assert.equal(txns[1].description, 'NEFT CR SALARY ACME UTR 123456789012');
    assert.equal(txns[2].reference, '987654321');
    assert.equal(txns[2].description, 'UPI/DR/123/SWIGGY REF 987654321');
    assert.equal(txns[3].reference, null);
  });

  t.test('EXT-23 Date formats matrix, DMY vs MDY setting, and invalid dates become row issues', function () {
    const cases = [
      ['04/11/2025', '2025-11-04'],
      ['04-11-2025', '2025-11-04'],
      ['04.11.2025', '2025-11-04'],
      ['04 Nov 2025', '2025-11-04'],
      ['04-Nov-2025', '2025-11-04'],
      ['2025-11-04', '2025-11-04'],
      ['04/11/25', '2025-11-04'],
      ['04112025', '2025-11-04']
    ];
    cases.forEach(function (c) {
      const r = utils.parseDateValue(c[0], 'DMY');
      assert.equal(r.ok, true, c[0]);
      assert.equal(r.iso, c[1], c[0]);
    });
    assert.equal(utils.parseDateValue('04/11/2025', 'MDY').iso, '2025-04-11');
    assert.equal(utils.parseDateValue('31/02/2025', 'DMY').ok, false);

    const csv = [
      'Date,Narration,Debit,Credit',
      '04/11/2025,A,1.00,',
      '04-11-2025,B,1.00,',
      '04 Nov 2025,C,1.00,',
      '04-Nov-2025,D,1.00,',
      '2025-11-04,E,1.00,',
      '04112025,F,1.00,'
    ].join('\n');
    const res = csvParser.parseCsvText(csv, { dateOrder: 'DMY' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    assert.equal(res.draft.transactions.length, 6);
    assert.ok(res.draft.transactions.every(function (x) { return x.date === '2025-11-04'; }));
    assert.equal(res.draft.transactions[2].dateRaw, '04 Nov 2025');
    assert.equal(res.draft.transactions[5].dateRaw, '04112025');

    const mdy = csvParser.parseCsvText([
      'Date,Narration,Debit,Credit',
      '04/11/2025,MDY ROW,10.00,'
    ].join('\n'), { dateOrder: 'MDY' });
    assert.equal(mdy.ok, true, mdy.ok ? '' : JSON.stringify(mdy.error));
    assert.equal(mdy.draft.transactions[0].date, '2025-04-11');
    assert.equal(mdy.draft.meta.reportMonth, '2025-04');

    const bad = csvParser.parseCsvText([
      'Date,Narration,Debit,Credit',
      '31/02/2025,BAD DATE,10.00,'
    ].join('\n'), { dateOrder: 'DMY' });
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, 'row_errors');
    assert.match(bad.error.rowIssues[0].message, /Invalid transaction date/i);
  });

  t.test('EXT-09 XLSX cover sheet plus transaction sheet chooses transactions, normalizes real date cells, finds metadata', function () {
    function buildWorkbook() {
      const wb = XLSX.utils.book_new();
      const cover = XLSX.utils.aoa_to_sheet([
        ['HDFC Bank'], ['Account Statement'], ['Account No: XXXXXX4321']
      ]);
      XLSX.utils.book_append_sheet(wb, cover, 'Cover');
      const rows = [
        ['HDFC Bank'],
        ['Statement Period: 01/11/2025 to 30/11/2025'],
        ['Opening Balance', '1,00,000.00'],
        ['Date', 'Narration', 'Debit', 'Credit', 'Balance', 'Ref No'],
        [new Date(2025, 10, 4), 'UPI/DR/123456/SWIGGY', 245.5, null, 99754.5, 'REF001'],
        [new Date(2025, 10, 5), 'NEFT CR SALARY ACME', null, 50000, 149754.5, null],
        [],
        ['Closing Balance', '1,49,754.50']
      ];
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
      return wb;
    }
    const wb = buildWorkbook();
    const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });
    const res = parser.parseWorkbook(buffer, { XLSX, format: 'xlsx', dateOrder: 'DMY' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.extraction.sheetName, 'Transactions');
    assert.equal(d.transactions.length, 2);
    assert.equal(d.transactions[0].date, '2025-11-04');
    assert.equal(d.transactions[0].dateRaw, '2025-11-04');
    assert.equal(d.transactions[0].description, 'UPI/DR/123456/SWIGGY');
    assert.equal(d.transactions[0].debitPaise, 24550);
    assert.equal(d.transactions[0].creditPaise, 0);
    assert.equal(d.transactions[0].balancePaise, 9975450);
    assert.equal(d.transactions[0].reference, 'REF001');
    assert.equal(d.transactions[1].date, '2025-11-05');
    assert.equal(d.transactions[1].creditPaise, 5000000);
    assert.equal(d.meta.bankName, 'HDFC Bank');
    assert.equal(d.meta.periodFrom, '2025-11-01');
    assert.equal(d.meta.periodTo, '2025-11-30');
    assert.equal(d.meta.openingBalancePaise, 10000000);
    assert.equal(d.meta.openingBalanceSource, 'statement');
    assert.equal(d.meta.closingBalancePaise, 14975450);
    assert.equal(d.meta.closingBalanceSource, 'statement');
    assert.equal(d.meta.reportMonth, '2025-11');
    // Numeric Excel amounts are rounded silently to paise; they must not produce spurious "more than 2 decimals" warnings.
    assert.ok(!d.extraction.warnings.some(function (w) { return /more than 2 decimals|rounded/i.test(w); }), 'unexpected numeric-rounding warning: ' + JSON.stringify(d.extraction.warnings));
  });

  t.test('EXT-10 XLS workbook parses identically to XLSX', function () {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Opening Balance', '1,00,000.00'],
      ['Date', 'Narration', 'Debit', 'Credit', 'Balance'],
      [new Date(2025, 10, 4), 'UPI/DR/123456/SWIGGY', 245.5, null, 99754.5],
      [new Date(2025, 10, 5), 'NEFT CR SALARY ACME', null, 50000, 149754.5],
      ['Closing Balance', '1,49,754.50']
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Transactions');
    const buffer = XLSX.write(wb, { bookType: 'xls', type: 'buffer' });
    const res = parser.parseWorkbook(buffer, { XLSX, format: 'xls', dateOrder: 'DMY' });
    assert.equal(res.ok, true, res.ok ? '' : JSON.stringify(res.error));
    const d = res.draft;
    assert.equal(d.format, 'xls');
    assert.equal(d.transactions.length, 2);
    assert.equal(d.transactions[0].date, '2025-11-04');
    assert.equal(d.transactions[1].date, '2025-11-05');
    assert.equal(d.transactions[0].debitPaise, 24550);
    assert.equal(d.transactions[1].creditPaise, 5000000);
    assert.equal(d.meta.openingBalancePaise, 10000000);
    assert.equal(d.meta.closingBalancePaise, 14975450);
  });

  t.test('EXT-14 Unsupported extension, empty file, oversized file and random text CSV return typed failures', async function () {
    const unsupported = await parser.parseFile({ name: 'statement.txt', arrayBuffer: bufFromString('hello'), size: 5 });
    assert.equal(unsupported.ok, false);
    assert.equal(unsupported.error.code, 'unsupported_file_type');

    const empty = await parser.parseFile({ name: 'empty.csv', arrayBuffer: new ArrayBuffer(0), size: 0 });
    assert.equal(empty.ok, false);
    assert.equal(empty.error.code, 'empty_file');

    const emptyDirect = csvParser.parseCsvBuffer(new ArrayBuffer(0), {});
    assert.equal(emptyDirect.ok, false);
    assert.equal(emptyDirect.error.code, 'empty_file');

    const random = await parser.parseFile({ name: 'random.csv', arrayBuffer: bufFromString('hello world\nfoo bar\n'), size: 20 });
    assert.equal(random.ok, false);
    assert.equal(random.error.code, 'no_header');
    assert.match(random.error.message, /header/i);

    const big = await parser.parseFile({ name: 'big.csv', arrayBuffer: bufFromString('Date,Narration\n'), size: 26 * 1024 * 1024 });
    assert.equal(big.ok, false);
    assert.equal(big.error.code, 'file_too_large');
  });
}
