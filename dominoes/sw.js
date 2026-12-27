// Network first, falling back to the saved copy, so the game opens offline
// but always picks up new versions when there is a connection.
// Every game on the site shares one cache storage, so only touch caches with our own prefix.
const PREFIX = 'domino-rally-';
const CACHE = PREFIX + 'v8';
const FILES = ['./', './index.html', './game.js', './cloud.js', '../pinochle/js/cloudlogin.js', '../pinochle/js/account.js', '../pinochle/js/config.js', '../pinochle/vendor/supabase.js', './vendor/three.bundle.min.js', './manifest.json', './icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {})); }
    return r;
  });
  const saved = () => caches.match(e.request);
  // Don't wait for a connection that never answers (a black screen in the Home Screen app): see ../sw.js.
  const slow = new Promise((ok) => setTimeout(ok, e.request.mode === 'navigate' ? 3000 : 8000)).then(saved).then((m) => m || net);
  e.respondWith(Promise.race([net, slow]).catch(() => saved().then((m) => m || caches.match('./index.html'))));
});
