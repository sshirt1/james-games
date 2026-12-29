// 🟢 Counts live connections for the owner's 📈 Usage page (stats/supabase/live.sql). Supabase allows 200 at once on the
// free plan. While this page's connection is open it checks in once a minute with a random number made just for this page.
// These are ordinary web requests, not live messages, and nothing is sent when no live connection is open.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { game } from './meter.js';

const off = (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true) && !new URLSearchParams(location.search).has('usageTest');
let started = false;
// This page's random number, and the one the page before it in this tab had (so a reload keeps its spot).
const page = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join(''), KEY = 'jg.livePage';
let before = null;
try { before = sessionStorage.getItem(KEY); } catch (e) { /* private browsing */ }
const remember = () => { try { sessionStorage.setItem(KEY, page); } catch (e) { /* */ } };

// 🎟️ Ask before opening a live connection (stats/supabase/spots.sql): when the site is nearly full, the last spots are
// held for the owner's own games. code: the room, '' for none. Throws FULL when there's no spot. If the question can't be
// answered in 4 seconds the page just connects.
export const FULL = 'Online games are full right now. Please try again in a few minutes. Games you play on your own still work!';
export async function takeSpot(sb, code = '') {
  if (off || !sb) return;
  let no = false;
  try {
    const ask = sb.rpc('jg_spot', { p_code: code, p_page: page, p_before: before });
    // already connected (🔁 a rematch, ⭐ a backup host taking over): it keeps its spot, so nobody waits for the answer
    if (sb.realtime?.isConnected?.()) { ask.then(() => {}, () => {}); return; }
    const r = await Promise.race([ask, new Promise((ok) => setTimeout(() => ok(null), 4000))]);
    no = !!r && !r.error && r.data === false;
    if (r?.data === true) { remember(); before = null; }
  } catch (e) { /* let them in */ }
  if (no) { const e = new Error(FULL); e.type = 'full'; throw e; }
}

export function watchConnection(sb) {
  if (started || off || !sb?.realtime) return;
  started = true;
  let last = 0;
  const check = () => {
    if (Date.now() - last < 55000 || !sb.realtime.isConnected()) return;
    last = Date.now(); remember();
    fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_live_ping`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_page: page, p_game: game() }) }).catch(() => { /* never bother the player */ });
  };
  setInterval(check, 10000);
}
