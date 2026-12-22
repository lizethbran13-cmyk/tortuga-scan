// Run: node tests/nav.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../rules.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

console.log('Navigation');
test('the tab bar stays at six, with Shop in place of Store', () => {
  const tabbar = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal((tabbar.match(/data-tab="/g) || []).length, 6);
  assert.match(tabbar, /data-tab="scan"/);
  assert.match(tabbar, /data-tab="shop"/);
  assert.match(tabbar, /data-tab="map"/);
  assert.match(tabbar, /data-tab="catalog"/);
  assert.match(tabbar, /data-tab="torty"/);
  assert.match(tabbar, /data-tab="more"/);
  assert.doesNotMatch(tabbar, /data-tab="store"/);
});
test('Scan leads with the scan button, and list and pantry live on Shop', () => {
  const home = html.split('id="view-home"')[1].split('id="view-shop"')[0];
  const shop = html.split('id="view-shop"')[1].split('id="view-scan"')[0];
  assert.match(home, /id="scanBtn"/);
  assert.match(home, /id="manualForm"/);
  assert.match(home, /id="progressCard"/);
  assert.match(home, /id="dailyTip"/);
  assert.match(home, /id="blogCallout"/);
  assert.doesNotMatch(home, /id="groceryList"/);
  assert.doesNotMatch(home, /id="pantryCard"/);
  assert.match(shop, /id="groceryList"/);
  assert.match(shop, /id="pantryCard"/);
  assert.ok(home.indexOf('id="scanBtn"') < home.indexOf('id="progressCard"'));
});
test('More is a menu, and news, blog, labs, book, add, and grade have their own screens', () => {
  assert.match(html, /id="view-more"/);
  assert.match(html, /class="more-menu"/);
  assert.match(html, /id="view-news"/);
  assert.match(html, /id="view-blog"/);
  assert.match(html, /id="view-labs"/);
  assert.match(html, /id="view-book"/);
  assert.match(html, /id="view-add"/);
  assert.match(html, /id="view-grade"/);
  assert.match(html, /id="view-settings"/);
  assert.match(html, /id="blogAnchor"/);
  assert.match(html, /id="newsAnchor"/);
  assert.match(html, /id="labsAnchor"/);
  assert.match(html, /data-tab="blog"/);
  assert.match(html, /data-tab="news"/);
  assert.match(html, /data-tab="store"/);
  const more = html.split('id="view-more"')[1].split('id="view-news"')[0];
  assert.doesNotMatch(more, /id="addProductForm"/);
  assert.doesNotMatch(more, /id="newsList"/);
});
test('deep links for news, map, blog, shop, and about still parse', () => {
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=news').tab, 'news');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=map').tab, 'map');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=blog').tab, 'blog');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=labs').tab, 'labs');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=shop').tab, 'shop');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=about').tab, 'about');
  assert.equal(R.parseRoute('/tortuga-scan/', '?tab=store').tab, 'store');
  assert.match(app, /name === 'blog'/);
  assert.match(app, /name === 'shop'/);
  assert.match(app, /name === 'about'/);
});

console.log('Dark mode');
test('appearance can be light, dark, or match the phone, and stays on the device', () => {
  assert.match(html, /tortuga\.theme\.v1/);
  assert.match(html, /dataset\.appearance/);
  assert.doesNotMatch(html, /dataset\.themePref/);
  assert.match(app, /button\[data-theme-pref\]/);
  assert.match(html, /data-theme-pref="light"/);
  assert.match(html, /data-theme-pref="dark"/);
  assert.match(html, /data-theme-pref="system"/);
  assert.match(html, /id="appearanceCard"/);
  assert.match(app, /tortuga\.theme\.v1/);
  assert.match(app, /prefers-color-scheme: dark/);
  assert.match(css, /html\[data-theme="dark"\]/);
  assert.match(css, /--on-accent/);
  assert.match(css, /maplibregl-canvas/);
  assert.match(sw, /tortuga-shell-v18/);
});
test('dark mode keeps meter, scores, and chat readable through theme tokens', () => {
  assert.match(css, /--needle:/);
  assert.match(css, /--eat:/);
  assert.match(css, /--avoid:/);
  assert.match(app, /meter-needle/);
  assert.match(css, /\.bubble\.torty/);
  assert.match(css, /\.meter-score \.num/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
