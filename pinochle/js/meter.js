// 📡 Counts the live messages the online games send, for the owner's 📈 Usage page (stats/supabase/messages.sql).
// Supabase counts a message once when it comes in and once for every device it goes out to; its free plan has 2 million
// a month and 100 a second for the whole site. This is the site's own count, so Supabase's own page has the last word.
//
// Each device adds up what it causes and reports it once a minute (that's an ordinary web request, not a message). The
// answer says how much of the month is used: past SLOW percent, the games wait twice as long between sends (relay.js).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const SLOW = 80;
let total = 0, used = 0, bytes = 0;
const off = typeof location === 'undefined' || (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true) && !new URLSearchParams(location.search).has('usageTest');
export const game = () => {
  const root = new URL('../../', import.meta.url).pathname, rest = location.pathname.startsWith(root) ? location.pathname.slice(root.length) : '';
  const f = rest.split('/')[0];
  return /^[a-z0-9-]{1,32}$/.test(f) ? f : 'home';
};
// n messages went through. now: the page is closing, so report straight away.
// size: about how many bytes went out to devices with them.
export function countMessages(n, now = false, size = 0) { total += n; bytes += size; if (now) report(); }
// 📦 Data that came from Supabase in ordinary requests (account.js), for the monthly limit on data sent out. An estimate.
export function countBytes(b) { bytes += b; }
export const slower = () => (used >= SLOW ? 2 : 1);

function report(leaving = false) {
  if (!total && bytes < (leaving ? 1 : 20000)) return;   // a little data waits for the next report
  const n = Math.min(total, 50000), b = Math.min(Math.round(bytes), 50000000);
  total = 0; bytes = 0;
  if (off || !SUPABASE_URL) return;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_messages_add`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_game: game(), p_n: n, p_b: b }) }).then((r) => (r.ok ? r.json() : null)).then((p) => { if (typeof p === 'number') used = p; }).catch(() => { /* never bother the player */ });
}
if (typeof document !== 'undefined') {
  setInterval(() => report(), 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') report(true); });
}
// ⏰ A page asked a background helper (jg-push) to send an alert: 500,000 a month on the free plan.
export function countCall() {
  if (off || !SUPABASE_URL) return;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_call_add`, { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => { /* only a count */ });
}
