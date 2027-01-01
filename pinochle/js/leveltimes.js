// ⏱️ First-try times in games with levels: the time on each level's button, the median overall and for each group, and friends'
// medians on the levels you've both done (stats/supabase/level_times.sql, which must work them out the same way).
// The rule (the owner's): only the first try counts, for good. Not solved on the first try is a miss, slower than any time. Hints add time.
//   A first time here is a number (seconds; tenths in Bonus Round), MISS, or null when there's none on file.
//   timeTag(game, t)          '1:42' or 'missed' in a small line for a level's button
//   groupTag(game, [t, …])    '⏱️ 1:42' for a group's heading, '' until there's something to say
//   timesCard(game, [t, …])   the ⏱️ My times box for the start screen. Friends fill themselves in when the answer comes (signed in only)
import { accounts } from './cloudlogin.js';
export const MISS = Infinity, NEED = 3;   // levels needed before a median says anything
const UNITS = { bonus_round: 10 };        // the others are in seconds
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), two = (n) => String(n).padStart(2, '0');
export function short(game, t) {
  if (UNITS[game]) return `${(t / UNITS[game]).toFixed(1)}s`;
  t = Math.round(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`;
}
// A small save's done entry: f is the first time; one solved before first times were kept has only t, its best
export const firstTime = (game, d) => (!d ? null : game === 'bonus_round' && d.s !== 3 ? MISS : d.f || d.t || null);
// Two devices' first times for one level: the longer one, whichever way round they're merged, so solving it again elsewhere never helps
export const joinFirst = (a, b, hi) => { const v = (x) => Math.min(hi, Math.max(0, Math.floor(+x) || 0)), f = Math.max(v(a), v(b)); return f ? { f } : {}; };
const known = (list) => list.filter((t) => t > 0);
// The middle time, or null with nothing in it. MISS when half or more were missed.
export function median(list) { const a = known(list).sort((x, y) => (x === y ? 0 : x - y)), n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null; }
export const timeTag = (game, t) => (t == null ? '' : `<small class="lt-t">${t === MISS ? 'missed' : short(game, t)}</small>`);
export const timeSay = (game, t) => (t == null ? '' : t === MISS ? ', missed on the first try' : `, first try ${short(game, t)}`);
export function groupTag(game, list) { const m = known(list).length >= NEED ? median(list) : null; return m == null || m === MISS ? '' : `<em class="lt-g" title="Median time">⏱️ ${short(game, m)}</em>`; }
export function timesCard(game, list, cls = 'card') {
  style(); const n = known(list).length, m = median(list), miss = list.filter((t) => t === MISS).length; if (!n) return '';
  const big = n < NEED ? `<p>Finish ${NEED - n} more level${NEED - n > 1 ? 's' : ''} to see your median time.</p>`
    : m === MISS ? '<p>Solve more levels on the first try to get a median time.</p>'
    : `<p class="lt-big">${short(game, m)}</p><p>Your median: half your levels were quicker, half slower.</p>`;
  return `<div class="${cls} lt"><h3>⏱️ My times</h3>${big}<p class="lt-s">First tries only, from ${n} level${n > 1 ? 's' : ''}${miss ? `, ${miss} missed` : ''}.</p>${friendsHTML(game, n)}</div>`;
}

// ---- friends ----
const got = new Map(), FRESH = 60000;   // 'game:levels' → { at, html }
const SHOW = 5;
function rows(game, l) {
  const t = (x) => (x == null ? '–' : short(game, x)), ahead = (a, b) => a != null && (b == null || a < b);
  const row = (f) => `<li><b class="lt-n">${esc(f.name)}</b><small>${f.n} levels you’ve both done</small><span>You <b class="${ahead(f.me, f.them) ? 'up' : ''}">${t(f.me)}</b></span><span>Them <b class="${ahead(f.them, f.me) ? 'up' : ''}">${t(f.them)}</b></span></li>`;
  return `<h4>👥 Friends’ medians</h4><ul>${l.slice(0, SHOW).map(row).join('')}</ul>${l.length > SHOW ? `<details><summary>⬇️ ${l.length - SHOW} more</summary><ul>${l.slice(SHOW).map(row).join('')}</ul></details>` : ''}`;
}
function friendsHTML(game, n) {
  const key = `${game}:${n}`, had = got.get(key); if (!had || Date.now() - had.at > FRESH) fetchFriends(game, key);
  return `<div data-lt="${key}"${had?.html ? '' : ' hidden'}>${had?.html || ''}</div>`;
}
// { friends, mine } from the database, or null for guests and with no internet
export async function levelTimes(game) { const a = await accounts(); if (!a?.account.user) return null; const { data, error } = await a.sb.rpc('jg_level_times', { p_game: game }); return error ? null : data; }
async function fetchFriends(game, key) {
  got.set(key, { at: Date.now(), html: got.get(key)?.html || '' }); let d = null;
  try { d = await levelTimes(game); } catch (e) { /* offline */ }
  if (!d) { got.delete(key); return; }
  const html = d.friends?.length ? rows(game, d.friends) : ''; got.set(key, { at: Date.now(), html });
  for (const e of document.querySelectorAll(`[data-lt="${key}"]`)) { e.innerHTML = html; e.hidden = !html; }
}
export const forget = () => got.clear();   // someone else signed in

function style() {
  if (document.getElementById('ltStyle')) return; const s = document.createElement('style'); s.id = 'ltStyle';
  s.textContent = `small.lt-t{display:block;font-size:12.5px!important;font-weight:600;letter-spacing:0!important;line-height:1.2;min-height:0!important}
.lt-g{font-style:normal;font-size:16px;font-weight:600;white-space:nowrap}summary .lt-g+span{margin-left:10px!important;white-space:nowrap}summary .lt-g{margin-left:auto}
.lt .lt-big{font-size:44px;font-weight:800;line-height:1.1;margin:0 0 4px}.lt p{margin:0 0 6px}.lt .lt-s{font-size:16px;opacity:.8}.lt h4{font-size:19px;margin:14px 0 6px}
.lt ul{list-style:none;margin:0;padding:0}.lt li{display:grid;grid-template-columns:1fr auto auto;gap:0 16px;align-items:center;text-align:left;padding:8px 0;border-top:2px solid rgba(0,0,0,.09);font-size:16px}
.lt li .lt-n{font-size:18px;overflow:hidden;text-overflow:ellipsis}.lt li small{grid-column:1;grid-row:2;font-size:14px;opacity:.8}.lt li span{grid-row:1/3;text-align:right}.lt li span b{display:block;font-size:19px;font-variant-numeric:tabular-nums}.lt li .up::before{content:'⚡'}
.lt details summary{min-height:44px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:17px;font-weight:700}`;
  document.head.append(s);
}
