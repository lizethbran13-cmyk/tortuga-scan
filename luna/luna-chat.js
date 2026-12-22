/*
 * Luna chat. On-device only. Answers from catalog, news, approved picks,
 * goals, and the person's allergen list. Says it does not know when the
 * saved data does not cover the question. Does not call a model.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./luna-core.js'), require('../rules.js'));
  } else {
    root.LunaChat = factory(root.LunaCore, root.ScoutRules);
  }
})(typeof self !== 'undefined' ? self : this, function (Core, R) {
  'use strict';

  function fresh() {
    return {
      messages: [{
        role: 'luna',
        text: 'Hi, I’m Luna. Ask me about a product in this catalog, today’s news, an approved pick, or your goals. I only use what is saved on this phone. If I don’t have it, I’ll say so.',
        suggestions: ['What news is there today?', 'Show approved snacks', 'Any clean cereal?', 'What is my avoid list?'],
        links: []
      }]
    };
  }

  function fold(s) {
    return R.normalize(s);
  }

  function lastNews(ctx) {
    var reports = (ctx && ctx.news) || [];
    return reports[0] || null;
  }

  function productLine(p) {
    var g = Core.gradeProduct(p);
    var band = g.band && (g.band.label || g.band) || '';
    return p.name + (p.brand ? ' (' + p.brand + ')' : '') + ' scores ' + g.score + ', ' + band + '.';
  }

  function sourceLink(p) {
    var href = p.sourceUrl || p.offUrl || '';
    if (!href) return [];
    return [{ label: p.sourceName || (p.offUrl ? 'Open Food Facts' : 'Source'), href: href }];
  }

  function findNamed(products, q) {
    var hits = Core.searchProducts(products, q);
    if (hits.length) return hits;
    var words = fold(q).split(' ').filter(function (w) { return w.length > 3; });
    if (!words.length) return [];
    return (products || []).filter(function (p) {
      var blob = fold((p.name || '') + ' ' + (p.brand || ''));
      return words.every(function (w) { return blob.indexOf(w) >= 0; });
    }).slice(0, 6);
  }

  function respond(session, text, ctx) {
    session = session || fresh();
    ctx = ctx || {};
    var q = String(text || '').trim();
    var reply = { role: 'luna', text: '', links: [], suggestions: [] };
    var products = ctx.products || [];
    var prefs = ctx.prefs || Core.defaultPrefs();

    session.messages.push({ role: 'user', text: q, links: [] });

    if (!q) {
      reply.text = 'Ask me a question and I’ll check the catalog and news saved on this phone.';
    } else if (/^(hi|hello|hey|who are you)\b/i.test(q)) {
      reply.text = 'I’m Luna, the rat for this dark-mode scanner. I live on this phone. I don’t call a person or a cloud model.';
    } else if (/\b(news|today|headline)\b/i.test(q)) {
      var report = lastNews(ctx);
      if (!report) {
        reply.text = 'I don’t have a news report saved on this phone.';
      } else {
        var item = (report.items || [])[0];
        reply.text = report.title + '. ' + (report.dek || '') + (item ? ' One item: ' + item.headline + '. ' + item.summary : '');
        reply.links = (report.items || []).slice(0, 3).map(function (it) {
          return { label: it.sourceName || 'Source', href: it.sourceUrl };
        }).filter(function (l) { return l.href; });
      }
    } else if (/\b(approved|verified pick|store pick)\b/i.test(q)) {
      var groups = Core.approvedByCategory(products);
      if (!groups.length) {
        reply.text = 'I don’t have any Tortuga verified store picks in the saved catalog.';
      } else {
        reply.text = 'Tortuga approved picks are the verified store items, not every product that scores 60. ' +
          groups.map(function (g) {
            return g.category + ': ' + g.items.map(function (p) { return p.name; }).join(', ');
          }).join('. ') + '.';
        reply.links = [{ label: 'Open approved list', href: '#approved' }];
      }
    } else if (/\b(allergen|avoid list|what do i avoid)\b/i.test(q)) {
      var a = (prefs.allergens || []).map(function (id) {
        var hit = Core.ALLERGENS.filter(function (x) { return x.id === id; })[0];
        return hit ? hit.label : id;
      });
      var v = (prefs.avoid || []).map(function (id) {
        var hit = Core.AVOID.filter(function (x) { return x.id === id; })[0];
        return hit ? hit.label : id;
      });
      if (!a.length && !v.length) {
        reply.text = 'You haven’t picked allergens or things to avoid yet. Open the avoid list to set them. They stay on this phone.';
      } else {
        reply.text = 'On this phone you asked me to flag: ' + a.concat(v).join(', ') + '. I only flag what the ingredient list actually says.';
      }
      reply.links = [{ label: 'Edit avoid list', href: '#avoid' }];
    } else if (/\b(goal|goals|tracker)\b/i.test(q)) {
      var goals = (ctx.goals && ctx.goals.items) || [];
      if (!goals.length) reply.text = 'I don’t have goals saved yet.';
      else reply.text = 'Your goals on this phone: ' + goals.map(function (g) { return g.title; }).join('; ') + '.';
      reply.links = [{ label: 'Open goals', href: '#goals' }];
    } else if (/\b(alternative|swap|instead)\b/i.test(q)) {
      var named = findNamed(products, q.replace(/\b(alternative|alternatives|swap|instead|for|to)\b/gi, ' '));
      if (!named.length) {
        reply.text = 'I don’t know which product you want a swap for. Name one from the catalog, or scan it first.';
      } else {
        var swap = Core.alternativesFor(named[0], ctx.foods || [], ctx.household || []);
        if (!swap.items.length) reply.text = swap.note || 'I don’t have a same-kind swap in Eat as you like.';
        else {
          reply.text = 'Same-kind Eat as you like swaps for ' + named[0].name + ': ' +
            swap.items.map(function (it) { return it.name + ' (' + it.score + ')'; }).join(', ') +
            '. These come from Tortuga’s catalog swaps, not a third-party list.';
        }
        reply.links = sourceLink(named[0]);
      }
    } else if (/\b(clean|best|cereal|yogurt|chip|cookie|soap|detergent)\b/i.test(q) || /\bscore\b/i.test(q) || findNamed(products, q).length) {
      var hits = findNamed(products, q.replace(/\b(any|clean|best|what|about|is|the|a|an|score|of)\b/gi, ' '));
      if (!hits.length) {
        reply.text = 'I don’t know. That isn’t in the catalog saved on this phone, and I won’t invent a product or a score.';
      } else {
        var top = hits.slice(0, 3);
        reply.text = top.map(productLine).join(' ') + ' Scores are Tortuga’s own, from rules.js.';
        reply.links = sourceLink(top[0]);
        var flags = Core.flagProduct(top[0], prefs);
        if (flags.flagged) {
          reply.text += ' Heads up: this one hits ' + flags.allergens.concat(flags.avoids).map(function (h) { return h.label; }).join(', ') + ' from the ingredient list.';
        }
      }
    } else {
      reply.text = 'I don’t know. I can talk about catalog products, news saved here, approved picks, alternatives, your goals, and your avoid list. I won’t guess.';
      reply.suggestions = ['What news is there today?', 'Show approved snacks', 'Any clean cereal?'];
    }

    session.messages.push(reply);
    return { session: session, replies: [reply.text], message: reply };
  }

  return { fresh: fresh, respond: respond };
});
