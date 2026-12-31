// Word Shake screens, controls, computer players, online play and stats.
// The rules live in engine.js (window.WordShakeEngine). The word lists are Word Garden's.
// Ways to play:
//  - against computers on this device (the game runs here and is saved, so it can be picked up later);
//  - 📬 a challenge: a friend gets the same grids and plays when they like (duel.js; S.duel is set while a round is played or looked at);
//  - online with a room code: the host's browser runs the game and everyone else connects to it over
//    PeerJS (like Letter Lists). Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools } from '../pinochle/js/hosttools.js';
import { usageGame, lastWay } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice round (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no words of their own, nobody's words until time's up).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { Duels } from './duel.js';   // 📬 challenges: the same grids at different times
const GAME_LABEL = '🔠 Word Shake';

const E = window.WordShakeEngine;
const LOCAL_KEY = 'wordShake.local.v1', ONLINE_KEY = 'wordShake.online.v1', CFG_KEY = 'wordShake.setup', BOTS_KEY = 'wordShake.bots';
const DONE_KEY = 'wordShake.reported', PENDING_KEY = 'wordShake.pendingReports', NAME_KEY = 'wordShake.name', TOKEN_KEY = 'wordShake.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 8;
const BOT_NAMES = ['Robo', 'Bolt', 'Pixel', 'Gizmo', 'Sparky', 'Chip', 'Zippy'];
const LEVELS = [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard'], ['ultra', '🟣 Ultra']];
const SIZES = [[4, '4×4'], [5, '5×5'], [6, '6×6']];
const TIMES = [[60, '1 min'], [90, '1½ min'], [120, '2 min'], [180, '3 min']];
const ROUNDS = [[1, '1'], [3, '3'], [5, '5']];
// How long the round's scores stay up before the next round starts by itself (online host's choice).
const NEXT_TIMES = [[0, '👆 Host taps'], [15, '15 s'], [30, '30 s'], [60, '1 min']];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const DEFAULT_CFG = { size: 4, time: 120, rounds: 3, minLen: 3, words: 'everyday', same: 'cross', cancel: true, nextTime: 30 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
cfg.same = E.sameOf(loadJSON(CFG_KEY) || cfg); cfg.cancel = cfg.same === 'cross';
// The host's "👯 Same words" choice (see engine.js): crossed out, both score, or both score and only-you words ×2.
const SAME_OPTS = [['cross', '❌ Crossed out'], ['both', '👯 Both score'], ['double', '✨ Only-you ×2']];
const sameNow = () => E.sameOf(S?.cfg);
if (!NEXT_TIMES.some((o) => o[0] === cfg.nextTime)) cfg.nextTime = DEFAULT_CFG.nextTime;
let bots = loadJSON(BOTS_KEY) || [{ level: 'medium' }];
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

let S = null;          // the game (on a joined device: the host's copy, with other players' words hidden while playing)
let ui = 'menu';       // screen on top: 'menu' | 'duel' | 'duelDone' | 'duelLeave' | 'setup' | 'stats' | 'help' | 'confirmLeave' | 'confirmNew' | 'confirmEnd' | null
let uiBack = null;
let statsView = null;
let pending = [];      // words this device sent to the host that haven't come back yet
let showWord = null;   // the word lit up on the round's scores: { w, k }

const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
const online = () => NET.mode !== 'offline';
const runsGame = () => NET.mode !== 'client';
const isHost = () => NET.mode === 'host';
const isLocal = () => NET.mode === 'offline' && !!S;
const isBoss = () => isHost() || isLocal();

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
foldPlayers('word-shake');   // 👥 the players strip folds into one button on small screens
// The settings of the game on show (the host's waiting-room settings, or the finished game's), for the next game.
const cfgNow = () => (S ? { ...NET.cfg, ...S.cfg, nextTime: S.timers ? S.timers.next : NET.cfg.nextTime } : { ...NET.cfg });
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: p.kind === 'bot', gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    NET.cfg = cfgNow();
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, cfg: cfgNow() });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
});
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

/* ───────── ⭐ backup host (shared: pinochle/js/backup.js) ─────────
   If the host leaves in the middle of a game, another player's device takes over and the game goes on. */
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => !!S && !lesson && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out && !(p.kind === 'bot') })).filter((p) => p.seat !== NET.seat),
  clocks: ['deadline', 'endsAt', 'goAt', 'endedAt'],
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const up = (w) => String(w).toUpperCase();
const sqText = (l) => (l === 'qu' ? 'Qu' : l.toUpperCase());
function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* */ } }

/* ───────── word lists (Word Garden's, fetched once) ───────── */
const DICTS = {};
function loadDict(key) {
  key = key === 'common' || E.WORD_LISTS[key] ? key : 'everyday';   // common: the simplest words, for grids and computers
  if (!DICTS[key]) {
    DICTS[key] = { d: null };
    DICTS[key].p = fetch(key === 'common' ? E.COMMON_FILE : E.WORD_LISTS[key].file).then((r) => { if (!r.ok) throw new Error('Couldn’t load the word list. Check your internet.'); return r.text(); })
      .then((t) => { DICTS[key].d = new E.Dict(t); render(); return DICTS[key].d; })
      .catch((e) => { delete DICTS[key]; throw e; });
  }
  return DICTS[key].p;
}
const dictNow = (key) => DICTS[key]?.d || null;
const listKey = () => S?.cfg.words || 'everyday';
loadDict('everyday').catch(() => {});

/* ───────── who's who ───────── */
// The host's seat: 0, unless the ⭐ backup host took over.
const HS = () => S?.online?.hostSeat ?? S?.hostSeat ?? 0;
const mySeat = () => (S ? (isLocal() ? 0 : (S.players[NET.seat] ? NET.seat : null)) : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : p.kind === 'bot' ? '🤖' : avatarHTML(p.userId, '🙂'));

/* ───────── clocks ───────── */
const goAt = () => (S ? S.goAt + NET.skew : 0);
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => (S?.paused != null ? S.paused.left : endsAt() - Date.now());
const shaking = () => !!(S && S.phase === 'play' && (S.paused != null ? S.paused.go > 0 : Date.now() < goAt()));
const iAmDone = () => !!(S && mySeat() != null && S.done[mySeat()]);
const canPlay = () => !!(S && S.phase === 'play' && mySeat() != null && !shaking() && timeLeft() > 0 && S.paused == null && !iAmDone() && !ui);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* ───────── my words ───────── */
function myWords() {
  if (!S || mySeat() == null) return [];
  const have = S.found[mySeat()] || [];
  return [...have, ...pending.filter((w) => !have.includes(w))];
}

