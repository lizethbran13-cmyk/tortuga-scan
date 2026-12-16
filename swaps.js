/*
 * Cleaner swaps from the catalog already on the phone.
 * Kind comes from the product name. A missing kind, or a kind with
 * nothing in Eat as you like, does not borrow a different food.
 * Works in the browser (window.TortugaSwaps) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaSwaps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KINDS = [
    { id: 'peanut-butter', label: 'peanut butter', re: /peanut butter/ },
    { id: 'cracker', label: 'cracker', re: /\bcrackers?\b/ },
    { id: 'cereal', label: 'cereal', re: /\b(cereals?|cheerios|granola|oatmeal|muesli)\b/ },
    { id: 'yogurt', label: 'yogurt', re: /\b(yogurts?|yoghurt)\b/ },
    { id: 'cookie', label: 'cookie', re: /\bcookies?\b/ },
    { id: 'chip', label: 'chip', re: /\b(potato chips|tortilla chips|chips)\b/ },
    { id: 'pasta', label: 'pasta', re: /\b(pasta|spaghetti|noodles?)\b/ },
    { id: 'bread', label: 'bread', re: /\bbreads?\b/ },
    { id: 'butter', label: 'butter', re: /\bbutter\b/ },
    { id: 'oil', label: 'cooking oil', re: /\b(oils?|cooking spray)\b/ },
    { id: 'cheese', label: 'cheese', re: /\b(cheese|cheddar)\b/ },
    { id: 'milk', label: 'milk', re: /\bmilks?\b|\boatmilk\b|\balmondmilk\b/ },
    { id: 'chicken', label: 'chicken', re: /\bchicken\b/ },
    { id: 'turkey', label: 'turkey', re: /\bturkey\b/ },
    { id: 'chocolate', label: 'chocolate', re: /\bchocolate\b/ },
    { id: 'soap', label: 'soap', re: /\b(soap|savon)\b/ },
    { id: 'detergent', label: 'detergent', re: /\b(detergent|laundry)\b/ }
  ];

  function fold(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function kindOf(name, brand) {
    var text = fold(name + ' ' + (brand || ''));
    for (var i = 0; i < KINDS.length; i++) {
      if (KINDS[i].re.test(text)) return { id: KINDS[i].id, label: KINDS[i].label };
    }
    return null;
  }

  function scoreOf(product) {
    var grade = product && product.grade;
    if (!grade || grade.score == null || grade.score !== grade.score) return null;
    return grade.score;
  }

  function find(product, foods, household) {
    product = product || {};
    var kind = kindOf(product.name, product.brand);
    if (!kind) {
      return {
        kind: null,
        items: [],
        note: 'I can’t tell what kind of food this is from the name, so I won’t guess a swap.'
      };
    }
    var pool = kind.id === 'soap' || kind.id === 'detergent' ? (household || []) : (foods || []);
    var code = String(product.code || product.barcode || '');
    var same = pool.filter(function (row) {
      if (!row || scoreOf(row) == null) return false;
      if (code && String(row.barcode || row.code || '') === code) return false;
      var other = kindOf(row.name, row.brand);
      return other && other.id === kind.id && scoreOf(row) >= 60;
    }).sort(function (a, b) { return scoreOf(b) - scoreOf(a); });
    if (!same.length) {
      return {
        kind: kind,
        items: [],
        note: 'I don’t have a ' + kind.label + ' in Eat as you like (60 or up) in the catalog. I won’t suggest a different kind of food.'
      };
    }
    return {
      kind: kind,
      items: same.slice(0, 3).map(function (row) {
        return {
          name: row.name,
          brand: row.brand || '',
          code: String(row.barcode || row.code || ''),
          score: scoreOf(row),
          bandLabel: (row.grade && (row.grade.bandLabel || row.grade.band)) || ''
        };
      }),
      note: ''
    };
  }

  return { kindOf: kindOf, find: find, KINDS: KINDS.map(function (k) { return { id: k.id, label: k.label }; }) };
});
