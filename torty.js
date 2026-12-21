/*
 * Torty chat. On-device only. She matches a question to the catalog,
 * Ingredient Book, news, food map, and lab tests that the app passes in.
 * She does not call a model, and she cannot reach Scout.
 *
 * Works in the browser (window.TortugaChat) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'), require('./places.js'));
  else root.TortugaChat = factory(root.ScoutRules, root.TortugaPlaces);
})(typeof self !== 'undefined' ? self : this, function (R, Places) {
  'use strict';

  var STOP = {
    a: 1, an: 1, the: 1, is: 1, are: 1, was: 1, were: 1, be: 1, been: 1, am: 1, im: 1,
    to: 1, of: 1, for: 1, and: 1, or: 1, in: 1, on: 1, at: 1, with: 1, from: 1, about: 1,
    me: 1, my: 1, you: 1, your: 1, i: 1, it: 1, its: 1, do: 1, does: 1, did: 1, can: 1,
    could: 1, would: 1, should: 1, please: 1, tell: 1, any: 1, some: 1, there: 1, here: 1,
    what: 1, whats: 1, how: 1, why: 1, when: 1, where: 1, which: 1, who: 1, have: 1, has: 1,
    had: 1, just: 1, like: 1, want: 1, know: 1, get: 1, give: 1, show: 1, find: 1, look: 1,
    looking: 1, something: 1, anything: 1, really: 1, very: 1, too: 1, also: 1, into: 1,
    than: 1, then: 1, so: 1, if: 1, but: 1, up: 1, out: 1, our: 1, we: 1, they: 1, them: 1,
    their: 1, this: 1, that: 1, these: 1, those: 1, one: 1, ones: 1, think: 1, of: 1,
    work: 1, works: 1, working: 1, mean: 1, means: 1, does: 1, dont: 1, ive: 1, youre: 1
  };

  var QUALIFIERS = {
    clean: 1, cleaner: 1, cleanest: 1, healthy: 1, healthiest: 1, best: 1, good: 1,
    bad: 1, okay: 1, ok: 1, safe: 1, safest: 1, solid: 1, scored: 1, score: 1, scores: 1,
    grade: 1, grades: 1, grading: 1
  };

  var CATEGORY_SYNONYMS = {
    cereal: ['cereal', 'cereals', 'cheerios', 'granola', 'oatmeal', 'muesli'],
    cereals: ['cereal', 'cereals', 'cheerios', 'granola', 'oatmeal', 'muesli'],
    granola: ['granola', 'cereal'],
    yogurt: ['yogurt', 'yoghurt'],
    yoghurt: ['yogurt', 'yoghurt'],
    milk: ['milk'],
    butter: ['butter'],
    cheese: ['cheese'],
    bread: ['bread'],
    pasta: ['pasta'],
    chip: ['chip', 'chips'],
    chips: ['chip', 'chips'],
    cookie: ['cookie', 'cookies'],
    cookies: ['cookie', 'cookies'],
    chocolate: ['chocolate'],
    soda: ['soda', 'cola'],
    mayo: ['mayo', 'mayonnaise'],
    mayonnaise: ['mayo', 'mayonnaise'],
    soap: ['soap', 'savon'],
    detergent: ['detergent', 'laundry'],
    oil: ['oil'],
    water: ['water'],
    snack: ['snack', 'snacks'],
    snacks: ['snack', 'snacks']
  };

  var GREEN_NAMES = {
    'olive oil': 1, 'avocado oil': 1, 'coconut oil': 1, 'butter': 1, 'ghee': 1,
    'tallow': 1, 'lard': 1, 'honey': 1, 'maple syrup': 1, 'coconut sugar': 1,
    'salt': 1, 'sea salt': 1, 'water': 1, 'filtered water': 1
  };

  var CITIES = { henderson: 1, 'las vegas': 1, vegas: 1 };

  function fresh() {
    return {
      messages: [{
        role: 'torty',
        text: 'Hey, I’m Torty. Ask me about a product, an ingredient, today’s news, a place to eat, or a lab test. Or say report if a label looked off.',
        suggestions: ['Any clean cereal?', 'What news is there today?', 'What is carrageenan?', 'How does a score work?']
      }],
      flow: null
    };
  }

  function push(session, role, text, extra) {
    var msg = { role: role, text: text };
    if (extra && extra.links && extra.links.length) msg.links = uniqueLinks(extra.links);
    if (extra && extra.suggestions && extra.suggestions.length) msg.suggestions = extra.suggestions.slice(0, 4);
    session.messages = (session.messages || []).concat([msg]).slice(-40);
  }

  function finish(session, reply, extra, action) {
    push(session, 'torty', reply, extra);
    return {
      session: session,
      replies: [reply],
      action: action || null,
      links: (extra && extra.links) || [],
      suggestions: (extra && extra.suggestions) || []
    };
  }

  function fold(s) {
    return String(s || '').toLowerCase()
      .replace(/[’']/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function wordsOf(s) {
    var f = fold(s);
    return f ? f.split(' ') : [];
  }

  function contentTokens(folded) {
    return wordsOf(folded).filter(function (w) { return w && !STOP[w] && w.length > 1; });
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev = [];
    var i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function tokenHit(token, word) {
    if (!token || !word) return 0;
    if (token === word) return 1;
    if (token.length >= 5 && word.length >= 5 && (word.indexOf(token) === 0 || token.indexOf(word) === 0)) {
      var longer = Math.max(token.length, word.length);
      var shorter = Math.min(token.length, word.length);
      if (longer - shorter <= 2) return 0.92;
    }
    if (token.length >= 7 && word.length >= 7 && token.slice(0, 4) === word.slice(0, 4)) {
      if (Math.abs(token.length - word.length) <= 1 && levenshtein(token, word) === 1) return 0.8;
    }
    return 0;
  }

  function containsTerm(phrase, alt) {
    if (!phrase || !alt) return false;
    return (' ' + phrase + ' ').indexOf(' ' + alt + ' ') >= 0;
  }

  function bestWordHit(token, hayWords) {
    var best = 0;
    for (var i = 0; i < hayWords.length; i++) {
      var h = tokenHit(token, hayWords[i]);
      if (h > best) best = h;
    }
    return best;
  }

  function coverTokens(tokens, haystack, synonyms) {
    if (!tokens.length) return 0;
    var words = wordsOf(haystack);
    var phrase = fold(haystack);
    var sum = 0;
    tokens.forEach(function (t) {
      var best = bestWordHit(t, words);
      if (containsTerm(phrase, t)) best = Math.max(best, 1);
      var alts = (synonyms && synonyms[t]) || [];
      alts.forEach(function (alt) {
        if (alt !== t && containsTerm(phrase, alt)) best = Math.max(best, 0.9);
      });
      sum += best;
    });
    return sum / tokens.length;
  }

  function joinList(items) {
    var list = (items || []).filter(Boolean);
    if (!list.length) return '';
    if (list.length === 1) return list[0];
    if (list.length === 2) return list[0] + ' and ' + list[1];
    return list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1];
  }

  function uniqueLinks(links) {
    var seen = {};
    var out = [];
    (links || []).forEach(function (link) {
      if (!link || !link.label) return;
      var key = (link.href || '') + '|' + (link.act || '') + '|' + (link.code || '') + '|' + (link.place || '') + '|' + (link.name || '');
      if (!link.href && !link.act && link.tab) key = 'tab:' + link.tab;
      if (link.href) key = 'href:' + link.href;
      if (seen[key]) return;
      seen[key] = 1;
      out.push(link);
    });
    return out.slice(0, 8);
  }

  function suggestions(topic) {
    var sets = {
      news: ['Any clean cereal?', 'What is carrageenan?', 'Where can I eat something healthy?'],
      product: ['What is carrageenan?', 'What news is there today?', 'How does a score work?'],
      ingredient: ['Is canola oil clean?', 'Any clean yogurt?', 'How does a score work?'],
      place: ['Any clean cereal?', 'What news is there today?', 'Any lab tests on cinnamon?'],
      lab: ['What is carrageenan?', 'Any clean cereal?', 'Where is Ethel M?'],
      rules: ['What is carrageenan?', 'Any clean cereal?', 'What news is there today?'],
      open: ['What is carrageenan?', 'How does a score work?', 'What news is there today?'],
      greeting: ['Any clean cereal?', 'What news is there today?', 'What is carrageenan?'],
      unknown: ['Any clean cereal?', 'What news is there today?', 'What is carrageenan?', 'Where can I eat something healthy?']
    };
    return sets[topic] || sets.unknown;
  }

  function httpsLink(label, href) {
    if (!href || !/^https:\/\//i.test(href)) return null;
    return { label: label, href: href, external: true };
  }

  function plainProduct(ctx) {
    var p = ctx && ctx.product;
    if (!p || !p.name) return null;
    return p;
  }

  function explainGrade(ctx) {
    var p = plainProduct(ctx);
    var g = ctx && ctx.grade;
    if (!p && !g) return 'Open a product or scan one, and I’ll talk about that box. Under 45 I’d skip it. 45 to 59 I’d go easy. 60 and up looks like a solid one to me.';
    var name = (p && p.name) || 'this one';
    if (!g || g.score == null) return 'I have ' + name + ' here, but I don’t have a score yet. If you can paste the ingredient list, I’ll take a look.';
    var flags = (g.deductions || []).map(function (d) { return d.label; }).slice(0, 3);
    return R.tortySays({
      name: name,
      kind: p && p.kind,
      score: g.score,
      flags: flags,
      mainstream: !!(g.mainstream),
      hasIngredients: g.hasIngredients !== false,
      betterForYou: g.betterForYou || null,
      certifications: (ctx && ctx.certifications) || []
    });
  }

  function explainRules() {
    var s = R.rulesSummary();
    var p = s.points;
    return 'I start at 100 and take points off for what I can read. A seed oil costs ' + p.seedOil +
      '. Under ' + p.passAt + ' is a Fail, on Avoid. ' + p.passAt + ' to ' + (p.eatAt - 1) +
      ' is Limit, still a Pass. ' + p.eatAt + ' and up is Eat as you like. Better for You can add ' +
      p.betterForYou.modest + ', ' + p.betterForYou.default + ', or ' + p.betterForYou.strong +
      ', and it will not pull a seed oil up into Eat as you like. From Tortuga’s scoring rules.';
  }

  function explainSeedOils() {
    var s = R.rulesSummary();
    return 'Seed oils are the ones I skip, including ' + joinList(s.seedOils.slice(0, 8)) +
      '. I don’t put ' + joinList(s.notSeedOils.slice(0, 8)) + ' in that group. A seed oil costs ' +
      s.points.seedOil + ' points, and a Better for You bump cannot pull it into Eat as you like. From Tortuga’s scoring rules.';
  }

  function explainBetter() {
    var b = R.rulesSummary().points.betterForYou;
    return 'Better for You is my badge for a cleaner swap. It adds ' + b.modest + ', ' + b.default + ', or ' + b.strong +
      ' points, and a seed oil still can’t ride that bump into Eat as you like. Super Clean Brand is for a whole brand I feel good about, not one jar. Both are Tortuga’s. They aren’t a certification. From Tortuga’s scoring rules.';
  }

  function laToday(ctx) {
    if (ctx && ctx.today) return String(ctx.today).slice(0, 10);
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
    } catch (e) {
      var d = new Date();
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }

  var INGREDIENT_KEYS = [
    'carrageenan', 'canola oil', 'olive oil', 'avocado oil', 'coconut oil', 'sunflower oil', 'safflower oil',
    'vegetable oil', 'soybean oil', 'xanthan gum', 'guar gum', 'gellan gum', 'locust bean gum', 'natural flavors',
    'red 40', 'yellow 5', 'blue 1', 'sucralose', 'aspartame', 'acesulfame potassium', 'oats', 'wheat', 'wheat flour',
    'corn starch', 'sugar', 'honey', 'maple syrup', 'coconut sugar', 'milk', 'eggs', 'soy lecithin', 'fragrance',
    'sodium benzoate', 'potassium sorbate', 'maltodextrin', 'modified food starch', 'dextrose', 'msg', 'bha', 'bht',
    'tbhq', 'caramel color', 'butter', 'ghee', 'tallow', 'lard', 'salt', 'sea salt', 'water'
  ];

  function profileSubject(subject) {
    var name = fold(subject);
    if (!name || name.split(' ').length > 6) return null;
    var food = R.ingredientProfile(subject, 'food');
    var home = R.ingredientProfile(subject, 'household');
    function flagged(p) { return p && (p.color === 'red' || p.color === 'yellow'); }
    if (flagged(food)) return food;
    if (flagged(home)) return home;
    if (GREEN_NAMES[name] && food && food.color === 'green') return food;
    var summary = R.rulesSummary();
    var fat = /\b(oil|butter|ghee|tallow|lard|fat)\b/.test(name);
    if (fat && food && food.color === 'green' && (summary.notSeedOils || []).some(function (n) {
      return name.indexOf(fold(n)) >= 0;
    })) return food;
    return null;
  }

  function lookupIngredient(subject) {
    var direct = profileSubject(subject);
    if (direct) return direct;
    var f = fold(subject);
    if (!f || f.split(' ').length > 4) return null;
    var best = '';
    var bestD = 99;
    INGREDIENT_KEYS.forEach(function (key) {
      if (Math.abs(key.length - f.length) > 2) return;
      var d = levenshtein(f, key);
      if (d < bestD) { bestD = d; best = key; }
    });
    var limit = f.length >= 8 ? 2 : 1;
    if (best && bestD > 0 && bestD <= limit) return profileSubject(best);
    return null;
  }

  function ingredientNote(profile) {
    var why = (profile.reasons || []).map(function (r) { return r.label; }).filter(Boolean);
    var color = profile.color === 'red' ? 'red, an avoid' : profile.color === 'yellow' ? 'yellow, a limit' : 'green';
    var shown = profile.name.charAt(0).toUpperCase() + profile.name.slice(1);
    var line = shown + ' is ' + color + ' in the Ingredient Book.';
    if (why.length) line += ' The rule that matched: ' + joinList(why.slice(0, 3)) + '.';
    var blob = why.join(' ') + ' ' + profile.name;
    if (/seed oil/i.test(blob)) line += ' I skip seed oils. Olive, avocado, coconut, butter, ghee, tallow, and lard are not in that group.';
    else if (/glyphosate/i.test(blob)) line += ' Organic on the ingredient or the product clears this crop to green. Non-GMO alone is yellow. This is not a lab test of a box.';
    else if (/gum|carrageenan/i.test(blob)) line += ' Gums and carrageenan are thickeners. They cost points, and they are not a seed-oil fail by themselves.';
    else if (/flavor/i.test(blob)) line += ' That word covers a blend the label does not spell out.';
    else if (/dye|color/i.test(blob)) line += ' I avoid synthetic dyes. Paprika, turmeric, annatto, and beet juice are not that kind.';
    else if (/sweetener/i.test(blob)) line += ' I avoid this artificial sweetener. Stevia, monk fruit, and allulose are not in this group.';
    else if (/dairy/i.test(blob)) line += ' Dairy is green when it is organic, non-GMO, or grass-fed. Otherwise it is yellow, or red on a mainstream brand.';
    else if (/egg/i.test(blob)) line += ' Eggs need organic or pasture-raised to clear. Non-GMO alone does not turn them green.';
    else if (/meat/i.test(blob)) line += ' Meat needs organic, non-GMO, grass-fed, or pasture-raised to clear.';
    else if (/sugar/i.test(blob)) line += ' Cane sugar and unnamed sugar are limits. Honey, maple syrup, and coconut sugar are not deducted as added sugar.';
    else if (/lecithin/i.test(blob)) line += ' Plant lecithin is a limit. Soy lecithin without organic or non-GMO is red.';
    else if (/starch|dextrose|maltodextrin/i.test(blob)) line += ' Organic or non-GMO on the phrase moves this from red to yellow. It does not make a seed oil okay.';
    else if (/dirty dozen/i.test(blob)) line += ' Organic on this ingredient turns it green. A non-GMO claim does not.';
    else if (/fragrance|parfum|perfume/i.test(blob)) line += ' Fragrance, parfum, and perfume are a hard avoid on household labels. A named essential oil is not that umbrella.';
    else if (profile.color === 'green' && /olive oil|avocado oil|coconut oil|butter|ghee|tallow|lard/.test(fold(profile.name))) line += ' I don’t treat this as a seed oil.';
    else if (profile.color === 'green' && /honey|maple syrup|coconut sugar/.test(fold(profile.name))) line += ' I don’t take added-sugar points off for this the way I do for cane sugar.';
    if (profile.variants && profile.variants.organic && profile.variants.organic !== profile.color) {
      line += ' If the product is organic, this same wording reads as ' + profile.variants.organic + '.';
    }
    line += ' From the Ingredient Book. That’s Tortuga’s own note from the wording, not a lab test.';
    return line;
  }

  function productCode(p) {
    return String((p && (p.barcode || p.code)) || '');
  }

  function productScoreValue(p) {
    return p && p.grade && p.grade.score != null ? p.grade.score : null;
  }

  function productBand(p) {
    var g = p && p.grade;
    if (!g) return '';
    return g.bandLabel || g.band || '';
  }

  function productLine(p) {
    var score = productScoreValue(p);
    var brand = productBrand(p);
    var name = p.name + (brand ? ' (' + brand + ')' : '');
    if (score == null) return name + ' is in the catalog, and I don’t have a score saved for it.';
    var band = productBand(p);
    var pass = p.grade.pass === false || score < 45 ? 'a Fail' : 'a Pass';
    var take = p.kind === 'household'
      ? (score >= 60 ? 'I’d use it.' : score >= 45 ? 'I’d go easy.' : 'I’d skip it.')
      : (score >= 60 ? 'I’d eat it.' : score >= 45 ? 'I’d go easy.' : 'I’d skip it.');
    var meter = p.kind === 'household' ? ' On the household meter, my take is ' : ' My take is ';
    return name + '.' + meter + score + (band ? ', ' + band : '') + ', ' + pass + '. ' + take;
  }

  function productBrand(p) {
    return String(p.brand || '').replace(/\s+/g, ' ').trim();
  }

  function dedupeProducts(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (p) {
      if (!p || !p.name) return;
      var key = productCode(p) || fold(p.kind + ' ' + p.brand + ' ' + p.name);
      if (seen[key]) return;
      seen[key] = 1;
      out.push(p);
    });
    return out;
  }

  function searchProducts(products, must, rawFold) {
    var hits = [];
    dedupeProducts(products).forEach(function (p) {
      var blob = [p.name, p.brand, p.category].filter(Boolean).join(' ');
      var cover = coverTokens(must, blob, CATEGORY_SYNONYMS);
      var phrase = must.join(' ');
      if (phrase && fold(p.name) === phrase) cover += 0.45;
      if (phrase && fold(p.brand) === phrase) cover += 0.35;
      if (phrase.length > 3 && fold(blob).indexOf(phrase) >= 0) cover += 0.2;
      if (cover >= 0.72) hits.push({ product: p, cover: cover });
    });
    hits.sort(function (a, b) {
      if (b.cover !== a.cover) return b.cover - a.cover;
      var as = productScoreValue(a.product);
      var bs = productScoreValue(b.product);
      if (as == null) return 1;
      if (bs == null) return -1;
      return bs - as;
    });
    return hits;
  }

  function wantsClean(tokens) {
    return tokens.some(function (t) { return t === 'clean' || t === 'cleaner' || t === 'cleanest' || t === 'healthy' || t === 'healthiest' || t === 'best' || t === 'safest'; });
  }

  function answerProducts(ctx, must, tokens) {
    var products = (ctx && ctx.products) || [];
    if (!products.length) {
      return { text: 'I don’t have the product catalog on this phone yet, so I can’t look that up.', links: [{ label: 'Open the catalog', tab: 'catalog' }] };
    }
    var hits = searchProducts(products, must, '');
    var clean = wantsClean(tokens);
    var pool = hits;
    if (clean) pool = hits.filter(function (h) { return productScoreValue(h.product) != null && productScoreValue(h.product) >= 60; });
    var links = [{ label: 'Open the catalog', tab: 'catalog' }];
    if (!hits.length) {
      return {
        text: 'I don’t know that yet. Nothing in the catalog matched that. Try a food name I might have, like cereal, yogurt, or Cheerios.',
        links: links
      };
    }
    if (clean && !pool.length) {
      var closest = hits.slice().sort(function (a, b) {
        return (productScoreValue(b.product) || 0) - (productScoreValue(a.product) || 0);
      }).slice(0, 3);
      var thing = must.join(' ');
      var counted = /^(cereal|cereals|yogurt|yoghurt|snack|snacks|chip|chips|soap|detergent|oil|water|bread|pasta|cheese|milk|butter|cookie|cookies)$/.test(thing);
      var lines = [(counted ? 'I don’t have a ' + thing + ' in' : 'Nothing called ' + thing + ' is in') + ' Eat as you like (60 or up) on this phone. I won’t call it clean without that score.'];
      closest.forEach(function (h) { lines.push(productLine(h.product)); });
      if (hits.length > closest.length) lines.push('I have ' + hits.length + ' name matches in the catalog. These are the highest scores, and they still aren’t in Eat as you like.');
      lines.push('From the catalog on this phone.');
      return { text: lines.join('\n'), links: productLinks(closest) };
    }
    var shown = (clean ? pool : hits).slice(0, 3);
    var lines = [];
    if (clean) lines.push('These land in Eat as you like on my list.');
    else if (hits.length > 1) lines.push('I found ' + hits.length + ' in the catalog. Here are ' + shown.length + '.');
    shown.forEach(function (h) { lines.push(productLine(h.product)); });
    if (!clean && hits.length > shown.length) lines.push('Open the catalog for the rest.');
    lines.push('From the catalog on this phone. Tortuga’s own score, not a lab test.');
    return { text: lines.join('\n'), links: productLinks(shown) };
  }

  function productLinks(rows) {
    var links = [];
    rows.forEach(function (h) {
      var code = productCode(h.product);
      if (code) links.push({ label: h.product.name, act: 'lookup', code: code });
      var src = httpsLink(h.product.sourceName || 'Source', h.product.sourceUrl);
      if (src && links.length < 6) links.push(src);
    });
    links.push({ label: 'Open the catalog', tab: 'catalog' });
    return links;
  }

  function newsRows(ctx) {
    var rows = [];
    ((ctx && ctx.news) || []).forEach(function (report) {
      (report.items || []).forEach(function (item) {
        rows.push({
          report: report,
          item: item,
          blob: [item.headline, item.summary, item.category, item.sourceName].filter(Boolean).join(' ')
        });
      });
    });
    return rows;
  }

  function newsLine(row) {
    var item = row.item;
    var when = row.report && row.report.date ? row.report.date : (item.sourceDate || '');
    return item.headline + (when ? ' (' + when + ')' : '') + ' Source: ' + (item.sourceName || 'the linked source') + '.';
  }

  function newsLinks(rows) {
    var links = [{ label: 'Open News', tab: 'news' }];
    rows.forEach(function (row) {
      var link = httpsLink(row.item.sourceName || 'Source', row.item.sourceUrl);
      if (link) links.push(link);
    });
    return links;
  }

  function answerNews(ctx, folded, subjectTokens) {
    var reports = (ctx && ctx.news) || [];
    if (!reports.length) {
      return { text: 'I don’t have the news file on this phone yet.', links: [{ label: 'Open News', tab: 'news' }] };
    }
    var today = laToday(ctx);
    var asksToday = /\btoday\b|\bthis morning\b|\bright now\b/.test(folded);
    var rows = newsRows(ctx);
    if (subjectTokens.length) {
      var ranked = rows.map(function (row) {
        return { row: row, cover: coverTokens(subjectTokens, row.blob, null) };
      }).filter(function (x) { return x.cover >= 0.72; });
      ranked.sort(function (a, b) { return b.cover - a.cover; });
      if (!ranked.length) {
        return {
          text: 'I don’t know that yet. I read the news on this phone and nothing matched. The newest note I have is ' + (reports[0].date || 'undated') + '.',
          links: [{ label: 'Open News', tab: 'news' }]
        };
      }
      var top = ranked.slice(0, 3);
      var lines = ['Here’s what I actually have in News.'];
      top.forEach(function (x) { lines.push(newsLine(x.row)); });
      lines.push('From the news file on this phone.');
      return { text: lines.join('\n'), links: newsLinks(top.map(function (x) { return x.row; })) };
    }
    if (asksToday) {
      var day = reports.filter(function (r) { return r.date === today; })[0];
      if (!day) {
        var newest = reports[0];
        var newestItems = (newest.items || []).slice(0, 2).map(function (item) {
          return { report: newest, item: item };
        });
        var miss = 'I don’t have a news note for today (' + today + '). The newest one on this phone is ' +
          (newest.date || 'undated') + (newest.title ? ', ' + newest.title : '') + '.';
        newestItems.forEach(function (row) { miss += '\n' + newsLine(row); });
        miss += '\nFrom the news file on this phone.';
        return { text: miss, links: newsLinks(newestItems) };
      }
      var items = day.items || [];
      var shown = items.slice(0, 4).map(function (item) { return { report: day, item: item }; });
      var lines = ['Today (' + (day.title || day.date) + ') I have ' + items.length + ' notes in News.'];
      shown.forEach(function (row, i) { lines.push((i + 1) + '. ' + newsLine(row)); });
      if (items.length > shown.length) lines.push((items.length - shown.length) + ' more are in the News tab.');
      lines.push('From the news file on this phone.');
      return { text: lines.join('\n'), links: newsLinks(shown) };
    }
    var latest = reports[0];
    var latestRows = (latest.items || []).slice(0, 3).map(function (item) { return { report: latest, item: item }; });
    var latestLines = ['The newest news on this phone is ' + (latest.date || 'undated') + (latest.title ? ', ' + latest.title : '') + '.'];
    latestRows.forEach(function (row) { latestLines.push(newsLine(row)); });
    latestLines.push('From the news file on this phone.');
    return { text: latestLines.join('\n'), links: newsLinks(latestRows) };
  }

  function milesBetween(a, b) {
    var toRad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * toRad;
    var dLng = (b.lng - a.lng) * toRad;
    var lat1 = a.lat * toRad;
    var lat2 = b.lat * toRad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function formatMiles(n) {
    if (n < 10) return (Math.round(n * 10) / 10).toFixed(1);
    return String(Math.round(n));
  }

  function reportsForPlace(ctx, id) {
    return ((ctx && ctx.placeReports) || []).filter(function (r) { return r && r.placeId === id; });
  }

  function gradeOne(ctx, place) {
    if (!Places || !Places.gradePlace) return null;
    return Places.gradePlace(place, reportsForPlace(ctx, place.id));
  }

  function placeFavorable(grade) {
    if (!grade) return false;
    if (grade.signal === 'seed' || grade.signal === 'mixed') return false;
    if (grade.approved) return true;
    return grade.score != null && grade.score >= 6;
  }

  function placeStatus(place, grade) {
    if (!grade) return place.name + ' is on the map, and I don’t have a score function for it.';
    if (grade.approved && grade.score == null) return place.name + ' carries a Tortuga approved mark on this map, and I don’t have a 0–10 number. I won’t invent one.';
    if (grade.approved && grade.score != null) return place.name + ' is Tortuga approved. On the place scale that’s ' + grade.score + (grade.band ? ', ' + grade.band.label : '') + '.';
    if (grade.score == null) return place.name + ' is on the map, and I don’t have enough to score it. I won’t guess.';
    var badge = grade.approved ? ' Tortuga approved.' : ' Not a Tortuga approved badge.';
    return place.name + ' is ' + grade.score + (grade.band ? ', ' + grade.band.label : '') + ' on the place scale.' + badge;
  }

  function firstSentence(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var cut = t.indexOf('. ');
    if (cut > 40 && cut < 240) return t.slice(0, cut + 1);
    return t.length > 240 ? t.slice(0, 237) + '…' : t;
  }

  function snippetAround(text, token) {
    var raw = String(text || '').replace(/\s+/g, ' ').trim();
    var i = raw.toLowerCase().indexOf(token);
    if (i < 0) return '';
    var start = Math.max(0, i - 40);
    var end = Math.min(raw.length, i + token.length + 70);
    var s = raw.slice(start, end).trim();
    if (start > 0) s = '…' + s;
    if (end < raw.length) s = s + '…';
    return s;
  }

  function wordForms(token) {
    var forms = [token];
    if (token.length > 4 && /[^s]s$/.test(token)) forms.push(token.slice(0, -1));
    if (token.length > 3 && !/s$/.test(token)) forms.push(token + 's');
    return forms;
  }

  function formHit(token, text) {
    var forms = wordForms(token);
    var words = wordsOf(text);
    var phrase = fold(text);
    var best = 0;
    forms.forEach(function (form) {
      var hit = bestWordHit(form, words);
      if (containsTerm(phrase, form)) hit = Math.max(hit, 1);
      if (hit > best) best = hit;
    });
    return best;
  }

  function placeEvidence(place, token) {
    var nameHit = formHit(token, place.name);
    if (nameHit >= 0.8) return { where: 'name', quote: place.name, rank: 3 + nameHit };
    var offs = place.offerings || [];
    var noted = null;
    for (var i = 0; i < offs.length; i++) {
      if (formHit(token, offs[i].name) >= 0.8) {
        return { where: 'menu', quote: offs[i].name, sourceUrl: offs[i].sourceUrl || '', rank: 2.5 };
      }
      if (!noted && formHit(token, offs[i].note) >= 0.8) {
        noted = { where: 'menu', quote: offs[i].name, sourceUrl: offs[i].sourceUrl || '', rank: 1.6 };
      }
    }
    if (noted) return noted;
    var summary = place.summary || '';
    if (formHit(token, summary) >= 0.8) return { where: 'summary', quote: snippetAround(summary, wordForms(token)[1] || token) || snippetAround(summary, token), rank: 1 };
    var notes = place.sourcedNotes || [];
    for (var n = 0; n < notes.length; n++) {
      if (notes[n] && formHit(token, notes[n].text) >= 0.8) {
        return { where: 'note', quote: snippetAround(notes[n].text, token), sourceUrl: notes[n].sourceUrl || '', rank: 1 };
      }
    }
    return null;
  }

  function placeLinks(place) {
    var links = [];
    if (place.id) links.push({ label: place.name, act: 'place', place: place.id });
    var site = httpsLink('Official site', place.website || place.orderUrl || '');
    if (site) links.push(site);
    var source = (place.sources || [])[0];
    if (source && source.url && source.url !== place.website) {
      var cited = httpsLink(source.title || 'Source', source.url);
      if (cited) links.push(cited);
    }
    links.push({ label: 'Open the map', tab: 'map' });
    return links;
  }

  function answerPlaces(ctx, folded, tokens) {
    var places = (ctx && ctx.places) || [];
    if (!places.length || !Places) {
      return { text: 'I don’t have the food map on this phone yet.', links: [{ label: 'Open the map', tab: 'map' }] };
    }
    var near = /\b(near me|nearby|closest|nearest|around me|close to me)\b/.test(folded);
    var healthy = /\b(healthy|healthiest|clean|cleaner|best)\b/.test(folded) || /\b(where (can|do|should) i eat|places to eat|somewhere to eat)\b/.test(folded);
    var city = '';
    if (/\bhenderson\b/.test(folded)) city = 'henderson';
    else if (/\b(las vegas|vegas)\b/.test(folded)) city = 'las vegas';
    var kind = '';
    if (/\b(restaurants?|diner)\b/.test(folded)) kind = 'restaurant';
    else if (/\b(cafes?|coffee)\b/.test(folded)) kind = 'cafe';
    else if (/\b(grocers?|grocery|market)\b/.test(folded)) kind = 'grocer';
    else if (/\b(chocolate|chocolatier)\b/.test(folded)) kind = 'chocolatier';
    var foodTokens = tokens.filter(function (t) {
      if (QUALIFIERS[t] || CITIES[t] || t === 'vegas' || t === 'las') return false;
      if (/^(near|nearby|closest|nearest|place|places|eat|eats|eating|restaurant|restaurants|cafe|cafes|coffee|grocer|grocers|grocery|map|healthy|clean|food|somewhere|around|close)$/.test(t)) return false;
      return true;
    });

    var located = ctx && ctx.location && typeof ctx.location.lat === 'number' && typeof ctx.location.lng === 'number';
    var area = { lat: 36.08, lng: -115.14 };
    var far = false;
    if (located) {
      var fromArea = milesBetween(ctx.location, area);
      far = fromArea > 40;
    }

    function withMeta(place) {
      var grade = gradeOne(ctx, place);
      var dist = null;
      if (located && typeof place.lat === 'number' && typeof place.lng === 'number') dist = milesBetween(ctx.location, place);
      return { place: place, grade: grade, miles: dist };
    }

    if (foodTokens.length && !healthy) {
      var found = [];
      places.forEach(function (place) {
        var best = null;
        foodTokens.forEach(function (t) {
          var ev = placeEvidence(place, t);
          if (ev && (!best || ev.rank > best.rank)) best = ev;
        });
        if (best) found.push(Object.assign(withMeta(place), { evidence: best }));
      });
      found.sort(function (a, b) {
        if (near && located && !far && a.miles != null && b.miles != null && a.miles !== b.miles) return a.miles - b.miles;
        if (b.evidence.rank !== a.evidence.rank) return b.evidence.rank - a.evidence.rank;
        if (a.miles != null && b.miles != null && a.miles !== b.miles) return a.miles - b.miles;
        return a.place.name.localeCompare(b.place.name);
      });
      if (!found.length) {
        return {
          text: 'I don’t know that yet. I checked the food map and I don’t have that dish written down. I won’t guess a place serves it.',
          links: [{ label: 'Open the map', tab: 'map' }]
        };
      }
      var topFood = found.slice(0, 3);
      var foodLines = ['Here’s what the food map actually says.'];
      if (near && !located) foodLines.push('I don’t have your location on this phone, so I can’t sort these by near me. The map is Las Vegas and Henderson.');
      if (near && located && far) foodLines.push('The spot this phone shared is about ' + formatMiles(milesBetween(ctx.location, area)) + ' miles from the Las Vegas and Henderson map, so these are not near you.');
      topFood.forEach(function (row) {
        var bit = placeStatus(row.place, row.grade);
        if (row.evidence.where === 'menu') bit += ' Menu item on file: ' + row.evidence.quote + '.';
        else if (row.evidence.quote && row.evidence.where !== 'name') bit += ' The note I have says: “' + row.evidence.quote + '”.';
        if (row.miles != null && !far) bit += ' About ' + formatMiles(row.miles) + ' miles from the spot this phone shared.';
        foodLines.push(bit);
      });
      foodLines.push('From the food map on this phone.');
      var foodLinks = [];
      topFood.forEach(function (row) { placeLinks(row.place).forEach(function (l) { foodLinks.push(l); }); });
      return { text: foodLines.join('\n'), links: foodLinks };
    }

    var list = places.map(withMeta);
    if (city === 'henderson') list = list.filter(function (row) { return fold(row.place.city) === 'henderson'; });
    if (city === 'las vegas') list = list.filter(function (row) { return /vegas/.test(fold(row.place.city)); });
    if (kind) list = list.filter(function (row) { return row.place.kind === kind; });
    if (healthy) list = list.filter(function (row) { return placeFavorable(row.grade); });
    if (near && located) {
      list = list.filter(function (row) { return row.miles != null; });
      list.sort(function (a, b) { return a.miles - b.miles; });
    } else {
      list.sort(function (a, b) {
        var aa = a.grade && a.grade.approved ? 1 : 0;
        var bb = b.grade && b.grade.approved ? 1 : 0;
        if (bb !== aa) return bb - aa;
        var as = a.grade && a.grade.score != null ? a.grade.score : -1;
        var bs = b.grade && b.grade.score != null ? b.grade.score : -1;
        return bs - as;
      });
    }
    if (!list.length) {
      return {
        text: 'I don’t know that yet. Nothing on the food map matched that filter. I won’t invent a place.',
        links: [{ label: 'Open the map', tab: 'map' }]
      };
    }
    var shownPlaces = list.slice(0, 4);
    var lines = [];
    if (near && !located) lines.push('I don’t have your location on this phone, so I can’t say what’s near you. The map is Las Vegas and Henderson.');
    else if (near && located && far) lines.push('The spot this phone shared is about ' + formatMiles(milesBetween(ctx.location, area)) + ' miles from this map, so none of these are near you.');
    else if (near && located) lines.push('Closest places on the Las Vegas and Henderson map to the spot this phone shared.');
    else if (healthy) lines.push('These are the places on the map that land on the favorable side, or carry a Tortuga approved mark. That is Tortuga’s own read, not a certification.');
    else lines.push('Here’s what I have on the food map.');
    shownPlaces.forEach(function (row) {
      var bit = placeStatus(row.place, row.grade);
      if (row.place.city) bit += ' ' + row.place.city + '.';
      if (row.miles != null && located && !far) bit += ' About ' + formatMiles(row.miles) + ' miles away.';
      lines.push(bit);
    });
    if (list.length > shownPlaces.length) lines.push((list.length - shownPlaces.length) + ' more are on the map.');
    lines.push('From the food map on this phone.');
    var links = [];
    shownPlaces.forEach(function (row) { placeLinks(row.place).forEach(function (l) { links.push(l); }); });
    return { text: lines.join('\n'), links: links };
  }

  function answerOnePlace(ctx, hits) {
    var top = hits.slice(0, 2);
    var lines = [];
    var links = [];
    top.forEach(function (row) {
      var grade = gradeOne(ctx, row.place);
      var sentence = Places && Places.tortyPlace ? Places.tortyPlace(row.place, grade) : placeStatus(row.place, grade);
      var offs = (row.place.offerings || []).slice(0, 3).map(function (o) { return o.name; }).filter(Boolean);
      if (offs.length) sentence += ' Menu items on file: ' + joinList(offs) + '. I won’t grade a dish from the name alone.';
      lines.push(sentence);
      placeLinks(row.place).forEach(function (l) { links.push(l); });
    });
    if (hits.length > top.length) lines.push((hits.length - top.length) + ' more places on the map also matched that name.');
    lines.push('From the food map on this phone.');
    return { text: lines.join('\n'), links: links };
  }

  function searchPlacesByName(places, tokens) {
    var hits = [];
    (places || []).forEach(function (place) {
      var cover = coverTokens(tokens, place.name + ' ' + (place.city || ''), null);
      if (fold(place.name).indexOf(tokens.join(' ')) >= 0) cover += 0.3;
      if (cover >= 0.72) hits.push({ place: place, cover: cover });
    });
    hits.sort(function (a, b) { return b.cover - a.cover; });
    return hits;
  }

  function labBlob(test) {
    var findings = (test.findings || []).map(function (f) {
      return (f.analyte || '') + ' ' + (f.value || '') + ' ' + (f.note || '');
    }).join(' ');
    return [test.product, test.brand, test.summary, test.lab, test.publisher, test.sourceName, findings].filter(Boolean).join(' ');
  }

  function answerLabs(ctx, tokens) {
    var tests = (ctx && ctx.labs) || [];
    if (!tests.length) {
      return { text: 'I don’t have the lab-test file on this phone yet.', links: [{ label: 'Open lab tests', tab: 'labs' }] };
    }
    var ranked = tests.map(function (test) {
      return { test: test, cover: coverTokens(tokens, labBlob(test), null) };
    }).filter(function (x) { return x.cover >= 0.72; });
    ranked.sort(function (a, b) { return b.cover - a.cover; });
    if (!ranked.length) {
      return {
        text: 'I don’t know that yet. I checked the lab tests on this phone and none matched. I won’t invent a number.',
        links: [{ label: 'Open lab tests', tab: 'labs' }]
      };
    }
    var shown = ranked.slice(0, 3);
    var lines = ['These are published tests I have on file. They are not tests I ran.'];
    var links = [{ label: 'Open lab tests', tab: 'labs' }];
    shown.forEach(function (row) {
      var t = row.test;
      var findings = (t.findings || []).slice(0, 2).map(function (f) {
        return (f.analyte || 'Result') + ': ' + (f.value || '');
      }).join('. ');
      lines.push((t.product || 'A test') + (t.date ? ' (' + t.date + ')' : '') + '. ' + (findings ? findings + '. ' : '') + 'Source: ' + (t.sourceName || t.publisher || 'the linked source') + '.');
      if (t.scopeNote) lines.push(firstSentence(t.scopeNote));
      var link = httpsLink(t.sourceName || 'Source', t.sourceUrl);
      if (link) links.push(link);
    });
    lines.push('From the lab-test file on this phone.');
    return { text: lines.join('\n'), links: links };
  }

  function subjectAfter(folded) {
    return folded
      .replace(/^(what is|what are|whats|tell me about|explain|define|is|are|how clean is|how clean are)\s+/, '')
      .replace(/\b(clean|cleaner|healthy|bad|okay|ok|safe|an ingredient|ingredient|ingredients)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function answerOpen(ctx) {
    var text = explainGrade(ctx);
    text += ' That’s the product you have open.';
    var links = [];
    var p = plainProduct(ctx);
    if (p && p.code) links.push({ label: p.name, act: 'lookup', code: String(p.code) });
    links.push({ label: 'Scoring rules', act: 'standards' });
    return { text: text, links: links };
  }

  function unknown() {
    return {
      text: 'I don’t know that yet. I only answer from what’s on this phone: the catalog, the Ingredient Book, news, the food map, and lab tests. I won’t guess. Try a product, an ingredient, today’s news, a place, or a lab test.',
      links: [
        { label: 'Catalog', tab: 'catalog' },
        { label: 'Ingredient Book', tab: 'book' },
        { label: 'News', tab: 'news' },
        { label: 'Map', tab: 'map' },
        { label: 'Lab tests', tab: 'labs' }
      ]
    };
  }

  function scoreIntents(folded, tokens, ctx) {
    var scores = { greeting: 0, identity: 0, help: 0, rules: 0, news: 0, place: 0, lab: 0, ingredient: 0, product: 0, open: 0 };
    if (/^(hi|hey|hello|yo|howdy|thanks|thank you)\b/.test(folded) && folded.split(' ').length <= 4) scores.greeting += 8;
    if (/\bwho are you\b|\bwhat are you\b|\byour name\b/.test(folded)) scores.identity += 10;
    if (/\b(help|what can you do|what do you know|what can i ask)\b/.test(folded)) scores.help += 7;
    if (/\bhow (do|does) (the |a )?(score|grade|meter)\b|\bwhat do the (bands|colors)\b|\beat as you like\b|\bbetter for you\b|\bsuper clean\b/.test(folded)) scores.rules += 9;
    if (/\bseed oils?\b/.test(folded) && /\b(what|which|list|mean|skip|are|arent|isnt)\b/.test(folded)) scores.rules += 8;
    if (/\b(news|headlines?)\b/.test(folded)) scores.news += 7;
    if (/\b(today|this morning|right now)\b/.test(folded) && /\b(news|headlines?|happening|new)\b/.test(folded)) scores.news += 4;
    if (/\b(latest|recent)\b/.test(folded) && /\b(news|headlines?)\b/.test(folded)) scores.news += 4;
    if (/\b(restaurants?|cafes?|coffee|henderson|vegas|grocery|grocer|diner|chocolatier|map)\b/.test(folded)) scores.place += 6;
    if (/\b(near me|nearby|closest|nearest|around me)\b/.test(folded)) scores.place += 7;
    if (/\b(where (can|do|should) i eat|places to eat|somewhere to eat|place to eat)\b/.test(folded)) scores.place += 8;
    if (/\bwhere\b/.test(folded)) scores.place += 5;
    if (/\b(lab tests?|labs|tested|testing|heavy metals?|ppb|ppm)\b/.test(folded)) scores.lab += 7;
    if (/\blead\b/.test(folded) && /\b(test|lab|cinnamon|baby|arsenic|cadmium)\b/.test(folded)) scores.lab += 5;
    var definition = /\bwhat is\b|\bwhat are\b|\bwhats\b/.test(folded) || /\bis\b.+\b(clean|bad|okay|ok|safe)\b/.test(folded);
    var anyClean = /\b(any|some)\b/.test(folded) && /\b(clean|healthy|good|best)\b/.test(folded);
    if (definition && !anyClean) scores.ingredient += 5;
    if (/\bingredients?\b/.test(folded)) scores.ingredient += 4;
    var category = tokens.some(function (t) { return !!CATEGORY_SYNONYMS[t]; });
    if (category) scores.product += 4;
    if (anyClean && category) scores.product += 4;
    if (/\b(this one|this product|this box|this label)\b/.test(folded)) scores.open += 9;
    if (/\bwhat do you think of this\b/.test(folded) || /^what do you think$/.test(folded)) scores.open += 9;
    if (/\bshould i (eat|buy|skip|use) (this|it)\b/.test(folded) || /\btell me about this\b/.test(folded)) scores.open += 9;
    if (/\b(score|grade) of this\b|\bthis (score|grade)\b/.test(folded)) scores.open += 7;
    var openName = plainProduct(ctx);
    if (openName && tokens.length && coverTokens(tokens, openName.name + ' ' + (openName.brand || ''), null) >= 0.85 && /\b(this|open|score|grade|clean)\b/.test(folded)) {
      scores.open += 4;
    }
    return { scores: scores, definition: definition && !anyClean, anyClean: anyClean };
  }

  function attachCorpus(scores, ctx, folded, tokens) {
    var must = tokens.filter(function (t) { return !QUALIFIERS[t]; });
    var newsSubject = must.filter(function (t) {
      return t !== 'news' && t !== 'today' && t !== 'latest' && t !== 'recent' && t !== 'headline' && t !== 'headlines';
    });
    var productHits = must.length ? searchProducts((ctx && ctx.products) || [], must, folded) : [];
    var productCover = productHits.length ? productHits[0].cover : 0;
    if (productCover >= 0.72) scores.product += productCover * 8;
    if (wantsClean(tokens) && productCover >= 0.72) scores.product += 3;

    var subject = subjectAfter(folded);
    var ingredient = (!scores || true) && subject ? lookupIngredient(subject) : null;
    if (ingredient) {
      scores.ingredient += ingredient.color === 'green' ? 8 : 9;
      if (/\b(what is|what are|whats)\b/.test(folded) || /\bis\b.+\b(clean|bad|okay|ok|safe)\b/.test(folded)) scores.ingredient += 6;
    }

    var newsCover = 0;
    if (newsSubject.length) {
      newsRows(ctx).forEach(function (row) {
        var c = coverTokens(newsSubject, row.blob, null);
        if (c > newsCover) newsCover = c;
      });
      if (newsCover >= 0.72) scores.news += newsCover * 6;
    }

    var placeHits = [];
    var placeTokens = must.filter(function (t) {
      return !/^(news|today|latest|recent|lab|labs|test|tests|tested|score|grade|where|eat|eats|eating|food|place|places|near|nearby|get|something|healthy|clean)$/.test(t) && !CITIES[t];
    });
    if (placeTokens.length) placeHits = searchPlacesByName((ctx && ctx.places) || [], placeTokens);
    if (placeHits.length && placeHits[0].cover >= 0.8) scores.place += placeHits[0].cover * 7;

    var labCover = 0;
    var labTokens = must.filter(function (t) { return t !== 'lab' && t !== 'labs' && t !== 'test' && t !== 'tests' && t !== 'tested' && t !== 'testing'; });
    if (labTokens.length) {
      ((ctx && ctx.labs) || []).forEach(function (test) {
        var c = coverTokens(labTokens, labBlob(test), null);
        if (c > labCover) labCover = c;
      });
      if (labCover >= 0.72) scores.lab += labCover * 6;
    }
    return {
      productHits: productHits,
      ingredient: ingredient,
      placeHits: placeHits,
      newsSubject: newsSubject,
      must: must,
      labTokens: labTokens
    };
  }

  function pickIntent(scores, meta) {
    var best = 0;
    Object.keys(scores).forEach(function (k) { if (scores[k] > best) best = scores[k]; });
    if (best < 6) return '';
    var order = ['news', 'lab', 'place', 'ingredient', 'product', 'open', 'rules', 'identity', 'help', 'greeting'];
    if (meta.definition) order = ['ingredient', 'product', 'news', 'lab', 'place', 'open', 'rules', 'identity', 'help', 'greeting'];
    if (meta.anyClean) order = ['product', 'place', 'news', 'lab', 'ingredient', 'open', 'rules', 'identity', 'help', 'greeting'];
    for (var i = 0; i < order.length; i++) {
      if (scores[order[i]] === best) return order[i];
    }
    return '';
  }

  function respond(session, text, ctx) {
    session = session || fresh();
    if (!session.messages) session = fresh();
    ctx = ctx || {};
    var raw = String(text || '').trim();
    if (!raw) {
      return {
        session: session,
        replies: ['I’m here. Ask about a product, an ingredient, today’s news, a place, or a lab test. Or say report.'],
        action: null,
        links: [],
        suggestions: suggestions('greeting')
      };
    }
    push(session, 'user', raw);
    var lower = raw.toLowerCase();
    var folded = fold(raw);
    var tokens = contentTokens(folded);

    if (session.flow && session.flow.kind === 'report') {
      if (/^cancel$|^never mind$|^nevermind$|^stop$/i.test(raw)) {
        session.flow = null;
        return finish(session, 'No worries. We can leave the report. I’m still here.', { suggestions: suggestions('greeting') }, null);
      }
      var step = nextReportStep(session, raw);
      return finish(session, step.reply, { suggestions: suggestions('open') }, step.action);
    }
    if (/^send$|send (it|this|to scout)|pack (it|this)/i.test(lower)) {
      return finish(session, 'Okay. I’ll put a copy and a short summary on the screen. You can share it, or open a GitHub issue for Scout. I can’t deliver it myself.', { suggestions: suggestions('greeting') }, { type: 'send' });
    }
    if (/\b(pi rat|pirat|blog)\b/.test(folded)) {
      var posts = ctx && ctx.blog && Array.isArray(ctx.blog.posts) ? ctx.blog.posts.slice() : [];
      posts.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      var latest = posts[0];
      if (/\bwho\b/.test(folded) && /\b(pi rat|pirat)\b/.test(folded)) {
        return finish(session, 'Pi-rat is the family’s one-eyed fancy rat. She is playful and likes kitchen adventures. She writes the weekly blog with me. Her picture in the app is a drawing for now.', { links: [{ label: 'Open the blog', tab: 'blog' }], suggestions: ['what’s on the blog?'] }, null);
      }
      if (!latest) {
        return finish(session, 'The blog file isn’t on this phone yet.', { links: [{ label: 'Open the blog', tab: 'blog' }] }, null);
      }
      return finish(session, 'The newest blog issue is “' + latest.title + '.” ' + (latest.dek || '') + ' It covers the week of ' + latest.weekOf + ' to ' + latest.weekEnd + '.', { links: [{ label: 'Open the blog', tab: 'blog' }], suggestions: ['who is Pi-rat?'] }, null);
    }
    if (wantsReport(lower)) {
      var product = plainProduct(ctx);
      session.flow = {
        kind: 'report',
        step: 'ingredients',
        draft: {
          productName: product ? product.name : '',
          productCode: product ? (product.code || '') : '',
          brand: product ? (product.brand || '') : '',
          kind: product ? (product.kind || 'food') : 'food'
        }
      };
      return finish(session, 'Okay. We’ll do this one step at a time' + (product ? ' for ' + product.name : '') + '. What ingredients did you notice? Paste a list if you have it, or say you’re not sure.', { suggestions: ['cancel'] }, null);
    }

    var judged = scoreIntents(folded, tokens, ctx);
    var found = attachCorpus(judged.scores, ctx, folded, tokens);
    var intent = pickIntent(judged.scores, { definition: judged.definition, anyClean: judged.anyClean });
    var packed = null;

    if (intent === 'identity') {
      packed = { text: 'I’m Torty, the tortoise on this app. I read ingredient lists with you. I live on this phone. There’s no one else hiding in the chat.', links: [] };
    } else if (intent === 'greeting') {
      packed = { text: 'Hey. I’m around. Ask me about a product, an ingredient, today’s news, a place, or a lab test.', links: [] };
    } else if (intent === 'help') {
      packed = {
        text: 'I can look through the catalog, the Ingredient Book, news, the food map, and lab tests on this phone. I can also walk through a report. Say report, or ask something like “any clean cereal?”',
        links: [
          { label: 'Catalog', tab: 'catalog' },
          { label: 'Ingredient Book', tab: 'book' },
          { label: 'News', tab: 'news' },
          { label: 'Map', tab: 'map' }
        ]
      };
    } else if (intent === 'rules' && /\bbetter for you\b|\bsuper clean\b/.test(folded)) {
      packed = { text: explainBetter(), links: [{ label: 'Scoring rules', act: 'standards' }] };
    } else if (intent === 'rules' && /\bseed oils?\b/.test(folded)) {
      packed = { text: explainSeedOils(), links: [{ label: 'Scoring rules', act: 'standards' }, { label: 'Ingredient Book', tab: 'book' }] };
    } else if (intent === 'rules') {
      packed = { text: explainRules(), links: [{ label: 'Scoring rules', act: 'standards' }] };
    } else if (intent === 'open') {
      packed = answerOpen(ctx);
    } else if (intent === 'news') {
      packed = answerNews(ctx, folded, found.newsSubject);
    } else if (intent === 'lab') {
      packed = answerLabs(ctx, found.labTokens.length ? found.labTokens : found.must);
    } else if (intent === 'place' && found.placeHits.length && found.placeHits[0].cover >= 0.9 && !judged.anyClean && !/\b(near me|nearby|closest|nearest|around me|get|find|buy)\b/.test(folded) && found.must.some(function (t) { return !CITIES[t] && t !== 'las'; })) {
      packed = answerOnePlace(ctx, found.placeHits);
    } else if (intent === 'place') {
      packed = answerPlaces(ctx, folded, tokens);
    } else if (intent === 'ingredient' && found.ingredient) {
      packed = {
        text: ingredientNote(found.ingredient),
        links: [
          { label: found.ingredient.name + ' in the book', act: 'ingredient', name: found.ingredient.name, kind: found.ingredient.kind || 'food' },
          { label: 'Ingredient Book', tab: 'book' }
        ]
      };
    } else if (intent === 'product') {
      packed = answerProducts(ctx, found.must, tokens);
    } else if (intent === 'ingredient') {
      packed = unknown();
    }

    if (!packed) packed = unknown();
    if (!packed.links) packed.links = [];
    return finish(session, packed.text, { links: packed.links, suggestions: suggestions(intent || 'unknown') }, null);
  }

  function wantsReport(text) {
    var t = String(text || '').toLowerCase();
    if (/\b(lab|news|headline|tested|testing)\b/.test(t) && !/\b(something(?:'s| is) off|wrong with|flag this)\b/.test(t)) {
      if (!/^(report|file a report|i want to report)\b/.test(t)) return false;
    }
    return /\breports?\b|\bsomething(?:'s| is) off\b|\bwrong with\b|\bflag this\b/i.test(t);
  }

  function wantsLocation(text) {
    return /\b(near me|nearby|close to me|around me|closest to me|nearest to me)\b/i.test(String(text || ''));
  }

  function analyzeDraft(draft) {
    draft = draft || {};
    var blob = [draft.ingredients, draft.oils, draft.certs, draft.note].filter(Boolean).join('. ');
    var bits = [];
    var oils = R.findSeedOils ? R.findSeedOils(R.normalize(blob)) : [];
    if (oils.length) {
      bits.push('I’d skip a seed oil like ' + oils[0].match + '. A Better for You bump would not move that into Eat as you like.');
    } else if (/\bolive|\bavocado|\bcoconut|\bbutter|\bghee|\btallow|\blard\b/i.test(blob)) {
      bits.push('The fats you named are the ones I treat as the better cooking fats.');
    } else if (draft.oils) {
      bits.push('I don’t have a firm read on that fat yet, so I’m just saving what you wrote.');
    }
    if (draft.ingredients && draft.ingredients.length > 12 && /,/.test(draft.ingredients)) {
      var g = R.grade(draft.ingredients, { productName: draft.productName || '' });
      bits.push('If I grade that list as written, my take is ' + g.score + ', ' + g.band.label + '.');
    } else {
      bits.push('I don’t have a full ingredient list, so this stays a note.');
    }
    if (/^(y|yes|yeah|yep)\b/i.test(draft.better || '')) {
      bits.push('I’ll save that you want a Better for You look. Asking does not change the shared score by itself.');
    }
    return bits.join(' ');
  }

  function nextReportStep(session, text) {
    var flow = session.flow;
    var draft = flow.draft;
    var reply;
    if (flow.step === 'ingredients') {
      draft.ingredients = text;
      flow.step = 'oils';
      reply = 'Got it. Any oils or fats on the label? Olive, avocado, canola, or not sure is fine.';
    } else if (flow.step === 'oils') {
      draft.oils = text;
      flow.step = 'certs';
      reply = 'Any certifications printed on there? Organic, non-GMO, grass-fed, or none.';
    } else if (flow.step === 'certs') {
      draft.certs = text;
      flow.step = 'better';
      reply = 'Want me to mark a Better for You request? Yes or no. That’s a Tortuga badge someone can review, not a score I change tonight.';
    } else if (flow.step === 'better') {
      draft.better = text;
      flow.step = 'note';
      reply = 'Anything else Scout should see? A short note is enough. Say skip if you’re done.';
    } else {
      draft.note = /^skip$/i.test(text) ? '' : text;
      var analysis = analyzeDraft(draft);
      session.flow = null;
      reply = analysis + ' I saved that on this phone. I can pack a copy for Scout whenever you want. I don’t have Scout in this chat. Say send and I’ll get the package ready.';
      return { reply: reply, action: { type: 'save-report', report: draft, analysis: analysis } };
    }
    return { reply: reply, action: null };
  }

  return {
    fresh: fresh,
    respond: respond,
    analyzeDraft: analyzeDraft,
    wantsLocation: wantsLocation
  };
});
