// Run: node tests/phase3.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Progress = require('../progress.js');
const Pantry = require('../pantry.js');
const Swaps = require('../swaps.js');

const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const household = JSON.parse(fs.readFileSync(path.join(root, 'data', 'household.json'), 'utf8'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

function scan(day, score, code) {
  return { code: code || day, name: 'Item ' + day, score: score, day: day, at: day + 'T18:00:00.000Z', seedOil: false };
}

console.log('Progress');
test('recent history keeps more than the old 8, and the log keeps repeats', () => {
  assert.ok(Progress.RECENT_CAP > 8);
  let recent = [];
  for (let i = 0; i < 12; i++) recent = Progress.pushRecent(recent, { code: 'c' + i, name: 'P' + i, score: 10 });
  assert.equal(recent.length, 12);
  assert.equal(recent[0].code, 'c11');
  recent = Progress.pushRecent(recent, { code: 'c0', name: 'again', score: 11 });
  assert.equal(recent.filter(row => row.code === 'c0').length, 1);
  let log = [];
  log = Progress.pushLog(log, scan('2026-12-14', 80, 'same'));
  log = Progress.pushLog(log, scan('2026-12-15', 40, 'same'));
  assert.equal(log.length, 2);
});

test('the weekly score is Mon–Sun in Los Angeles and uses only saved scores', () => {
  assert.equal(Progress.weekStart('2026-12-16'), '2026-12-14');
  assert.equal(Progress.weekStart('2026-12-14'), '2026-12-14');
  assert.equal(Progress.weekStart('2026-12-20'), '2026-12-14');
  assert.equal(Progress.weekStart('2026-12-21'), '2026-12-21');
  const log = [
    scan('2026-12-13', 10),
    scan('2026-12-14', 80),
    scan('2026-12-16', 60),
    scan('2026-12-20', 70),
    scan('2026-12-21', 100)
  ];
  const week = Progress.weekly(log, '2026-12-16');
  assert.equal(week.count, 3);
  assert.equal(week.score, 70);
  assert.equal(week.weekStart, '2026-12-14');
  assert.equal(Progress.weekly([], '2026-12-16').score, null);
});

test('badges and growth come from real scans, a clean streak, and a swap', () => {
  assert.equal(Progress.stage(0).id, 'hatchling');
  assert.equal(Progress.stage(1).id, 'little');
  assert.equal(Progress.stage(5).id, 'growing');
  assert.equal(Progress.stage(15).id, 'sturdy');
  assert.equal(Progress.stage(40).id, 'desert');
  let log = [scan('2026-12-16', 80)];
  assert.ok(Progress.badges(log, { today: '2026-12-16' }).some(b => b.id === 'first-scan'));
  assert.equal(Progress.badges(log, { today: '2026-12-16' }).some(b => b.id === 'ten-scans'), false);
  log = [];
  for (let i = 0; i < 10; i++) log.push(scan('2026-12-16', 40, 's' + i));
  assert.ok(Progress.badges(log, { today: '2026-12-16' }).some(b => b.id === 'ten-scans'));
  const clean = [scan('2026-12-16', 90, 'a'), scan('2026-12-15', 80, 'b'), scan('2026-12-14', 70, 'c')];
  assert.equal(Progress.streak(clean), 3);
  assert.ok(Progress.badges(clean, { today: '2026-12-16' }).some(b => b.id === 'clean-streak'));
  assert.equal(Progress.badges(clean, { today: '2026-12-16', swaps: 0 }).some(b => b.id === 'first-swap'), false);
  assert.ok(Progress.badges(clean, { today: '2026-12-16', swaps: 1 }).some(b => b.id === 'first-swap'));
  const earned = Progress.badges(log, { today: '2026-12-16' }).map(b => b.label).join(' ');
  assert.doesNotMatch(earned, /Bobby Approved|Seed Oil Scout|Olive|FlavCity/);
});

console.log('Pantry');
test('the kitchen score is the average, and seed-oil fails come first', () => {
  let box = Pantry.add([], { name: 'Quiet oats', code: '1', score: 10, seedOil: false, id: 'a' });
  box = Pantry.add(box.items, { name: 'Canola spray', code: '2', score: 50, seedOil: true, id: 'b' });
  box = Pantry.add(box.items, { name: 'Limit yogurt', code: '3', score: 20, seedOil: false, id: 'c' });
  const sum = Pantry.summary(box.items);
  assert.equal(sum.score, 27);
  assert.deepEqual(sum.swapFirst.map(item => item.name), ['Canola spray', 'Quiet oats', 'Limit yogurt']);
  const again = Pantry.add(box.items, { name: 'Other', code: '2', score: 99, seedOil: false });
  assert.equal(again.status, 'duplicate');
  assert.equal(again.items[1].score, 50);
});

console.log('Swaps');
test('a low yogurt suggests a real Eat yogurt, and crackers do not borrow another food', () => {
  const yogurt = catalog.products.find(p => p.barcode === '0818290014498');
  const found = Swaps.find(yogurt, catalog.products, household.products);
  assert.equal(found.kind.id, 'yogurt');
  assert.ok(found.items.length >= 1);
  found.items.forEach(item => {
    const source = catalog.products.find(p => p.barcode === item.code);
    assert.ok(source);
    assert.equal(item.score, source.grade.score);
    assert.ok(item.score >= 60);
    assert.equal(Swaps.kindOf(source.name, source.brand).id, 'yogurt');
    assert.notEqual(item.code, yogurt.barcode);
  });
  const cracker = catalog.products.find(p => p.barcode === '0014100085485');
  const none = Swaps.find(cracker, catalog.products, household.products);
  assert.equal(none.kind.id, 'cracker');
  assert.equal(none.items.length, 0);
  assert.match(none.note, /won’t suggest a different kind/i);
  const mystery = Swaps.find({ name: 'zzzz quartz', brand: '', code: '9' }, catalog.products, household.products);
  assert.equal(mystery.kind, null);
  assert.equal(mystery.items.length, 0);
  assert.match(mystery.note, /won’t guess/i);
});

test('butter with oil in the name stays butter, and a clean oil is a real catalog score', () => {
  assert.equal(Swaps.kindOf('Butter with Sea Salt & Avocado Oil', 'Chosen Foods').id, 'butter');
  assert.equal(Swaps.kindOf('Chipotle avocado oil spray', 'Chosen Foods').id, 'oil');
  const bad = catalog.products.find(p => /canola cooking spray/i.test(p.name));
  const oils = Swaps.find(bad, catalog.products, household.products);
  assert.equal(oils.kind.id, 'oil');
  assert.ok(oils.items.every(item => item.score >= 60));
  assert.ok(oils.items.some(item => /avocado oil|coconut oil/i.test(item.name)));
});

console.log('Shell');
test('progress, pantry, and swaps are in the shell, and the cache moved to v16', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(html, /id="progressCard"/);
  assert.match(html, /id="pantryCard"/);
  assert.match(html, /progress\.js/);
  assert.match(html, /pantry\.js/);
  assert.match(html, /swaps\.js/);
  assert.match(sw, /tortuga-shell-v16/);
  assert.match(app, /tortuga\.scans\.v1/);
  assert.match(app, /tortuga\.pantry\.v1/);
  assert.match(app, /Add to pantry/);
  const tabbar = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal((tabbar.match(/data-tab="/g) || []).length, 6);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
