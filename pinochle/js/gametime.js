// ⏱ How long will this game take? For the online games' waiting rooms (see CLAUDE.md).
//  - timeEstimate(game, est): a tappable pill, "⏱ About 20 min", for the waiting room, next to the host's settings.
//      game: the game's folder name ('yaniv'). est: { minutes, key, players, how } from the game's own guess:
//        minutes  what the settings say (a number; the game works it out from rounds, timers, target score, players…)
//        key      the settings that change the length, as a short string ('out=200|turn=120'): games with the same key
//                 and the same number of players are counted together. Letters, digits and = | . _ - only.
//        players  how many are playing
//        how      one or two plain sentences on what the guess assumes, shown when someone taps the pill
//      The pill updates itself (no redraw needed) once real games have loaded from the server.
//  - logGameLength(game, id, est, startedAt, opts): call on the host's device when an online game ends, with the guess
//      for the settings it started with. It sends how long the game really took (once per game id) so the guesses
//      learn. opts.skip: true to send nothing (a resumed ⏸️ game, whose clock includes the time it was paused).
//  - typicalLengths(): { folder: { n, minutes } } for the home page (each game's usual length from real games).
// How the guess learns (SQL in stats/supabase/game_lengths.sql): the server keeps, for each game, the middle length of
// games with the same key and players, and how far off the settings guess usually is. The pill shows the settings
// guess corrected by that, moved toward the real middle length the more real games there are.
// What is sent: the game, a scrambled game number, the key, the number of players, the minutes and the guess. No names.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Nothing is sent from test browsers or localhost (add ?usageTest to the address to send anyway).
const off = (/^(localhost|127\.|\[::1\])/.test(location.hostname) || navigator.webdriver === true)
  && !new URLSearchParams(location.search).has('usageTest');
const okKey = (k) => /^[a-z0-9=|._-]{0,120}$/.test(String(k ?? ''));

async function rpc(fn, args) {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('no server');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST', keepalive: true,
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args || {}),
  });
  if (!r.ok) throw new Error(`server ${r.status}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// ───────── real games from the server (cached for this page, refreshed every 10 minutes)
const real = {};   // game → { at, rows: [{ key, players, n, minutes, ratio }] | null }
const CACHE = 'jamesGames.lengths.';
function cached(game) {
  if (real[game]) return real[game].rows;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE + game) || 'null');
    if (c && Array.isArray(c.rows)) real[game] = { at: 0, rows: c.rows }; // shown at once, still fetched again
  } catch (e) { /* */ }
  return real[game]?.rows || null;
}
function load(game) {
  const r = real[game];
  if (r && (r.busy || Date.now() - r.at < 10 * 60e3)) return;
  real[game] = { ...(r || { rows: null }), busy: true };
  rpc('jg_game_lengths', { p_game: game }).then((rows) => {
    real[game] = { at: Date.now(), rows: Array.isArray(rows) ? rows : [] };
    try { localStorage.setItem(CACHE + game, JSON.stringify({ rows: real[game].rows })); } catch (e) { /* */ }
    refresh();
  }).catch(() => { real[game] = { ...(real[game] || {}), at: Date.now(), busy: false }; });
}

// The guess: the settings guess, corrected by how far off it usually is for this game, then moved toward the middle
// length of real games with the same settings and players (with 4 such games the two count the same, with 12 the real
// games count three times as much).
export function blend(est, rows) {
  const f = Math.max(0.5, Number(est.minutes) || 0);
  let base = f, overall = null, same = null;
  for (const r of rows || []) {
    if (r.key === '*' && r.players === 0) overall = r;
    else if (r.key === String(est.key ?? '') && r.players === est.players) same = r;
  }
  if (overall?.ratio > 0 && overall.n > 0) {
    const w = overall.n / (overall.n + 5);
    base = f * Math.min(3, Math.max(1 / 3, 1 + (overall.ratio - 1) * w));
  }
  let minutes = base;
  if (same?.minutes > 0 && same.n > 0) minutes = (base * 4 + same.minutes * same.n) / (4 + same.n);
  return { minutes, same: same?.n || 0, all: overall?.n || 0 };
}

// "About 8 min", "About 25 min", "About 1 hr 15 min"
export function lengthText(min) {
  let m = Math.max(1, min);
  m = m < 10 ? Math.round(m) : m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 15) * 15;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} hr${r ? ` ${r} min` : ''}`;
}

