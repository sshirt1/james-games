// 🟢 Counts live connections for the owner's 📈 Usage page (stats/supabase/live.sql). Supabase allows 200 at once on the
// free plan. While this page's connection is open it checks in once a minute with a random number made just for this page.
// These are ordinary web requests, not live messages, and nothing is sent when no live connection is open.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const off = (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true) && !new URLSearchParams(location.search).has('usageTest');
let started = false;
export function watchConnection(sb) {
  if (started || off || !sb?.realtime) return;
  started = true;
  const page = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join('');
  let last = 0;
  const check = () => {
    if (Date.now() - last < 55000 || !sb.realtime.isConnected()) return;
    last = Date.now();
    fetch(`${SUPABASE_URL}/rest/v1/rpc/jg_live_ping`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_page: page }) }).catch(() => { /* never bother the player */ });
  };
  setInterval(check, 10000);
}
