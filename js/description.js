/* FinLens — simplified transaction descriptions: pure, deterministic presentation helper.
 * Never invents purposes or personal names; the original narration is returned unchanged. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.description = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_DISPLAY = 48;
  var MAX_FALLBACK = 60;
  var ELLIPSIS = '…';

  var GENERIC = {
    UPI: 1, NEFT: 1, IMPS: 1, RTGS: 1, POS: 1, ATM: 1, CARD: 1, VISA: 1, MASTERCARD: 1, RUPAY: 1,
    DR: 1, CR: 1, DEBIT: 1, CREDIT: 1, WDL: 1, DEP: 1, TFR: 1, BY: 1, TO: 1, FROM: 1, ON: 1, OF: 1,
    IN: 1, AND: 1, THE: 1, PAYMENT: 1, PAY: 1, PAYMENTS: 1, TRANSFER: 1, TRANSFERS: 1, SENT: 1,
    RECEIVED: 1, REF: 1, REFNO: 1, TXN: 1, TRANSACTION: 1, UTR: 1, BANK: 1, ACCOUNT: 1, AC: 1,
    NO: 1, NUM: 1, ID: 1, CHQ: 1, CHEQUE: 1, CHECK: 1, CASH: 1, CWDR: 1, P2A: 1, P2M: 1, P2P: 1,
    MMT: 1, VIA: 1, FOR: 1, WITH: 1, TOWARDS: 1, TOWARD: 1, BEHALF: 1, INV: 1, BILL: 1, MOB: 1,
    MOBILE: 1, ONLINE: 1, NETBANKING: 1, INTERNET: 1, FUND: 1, FUNDS: 1, TX: 1, RRN: 1, AUTH: 1
  };

  var BANK_CODES = {
    HDFC: 1, ICIC: 1, ICICI: 1, UTIB: 1, SBIN: 1, YESB: 1, KKBK: 1, INDB: 1, FDRL: 1, CNRB: 1,
    PNB: 1, PUNB: 1, BARB: 1, IDFB: 1, AUBL: 1, UBIN: 1, IOBA: 1, BKID: 1, MAHB: 1, UCBA: 1,
    KVBL: 1, RATN: 1, SIB: 1, KARB: 1, ANDB: 1, CBIN: 1, VIJB: 1, SYNB: 1, PSIB: 1, JAKA: 1,
    PAYTM: 1, PAYTMP: 1, PHONEPE: 1, GPAY: 1, GOOGLEPAY: 1, BHIM: 1, AMAZONPAY: 1, MOBIKWIK: 1,
    FREECHARGE: 1, SBI: 1, AXIS: 1, KOTAK: 1, CITI: 1, HSBC: 1, DBS: 1, RBL: 1, IDFC: 1,
    BANDHAN: 1, JUPITER: 1, SLICE: 1, CRED: 1, YBL: 1, OKAXIS: 1, OKHDFC: 1, OKICICI: 1, OKSBI: 1,
    PAY: 1, PAYU: 1, BILLDESK: 1, CC: 1, DC: 1
  };

  var ACRONYMS = {
    UPI: 1, ATM: 1, NEFT: 1, IMPS: 1, RTGS: 1, POS: 1, KYC: 1, IRCTC: 1, GST: 1, TDS: 1, EMI: 1,
    SIP: 1, OTP: 1, UTR: 1, IFSC: 1, PAN: 1, SMS: 1, ECS: 1, ACH: 1, NACH: 1, LPG: 1, CNG: 1,
    TV: 1, AC: 1, LED: 1, UPSC: 1, IBM: 1, TCS: 1, HCL: 1, HSBC: 1, DBS: 1, IDFC: 1, IDBI: 1,
    RBI: 1, SEBI: 1, SBI: 1, HDFC: 1, ICICI: 1, ICIC: 1, PNB: 1, BOB: 1, ABC: 1, IIFL: 1, LIC: 1,
    HUL: 1, ITC: 1, BESCOM: 1, KSRTC: 1, BMTC: 1, UPPCL: 1, TANGEDCO: 1, TATAPOWER: 1
  };

  function result(display, channel, confident, original) {
    return { display: display, channel: channel || null, confident: !!confident, original: original };
  }

  function asString(raw) {
    if (typeof raw === 'string') return raw;
    if (raw === null || raw === undefined) return '';
    return String(raw);
  }

  function stripBoilerplate(original) {
    var s = original.replace(/\r\n?/g, '\n');
    s = s.replace(/\s+AT\s+\d+[\s\S]*$/i, '');
    s = s.replace(/\s+(?:WDL|DEP)\s+TFR\b[\s\S]*$/i, '');
    s = s.replace(/\s+BY\s+TRANSFER\b[\s\S]*$/i, '');
    s = s.replace(/\s+TO\s+TRANSFER\b[\s\S]*$/i, '');
    s = s.replace(/\s+PAYMENT\s+FROM\b[\s\S]*$/i, '');
    return s.trim();
  }

  function detectChannel(original) {
    var t = original.replace(/^\s+/, '').toUpperCase();
    if (/^UPI(?:\/|[\s\-:]|$)/.test(t)) return 'UPI';
    if (/^NEFT(?:\*|\/|[\s\-:]|$)/.test(t)) return 'NEFT';
    if (/^IMPS(?:\*|\/|[\s\-:]|$)/.test(t)) return 'IMPS';
    if (/^RTGS(?:\*|\/|[\s\-:]|$)/.test(t)) return 'RTGS';
    if (/^(?:POS|CARD|VISA|MASTERCARD|RUPAY)(?:\/|[\s\-:]|$)/.test(t)) return 'Card';
    if (/^(?:ATM|CWDR|NWDL|AWDL)(?:\/|[\s\-:]|$)/.test(t)) return 'ATM';
    if (/^(?:CASH|CSH)(?:\/|[\s\-:]|$)/.test(t) && /\b(?:WDL|WITHDRAWAL|DEP|DEPOSIT)\b/.test(t)) return 'Cash';
    if (/^(?:CHEQUE|CHQ|CHK)(?:\/|[\s\-:]|$)/.test(t)) return 'Cheque';
    return null;
  }

  function isInterest(base) {
    var t = base.toUpperCase();
    if (!/\bINTEREST\b/.test(t)) return false;
    var rest = t.replace(/\bINTEREST\b/g, ' ');
    return /\b(?:CREDIT|CREDITED|CR|PAID|RECEIVED)\b/.test(rest);
  }

  function isFees(base) {
    return /\b(?:BANK\s+CHARGES?|SMS\s+CHARGES?|SERVICE\s+CHARGES?|MAINTENANCE\s+CHARGES?|PENAL\s+CHARGES?|ANNUAL\s+(?:FEE|CHARGES?)|CARD\s+(?:FEE|CHARGES?)|ATM\s+CHARGES?|MIN(?:IMUM)?\s+BAL(?:ANCE)?\s+CHARGES?|CHARGES)\b/i.test(base);
  }

  function cleanSegment(seg) {
    var s = String(seg || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/(?:₹|rs\.?|inr)\s*\d[\d,]*(?:\.\d+)?/gi, ' ');
    s = s.replace(/["'`“”‘’]/g, '');
    s = s.replace(/[–—]/g, ' ');
    s = s.replace(/^[\s\-:;,.()\[\]#*\/\\|]+/, '').replace(/[\s\-:;,.()\[\]#*\/\\|]+$/, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  function hasLongDigitRun(s) {
    return /\d{6,}/.test(s);
  }

  function looksLikeHandleToken(tok) {
    if (!tok) return true;
    if (tok.indexOf('@') !== -1) return true;
    if (/[a-z0-9]+\.(?:pay|ref|com|in|net|org|bank|upi|xyz)\b/i.test(tok)) return true;
    if (/^[a-z0-9]+(?:\.[a-z0-9]+)+$/i.test(tok)) return true;
    if (/^[a-z0-9]{8,}$/.test(tok)) return true;
    if (hasLongDigitRun(tok)) return true;
    return false;
  }

  function isNameLike(seg) {
    if (!seg) return false;
    var up = seg.toUpperCase();
    if (GENERIC[up]) return false;
    if (BANK_CODES[up]) return false;
    if (seg.indexOf('@') !== -1) return false;
    if (/[a-z0-9]+\.(?:pay|ref|com|in|net|org|bank|upi)\b/i.test(seg)) return false;
    if (/^[a-z0-9]+(?:\.[a-z0-9]+)+$/i.test(seg)) return false;
    if (hasLongDigitRun(seg)) return false;
    if (!/[A-Za-z]/.test(seg)) return false;
    if (/^[a-z0-9]{8,}$/.test(seg)) return false;
    var words = seg.split(' ').filter(Boolean);
    if (!words.length) return false;
    if (words.length === 1 && words[0].length < 3) return false;
    var first = words[0].toUpperCase();
    if (GENERIC[first] && words.length === 1) return false;
    return true;
  }

  function trimTrailingShort(seg) {
    var words = seg.split(' ').filter(Boolean);
    while (words.length > 1) {
      var last = words[words.length - 1].replace(/[^A-Za-z0-9]/g, '');
      if (last.length <= 2) { words.pop(); continue; }
      break;
    }
    return words.join(' ');
  }

  function smartCase(text) {
    if (!text) return '';
    var hasUpper = /[A-Z]/.test(text);
    var hasLower = /[a-z]/.test(text);
    if (hasUpper && hasLower) return text;
    var words = text.split(' ').filter(Boolean);
    return words.map(function (w) {
      if (/\d/.test(w)) return w;
      var up = w.toUpperCase();
      if (ACRONYMS[up]) return up;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(' ');
  }

  function truncate(text, max) {
    if (!text || text.length <= max) return text || '';
    var cut = text.slice(0, max - 1);
    var lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > 0) cut = cut.slice(0, lastSpace);
    cut = cut.replace(/[\s\-:;,.]+$/, '');
    if (!cut) cut = text.slice(0, max - 1).replace(/[\s\-:,.]+$/, '');
    return cut + ELLIPSIS;
  }

  function fallback(original, channel) {
    var cleaned = asString(original).replace(/\s+/g, ' ').trim();
    if (!cleaned) return result('', channel, false, original);
    return result(truncate(cleaned, MAX_FALLBACK), channel, false, original);
  }

  function extractFromSegments(base) {
    var rawSegments = base.split(/[\/\*|\n]+/);
    for (var i = 0; i < rawSegments.length; i++) {
      var seg = cleanSegment(rawSegments[i]);
      if (!isNameLike(seg)) continue;
      var trimmed = trimTrailingShort(seg);
      if (!trimmed) continue;
      var cased = smartCase(trimmed);
      if (!cased) continue;
      return truncate(cased, MAX_DISPLAY);
    }
    return null;
  }

  function extractFromTokens(base, allowPaymentWords) {
    var rawTokens = base.split(/[\s\/\*|]+/);
    var kept = [];
    var hasAlpha = false;
    for (var i = 0; i < rawTokens.length; i++) {
      var tok = cleanSegment(rawTokens[i]);
      if (!tok) continue;
      var up = tok.toUpperCase();
      if (BANK_CODES[up]) continue;
      var paymentWord = allowPaymentWords && (up === 'PAYMENT' || up === 'PAY' || up === 'PAYMENTS' || up === 'TRANSFER' || up === 'TRANSFERS');
      if (GENERIC[up] && !paymentWord) continue;
      if (looksLikeHandleToken(tok)) continue;
      if (!/[A-Za-z]/.test(tok)) {
        if (/^\d{1,4}$/.test(tok)) kept.push(tok);
        continue;
      }
      if (/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(tok)) continue;
      if (/\d/.test(tok) && tok.length >= 4 && !/^\d{4}$/.test(tok)) continue;
      hasAlpha = true;
      kept.push(tok);
    }
    if (!kept.length || !hasAlpha) return null;
    var phrase = kept.join(' ');
    var cased = smartCase(phrase);
    return cased ? truncate(cased, MAX_DISPLAY) : null;
  }

  function simplify(raw) {
    var original = asString(raw);
    var channel = detectChannel(original);
    if (!original.trim()) return result('', channel, false, original);
    var base = stripBoilerplate(original);
    if (!base) return fallback(original, channel);

    if (channel === 'ATM') {
      var atmDeposit = /\b(?:DEP|DEPOSIT)\b/i.test(base) && !/\b(?:WDL|WITHDRAWAL)\b/i.test(base);
      return result(atmDeposit ? 'ATM deposit' : 'ATM withdrawal', channel, true, original);
    }
    if (channel === 'Cash') {
      var cashDeposit = /\b(?:DEP|DEPOSIT)\b/i.test(base) && !/\b(?:WDL|WITHDRAWAL)\b/i.test(base);
      return result(cashDeposit ? 'Cash deposit' : 'Cash withdrawal', channel, true, original);
    }
    if (channel === 'Cheque') return result('Cheque', channel, true, original);
    if (isInterest(base)) return result('Bank interest', channel || 'Bank', true, original);
    if (isFees(base)) return result('Bank charges', channel || 'Bank', true, original);

    if (channel === 'UPI' || channel === 'Card') {
      var segDisplay = extractFromSegments(base);
      if (!segDisplay) segDisplay = extractFromTokens(base, false);
      if (segDisplay && segDisplay.length >= 2) return result(segDisplay, channel, true, original);
      return fallback(original, channel);
    }

    if (channel === 'NEFT' || channel === 'IMPS' || channel === 'RTGS') {
      var neftDisplay = extractFromTokens(base, true);
      if (neftDisplay && neftDisplay.length >= 2) return result(neftDisplay, channel, true, original);
      return fallback(original, channel);
    }

    return fallback(original, channel);
  }

  return { simplify: simplify };
});
