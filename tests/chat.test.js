// Run: node tests/chat.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Chat = require('../torty.js');

const root = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
const household = JSON.parse(fs.readFileSync(path.join(root, 'data', 'household.json'), 'utf8'));
const news = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news.json'), 'utf8'));
const places = JSON.parse(fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8'));
const labs = JSON.parse(fs.readFileSync(path.join(root, 'data', 'lab-tests.json'), 'utf8'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

function dataCtx(extra) {
  const products = catalog.products.map(p => Object.assign({ kind: 'food' }, p))
    .concat(household.products.map(p => Object.assign({ kind: 'household' }, p)));
  return Object.assign({
    products: products,
    news: news.reports,
    places: places.places,
    placeReports: places.reports || [],
    labs: labs.tests,
    today: '2026-12-16'
  }, extra || {});
}

function ask(text, extra) {
  return Chat.respond(Chat.fresh(), text, dataCtx(extra));
}

function last(result) {
  const msgs = result.session.messages.filter(m => m.role === 'torty');
  return msgs[msgs.length - 1];
}

function noOfficial(text) {
  assert.doesNotMatch(text, /official (Olive|Seed Oil Scout|FlavCity|Bobby Approved)/i);
  assert.doesNotMatch(text, /Bobby Approved certification/i);
  assert.doesNotMatch(text, /Seed Oil Scout (score|certified|approved)/i);
}

console.log('Torty answers from the phone');

test('a clean cereal question uses catalog scores and does not invent a clean one', () => {
  const result = ask('any clean cereal?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Eat as you like/);
  assert.match(text, /Cheerios/);
  assert.match(text, /\b11\b/);
  assert.doesNotMatch(text, /I(?:’|')d eat it/i);
  const msg = last(result);
  assert.ok(msg.links.some(l => l.code === '0016000275287' || l.tab === 'catalog'));
  assert.ok(msg.suggestions && msg.suggestions.length >= 3);
});

test('today’s news cites the December 16 report and a real source', () => {
  const result = ask('what news is there today?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /December 16, 2026/);
  assert.match(text, /PEBBLES|Koia|Chipotle|California/i);
  assert.match(text, /Post Consumer Brands|Prepared Foods|Chipotle Newsroom|CalMatters/);
  const msg = last(result);
  assert.ok(msg.links.some(l => l.tab === 'news'));
  assert.ok(msg.links.some(l => l.external && /^https:\/\//.test(l.href)));
  assert.doesNotMatch(text, /I made this up|I think maybe/i);
});

test('carrageenan comes from the Ingredient Book', () => {
  const result = ask('what is carrageenan?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /carrageenan/i);
  assert.match(text, /yellow/i);
  assert.match(text, /limit/i);
  assert.match(text, /Ingredient Book/);
  assert.match(text, /gum|thickener/i);
  const msg = last(result);
  assert.ok(msg.links.some(l => l.act === 'ingredient' && /carrageenan/i.test(l.name)));
  assert.doesNotMatch(text, /Cheerios/);
});

test('a misspelled ingredient still hits the book', () => {
  const result = ask('what is carrageenen?');
  assert.match(result.replies[0], /carrageenan/i);
  assert.match(result.replies[0], /yellow/i);
});

test('a named product is found without the whole question being the name', () => {
  const result = ask('how clean are cheerios?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Cheerios/);
  assert.match(text, /\b11\b/);
  assert.match(text, /Avoid/);
  assert.match(last(result).links.map(l => l.code).join(','), /0016000275287/);
});

test('a short product name still matches', () => {
  const result = ask('what about cheerio');
  assert.match(result.replies[0], /Cheerios/);
  assert.match(result.replies[0], /\b11\b|\b3\b/);
});

test('is canola oil clean uses the seed-oil rule', () => {
  const result = ask('is canola oil clean?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /canola oil/i);
  assert.match(text, /red/i);
  assert.match(text, /seed oil/i);
  assert.match(text, /Ingredient Book/);
});

test('olive oil is green and is not called a seed oil', () => {
  const result = ask('is olive oil clean?');
  const text = result.replies[0];
  assert.match(text, /olive oil/i);
  assert.match(text, /green/i);
  assert.match(text, /don’t treat this as a seed oil|do not treat this as a seed oil/i);
});

test('a clean yogurt question returns a real Eat score', () => {
  const result = ask('any clean yogurt?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Chobani/);
  assert.match(text, /\b92\b/);
  assert.match(text, /Eat as you like/);
});

test('a place question uses the map and does not invent a menu', () => {
  const result = ask('where is Ethel M?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Ethel M/);
  assert.match(text, /don’t have enough|do not have enough/i);
  assert.doesNotMatch(text, /they cook with olive oil/i);
  const msg = last(result);
  assert.ok(msg.links.some(l => l.place === 'ethel-m-henderson-flagship'));
  assert.ok(msg.links.some(l => l.external && /ethelm\.com/.test(l.href)));
});

test('healthy places only include places the map can actually score or approve', () => {
  const result = ask('where can I eat something healthy?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Aubergine Kitchen|True Food Kitchen|3 Little Chicks|Saint Honoré|Café Lola/);
  assert.match(text, /Tortuga approved|place scale/);
  assert.match(text, /food map/);
  assert.doesNotMatch(text, /I recommend a place called/i);
});

test('a kind of food only cites places that mention it', () => {
  const result = ask('where can I get pizza?');
  const text = result.replies[0];
  assert.match(text, /Saint Honoré|Pizza Rock|Evel Pie|Ferraro/);
  assert.match(text, /food map/);
  assert.doesNotMatch(text, /Ethel M/);
});

test('near me without a location does not pretend a distance', () => {
  const result = ask('healthy food near me');
  const text = result.replies[0];
  assert.match(text, /don’t have your location|do not have your location/i);
  assert.match(text, /Las Vegas and Henderson/);
  assert.doesNotMatch(text, /\d+(\.\d+)? miles/);
});

test('near me with a location sorts by distance and does not invent a place', () => {
  const result = ask('tacos near me', { location: { lat: 36.03, lng: -115.05 } });
  const text = result.replies[0];
  assert.match(text, /Tacotarian|Tacos El Gordo|Lindo Michoac/);
  assert.match(text, /miles/);
  assert.match(text, /food map/);
});

test('a lab question cites a real finding and source', () => {
  const result = ask('any lab tests on cinnamon?');
  const text = result.replies[0];
  noOfficial(text);
  assert.match(text, /Wise Wife|WanaBana/);
  assert.match(text, /2\.118 ppm|2\.49 ppm|2,270 ppm/);
  assert.match(text, /FDA/);
  const msg = last(result);
  assert.ok(msg.links.some(l => l.tab === 'labs'));
  assert.ok(msg.links.some(l => l.external && /fda\.gov/.test(l.href)));
});

test('an open product is explained, and an unrelated question is not', () => {
  const open = {
    product: { name: 'Cheerios', brand: 'Cheerios', code: '0016000275287', kind: 'food' },
    grade: { score: 11, band: { id: 'avoid', label: 'Avoid' }, deductions: [{ label: 'Added sugar' }], hasIngredients: true }
  };
  const about = ask('what do you think of this', open);
  assert.match(about.replies[0], /Cheerios/);
  assert.match(about.replies[0], /\b11\b/);
  assert.doesNotMatch(about.replies[0], /Bobby Approved|Seed Oil Scout|not quoting a lab/i);
  const other = ask('what is carrageenan?', open);
  assert.match(other.replies[0], /carrageenan/i);
  assert.doesNotMatch(other.replies[0], /Cheerios/);
});

test('scoring questions come from the rules', () => {
  const result = ask('how does a score work?');
  const text = result.replies[0];
  assert.match(text, /100/);
  assert.match(text, /45/);
  assert.match(text, /60/);
  assert.match(text, /seed oil/i);
  assert.match(text, /scoring rules/i);
  assert.ok(last(result).links.some(l => l.act === 'standards'));
});

test('an unknown question says so and does not invent a fact', () => {
  const result = ask('what is the capital of France?');
  const text = result.replies[0];
  assert.match(text, /don(?:’|')t know that yet/i);
  assert.doesNotMatch(text, /Paris/);
  assert.match(text, /catalog|Ingredient Book|news|map|lab/i);
  assert.ok(last(result).suggestions.length >= 3);
});

test('news about a named topic cites that item, not a random day', () => {
  const result = ask('what news is there about Chipotle?');
  const text = result.replies[0];
  assert.match(text, /Chipotle/);
  assert.match(text, /PFAS|nonstick|grill/i);
  assert.match(text, /Chipotle Newsroom/);
  assert.ok(last(result).links.some(l => /chipotle\.com/.test(l.href || '')));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
