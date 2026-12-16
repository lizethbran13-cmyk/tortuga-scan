/*
 * Daily Torty tip. Picked from news headlines and the scoring rules
 * already on the phone. The same Los Angeles date always picks the same tip.
 * Works in the browser (window.TortugaTips) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaTips = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function today(timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone || 'America/Los_Angeles',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch (e) {
      var d = new Date();
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
  }

  function candidates(opts) {
    opts = opts || {};
    var tips = [];
    (opts.reports || []).forEach(function (report) {
      (report.items || []).forEach(function (item) {
        if (!item || !item.headline || !/^https:\/\//i.test(item.sourceUrl || '')) return;
        tips.push({
          kind: 'news',
          text: String(item.headline),
          sourceName: item.sourceName || 'Source',
          href: item.sourceUrl,
          act: ''
        });
      });
    });
    var s = opts.summary || {};
    var points = s.points || {};
    if (points.seedOil != null && points.eatAt != null) {
      tips.push({
        kind: 'rules',
        text: 'A seed oil costs ' + points.seedOil + ' points. Eat as you like starts at ' + points.eatAt + '.',
        sourceName: 'Tortuga scoring rules',
        href: '',
        act: 'standards'
      });
    }
    if (s.seedOils && s.seedOils.length) {
      tips.push({
        kind: 'rules',
        text: 'Seed oils on the skip list include ' + s.seedOils.slice(0, 6).join(', ') + '.',
        sourceName: 'Tortuga scoring rules',
        href: '',
        act: 'standards'
      });
    }
    if (s.notSeedOils && s.notSeedOils.length) {
      tips.push({
        kind: 'rules',
        text: 'These are not seed oils: ' + s.notSeedOils.slice(0, 8).join(', ') + '.',
        sourceName: 'Tortuga scoring rules',
        href: '',
        act: 'standards'
      });
    }
    if (s.dirtyDozen && s.dirtyDozen.items && s.dirtyDozen.items.length) {
      tips.push({
        kind: 'rules',
        text: 'Dirty Dozen ' + s.dirtyDozen.year + ': ' + s.dirtyDozen.items.join('; ') + '.',
        sourceName: s.dirtyDozen.source || 'Dirty Dozen source',
        href: /^https:\/\//i.test(s.dirtyDozen.url || '') ? s.dirtyDozen.url : '',
        act: ''
      });
    }
    if (s.glyphosate && s.glyphosate.crops && s.glyphosate.crops.length && s.glyphosate.sources && s.glyphosate.sources[0]) {
      var source = s.glyphosate.sources[0];
      tips.push({
        kind: 'rules',
        text: 'Glyphosate-prone crops on this list include ' + s.glyphosate.crops.slice(0, 6).join('; ') + '.',
        sourceName: source.name || 'Glyphosate source',
        href: /^https:\/\//i.test(source.url || '') ? source.url : '',
        act: ''
      });
    }
    return tips;
  }

  function indexForDate(date, count) {
    var s = String(date || '');
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % count;
  }

  function pick(opts) {
    opts = opts || {};
    var date = opts.date || today();
    var tips = candidates(opts);
    if (!tips.length) return null;
    var tip = tips[indexForDate(date, tips.length)];
    return {
      date: date,
      kind: tip.kind,
      text: tip.text,
      sourceName: tip.sourceName,
      href: tip.href,
      act: tip.act
    };
  }

  return { today: today, candidates: candidates, pick: pick, indexForDate: indexForDate };
});
