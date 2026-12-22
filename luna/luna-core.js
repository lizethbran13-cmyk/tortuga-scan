/*
 * Luna core. Reuses Tortuga Scan's rules.js and swaps.js.
 * Does not change scoring. Approved means a Tortuga verified store pick.
 * Works in the browser (window.LunaCore) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../rules.js'), require('../swaps.js'));
  } else {
    root.LunaCore = factory(root.ScoutRules, root.TortugaSwaps);
  }
})(typeof self !== 'undefined' ? self : this, function (R, Swaps) {
  'use strict';

  var PREFS_KEY = 'luna.prefs.v1';
  var GOALS_KEY = 'luna.goals.v1';
  var SCANS_KEY = 'luna.scans.v1';
  var CHAT_KEY = 'luna.chat.v1';

  var ALLERGENS = [
    { id: 'milk', label: 'Milk', re: /\b(milk|whey|casein|lactose|butter|cream|cheese|yogurt|yoghurt|ghee|buttermilk)\b/ },
    { id: 'eggs', label: 'Eggs', re: /\b(eggs?|albumin|mayonnaise|mayo)\b/ },
    { id: 'peanuts', label: 'Peanuts', re: /\b(peanuts?|groundnuts?|arachis)\b/ },
    { id: 'tree-nuts', label: 'Tree nuts', re: /\b(almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|brazil nuts?|pine nuts?|tree nuts?)\b/ },
    { id: 'soy', label: 'Soy', re: /\b(soy|soya|soybean|soybeans|tofu|edamame|miso|tempeh)\b/ },
    { id: 'wheat', label: 'Wheat / gluten grains', re: /\b(wheat|barley|rye|spelt|farro|durum|semolina|triticale|gluten)\b/ },
    { id: 'fish', label: 'Fish', re: /\b(fish|anchov(?:y|ies)|salmon|tuna|cod|sardines?|trout|bass)\b/ },
    { id: 'shellfish', label: 'Shellfish', re: /\b(shellfish|shrimp|prawns?|crab|lobster|crayfish|crawfish|mussels?|clams?|oysters?|scallops?)\b/ },
    { id: 'sesame', label: 'Sesame', re: /\b(sesame|tahini)\b/ }
  ];

  var AVOID = [
    { id: 'seedOils', label: 'Seed oils', kind: 'grade' },
    { id: 'dyes', label: 'Artificial dyes', kind: 'grade' },
    { id: 'sweeteners', label: 'Artificial sweeteners', kind: 'grade' },
    { id: 'naturalFlavors', label: 'Natural flavors', kind: 'grade' },
    { id: 'gums', label: 'Gums and carrageenan', kind: 'grade' },
    { id: 'soyAvoid', label: 'Soy ingredients', kind: 'grade', gradeId: 'soy' },
    { id: 'fragrance', label: 'Fragrance in household products', kind: 'household' },
    { id: 'addedSugar', label: 'Added sugar', kind: 'grade-label', match: /added sugar/i }
  ];

  function fold(text) {
    return R.normalize(text);
  }

  function validGtin(code) {
    code = String(code || '').replace(/\D/g, '');
    if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
    var digits = code.split('').map(Number), check = digits.pop(), sum = 0;
    digits.reverse().forEach(function (d, i) { sum += d * (i % 2 === 0 ? 3 : 1); });
    return (10 - (sum % 10)) % 10 === check;
  }

  function defaultPrefs() {
    return { onboarded: false, name: '', allergens: [], avoid: [] };
  }

  function defaultGoals() {
    return {
      items: [
        { id: 'scan-today', title: 'Scan one product today', doneDates: [] },
        { id: 'eat-pick', title: 'Choose an Eat as you like product', doneDates: [] },
        { id: 'skip-flag', title: 'Skip a product that hits my avoid list', doneDates: [] }
      ]
    };
  }

  function gradeProduct(product) {
    product = product || {};
    if (!product.ingredients) {
      return { score: null, pass: false, band: { id: 'unknown', label: 'No ingredient list' }, deductions: [], categories: [] };
    }
    if (product.kind === 'household') return R.gradeHousehold(product.ingredients);
    var nuts = product.nutriments || {};
    return R.grade(product.ingredients, {
      novaGroup: product.nova != null ? product.nova : product.novaGroup,
      sugars100g: nuts.sugars100g != null ? nuts.sugars100g : product.sugars100g,
      productName: product.name,
      brand: product.brand,
      labels: product.labels,
      labelsTags: product.labelsTags,
      badges: product.badges
    });
  }

  function categoryOf(product) {
    product = product || {};
    if (product.kind === 'household' || product.category) {
      return product.category || 'Household';
    }
    var named = fold(product.name);
    if (/\bmayo(?:nnaise)?\b/.test(named)) return 'Mayo';
    if (/\bsmoothies?\b/.test(named)) return 'Smoothie';
    if (/\bpuffs?\b/.test(named)) return 'Puffs';
    var kind = Swaps.kindOf(product.name, product.brand);
    if (kind) return kind.label.charAt(0).toUpperCase() + kind.label.slice(1);
    return 'Other food';
  }

  function allergenHits(ingredients, allergenIds) {
    var text = fold(ingredients);
    var hits = [];
    (allergenIds || []).forEach(function (id) {
      var spec = ALLERGENS.filter(function (a) { return a.id === id; })[0];
      if (!spec) return;
      var m = spec.re.exec(text);
      if (m) hits.push({ id: spec.id, label: spec.label, match: m[0], kind: 'allergen' });
    });
    return hits;
  }

  function avoidHits(product, grade, avoidIds) {
    var hits = [];
    var ids = avoidIds || [];
    var deductions = (grade && grade.deductions) || [];
    var categories = (grade && grade.categories) || (grade && grade.sos && grade.sos.categories) || [];
    ids.forEach(function (id) {
      var spec = AVOID.filter(function (a) { return a.id === id; })[0];
      if (!spec) return;
      if (spec.kind === 'household') {
        if (product.kind === 'household' && deductions.some(function (d) { return /fragrance/i.test(d.label); })) {
          hits.push({ id: spec.id, label: spec.label, match: 'fragrance', kind: 'avoid' });
        }
        return;
      }
      if (spec.kind === 'grade-label') {
        var found = deductions.filter(function (d) { return spec.match.test(d.label); })[0];
        if (found) hits.push({ id: spec.id, label: spec.label, match: found.detail || found.label, kind: 'avoid' });
        return;
      }
      var gradeId = spec.gradeId || spec.id;
      var cat = categories.filter(function (c) { return c.id === gradeId && c.failed; })[0];
      if (cat) {
        hits.push({
          id: spec.id,
          label: spec.label,
          match: (cat.hits || []).map(function (h) { return h.match; }).join(', ') || cat.name,
          kind: 'avoid'
        });
        return;
      }
      if (gradeId === 'seedOils' && deductions.some(function (d) { return /seed oil/i.test(d.label); })) {
        hits.push({ id: spec.id, label: spec.label, match: 'seed oil', kind: 'avoid' });
      }
    });
    return hits;
  }

  function flagProduct(product, prefs) {
    prefs = prefs || defaultPrefs();
    var grade = product.liveGrade || gradeProduct(product);
    var allergens = allergenHits(product.ingredients, prefs.allergens);
    var avoids = avoidHits(product, grade, prefs.avoid);
    return {
      grade: grade,
      allergens: allergens,
      avoids: avoids,
      flagged: allergens.length + avoids.length > 0
    };
  }

  function isApproved(product) {
    return !!(product && product.storePick && product.listing === 'verified');
  }

  function approvedByCategory(products) {
    var groups = {};
    (products || []).forEach(function (p) {
      if (!isApproved(p)) return;
      var cat = categoryOf(p);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(p);
    });
    return Object.keys(groups).sort().map(function (name) {
      return {
        category: name,
        items: groups[name].slice().sort(function (a, b) {
          return (gradeProduct(b).score || 0) - (gradeProduct(a).score || 0);
        })
      };
    });
  }

  function newFinds(products, limit) {
    limit = limit || 16;
    return (products || []).slice().sort(function (a, b) {
      var da = String(a.added || '');
      var db = String(b.added || '');
      if (da !== db) return db.localeCompare(da);
      return String(a.name || '').localeCompare(String(b.name || ''));
    }).slice(0, limit);
  }

  function alternativesFor(product, foods, household) {
    return Swaps.find(product, foods, household);
  }

  function rankShelf(products, prefs) {
    var rows = (products || []).map(function (p) {
      var flags = flagProduct(p, prefs);
      return {
        product: p,
        grade: flags.grade,
        flags: flags,
        score: flags.grade && flags.grade.score != null ? flags.grade.score : -1
      };
    }).sort(function (a, b) {
      if (a.flags.flagged !== b.flags.flagged) return a.flags.flagged ? 1 : -1;
      return b.score - a.score;
    });
    var best = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].score >= 0) { best = rows[i]; break; }
    }
    return {
      rows: rows,
      best: best,
      note: best
        ? (best.flags.flagged
          ? 'Every readable item hits an allergen or avoid item you picked. This is the highest Tortuga score among them, not a clean pick.'
          : 'Best on this shelf by Tortuga’s score, after skipping items that hit your allergens or avoid list.')
        : 'No item on this shelf has an ingredient list Luna can grade.'
    };
  }

  function todayISO(date) {
    var d = date || new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function markGoal(goals, id, date) {
    goals = goals || defaultGoals();
    date = date || todayISO();
    (goals.items || []).forEach(function (item) {
      if (item.id !== id) return;
      item.doneDates = item.doneDates || [];
      if (item.doneDates.indexOf(date) < 0) item.doneDates.push(date);
    });
    return goals;
  }

  function addGoal(goals, title) {
    goals = goals || defaultGoals();
    title = String(title || '').trim().slice(0, 80);
    if (!title) return goals;
    goals.items = goals.items || [];
    goals.items.push({
      id: 'custom-' + Date.now(),
      title: title,
      doneDates: []
    });
    return goals;
  }

  function findByCode(products, raw) {
    var candidates = R.barcodeCandidates(raw);
    for (var i = 0; i < (products || []).length; i++) {
      var codes = R.barcodeCandidates(products[i].barcode || products[i].code);
      for (var j = 0; j < candidates.length; j++) {
        if (codes.indexOf(candidates[j]) >= 0) return products[i];
      }
    }
    return null;
  }

  function searchProducts(products, query) {
    var q = fold(query).replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) return [];
    var stop = { what: 1, about: 1, the: 1, any: 1, clean: 1, best: 1, score: 1, tell: 1, me: 1, is: 1, a: 1, an: 1, of: 1, for: 1 };
    var tokens = q.split(' ').filter(function (w) { return w.length > 2 && !stop[w]; });
    return (products || []).filter(function (p) {
      var blob = fold((p.name || '') + ' ' + (p.brand || '') + ' ' + (p.barcode || '')).replace(/[^a-z0-9]+/g, ' ');
      if (blob.indexOf(q) >= 0) return true;
      if (!tokens.length) return false;
      return tokens.every(function (t) { return blob.indexOf(t) >= 0; });
    }).slice(0, 12);
  }

  return {
    PREFS_KEY: PREFS_KEY,
    GOALS_KEY: GOALS_KEY,
    SCANS_KEY: SCANS_KEY,
    CHAT_KEY: CHAT_KEY,
    ALLERGENS: ALLERGENS.map(function (a) { return { id: a.id, label: a.label }; }),
    AVOID: AVOID.map(function (a) { return { id: a.id, label: a.label }; }),
    defaultPrefs: defaultPrefs,
    defaultGoals: defaultGoals,
    validGtin: validGtin,
    gradeProduct: gradeProduct,
    categoryOf: categoryOf,
    flagProduct: flagProduct,
    isApproved: isApproved,
    approvedByCategory: approvedByCategory,
    newFinds: newFinds,
    alternativesFor: alternativesFor,
    rankShelf: rankShelf,
    todayISO: todayISO,
    markGoal: markGoal,
    addGoal: addGoal,
    findByCode: findByCode,
    searchProducts: searchProducts
  };
});
