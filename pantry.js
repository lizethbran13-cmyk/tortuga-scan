/*
 * Pantry check. The kitchen score is the average of Tortuga scores
 * already on the items. Seed-oil fails are listed first.
 * Works in the browser (window.TortugaPantry) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaPantry = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function fold(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function copy(items) {
    return (items || []).map(function (item) {
      return {
        id: item.id,
        code: item.code || '',
        name: item.name,
        brand: item.brand || '',
        score: item.score == null ? null : item.score,
        bandLabel: item.bandLabel || '',
        seedOil: !!item.seedOil,
        kind: item.kind || ''
      };
    });
  }

  function add(items, item) {
    var name = String(item && item.name || '').replace(/\s+/g, ' ').trim();
    if (!name) return { items: copy(items), status: 'empty' };
    var next = {
      name: name,
      brand: String(item.brand || '').replace(/\s+/g, ' ').trim(),
      code: String(item.code || '').trim(),
      score: item.score == null || item.score === '' ? null : Number(item.score),
      bandLabel: String(item.bandLabel || '').trim(),
      seedOil: !!item.seedOil,
      kind: item.kind || ''
    };
    if (next.score !== next.score) next.score = null;
    var list = copy(items);
    var dup = list.some(function (row) {
      if (next.code && row.code === next.code) return true;
      return !next.code && !row.code && fold(row.name) === fold(next.name);
    });
    if (dup) return { items: list, status: 'duplicate' };
    next.id = item.id || ('pantry-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    list.push(next);
    return { items: list, status: 'added' };
  }

  function remove(items, id) {
    return copy(items).filter(function (item) { return item.id !== id; });
  }

  function summary(items) {
    var list = copy(items);
    var scored = list.filter(function (item) { return item.score != null; });
    var score = scored.length
      ? Math.round(scored.reduce(function (n, item) { return n + item.score; }, 0) / scored.length)
      : null;
    var swapFirst = list.filter(function (item) {
      return item.score != null && (item.seedOil || item.score < 60);
    }).sort(function (a, b) {
      if (a.seedOil !== b.seedOil) return a.seedOil ? -1 : 1;
      return a.score - b.score;
    });
    return { count: list.length, scored: scored.length, score: score, swapFirst: swapFirst };
  }

  return { add: add, remove: remove, summary: summary };
});