/* ───────── saving ───────── */
function save() {
  if (lesson || S?.duel) return;   // 🎓 the practice round is never saved, and 📬 a challenge saves its own way (duel.js)
  try {
    if (isLocal()) localStorage.setItem(LOCAL_KEY, JSON.stringify(S));
    else if (isHost() && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full */ }
}
const savedLocal = () => { const x = loadJSON(LOCAL_KEY); return x && x.v && x.phase !== 'over' ? x : null; };

/* ───────── the game loop (on the device that runs the game) ───────── */
let until = 0; // this device's clock time when the scores on show run out (online); 0 = no clock
function pump() {
  if (isHost() && S) { armTimer(); until = S.deadline || 0; }
  save(); broadcast(); render(); sounds(); maybeReport();
}
let starting = false;
// A new round: make sure the word lists are here, then shake a new grid.
async function beginRound() {
  if (!S || starting) return;
  starting = true;
  try {
    const [list, common] = await Promise.all([loadDict(S.cfg.words), loadDict('common')]);
    if (!S) return;
    E.startRound(S, { list, common });
    pending = []; showWord = null;
  } catch (e) { toast(e.message || String(e)); } finally { starting = false; }
  pump();
}
function finishRound() {
  if (!S || S.phase !== 'play') return;
  if (S.duel) { endDuelRound(); return; }
  E.score(S, dictNow(listKey()));
  pump();
}
let timerKey = '';
function armTimer() {
  const key = `${S.id}:${S.round}:${S.phase}`;
  if (key === timerKey) return;
  timerKey = key;
  const secs = S.phase === 'reveal' && S.timers ? S.timers.next : 0;
  S.deadline = secs ? Date.now() + secs * 1000 : 0;
}
function tick() {
  if (lesson) coach.show(lessonTip());   // 🎓 the tip follows the clock and the words
  updateClock();
  if (!S || !runsGame() || S.paused != null) return;
  if (isHost() && S.deadline && Date.now() >= S.deadline) { S.deadline = 0; if (S.phase === 'reveal') beginRound(); }
  if (S.phase !== 'play' || starting) return;
  const now = Date.now();
  if (E.botTick(S, now)) { save(); broadcast(); renderPlayers(); }
  const grace = isHost() ? 1200 : 0; // let the last words from other devices arrive
  const humansDone = now >= S.goAt && E.allDone(S, awaySeats()) && S.players.some((p, k) => p.kind === 'human' && S.done[k]);
  if (now >= S.endsAt + grace || humansDone) finishRound();
}
setInterval(tick, 250);

// A request from a player (or this device's own player). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  switch (msg.t) {
    case 'word': {
      if (S.phase !== 'play') return null; // too late: ignore quietly
      const w = String(msg.w || '').toLowerCase().slice(0, 20);
      const err = E.addWord(S, seat, w, dictNow(listKey()));
      if (err && err !== 'again') { if (seat !== mySeat()) NET.net?.send(seat, { t: 'bad', w, why: err }); return null; }
      if (S.duel) duels.found(S.found[0]);
      pumpSoon(); return null;
    }
    case 'done':
      if (S.phase !== 'play') return null;
      S.done[seat] = !!msg.on; pump(); return null;
    case 'endNow': if (seat !== 0) return 'Only the host can end the round.'; finishRound(); return null;
    case 'more':
      if (seat !== 0) return 'Only the host can do that.';
      if (S.phase === 'play' && S.paused == null && Date.now() >= S.goAt) { S.endsAt = Math.max(S.endsAt, Date.now()) + 30000; pump(); }
      else if (S.deadline) { S.deadline += 15000; pump(); }
      return null;
    case 'hold': if (seat !== 0) return 'Only the host can do that.'; S.deadline = 0; pump(); return null;
    case 'next':
      if (seat !== 0) return 'Only the host can start the next round.';
      if (S.phase === 'reveal') beginRound();
      return null;
  }
  return 'Unknown move.';
}
let pumpTimer = 0;
function pumpSoon() { clearTimeout(pumpTimer); pumpTimer = setTimeout(pump, 200); }
function send(msg) {
  if (NET.mode === 'client') { NET.net.send(msg); return; }
  const err = handle(mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── finding a word ───────── */
let path = [];     // the squares picked right now
let typed = '';    // letters typed on a keyboard
let drag = null;   // a finger or mouse on the grid
let flash = null;  // { cls, html, until }: what happened to the last word
const WHY = { short: () => `✋ ${S.cfg.minLen} letters or more`, grid: () => '🧩 Not on the grid', word: () => '🤔 Not a word', again: () => '🔁 Already found it', late: () => '⏰ Time’s up' };
function tryWord(w) {
  w = String(w || '').toLowerCase();
  if (!S || !w) return;
  if (!canPlay()) return;
  let err = myWords().includes(w) ? 'again' : E.check(S, null, w, dictNow(listKey()));
  if (err) { setFlash(err === 'again' ? 'meh' : 'bad', `${up(w)} <small>${WHY[err]()}</small>`); beep(err === 'again' ? [330] : [196, 165], 0.18, 0.07); return; }
  const pts = E.points(w);
  setFlash('ok', `${up(w)} <small>✅ +${pts}</small>`);
  beep(pts >= 3 ? [659, 784, 988] : [659, 880], 0.15, 0.07, 0.08);
  lastNew = w;
  if (NET.mode === 'client') { pending.push(w); NET.net.send({ t: 'word', w }); renderMine(); renderPlayers(); }
  else send({ t: 'word', w });
  renderMine();
}
let flashTimer = 0, lastNew = '';
function setFlash(cls, html) {
  flash = { cls, html };
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flash = null; renderWordBox(); }, 1400);
  renderWordBox();
}
function clearPick() { path = []; typed = ''; drag = null; drawPath(); }

// Which square is under the finger? Near the middle of a square only (so corners are easy to reach).
function squareAt(x, y, loose) {
  const g = $('grid'), n = S.cfg.size, r = g.getBoundingClientRect();
  const cell = r.width / n;
  const c = Math.floor((x - r.left) / cell), row = Math.floor((y - r.top) / cell);
  if (c < 0 || row < 0 || c >= n || row >= n) return null;
  const cx = r.left + (c + 0.5) * cell, cy = r.top + (row + 0.5) * cell;
  if (!loose && Math.hypot(x - cx, y - cy) > cell * 0.42) return null;
  return row * n + c;
}
$('grid').addEventListener('pointerdown', (e) => {
  if (!canPlay()) return;
  const i = squareAt(e.clientX, e.clientY, true);
  if (i == null) return;
  e.preventDefault();
  try { $('grid').setPointerCapture(e.pointerId); } catch (x) { /* */ }
  typed = '';
  const n = S.cfg.size, last = path[path.length - 1];
  let submitOnUp = false;
  if (path.length && i === last) submitOnUp = path.length > 1;           // tap the last letter again: that's the word
  else if (path.length > 1 && i === path[path.length - 2]) path.pop();   // tap the one before: go back a letter
  else if (path.length && !path.includes(i) && E.adjacent(last, i, n)) path.push(i);
  else path = [i];
  drag = { id: e.pointerId, moved: false, submitOnUp };
  drawPath();
});
$('grid').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || !S) return;
  const i = squareAt(e.clientX, e.clientY, false);
  if (i == null) return;
  const last = path[path.length - 1];
  if (i === last) return;
  if (path.length > 1 && i === path[path.length - 2]) { path.pop(); drag.moved = true; drawPath(); return; }
  if (!path.includes(i) && E.adjacent(last, i, S.cfg.size)) { path.push(i); drag.moved = true; drawPath(); }
});
function pointerEnd(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if ((d.moved || d.submitOnUp) && path.length > 1) { const w = E.wordOf(S.grid, path); path = []; drawPath(); tryWord(w); }
}
$('grid').addEventListener('pointerup', pointerEnd);
$('grid').addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { drag = null; clearPick(); } });
// A keyboard works too: type the word, Enter to send it.
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
    if (e.key === 'Enter') { const f = t.dataset?.f; if (f === 'code') act('join'); else if (f === 'pin') act('signIn', '0'); }
    return;
  }
  if (!canPlay() || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[a-z]$/i.test(e.key)) { typed = (typed + e.key.toLowerCase()).slice(0, 20); path = E.findPath(S.grid, S.cfg.size, typed) || []; drawPath(); e.preventDefault(); }
  else if (e.key === 'Backspace') { typed = typed.slice(0, -1); path = typed ? E.findPath(S.grid, S.cfg.size, typed) || [] : []; drawPath(); e.preventDefault(); }
  else if (e.key === 'Escape') clearPick();
  else if (e.key === 'Enter') { const w = typed || (path.length > 1 ? E.wordOf(S.grid, path) : ''); clearPick(); tryWord(w); e.preventDefault(); }
});

/* ───────── on this device: against computers ───────── */
function startLocal() {
  const people = [{ name: myName() || 'You', kind: 'human' }, ...bots.map((b, i) => ({ name: BOT_NAMES[i], kind: 'bot', level: b.level }))];
  const c = { ...cfg };
  try { S = E.newGame({ players: people, cfg: c }); } catch (e) { toast(e.message); return; }
  S.players[0].userId = account.user?.id || null;
  S.local = true;
  lastReport = ''; ui = null;
  saveCfg(c);
  beginRound();
}
function resumeLocal() {
  const x = savedLocal(); if (!x) return;
  S = x; pending = [];
  // Picking up a game in the middle of a round: it waits, paused, until you're ready.
  if (S.phase === 'play' && S.paused == null) pauseLocal(true);
  ui = null; loadDict(S.cfg.words).catch(() => {}); pump();
}
// ☰, ❓ or leaving the page during a game on this device stops the clock.
function pauseLocal(force) {
  if (!isLocal() || S.duel || S.phase !== 'play' || S.paused != null) return;
  const now = Date.now();
  S.paused = { left: Math.max(force ? 15000 : 0, S.endsAt - now), go: Math.max(0, S.goAt - now), at: now };
  clearPick(); save();
}
function resumeClock() {
  if (!S || S.paused == null) return;
  const now = Date.now(), p = S.paused;
  const oldEnd = S.endsAt;
  const total = S.endsAt - S.goAt;
  S.goAt = p.go > 0 ? now + p.go : now - (total - p.left);
  S.endsAt = p.go > 0 ? S.goAt + total : now + p.left;
  const shift = S.endsAt - oldEnd; // the computers wait too
  if (S.plan) for (const k of Object.keys(S.plan)) for (const x of S.plan[k]) x.at += shift;
  delete S.paused;
  lastTick = -1;
  pump();
}
/* ───────── 📬 challenges (duel.js) ───────── */
const signInFor = (why) => { ui = 'menu'; form.showSignIn = true; form.signName = form.signName || form.name; NET.msg = why; render(); $('modal').querySelector('[data-f="signName"]')?.scrollIntoView({ block: 'center' }); };
const duels = new Duels({
  sb, me: () => account.user?.id || null, name: () => account.user?.name || 'A friend', signIn: signInFor,
  inMenu: () => ui === 'menu' && !S && !online(), changed: () => render(),
  // a round, or a finished challenge's words, gives way to the challenge's own screens
  show: (on) => { if (S?.duel) { S = null; pending = []; showWord = null; clearPick(); } ui = on ? 'duel' : 'menu'; render(); },
  cfg: () => cfg, settings: (c) => settingsHTML(c, true, true), summary: (c) => settingsHTML(c, false, (c.rounds || 1) === 1).replace('The host’s settings', 'This challenge'),
  grids: async (c) => { const [list, common] = await Promise.all([loadDict(c.words), loadDict('common')]); return Array.from({ length: c.rounds }, () => E.makeGrid(c.size, common || list, { seed: E.newId(), minLen: c.minLen })); },
  ready: (c) => loadDict(c.words),
  play: ({ row, k, n, words, goAt, endsAt }) => {
    const st = row.state, them = row.players[1 - k];
    S = E.newGame({ players: [{ name: myName() || 'You' }, { name: them.name }], cfg: { ...st.cfg, rounds: st.grids.length }, id: `duel-${row.id}` });
    S.players[0].userId = account.user.id; Object.assign(S.players[1], { userId: them.id, away: true });
    Object.assign(S, { local: true, duel: { them: them.name, theirs: st.c?.[1 - k] || 0 }, round: n + 1, grid: st.grids[n].slice(), found: [words, []], done: [false, false], goAt, endsAt });
    pending = []; showWord = null; clearPick(); lastTick = -1; ui = null; pump();
  },
  review: (row, k, n) => {
    S = Object.assign(E.replay(row.state, row.players.map((p) => p.name), k)[n], { local: true, phase: 'reveal', duel: { row: row.id, n, k, all: row } });
    const mine = row.players[k], them = row.players[1 - k]; S.players[0].userId = mine.id; S.players[1].userId = them.id;
    S.id = `see-${row.id}`; showWord = null; pending = []; ui = null; render(); $('modal').scrollTop = 0;
  },
});
function endDuelRound() { const w = [...S.found[0]]; clearPick(); S = null; pending = []; ui = 'duel'; duels.finish(w); }

