// Run: node tests/luna.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../rules.js');
const Core = require('../luna/luna-core.js');
const Chat = require('../luna/luna-chat.js');

const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const household = JSON.parse(fs.readFileSync(path.join(root, 'data', 'household.json'), 'utf8'));
const news = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news.json'), 'utf8'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

function foods() {
  return catalog.products.map(p => Object.assign({ kind: 'food', code: p.barcode }, p));
}
function homes() {
  return household.products.map(p => Object.assign({ kind: 'household', code: p.barcode }, p));
}
function all() { return foods().concat(homes()); }

console.log('Luna shell');
test('Luna is a separate dark-mode installable app with its own rat mark', () => {
  const html = fs.readFileSync(path.join(root, 'luna', 'index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'luna', 'manifest.webmanifest'), 'utf8'));
  const sw = fs.readFileSync(path.join(root, 'luna', 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'luna', 'styles.css'), 'utf8');
  const svg = fs.readFileSync(path.join(root, 'luna', 'icons', 'luna-mark.svg'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /color-scheme" content="dark"/);
  assert.match(html, /manifest.webmanifest/);
  assert.match(html, /luna-core\.js/);
  assert.match(html, /id="onboardSave"/);
  assert.match(html, /id="view-shelf"/);
  assert.match(html, /id="view-chat"/);
  assert.match(html, /id="view-goals"/);
  assert.match(html, /id="view-approved"/);
  assert.match(html, /id="view-news"/);
  assert.match(html, /\.\.\/rules\.js/);
  assert.match(html, /Not affiliated with FlavCity, Bobby Approved, Olive, or Seed Oil Scout/);
  assert.match(css, /color-scheme:\s*dark/);
  assert.equal(manifest.scope, './');
  assert.equal(manifest.name, 'Luna');
  assert.match(sw, /luna-shell-v2/);
  assert.match(sw, /\.\.\/data\/catalog\.json/);
  assert.match(svg, /fancy rat/);
  assert.doesNotMatch(svg, /photo of Luna/i);
  assert.doesNotMatch(main, /luna\/index/);
  ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].forEach(name => {
    assert.ok(fs.existsSync(path.join(root, 'luna', 'icons', name)), name);
  });
});

console.log('Scoring reuse');
test('Luna regrades catalog items with Tortuga rules and does not change stored scores', () => {
  const cheer = catalog.products.find(p => p.barcode === '0016000275287');
  const g = Core.gradeProduct(Object.assign({ kind: 'food' }, cheer));
  assert.equal(g.score, cheer.grade.score);
  assert.equal(g.score, R.grade(cheer.ingredients, {
    novaGroup: cheer.nova,
    sugars100g: cheer.nutriments && cheer.nutriments.sugars100g,
    productName: cheer.name,
    brand: cheer.brand,
    labels: cheer.labels,
    labelsTags: cheer.labelsTags,
    badges: cheer.badges
  }).score);
});

console.log('Approved, finds, alternatives');
test('approved list only includes Tortuga verified store picks, grouped by category', () => {
  const groups = Core.approvedByCategory(all());
  const items = groups.flatMap(g => g.items);
  assert.ok(items.length >= 4);
  items.forEach(p => {
    assert.equal(p.storePick, true, p.barcode);
    assert.equal(p.listing, 'verified', p.barcode);
    assert.equal(Core.isApproved(p), true);
  });
  const cheer = catalog.products.find(p => p.barcode === '0016000275287');
  assert.equal(Core.isApproved(cheer), false);
  assert.ok(groups.every(g => g.category && g.items.length));
});
test('new finds come from catalog dates and do not invent products', () => {
  const finds = Core.newFinds(all(), 8);
  assert.equal(finds.length, 8);
  finds.forEach(p => {
    assert.ok(all().some(x => x.barcode === p.barcode));
    assert.ok(p.added);
  });
  assert.ok(finds[0].added >= finds[finds.length - 1].added);
});
test('alternatives reuse Tortuga swaps and stay in Eat as you like', () => {
  const cheer = Object.assign({ kind: 'food', code: '0016000275287' }, catalog.products.find(p => p.barcode === '0016000275287'));
  const swap = Core.alternativesFor(cheer, foods(), homes());
  swap.items.forEach(item => {
    assert.ok(item.score >= 60, item.name);
    assert.ok(foods().some(p => p.barcode === item.code));
  });
});

console.log('Allergens and shelf');
test('onboarding flags milk and peanuts only when the ingredient list says so', () => {
  const peanut = foods().find(p => /peanut butter/i.test(p.ingredients));
  const cheer = foods().find(p => p.barcode === '0016000275287');
  const prefs = { allergens: ['peanuts', 'milk'], avoid: [] };
  const peanutFlags = Core.flagProduct(peanut, prefs);
  assert.equal(peanutFlags.flagged, true);
  assert.ok(peanutFlags.allergens.some(h => h.id === 'peanuts'));
  const cheerFlags = Core.flagProduct(cheer, prefs);
  assert.equal(cheerFlags.allergens.length, 0);
});
test('avoid list uses Tortuga seed-oil detection', () => {
  const spray = foods().find(p => p.barcode === '0761720205501');
  const flags = Core.flagProduct(spray, { allergens: [], avoid: ['seedOils'] });
  assert.equal(flags.flagged, true);
  assert.ok(flags.avoids.some(h => h.id === 'seedOils'));
});
test('shelf ranking highlights the best unflagged Tortuga score', () => {
  const puff = foods().find(p => p.barcode === '810197740876');
  const cheer = foods().find(p => p.barcode === '0016000275287');
  const spray = foods().find(p => p.barcode === '0761720205501');
  const ranked = Core.rankShelf([cheer, spray, puff], { allergens: [], avoid: ['seedOils'] });
  assert.equal(ranked.best.product.barcode, puff.barcode);
  assert.ok(ranked.best.grade.score > cheer.grade.score);
  assert.equal(ranked.rows[ranked.rows.length - 1].product.barcode, spray.barcode);
});

console.log('Goals and chat');
test('health goals stay a local list and can be checked for a day', () => {
  let goals = Core.defaultGoals();
  goals = Core.addGoal(goals, 'Pack a clean snack');
  goals = Core.markGoal(goals, 'scan-today', '2026-12-22');
  assert.ok(goals.items.some(g => g.title === 'Pack a clean snack'));
  assert.deepEqual(goals.items.find(g => g.id === 'scan-today').doneDates, ['2026-12-22']);
});
test('Luna chat answers from saved news with sources, and says it does not know otherwise', () => {
  const ctx = { products: all(), foods: foods(), household: homes(), news: news.reports, prefs: Core.defaultPrefs(), goals: Core.defaultGoals() };
  const newsAsk = Chat.respond(Chat.fresh(), 'What news is there today?', ctx);
  assert.match(newsAsk.replies[0], /2026|December|Monday|SIMPLi|news/i);
  assert.ok(newsAsk.message.links.length >= 1);
  assert.match(newsAsk.message.links[0].href, /^https:\/\//);
  const unknown = Chat.respond(Chat.fresh(), 'Tell me about Zorblax Moon Cereal 9000', ctx);
  assert.match(unknown.replies[0], /don’t know|do not know/i);
  const who = Chat.respond(Chat.fresh(), 'who are you', ctx);
  assert.match(who.replies[0], /this phone/i);
  assert.doesNotMatch(who.replies[0] + newsAsk.replies[0], /official (Olive|Seed Oil Scout|FlavCity|Bobby Approved)/i);
});
test('Luna chat can score Cheerios from the catalog', () => {
  const ctx = { products: all(), foods: foods(), household: homes(), news: news.reports, prefs: Core.defaultPrefs(), goals: Core.defaultGoals() };
  const ask = Chat.respond(Chat.fresh(), 'What about Cheerios?', ctx);
  assert.match(ask.replies[0], /Cheerios/);
  assert.match(ask.replies[0], /scores \d+/);
  const hit = Core.searchProducts(all(), 'Cheerios')[0];
  assert.match(ask.replies[0], new RegExp('scores ' + Core.gradeProduct(hit).score));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
