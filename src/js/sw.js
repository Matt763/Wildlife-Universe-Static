/* Wildlife Universe service worker. Static site, GitHub Pages (short HTTP cache), so repeat visits and bad networks are the job here.
   - hashed CSS, JS and fonts: cache first (their names change with their content)
   - photographs: cache first, newest 220 kept
   - pages: network first with 1.5 seconds of patience, then the copy from the last visit (refreshed in the background), then /offline
   - search index: stale while revalidate
   Only same-origin GET requests are touched. Cross-origin images (Wikimedia) and video files are left to the browser. */
// The name of the page cache ends in a tag of the ads manager's setting (build.mjs; empty while ads are off). A change of that setting
// gives this file new bytes, so the browser installs it, and on activation the saved pages of the old setting are deleted with their cache:
// a page with advertisements is not served from the cache after ads were turned off, nor the other way round.
const ASSETS = 'wu-assets-v1', IMGS = 'wu-img-v1', PAGES = 'wu-pages-v1__PAGES_TAG__', DATA = 'wu-data-v1';
const KEEP = [ASSETS, IMGS, PAGES, DATA];
const SHELL = __SHELL__;

const trim = async (name, max) => {
  const c = await caches.open(name);
  const keys = await c.keys();
  if (keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map((k) => c.delete(k)));
};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(ASSETS).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
    await self.clients.claim();
  })());
});

const cacheFirst = async (req, name, max) => {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) { c.put(req, res.clone()); trim(name, max); }
  return res;
};

const staleWhileRevalidate = async (e, name) => {
  const c = await caches.open(name);
  const hit = await c.match(e.request);
  const refresh = fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }).catch(() => null);
  if (hit) { e.waitUntil(refresh); return hit; }
  return (await refresh) || Response.error();
};

// Pages: the network gets 1.5 seconds. Past that, a visitor who has been here before gets the saved copy at once, while the slow request
// keeps going and replaces that copy for next time. Nothing saved: wait for the network, then the offline page.
const navigate = async (e) => {
  const req = e.request;
  const fromNet = (async () => (await e.preloadResponse) || fetch(req))();
  const stored = fromNet.then(async (res) => {
    if (res && res.ok && res.status === 200) { const c = await caches.open(PAGES); await c.put(req, res.clone()); await trim(PAGES, 60); }
    return res;
  }).catch(() => null);
  e.waitUntil(stored);
  const patience = new Promise((r) => setTimeout(() => r(null), 1500));
  const quick = await Promise.race([stored, patience]);
  if (quick) return quick;
  const hit = await caches.match(req);
  if (hit) return hit;
  return (await stored) || (await caches.match('/offline')) || Response.error();
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  // video and audio stream in pieces straight from the network; a whole file saved here would fill the cache and break seeking in Safari
  if (req.destination === 'video' || req.destination === 'audio' || /\.(mp4|webm|m4a|mp3)$/i.test(p)) return;
  if (req.mode === 'navigate') return e.respondWith(navigate(e));
  if (p.startsWith('/assets/') || p.startsWith('/fonts/')) return e.respondWith(cacheFirst(req, ASSETS, 80));
  if (p.startsWith('/img/') || p.startsWith('/media/')) return e.respondWith(cacheFirst(req, IMGS, 220));
  if (p === '/search-index.json') return e.respondWith(staleWhileRevalidate(e, DATA));
});
