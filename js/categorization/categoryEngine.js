/* FinLens — categorization engine: rules, built-in cues, personal-transfer candidates, provenance */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../utils.js'), require('./rules.js'));
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.categoryEngine = factory(root.FinLens.utils, root.FinLens.rules);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (utils, rules) {
  'use strict';

  function getCategories(ref) {
    if (Array.isArray(ref)) {
      // An empty array means "no state/custom categories provided" → use defaults.
      return ref.length ? ref.slice() : rules.DEFAULT_CATEGORIES.slice();
    }
    var custom = (ref && ref.customCategories) || [];
    return rules.DEFAULT_CATEGORIES.concat(custom);
  }

  function categoryMap(ref) {
    var m = {};
    getCategories(ref).forEach(function (c) { m[c.id] = c; });
    return m;
  }

  function getCategory(id, ref) {
    if (!id) return null;
    return categoryMap(ref)[id] || null;
  }

  function isCompatible(category, direction) {
    if (!category || category.system || category.id === 'uncategorized') return false;
    if (direction === 'debit') return rules.DEBIT_KINDS.indexOf(category.kind) !== -1;
    if (direction === 'credit') return rules.CREDIT_KINDS.indexOf(category.kind) !== -1;
    return false;
  }

  function allowedCategoriesForDirection(direction, ref) {
    return getCategories(ref).filter(function (c) { return isCompatible(c, direction); }).sort(function (a, b) { return (a.order || 500) - (b.order || 500) || a.name.localeCompare(b.name); });
  }

  function directionOf(txn) {
    if ((txn.debitPaise || 0) > 0) return 'debit';
    if ((txn.creditPaise || 0) > 0) return 'credit';
    return null;
  }

  function containsPhrase(norm, phrase) {
    var p = utils.normalizeText(phrase);
    if (!p) return false;
    return (' ' + norm + ' ').indexOf(' ' + p + ' ') !== -1;
  }

  function findPhrase(norm, list) {
    for (var i = 0; i < (list || []).length; i++) {
      if (containsPhrase(norm, list[i])) return list[i];
    }
    return null;
  }

  function matchUserRule(rule, txn, categoriesRef) {
    if (!rule || rule.enabled === false) return false;
    var dir = directionOf(txn);
    if (!dir) return false;
    if (rule.direction && rule.direction !== 'any' && rule.direction !== dir) return false;
    var category = getCategory(rule.categoryId, categoriesRef);
    if (!isCompatible(category, dir)) return false;
    var desc = String(txn.description || '');
    var norm = utils.normalizeText(desc);
    var pattern = String(rule.pattern || '').trim();
    if (!pattern) return false;
    try {
      if (rule.match === 'equals') return norm === utils.normalizeText(pattern);
      if (rule.match === 'startsWith') return norm.indexOf(utils.normalizeText(pattern)) === 0;
      if (rule.match === 'regex') return new RegExp(pattern, 'i').test(desc);
      return containsPhrase(norm, pattern);
    } catch (e) { return false; }
  }

  function matchBuiltin(norm, txnDirection) {
    for (var i = 0; i < rules.BUILTIN_RULES.length; i++) {
      var r = rules.BUILTIN_RULES[i];
      if (r.direction !== 'any' && r.direction !== txnDirection) continue;
      var hit = findPhrase(norm, r.keywords);
      if (hit) return { rule: r, keyword: hit };
    }
    return null;
  }

  function isTransferLike(norm) {
    for (var i = 0; i < rules.TRANSFER_TOKENS.length; i++) {
      if (containsPhrase(norm, rules.TRANSFER_TOKENS[i])) return true;
    }
    for (var j = 0; j < rules.TRANSFER_PHRASES.length; j++) {
      if (containsPhrase(norm, rules.TRANSFER_PHRASES[j])) return true;
    }
    return false;
  }

  function detectCandidate(norm, direction) {
    if (!isTransferLike(norm)) return null;
    var familyCue = findPhrase(norm, rules.FAMILY_CUES);
    if (familyCue) {
      return {
        categoryId: null, suggestedCategoryId: 'family', status: 'needs_review', source: null, confidence: 'low',
        clarificationType: 'personal-transfer',
        reason: 'Transfer-like narration mentions "' + familyCue + '". Confirm whether this belongs to Family.'
      };
    }
    return {
      categoryId: null,
      suggestedCategoryId: direction === 'credit' ? 'personal-transfers-received' : 'personal-transfers',
      status: 'needs_review', source: null, confidence: 'low', clarificationType: 'personal-transfer',
      reason: direction === 'credit'
        ? 'Transfer-like credit with no explicit purpose. Confirm the suggested category if it is money received from a person.'
        : 'Transfer-like debit with no explicit purpose. Confirm the suggested category if this is money sent to a person.'
    };
  }

  function unknownDecision(direction) {
    return {
      categoryId: null, suggestedCategoryId: null, status: 'uncategorized', source: null, confidence: null,
      clarificationType: 'unknown', reason: 'No reliable rule matched. Choose a category.'
    };
  }

  /**
   * Categorize one transaction. Returns a decision object; does not mutate the transaction.
   * categoriesRef: state (with customCategories) or a category array.
   */
  function categorizeTransaction(txn, userRules, categoriesRef) {
    var dir = directionOf(txn);
    if (!dir) return { categoryId: null, suggestedCategoryId: null, status: 'uncategorized', source: null, confidence: null, clarificationType: 'unknown', reason: 'Transaction has no amount.' };
    var cmap = categoryMap(categoriesRef);
    var list = Array.isArray(userRules) ? userRules : [];
    for (var i = 0; i < list.length; i++) {
      var rule = list[i];
      if (matchUserRule(rule, txn, categoriesRef)) {
        return {
          categoryId: rule.categoryId, suggestedCategoryId: null, status: 'categorized', source: 'rule', confidence: 'high',
          clarificationType: null, reason: 'Matched saved rule "' + rule.pattern + '"'
        };
      }
    }
    var desc = String(txn.description || '');
    var norm = utils.normalizeText(desc);
    var builtin = matchBuiltin(norm, dir);
    if (builtin) {
      var cat = cmap[builtin.rule.categoryId];
      if (cat && isCompatible(cat, dir)) {
        return {
          categoryId: builtin.rule.categoryId, suggestedCategoryId: null, status: 'categorized', source: 'builtin',
          confidence: builtin.rule.confidence || 'high', clarificationType: null,
          reason: 'Matched built-in rule: ' + builtin.rule.label + ' ("' + builtin.keyword + '")'
        };
      }
    }
    var candidate = detectCandidate(norm, dir);
    if (candidate) return candidate;
    return unknownDecision(dir);
  }

  function applyDecision(txn, decision) {
    var d = decision || {};
    var categorized = d.status === 'categorized' && !!d.categoryId;
    return Object.assign({}, txn, {
      categoryId: categorized ? d.categoryId : null,
      categorySource: categorized ? (d.source || 'builtin') : null,
      source: categorized ? (d.source || 'builtin') : null,
      status: categorized ? 'categorized' : (d.status === 'needs_review' ? 'needs_review' : 'uncategorized'),
      categoryConfidence: d.confidence || null,
      categoryReason: d.reason || null,
      suggestedCategoryId: d.suggestedCategoryId || null,
      clarificationType: d.clarificationType || null,
      categorizedAt: categorized ? null : null
    });
  }

  function categorizeAll(transactions, userRules, categoriesRef) {
    return (transactions || []).map(function (t) { return applyDecision(t, categorizeTransaction(t, userRules, categoriesRef)); });
  }

  /**
   * Apply a user confirmation (or a newly applied rule) to a transaction. Never changes amounts or description.
   * clarificationType is kept as provenance so reports can list personal transfers after confirmation.
   */
  function applyUserCategory(txn, categoryId, categoriesRef, opts) {
    opts = opts || {};
    var dir = directionOf(txn);
    var category = getCategory(categoryId, categoriesRef);
    if (!dir || !isCompatible(category, dir)) return null;
    var source = opts.source === 'rule' ? 'rule' : 'user';
    var reason = opts.reason || (source === 'rule' ? 'Matched saved rule' : 'Set by user');
    return Object.assign({}, txn, {
      categoryId: categoryId,
      categorySource: source,
      source: source,
      status: 'categorized',
      categoryConfidence: 'high',
      categoryReason: reason,
      categorizedAt: opts.now || new Date().toISOString()
    });
  }

  function unresolveTransaction(txn, reason) {
    return Object.assign({}, txn, {
      categoryId: null, categorySource: null, source: null, status: 'uncategorized', categoryConfidence: null,
      categoryReason: reason || 'Category was removed. Choose a new category.',
      suggestedCategoryId: null, clarificationType: 'unknown', categorizedAt: null
    });
  }

  var STOP_WORDS = ['UPI', 'NEFT', 'IMPS', 'RTGS', 'RRN', 'REF', 'TXN', 'PAYMENT', 'PAY', 'PAID', 'TO', 'FROM', 'BY', 'FOR', 'CREDIT', 'DEBIT', 'DR', 'CR', 'BANK', 'ACCOUNT', 'TRANSFER', 'SENT', 'RECEIVED', 'ONLINE', 'MOBILE', 'NETBANKING', 'INB', 'ACH', 'NACH', 'POS', 'ATM', 'VIA', 'THE', 'AND', 'OF', 'ID', 'NO', 'MANDATE', 'COLLECT', 'REQUEST', 'SUCCESS', 'SUCCESSFUL', 'AUTOPAY', 'ECS', 'TRF', 'CHQ', 'CHEQUE', 'HDFC', 'ICIC', 'SBIN', 'UTIB', 'KKBK', 'YESB', 'IDFB', 'PUNB', 'BARB', 'CNRB', 'UBIN', 'IOBA', 'BKID', 'MAHB', 'FDRL', 'INDB', 'RATN', 'HSBC', 'CITI', 'SCBL', 'PAYTM', 'PHONEPE', 'GPAY', 'AMAZONPAY', 'OKAXIS', 'OKHDFCBANK', 'OKICICI', 'OKSBI', 'YBL', 'AXL'];

  function suggestRulePattern(description) {
    var desc = String(description || '');
    var tokens = desc.toUpperCase().match(/[A-Z][A-Z0-9]{2,}/g) || [];
    var filtered = tokens.filter(function (t) { return STOP_WORDS.indexOf(t) === -1 && !/^\d+$/.test(t); });
    var pool = filtered.length ? filtered : tokens;
    if (!pool.length) {
      var words = desc.trim().split(/\s+/).filter(Boolean);
      return words.length ? words[0].slice(0, 32) : '';
    }
    var best = pool[0];
    for (var i = 1; i < pool.length; i++) if (pool[i].length > best.length) best = pool[i];
    return best;
  }

  function validateRule(rule, categoriesRef) {
    if (!rule || typeof rule !== 'object') return { ok: false, error: 'Rule data is missing.' };
    var pattern = String(rule.pattern || '').trim();
    if (!pattern) return { ok: false, error: 'Enter a keyword or pattern to match.' };
    if (pattern.length > 200) return { ok: false, error: 'Pattern must be 200 characters or fewer.' };
    var match = rule.match || 'contains';
    if (['contains', 'equals', 'startsWith', 'regex'].indexOf(match) === -1) return { ok: false, error: 'Choose a valid match type.' };
    if (match === 'regex') {
      try { new RegExp(pattern, 'i'); } catch (e) { return { ok: false, error: 'Invalid regular expression: ' + e.message }; }
    }
    if (match !== 'regex' && !utils.normalizeText(pattern)) return { ok: false, error: 'Pattern must contain letters or numbers.' };
    var direction = rule.direction || 'any';
    if (['any', 'debit', 'credit'].indexOf(direction) === -1) return { ok: false, error: 'Choose a valid direction.' };
    var category = getCategory(rule.categoryId, categoriesRef);
    if (!category) return { ok: false, error: 'Choose a category.' };
    if (category.system) return { ok: false, error: 'Uncategorized is a system bucket and cannot be targeted by a rule.' };
    if (direction === 'debit' && !isCompatible(category, 'debit')) return { ok: false, error: '"' + category.name + '" can only be used for credit transactions. Change the direction or category.' };
    if (direction === 'credit' && !isCompatible(category, 'credit')) return { ok: false, error: '"' + category.name + '" can only be used for debit transactions. Change the direction or category.' };
    if (direction === 'any' && !isCompatible(category, 'debit') && !isCompatible(category, 'credit')) return { ok: false, error: 'This category cannot be used in a rule.' };
    return { ok: true, rule: { pattern: pattern, match: match, direction: direction, categoryId: rule.categoryId } };
  }

  function makeRule(fields) {
    fields = fields || {};
    return {
      id: fields.id || utils.uid('rule'),
      pattern: String(fields.pattern || '').trim(),
      match: fields.match || 'contains',
      direction: fields.direction || 'any',
      categoryId: fields.categoryId,
      createdAt: fields.createdAt || new Date().toISOString(),
      enabled: fields.enabled !== false
    };
  }

  /**
   * Apply one saved rule to unresolved transactions (status !== categorized). Returns new transactions array.
   */
  function applyRuleToTransactions(transactions, rule, categoriesRef, opts) {
    opts = opts || {};
    var now = opts.now || new Date().toISOString();
    var changed = 0;
    var out = (transactions || []).map(function (t) {
      if (t.status === 'categorized') return t;
      if (!matchUserRule(rule, t, categoriesRef)) return t;
      var updated = applyUserCategory(t, rule.categoryId, categoriesRef, { source: 'rule', reason: 'Matched saved rule "' + rule.pattern + '"', now: now });
      if (updated) { changed++; return updated; }
      return t;
    });
    return { transactions: out, changedCount: changed };
  }

  function validateCustomCategory(fields, categoriesRef, existingId) {
    var name = String(fields && fields.name || '').trim();
    if (!name) return { ok: false, error: 'Enter a category name.' };
    if (name.length > 40) return { ok: false, error: 'Category name must be 40 characters or fewer.' };
    var kind = fields.kind;
    if (rules.CUSTOM_KINDS.indexOf(kind) === -1) return { ok: false, error: 'Choose Expense, Income or Excluded.' };
    var color = fields.color;
    if (!/^#[0-9a-fA-F]{6}$/.test(color || '')) return { ok: false, error: 'Choose a valid color.' };
    var duplicate = getCategories(categoriesRef).some(function (c) { return c.id !== existingId && c.name.toLowerCase() === name.toLowerCase(); });
    if (duplicate) return { ok: false, error: 'A category named "' + name + '" already exists.' };
    return { ok: true, category: { name: name, kind: kind, color: color } };
  }

  function makeCustomCategory(fields) {
    return {
      id: fields.id || utils.uid('cat'),
      name: String(fields.name || '').trim(),
      kind: fields.kind,
      color: fields.color,
      order: typeof fields.order === 'number' ? fields.order : 300,
      builtin: false,
      description: fields.description || 'Custom category.'
    };
  }

  return {
    getCategories: getCategories, categoryMap: categoryMap, getCategory: getCategory,
    isCompatible: isCompatible, allowedCategoriesForDirection: allowedCategoriesForDirection,
    directionOf: directionOf, containsPhrase: containsPhrase, findPhrase: findPhrase,
    matchUserRule: matchUserRule, matchBuiltin: matchBuiltin, isTransferLike: isTransferLike, detectCandidate: detectCandidate,
    categorizeTransaction: categorizeTransaction, applyDecision: applyDecision, categorizeAll: categorizeAll,
    applyUserCategory: applyUserCategory, unresolveTransaction: unresolveTransaction,
    suggestRulePattern: suggestRulePattern, validateRule: validateRule, makeRule: makeRule,
    applyRuleToTransactions: applyRuleToTransactions, validateCustomCategory: validateCustomCategory, makeCustomCategory: makeCustomCategory
  };
});
