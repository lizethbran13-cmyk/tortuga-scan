/* Luna service worker. Scope is the Luna folder only. */
var CACHE = 'luna-shell-v2';
var SHELL = [
  './', 'index.html', 'styles.css', 'app.js', 'luna-core.js', 'luna-chat.js',
  'manifest.webmanifest', 'icons/luna-mark.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  '../rules.js', '../swaps.js', '../vendor/html5-qrcode.min.js',
  '../data/catalog.json', '../data/household.json', '../data/news.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('luna-shell-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(function (res) {
    var copy = res.clone();
    if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); });
  }));
});
