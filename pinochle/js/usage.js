// Anonymous usage counts for the site owner's 📈 Usage page (stats/usage.html; see stats/supabase/usage.sql).
// Every page loads this file: <script type="module" src="../pinochle/js/usage.js"></script>
// (the home page uses "pinochle/js/usage.js"). Loading it counts one page open.
// When a game starts on this device, a game calls usageGame(S.id, NET.mode === 'client' ? 'join' : 'start')
// from its render() (counted once per game id), or usageStart() / usageStart('join') at the moment it starts. Pages without modules can call
// window.jgUsage.start() instead.
//
// What is sent: a made-up device number kept only in this browser, the game's folder name,
// 'open' / 'start' / 'join', and whether someone is signed in. No names, nothing typed in the games.
// Nothing is sent when testing on localhost (add ?usageTest to the address to send anyway).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const DEVICE_KEY = 'jamesGames.device';
const off = /^(localhost|127\.|\[::1\])/.test(location.hostname) && !new URLSearchParams(location.search).has('usageTest');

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

function send(kind, game = gameName()) {
  if (off || !SUPABASE_URL || !SUPABASE_KEY) return;
  const d = device(); if (!d) return;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_log`, {
    method: 'POST', keepalive: true,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_device: d, p_kind: kind, p_game: game, p_signed: signedIn() }),
  }).catch(() => { /* offline or stats not set up: never bother the player */ });
}

let lastStart = 0;
// A game started on this device. kind: 'start' (offline, or hosting) or 'join' (an online game someone else hosts).
export function usageStart(kind = 'start') {
  if (Date.now() - lastStart < 5000) return; // one tap can fire more than one start
  lastStart = Date.now();
  send(kind === 'join' ? 'join' : 'start');
}

// Simplest hook for a game whose state has an id that is new for each game (most games: S.id),
// called from render(): counts each game once on this device, even after a reload or a resumed game.
// kind: 'start' on the device running the game (offline or host), 'join' on everyone else's.
const SEEN_KEY = 'jamesGames.usageSeen';
let seen = null;
export function usageGame(id, kind = 'start') {
  if (!id) return;
  id = String(id).slice(0, 60);
  if (!seen) { try { seen = JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch (e) { seen = []; } }
  if (seen.includes(id)) return;
  seen = [...seen, id].slice(-100);
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) { /* */ }
  lastStart = 0;
  usageStart(kind);
}

window.jgUsage = { start: () => usageStart('start'), join: () => usageStart('join') };
send('open');
