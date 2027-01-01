/* FinLens — default category registry and ordered built-in categorization cues (data only) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FinLens = root.FinLens || {};
    root.FinLens.rules = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PALETTE = [
    '#1e3a8a', '#1d4ed8', '#2563eb', '#0ea5e9', '#38bdf8', '#0e7490', '#0891b2', '#0f766e', '#0d9488', '#14b8a6', '#15803d', '#16a34a', '#22c55e', '#84cc16', '#64748b', '#475569', '#94a3b8', '#b45309', '#b91c1c', '#be123c'
  ];

  var DEFAULT_CATEGORIES = [
    { id: 'groceries', name: 'Groceries', kind: 'expense', color: '#16a34a', order: 10, builtin: true, description: 'Supermarkets & quick commerce' },
    { id: 'family', name: 'Family', kind: 'expense', color: '#0e7490', order: 20, builtin: true, description: 'Support for family' },
    { id: 'food-dining', name: 'Food & Dining', kind: 'expense', color: '#0ea5e9', order: 30, builtin: true, description: 'Restaurants & food delivery' },
    { id: 'rent', name: 'Rent', kind: 'expense', color: '#1e3a8a', order: 40, builtin: true, description: 'House rent' },
    { id: 'tiffin', name: 'Tiffin', kind: 'expense', color: '#0d9488', order: 50, builtin: true, description: 'Tiffin & mess services' },
    { id: 'travel', name: 'Travel', kind: 'expense', color: '#38bdf8', order: 60, builtin: true, description: 'Trains, flights, fuel & stays' },
    { id: 'uber-rapido', name: 'Uber / Rapido', kind: 'expense', color: '#0369a1', order: 70, builtin: true, description: 'Uber & Rapido rides' },
    { id: 'shopping', name: 'Shopping', kind: 'expense', color: '#475569', order: 80, builtin: true, description: 'Online & retail shopping' },
    { id: 'entertainment', name: 'Entertainment', kind: 'expense', color: '#1d4ed8', order: 90, builtin: true, description: 'Movies, events & games' },
    { id: 'bills-utilities', name: 'Bills & Utilities', kind: 'expense', color: '#0891b2', order: 100, builtin: true, description: 'Utilities, broadband & insurance' },
    { id: 'mobile-recharge', name: 'Mobile Recharge', kind: 'expense', color: '#2563eb', order: 110, builtin: true, description: 'Mobile plans & recharge' },
    { id: 'healthcare', name: 'Healthcare', kind: 'expense', color: '#b91c1c', order: 120, builtin: true, description: 'Pharmacy & medical care' },
    { id: 'personal-care', name: 'Personal Care', kind: 'expense', color: '#14b8a6', order: 130, builtin: true, description: 'Salon, beauty & fitness' },
    { id: 'education', name: 'Education', kind: 'expense', color: '#1e40af', order: 140, builtin: true, description: 'Fees & courses' },
    { id: 'subscriptions', name: 'Subscriptions', kind: 'expense', color: '#0f766e', order: 150, builtin: true, description: 'Streaming & software plans' },
    { id: 'atm-withdrawals', name: 'ATM Withdrawals', kind: 'expense', color: '#64748b', order: 160, builtin: true, description: 'Cash withdrawals' },
    { id: 'personal-transfers', name: 'Personal Transfers', kind: 'expense', color: '#0e7490', order: 170, builtin: true, description: 'Money sent to people' },
    { id: 'other-expenses', name: 'Other Expenses', kind: 'expense', color: '#94a3b8', order: 180, builtin: true, description: 'Miscellaneous spending' },

    { id: 'salary', name: 'Salary', kind: 'income', color: '#15803d', order: 210, builtin: true, description: 'Salary & wages' },
    { id: 'freelance-other-income', name: 'Freelance / Other Income', kind: 'income', color: '#22c55e', order: 220, builtin: true, description: 'Freelance & side income' },
    { id: 'bank-interest', name: 'Bank Interest', kind: 'income', color: '#84cc16', order: 230, builtin: true, description: 'Interest credited by the bank' },
    { id: 'other-credits', name: 'Other Credits', kind: 'income', color: '#34d399', order: 270, builtin: true, description: 'Other income you confirm' },

    { id: 'refunds', name: 'Refunds', kind: 'refund', color: '#0d9488', order: 240, builtin: true, description: 'Money back — not income' },
    { id: 'reimbursements', name: 'Reimbursements', kind: 'reimbursement', color: '#60a5fa', order: 250, builtin: true, description: 'Expense claims — not income' },
    { id: 'personal-transfers-received', name: 'Personal Transfers Received', kind: 'transfer-in', color: '#0891b2', order: 260, builtin: true, description: 'Money from people — not income' },

    { id: 'internal-transfer', name: 'Transfer Between Own Accounts', kind: 'excluded', color: '#64748b', order: 280, builtin: true, description: 'Your own-account transfers' },

    { id: 'uncategorized', name: 'Uncategorized', kind: 'system', color: '#cbd5e1', order: 999, builtin: true, system: true, description: 'System status (not assignable)' }
  ];

  // Ordered built-in rules. Matching uses normalized phrases (whole-word sequence) on the narration.
  var BUILTIN_RULES = [
    { id: 'internal-transfer', categoryId: 'internal-transfer', direction: 'any', label: 'own-account transfer', confidence: 'high', keywords: ['self transfer', 'own account', 'own accounts', 'own a c', 'own acct', 'to self', 'from self', 'transfer to self', 'transfer from self', 'my account', 'internal transfer', 'self neft', 'self imps', 'sweep to', 'sweep from', 'own savings account', 'own salary account'] },
    { id: 'salary', categoryId: 'salary', direction: 'credit', label: 'salary credit', confidence: 'high', keywords: ['salary', 'sal cr', 'sal credit', 'payroll', 'wages', 'stipend'] },
    { id: 'bank-interest', categoryId: 'bank-interest', direction: 'credit', label: 'bank interest credit', confidence: 'high', keywords: ['interest', 'int pd', 'interest credit', 'interest earned', 'interest received', 'credit interest', 'savings interest', 'fd interest', 'int credit'] },
    { id: 'reimbursements', categoryId: 'reimbursements', direction: 'credit', label: 'reimbursement credit', confidence: 'high', keywords: ['reimburse', 'reimbursed', 'reimbursement', 'expense claim', 'claim settled', 'medical claim', 'insurance claim'] },
    { id: 'refunds', categoryId: 'refunds', direction: 'credit', label: 'refund or reversal credit', confidence: 'high', keywords: ['refund', 'refunded', 'reversal', 'reversed', 'chargeback', 'failed txn', 'failed transaction', 'txn failed', 'returned', 'return credit', 'purchase return', 'refund credit'] },
    { id: 'rent', categoryId: 'rent', direction: 'debit', label: 'rent payment', confidence: 'high', keywords: ['rent', 'house rent', 'rent payment', 'monthly rent', 'rent to landlord'] },
    { id: 'tiffin', categoryId: 'tiffin', direction: 'debit', label: 'tiffin or mess payment', confidence: 'high', keywords: ['tiffin', 'tiffin service', 'tiffinwala', 'tiffin charges', 'lunch tiffin', 'mess', 'mess bill'] },
    { id: 'groceries', categoryId: 'groceries', direction: 'debit', label: 'grocery or quick-commerce grocery', confidence: 'high', keywords: ['blinkit', 'zepto', 'instamart', 'swiggy instamart', 'bigbasket', 'big basket', 'dmart', 'd mart', 'reliance fresh', 'reliance smart', 'more retail', 'spencers', 'nature s basket', 'grofers', 'licious', 'country delight', 'grocery', 'groceries', 'supermarket', 'kirana', 'vegetables', 'fruits', 'fruit', 'milk', 'dairy', 'amul', 'mother dairy', 'safal', 'fresh produce'] },
    { id: 'bills-utilities', categoryId: 'bills-utilities', direction: 'debit', label: 'utility or bill payment', confidence: 'high', keywords: ['electricity', 'electric bill', 'electricity bill', 'electricity charges', 'power bill', 'water bill', 'water charges', 'gas bill', 'gas charges', 'piped gas', 'lpg', 'indane', 'hp gas', 'broadband', 'wifi', 'wi fi', 'internet', 'fiber', 'fibre', 'dth', 'tata sky', 'dish tv', 'bescom', 'mseb', 'tata power', 'adani electricity', 'torrent power', 'municipal', 'property tax', 'maintenance', 'society maintenance', 'insurance', 'lic', 'policy premium', 'airtel xstream', 'xstream', 'jio fiber', 'landline', 'utility', 'utilities'] },
    { id: 'subscriptions', categoryId: 'subscriptions', direction: 'debit', label: 'subscription or membership', confidence: 'high', keywords: ['netflix', 'spotify', 'prime video', 'amazon prime', 'hotstar', 'disney', 'disney hotstar', 'youtube premium', 'google one', 'icloud', 'adobe', 'microsoft 365', 'canva', 'chatgpt', 'openai', 'subscription', 'subscriptions', 'membership', 'annual plan', 'zee5', 'sonyliv', 'sony liv', 'jio cinema', 'apple music', 'apple tv', 'google play pass', 'dropbox', 'notion', 'linkedin premium'] },
    { id: 'mobile-recharge', categoryId: 'mobile-recharge', direction: 'debit', label: 'mobile recharge or mobile bill', confidence: 'high', keywords: ['recharge', 'mobile recharge', 'prepaid', 'postpaid', 'mobile bill', 'jio', 'airtel', 'vodafone', 'idea cellular', 'bsnl', 'vi recharge', 'sim card', 'data pack', 'talktime', 'mobile plan'] },
    { id: 'uber-rapido', categoryId: 'uber-rapido', direction: 'debit', label: 'Uber or Rapido ride', confidence: 'high', keywords: ['uber', 'uber india', 'uber ride', 'rapido', 'rapido bike', 'rapido auto'] },
    { id: 'travel', categoryId: 'travel', direction: 'debit', label: 'travel booking or transport', confidence: 'high', keywords: ['irctc', 'indian railway', 'indian railways', 'railway', 'railways', 'flight', 'flight booking', 'airline', 'airlines', 'indigo', 'air india', 'vistara', 'spicejet', 'akasa', 'makemytrip', 'make my trip', 'goibibo', 'yatra', 'cleartrip', 'redbus', 'red bus', 'abhibus', 'oyo', 'oyo rooms', 'resort', 'airbnb', 'booking com', 'travel', 'travels', 'tour', 'tours', 'passport', 'metro rail', 'metro card', 'delhi metro', 'metro recharge', 'fastag', 'toll', 'toll plaza', 'petrol', 'diesel', 'fuel', 'hpcl', 'iocl', 'bpcl', 'parking'] },
    { id: 'food-dining', categoryId: 'food-dining', direction: 'debit', label: 'restaurant or food delivery', confidence: 'high', keywords: ['swiggy', 'zomato', 'eatfit', 'dominos', 'domino s', 'pizza hut', 'mcdonald', 'mcdonalds', 'kfc', 'burger king', 'subway', 'restaurant', 'restaurants', 'cafe', 'cafeteria', 'coffee', 'starbucks', 'cafe coffee day', 'ccd', 'barbeque', 'barbecue', 'biryani', 'bakery', 'food', 'foods', 'food court', 'dining', 'eatery', 'freshmenu', 'faasos', 'behrouz', 'juice', 'juice center', 'tea stall', 'canteen'] },
    { id: 'entertainment', categoryId: 'entertainment', direction: 'debit', label: 'entertainment', confidence: 'high', keywords: ['bookmyshow', 'book my show', 'pvr', 'inox', 'cinepolis', 'cinema', 'cinemas', 'movie', 'movies', 'theatre', 'theater', 'gaming', 'steam games', 'playstation', 'xbox', 'concert', 'event ticket', 'amusement', 'water park', 'zoo'] },
    { id: 'healthcare', categoryId: 'healthcare', direction: 'debit', label: 'healthcare', confidence: 'high', keywords: ['pharmacy', 'pharmacies', 'medical', 'medical store', 'hospital', 'hospitals', 'clinic', 'doctor', 'apollo pharmacy', 'apollo hospital', 'pharmeasy', 'netmeds', '1mg', 'tata 1mg', 'practo', 'diagnostic', 'diagnostics', 'pathology', 'lab test', 'dental', 'dentist', 'pharma', 'medplus', 'fortis', 'manipal', 'thyrocare', 'health checkup', 'lal pathlabs', 'dr lal', 'max hospital'] },
    { id: 'personal-care', categoryId: 'personal-care', direction: 'debit', label: 'personal care or fitness', confidence: 'high', keywords: ['salon', 'salons', 'spa', 'barber', 'haircut', 'hair cut', 'grooming', 'nykaa', 'purplle', 'mamaearth', 'beardo', 'bombay shaving', 'gym', 'gymnasium', 'fitness', 'cult fit', 'cultfit', 'yoga studio'] },
    { id: 'education', categoryId: 'education', direction: 'debit', label: 'education', confidence: 'high', keywords: ['tuition', 'tuition fee', 'tuition fees', 'school fee', 'school fees', 'college fee', 'college fees', 'university', 'course', 'courses', 'udemy', 'coursera', 'byju', 'byjus', 'unacademy', 'vedantu', 'physicswallah', 'exam fee', 'exam fees', 'education', 'stationery', 'book store', 'bookstore'] },
    { id: 'shopping', categoryId: 'shopping', direction: 'debit', label: 'shopping', confidence: 'high', keywords: ['amazon', 'amazon india', 'flipkart', 'myntra', 'ajio', 'meesho', 'tatacliq', 'snapdeal', 'decathlon', 'ikea', 'croma', 'reliance digital', 'vijay sales', 'lifestyle', 'westside', 'pantaloons', 'max fashion', 'zara', 'h m', 'uniqlo', 'shoppers stop', 'shopping', 'shopping mall', 'mall'] },
    { id: 'atm-withdrawals', categoryId: 'atm-withdrawals', direction: 'debit', label: 'ATM cash withdrawal', confidence: 'high', keywords: ['atm', 'atm withdrawal', 'atm wdl', 'atm cash', 'cash withdrawal', 'cash wdl', 'cwdr'] },
    { id: 'other-credits', categoryId: 'other-credits', direction: 'credit', label: 'explicit other credit', confidence: 'medium', keywords: ['cashback', 'cash back', 'reward', 'rewards', 'reward points', 'dividend', 'dividends'] }
  ];

  var FAMILY_CUES = ['family', 'father', 'mother', 'parents', 'brother', 'sister', 'wife', 'husband', 'son', 'daughter', 'home expense', 'mummy', 'papa', 'mom', 'dad'];
  var TRANSFER_TOKENS = ['upi', 'neft', 'imps', 'rtgs', 'mmt', 'p2p'];
  var TRANSFER_PHRASES = ['transfer to', 'transferred to', 'sent to', 'received from', 'money transfer', 'fund transfer', 'send money', 'transfer from'];

  var INCOME_KINDS = ['income'];
  var CREDIT_KINDS = ['income', 'refund', 'reimbursement', 'transfer-in', 'excluded'];
  var DEBIT_KINDS = ['expense', 'excluded'];
  var CUSTOM_KINDS = ['expense', 'income', 'excluded'];

  return {
    PALETTE: PALETTE, DEFAULT_CATEGORIES: DEFAULT_CATEGORIES, BUILTIN_RULES: BUILTIN_RULES,
    FAMILY_CUES: FAMILY_CUES, TRANSFER_TOKENS: TRANSFER_TOKENS, TRANSFER_PHRASES: TRANSFER_PHRASES,
    INCOME_KINDS: INCOME_KINDS, CREDIT_KINDS: CREDIT_KINDS, DEBIT_KINDS: DEBIT_KINDS, CUSTOM_KINDS: CUSTOM_KINDS
  };
});