function endLocal() { localStorage.removeItem(LOCAL_KEY); S = null; pending = []; ui = 'menu'; render(); }


/* ───────── 🎓 learn to play ─────────
   One short round on a ready-made grid against Robo, with a coach (pinochle/js/coach.js) saying what to do:
   drag across touching letters to make CAT, then find more words, then see the scores (and why a word Robo
   found too gets crossed out). Nothing is saved, reported or counted. */
let lesson = null;   // { intro }
const coach = new window.JGCoach({ name: GAME_LABEL, avoid: '#grid', onExit: () => endLesson() });
const LGRID = ['c', 'a', 't', 's', 'h', 'o', 'p', 'e', 'd', 'o', 'g', 'r', 'm', 'u', 'n', 'e'];
const LINTRO = [
  { title: '🔠 Welcome to Word Shake!', body: '<p>Find words in a grid of letters before time runs out!</p><p>Slide your finger from letter to letter. Each letter must <b>touch</b> the one before it (side to side, up and down, or corner to corner).</p>' },
  { title: '⭐ How to score', body: '<p>Words need <b>3 or more</b> letters. Longer words score more points.</p><p>But watch out: if someone else finds the <b>same word</b>, it’s ❌ crossed out for both of you! Find words nobody else finds.</p><p>Let’s try it against <b>Robo</b> 🤖.</p>' },
];
async function startLesson() {
  if (online()) return;
  const people = [{ name: myName() || 'You', kind: 'human' }, { name: 'Robo', kind: 'bot', level: 'easy' }];
  S = E.newGame({ players: people, cfg: { ...E.DEFAULT_CFG, size: 4, time: 120, rounds: 1, minLen: 3, words: 'everyday' } });
  S.local = true;
  lesson = { intro: 0 };
  lastReport = ''; ui = null;
  try {
    const [list, common] = await Promise.all([loadDict(S.cfg.words), loadDict('common')]);
    if (!lesson) return;
    E.startRound(S, { list, common });
  } catch (e) { toast(e.message || String(e)); endLesson(); return; }
  S.grid = LGRID.slice();
  S.plan = { 1: [{ w: 'cat', at: S.goAt + 8000 }, { w: 'dog', at: S.goAt + 20000 }] };   // Robo also finds CAT, so it gets crossed out
  S.paused = { left: S.endsAt - S.goAt, go: 1500, at: Date.now() };   // the clock waits for the tips
  pending = []; showWord = null;
  pump();
}
function endLesson(then = 'menu') {
  if (!lesson) return;
  lesson = null; coach.close();
  S = null; pending = []; clearPick(); ui = then;
  render();
}
function lessonTip() {
  const i = lesson.intro;
  if (i < LINTRO.length) return { ...LINTRO[i], step: `${i + 1}/${LINTRO.length}`, next: () => { lesson.intro++; if (lesson.intro >= LINTRO.length) resumeClock(); else render(); }, back: i ? () => { lesson.intro--; render(); } : null };
  if (!S || !S.grid.length) return { title: '🎲 Shaking the letters…', body: '' };
  if (ui) return { title: '⏸️ Paused', body: '<p>The clock is stopped. Tap <b>▶️ Back to the game</b> to keep going.</p>' };
  const mine = S.found[0] || [];
  if (S.phase === 'play') {
    if (S.paused != null) return { title: '⏸️ Paused', body: '<p>Tap ▶️ to start the clock again.</p>' };
    if (Date.now() < S.goAt) return { title: '🎲 Get ready…', body: '<p>The clock is about to start!</p>' };
    if (!mine.includes('cat')) return { title: '🐱 Find CAT', point: '#grid', body: '<p>Put your finger on <b>C</b> (top left), slide to <b>A</b>, then to <b>T</b>, and let go.</p><p>⌨️ On a keyboard you can also type it and press Enter.</p>' };
    if (mine.length < 3) return { title: '🔍 Find more words!', point: '#grid', body: `<p>Great! Now find ${mine.length < 2 ? '2 more' : '1 more'}. Try <b>HOP</b>, <b>TOP</b> or <b>DOG</b>… or any word you can see!</p><p>Remember: Robo might find the same ones.</p>` };
    return { title: '🏁 Nice finding!', point: '[data-a="done"]', body: '<p>Keep finding words, or tap <b>🏁 I’m done</b> to see the scores.</p>' };
  }
  return {
    title: '🎉 That’s Word Shake!', where: 'top',
    body: `<p>Look at the scores. ${mine.includes('cat') ? '<b>CAT</b> is ❌ crossed out because Robo found it too! ' : ''}Words only <b>you</b> found keep their points.</p><p>A real game has more rounds and a new grid each time. Play 🤖 vs computers or 🌐 online with friends!</p>`,
    buttons: [['▶️ Play for real', () => { endLesson('setup'); }], ['🔁 Practice again', () => { endLesson(null); startLesson(); }]],
  };
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, cfg }: the host left, so this device opens the same room again (🔁 rematch.js).
async function hostGame(resume, takeOver, handoff) {   // handoff = { tries, sure }: ⭐ backup.js
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  const fixed = resume ? resume.online.code : takeOver?.code;
  NET.busy = true; NET.msg = fixed ? `Re-opening room ${fixed}…` : 'Making a room…'; render();
  try {
    let peer = null, code = fixed || '';
    for (let i = 0; i < (handoff ? handoff.tries : takeOver ? takeOver.tries || 15 : resume ? 8 : 4) && !peer; i++) {
      if (!fixed) code = randomCode();
      try { peer = await createPeer(hostPeerId(code), handoff); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (fixed && !handoff) await new Promise((r) => setTimeout(r, 3000)); // the old page may still hold the code
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    leaveOnline(true);
    S = null;
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, seat: 0, skew: 0 });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, peerId: null });
      });
      loadDict(S.cfg.words).catch(() => {});
    } else {
      NET.cfg = { ...(takeOver?.cfg || cfg) };
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    if (takeOver) leaveOnline();
    NET.msg = e.message || String(e);
    if (resume && !handoff) setURL({});
  } finally { NET.busy = false; render(); }
}
function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  if (!S) {
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (L.length >= MAX_PLAYERS) return { error: `This room is full (${MAX_PLAYERS} players).` };
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    return { seat: i };
  }
  const k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  Object.assign(S.players[k], { name, userId: userId || S.players[k].userId, away: false, out: false, peerId: conn.peer, cam: false, mic: false });
  return { seat: k };
}
function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
    return;
  }
  if (!S) return;
  const err = handle(seat, msg);
  if (err) NET.net.sendConn(conn, { t: 'error', error: err });
}
function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  pump();
}

// Host tools: the 👥 players panel (take out someone who is stuck) and the countdown pill on the scores.
const tools = new HostTools({
  before: $('helpBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The game won’t wait for them anymore. Their points are kept.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (!isHost()) return [];
  if (!S) return (NET.lobby || []).map((x, k) => [x, k]).filter(([x]) => !x.host).map(([x, k]) => ({ seat: k, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
  return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== HS() && p.kind === 'human').map(([p, k]) => ({
    seat: k, name: p.name, avatar: pAvatar(p), canKick: !p.out,
    status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
      : S.phase === 'play' ? (S.done[k] ? '✅ done' : `🔎 finding words (${S.found[k]?.length ?? S.counts?.[k] ?? 0})`) : '🙂 here',
  }));
}
function kick(k) {
  if (!isHost() || k < 0 || k === HS()) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const L = NET.lobby; if (!L?.[k]) return;
    NET.net.kick(k, bye('room'));
    L.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('game'));
  Object.assign(p, { out: true, away: false, peerId: null, cam: false, mic: false });
  toast(`${p.name} is out of the game.`);
  pump();
}
function renderHostTools() {
  tools.show(isHost() && !!(S || NET.lobby));
  tools.refresh();
  tools.clock(S && S.phase === 'reveal' && until ? until : 0, 'Next round in', true);
}

async function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name, kind: 'human' })), cfg: c }); } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code, hostSeat: 0 };
  S.timers = { next: c.nextTime || 0 }; timerKey = '';
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null; lastReport = '';
  beginRound();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  NET.seat = 0;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}
