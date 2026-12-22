// Run: node tests/phase4.test.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const MapKit = require('../mapkit.js');
const Places = require('../places.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n').join('\n      ')); }
}

const root = path.join(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8'));
const places = data.places;

console.log('Near me');
test('distance sorting uses real miles and leaves places without coordinates last', () => {
  const here = { lat: 36.0395, lng: -114.9817 };
  const sample = [
    { id: 'far', name: 'Far', lat: 36.17, lng: -115.14 },
    { id: 'near', name: 'Near', lat: 36.04, lng: -114.98 },
    { id: 'nocoord', name: 'No pin' }
  ];
  const sorted = MapKit.sortByDistance(sample, here);
  assert.equal(sorted[0].place.id, 'near');
  assert.equal(sorted[1].place.id, 'far');
  assert.equal(sorted[2].place.id, 'nocoord');
  assert.equal(sorted[2].miles, null);
  assert.ok(sorted[0].miles < sorted[1].miles);
  assert.match(MapKit.formatMiles(sorted[0].miles), /mi$/);
  const henderson = places.find(p => p.id === 'ethel-m-henderson-flagship');
  const miles = MapKit.milesBetween(here, henderson);
  assert.ok(miles > 1 && miles < 20, 'miles ' + miles);
});

test('a missing location does not invent a distance', () => {
  assert.equal(MapKit.milesBetween(null, places[0]), null);
  assert.equal(MapKit.formatMiles(null), '');
});

console.log('Healthy only');
test('healthy only keeps approved places and scores of 6 or higher, and drops unrated places', () => {
  const ethel = places.find(p => p.id === 'ethel-m-henderson-flagship');
  const unrated = Places.gradePlace(ethel, []);
  assert.equal(unrated.score, null);
  assert.equal(unrated.approved, false);
  assert.equal(MapKit.isHealthy(unrated), false);

  const lola = places.find(p => p.id === 'cafe-lola-henderson');
  const owner = Places.gradePlace(lola, []);
  assert.equal(owner.approved, true);
  assert.equal(owner.score, null);
  assert.equal(MapKit.isHealthy(owner), true);
  assert.match(MapKit.healthyWhy(owner), /no place score/);

  const scored = { approved: false, score: 6 };
  const low = { approved: false, score: 5.9 };
  assert.equal(MapKit.isHealthy(scored), true);
  assert.equal(MapKit.isHealthy(low), false);

  const kept = places.filter(p => MapKit.isHealthy(Places.gradePlace(p, [])));
  assert.ok(kept.length >= 1);
  kept.forEach(p => {
    const g = Places.gradePlace(p, []);
    assert.ok(g.approved || (g.score != null && g.score >= 6), p.id);
  });
  assert.ok(places.some(p => !MapKit.isHealthy(Places.gradePlace(p, []))));
});

console.log('Open now');
test('well-formatted hours can say open or closed in Pacific time', () => {
  const daily = 'Copied from the official flagship page: open daily 9am–7pm. Hours change.';
  const noon = MapKit.openState(daily, new Date('2026-12-21T20:00:00Z'));
  const night = MapKit.openState(daily, new Date('2026-12-22T06:30:00Z'));
  assert.equal(noon.state, 'open');
  assert.equal(night.state, 'closed');
  const sundayClosed = MapKit.openState(
    'Copied: Monday–Saturday 10:30am–10pm, Sunday closed. Hours change.',
    new Date('2026-12-20T20:00:00Z')
  );
  assert.equal(sundayClosed.state, 'closed');
});

test('hours that cannot be read stay unclear and are not guessed open', () => {
  const sprouts = places.find(p => p.id === 'sprouts-henderson-stephanie');
  const unclear = MapKit.openState(sprouts.hoursNote, new Date('2026-12-21T20:00:00Z'));
  assert.equal(unclear.state, 'unclear');
  assert.match(unclear.label, /Hours unclear/);
  const missing = MapKit.openState('', new Date('2026-12-21T20:00:00Z'));
  assert.equal(missing.state, 'unclear');
  const week = MapKit.openState('The official store page listed 8:00am–9:00pm for the week of November 8–14, 2026. Hours change.');
  assert.equal(week.state, 'unclear');
  const cover = MapKit.hoursCoverage(places);
  assert.equal(cover.total, places.length);
  assert.ok(cover.parsed > cover.unclear, 'most saved hours should be readable');
  assert.ok(cover.unclear > 0);
});

console.log('Suggest a spot');
test('a spot note needs a name and a place, stays local, and copies as text for Scout', () => {
  const blank = MapKit.addSpot([], { name: '  ', where: 'Henderson' });
  assert.equal(blank.status, 'missing');
  const saved = MapKit.addSpot([], {
    name: 'Corner cafe',
    where: 'Water Street, Henderson',
    website: 'https://example.com',
    note: 'Ask about the oil'
  });
  assert.equal(saved.status, 'saved');
  assert.equal(saved.spots.length, 1);
  const text = MapKit.spotsText(saved.spots);
  assert.match(text, /Spot suggestions for Scout/);
  assert.match(text, /Corner cafe/);
  assert.match(text, /Water Street, Henderson/);
  assert.match(text, /https:\/\/example.com/);
  assert.match(text, /Ask about the oil/);
  assert.doesNotMatch(text, /score|approved/i);
  const gone = MapKit.removeSpot(saved.spots, saved.spots[0].id);
  assert.equal(gone.length, 0);
  assert.match(MapKit.spotsText([]), /nothing saved/);
});

console.log('Order helper');
test('a place with menu picks lists those picks and their sources, without inventing a grade', () => {
  const place = places.find(p => p.id === 'flower-child-henderson');
  const help = MapKit.orderHelper(place);
  assert.equal(help.empty, false);
  assert.ok(help.picks.some(item => /olive oil roasted vegetables/i.test(item.name)));
  help.picks.forEach(item => {
    assert.equal(item.suggest, 'get');
    assert.match(item.sourceUrl, /^https:\/\//);
    assert.equal(item.score, undefined);
  });
});

test('a place with no menu items says so and keeps its official link', () => {
  const place = places.find(p => p.id === 'sprouts-henderson-stephanie');
  const help = MapKit.orderHelper(place);
  assert.equal(help.empty, true);
  assert.equal(help.picks.length, 0);
  assert.equal(help.listed.length, 0);
  assert.match(help.website, /^https:\/\/www\.sprouts\.com\//);
  const bare = MapKit.orderHelper({ name: 'Phone spot', offerings: [], sourcedNotes: [] });
  assert.equal(bare.empty, true);
  assert.equal(bare.website, '');
});

console.log('Shell');
test('the map has the new controls, spots stay on the phone, and the cache is v18', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(html, /id="mapNear"/);
  assert.match(html, /data-map-healthy/);
  assert.match(html, /data-map-open/);
  assert.match(html, /id="spotForm"/);
  assert.match(html, /mapkit\.js/);
  assert.match(html, /Healthy only keeps places with evidence/);
  assert.match(sw, /tortuga-shell-v18/);
  assert.match(sw, /mapkit\.js/);
  assert.match(app, /tortuga\.spots\.v1/);
  assert.match(app, /What to order/);
  assert.match(app, /No menu items are saved for this place yet/);
  assert.match(app, /Location is off or was denied/);
  const tabbar = html.split('<nav class="tabbar"')[1].split('</nav>')[0];
  assert.equal((tabbar.match(/data-tab="/g) || []).length, 6);
  const placesRaw = fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8');
  assert.equal(placesRaw, fs.readFileSync(path.join(root, 'data', 'places.json'), 'utf8'));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
