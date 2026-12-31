// Take-your-time games (play a move now, the others move later), shared by every game that wants them.
// Word Garden uses it, and the home page's "🔔 Your move" list. The database side is
// stats/supabase/async_games.sql; notifications are sent by supabase/functions/jg-push.
//
// A game is one row: { id, game, label, players: [{id, name}], turn, status, version, summary, winners, state }.
// The game's own code makes each move and saves the whole new state with makeMove(); the database checks
// it's your move and that nobody moved first (then makeMove throws an error with .stale = true: reload and try again).
//
// Load ../vendor/supabase.js (a classic script) before importing this, like account.js needs.
import { account, supabaseClient as sb } from './account.js';
import { takeSpot } from './live.js';

const ROOT = new URL('../../', import.meta.url);   // the site's home folder (it lives under a sub-path)

function friendly(error) {
  const m = error?.message || String(error);
  const e = new Error(m);
  if (/^stale/.test(m)) { e.stale = true; e.message = 'Someone moved first. Here’s the game now.'; }
  else if (/jg_async|jg_push|schema cache|does not exist|Could not find the function/i.test(m)) { e.missing = true; e.message = 'Online games aren’t switched on yet.'; }
  else if (/not signed in|JWT|jwt/i.test(m)) e.message = 'Your sign-in ran out. Sign out and back in, then try again.';
  else if (/failed to fetch|network/i.test(m)) e.message = 'Couldn’t reach the games server. Check the internet and try again.';
  return e;
}
async function rpc(fn, args) {
  if (!sb) throw new Error('Accounts aren’t available right now.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw friendly(error);
  return data;
}

export const asyncReady = () => !!sb && !!account.user;

// ⏰ How long each move may take: the choices, and the one picked last time on this device (3 days at first)
export const LIMITS = { 24: '1 day', 72: '3 days', 168: '1 week' };
export let LIMIT = 72;
try { const v = +localStorage.getItem('jamesGames.moveLimit'); if (LIMITS[v]) LIMIT = v; } catch (e) { /* */ }
export function setLimit(h) { if (!LIMITS[h]) return; LIMIT = +h; try { localStorage.setItem('jamesGames.moveLimit', String(h)); } catch (e) { /* */ } }
// "2 days left", "5 hours left", "Less than an hour left" (g.deadline), or '' for a finished game
export function timeLeft(g) {
  if (!g?.deadline || g.status !== 'active') return '';
  const h = (Date.parse(g.deadline) - Date.now()) / 3600000;
  if (h >= 36) return `${Math.round(h / 24)} days left`;
  if (h >= 1.5) return `${Math.round(h)} hours left`;
  return h > 0 ? 'Less than an hour left' : 'Time’s up';
}

// 🔗 Challenge links (stats/supabase/guests.sql): a challenge anyone can take, even without an account (they play as a guest).
// state is the game's starting state with seat 0 for whoever takes it and seat 1 for you. Gives back the link.
export const linkFor = (token) => new URL(`challenge/?c=${token}`, ROOT).href;
export async function makeLink({ game, label, state, summary, limit = LIMIT }) {
  const token = await rpc('jg_async_offer', { p_game: game, p_label: label, p_state: state, p_summary: summary || null, p_limit: limit });
  return linkFor(token);
}
// My links nobody has taken yet: [{ token, game, label, createdAt, expiresAt }]
export const myLinks = (game = null) => rpc('jg_async_offers_mine', { p_game: game }).catch(() => []);
export const cancelLink = (token) => rpc('jg_async_offer_cancel', { p_token: token });
// The share sheet (phones), or copied. Gives back 'shared', 'copied' or '' (closed, or nothing worked).
export async function shareLink(url, text) {
  try { if (navigator.share) { await navigator.share({ title: 'James Games', text, url }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return ''; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); return 'copied'; } catch (e) { return ''; }
}

// Your games (one game's, each with its state; or every game's, without states).
export const listGames = (game = null) => rpc('jg_async_list', { p_game: game });
export const getGame = (id) => rpc('jg_async_get', { p_id: id });
export const yourMoveCount = () => rpc('jg_async_count');
// Accounts to play with (not you): [{ id, name }]
// The people you can start a game with: your 👥 friends (jg_async_people, stats/supabase/friends.sql).
export const friendPeople = () => rpc('jg_async_people');
export const familyPeople = friendPeople;   // the old name
export const hideGame = (id) => rpc('jg_async_hide', { p_id: id });
// 🏁 End a 🔁 match (match.js, stats/supabase/matches.sql): gives back the row as it is now
export const endMatch = (id) => rpc('jg_async_end', { p_id: id });

// Start a game. players: account ids in turn order (you included); turn: who moves first.
// limit: ⏰ hours each move may take (24, 72 or 168; stats/supabase/time_limits.sql). When it runs out, a game nobody
// answered disappears, and otherwise the player who stopped moving loses by time-out.
export async function createGame({ game, label, players, turn, state, summary, limit = LIMIT }) {
  const row = await rpc('jg_async_create', { p_game: game, p_label: label, p_players: players, p_turn: turn, p_state: state, p_summary: summary || null, p_limit: limit });
  notifyMove(row.id);
  return row;
}

// Save a move. g: the game as you had it (its version is checked). turn: whose move is next.
// done + winners: the game is over. resign: you're giving up (allowed when it isn't your move).
export async function makeMove(g, { state, turn, summary, done = false, winners = null, resign = false }) {
  const row = await rpc('jg_async_move', { p_id: g.id, p_version: g.version, p_state: state, p_turn: turn || null, p_summary: summary || null,
    p_done: done, p_winners: winners, p_resign: resign });
  notifyMove(row.id);
  return row;
}

// Tell the next player (and everyone, when a game ends) with a notification on their devices.
// Never bothers the player if notifications aren't set up.
export function notifyMove(id) {
  if (!sb) return;
  sb.functions.invoke('jg-push', { body: { action: 'notify', game: id } }).catch(() => { /* not set up yet */ });
}

// Call onChange() whenever a game changes (the other player moved). Uses live updates when the database has them,
// and checks every 20 seconds too while the page is showing. live: false only checks (the home page), so someone just
// looking around doesn't use up one of Supabase's 200 live connections. Returns a function that stops watching.
export function watchGames(onChange, gameId = null, { live = true } = {}) {
  if (!sb) return () => {};
  let stopped = false, last = 0;
  const fire = () => { if (!stopped && Date.now() - last > 400) { last = Date.now(); onChange(); } };
  let ch = null;
  // 🎟️ no spot left on a full site: the 20-second check below does the job
  if (live) takeSpot(sb).then(() => {
    if (stopped) return;
    ch = sb.channel('jg-async-' + (gameId || 'mine') + '-' + Math.random().toString(36).slice(2, 8))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jg_async_games', ...(gameId ? { filter: `id=eq.${gameId}` } : {}) }, fire)
      .subscribe();
  }).catch(() => {});
  const timer = setInterval(() => { if (document.visibilityState === 'visible') fire(); }, 20000);
  const vis = () => { if (document.visibilityState === 'visible') fire(); };
  document.addEventListener('visibilitychange', vis);
  addEventListener('focus', vis);
  return () => {
    stopped = true; clearInterval(timer);
    document.removeEventListener('visibilitychange', vis); removeEventListener('focus', vis);
    if (ch) sb.removeChannel(ch).catch(() => {});
  };
}

// The number on the app's icon (Home Screen apps on iPhone/iPad and installed apps elsewhere).
export function setBadge(n) {
  try { if (n > 0) navigator.setAppBadge?.(n)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch (e) { /* */ }
}

// ---------------------------------------------------------------- 🔔 notifications
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches);

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  const scope = ROOT.href;
  return (await navigator.serviceWorker.getRegistration(scope)) || navigator.serviceWorker.register(new URL('sw.js', ROOT).href, { scope });
}
async function publicKey() {
  const { data, error } = await sb.functions.invoke('jg-push', { body: { action: 'key' } });
  if (error || !data?.publicKey) throw new Error('Notifications aren’t switched on for James Games yet.');
  return data.publicKey;
}
function deviceName() {
  const ua = navigator.userAgent;
  const what = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Browser';
  return `${what}${installed() ? ' app' : ''}`;
}

// 🔔 Which notifications the account wants (stats/supabase/notify_prefs.sql, the notifications/ page). The same on every device.
export const notifyPrefs = {
  get: () => rpc('jg_push_prefs_get'),   // → { prefs: { kind: true|false }, hour, tz }
  save(prefs, hour) {
    let tz = null; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { /* */ }
    return rpc('jg_push_prefs_save', { p: prefs || {}, p_hour: hour ?? null, p_tz: tz });
  },
};

export const notifications = {
  // 'unsupported' | 'install' (iPhone/iPad: add to the Home Screen first) | 'denied' | 'off' | 'on'
  async status() {
    if (!sb || !account.user) return 'off';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isApple() && !installed() ? 'install' : 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try {
      const reg = await navigator.serviceWorker.getRegistration(ROOT.href);
      const sub = await reg?.pushManager.getSubscription();
      if (!sub || Notification.permission !== 'granted') return 'off';
      return (await rpc('jg_push_check', { p_endpoint: sub.endpoint })) ? 'on' : 'off';
    } catch (e) { return 'off'; }
  },
  // Must be called from a tap (iPhone and iPad only ask then). kind: the kind of notification the button asked for (KINDS in
  // notifications/index.html), switched on for the account too, in case it was off.
  async enable(kind) {
    if (!sb || !account.user) throw new Error('Sign in first.');
    if (!('PushManager' in window)) throw new Error(isApple() && !installed() ? 'Add James Games to your Home Screen first, then turn on notifications there.' : 'This browser can’t show notifications.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked. Turn them on for James Games in Settings.' : 'Notifications weren’t turned on.');
    const [reg, key] = await Promise.all([registration().then(async (r) => { await navigator.serviceWorker.ready; return r; }), publicKey()]);
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options?.applicationServerKey && b64u(new Uint8Array(sub.options.applicationServerKey)) !== key) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(key) });
    await rpc('jg_push_subscribe', { p_sub: sub.toJSON(), p_device: deviceName() });
    if (kind) await notifyPrefs.save({ [kind]: true }).catch(() => {});
    return 'on';
  },
  async disable() {
    const reg = await navigator.serviceWorker?.getRegistration(ROOT.href);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      try { await rpc('jg_push_unsubscribe', { p_endpoint: sub.endpoint }); } catch (e) { /* */ }
      await sub.unsubscribe().catch(() => {});
    }
    return 'off';
  },
};