// What each device gets: no join tokens, no computer plans, and nobody else's words until time's up.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  delete v.plan; delete v.seed;
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : 0;
  delete v.deadline;
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'play') {
    v.counts = S.found.map((l) => l.length);
    v.found = v.found.map((l, k) => (k === seat ? l : []));
  }
  return v;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg }, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}
// 👀 What a watcher gets: viewFor(-1) is nobody's seat, so every player's words stay hidden (only the counts)
// until time's up, like any other player's view.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic })), cfg: { ...NET.cfg }, code: NET.code };
  return null;
}

/* ───────── online: joining someone's room ───────── */
async function joinGame(code, watch = false) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!myName()) { NET.msg = 'Type your name first.'; render(); return; }
  if (!/^[A-Z0-9]{5}$/.test(code)) { NET.msg = 'The room code has 5 letters and numbers.'; render(); return; }
  NET.busy = true; NET.msg = `Joining ${code}…`; render();
  let peer = null;
  try {
    peer = await createPeer();
    const client = new NetClient(peer, code, {
      name: myName(), token: myToken, userId: account.user?.id || null, watch,
      onMessage: clientOnMessage,
      onClose: () => { if (NET.mode === 'client' && NET.net === client) { if (again.hostGone()) return; NET.lost = true; retries = 0; autoReconnect(); render(); } },
    });
    // 👀 the watcher list, and the host giving a watcher a seat (they join again as a player)
    watchClient(client, { onChange: render, onSeat: () => joinGame(code) });
    await client.connect();
    if (isLocal()) { pauseLocal(); save(); S = null; } // a game against computers stays saved
    leaveOnline(true);
    Object.assign(NET, { mode: 'client', code, peer, net: client, msg: '', lost: false, seat: watch ? -1 : 0, watching: watch });
    setupMedia(peer);
    setURL(watch ? { watch: code } : { join: code });
    ui = null;
  } catch (e) {
    try { peer?.destroy(); } catch (x) { /* */ }
    NET.msg = e.message || String(e);
  } finally { NET.busy = false; render(); }
}
let retryTimer = 0, retries = 0;
function autoReconnect() {
  clearTimeout(retryTimer);
  if (!NET.lost || retries >= 40) return;
  retryTimer = setTimeout(async () => {
    if (!NET.lost) return;
    retries++;
    if (await backup.takeOver()) return;   // ⭐ the host is gone and I'm the backup
    await joinGame(NET.code, NET.watching);
    if (NET.lost) autoReconnect(); else retries = 0;
  }, backup.wait());
}
function clientOnMessage(msg) {
  if (backup.fromHost(msg)) return;
  if (reacts.fromHost(msg) || again.fromHost(msg)) return;
  switch (msg.t) {
    case 'welcome': NET.seat = msg.seat; break;
    case 'state': {
      const newRound = !S || S.id !== msg.S.id || S.round !== msg.S.round;
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S;
      if (newRound) { pending = []; showWord = null; clearPick(); }
      const have = S.found[NET.seat] || [];
      pending = pending.filter((w) => !have.includes(w));
      until = S.timeLeft ? Date.now() + S.timeLeft : 0;
      if (msg.now) NET.skew = Date.now() - msg.now;
      loadDict(S.cfg.words).catch(() => {});
      render(); sounds(); maybeReport();
      break;
    }
    case 'bad':
      pending = pending.filter((w) => w !== msg.w);
      if (WHY[msg.why]) toast(`${up(msg.w)}: ${WHY[msg.why]()}`);
      renderMine(); renderPlayers();
      break;
    case 'lobby':
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null;
      loadDict(msg.cfg.words).catch(() => {});
      render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; render(); }
      break;
  }
}
function leaveOnline(quiet) {
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, skew: 0, watch: null, watching: quiet ? NET.watching : false });
  until = 0; timerKey = '';
  if (quiet) return;
  form.code = '';
  if (was === 'host') localStorage.removeItem(ONLINE_KEY);
  setURL({});
  S = null; pending = []; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Letter Lists) ───────── */
let mediaWant = null;
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
function mediaPeople() {
  if (S) return S.players.map((p, k) => ({ k, peerId: !p.away ? p.peerId : null, cam: p.cam, mic: p.mic }));
  return (NET.lobby || []).map((x, k) => ({ k, peerId: x.peerId, cam: x.cam, mic: x.mic }));
}
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (isHost()) { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.cam = cam; x.mic = mic; } pump(); }
  render();
}
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
// Puts each person's camera picture where their avatar is (data-vid="<seat>") and plays everyone's sound.
const vids = new Map();
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = NET.seat;
  for (const x of people) {
    const isMe = x.k === me;
    const stream = isMe ? (m.cam ? m.local : null) : (x.cam && x.peerId ? m.remote.get(x.peerId) : null);
    const spot = stream && stream.getVideoTracks().length ? document.querySelector(`[data-vid="${x.k}"]`) : null;
    let v = vids.get(x.k);
    if (!spot) { if (v) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(x.k); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.k, v); }
    v.classList.toggle('mirror', isMe);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) { v.parentElement?.classList.remove('has-video'); spot.append(v); spot.classList.add('has-video'); }
    v.play().catch(() => {});
  }
  for (const [k, v] of vids) if (!people.some((x) => x.k === k)) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(k); }
  const box = $('audio');
  const want = new Map(m ? [...m.remote].filter(([id, st]) => st.getAudioTracks().length && people.some((x) => x.peerId === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  const show = online() && !!m;
  $('micBtn').style.display = show ? '' : 'none';
  $('camBtn').style.display = show ? '' : 'none';
  $('micBtn').textContent = m?.mic ? '🎤' : '🔇';
  $('camBtn').textContent = m?.cam ? '📷' : '🚫';
  $('micBtn').classList.toggle('on', !!m?.mic);
  $('camBtn').classList.toggle('on', !!m?.cam);
  watchMedia(m);
}
const mediaTags = (x) => (x?.mic ? ' 🎤' : '') + (x?.cam ? ' 📷' : '');

function setURL(params) {
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); } // a test PeerJS server stays in use
  history.replaceState(null, '', u);
}
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

