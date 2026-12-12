/* TileFlow service worker (018 R5 / D11).
 *
 * Written by hand, and turned into `dist/sw.js` by the `tileflowServiceWorker()`
 * Vite plugin, which replaces the two placeholders below with the build's file
 * list and a hash of it. Not registered in `npm run dev`.
 *
 * Three rules, in order of importance:
 * 1. `/api/*` is never answered or cached here — projects and AI go to the network, always.
 * 2. Every built file is precached — the layout Web Worker and the three.js chunk are lazy,
 *    and offline layout *is* the app, so "cache what was visited" is not enough.
 * 3. Navigations are network-first; offline they get the precached shell.
 */
const VERSION = self.__VERSION__;
const PRECACHE = self.__PRECACHE__;
const SHELL = `tileflow-shell-${VERSION}`;
const FONTS = 'tileflow-fonts';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tileflow-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // Rule 1: the API is the network's, always.
  if (sameOrigin && url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/index.html', { cacheName: SHELL })));
    return;
  }

  if (sameOrigin) {
    if (url.pathname === '/sw.js') return;
    event.respondWith(caches.match(req, { cacheName: SHELL }).then((hit) => hit || fetch(req)));
    return;
  }

  // Google Fonts: stale-while-revalidate. Without them the system font is used.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONTS).then((cache) =>
        cache.match(req).then((hit) => {
          const net = fetch(req)
            .then((res) => {
              if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
              return res;
            })
            .catch(() => hit);
          return hit || net;
        })
      )
    );
  }
});
