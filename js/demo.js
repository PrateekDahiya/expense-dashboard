/* FinLens — optional sample data (three coherent months, clearly flagged as sample) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./utils.js'), require('./categorization/categoryEngine.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.demo = factory(root.FinLens.utils, root.FinLens.categoryEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, categoryEngine) {
  'use strict';

  // rows: [day, description, debitRupees, creditRupees, overrideCategoryId | null]
  // An overrideCategoryId marks a clarification the sample user already confirmed.
  var SAMPLE_MONTHS = [
    {
      monthKey: '2025-10', opening: 42500, fileName: 'Sample_HDFC_Oct_2025.csv',
      rows: [
        [1, 'NEFT CR SALARY OCT 2025 ACME CORP', 0, 85000, null],
        [2, 'UPI/DR/410001/RENT/HOUSE OWNER/HDFC', 18000, 0, null],
        [3, 'UPI/DR/410002/TIFFIN SERVICE/YESB', 3000, 0, null],
        [5, 'UPI/DR/410003/BLINKIT/YESB', 2350, 0, null],
        [7, 'UPI/DR/410004/SWIGGY/YESB', 540, 0, null],
        [8, 'UPI/DR/410005/UBER INDIA/YESB', 260, 0, null],
        [9, 'UPI/DR/410006/RAPIDO/YESB', 85, 0, null],
        [10, 'UPI/DR/410007/IRCTC/PAYMENT', 1480, 0, null],
        [11, 'UPI/DR/410008/BESCOM ELECTRICITY BILL', 1320, 0, null],
        [12, 'UPI/DR/410009/JIO RECHARGE', 599, 0, null],
        [13, 'UPI/DR/410010/NETFLIX/YESB', 649, 0, null],
        [14, 'UPI/DR/410011/APOLLO PHARMACY', 420, 0, null],
        [15, 'UPI/DR/410012/MYNTRA/YESB', 1899, 0, null],
        [16, 'UPI/DR/410013/BOOKMYSHOW', 500, 0, null],
        [17, 'UPI/DR/410014/RAHUL SHARMA/HDFC/PAYMENT', 1500, 0, 'personal-transfers'],
        [18, 'UPI/CR/410015/PRIYA NAIR/SBI/CREDIT', 0, 2000, 'personal-transfers-received'],
        [19, 'ATM WDL/CASH WITHDRAWAL/HDFC ATM', 2000, 0, null],
        [20, 'NEFT CR INTEREST CREDIT', 0, 320, null],
        [21, 'UPI/CR/410016/AMAZON REFUND', 0, 899, null],
        [22, 'UPI/CR/410017/ACME CORP REIMBURSEMENT', 0, 600, null],
        [24, 'UPI/DR/410018/URBAN SALON', 350, 0, null],
        [25, 'UPI/DR/410020/ZOMATO', 380, 0, null],
        [26, 'UPI/DR/410021/BIGBASKET', 1675, 0, null],
        [28, 'NEFT CR FREELANCE PROJECT PAYMENT', 0, 8000, 'freelance-other-income'],
        [29, 'UPI/DR/410022/CULT FIT', 999, 0, null]
      ]
    },
    {
      monthKey: '2025-11', opening: null, fileName: 'Sample_HDFC_Nov_2025.csv',
      rows: [
        [1, 'NEFT CR SALARY NOV 2025 ACME CORP', 0, 85000, null],
        [2, 'UPI/DR/411001/RENT/HOUSE OWNER/HDFC', 18000, 0, null],
        [3, 'UPI/DR/411002/TIFFIN SERVICE/YESB', 3000, 0, null],
        [5, 'UPI/DR/411003/BLINKIT/YESB', 2800, 0, null],
        [7, 'UPI/DR/411004/SWIGGY/YESB', 710, 0, null],
        [8, 'UPI/DR/411005/UBER INDIA/YESB', 310, 0, null],
        [9, 'UPI/DR/411006/RAPIDO/YESB', 120, 0, null],
        [10, 'UPI/DR/411007/IRCTC/PAYMENT', 2350, 0, null],
        [11, 'UPI/DR/411008/BESCOM ELECTRICITY BILL', 1450, 0, null],
        [12, 'UPI/DR/411009/AIRTEL RECHARGE', 749, 0, null],
        [13, 'UPI/DR/411010/NETFLIX/YESB', 649, 0, null],
        [14, 'UPI/DR/411011/APOLLO PHARMACY', 680, 0, null],
        [15, 'UPI/DR/411012/MYNTRA/YESB', 2250, 0, null],
        [16, 'UPI/DR/411013/BOOKMYSHOW', 700, 0, null],
        [17, 'UPI/DR/411014/RAHUL SHARMA/HDFC/PAYMENT', 2000, 0, 'personal-transfers'],
        [18, 'UPI/CR/411015/PRIYA NAIR/SBI/CREDIT', 0, 1500, 'personal-transfers-received'],
        [19, 'ATM WDL/CASH WITHDRAWAL/HDFC ATM', 2000, 0, null],
        [20, 'NEFT CR INTEREST CREDIT', 0, 330, null],
        [21, 'UPI/CR/411016/AMAZON REFUND', 0, 1299, null],
        [22, 'UPI/CR/411017/ACME CORP REIMBURSEMENT', 0, 600, null],
        [24, 'UPI/DR/411018/URBAN SALON', 500, 0, null],
        [25, 'UPI/DR/411020/ZOMATO', 420, 0, null],
        [26, 'UPI/DR/411021/BIGBASKET', 2100, 0, null],
        [27, 'UPI/DR/411022/DECATHLON', 1499, 0, null],
        [28, 'NEFT CR FREELANCE PROJECT PAYMENT', 0, 9500, 'freelance-other-income'],
        [29, 'UPI/DR/411023/CULT FIT', 999, 0, null]
      ]
    },
    {
      monthKey: '2025-12', opening: null, fileName: 'Sample_HDFC_Dec_2025.csv',
      rows: [
        [1, 'NEFT CR SALARY DEC 2025 ACME CORP', 0, 85000, null],
        [2, 'UPI/DR/412001/RENT/HOUSE OWNER/HDFC', 18000, 0, null],
        [3, 'UPI/DR/412002/TIFFIN SERVICE/YESB', 3000, 0, null],
        [5, 'UPI/DR/412003/BLINKIT/YESB', 3200, 0, null],
        [6, 'UPI/DR/412004/SWIGGY INSTAMART/YESB', 1450, 0, null],
        [7, 'UPI/DR/412005/SWIGGY/YESB', 640, 0, null],
        [8, 'UPI/DR/412006/UBER INDIA/YESB', 275, 0, null],
        [9, 'UPI/DR/412007/RAPIDO/YESB', 95, 0, null],
        [10, 'UPI/DR/412008/IRCTC/PAYMENT', 1780, 0, null],
        [11, 'UPI/DR/412009/BESCOM ELECTRICITY BILL', 1490, 0, null],
        [12, 'UPI/DR/412010/AIRTEL RECHARGE', 799, 0, null],
        [13, 'UPI/DR/412011/NETFLIX/YESB', 649, 0, null],
        [14, 'UPI/DR/412012/APOLLO PHARMACY', 560, 0, null],
        [15, 'UPI/DR/412013/MYNTRA/YESB', 2699, 0, null],
        [16, 'UPI/DR/412014/BOOKMYSHOW', 900, 0, null],
        [17, 'UPI/DR/412015/RAHUL SHARMA/HDFC/PAYMENT', 1500, 0, null],
        [18, 'UPI/CR/412016/PRIYA NAIR/SBI/CREDIT', 0, 1200, null],
        [19, 'POS/412017/ABC LOCAL STORE', 350, 0, null],
        [20, 'ATM WDL/CASH WITHDRAWAL/HDFC ATM', 2500, 0, null],
        [21, 'NEFT CR INTEREST CREDIT', 0, 340, null],
        [22, 'UPI/CR/412018/AMAZON REFUND', 0, 1599, null],
        [23, 'UPI/CR/412019/ACME CORP REIMBURSEMENT', 0, 750, null],
        [24, 'UPI/DR/412020/URBAN SALON', 450, 0, null],
        [25, 'UPI/DR/412021/ZOMATO', 520, 0, null],
        [26, 'UPI/DR/412022/BIGBASKET', 1890, 0, null],
        [27, 'UPI/DR/412023/DECATHLON', 1299, 0, null],
        [28, 'NEFT CR FREELANCE PROJECT PAYMENT', 0, 9000, 'freelance-other-income'],
        [29, 'UPI/DR/412024/CULT FIT', 999, 0, null]
      ]
    }
  ];

  function buildSampleState() {
    var statements = [];
    var prevClosing = null;
    SAMPLE_MONTHS.forEach(function (def) {
      var opening = def.opening !== null ? def.opening * 100 : prevClosing;
      var raw = def.rows.map(function (r, idx) {
        var date = def.monthKey + '-' + utils.pad2(r[0]);
        return categoryEngine.applyDecision(
          requireMake({
            id: 'txn_sample_' + def.monthKey.replace('-', '_') + '_' + String(idx + 1).padStart(3, '0'),
            date: date, dateRaw: utils.formatDate(date), description: r[1],
            debitPaise: Math.round(r[2] * 100), creditPaise: Math.round(r[3] * 100), isSample: true
          }),
          { status: 'uncategorized', categoryId: null, source: null, confidence: null, reason: null, clarificationType: 'unknown' }
        );
      });
      var txns = categoryEngine.categorizeAll(raw, [], { customCategories: [] });
      txns = txns.map(function (t, idx) {
        var overrideCat = def.rows[idx][4];
        if (overrideCat) {
          var updated = categoryEngine.applyUserCategory(t, overrideCat, [], { source: 'user', now: def.monthKey + '-' + utils.pad2(def.rows[idx][0]) + 'T10:00:00.000Z' });
          return updated || t;
        }
        return t;
      });
      var bal = opening;
      txns.forEach(function (t) {
        bal += t.creditPaise - t.debitPaise;
        t.balancePaise = bal;
        t.balanceRaw = (bal / 100).toFixed(2);
        t.statementId = 'st_sample_' + def.monthKey.replace('-', '_');
        t.monthKey = def.monthKey;
        delete t.balanceFor;
      });
      var range = utils.monthRange(def.monthKey);
      statements.push({
        id: 'st_sample_' + def.monthKey.replace('-', '_'),
        fileName: def.fileName, format: 'csv', fileSize: 0, importedAt: '2026-01-02T09:00:00.000Z',
        parser: 'sample/demo', isSample: true,
        meta: {
          reportMonth: def.monthKey, periodFrom: range.from, periodTo: range.to,
          bankName: 'HDFC Bank', accountLabel: 'HDFC Bank ••••4821',
          openingBalancePaise: opening, openingBalanceSource: 'statement',
          closingBalancePaise: bal, closingBalanceSource: 'statement', multiMonth: false
        },
        transactions: txns,
        extraction: { warnings: [], rowIssues: [], pages: null, sheetName: null, layout: 'sample/demo' }
      });
      prevClosing = bal;
    });
    return {
      schemaVersion: 1, statements: statements, customCategories: [], rules: [],
      settings: { theme: 'system', dateOrder: 'DMY', activeMonth: '2025-12', accountLabel: 'Sample profile' }
    };
  }

  function requireMake(fields) {
    // Local copy of the base transaction shape so demo.js does not depend on parser modules.
    return {
      id: fields.id, statementId: null, monthKey: null, date: fields.date, dateRaw: fields.dateRaw,
      description: fields.description, debitPaise: fields.debitPaise, creditPaise: fields.creditPaise,
      balancePaise: null, balanceRaw: null, reference: null, raw: { sample: true },
      categoryId: null, categorySource: null, categoryConfidence: null, categoryReason: null,
      suggestedCategoryId: null, clarificationType: null, status: 'uncategorized', source: null, categorizedAt: null,
      duplicateSuspect: false, duplicateOf: null, included: true, isSample: true
    };
  }

  return { buildSampleState: buildSampleState, SAMPLE_MONTHS: SAMPLE_MONTHS };
});