/* ───────── sounds ───────── */
let lastPhase = '', lastTick = -1;
function beep(freqs, len = 0.25, vol = 0.08, gap = 0.12) {
  try {
    const ac = beep.ac || (beep.ac = new (window.AudioContext || window.webkitAudioContext)());
    freqs.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * gap;
      o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
    });
  } catch (e) { /* no sound */ }
}
function sounds() {
  const key = S ? `${S.round}.${S.phase}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key;
  if (first || !S) return;
  if (S.phase === 'reveal' || S.phase === 'over') beep([523, 659, 784]);
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (lesson) return;
  if (!S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, online: !S.local, size: S.cfg.size, seconds: S.cfg.time, rounds: S.round, minLen: S.cfg.minLen, words: S.cfg.words, cancel: S.cfg.cancel, same: E.sameOf(S.cfg), startedAt: S.startedAt,
    players: S.players.map((p, k) => ({
      userId: p.kind === 'bot' ? null : p.userId || null, name: p.name, isBot: p.kind === 'bot', level: p.kind === 'bot' ? p.level : null,
      score: S.scores[k], words: p.stats.words, unique: p.stats.unique, longest: p.stats.longest, best: p.stats.best,
    })),
  };
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...done, S.id].slice(-50))); } catch (e) { /* */ }
  sendReport(g);
}
async function rpc(fn, args) {
  if (!sb) throw new Error('Stats need the James Games account system, which didn’t load. Check your internet.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data;
}
function statsError(e) {
  const m = e?.message || String(e);
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: word-shake/supabase/word_shake.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('word_shake_report_game', { g }); lastReport = 'sent'; }
  catch (e) {
    const msg = statsError(e);
    if (!permanent(msg)) {
      const pend = (loadJSON(PENDING_KEY) || []).filter((x) => x.id !== g.id);
      try { localStorage.setItem(PENDING_KEY, JSON.stringify([...pend, g].slice(-20))); } catch (x) { /* */ }
    }
    lastReport = 'later';
  }
  render();
}
async function flushPending() {
  if (!account.user || !sb) return;
  const pend = loadJSON(PENDING_KEY) || [];
  if (!pend.length) return;
  const keep = [];
  for (const g of pend) {
    if (!g.players.some((p) => p.userId === account.user.id)) { keep.push(g); continue; }
    try { await rpc('word_shake_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('word_shake_stats', { p: userId }) : null, rpc('word_shake_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const backBtn = '<button class="btn gray" data-a="back">↩️ Back</button>';
function statsHTML() {
  const v = statsView || {};
  let h = '<h2>📊 Stats</h2>';
  if (v.loading) return h + `<p class="soft">Loading…</p><div class="row">${backBtn}</div>`;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p><div class="row">${backBtn}</div>`;
  const d = v.d;
  if (d) {
    const s = d.summary, me = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${me ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.onlineWins} / ${s.onlineGames}</b><span>🌐 online games won</span></div>
        <div class="stat"><b>${s.words}</b><span>📝 words found</span></div>
        <div class="stat"><b>${s.unique}</b><span>✨ words only you found</span></div>
        <div class="stat"><b>${s.longest} ${s.longestWord ? `<small>${esc(up(s.longestWord))}</small>` : ''}</b><span>📏 longest word (letters)</span></div>
        <div class="stat"><b>${s.bestScore}</b><span>🏅 best game score</span></div>
        <div class="stat"><b>${s.bestRound}</b><span>🚀 best round</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.online ? '🌐' : '🤖'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => (p.bot ? '🤖 ' : '') + esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Only-you words</th><th>Best game</th></tr>'
    + ((v.lb || []).map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.unique}</td><td>${p.bestScore}</td></tr>`).join('') || '<tr><td colspan="5" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !lesson && !(S?.duel && S.phase !== 'play')) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', S?.duel ? 'duel' : NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page (not for 👀 watchers)
  renderTop();
  renderMain();
  renderModal();
  renderMedia();
  renderHostTools();
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (isHost() && !lesson && S?.phase === 'over') logGameLength('word-shake', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt);
  if (lesson) coach.show(lessonTip()); else coach.close();
}
function renderTop() {
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (S) {
    if (S.phase === 'play') {
      if (starting) t = '🎲 Shaking…';
      else if (S.paused != null) t = '⏸️ Paused';
      else if (shaking()) t = '🎲 Shaking the letters…';
      else if (timeLeft() <= 0) t = '⏰ Time’s up!';
      else if (S.duel) t = `📬 Challenge with ${esc(S.duel.them)}`;
      else if (watching()) t = '👀 Watching';
      else if (iAmDone()) {
        const wait = S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !S.done[k] && !S.players[k].away && !S.players[k].out && k !== mySeat());
        t = wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '✅ Done!';
      } else t = '🔎 Find words! Swipe letters that touch';
    } else if (S.phase === 'reveal') t = `⭐ Round ${S.round} scores`;
    else t = `🏆 ${esc(S.winners.map(nameOf).join(' & '))} win${S.winners.length === 1 && S.winners[0] !== mySeat() ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}
function renderMain() {
  const show = !!S && !(S.phase === 'play' && S.round === 0);
  $('main').style.display = show ? '' : 'none';
  if (!show) return;
  renderBar(); renderGrid(); renderPlayers(); renderWordBox(); renderActs(); renderMine();
}
function renderBar() {
  $('bar').innerHTML = `<div class="clock" id="clock"><div class="t"><span id="tleft">${S.phase === 'play' ? fmt(timeLeft()) : '⏰'}</span><small>Round ${S.round} of ${S.cfg.rounds} · ${S.cfg.size}×${S.cfg.size}</small></div><div class="tbar"><i id="tbar"></i></div></div>`;
  barKey = clockKey();
  updateClock();
}
const clockKey = () => (S ? `${S.id}|${S.round}|${S.phase}|${shaking()}|${iAmDone()}|${timeLeft() > 0}|${S.paused != null}|${starting}` : '');
// Every quarter second: the clock, the shaking letters, and the ticks near the end.
let barKey = '', wasShaking = false;
function updateClock() {
  if (!S) return;
  if (clockKey() !== barKey) { renderTop(); renderMain(); return; }
  const p = S.phase === 'play', left = timeLeft(), total = S.endsAt - S.goAt;
  const sh = p && shaking();
  if (wasShaking && !sh && p) { document.querySelectorAll('#grid .sq').forEach((el) => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }); beep([523, 784], 0.3); }
  wasShaking = sh;
  const tb = $('tbar'); if (!tb) return;
  if (!p) { tb.style.width = '0%'; return; }
  $('tleft').textContent = sh ? fmt(total) : fmt(left);
  tb.style.width = `${sh ? 100 : Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', !sh && left < 10000);
  const sec = Math.ceil(left / 1000);
  if (!sh && S.paused == null && sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { beep([220, 196], 0.35, 0.1, 0.2); clearPick(); }
    lastTick = sec;
  }
}

// The grid: drawn again only when the round changes, so a finger on it isn't interrupted.
let gridKey = '';
function renderGrid() {
  const g = $('grid'), n = S.cfg.size;
  const sh = S.phase === 'play' && (shaking() || starting);
  const key = `${S.id}|${S.round}|${sh}|${S.grid.join('')}`;
  sizeGrid();
  g.classList.toggle('wait', S.paused != null || (S.phase === 'play' && iAmDone()));
  if (key === gridKey) { drawPath(); return; }
  gridKey = key;
  g.style.setProperty('--n', n);
  g.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  const letters = 'abcdefghilmnoprstuw';
  g.innerHTML = S.grid.map((l, i) => {
    const shown = sh ? letters[(i * 7 + S.round) % letters.length] : l;
    return `<div class="sq ${shown === 'qu' ? 'qu' : ''} ${sh ? 'shake' : ''}" data-i="${i}">${sh ? '?' : sqText(shown)}</div>`;
  }).join('') + `<svg viewBox="0 0 ${n} ${n}"><polyline id="line" points="" stroke-width="${0.16}"/></svg>`;
  drawPath();
}
function sizeGrid() {
  const wrap = $('gridWrap'), g = $('grid');
  if (!S) return;
  const portrait = getComputedStyle($('main')).flexDirection === 'column';
  const w = wrap.clientWidth || 300;
  const side = Math.floor(portrait ? Math.min(w, innerHeight * 0.5, 620) : Math.min(w, wrap.clientHeight || w, 760));
  g.style.setProperty('--side', `${Math.max(200, side)}px`);
  g.style.setProperty('--gap', `${Math.round(Math.max(200, side) / S.cfg.size * 0.12)}px`);
}
function drawPath() {
  if (!S) return;
  const n = S.cfg.size;
  const lit = S.phase === 'play' ? path : (showWord ? E.findPath(S.grid, n, showWord.w) || [] : []);
  document.querySelectorAll('#grid .sq').forEach((el) => {
    const i = +el.dataset.i;
    el.classList.toggle('on', S.phase === 'play' && path.includes(i));
    el.classList.toggle('first', S.phase === 'play' && path[0] === i);
    el.classList.toggle('show', S.phase !== 'play' && lit.includes(i));
  });
  const line = $('line');
  if (line) line.setAttribute('points', lit.map((i) => `${(i % n) + 0.5},${Math.floor(i / n) + 0.5}`).join(' '));
  if (S.phase === 'play') renderWordBox();
}
function renderWordBox() {
  const box = $('wordBox');
  if (!S) return;
  let cls = '', h = '';
  if (S.phase !== 'play') h = '<span class="hint">⏰ Time’s up!</span>';
  else if (path.length || typed) {
    const w = typed && !path.length ? typed : E.wordOf(S.grid, path);
    h = esc(up(w));
    if (typed && !path.length) { cls = 'bad'; h += ' <small>🧩 not on the grid</small>'; }
  } else if (flash) { cls = flash.cls; h = flash.html; }
  else if (shaking() || starting) h = '<span class="hint">🎲 Get ready…</span>';
  else if (watching()) h = '<span class="hint">👀 You’re watching. Try to spot words too!</span>';
  else if (iAmDone()) h = '<span class="hint">✅ You’re done. Waiting for the others…</span>';
  else if (canPlay()) h = '<span class="hint">👆 Swipe letters that touch, or tap them one by one</span>';
  box.className = cls;
  box.innerHTML = h;
}
function renderActs() {
  const me = mySeat();
  let h = '';
  if (S.phase === 'play' && me != null) {
    const live = !shaking() && !starting && S.paused == null && timeLeft() > 0;
    if (live && !iAmDone()) h += '<button class="btn gray small" data-a="clear">✖ Clear</button><button class="btn go small" data-a="enter">✅ Enter</button><button class="btn gray small" data-a="done">🏁 I’m done</button>';
    else if (live && iAmDone()) h += '<button class="btn gray small" data-a="undone">🔎 Keep looking</button>';
    if (live && isHost()) h += '<button class="btn gray small" data-a="more">➕ Time</button><button class="btn gray small" data-a="endNow">⏹️ End round</button>';
    if (isLocal() && S.paused != null) h += '<button class="btn go" data-a="resume">▶️ Keep playing</button>';
  }
  $('acts').innerHTML = h;
}
function renderPlayers() {
  if (!S) { $('players').innerHTML = ''; return; }
  wantAvatars(S.players.map((p) => p.userId));
  if (S.duel) { $('players').innerHTML = ''; return; }   // 📬 the top bar says who it's with, and their words are secret
  const me = mySeat();
  const count = (k) => (k === me ? myWords().length : S.counts ? S.counts[k] : S.found[k].length);
  $('players').innerHTML = S.players.map((p, k) => {
    let st = '';
    if (p.out) st = '🚫';
    else if (p.away) st = '💤';
    else if (S.phase === 'play') st = (S.done[k] ? '✅ ' : '📝 ') + count(k);
    return `<div class="pl ${k === me ? 'me' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${S.scores[k]}</span></div>`;
  }).join('');
}
function renderMine() {
  if (!S) return;
  if (watching()) { // 👀 a watcher has no words of their own; everyone's words show when time's up
    $('mineHead').textContent = '👀 Watching';
    $('mineSub').textContent = '';
    $('mine').innerHTML = `<span class="soft">${S.phase === 'play' ? 'You’ll see everyone’s words when time’s up.' : 'Everyone’s words are on the scores.'}</span>`;
    return;
  }
  const list = myWords();
  $('mineHead').textContent = `📝 My words: ${list.length}`;
  const sum = list.reduce((s, w) => s + E.points(w), 0), same = sameNow();
  $('mineSub').textContent = !list.length ? '' : same === 'double' ? `${sum} points, ${sum * 2} if nobody else finds them` : same === 'both' ? `${sum} points` : `${sum} points if nobody else finds them`;
  $('mine').innerHTML = list.slice().reverse().map((w) => `<span class="wd ${w === lastNew ? 'new' : ''}">${esc(up(w))}<small>+${E.points(w)}</small></span>`).join('')
    || `<span class="soft">${S.phase === 'play' ? 'Words you find go here.' : 'No words this round.'}</span>`;
  lastNew = '';
}
addEventListener('resize', () => { if (S) { sizeGrid(); } renderModal(); });

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '', wide = false;
  if (ui === 'stats') h = statsHTML();
  else if (ui === 'duel') h = duels.html();
  else if (ui === 'duelDone') h = '<h2>🏁 Finish this round?</h2><p>You can’t come back to these letters. The clock is still running!</p><div class="row"><button class="btn go" data-a="close">🔎 Keep looking</button><button class="btn gray" data-a="duelDone">🏁 I’m done</button></div>';
  else if (ui === 'duelLeave') h = `${gameNameTag(GAME_LABEL)}<h2>Leave the round?</h2><p>Your words are saved, but the clock <b>keeps going</b>.</p><div class="row"><button class="btn go" data-a="close">▶️ Keep playing</button><button class="btn gray" data-a="duelLeave">☰ Leave</button></div>`;
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'setup') h = setupHTML();
  else if (ui === 'confirmLeave') h = `${gameNameTag(GAME_LABEL)}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p><div class="row"><button class="btn gray" data-a="close">↩️ Stay</button><button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmNew') h = '<h2>Start a new game?</h2><p>The game you are playing now will end.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="newGame">🆕 New game</button></div>';
  else if (ui === 'confirmEnd') h = '<h2>End this game?</h2><p>It won’t count, and you can’t pick it up again.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="endLocal">🗑️ End it</button></div>';
  else if (ui !== 'menu' && NET.lost && (again.lostHTML(esc) || backup.lostHTML())) h = again.lostHTML(esc) || backup.lostHTML();   // 🔁 the host left: the next host is opening the room
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (!S && NET.lobby) h = lobbyHTML();
  else if (NET.lost) h = '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (S && S.phase === 'play' && S.paused != null) h = `<h2>⏸️ Paused</h2><p>Round ${S.round} · ${fmt(S.paused.left)} left</p><div class="row"><button class="btn go" data-a="resume">▶️ Keep playing</button></div>`;
  else if (S && S.phase === 'play' && S.round === 0) h = '<h2>🎲 Shaking the letters…</h2><p class="soft">Getting the word list ready.</p>';
  else if (S && S.phase !== 'play') { h = resultsHTML(); wide = true; }
  const m = $('modal');
  const screen = wide ? `res${S?.id}${S?.round}${S?.phase}` : ui || '';
  const keepScroll = m.dataset.screen === screen ? m.scrollTop : 0;
  // Don't redraw a screen with a text box someone is typing in.
  const focused = document.activeElement;
  if (focused && m.contains(focused) && focused.dataset.f && m.innerHTML.length && ui && ui === m.dataset.screen) {
    const f = focused.dataset.f;
    m.innerHTML = h;
    const box = m.querySelector(`[data-f="${f}"]`);
    if (box) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) { /* */ } }
  } else m.innerHTML = h;
  m.dataset.screen = screen;
  m.scrollTop = keepScroll;
  m.classList.toggle('wide', wide);
  $('overlay').classList.toggle('show', !!h);
  renderDef(wide && showWord ? showWord.w : null);
}

/* ───────── 📖 what a word means ─────────
   defs/<first two letters>.json, fetched only when someone taps a word (built by tools/build_defs.py). */
const defFiles = new Map();
let defWord = null;
function defFile(k) {
  if (!defFiles.has(k)) defFiles.set(k, fetch(`./defs/${k}.json`).then((r) => {
    if (r.status === 404) return {};
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).catch((e) => { defFiles.delete(k); throw e; }));
  return defFiles.get(k);
}
// An entry is lines of "kind: meaning"; a last line ">cat" says the word is a form of CAT.
async function defHTML(w, depth = 0) {
  const all = await defFile(w.slice(0, 2));
  let out = '';
  for (const line of Object.hasOwn(all, w) ? all[w].split('\n') : []) {
    if (line[0] === '>') {
      const base = line.slice(1), more = depth < 2 ? await defHTML(base, depth + 1) : '';
      if (more) out += `<p class="from">↪️ A form of <b>${esc(up(base))}</b></p>${more}`;
    } else {
      const i = line.indexOf(': ');
      out += i > 0 && i < 16 ? `<p><i>${esc(line.slice(0, i))}</i> ${esc(line.slice(i + 2))}</p>` : `<p>${esc(line)}</p>`;
    }
  }
  return out;
}
function renderDef(w) {
  const box = $('defbox'), m = $('modal');
  const room = () => { m.style.paddingBottom = box.hidden ? '' : `${box.offsetHeight + 20}px`; };
  if (w === defWord) { room(); return; }
  defWord = w;
  box.hidden = !w;
  if (!w) { room(); return; }
  const show = (body) => {
    if (defWord !== w) return;   // another word was tapped while this one loaded
    box.innerHTML = `<div class="dh"><b>📖 ${esc(up(w))}</b><button class="btn gray small" data-a="unsee" aria-label="Close">✖</button></div><div class="db">${body}</div>`;
    box.querySelector('.db').scrollTop = 0;
    room();
  };
  show('<p class="soft">Looking it up…</p>');
  defHTML(w).then((h) => show(h || '<p class="soft">No definition for this one yet.</p>'),
    () => { show('<p class="soft">Couldn’t look it up. Check the internet and tap the word again.</p>'); });
}

// The round's scores: everyone's words, crossed out when someone else found them too.
function miniGrid() {
  const n = S.cfg.size, lit = showWord ? E.findPath(S.grid, n, showWord.w) || [] : [];
  return `<div class="mini" style="--n:${n};grid-template-columns:repeat(${n},1fr)">${S.grid.map((l, i) => `<div class="sq ${l === 'qu' ? 'qu' : ''} ${lit.includes(i) ? 'show' : ''}">${sqText(l)}</div>`).join('')}</div>`;
}
function resultsHTML() {
  const L = S.last, final = S.phase === 'over';
  if (!L) return '';
  const me = mySeat(), pl = E.places(S);
  const pillRoom = online() && until && S.phase === 'reveal' ? '<div style="height:44px"></div>' : '';
  const sel = (w, k) => (showWord && showWord.w === w && showWord.k === k ? 'sel' : '');
  let h = pillRoom + `<h2>${final ? '🏆 Game over!' : `⭐ Round ${S.round} of ${S.cfg.rounds}`}</h2>`;
  h += `<div class="rtop">${miniGrid()}<div style="flex:1;min-width:240px">
    <p style="margin-top:0">${{
      cross: '✨ <b>Green</b> words: only that player found them, so they score.<br>👯 <s>Crossed out</s>: someone else found it too, so nobody scores it.',
      both: '✨ <b>Green</b> words: only that player found them.<br>👯 <b>Blue</b> words: someone else found it too. Both still score.',
      double: '✨ <b>Green</b> words: only that player found them, so they score <b>double</b> (×2)!<br>👯 <b>Blue</b> words: someone else found it too, so they score the normal points.',
    }[sameNow()]}</p>
    <p class="soft" style="font-size:15px">👆 Tap a word to see what it means and where it was on the grid. 3 letters = 1 point, 4 = 2, 5 = 3…</p>
  </div></div>`;
  const order = S.players.map((_, k) => k).sort((a, b) => L.roundPts[b] - L.roundPts[a] || a - b);
  h += '<div class="cols">' + order.map((k) => {
    const p = S.players[k], list = L.words[k];
    const chips = list.map((x) => {
      const others = x.by.map((j) => nameOf(j)).join(', ');
      if (x.by.length && !x.pts) return `<button class="wb x ${sel(x.w, k)}" data-a="see" data-v="${esc(x.w)}|${k}" title="Also: ${esc(others)}"><s>${esc(up(x.w))}</s> <small>👯 ${esc(others)}</small></button>`;
      return `<button class="wb ${x.by.length ? 'both' : ''} ${sel(x.w, k)}" data-a="see" data-v="${esc(x.w)}|${k}" ${x.by.length ? `title="Also: ${esc(others)}"` : ''}>${esc(up(x.w))} <small>+${x.pts}${x.double ? ' ✨×2' : ''}${x.by.length ? ` 👯 ${esc(others)}` : ''}</small></button>`;
    }).join('') || '<span class="soft">No words.</span>';
    const only = list.filter((x) => !x.by.length).length;
    return `<div class="col"><div class="ch"><span class="av">${pAvatar(p)}</span>${esc(nameOf(k))}<span class="pts">+${L.roundPts[k]}</span></div>
      <p class="soft" style="font-size:14px;margin:0 0 6px">${list.length} word${list.length === 1 ? '' : 's'} · ✨ ${only} only ${k === me ? 'you' : esc(p.name)}</p><div class="chips">${chips}</div></div>`;
  }).join('') + '</div>';
  const rank = S.players.map((_, k) => k).sort((a, b) => S.scores[b] - S.scores[a]);
  h += `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3>` + rank.map((k) => `<div class="rank ${final && pl[k] === 1 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(S.players[k])}</span> ${esc(nameOf(k))} <small>+${L.roundPts[k]} this round</small></span><b>${S.scores[k]}</b></div>`).join('');
  if (S.duel) {
    const n = S.duel.n, R = S.cfg.rounds;
    h += `<div class="row">${n > 0 ? `<button class="btn gray small" data-d="see" data-v="${n - 1}">⬅️ Round ${n}</button>` : ''}<button class="btn go" data-a="duelBack">↩️ Back</button>${n < R - 1 ? `<button class="btn gray small" data-d="see" data-v="${n + 1}">Round ${n + 2} ➡️</button>` : ''}</div>`;
  } else if (final) {
    if (!watching()) h += reportNote();
    if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
    if (isLocal()) h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="toMenu">☰ Menu</button></div>';
    else h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
      : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  } else {
    const left = S.cfg.rounds - S.round;
    h += `<p class="soft">${left === 1 ? 'One more round!' : `${left} rounds left.`}</p>`;
    h += isBoss() ? `<div class="row"><button class="btn go" data-a="next" ${starting ? 'disabled' : ''}>🎲 Shake a new grid</button>${isHost() && until ? '<button class="btn gray small" data-a="hold">✋ Wait</button><button class="btn gray small" data-a="more">➕ Time</button>' : ''}${isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>` : '<p class="soft">⏳ Waiting for the host…</p>';
  }
  return h;
}

