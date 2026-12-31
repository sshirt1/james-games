// Usage counts for the site owner's 📈 Usage page (stats/usage.html; see stats/supabase/usage.sql).
// Every page loads this file: <script type="module" src="../pinochle/js/usage.js"></script>
// (the home page uses "pinochle/js/usage.js"). Loading it counts one page open.
// When a game starts on this device, a game calls usageGame(S.id, NET.mode === 'client' ? 'join' : 'start')
// from its render() (counted once per game id), or usageStart() / usageStart('join') at the moment it starts. Pages without modules can call
// window.jgUsage.start() instead.
//
// What is sent: a made-up device number kept only in this browser, the game's folder name,
// 'open' / 'start' / 'join', whether someone is signed in, the device's time zone setting (like
// America/Chicago, for "where people are") and, for usageGame, a scrambled number made from the game's id,
// so the host and everyone who joined one online game can be counted together. When someone signed in starts or joins a
// game, their account's id goes too, for the owner's 👤 Players list (guests send nothing about who they are). Nothing typed in the games.
// Nothing is sent when testing on localhost or from a test tool's browser (add ?usageTest to the address to send anyway).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
// 🔄 every page also checks for a newer version of the site (see update.js)
import('./update.js').catch(() => {});
// ⬅️ and has the same corner buttons (see corner.js)
import('./corner.js').catch(() => {});

const DEVICE_KEY = 'jamesGames.device';
// read before anything makes the device number: a device with none has never been here (or was cleared)
const firstVisit = (() => { try { return !localStorage.getItem(DEVICE_KEY); } catch (e) { return false; } })();
// Nothing is counted from browsers run by test tools (Claude's own browser checks, for example), so they
// don't show up as people.
const off = (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true)
  && !new URLSearchParams(location.search).has('usageTest');

function device() {
  try {
    let d = localStorage.getItem(DEVICE_KEY);
    if (!d || !/^[a-z0-9]{8,32}$/.test(d)) {
      d = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
      localStorage.setItem(DEVICE_KEY, d);
    }
    return d;
  } catch (e) { return null; } // private mode: don't count
}

// The game is the page's folder, worked out from where this file sits (the site lives under a sub-path).
function gameName() {
  const root = new URL('../../', import.meta.url).pathname;
  const rest = location.pathname.startsWith(root) ? location.pathname.slice(root.length) : '';
  const folder = rest.split('/')[0];
  return /^[a-z0-9-]{1,32}$/.test(folder) ? folder : 'home';
}

function signedIn() { try { return !!JSON.parse(localStorage.getItem('pinochle.account') || 'null'); } catch (e) { return false; } }

// the signed-in account's id, or null for a guest
function playerId() { try { const id = JSON.parse(localStorage.getItem('pinochle.account') || 'null')?.id; return /^[0-9a-f-]{36}$/i.test(id || '') ? id : null; } catch (e) { return null; } }

function timeZone() {
  try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(z || '') && z.length <= 40 ? z : null; }
  catch (e) { return null; }
}

// A short scrambled number for a game id (the same on every device in that game), so it can't be read back.
function gameNumber(id) {
  let a = 0x811c9dc5, b = 0x9e3779b1;
  for (const ch of String(id)) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; }
  return a.toString(36) + b.toString(36);
}

function send(kind, game = gameName(), gid = null) {
  if (off || !SUPABASE_URL || !SUPABASE_KEY) return;
  const d = device(); if (!d) return;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_log`, {
    method: 'POST', keepalive: true,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_device: d, p_kind: kind, p_game: game, p_signed: signedIn(), p_gid: gid, p_tz: timeZone(), ...(kind !== 'open' && playerId() ? { p_player: playerId() } : {}) }),
  }).catch(() => { /* offline or stats not set up: never bother the player */ });
}

// 🧭 How this visit arrived (pinochle/js/arrive.js, stats/supabase/arrivals.sql): once per tab, only when it came from outside the
// site (another site, a link in an app, the Home Screen, typed in). Sends the device number, the kind of site it came from (just its
// name or bare domain), a ?utm_source / ?ref word, what kind of James Games link it was (room code, game night…, never the code),
// the page, whether the device is new here, and the time zone (to leave out test browsers). Never the addresses themselves.
function noteArrival() {
  if (off || !SUPABASE_URL || !SUPABASE_KEY) return;
  try { if (sessionStorage.getItem('jamesGames.arrived')) return; sessionStorage.setItem('jamesGames.arrived', '1'); } catch (e) { return; }
  import('./arrive.js').then(({ arrival }) => {
    const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    const a = arrival({ referrer: document.referrer, href: location.href, site: new URL('../../', import.meta.url).href, standalone });
    const d = a && device(); if (!d) return;
    return fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_arrive`, {
      method: 'POST', keepalive: true,
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device: d, p_source: a.source, p_tag: a.tag, p_link: a.link, p_page: gameName(), p_new: firstVisit, p_tz: timeZone() }),
    });
  }).catch(() => { /* offline or not set up yet: never bother anyone */ });
}

