// Run: node tests/phase2.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Tips = require('../tips.js');
const List = require('../list.js');
const R = require('../rules.js');

const root = path.join(__dirname, '..');
const news = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news.json'), 'utf8'));
const summary = R.rulesSummary();

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

function headlines() {
  const out = [];
  news.reports.forEach(report => (report.items || []).forEach(item => out.push(item.headline)));
  return out;
}

function urls() {
  const out = [];
  news.reports.forEach(report => (report.items || []).forEach(item => { if (item.sourceUrl) out.push(item.sourceUrl); }));
  (summary.glyphosate.sources || []).forEach(s => out.push(s.url));
  if (summary.dirtyDozen.url) out.push(summary.dirtyDozen.url);
  return out;
}

console.log('Daily tip');
test('the same Los Angeles date always picks the same sourced tip', () => {
  const a = Tips.pick({ reports: news.reports, summary: summary, date: '2026-12-16' });
  const b = Tips.pick({ reports: news.reports, summary: summary, date: '2026-12-16' });
  assert.deepEqual(a, b);
  assert.equal(a.date, '2026-12-16');
  assert.ok(a.text.length > 12);
  assert.doesNotMatch(a.text, /Bobby Approved|Seed Oil Scout|FlavCity|official Olive/i);
});

test('every tip is a news headline or a rule list, with a real source', () => {
  const known = headlines();
  const knownUrls = urls();
  const tips = Tips.candidates({ reports: news.reports, summary: summary });
  assert.ok(tips.length > 20);
  tips.forEach(tip => {
    assert.doesNotMatch(tip.text, /Bobby Approved|Seed Oil Scout|FlavCity|official Olive/i);
    if (tip.kind === 'news') {
      assert.ok(known.indexOf(tip.text) >= 0, tip.text);
      assert.ok(knownUrls.indexOf(tip.href) >= 0);
      assert.equal(tip.act, '');
    } else {
      assert.equal(tip.kind, 'rules');
      if (tip.href) assert.ok(knownUrls.indexOf(tip.href) >= 0, tip.href);
      else assert.equal(tip.act, 'standards');
      if (/seed oil costs/.test(tip.text)) assert.match(tip.text, new RegExp(String(summary.points.seedOil)));
      if (/Dirty Dozen/.test(tip.text)) assert.match(tip.text, new RegExp(summary.dirtyDozen.items[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
  });
});

test('two dates can pick different tips, and an empty pool picks nothing', () => {
  const first = Tips.pick({ reports: news.reports, summary: summary, date: '2026-12-16' });
  let other = first;
  for (let day = 1; day <= 40; day++) {
    const date = '2026-11-' + String(day).padStart(2, '0');
    other = Tips.pick({ reports: news.reports, summary: summary, date: date });
    if (other.text !== first.text) break;
  }
  assert.notEqual(other.text, first.text);
  assert.equal(Tips.pick({ reports: [], summary: {}, date: '2026-12-16' }), null);
});

console.log('Grocery list');
test('a product keeps its grade, and the same barcode is not added twice', () => {
  let result = List.add([], { name: 'Cheerios', brand: 'Cheerios', code: '0016000275287', score: 11, bandLabel: 'Avoid' });
  assert.equal(result.status, 'added');
  assert.equal(result.items[0].score, 11);
  assert.equal(result.items[0].bandLabel, 'Avoid');
  assert.equal(result.items[0].checked, false);
  const again = List.add(result.items, { name: 'Cheerios Honey', code: '0016000275287', score: 99, bandLabel: 'Eat as you like' });
  assert.equal(again.status, 'duplicate');
  assert.equal(again.items.length, 1);
  assert.equal(again.items[0].score, 11);
});

test('a typed item has no invented score, and a blank name is refused', () => {
  const result = List.add([], { name: '  oat milk  ' });
  assert.equal(result.status, 'added');
  assert.equal(result.items[0].name, 'oat milk');
  assert.equal(result.items[0].score, null);
  const blank = List.add(result.items, { name: '   ' });
  assert.equal(blank.status, 'empty');
  assert.equal(blank.items.length, 1);
  const dup = List.add(result.items, { name: 'Oat Milk' });
  assert.equal(dup.status, 'duplicate');
});

test('items can be checked, removed, and cleared, and the text copy shows the grade', () => {
  const added = List.add([], { name: 'Cheerios', brand: 'Cheerios', code: '0016000275287', score: 11, bandLabel: 'Avoid', id: 'c1' });
  const withNote = List.add(added.items, { name: 'oat milk', id: 'n1' });
  const checked = List.toggle(withNote.items, 'c1');
  assert.equal(checked[0].checked, true);
  assert.equal(checked[1].checked, false);
  const text = List.asText(checked);
  assert.match(text, /\[x\] Cheerios \(Cheerios\) — 11 Avoid/);
  assert.match(text, /\[ \] oat milk/);
  assert.match(text, /Tortuga’s own/);
  assert.doesNotMatch(text, /Bobby Approved|Seed Oil Scout|Olive/);
  const removed = List.remove(checked, 'n1');
  assert.equal(removed.length, 1);
  assert.deepEqual(List.clear(), []);
  assert.match(List.asText([]), /nothing yet/);
});

console.log('Shell');
test('the home screen has the tip and the list, and the tab bar stays at six', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(html, /id="dailyTip"/);
  assert.match(html, /id="groceryList"/);
  assert.match(html, /id="listForm"/);
  assert.match(html, /tips\.js/);
  assert.match(html, /list\.js/);
  assert.match(sw, /tortuga-shell-v14/);
  assert.match(sw, /tips\.js/);
  assert.match(sw, /list\.js/);
  assert.match(app, /tortuga\.list\.v1/);
  assert.match(app, /data-act="add-list"/);
  const tabbar = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal((tabbar.match(/data-tab="/g) || []).length, 6);
  assert.doesNotMatch(tabbar, /data-tab="list"/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