function menuHTML() {
  const saved = !S && savedLocal();
  const inGame = isLocal() && S.phase !== 'over';
  const duelCard = inGame ? '' : duels.card(), first = duels.waiting() || lastWay() === 'duel';
  return `<h2 class="title">🔠 Word Shake</h2><p class="soft">Shake the letters. Find words. Find the ones <b>nobody else</b> finds!</p>
    ${inGame ? '<button class="big go" data-a="close">▶️ Back to the game<small>The clock is paused</small></button><div class="row" style="margin:8px 0 4px"><button class="btn gray small" data-a="askEnd">🗑️ End this game</button></div>' : ''}
    ${saved ? `<button class="big go" data-a="resume">▶️ Keep playing<small>Round ${saved.round} of ${saved.cfg.rounds}</small></button>` : ''}
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    ${first ? duelCard : ''}
    <div class="menugrid">
      <button class="big ${inGame || saved || lastWay() === 'online' ? '' : 'go'}" data-a="setup">🤖 Play vs computers<small>On this device</small></button>
      <button class="big ${!inGame && !saved && lastWay() === 'online' ? 'go' : ''}" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to 8 players, each on their own device</small></button>
    </div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${first ? '' : duelCard}
    ${NET.msg && !form.showSignIn ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Yours and everyone’s' : 'Everyone’s'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With examples</small></button>
      ${inGame ? '' : '<button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A short practice round with tips</small></button>'}
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;

// What each setting means, for the pop-up when someone taps it (in the waiting room and on the computer setup screen).
const CFG_HELP = {
  size: 'How big the letter grid is. 4×4 has 16 letters and is good for younger kids. 5×5 and 6×6 have more letters, so there are more (and longer) words to find.',
  time: 'How long everyone has to find words each round. When the time runs out, the words get scored.',
  rounds: 'How many rounds to play. Each round shakes a new grid. The most points after the last round wins.',
  words: 'Which words count. 🗣️ Everyday words: words people really know, like CAT, JUMP and ZIT. 📚 All words: every word in the big word list, even odd ones like QI, ZA and XU.',
  minLen: 'The shortest word that counts. 3 letters lets words like CAT and DOG count. 4, 5 or 6 letters makes it harder. With 5 or 6, a bigger grid gives you more words to find.',
  cancel: 'What happens when two people find the same word. ❌ Crossed out: nobody scores it, so look for words nobody else will find! 👯 Both score: everyone who found it gets the points. ✨ Only-you ×2: everyone who found it gets the points, and words that only you found score double.',
  nextTime: 'How long the round’s scores stay on the screen before the next round starts by itself. “👆 Host taps” means the next round only starts when the host taps 🎲 Shake a new grid.',
};
const optName = (list, v) => (list.find((o) => String(o[0]) === String(v)) || [, '?'])[1];
function settingsHTML(c, edit, duel = false) {   // duel: a 📬 match round is one grid, so no 🔁 Rounds
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🔠 Grid', value: optName(SIZES, c.size), text: CFG_HELP.size },
      { label: '⏱️ Time', value: optName(TIMES, c.time), text: CFG_HELP.time },
      duel ? null : { label: '🔁 Rounds', value: `${c.rounds}`, text: CFG_HELP.rounds },
      { label: '📚 Words', value: E.WORD_LISTS[c.words]?.label || '', text: CFG_HELP.words },
      { label: '✋ Shortest word', value: `${c.minLen} letters`, text: CFG_HELP.minLen },
      { label: '👯 Same words', value: optName(SAME_OPTS, E.sameOf(c)), text: CFG_HELP.cancel },
      online() ? { label: '⏭️ Next round', value: optName(NEXT_TIMES, c.nextTime ?? 0), text: CFG_HELP.nextTime } : null,
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('🔠 Grid', CFG_HELP.size)}</span>${seg(SIZES, c.size, 'cfgSize')}</div>
    <div class="step"><span>${tip('⏱️ Time', CFG_HELP.time)}</span>${seg(TIMES, c.time, 'cfgTime')}</div>
    ${duel ? '' : `<div class="step"><span>${tip('🔁 Rounds', CFG_HELP.rounds)}</span>${seg(ROUNDS, c.rounds, 'cfgRounds')}</div>`}
    <div class="step"><span>${tip('📚 Words', CFG_HELP.words)}</span>${seg([['everyday', E.WORD_LISTS.everyday.label], ['all', E.WORD_LISTS.all.label]], c.words, 'cfgWords')}</div>
    <div class="step"><span>${tip('✋ Shortest word', CFG_HELP.minLen)}</span>${seg([[3, '3 letters'], [4, '4 letters'], [5, '5 letters'], [6, '6 letters']], c.minLen, 'cfgMinLen')}</div>
    <div class="step"><span>${tip('👯 Same words', CFG_HELP.cancel)}</span>${seg(SAME_OPTS, E.sameOf(c), 'cfgSame')}</div>
    ${online() ? `<div class="step"><span>${tip('⏭️ Next round', CFG_HELP.nextTime)}</span>${seg(NEXT_TIMES, c.nextTime ?? 0, 'cfgNextTime')}</div>
    <p class="soft" style="font-size:14px">During a round you can ➕ add time or ⏹️ end it. 👥 lets you take out someone who’s stuck.</p>` : ''}
  </div>`;
}
const editCfg = () => (ui === 'duel' && duels.cfg ? duels.cfg : online() ? NET.cfg : cfg);