// For the home page, kept on this device only (nothing is sent): the games opened last (🕹️ Jump back in), and whether a
// game was ever started here (the 🔑 Make your free account box waits for that).
function remember() {
  try {
    const g = gameName(), KEY = 'jamesGames.recent';
    if (g === 'home') return;
    const was = JSON.parse(localStorage.getItem(KEY) || '[]');
    localStorage.setItem(KEY, JSON.stringify([g, ...(Array.isArray(was) ? was : []).filter((x) => x !== g)].slice(0, 12)));
  } catch (e) { /* private mode */ }
}

// How each game was last played here: 'online' (a live room), 'solo' (alone, or against computers), 'duel' (📬 a challenge) or
// 'practice' (Sudogku's Quick play). The home page and the games open right there next time. A race page counts for its game.
const WAY = 'jamesGames.way', baseOf = (g) => g.replace(/-race$/, '');
const ways = () => { try { return JSON.parse(localStorage.getItem(WAY)) || {}; } catch (e) { return {}; } };
let noted = '';
export function noteWay(way) {
  if (!way || way === noted) return;
  noted = way;
  try { localStorage.setItem(WAY, JSON.stringify({ ...ways(), [baseOf(gameName())]: way })); } catch (e) { /* private mode */ }
}
export const lastWay = () => ways()[baseOf(gameName())] || '';
// For games whose start screen has "Play the computer" (ui 'offline') and "Play online" (ui 'online'). A saved game waits on the menu.
export const startScreen = (saved) => (saved ? 'menu' : { solo: 'offline', online: 'online' }[lastWay()] || 'menu');
// For long start screens: bring the part used last to the top. find() gives the element. Things above it can still be
// loading, so it's done again a few times, until someone touches the page.
export function scrollToLast(find) {
  let off = false; const stop = () => { off = true; };
  for (const t of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(t, stop, { once: true, passive: true, capture: true });
  for (const ms of [0, 300, 900, 1800, 3000]) setTimeout(() => { if (!off) find()?.scrollIntoView({ block: 'start' }); }, ms);
}

let lastStart = 0;
// A game started on this device. kind: 'start' (offline, or hosting) or 'join' (an online game someone else hosts).
export function usageStart(kind = 'start', gid = null, way = kind === 'join' || gameName().endsWith('-race') ? 'online' : 'solo') {
  noteWay(way);
  if (Date.now() - lastStart < 5000) return; // one tap can fire more than one start
  lastStart = Date.now();
  try { const k = 'jamesGames.plays', n = JSON.parse(localStorage.getItem(k)) || {}, g = gameName(); n[g] = (n[g] || 0) + 1; localStorage.setItem(k, JSON.stringify(n)); } catch (e) { /* */ }   // for corner.js
  try { localStorage.setItem('jamesGames.played', '1'); } catch (e) { /* */ }
  send(kind === 'join' ? 'join' : 'start', gameName(), gid);
}

// Simplest hook for a game whose state has an id that is new for each game (most games: S.id),
// called from render(): counts each game once on this device, even after a reload or a resumed game.
// kind: 'start' on the device running the game (offline or host), 'join' on everyone else's.
const SEEN_KEY = 'jamesGames.usageSeen';
let seen = null;
// way: how it's played ('solo' or 'online'), for noteWay().
export function usageGame(id, kind = 'start', way = '') {
  if (!id) return;
  noteWay(way);
  id = String(id).slice(0, 60);
  if (!seen) { try { seen = JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch (e) { seen = []; } }
  if (seen.includes(id)) return;
  seen = [...seen, id].slice(-100);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) { /* */ }
  lastStart = 0;
  usageStart(kind, gameNumber(id), way);
}

window.jgUsage = { start: (way) => usageStart('start', null, way || 'solo'), join: () => usageStart('join'), way: noteWay, last: lastWay, scrollToLast };
remember();
// 🚪 Opened from the home page's 📬 Challenge a friend list (ways.js): bring the start screen's 📬 box into view. (Some games
// do it themselves too, from jamesGames.way; it's the same box.) Not when the address already says where to go.
try {
  if (sessionStorage.getItem('jg.goWay') === `duel:${baseOf(gameName())}`) {
    sessionStorage.removeItem('jg.goWay');
    if (!/[?&](g|c|challenge|join|watch|resume|host|t)=/.test(location.search)) {
      scrollToLast(() => [...document.querySelectorAll('h2,h3')].find((h) => /^📬/u.test(h.textContent.trim()) && h.offsetParent)?.parentElement || null);
    }
  }
} catch (e) { /* private mode */ }
send('open');
noteArrival();