function why(est, b) {
  const lines = [String(est.how || 'This is a guess from the host’s settings and the number of players.')];
  if (b.same) lines.push(`So far ${b.same} real ${b.same === 1 ? 'game' : 'games'} with these settings and ${est.players} ${est.players === 1 ? 'player' : 'players'} ${b.same === 1 ? 'has' : 'have'} finished, and the guess uses how long ${b.same === 1 ? 'it' : 'they'} took.`);
  else if (b.all) lines.push(`No finished game has had exactly these settings yet, so it uses how long ${b.all} real ${b.all === 1 ? 'game' : 'games'} of this game took compared to their guesses.`);
  else lines.push('No online game of this game has finished yet. The guess gets better as people play: every finished online game counts.');
  lines.push('Change a setting or the number of players and the time changes too.');
  return lines.join('\n');
}

// ───────── the pill
const CSS = `.jg-time{display:inline-flex;align-items:center;gap:8px;min-height:48px;margin:8px auto 2px;padding:6px 16px;border:0;border-radius:24px;
  background:rgba(127,127,127,.22);color:inherit;font:inherit;font-size:19px;font-weight:800;cursor:pointer;-webkit-tap-highlight-color:transparent}
.jg-time:active{background:rgba(127,127,127,.36)}
.jg-time .lh-i{flex:none;display:inline-grid;place-items:center;width:22px;height:22px;box-sizing:border-box;border-radius:50%;border:2px solid currentColor;
  font:900 13px/1 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif}
.jg-time-wrap{text-align:center}`;
let styled = false;
function style() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.append(s);
}

function attrs(game, est) {
  const b = blend(est, cached(game));
  const text = `⏱️ About ${lengthText(b.minutes)}`;
  // data-lh-* makes lobbyhelp.js pop up what it means (lobbyhelp.js is loaded by every online game)
  return { text, html: `data-lh-t="${esc('⏱️ How long it takes')}" data-lh-d="${esc(why(est, b))}" data-lh-v="${esc(`About ${lengthText(b.minutes)}`)}"` };
}

// The pill for the waiting room. Everyone in the room sees it; it changes as the host changes the settings.
export function timeEstimate(game, est) {
  if (!est || !(est.minutes > 0)) return '';
  style();
  cached(game); load(game);
  const e = { minutes: est.minutes, key: okKey(est.key) ? String(est.key ?? '') : '', players: Math.max(1, est.players | 0), how: est.how || '' };
  const a = attrs(game, e);
  return `<div class="jg-time-wrap"><button type="button" class="jg-time" data-jg-time="${esc(JSON.stringify({ game, ...e }))}" ${a.html}>`
    + `<span class="jg-tt">${esc(a.text)}</span><span class="lh-i" aria-hidden="true">?</span></button></div>`;
}

// Redraw the pills on screen once real games arrive (the game doesn't need to redraw).
function refresh() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-jg-time]').forEach((el) => {
    let e; try { e = JSON.parse(el.dataset.jgTime); } catch (x) { return; }
    const b = blend(e, real[e.game]?.rows);
    el.querySelector('.jg-tt').textContent = `⏱️ About ${lengthText(b.minutes)}`;
    el.dataset.lhD = why(e, b);
    el.dataset.lhV = `About ${lengthText(b.minutes)}`;
  });
}

// ───────── a finished game
const SENT = 'jamesGames.lengthsSent';
// The same scrambled number usage.js makes from a game id, so no id is sent.
function gameNumber(id) {
  let a = 0x811c9dc5, b = 0x9e3779b1;
  for (const ch of String(id)) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; }
  return a.toString(36) + b.toString(36);
}
export function logGameLength(game, id, est, startedAt, opts = {}) {
  if (!id || !est || opts.skip) return;
  const key = `${game}:${String(id).slice(0, 60)}`;
  let sent = [];
  try { sent = JSON.parse(localStorage.getItem(SENT) || '[]'); } catch (e) { /* */ }
  if (sent.includes(key)) return;
  try { localStorage.setItem(SENT, JSON.stringify([...sent, key].slice(-60))); } catch (e) { /* */ }
  const start = typeof startedAt === 'string' ? Date.parse(startedAt) : Number(startedAt);
  const seconds = Math.round((Date.now() - start) / 1000);
  if (!(seconds >= 60 && seconds <= 4 * 3600)) return;  // under a minute or over 4 hours: a test, or a game left open
  if (off || !okKey(est.key)) return;
  rpc('jg_log_game_length', {
    p_game: game, p_gid: gameNumber(id), p_key: String(est.key ?? ''), p_players: Math.max(1, est.players | 0),
    p_seconds: seconds, p_predicted: est.minutes > 0 ? Math.round(est.minutes * 10) / 10 : null,
  }).then(() => { delete real[game]; }).catch(() => { /* offline or not set up: never bother the player */ });
}

// ───────── the home page: each game's usual length from real games
export async function typicalLengths() {
  try {
    const rows = await rpc('jg_game_lengths_typical');
    const out = {};
    for (const r of rows || []) out[r.game] = { n: r.n, minutes: r.minutes };
    return out;
  } catch (e) { return {}; }
}
