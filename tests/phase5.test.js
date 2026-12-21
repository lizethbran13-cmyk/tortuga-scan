// Run: node tests/phase5.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Blog = require('../blog.js');
const Chat = require('../torty.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

const root = path.join(__dirname, '..');
const blog = JSON.parse(fs.readFileSync(path.join(root, 'data', 'blog.json'), 'utf8'));
const news = JSON.parse(fs.readFileSync(path.join(root, 'data', 'news.json'), 'utf8'));
const places = JSON.parse(fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8'));

console.log('Blog file');
test('the blog file has a documented schema and Issue 1 for December 14–20', () => {
  assert.equal(blog.version, 1);
  assert.match(blog.updated, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(blog.schema && blog.schema['posts[].sources[]']);
  const issue = Blog.find(blog, 'issue-1');
  assert.ok(issue);
  assert.equal(issue.issue, 1);
  assert.equal(issue.weekOf, '2026-12-14');
  assert.equal(issue.weekEnd, '2026-12-20');
  assert.deepEqual(issue.authors, ['Pi-rat', 'Torty']);
  assert.ok(issue.sections.length >= 6);
  assert.ok(issue.sections.some(s => s.speaker === 'pirat'));
  assert.ok(issue.sections.some(s => s.speaker === 'torty'));
  assert.equal(Blog.latest(blog).id, 'issue-1');
});

test('every news source URL is already in the news file, and map facts match saved Sprouts stores', () => {
  const urls = Blog.newsUrls(news);
  const issue = Blog.find(blog, 'issue-1');
  const ids = {};
  issue.sources.forEach(source => {
    assert.ok(source.id && source.name && source.url, source.id);
    ids[source.id] = source;
    if (source.url === 'data/places.json') return;
    assert.match(source.url, /^https:\/\//);
    assert.equal(urls[source.url], true, source.url);
  });
  issue.sections.forEach(section => {
    assert.ok(section.speaker === 'pirat' || section.speaker === 'torty');
    assert.ok(section.text && section.sourceIds && section.sourceIds.length);
    section.sourceIds.forEach(id => assert.ok(ids[id], id));
  });
  const blob = issue.sections.map(s => s.text).join(' ');
  assert.match(blob, /Gheelish/);
  assert.match(blob, /ALOHA/);
  assert.match(blob, /Chipotle/);
  assert.match(blob, /January 1/);
  assert.match(blob, /SIMPLY/);
  assert.match(blob, /Strawberry Elite/);
  assert.doesNotMatch(blob, /Olive certified|Bobby Approved score|Seed Oil Scout score/i);
  const sprouts = places.places.filter(p => /Sprouts/.test(p.name));
  assert.ok(sprouts.some(p => p.city === 'Henderson'));
  assert.ok(sprouts.some(p => p.city === 'Las Vegas'));
});

console.log('Chat');
test('Torty answers who Pi-rat is and what is on the blog', () => {
  const ctx = { blog: blog, news: news.reports, products: [], places: [], labs: [], today: '2026-12-21' };
  const who = Chat.respond(Chat.fresh(), 'who is Pi-rat?', ctx);
  const whoText = who.session.messages.filter(m => m.role === 'torty').pop().text;
  assert.match(whoText, /one-eyed fancy rat/i);
  assert.match(whoText, /blog/i);
  const latest = Chat.respond(Chat.fresh(), "what's on the blog?", ctx);
  const latestMsg = latest.session.messages.filter(m => m.role === 'torty').pop();
  assert.match(latestMsg.text, /Ghee cookies/);
  assert.ok((latestMsg.links || []).some(link => link.tab === 'blog'));
});

console.log('Shell');
test('the blog is reachable without a seventh tab, and the cache is v17', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const svg = fs.readFileSync(path.join(root, 'icons', 'pirat.svg'), 'utf8');
  assert.match(html, /id="blogAnchor"/);
  assert.match(html, /id="blogCallout"/);
  assert.match(html, /data-tab="blog"/);
  assert.match(html, /blog\.js/);
  assert.match(html, /real photo can replace it later/);
  assert.match(sw, /tortuga-shell-v17/);
  assert.match(sw, /data\/blog\.json/);
  assert.match(sw, /icons\/pirat\.svg/);
  assert.match(sw, /blog\.js/);
  assert.match(app, /data\/blog\.json/);
  assert.match(app, /name === 'blog'/);
  assert.match(svg, /one-eyed fancy rat/);
  const tabbar = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal((tabbar.match(/data-tab="/g) || []).length, 6);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
