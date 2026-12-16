/* soundOFF editor service worker. Registered only by /edit/ (edit/shell.js); public pages never register it.
   Scope is `/` (this file sits at the site root), so in a browser that has opened the editor it also sees the public pages:
   those are network-first, so the visitor still gets live content and the cache is only a fallback when offline.
   CACHE VERSIONING RULE: bump the number in CACHE whenever any file listed in EDITOR changes, or a file is added to or removed
   from edit/ (add it to EDITOR too: tests/e2e/offline.test.js checks the list). The new worker installs a fresh cache and
   activate deletes every other sof-edit-* cache. Every same-origin GET is network-first with no timeout: the cache answers only
   when fetch() rejects (a real network failure), so a slow connection never mixes old cached editor files with new ones. HTTP
   error responses pass through unchanged. Requests with cache:'no-store' are never answered from the cache (baseline() relies on it).
   Never touched: any non-GET request and anything not on this origin (api.github.com included): no respondWith, no caching. */
var CACHE = 'sof-edit-v21';
var EDITOR = [
  '/edit/', '/edit/index.html', '/edit/edit.webmanifest',
  '/edit/shell.js', '/edit/insp.js', '/edit/info-label.js', '/edit/page-panel.js', '/edit/block-panel.js', '/edit/text-panel.js', '/edit/preview-panel.js', '/edit/pages.js', '/edit/frame.js', '/edit/text.js', '/edit/history.js',
  '/edit/lib/store.js', '/edit/lib/model.js', '/edit/lib/serialize.js', '/edit/lib/struct.js', '/edit/lib/snap.js', '/edit/lib/github.js', '/edit/lib/pageops.js',
  '/fonts/courier-prime-400-latin.woff2', '/fonts/courier-prime-700-latin.woff2', '/fonts/courier-prime-400-italic-latin.woff2',
  '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'
];
/* what the editor needs offline to show a page: best effort, a missing file does not fail the install */
var SITE = [
  '/', '/services', '/info', '/test/', '/test/services', '/test/info', '/test/flyers',
  '/styles.css', '/site.js', '/spiral.svg', '/test/styles.css', '/test/site.js', '/test/spiral.svg', '/test/vinyl.svg',
  '/fonts/courier-prime-700-italic-latin.woff2',
  '/fonts/courier-prime-400-latin-ext.woff2', '/fonts/courier-prime-700-latin-ext.woff2'
];
['', 'test/'].forEach(function (pre) {
  ['index', 'services', 'info', 'site'].forEach(function (n) { SITE.push('/' + pre + 'design/' + n + '.json', '/' + pre + 'design/' + n + '.css'); });
});

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    var get = function (u) { return fetch(u, { cache: 'reload' }).then(function (r) { if (r.ok) return c.put(u, r); }); };
    return Promise.all(EDITOR.map(get)).then(function () { return Promise.all(SITE.map(function (u) { return get(u).catch(function () {}); })); });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && /^sof-edit-/.test(k); }).map(function (k) { return caches.delete(k); }));
  }));
});

function cached(c, req, url) {
  var alt = /\/index\.html$/.test(url.pathname) ? url.pathname.replace(/index\.html$/, '') : /\/$/.test(url.pathname) ? url.pathname + 'index.html' : url.pathname + '.html';
  return c.match(req, { ignoreSearch: true }).then(function (r) {
    return r || c.match(alt, { ignoreSearch: true });
  });
}
function networkFirst(req, url) {
  return fetch(req).then(function (r) {
    if (r.ok && r.type === 'basic' && req.cache !== 'no-store') {
      var copy = r.clone();
      caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {});
    }
    return r;
  }, function (err) {
    if (req.cache === 'no-store') throw err; // never serve a cached copy to a request that asked for fresh data
    return caches.open(CACHE).then(function (c) { return cached(c, req, url); }).then(function (had) {
      if (had) return had;
      throw err;
    });
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // GitHub and every write go straight to the network
  if (url.pathname === '/sw.js') return;
  e.respondWith(networkFirst(req, url));
});
