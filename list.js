/*
 * Grocery list. Stays in memory here; the app saves it on the phone.
 * Works in the browser (window.TortugaList) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TortugaList = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function fold(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function copy(items) {
    return (items || []).map(function (item) {
      return {
        id: item.id,
        name: item.name,
        brand: item.brand || '',
        code: item.code || '',
        score: item.score == null ? null : item.score,
        bandLabel: item.bandLabel || '',
        kind: item.kind || '',
        checked: !!item.checked
      };
    });
  }

  function sameItem(a, b) {
    if (a.code && b.code && String(a.code) === String(b.code)) return true;
    if (!a.code && !b.code && fold(a.name) === fold(b.name)) return true;
    return false;
  }

  function add(items, item) {
    var name = String(item && item.name || '').replace(/\s+/g, ' ').trim();
    if (!name) return { items: copy(items), status: 'empty' };
    var nextItem = {
      name: name,
      brand: String(item.brand || '').replace(/\s+/g, ' ').trim(),
      code: String(item.code || '').trim(),
      score: item.score == null || item.score === '' ? null : Number(item.score),
      bandLabel: String(item.bandLabel || '').trim(),
      kind: item.kind || '',
      checked: false
    };
    if (nextItem.score !== nextItem.score) nextItem.score = null;
    var list = copy(items);
    if (list.some(function (row) { return sameItem(row, nextItem); })) {
      return { items: list, status: 'duplicate' };
    }
    nextItem.id = item.id || ('item-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    list.push(nextItem);
    return { items: list, status: 'added' };
  }

  function toggle(items, id) {
    return copy(items).map(function (item) {
      if (item.id === id) item.checked = !item.checked;
      return item;
    });
  }

  function remove(items, id) {
    return copy(items).filter(function (item) { return item.id !== id; });
  }

  function clear() {
    return [];
  }

  function asText(items) {
    var list = items || [];
    if (!list.length) return 'Grocery list\n(nothing yet)';
    var lines = ['Grocery list'];
    list.forEach(function (item) {
      var brand = item.brand ? ' (' + item.brand + ')' : '';
      var grade = item.score == null ? '' : ' — ' + item.score + (item.bandLabel ? ' ' + item.bandLabel : '');
      lines.push((item.checked ? '[x] ' : '[ ] ') + item.name + brand + grade);
    });
    lines.push('Scores are Tortuga’s own.');
    return lines.join('\n');
  }

  return { add: add, toggle: toggle, remove: remove, clear: clear, asText: asText };
});
