import assert from 'node:assert/strict';
import { description } from '../helpers/load-core.mjs';

function sim(raw) {
  return description.simplify(raw);
}

export default function (t) {
  t.test('DESC-01 UPI merchant with SBI footer: Zomato extracted, footer/reference/handle stripped', function () {
    const raw = 'UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR';
    const r = sim(raw);
    assert.deepEqual(r, { display: 'Zomato', channel: 'UPI', confident: true, original: raw });
    assert.deepEqual(Object.keys(r).sort(), ['channel', 'confident', 'display', 'original']);
  });

  t.test('DESC-02 UPI Zepto example trims trailing truncated token MA and bank/network codes', function () {
    const raw = 'UPI/DR/672880221208/ZEPTO MA/UTIB/zeptopgonl/Paym 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR';
    const r = sim(raw);
    assert.equal(r.display, 'Zepto');
    assert.equal(r.channel, 'UPI');
    assert.equal(r.confident, true);
    assert.equal(r.original, raw);
  });

  t.test('DESC-03 UPI Zomato handle variant with inline space and @ handle', function () {
    const raw = 'UPI/DR/636340118580/ZOMATO/ HDFC/payzomato@/UPI 0097691162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH';
    const r = sim(raw);
    assert.equal(r.display, 'Zomato');
    assert.equal(r.channel, 'UPI');
    assert.equal(r.confident, true);
    assert.equal(r.original, raw);
  });

  t.test('DESC-04 UPI person name: RAHUL SHARMA title-cased generically without hardcoding', function () {
    const r1 = sim('UPI/DR/410014/RAHUL SHARMA/HDFC/PAYMENT');
    assert.equal(r1.display, 'Rahul Sharma');
    assert.equal(r1.channel, 'UPI');
    assert.equal(r1.confident, true);
    // Same rule applies to any other name-shaped segment (proves no hardcoded individuals).
    const r2 = sim('UPI/DR/410015/MEERA IYER/HDFC/PAYMENT');
    assert.equal(r2.display, 'Meera Iyer');
    assert.equal(r2.channel, 'UPI');
    assert.equal(r2.confident, true);
  });

  t.test('DESC-05 NEFT salary/freelance/interest examples and NEFT*...* wrappers', function () {
    const salary = sim('NEFT CR SALARY DEC 2025 ACME CORP 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR');
    assert.equal(salary.display, 'Salary Dec 2025 Acme Corp');
    assert.equal(salary.channel, 'NEFT');
    assert.equal(salary.confident, true);

    const bare = sim('NEFT CR SALARY DEC 2025 ACME CORP 0097690162095 WDL TFR');
    assert.equal(bare.display, 'Salary Dec 2025 Acme Corp');
    assert.equal(bare.channel, 'NEFT');

    const freelance = sim('NEFT CR FREELANCE PROJECT PAYMENT');
    assert.equal(freelance.display, 'Freelance Project Payment');
    assert.equal(freelance.channel, 'NEFT');
    assert.equal(freelance.confident, true);

    const wrapped = sim('NEFT*ICIC0SF0201*IN*ACME CORP*SALARY JAN 2026');
    assert.equal(wrapped.display, 'Acme Corp Salary Jan 2026');
    assert.equal(wrapped.channel, 'NEFT');
    assert.equal(wrapped.confident, true);

    const imps = sim('IMPS/P2A/412019/RAHUL SHARMA/HDFC');
    assert.equal(imps.display, 'Rahul Sharma');
    assert.equal(imps.channel, 'IMPS');
    assert.equal(imps.confident, true);

    const rtgs = sim('RTGS/UTR/412020/ACME CORP INVOICE SETTLEMENT');
    assert.equal(rtgs.display, 'Acme Corp Invoice Settlement');
    assert.equal(rtgs.channel, 'RTGS');
    assert.equal(rtgs.confident, true);
  });

  t.test('DESC-06 refunds, bank interest and explicit charges are derived only from explicit words', function () {
    const refund = sim('UPI/CR/412018/AMAZON REFUND');
    assert.equal(refund.display, 'Amazon Refund');
    assert.equal(refund.channel, 'UPI');
    assert.equal(refund.confident, true);

    const interest = sim('NEFT CR INTEREST CREDIT');
    assert.equal(interest.display, 'Bank interest');
    assert.equal(interest.channel, 'NEFT');
    assert.equal(interest.confident, true);

    const bareInterest = sim('INTEREST CREDIT');
    assert.equal(bareInterest.display, 'Bank interest');
    assert.equal(bareInterest.channel, 'Bank');
    assert.equal(bareInterest.confident, true);

    const bankCharges = sim('BANK CHARGES');
    assert.equal(bankCharges.display, 'Bank charges');
    assert.equal(bankCharges.channel, 'Bank');
    assert.equal(bankCharges.confident, true);

    const smsCharges = sim('SMS CHARGES QTR');
    assert.equal(smsCharges.display, 'Bank charges');
    assert.equal(smsCharges.channel, 'Bank');

    const serviceCharge = sim('SERVICE CHARGE');
    assert.equal(serviceCharge.display, 'Bank charges');
    assert.equal(serviceCharge.channel, 'Bank');

    // A normal merchant segment is never relabelled as charges/interest.
    const normal = sim('UPI/DR/412021/BANK BAZAAR/YESB');
    assert.equal(normal.display, 'Bank Bazaar');
    assert.equal(normal.confident, true);
  });

  t.test('DESC-07 POS/card, ATM, cash and cheque detection and labels', function () {
    const pos = sim('POS/412017/ABC LOCAL STORE');
    assert.equal(pos.display, 'ABC Local Store');
    assert.equal(pos.channel, 'Card');
    assert.equal(pos.confident, true);

    const atm = sim('ATM WDL/CASH WITHDRAWAL/HDFC ATM');
    assert.equal(atm.display, 'ATM withdrawal');
    assert.equal(atm.channel, 'ATM');
    assert.equal(atm.confident, true);

    const atmDep = sim('ATM CASH DEPOSIT/HDFC ATM');
    assert.equal(atmDep.display, 'ATM deposit');
    assert.equal(atmDep.channel, 'ATM');

    const cash = sim('CASH WITHDRAWAL');
    assert.equal(cash.display, 'Cash withdrawal');
    assert.equal(cash.channel, 'Cash');
    assert.equal(cash.confident, true);

    const cheq = sim('CHEQUE 123456');
    assert.equal(cheq.display, 'Cheque');
    assert.equal(cheq.channel, 'Cheque');
    assert.equal(cheq.confident, true);

    const chq = sim('CHQ/998877/PAYMENT');
    assert.equal(chq.display, 'Cheque');
    assert.equal(chq.channel, 'Cheque');
  });

  t.test('DESC-08 casing: mixed case preserved, ALL CAPS title-cased with acronyms kept, trailing fragments trimmed', function () {
    const mixed = sim('UPI/DR/410016/Airtel/HDFC/PAYMENT');
    assert.equal(mixed.display, 'Airtel');
    const mixed2 = sim('UPI/DR/410017/Piyush./HDFC');
    assert.equal(mixed2.display, 'Piyush');
    const lower = sim('UPI/DR/410018/zomato/YESB');
    assert.equal(lower.display, 'Zomato');
    const acronym = sim('UPI/DR/410007/IRCTC/PAYMENT');
    assert.equal(acronym.display, 'IRCTC');
    const title = sim('UPI/DR/410002/TIFFIN SERVICE/YESB');
    assert.equal(title.display, 'Tiffin Service');
    const trimmed = sim('UPI/DR/410008/BESCOM ELECTRICITY BILL');
    assert.equal(trimmed.display, 'BESCOM Electricity Bill');
    const acme = sim('UPI/DR/410022/ACME CORP');
    assert.equal(acme.display, 'Acme Corp');
    const multi = sim('UPI/DR/410023/UBER INDIA/HDFC');
    assert.equal(multi.display, 'Uber India');
  });

  t.test('DESC-09 channel detection covers UPI, NEFT, IMPS, RTGS, Card, ATM, Cash, Cheque, Bank and null', function () {
    assert.equal(sim('UPI/DR/410014/RAHUL SHARMA/HDFC/PAYMENT').channel, 'UPI');
    assert.equal(sim('NEFT CR FREELANCE PROJECT PAYMENT').channel, 'NEFT');
    assert.equal(sim('IMPS/P2A/412019/RAHUL SHARMA/HDFC').channel, 'IMPS');
    assert.equal(sim('RTGS/UTR/412020/ACME CORP INVOICE SETTLEMENT').channel, 'RTGS');
    assert.equal(sim('POS/412017/ABC LOCAL STORE').channel, 'Card');
    assert.equal(sim('ATM WDL/CASH WITHDRAWAL/HDFC ATM').channel, 'ATM');
    assert.equal(sim('CASH WITHDRAWAL').channel, 'Cash');
    assert.equal(sim('CHEQUE 123456').channel, 'Cheque');
    assert.equal(sim('BANK CHARGES').channel, 'Bank');
    assert.equal(sim('UNKNOWN KIND OF NARRATION').channel, null);
  });

  t.test('DESC-10 fallback: handles-only, digit-only, empty/whitespace, long narration, unknown channel', function () {
    const handles = sim('UPI/DR/123/payzomato@okhdfc');
    assert.equal(handles.channel, 'UPI');
    assert.equal(handles.confident, false);
    assert.equal(handles.display, 'UPI/DR/123/payzomato@okhdfc');

    const digits = sim('409876543210');
    assert.equal(digits.channel, null);
    assert.equal(digits.confident, false);
    assert.equal(digits.display, '409876543210');

    const empty = sim('');
    assert.equal(empty.display, '');
    assert.equal(empty.channel, null);
    assert.equal(empty.confident, false);
    assert.equal(empty.original, '');

    const spaces = sim('   \n\t  ');
    assert.equal(spaces.display, '');
    assert.equal(spaces.confident, false);
    assert.equal(spaces.original, '   \n\t  ');

    const unknown = sim('UNKNOWN KIND OF NARRATION WITH NO CHANNEL');
    assert.equal(unknown.display, 'UNKNOWN KIND OF NARRATION WITH NO CHANNEL');
    assert.equal(unknown.confident, false);
    assert.equal(unknown.channel, null);

    const longRaw = 'SOME VERY LONG LEGACY NARRATION ' + new Array(30).fill('WORD').join(' ') + ' ENDMARK';
    const long = sim(longRaw);
    assert.equal(long.confident, false);
    assert.ok(long.display.length <= 60, 'fallback display length ' + long.display.length);
    assert.ok(long.display.endsWith('…'));
    assert.ok(long.display.length >= 2);
    assert.equal(long.original, longRaw);

    // Cleaned fallback, never empty for non-blank input.
    ['???', '///', '123456789012'].forEach(function (raw) {
      const r = sim(raw);
      assert.ok(r.display.length > 0, 'display must not be empty for ' + JSON.stringify(raw));
      assert.equal(r.confident, false);
    });
  });

  t.test('DESC-11 confident display truncation caps at ~48 chars on a word boundary with ellipsis', function () {
    const raw = 'POS/412017/ACME SUPER DUPER LONG MERCHANT NAME INTERNATIONAL TRADING COMPANY PRIVATE LIMITED';
    const r = sim(raw);
    assert.equal(r.channel, 'Card');
    assert.equal(r.confident, true);
    assert.ok(r.display.length <= 48, 'display length ' + r.display.length);
    assert.ok(r.display.endsWith('…'));
    assert.ok(!/\s…$/.test(r.display));
    assert.ok(r.display.startsWith('Acme '));
    assert.ok(!r.display.includes('  '));
  });

  t.test('DESC-12 deterministic and pure: repeated calls equal, original preserved verbatim, no mutation', function () {
    const raw = '  UPI/DR/672828328586/ZOMATO L/HDFC/zomato.pay/Zoma 0097690162095 AT 16247 BUS STAND ROAD, MAHENDRAGARH WDL TFR  ';
    const before = raw;
    const a = sim(raw);
    const b = sim(raw);
    assert.deepEqual(a, b);
    assert.notEqual(a, b, 'fresh result object per call');
    assert.equal(a.original, raw);
    assert.equal(raw, before);
    assert.equal(a.display, 'Zomato');

    // Defensive handling of non-string inputs never throws.
    assert.equal(sim(null).display, '');
    assert.equal(sim(undefined).display, '');
    assert.equal(sim(null).original, '');
    assert.equal(sim(undefined).original, '');
    const n = sim(123456789);
    assert.equal(n.original, '123456789');
    assert.equal(n.display, '123456789');
    assert.equal(n.confident, false);
  });
}