function setupHTML() {
  const rows = bots.map((b, i) => `<div class="botrow"><span class="av">🤖</span><span class="nm2">${BOT_NAMES[i]}</span>${seg(LEVELS, b.level, `botLevel${i}`)}<button class="btn gray small" data-a="botRemove" data-v="${i}" ${bots.length <= 1 ? 'disabled' : ''} aria-label="Remove">❌</button></div>`).join('');
  return `<h2>🤖 Play vs computers</h2>
    <p class="soft" style="font-size:15px">Computers find words too, so they can cross out your words (or stop them scoring double)!</p>
    <h3>Computer players</h3>${rows}
    ${bots.length < MAX_PLAYERS - 1 ? '<div class="row" style="margin-top:6px"><button class="btn gray small" data-a="botAdd">➕ Add a computer</button></div>' : ''}
    ${settingsHTML(cfg, true)}
    <div class="row sticky"><button class="btn gray" data-a="menu">↩️ Back</button><button class="btn go" data-a="startLocal">▶️ Start!</button></div>`;
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
// A round: the 3-2-1 shake, then most of the round's time (it only ends early if everyone taps done), then the round's
// scores (the "Next round" wait, or about 25 seconds until the host taps). The last round goes straight to the winner.
function lengthGuess(c, players) {
  const time = [60, 90, 120, 180].includes(+c.time) ? +c.time : 120;
  const rounds = [1, 3, 5].includes(+c.rounds) ? +c.rounds : 3;
  const next = NEXT_TIMES.some((o) => o[0] === c.nextTime) ? c.nextTime : 0;
  const roundSec = 3.5 + time * 0.9;
  const scoresSec = next || 25;
  const minutes = (rounds * roundSec + (rounds - 1) * scoresSec + 30) / 60;
  return {
    minutes, players,
    key: `rounds=${rounds}|time=${time}|next=${next}`,
    how: `${rounds} ${rounds === 1 ? 'round' : 'rounds'} of ${time >= 120 ? `${time / 60} min` : `${time} seconds`} with ${players} players${rounds > 1 ? ', and the scores in between' : ''}.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${gameNameTag(GAME_LABEL)}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${watchLobbyHTML()}
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('word-shake', lengthGuess(c, Math.max(2, L.length)))}
    ${settingsHTML(c, host)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}
function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play Word Shake</h2>
  <p>🎲 Everyone gets the <b>same</b> shaken-up grid of letters.</p>
  <p>👆 Find words by <b>swiping</b> across letters that <b>touch</b>: across, up, down or corner to corner. Each letter square can be used once in a word. Let go to send the word.</p>
  <p>👆 Or <b>tap</b> the letters one by one, then tap <b>✅ Enter</b> (or tap the last letter again). On a keyboard, just type the word and press Enter.</p>
  <div class="ex"><b>C A T</b><br><b>O D S</b><br>C → A → T = <b>CAT</b> ✅ · C → A → T → S = <b>CATS</b> ✅ · D → O → C = <b>DOC</b> ✅</div>
  <h3>⭐ Points</h3>
  <p>Longer words score more: <b>3 letters = 1 point</b>, 4 letters = 2, 5 letters = 3, 6 letters = 4, and so on.</p>
  <h3>👯 The twist: find words nobody else finds!</h3>
  <p>When time’s up, any word that <b>two or more</b> players found is <s>crossed out</s>, and nobody gets its points. So look for the words the others will miss!</p>
  <div class="ex">You: <b>CAT</b>, <b>CATS</b> · Mom: <b>CAT</b>, <b>DOC</b><br><s>CAT</s> 👯 crossed out · <b>CATS</b> +2 for you · <b>DOC</b> +1 for Mom</div>
  <p>The host can choose another way for <b>👯 Same words</b>:</p>
  <p>👯 <b>Both score</b>: shared words still count for everyone who found them.</p>
  <p>✨ <b>Only-you ×2</b>: shared words still count, and words that <b>only you</b> found score <b>double</b>!</p>
  <div class="ex">✨ Only-you ×2 · You: <b>CAT</b>, <b>CATS</b> · Mom: <b>CAT</b><br><b>CAT</b> 👯 +1 each · <b>CATS</b> +2 ×2 = <b>+4</b> for you</div>
  <h3>🔍 After each round</h3>
  <p>See everyone’s words. Tap any word to see what it means and where it was on the grid.</p>
  <p class="soft" style="font-size:14px">📖 Meanings come from Open English WordNet and Webster’s 1913 dictionary.</p>
  <h3>📬 Challenge a friend</h3>
  <p>You both get the <b>same letters</b>, but you each play whenever you want. The other player’s words stay secret until you’ve both finished. Then you see who won!</p>
  <h3>🏁 The end</h3>
  <p>After the last round, the most points wins. 🤖 Play against the computer, or 🌐 online with friends.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  if (a.startsWith('botLevel')) { const i = +a.slice(8); if (bots[i]) { bots[i].level = v; saveBots(); render(); } return; }
  switch (a) {
    case 'clear': clearPick(); renderWordBox(); return;
    case 'enter': { const w = typed || (path.length ? E.wordOf(S.grid, path) : ''); clearPick(); tryWord(w); return; }
    case 'done': clearPick(); if (S?.duel) { ui = 'duelDone'; render(); return; } send({ t: 'done', on: true }); return;
    case 'duelDone': if (S?.duel && S.phase === 'play') endDuelRound(); return;
    case 'duelLeave': S = null; pending = []; duels.away(); return;
    case 'duelBack': S = null; showWord = null; ui = 'duel'; render(); return;
    case 'undone': send({ t: 'done', on: false }); return;
    case 'endNow': send({ t: 'endNow' }); return;
    case 'more': send({ t: 'more' }); return;
    case 'hold': send({ t: 'hold' }); return;
    case 'next': send({ t: 'next' }); return;
    case 'people': tools.open(); return;
    case 'see': {
      const i = v.lastIndexOf('|'), w = v.slice(0, i), k = +v.slice(i + 1);
      showWord = showWord && showWord.w === w && showWord.k === k ? null : { w, k };
      renderModal(); return;
    }
    case 'unsee': showWord = null; renderModal(); return;
    case 'resume': if (isLocal()) { ui = null; resumeClock(); } else { resumeLocal(); } return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close':
      ui = uiBack && uiBack !== 'help' ? uiBack : null; uiBack = null;
      if (ui === 'menu' && (S || NET.lobby)) ui = null;
      if (!ui && isLocal()) resumeClock();
      render(); return;
    case 'back': ui = uiBack || ((S || NET.lobby) ? null : 'menu'); uiBack = null; if (!ui && isLocal()) resumeClock(); render(); return;
    case 'menu': ui = 'menu'; render(); return;
    case 'learn': rememberName(); startLesson(); return;
    case 'toMenu': ui = 'menu'; if (S?.phase === 'over' && isLocal()) { localStorage.removeItem(LOCAL_KEY); S = null; } render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'setup':
      if ((isLocal() && S.phase !== 'over') || savedLocal()) { ui = 'confirmNew'; render(); return; }
      rememberName(); ui = 'setup'; render(); return;
    case 'newGame': endLocal(); rememberName(); ui = 'setup'; render(); return;
    case 'askEnd': ui = 'confirmEnd'; render(); return;
    case 'endLocal': endLocal(); return;
    case 'startLocal': rememberName(); startLocal(); return;
    case 'again': {
      const old = S;
      bots = old.players.filter((p) => p.kind === 'bot').map((p) => ({ level: p.level })); saveBots();
      Object.assign(cfg, old.cfg); startLocal(); return;
    }
    case 'botAdd': if (bots.length < MAX_PLAYERS - 1) { bots.push({ level: bots[bots.length - 1]?.level || 'medium' }); saveBots(); render(); } return;
    case 'botRemove': if (bots.length > 1) { bots.splice(n, 1); saveBots(); render(); } return;
    case 'host': rememberName(); if (isLocal()) { pauseLocal(); save(); S = null; } hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('watch'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Word Shake', text: `Join my Word Shake game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // settings (the computer setup screen, or the host in the lobby)
    case 'cfgNextTime': if (isHost() && NEXT_TIMES.some((o) => o[0] === n)) { NET.cfg.nextTime = n; pump(); } return;
    case 'cfgSize': case 'cfgTime': case 'cfgRounds': case 'cfgWords': case 'cfgMinLen': case 'cfgSame': {
      if (online() && !isHost()) return;
      const c = editCfg();
      if (a === 'cfgSize' && SIZES.some((o) => o[0] === n)) c.size = n;
      else if (a === 'cfgTime' && TIMES.some((o) => o[0] === n)) c.time = n;
      else if (a === 'cfgRounds' && ROUNDS.some((o) => o[0] === n)) c.rounds = n;
      else if (a === 'cfgWords' && E.WORD_LISTS[v]) { c.words = v; loadDict(v).catch(() => {}); }
      else if (a === 'cfgMinLen') c.minLen = [3, 4, 5, 6].includes(n) ? n : 3;
      else if (a === 'cfgSame' && E.SAME.includes(v)) { c.same = v; c.cancel = v === 'cross'; }
      if (!online() && c === cfg) saveCfg(cfg);
      if (isHost()) pump(); else render();
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); duels.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
function saveBots() { try { localStorage.setItem(BOTS_KEY, JSON.stringify(bots)); } catch (e) { /* */ } }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => { if (isLocal()) pauseLocal(); act('help'); };
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (lesson) { coach.exit(); return; }
  NET.msg = '';
  if (online()) { ui = 'confirmLeave'; render(); return; }
  if (S?.duel) { if (S.phase === 'play') ui = 'duelLeave'; else { act('duelBack'); return; } render(); return; }
  if (ui === 'duel') { duels.leave(); return; }
  if (isLocal()) pauseLocal();
  ui = 'menu'; render();
};
onAvatars(() => render());
addEventListener('pagehide', () => { if (isLocal()) save(); try { NET.net?.close(); } catch (e) { /* */ } });
document.addEventListener('visibilitychange', () => { if (document.hidden && isLocal()) { pauseLocal(); render(); } });

// Start: re-open a room after the host reloads, join a room from a link, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('join')) {
  form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) { // 👀 a watch link
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else if (q.get('g')) render();   // 📬 a challenge: duels.start() opens it
else if (lastWay() === 'solo' && !savedLocal()) act('setup');   // the way you played last
else render();
verify().then(() => { render(); flushPending(); }).catch(() => {}).then(() => duels.start()).catch(() => {});
window.__ws = { duels, get S() { return S; }, NET, E, act, tryWord, get ui() { return ui; }, get path() { return path; }, watching, get lesson() { return lesson; } };
