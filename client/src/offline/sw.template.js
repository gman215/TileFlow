/* TileFlow service worker (018 R5 / D11).
 *
 * Written by hand, and turned into `dist/sw.js` by the `tileflowServiceWorker()`
 * Vite plugin, which replaces the two placeholders below with the build's file
 * list and a hash of it. Not registered in `npm run dev`.
 *
 * Four rules, in order of importance:
 * 1. `/api/*` is never answered or cached here — projects and AI go to the network, always.
 * 2. Every built file is precached — the layout Web Worker and the three.js chunk are lazy,
 *    and offline layout *is* the app, so "cache what was visited" is not enough.
 * 3. Navigations are network-first; offline they get the precached shell.
 * 4. The last few versions' files stay (036): a tab opened before a deploy still asks for its
 *    own lazy chunks, which the host no longer has.
 */
const VERSION = self.__VERSION__;
const PRECACHE = self.__PRECACHE__;
const SHELL = `tileflow-shell-${VERSION}`;
const FONTS = 'tileflow-fonts';
/** Earlier versions kept beside this one, about 2 MB each. */
const KEEP_EARLIER = 3;
const isShell = (key) => key.startsWith('tileflow-shell-');

async function install() {
  const had = await caches.has(SHELL);
  try {
    await (await caches.open(SHELL)).addAll(PRECACHE);
  } catch (err) {
    // An empty cache left behind would count as a version, and push a real one out.
    if (!had) await caches.delete(SHELL);
    throw err;
  }
  await self.skipWaiting();
}

async function activate() {
  // In order of creation, so the last ones are the newest.
  const earlier = (await caches.keys()).filter((k) => isShell(k) && k !== SHELL);
  await Promise.all(earlier.slice(0, -KEEP_EARLIER).map((k) => caches.delete(k)));
  await self.clients.claim();
}

/** A built file has its hash in its name: from whichever version it comes, it is the right one. */
async function builtFile(req) {
  const hit = await caches.match(req, { cacheName: SHELL });
  if (hit) return hit;
  for (const key of (await caches.keys()).filter(isShell).reverse()) {
    const old = await caches.match(req, { cacheName: key });
    if (old) return old;
  }
  return fetch(req);
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));

// A tab asks which version is installed, to know whether it is an older one itself (036).
self.addEventListener('message', (event) => {
  if (event.data === 'version' && event.ports[0]) event.ports[0].postMessage(VERSION);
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
    if (url.pathname.startsWith('/assets/')) {
      event.respondWith(builtFile(req));
      return;
    }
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
