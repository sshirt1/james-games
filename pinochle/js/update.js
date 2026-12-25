// 🔄 Keeps every page on the newest version of the site, mainly for the iPhone/iPad Home Screen app, which can keep
// running an old copy. Loaded by usage.js, which every page loads, so there is nothing to add to a game.
//
// The site's version is the cache name in the root sw.js (const CACHE = PREFIX + 'v118'), which goes up with every update.
// This page remembers the version it was opened with (from the service worker that served it). Now and then (when the
// page opens, whenever the app comes back to the front, and every 15 minutes) it reads sw.js from the server.
// If the server has a newer version:
//   - it asks the browser to fetch the new service worker,
//   - within 20 seconds of opening the page it reloads by itself (once per version, so it can never loop),
//   - otherwise a "✨ New version" button shows at the bottom; tapping it reloads. A game in progress is never
//     thrown away without a tap (games save themselves anyway).
// window.jgVersion has { running, latest } for the home page's version line; window.jgCheckUpdate(true) checks
// right away and reloads if there's anything new.
const ROOT = new URL('../../', import.meta.url);
const SW_URL = new URL('sw.js', ROOT).href;
const OPENED = Date.now();
const AUTO_MS = 20000, EVERY_MS = 15 * 60000;
const verOf = (name) => { const m = /v(\d+)\s*$/.exec(String(name || '')); return m ? +m[1] : null; };

const state = { running: null, latest: null };
window.jgVersion = state;
const tell = () => { try { window.dispatchEvent(new CustomEvent('jg-version', { detail: { ...state } })); } catch (e) { /* */ } };

// The version of the service worker that serves this page (null if it's not the site's own one, or it's too old to say).
function swVersion() {
  const c = navigator.serviceWorker?.controller;
  if (!c || c.scriptURL !== SW_URL) return Promise.resolve(null);
  return new Promise((ok) => {
    const ch = new MessageChannel(), t = setTimeout(() => ok(null), 3000);
    ch.port1.onmessage = (e) => { clearTimeout(t); ok(verOf(e.data?.version)); };
    try { c.postMessage({ t: 'version' }, [ch.port2]); } catch (e) { clearTimeout(t); ok(null); }
  });
}
// The newest version on the server (null if it can't be reached).
async function serverVersion() {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
  try {
    const r = await fetch(SW_URL + '?v=' + Date.now(), { cache: 'no-store', signal: ac.signal });
    return r.ok ? verOf(/const CACHE = PREFIX \+ '([^']+)'/.exec(await r.text())?.[1]) : null;
  } catch (e) { return null; } finally { clearTimeout(t); }
}

async function freshWorker() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration(ROOT.href);
    if (!reg) return;
    await reg.update();
    // wait (a little) for the new worker to take over, so the reload is served by it
    const w = reg.installing || reg.waiting;
    if (w) await new Promise((ok) => { const t = setTimeout(ok, 6000); w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') { clearTimeout(t); ok(); } }); });
  } catch (e) { /* no worker here */ }
}
let reloading = false;
async function reloadNow() {
  if (reloading) return; reloading = true;
  const b = document.getElementById('jgUpdate'); if (b) b.textContent = '🔄 Updating…';
  await freshWorker();
  location.reload();
}
const busyTyping = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); };

function showButton() {
  if (document.getElementById('jgUpdate')) return;
  const b = document.createElement('button');
  b.id = 'jgUpdate'; b.type = 'button';
  b.textContent = '✨ New version! Tap to 🔄 update';
  b.style.cssText = 'position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;'
    + 'min-height:60px;padding:0 24px;border:0;border-radius:30px;background:#2f9e44;color:#fff;font:800 19px system-ui,-apple-system,sans-serif;'
    + 'box-shadow:0 6px 0 rgba(0,0,0,.25),0 10px 30px rgba(0,0,0,.25);cursor:pointer;white-space:nowrap;max-width:calc(100vw - 20px)';
  b.addEventListener('click', reloadNow);
  document.body.appendChild(b);
}

let checking = false, last = 0;
async function check(force = false) {
  if (checking || reloading || (location.protocol !== 'https:' && location.hostname !== 'localhost' && !force)) return;
  checking = true; last = Date.now();
  try {
    const latest = await serverVersion();
    if (latest != null) state.latest = latest;
    tell();
    if (latest == null || state.running == null) { if (force) reloadNow(); return; }
    if (latest <= state.running) { if (force) reloadNow(); return; }
    // newer on the server
    const key = 'jamesGames.autoUpdated';
    let tried = null; try { tried = sessionStorage.getItem(key); } catch (e) { /* */ }
    if (force || (Date.now() - OPENED < AUTO_MS && tried !== String(latest) && !busyTyping())) {
      try { sessionStorage.setItem(key, String(latest)); } catch (e) { /* */ }
      reloadNow();
    } else showButton();
  } finally { checking = false; }
}
window.jgCheckUpdate = (force) => check(!!force);

(async () => {
  // what this page is running: the service worker's version, or (for pages with their own worker, like Dominoes,
  // or the very first visit) the server's version right now
  state.running = await swVersion();
  if (state.running == null && navigator.serviceWorker?.controller?.scriptURL === SW_URL) state.running = 0;   // an old worker that can't say: update
  if (state.running == null) { state.running = await serverVersion(); state.latest = state.running; tell(); }
  else check();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 60000) check(); });
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, EVERY_MS);
})();
