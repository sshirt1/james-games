// Bingo: screens, controls and online rooms. The rules live in engine.js, the themes in themes.js and the
// room connection in net.js (Supabase Realtime, so a room can hold up to MAX_PLAYERS people).
//
// Every device gets the whole game from the host: `st` (calls, winners…) and `ro` (roster, settings, history).
// Cards are built from the round's seed, so the host can check every card ("👀 who has bingo?"), and any
// device can take over as host if the host's device drops: the backup host does it on its own.
// Sign-in, avatars and camera/mic use Pinochle's shared code, so one account works in every game.
import { Room, randomCode } from './net.js';
import { claimCode, keepCode, freeCode } from '../pinochle/js/roomlist.js';
import * as E from './engine.js';
import { THEMES } from './themes.js';
import { readSheets, templateXlsx } from './sheets.js';
import { takeSpot } from '../pinochle/js/live.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { usageGame } from '../pinochle/js/usage.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, isPicked, changeCodeButton, onChangeCode, taken } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
// 🎓 Learn to play: a pretend round with a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
const GAME_TAG = gameNameTag('🎱 Bingo'); // shown at the top of the ☰ menu (and its leave check) and of the waiting room

const q = new URLSearchParams(location.search);
// Supabase's free plan allows 200 connections at once; leave a few for the host, a backup and big screens.
// On a paid plan, open the page with ?max=400 (or more) to allow more.
const MAX_PLAYERS = Math.max(2, Math.min(5000, Number(q.get('max')) || 190));
const MEDIA_MAX = 12;        // mic and camera only in rooms this small (everyone sends to everyone)
const MAX_CARDS = 6;
const PEN_CALLS = 3;         // a wrong "BINGO!" sits out this many calls
const HOST_QUIET = 18000;    // no word from the host for this long: show a warning
const TAKEOVER = 26000;      // …and the backup host takes over
const NEXT = 8000;           // …and if it's gone too, the next player, and so on
const ANYONE = 45000;        // …and anyone may take over

const K = { pid: 'bingo.pid', name: 'bingo.name', cfg: 'bingo.setup', host: 'bingo.host.v1', last: 'bingo.last', reports: 'bingo.reports.v1',
  custom: 'bingo.custom.v1', sound: 'bingo.sound', marks: 'bingo.marks', auto: 'bingo.automark', done: 'bingo.reported', pend: 'bingo.pendingReports', look: 'bingo.look' };
const CALL_TIMES = [[0, '👆 I tap'], [5, '5 s'], [8, '8 s'], [12, '12 s'], [20, '20 s']];
const WINNERS = [[1, '🥇 1'], [3, '🥇🥈🥉 3'], [0, '♾️ Keep going']];
const CLAIMS = [['tap', '🙋 Players call it'], ['auto', '🤖 Automatic']];
const MARKS = [['tap', '✋ Tap squares'], ['auto', '🤖 Auto-mark'], ['choose', '🤷 Each player picks']];
const POOLS = [[15, '15 per column'], [0, 'All of them']];
const HINTS = [[0, 'Off'], [2, 'After 2 calls'], [5, 'After 5 calls']];
const LOOKS = [['fun', '🎈 Fun'], ['clean', '💼 Clean']];
const DEFAULTS = { theme: 'numbers', pool: 15, pattern: 'line', winners: 1, claim: 'tap', marks: 'choose', auto: 0, cards: 1, hint: 2, free: true, media: true, look: 'fun' };

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or private mode */ } }
const now = () => Date.now();
const randId = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const ord = (n) => ['', '1st', '2nd', '3rd'][n] || `${n}th`;
const medal = (n) => ['', '🥇', '🥈', '🥉'][n] || '🏅';

if (!localStorage.getItem(K.pid)) localStorage.setItem(K.pid, randId());
const PID = q.get('pid') || localStorage.getItem(K.pid);
const cfgSaved = Object.assign({ ...DEFAULTS }, loadJSON(K.cfg) || {});
const form = { name: localStorage.getItem(K.name) || '', code: (q.get('room') || q.get('join') || '').toUpperCase().slice(0, 5), pin: '', signName: '', showSignIn: false, search: '' };

// role: 'off' (menu), 'host', 'player' or 'screen' (a big screen that only shows the calls). 'demo' is ?demo=1.
const NET = { role: 'off', code: '', room: null, msg: '', busy: false, status: 'ok', media: null, peer: null };
let S = null;                              // the whole game, on the host only
const R = { st: null, ro: null, stAt: 0 }; // what every device knows (the host's too)
let ui = null;                             // a window on top: 'menu' | 'people' | 'check' | 'calls' | 'help' | 'stats' | 'report' | 'custom' | 'imported' | 'preview' | 'reports' | 'leave' | 'endRound' | 'finish' | 'kick'
let uiArg = null;
let bigScreen = false;                     // the host shows the big caller board instead of their cards
let sound = localStorage.getItem(K.sound) !== '0';

/* ───────── who's who ───────── */
const inRoom = () => NET.role !== 'off';
const isHost = () => NET.role === 'host';
const roster = () => R.ro?.players || [];
const meP = () => roster().find((x) => x.p === PID) || null;
const rd = () => R.st?.rd || null;
const cfg = () => R.ro?.cfg || (isHost() ? S.cfg : cfgSaved);
const roundTheme = (r = rd()) => (r ? (r.th === 'custom' ? R.ro?.theme || S?.custom : E.themeById(r.th)) : null) || THEMES[0];
const lobbyTheme = () => (cfg().theme === 'custom' ? (R.ro?.theme || S?.custom) : E.themeById(cfg().theme)) || THEMES[0];
const winnersNow = () => R.st?.w || [];
const myWin = () => winnersNow().find((w) => w.p === PID) || null;
const active = () => roster().filter((x) => !x.o);
const nameOf = (p) => (p === PID ? 'You' : roster().find((x) => x.p === p)?.n || '?');
const markMode = () => { const m = cfg().marks; return m === 'choose' ? (localStorage.getItem(K.auto) === 'tap' ? 'tap' : 'auto') : m; };

/* ───────── 😀 quick reactions (shared: pinochle/js/reactions.js) ───────── */
// A player's tap goes to the host over the -in channel ('react'); the host passes it on to everyone on the main
// channel. Rooms here are big, so it's calmer than in the other games: each device can send one every 2 seconds
// (3 every 10 s), and the host passes on fewer of them the bigger the room is (see calmRoom), so reactions never
// crowd out the calls on Supabase's free plan.
const reacts = new Reactions({
  room: () => NET.code,
  active: () => (isHost() || NET.role === 'player') && !!R.st && R.st.ph !== 'closed' && NET.status === 'ok',
  isHost: () => isHost(),
  mySeat: () => PID,                                   // in Bingo a player is known by their id, not a seat
  nameOf: (p) => roster().find((x) => x.p === p)?.n || '',
  toHost: (m) => NET.room?.tell('react', { ...m, p: PID }),
  toAll: (m) => NET.room?.send('react', { ...m, code: NET.code }),
  cap: { gap: 2000, max: 3, per: 10000 },
  chatGap: () => Math.max(300, active().length * 40),   // 💬 a big room gets typed messages in batches
});
foldPlayers('bingo');   // 👥 the players strip folds into one button on small screens
let calmAt = 0;
// Host: is there room for one more reaction to go to everyone? About 40 deliveries a second at most, whatever the size.
function calmRoom() {
  const gap = Math.max(300, active().length * 25);
  if (now() - calmAt < gap) return false;
  calmAt = now();
  return true;
}

/* ───────── the host: the game itself ───────── */
function newHostState(code) {
  return { code, epoch: 1, v: 1, hostPid: PID, backupPid: null, phase: 'lobby', cfg: { ...cfgSaved }, custom: cfgSaved.theme === 'custom' ? (loadJSON(K.custom) || [])[0]?.theme || null : null,
    players: [{ p: PID, n: myName(), u: account.user?.id || null, c: cfgSaved.cards, o: false, cam: false, mic: false, peer: null }],
    hist: [], gid: `${code}-${now().toString(36)}-${randId(4)}`, started: now(), rd: null, rej: {} };
}
function myName() { return cleanName(account.user?.name || form.name) || 'Host'; }

let stTimer = 0, roTimer = 0, lastSent = 0;
// Something changed on the host: save it, tell everyone, and draw it.
function changed(rosterToo = false, now_ = false) {
  if (!isHost() || !S) return;
  pickBackup();
  S.v++;
  saveJSON(K.host, { S, at: now() });
  R.st = buildSt(); R.ro = buildRo();
  // The roster can be big, so it goes out at most every 1.2 s (players joining in a rush share one message).
  if (rosterToo) { clearTimeout(roTimer); roTimer = setTimeout(sendRo, now_ ? 0 : 1200); }
  clearTimeout(stTimer); stTimer = setTimeout(sendSt, now_ ? 0 : 120);
  R.stAt = now();
  afterState();
}
// ⭐ There's always a backup host: the first player who's here (usually whoever joined first), unless the host picks one in 👥.
function pickBackup() {
  const ok = (x) => x && !x.o && !x.away && x.p !== S.hostPid;
  if (!ok(S.players.find((x) => x.p === S.backupPid))) S.backupPid = S.players.find(ok)?.p || null;
}
function sendSt() { if (!isHost()) return; lastSent = now(); NET.room?.send('st', buildSt()); }
function sendRo() { if (!isHost()) return; NET.room?.send('ro', buildRo()); }
function buildSt() {
  const r = S.rd, t = now();
  return { e: S.epoch, v: S.v, h: S.hostPid, b: S.backupPid, code: S.code, ph: S.phase, t,
    rd: r && { n: r.n, seed: r.seed, pat: r.pat, th: r.th, po: r.po, fr: r.fr, calls: r.calls, paused: r.paused, started: r.started,
      nx: S.cfg.auto && !r.paused && r.nextAt ? Math.max(0, r.nextAt - t) : 0, cl: r.closingAt ? Math.max(0, r.closingAt - t) : 0 },
    w: r ? r.winners : [], pen: r ? Object.fromEntries(Object.entries(r.pen).filter(([, until]) => until > r.calls.length)) : {},
    ng: r ? Object.entries(r.nudged).map(([p, k]) => [p, k]) : [], rej: Object.keys(S.rej || {}).slice(-30) };
}
function buildRo() {
  return { e: S.epoch, v: S.v, h: S.hostPid, b: S.backupPid, code: S.code, cfg: S.cfg, theme: S.custom || null, gid: S.gid, started: S.started, hist: S.hist,
    players: S.players.map(({ p, n, u, c, o, cam, mic, peer, away }) => ({ p, n, u, c, o, cam, mic, peer, away })) };
}

function startRound() {
  const c = S.cfg;
  if (c.theme === 'custom' && !S.custom) return 'Make your own theme first (✏️).';
  if (!S.players.some((x) => !x.o && x.c > 0)) return 'Nobody has a card yet. Give someone a card in 👥.';
  const n = (S.hist.length ? S.hist[S.hist.length - 1].n : 0) + 1;
  S.rd = { n, seed: randId(12), pat: c.pattern, th: c.theme, po: c.pool, fr: c.free, calls: [], paused: !c.auto, nextAt: c.auto ? now() + 4000 : 0,
    closingAt: 0, started: now(), winners: [], pen: {}, nudged: {} };
  S.phase = 'play';
  hostCards.clear();
  changed(true, true);
  return null;
}
function nextCall() {
  const r = S.rd;
  if (!r || S.phase !== 'play' || r.closingAt) return 'Not now.';
  const pool = E.makePool(roundTheme(r), r.seed, r.po).flat();
  const called = new Set(r.calls);
  const left = pool.filter((x) => !called.has(x));
  if (!left.length) { r.paused = true; changed(); return 'Everything has been called! End the round when you’re ready.'; }
  r.calls = [...r.calls, left[crypto.getRandomValues(new Uint32Array(1))[0] % left.length]];
  r.nextAt = S.cfg.auto && !r.paused ? now() + S.cfg.auto * 1000 : 0;
  afterCall();
  changed();
  return null;
}
// After each call: award automatic wins and send hints.
function afterCall() {
  const r = S.rd, found = checkCards();
  for (const f of found) {
    if (S.cfg.claim === 'auto') award(f.p, f.k, f.done, f.done, 'auto');
    else if (S.cfg.hint && r.calls.length - f.done >= S.cfg.hint && r.nudged[f.p] == null) r.nudged[f.p] = f.k;
  }
}
// Every card's state on the host. Returns the unclaimed wins: [{ p, k, done }] (one per player, their first).
const hostCards = new Map(); // cardKey -> { seed, cells, n (calls checked), done }
function checkCards() {
  const r = S?.rd || null;
  if (!r) return [];
  const th = roundTheme(r), pool = E.makePool(th, r.seed, r.po), pat = E.realPattern(r.pat, r.seed);
  const won = new Set(r.winners.map((w) => w.p));
  const out = [];
  for (const x of S.players) {
    if (x.o || won.has(x.p)) continue;
    let best = null;
    for (let k = 0; k < x.c; k++) {
      const key = E.cardKey(x.p, k);
      let h = hostCards.get(key);
      if (!h || h.seed !== r.seed) { h = { seed: r.seed, cells: E.makeCard(pool, r.seed, key, r.fr), n: -1, done: 0 }; hostCards.set(key, h); }
      if (h.n !== r.calls.length) { h.done = E.wonAt(h.cells, r.calls, pat); h.n = r.calls.length; }
      if (h.done && (!best || h.done < best.done)) best = { p: x.p, k, done: h.done };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.done - b.done);
}
function nearCount() {
  const r = S?.rd;
  if (!r) return [];
  const pat = E.realPattern(r.pat, r.seed), called = new Set(r.calls), out = [];
  const won = new Set([...r.winners.map((w) => w.p), ...checkCards().map((f) => f.p)]); // already won, or has bingo
  for (const x of S.players) {
    if (x.o || won.has(x.p)) continue;
    for (let k = 0; k < x.c; k++) {
      const h = hostCards.get(E.cardKey(x.p, k));
      if (h && h.seed === r.seed && !h.done && E.status(h.cells, called, pat).away === 1) { out.push({ p: x.p, k }); break; }
    }
  }
  return out;
}
function award(p, k, at, done, by) {
  const r = S.rd, x = S.players.find((y) => y.p === p);
  if (!r || !x || r.winners.some((w) => w.p === p)) return;
  r.winners = [...r.winners, { p, nm: x.n, u: x.u, k, pl: E.placeFor(r.winners, at), at, done, by, time: now() }];
  delete r.nudged[p];
  if (S.cfg.winners && E.placesFilled(r.winners) >= S.cfg.winners && !r.closingAt) {
    // A moment for anyone else who got it on the same call to call it too.
    r.closingAt = now() + (S.cfg.claim === 'auto' ? 4000 : 6000);
  }
}
function claim(p) {
  const r = S.rd, x = S.players.find((y) => y.p === p);
  if (!r || S.phase !== 'play' || !x || x.o) return;
  if (r.winners.some((w) => w.p === p)) return;
  if ((r.pen[p] || 0) > r.calls.length) return;
  const found = checkCards().find((f) => f.p === p);
  if (found) award(p, found.k, r.calls.length, found.done, 'claim');
  else r.pen[p] = r.calls.length + PEN_CALLS;
  changed();
}
function undoWin(p) {
  const r = S.rd;
  if (!r) return;
  const keep = r.winners.filter((w) => w.p !== p).sort((a, b) => a.at - b.at);
  r.winners = [];
  for (const w of keep) r.winners.push({ ...w, pl: E.placeFor(r.winners, w.at) });
  if (!S.cfg.winners || E.placesFilled(r.winners) < S.cfg.winners) r.closingAt = 0;
  changed();
}
function endRound() {
  const r = S.rd;
  if (!r || S.phase !== 'play') return;
  const th = roundTheme(r), pat = E.realPattern(r.pat, r.seed);
  S.hist = [...S.hist, { n: r.n, th: r.th, thName: th.name, custom: r.th === 'custom' ? S.custom : null, po: r.po, fr: r.fr, seed: r.seed,
    pat, patName: (r.pat === 'mystery' ? '❓ ' : '') + E.patternById(pat).name, calls: r.calls, started: r.started, ended: now(),
    players: S.players.filter((x) => !x.o && x.c > 0).length, w: r.winners }];
  S.phase = 'between';
  r.closingAt = 0; r.paused = true;
  saveReport();
  changed(true, true);
}
function finishGame() {
  if (S.phase === 'play') endRound();
  S.phase = 'over';
  saveReport();
  changed(true, true);
}
function newGame() {
  S.hist = []; S.rd = null; S.phase = 'lobby';
  S.gid = `${S.code}-${now().toString(36)}-${randId(4)}`; S.started = now();
  changed(true, true);
}
// The host keeps every game's report on this device (📄 Past reports in the menu).
function saveReport() {
  if (!S?.hist.length) return;
  const list = (loadJSON(K.reports) || []).filter((x) => x.gid !== S.gid);
  list.unshift({ gid: S.gid, code: S.code, started: S.started, saved: now(), hist: S.hist, players: S.players.length });
  saveJSON(K.reports, list.slice(0, 25));
}

// Players' messages, on the host.
function onInbox(ev, m) {
  if (!isHost() || !S || typeof m.p !== 'string' || m.p.length > 40) return;
  const x = S.players.find((y) => y.p === m.p);
  if (ev === 'react') { if (x && !x.o && (m.t === 'chat' || calmRoom())) reacts.fromPlayer(m.p, m.t === 'chat' ? { t: 'chat', list: m.list } : { t: 'react', e: m.e }); return; }
  if (ev === 'hello') {
    if (m.screen) { clearTimeout(roTimer); roTimer = setTimeout(sendRo, 400); return; }
    const n = cleanName(m.n) || 'Player';
    if (x) { x.n = n; x.u = m.u || null; x.away = false; changed(true); return; }
    if (S.players.length >= MAX_PLAYERS) { S.rej[m.p] = 1; changed(); return; }
    S.players.push({ p: m.p, n, u: m.u || null, c: S.cfg.cards, o: false, cam: false, mic: false, peer: null });
    if (S.players.length <= 20) toast(`👋 ${n} joined!`);
    changed(true);
  } else if (ev === 'claim') claim(m.p);
  else if (ev === 'media' && x) { x.peer = typeof m.peer === 'string' ? m.peer.slice(0, 64) : null; x.cam = !!m.cam; x.mic = !!m.mic; changed(true); }
  else if (ev === 'bye' && x && S.phase === 'lobby' && x.p !== S.hostPid) { S.players = S.players.filter((y) => y !== x); changed(true); }
  else if (ev === 'bye' && x) { x.away = true; changed(true); }   // keeps their cards; they can't be the ⭐ backup host
}

// The host's clock: automatic calls, the end of a round, and a heartbeat so everyone knows the host is there.
let hostLoop = 0;
let stopKeep = null;
function startHostLoop() {
  stopKeep?.(); stopKeep = keepCode(NET.code);
  clearInterval(hostLoop);
  hostLoop = setInterval(() => {
    if (!isHost() || !S) return;
    const r = S.rd;
    if (S.phase === 'play' && r) {
      if (r.closingAt && now() >= r.closingAt) { endRound(); return; }
      if (S.cfg.auto && !r.paused && !r.closingAt && r.nextAt && now() >= r.nextAt) { nextCall(); return; }
    }
    if (now() - lastSent > 8000) sendSt();
  }, 250);
}

/* ───────── opening, joining, taking over ───────── */
function setLast(role) { saveJSON(K.last, { code: NET.code, role, at: now() }); }
async function connect(code) {
  await takeSpot(sb, code);   // 🎟️ throws when the site is full
  NET.room?.close();
  NET.code = code;
  NET.room = new Room(sb, code, { onMain, onInbox, people: () => (S ? S.players.filter((x) => !x.away && x.p !== PID).length : 0), onStatus: (s) => { NET.status = s; if (s === 'ok') onReconnect(); renderTop(); } });
  await NET.room.open();
}
// Listen for a moment to see if a room is already running under this code.
const listenFor = (ms) => new Promise((res) => setTimeout(() => res(R.st), ms));
// ✏️ A code the host picked could well be in use (a random one hardly ever is), and starting on top of it would take over
// that room. So ask for its host to answer, and wait past their 5-second heartbeat in case the question got lost.
async function roomInUse() {
  NET.room.tell('hello', { p: PID, screen: true });   // (a "screen" gets the player list without being added to it)
  for (const t0 = now(); now() - t0 < 6500;) {
    await new Promise((r) => setTimeout(r, 200));
    if (R.st || R.ro) return true;
  }
  return false;
}

// ✏️ Change code: move the waiting room to another code while the host is alone in it.
onChangeCode({
  code: () => NET.code,
  alone: () => isHost() && !NET.busy && S?.phase === 'lobby' && S.players.length === 1,
  change: async (code) => {
    const old = NET.code, room = async (c) => { await connect(c); S.code = c; NET.role = 'host'; await NET.room.openInbox(); };
    NET.busy = true; NET.role = 'off';
    let why = '';
    try {
      R.st = R.ro = null;
      await connect(code);
      if (await roomInUse() || !await claimCode(code)) why = taken(code); else await room(code);
    } catch (e) { why = 'Couldn’t change it. Check your internet and try again.'; }
    if (why) { try { await room(old); } catch (e) { NET.role = 'host'; } }   // back to the code we had
    NET.busy = false;
    setLast('host'); setURL(NET.code); changed(true, true); syncMedia();
    return why;
  },
});

async function hostGame(resume, fixed) {   // fixed: open this code (a game night's room), or join it if someone already did
  if (!sb) { NET.msg = 'Online rooms need the James Games server, which didn’t load. Check your internet.'; render(); return; }
  if (!resume && !cleanName(account.user?.name || form.name)) { NET.msg = 'Type your name first.'; render(); return; }
  if (!resume) localStorage.setItem(K.name, cleanName(form.name));
  NET.busy = true; NET.msg = resume ? `Re-opening room ${resume.code}…` : 'Making a room…'; render();
  try {
    let code = resume ? resume.code : '';
    for (let i = 0; i < 5; i++) {
      if (!resume) code = fixed || randomCode();
      R.st = R.ro = null;
      await connect(code);
      let found = !resume && isPicked(code) ? await roomInUse() : await listenFor(resume ? 3000 : 1500);
      if (!found && !await claimCode(code) && !resume && !fixed) found = true;   // another game is using this code
      if (resume) {
        // Someone took over while this device was away: join as a player instead.
        if (found && beats(found, { e: resume.epoch, h: resume.hostPid, v: resume.v })) { NET.role = 'player'; NET.busy = false; setLast('player'); toast(`${nameOf(found.h)} is the host now.`); sayHello(); render(); return; }
        break;
      }
      if (!found) break;
      if (fixed) { NET.busy = false; await joinGame(fixed); return; }
    }
    S = resume || newHostState(code);
    S.hostPid = PID;
    NET.role = 'host';
    await NET.room.openInbox();
    startHostLoop();
    setLast('host');
    hostCards.clear();
    NET.busy = false; NET.msg = '';
    setURL(code);
    changed(true, true);
    syncMedia();
  } catch (e) { NET.busy = false; NET.msg = e.message; NET.room?.close(); NET.room = null; NET.role = 'off'; render(); }
}

async function joinGame(code, screen = false) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 5) { NET.msg = 'Type the 5-letter room code.'; render(); return; }
  if (!sb) { NET.msg = 'Online rooms need the James Games server, which didn’t load. Check your internet.'; render(); return; }
  if (!screen && !cleanName(account.user?.name || form.name)) { NET.msg = 'Type your name first.'; render(); return; }
  if (!screen) localStorage.setItem(K.name, cleanName(form.name));
  NET.busy = true; NET.msg = `Looking for room ${code}…`; R.st = R.ro = null; render();
  try {
    await connect(code);
    NET.role = screen ? 'screen' : 'player';
    sayHello();
    const t0 = now();
    while (!R.st && now() - t0 < 9000) { await new Promise((r) => setTimeout(r, 300)); if (now() - t0 > 4000 && !R.st) sayHello(); }
    if (!R.st) throw new Error(`Couldn’t find room ${code}. Check the code, and that the host’s screen is on.`);
    NET.busy = false; NET.msg = '';
    setLast(NET.role);
    setURL(code);
    render();
    syncMedia();
  } catch (e) { NET.busy = false; NET.msg = e.message; NET.room?.close(); NET.room = null; NET.role = 'off'; render(); }
}
let lastHello = 0;
function sayHello() {
  lastHello = now();
  NET.room?.tell('hello', { p: PID, n: myName(), u: account.user?.id || null, screen: NET.role === 'screen' });
}
function onReconnect() {
  if (NET.role === 'player' || NET.role === 'screen') sayHello();
  if (isHost()) { sendRo(); sendSt(); }
}

// Which of two hosts' messages wins: the later takeover (epoch), then the smaller id, then the newer version.
function beats(a, b) {
  if (!b) return true;
  if (a.e !== b.e) return a.e > b.e;
  if (a.h !== b.h) return a.h < b.h;
  return a.v >= b.v;
}
function onMain(ev, m) {
  if (m.code !== NET.code) return;
  if (ev === 'react') { if (!isHost()) reacts.fromHost(m); return; }
  if (ev === 'st') {
    if (isHost()) {
      if (beats(m, { e: S.epoch, h: S.hostPid, v: S.v }) && m.h !== PID) { demote(`${nameOf(m.h)} is the host now.`); } else return;
    }
    if (R.st && !beats(m, R.st)) return;
    const prev = R.st;
    R.st = m; R.stAt = now();
    if (m.h === PID && !isHost() && NET.role === 'player') { takeOver(false); return; }
    afterState(prev);
  } else if (ev === 'ro') {
    if (isHost()) return;
    if (R.ro && !beats(m, R.ro)) return;
    R.ro = m;
    afterState();
  }
}
// The host handed over, or went quiet: this device becomes the host, from what it already knows.
async function takeOver(newEpoch) {
  const st = R.st, ro = R.ro;
  if (!st || !ro) { toast('Still getting the game… try again in a moment.'); return; }
  const r = st.rd;
  S = { code: NET.code, epoch: newEpoch ? st.e + 1 : st.e, v: Math.max(st.v, ro.v) + 1, hostPid: PID,
    backupPid: newEpoch ? (st.b === PID ? null : st.b) : st.b === PID ? null : st.b,
    phase: st.ph, cfg: { ...DEFAULTS, ...ro.cfg }, custom: ro.theme || null, gid: ro.gid, started: ro.started, hist: ro.hist || [],
    players: ro.players.map((x) => ({ ...x })), rej: {},
    rd: r && { n: r.n, seed: r.seed, pat: r.pat, th: r.th, po: r.po, fr: r.fr, calls: r.calls.slice(), paused: r.paused, started: r.started,
      nextAt: now() + (ro.cfg.auto || 5) * 1000, closingAt: r.cl ? now() + r.cl : 0, winners: (st.w || []).slice(), pen: { ...(st.pen || {}) },
      nudged: Object.fromEntries(st.ng || []) } };
  if (!S.players.some((x) => x.p === PID)) S.players.push({ p: PID, n: myName(), u: account.user?.id || null, c: 0, o: false, cam: false, mic: false, peer: null });
  NET.role = 'host';
  hostCards.clear();
  await NET.room.openInbox();
  startHostLoop();
  setLast('host');
  changed(true, true);
  toast('👑 You’re the host now!');
  if (S.rd) checkCards();
}
function demote(why) {
  NET.role = 'player';
  clearInterval(hostLoop);
  NET.room?.closeInbox();
  S = null;
  try { localStorage.removeItem(K.host); } catch (e) { /* */ }
  stopKeep?.();
  setLast('player');
  toast(why);
  sayHello();
}
function handOver(p, leaving = false) {
  if (!isHost() || p === PID) return;
  S.backupPid = leaving ? null : PID; // the old host becomes the backup, if it stays
  S.hostPid = p; S.epoch++;
  S.v++;
  NET.room.send('ro', buildRo());
  NET.room.send('st', buildSt());
  R.ro = buildRo(); R.st = buildSt();
  NET.role = 'player';
  clearInterval(hostLoop);
  NET.room.closeInbox();
  S = null;
  try { localStorage.removeItem(K.host); } catch (e) { /* */ }
  stopKeep?.();
  setLast('player');
  if (!leaving) toast(`👑 ${nameOf(p)} is the host now. You’re the backup.`);
  ui = null; render();
}

// Players watch for a host that has gone quiet.
setInterval(() => {
  if (!inRoom() || isHost() || NET.role === 'demo' || !R.st) return;
  const quiet = now() - R.stAt;
  if (quiet > HOST_QUIET) renderBanner();
  // The backup takes over (rank 0); if that device has gone too, the next player does, and so on.
  if (NET.role === 'player' && quiet > TAKEOVER && NET.status === 'ok' && R.ro && !['closed', 'over'].includes(R.st.ph)) {
    const line = R.ro.players.filter((x) => !x.o && !x.away && x.p !== R.st.h && x.p !== R.st.b), at = line.findIndex((x) => x.p === PID);
    const rank = R.st.b === PID ? 0 : at < 0 ? -1 : at + 1;
    if (rank >= 0 && quiet > TAKEOVER + rank * NEXT) takeOver(true);
  }
  // A player who isn't in the roster yet asks again.
  if (NET.role === 'player' && R.ro && !meP() && now() - lastHello > 6000 && !(R.st.rej || []).includes(PID)) sayHello();
  if (NET.role === 'player' && !R.ro && now() - lastHello > 6000) sayHello();
}, 1000);

async function leave() {
  if (NET.role === 'player' || NET.role === 'screen') await NET.room?.tell('bye', { p: PID });
  if (isHost() && S.phase !== 'over' && S.backupPid) {   // ⭐ someone else goes on as host
    saveReport();
    const me = S.players.find((x) => x.p === PID); if (me) me.away = true;
    handOver(S.backupPid, true);
    await new Promise((r) => setTimeout(r, 500));
  } else if (isHost()) {
    // Nobody to hand over to, or the game is finished: tell everyone the room is closed.
    saveReport();
    S.phase = 'closed'; S.v++;
    await NET.room?.send('st', buildSt());
    try { localStorage.removeItem(K.host); } catch (e) { /* */ }
    freeCode(NET.code);
  }
  stopKeep?.();
  clearInterval(hostLoop);
  stopMedia();
  NET.room?.close(); NET.room = null;
  NET.role = 'off'; NET.code = ''; S = null; R.st = R.ro = null; ui = null; bigScreen = false;
  try { localStorage.removeItem(K.last); } catch (e) { /* */ }
  setURL('');
  render();
}
function setURL(code) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
  history.replaceState(null, '', u);
}

/* ───────── after every change ───────── */
let lastCallSeen = { seed: '', n: 0 };
let lastWinSeen = '';
function afterState(prev) {
  const r = rd();
  // a new call: read it out
  if (r) {
    if (r.seed !== lastCallSeen.seed) lastCallSeen = { seed: r.seed, n: prev?.rd?.seed === r.seed ? r.calls.length : 0 };
    if (r.calls.length > lastCallSeen.n) {
      const ref = r.calls[r.calls.length - 1];
      lastCallSeen.n = r.calls.length;
      if (NET.role !== 'demo') speak(E.sayText(roundTheme(r), ref));
    }
  }
  // a new winner: confetti for them (and everyone, when it's the round's first)
  const w = winnersNow();
  const key = r ? `${r.seed}:${w.length}` : '';
  if (r && w.length && key !== lastWinSeen) {
    const newest = w[w.length - 1];
    if (lastWinSeen.split(':')[0] === r.seed || prev) {
      if (newest.p === PID) { confetti(60); speak(`Bingo! You got ${ord(newest.pl)} place!`); }
      else { confetti(18); toast(`🎉 ${newest.nm} got BINGO! (${ord(newest.pl)})`); }
    }
    lastWinSeen = key;
  }
  if (R.st?.ph === 'over') maybeReport();
  syncMedia();
  render();
}

/* ───────── my cards ───────── */
let cardCache = { key: '', cards: [] };
function myCards() {
  const r = rd(), me = meP();
  if (!r || !me || !me.c) return [];
  const key = `${r.seed}|${me.c}|${r.th}|${r.po}|${r.fr}`;
  if (cardCache.key !== key) {
    const pool = E.makePool(roundTheme(r), r.seed, r.po);
    cardCache = { key, cards: Array.from({ length: me.c }, (_, k) => E.makeCard(pool, r.seed, E.cardKey(PID, k), r.fr)) };
  }
  return cardCache.cards;
}
// Squares I tapped (when marking by hand), per round.
let marks = loadJSON(K.marks) || { seed: '', m: {} };
function myMarks(k) {
  const r = rd();
  if (!r) return new Set();
  if (marks.seed !== r.seed) { marks = { seed: r.seed, m: {} }; }
  return new Set(marks.m[k] || []);
}
function toggleMark(k, i) {
  const r = rd(), cells = myCards()[k];
  if (!r || !cells || cells[i] === E.FREE) return;
  const s = myMarks(k), ref = cells[i];
  if (s.has(ref)) s.delete(ref); else s.add(ref);
  marks.m[k] = [...s];
  if (!practice) saveJSON(K.marks, marks);
  render();
}

/* ───────── read aloud, confetti, toast ───────── */
function speak(text) {
  if (!sound || !text || !window.speechSynthesis) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch (e) { /* this device can't read aloud */ }
}
function confetti(n) {
  const box = $('confetti');
  const bits = ['🎉', '🎊', '⭐', '✨', '🟡', '🔵', '🟣', '🟢'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.textContent = bits[i % bits.length];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.animationDelay = Math.random() * 0.8 + 's';
    s.style.fontSize = 18 + Math.random() * 22 + 'px';
    box.append(s);
    setTimeout(() => s.remove(), 3200);
  }
}
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

/* ───────── camera and microphone (Pinochle's Media class), only in small rooms ───────── */
const mediaAllowed = () => inRoom() && NET.role !== 'screen' && NET.role !== 'demo' && !!window.Peer && !!R.ro?.cfg.media && active().length <= MEDIA_MAX;
let mediaStarting = false, mediaRetry = 0;
async function syncMedia() {
  if (mediaAllowed() && !NET.media && !mediaStarting && now() > mediaRetry) {
    mediaStarting = true;
    mediaRetry = now() + 30000; // if the camera link can't start, try again in a while (not on every redraw)
    try {
      const peer = await new Promise((res, rej) => {
        const p = new window.Peer({ debug: 1 });
        const t = setTimeout(() => rej(new Error('timeout')), 12000);
        p.on('open', () => { clearTimeout(t); res(p); });
        p.on('error', (e) => { clearTimeout(t); p.destroy(); rej(e); });
      });
      if (!mediaAllowed()) { peer.destroy(); return; }
      NET.peer = peer;
      NET.media = new Media(() => renderMedia());
      NET.media.attach(peer);
      reportMedia();
    } catch (e) { /* no camera link: the game still works */ } finally { mediaStarting = false; }
  } else if (!mediaAllowed() && NET.media) stopMedia(true);
  renderMedia();
}
function stopMedia(tell) {
  if (!NET.media) return;
  NET.media.stopAll(); NET.media = null;
  NET.peer?.destroy(); NET.peer = null;
  if (tell) reportMedia();
  renderMedia();
}
function reportMedia() {
  const m = NET.media, msg = { p: PID, peer: NET.peer?.id || null, cam: !!m?.cam, mic: !!m?.mic };
  if (isHost()) { const x = S.players.find((y) => y.p === PID); if (x) { x.peer = msg.peer; x.cam = msg.cam; x.mic = msg.mic; changed(true); } }
  else NET.room?.tell('media', msg);
}
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
    render();
  });
}
const vids = new Map();
function renderMedia() {
  const m = NET.media, people = m ? active() : [];
  if (m) m.setTargets(people.map((x) => x.peer).filter(Boolean));
  for (const x of people) {
    const isMe = x.p === PID;
    const stream = isMe ? (m.cam ? m.local : null) : (x.cam && x.peer ? m.remote.get(x.peer) : null);
    const spot = stream && stream.getVideoTracks().length ? document.querySelector(`[data-vid="${x.p}"]`) : null;
    let v = vids.get(x.p);
    if (!spot) { if (v) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(x.p); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.p, v); }
    v.classList.toggle('mirror', isMe);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) { v.parentElement?.classList.remove('has-video'); spot.append(v); spot.classList.add('has-video'); }
    v.play().catch(() => {});
  }
  for (const [p, v] of vids) if (!people.some((x) => x.p === p)) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(p); }
  const box = $('audio');
  const want = new Map(m ? [...m.remote].filter(([id, st]) => st.getAudioTracks().length && people.some((x) => x.peer === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  $('micBtn').style.display = m ? '' : 'none';
  $('camBtn').style.display = m ? '' : 'none';
  $('micBtn').textContent = m?.mic ? '🎤' : '🔇';
  $('camBtn').textContent = m?.cam ? '📷' : '🚫';
  $('micBtn').classList.toggle('on', !!m?.mic);
  $('camBtn').classList.toggle('on', !!m?.cam);
}
const mediaTags = (x) => (x?.mic ? ' 🎤' : '') + (x?.cam ? ' 📷' : '');

/* ───────── stats (accounts) ───────── */
let lastReport = '';
function maybeReport() {
  const ro = R.ro;
  if (!ro || !account.user || !sb || !ro.hist?.length) return;
  const done = loadJSON(K.done) || [];
  if (done.includes(ro.gid)) return;
  const players = ro.players.filter((x) => x.u).map((x) => {
    const mine = ro.hist.flatMap((h) => h.w.filter((w) => w.p === x.p).map((w) => ({ ...w, pat: h.pat })));
    return { userId: x.u, name: x.n, rounds: ro.hist.length, firsts: mine.filter((w) => w.pl === 1).length, bingos: mine.length, blackouts: mine.filter((w) => w.pat === 'blackout').length };
  });
  if (!players.some((x) => x.userId === account.user.id)) return;
  saveJSON(K.done, [...done, ro.gid].slice(-50));
  sendReport({ id: ro.gid, rounds: ro.hist.length, players: ro.players.filter((x) => x.c > 0 && !x.o).length, startedAt: ro.started, accounts: players });
}
async function rpc(fn, args) {
  if (!sb) throw new Error('Stats need the James Games server, which didn’t load. Check your internet.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data;
}
function statsError(e) {
  const m = e?.message || String(e);
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run bingo/supabase/bingo.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('bingo_report_game', { g }); lastReport = 'sent'; } catch (e) {
    const msg = statsError(e);
    if (!permanent(msg)) saveJSON(K.pend, [...(loadJSON(K.pend) || []).filter((x) => x.id !== g.id), g].slice(-20));
    lastReport = 'later';
  }
  render();
}
async function flushPending() {
  if (!account.user || !sb) return;
  const pend = loadJSON(K.pend) || [], keep = [];
  for (const g of pend) {
    if (!g.accounts.some((p) => p.userId === account.user.id)) { keep.push(g); continue; }
    try { await rpc('bingo_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  saveJSON(K.pend, keep);
}

/* ───────── drawing ───────── */
function render() {
  document.body.classList.toggle('clean', (inRoom() ? cfg().look : localStorage.getItem(K.look) || 'fun') === 'clean');
  wantAvatars(roster().slice(0, 40).map((x) => x.u).filter(Boolean));
  renderTop();
  renderBanner();
  renderPlayers();
  renderStage();
  renderBar();
  renderModal();
  renderMedia();
  // counts each round once for the 📈 Usage page (every device sees the round's seed)
  if (practice) { practiceTick(); coach.show(practiceTip()); } else coach.close();
  if (rd()?.seed && !practice) usageGame('bingo-' + rd().seed, isHost() ? 'start' : 'join');
  // ⏱ the host sends how long the game took (from the first round to the end), so the waiting room's time guess learns
  if (isHost() && S?.phase === 'over' && S.hist[0]?.started) logGameLength('bingo', S.gid, bingoGuess(), S.hist[0].started);
}

function renderTop() {
  const host = isHost(), r = rd();
  $('roomTag').textContent = inRoom() && NET.code ? `🔑 ${NET.code}` : '';
  $('title').textContent = r && R.st.ph === 'play' ? `Round ${r.n} · Call ${r.calls.length}` : inRoom() ? '🎱 Bingo' : '🎱 Bingo';
  $('menuBtn').style.display = inRoom() ? '' : 'none';
  $('peopleBtn').style.display = inRoom() && NET.role !== 'screen' ? '' : 'none';
  $('peopleBtn').textContent = `👥${roster().length > 1 ? ' ' + roster().length : ''}`;
  const unclaimed = host && S.phase === 'play' ? checkCards().length : 0;
  $('checkBtn').style.display = host && S.rd ? '' : 'none';
  $('checkBtn').innerHTML = `👀${unclaimed ? `<b class="badge">${unclaimed}</b>` : ''}`;
  $('checkBtn').classList.toggle('alert', unclaimed > 0);
  $('screenBtn').style.display = host && R.st?.ph === 'play' ? '' : 'none';
  $('screenBtn').classList.toggle('on', bigScreen);
  $('soundBtn').textContent = sound ? '🔊' : '🔈';
  $('soundBtn').classList.toggle('on', sound);
  $('net').textContent = inRoom() && NET.status !== 'ok' && NET.role !== 'demo' ? '📶…' : '';
}

function renderBanner() {
  const el = $('banner');
  if (!inRoom() || isHost() || NET.role === 'demo' || !R.st) { el.innerHTML = ''; return; }
  const quiet = now() - R.stAt;
  if (quiet < HOST_QUIET) { el.innerHTML = ''; return; }
  if (R.st.ph === 'closed') { el.innerHTML = ''; return; }
  const imBackup = R.st.b === PID, canTake = NET.role === 'player' && (imBackup || quiet > ANYONE);
  const secs = Math.max(0, Math.ceil((TAKEOVER - quiet) / 1000));
  el.innerHTML = `<div class="banner">😴 We can’t hear the host (${esc(nameOf(R.st.h))}) right now.
    ${imBackup ? ` You’re the backup host: you’ll take over in ${secs} s.` : ' Hang on…'}
    ${canTake ? '<button class="btn small go" data-a="takeOver">👑 Take over as host</button>' : ''}</div>`;
}

function renderPlayers() {
  const el = $('players');
  const list = active();
  if (!inRoom() || list.length > MEDIA_MAX || !R.st || R.st.ph === 'lobby' || NET.role === 'screen') { el.innerHTML = ''; return; }
  const w = winnersNow();
  el.innerHTML = list.map((x) => {
    const win = w.find((y) => y.p === x.p);
    return `<div class="pl ${x.p === PID ? 'me' : ''} ${win ? 'won' : ''}"><span class="av" data-vid="${esc(x.p)}">${avatarHTML(x.u, '🙂')}</span><span>${esc(nameOf(x.p))}${mediaTags(x)}</span>${win ? `<span>${medal(win.pl)}</span>` : ''}</div>`;
  }).join('');
}

function renderStage() {
  const el = $('stage');
  if (!inRoom()) { el.innerHTML = menuHTML(); return; }
  if (!R.st) { el.innerHTML = `<div class="panel center"><h2>🔑 Room ${esc(NET.code)}</h2><p class="soft">${esc(NET.msg || 'Connecting…')}</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button></div></div>`; return; }
  if (NET.role === 'player' && (R.st.rej || []).includes(PID) && !meP()) { el.innerHTML = `<div class="panel center"><h2>😮 The room is full</h2><p class="soft">Room ${esc(NET.code)} already has ${MAX_PLAYERS} players.</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button></div></div>`; return; }
  const ph = R.st.ph;
  if (ph === 'lobby') { el.innerHTML = lobbyHTML(); return; }
  if (ph === 'between') { el.innerHTML = roundOverHTML(); return; }
  if (ph === 'over') { el.innerHTML = finalHTML(); return; }
  if (ph === 'closed') { el.innerHTML = `<div class="panel center"><h2>👋 The host closed the room</h2><p class="soft">Thanks for playing!</p><div class="row">${R.ro?.hist?.length ? '<button class="btn" data-a="open" data-v="report">📄 Winners report</button>' : ''}<button class="btn go" data-a="leave">🏠 Back</button></div></div>`; return; }
  el.innerHTML = playHTML();
}

// The BINGO button along the bottom.
function renderBar() {
  const el = $('bar');
  const me = meP(), r = rd();
  if (!inRoom() || !R.st || R.st.ph !== 'play' || !r || NET.role === 'screen' || !me || !me.c) { el.innerHTML = ''; el.className = ''; return; }
  const win = myWin();
  el.className = 'bar';
  if (me.o) { el.innerHTML = '<div class="barmsg">🙈 The host took you out of this game. Ask them to let you back in.</div>'; return; }
  if (win) { el.innerHTML = `<div class="barmsg won">${medal(win.pl)} BINGO! You got <b>${ord(win.pl)} place</b>${me.c > 1 ? ` with card ${win.k + 1}` : ''}!</div>`; return; }
  const pen = (R.st.pen || {})[PID] || 0;
  if (pen > r.calls.length) {
    const left = pen - r.calls.length;
    el.innerHTML = `<div class="barmsg">🙈 Not a bingo yet! Wait ${plural(left, 'more call')}, then you can try again.</div>`;
    return;
  }
  if (cfg().claim === 'auto') { el.innerHTML = '<div class="barmsg">🤖 Bingos are found automatically. Watch your card!</div>'; return; }
  const nudge = (R.st.ng || []).find(([p]) => p === PID);
  const closing = r.cl > 0;
  el.innerHTML = `${nudge ? `<div class="nudge">👀 Look closely at ${me.c > 1 ? `card ${nudge[1] + 1}` : 'your card'}…</div>` : ''}
    <button class="bingo ${nudge ? 'pulse' : ''}" data-a="claim" ${claimBusy ? 'disabled' : ''}>🎉 BINGO!${closing ? '<small>Last chance!</small>' : ''}</button>`;
}
let claimBusy = false;

/* ───────── screens ───────── */
function menuHTML() {
  const resume = loadJSON(K.host), last = loadJSON(K.last);
  const canResume = resume?.S && now() - resume.at < 12 * 3600e3;
  const canBack = !canResume && last?.code && last.role !== 'host' && now() - last.at < 12 * 3600e3;
  return `<div class="panel">
    <h2 class="title">🎱 Bingo</h2><p class="soft center">Listen for the calls, mark your card, and shout BINGO!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="20" placeholder="Name" autocomplete="off"></div>`}
    ${canResume ? `<button class="big go" data-a="resume">▶️ Back to my room ${esc(resume.S.code)}<small>You’re the host. Everyone’s still there.</small></button>` : ''}
    ${canBack ? `<button class="big go" data-a="rejoin" data-v="${esc(last.code)}">↩️ Back to room ${esc(last.code)}<small>${last.role === 'screen' ? 'As a big screen' : 'Same cards as before'}</small></button>` : ''}
    <button class="big ${canResume || canBack ? '' : 'go'}" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room<small>You call the numbers. Up to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    <p class="center" style="margin:16px 0 6px">…or join a room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="CODE" maxlength="5" autocapitalize="characters" autocomplete="off" class="codein">
      <button class="btn go" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="menugrid">
      <button class="big" data-a="screen">📺 Big screen<small>Show the calls on a TV or a shared screen</small></button>
      <button class="big" data-a="open" data-v="help">❓ How to play<small>And tips for hosts</small></button>
      <button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round with a coach</small></button>
      <button class="big" data-a="open" data-v="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="open" data-v="reports">📄 Past reports<small>Winners of games you hosted</small></button>
      <button class="big" data-a="open" data-v="custom">✏️ My boards<small>Make your own, or upload an Excel file</small></button>
    </div>
    <div class="row"><span class="soft">Look:</span>${seg(LOOKS, localStorage.getItem(K.look) || 'fun', 'look')}</div>
    <div class="row"><a class="btn gray" href="../">🏠 All games</a></div></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Optional. Same name and PIN in every James Games game. Guests can play too.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
const seg = (opts, cur, a, dis = false) => `<div class="seg">${opts.map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-a="${a}" data-v="${v}" ${dis ? 'disabled' : ''}>${label}</button>`).join('')}</div>`;
const labelOf = (opts, v) => (opts.find((o) => o[0] === v) || [, '?'])[1];

function patternMini(id, seed) {
  const real = id === 'mystery' ? null : E.patternById(id);
  const m = real ? real.masks[0] : 0;
  return `<span class="mini">${Array.from({ length: 25 }, (_, i) => `<i class="${id === 'mystery' ? 'q' : m & (1 << i) ? 'on' : ''}"></i>`).join('')}</span>`;
}
const patInfo = (id) => (id === 'mystery' ? E.MYSTERY : E.patternById(id));
// The mystery pattern is a secret until someone wins with it.
const shownPat = (r) => (r.pat === 'mystery' && (R.st?.w || []).length ? E.realPattern(r.pat, r.seed) : r.pat);

// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  theme: 'What the squares on everyone’s cards show, like numbers, animals or sports teams. The host calls things from this theme one at a time.',
  pool: 'This theme has lots of choices in each column. “15 per column” uses just 15 of them, so the game is quicker. “All of them” uses every one, so the game takes longer.',
  pattern: 'The shape you have to fill on your card to win, like a line or the four corners. With “Mystery pattern”, the shape is a secret until someone wins.',
  winners: 'How many people can win each round. 1 means the round ends at the first bingo. 3 means 1st, 2nd and 3rd place. “Keep going” means the round goes on until the host ends it.',
  claim: `🙋 Players call it: when you get the pattern, tap 🎉 BINGO! fast. Tapping it when you don’t have bingo means you sit out ${PEN_CALLS} calls.\n🤖 Automatic: the game spots every bingo for you.`,
  hint: 'If you have a bingo but haven’t tapped BINGO, the game gives you a hint after this many more calls: it says to look closely at your card. “Off” means no hint.',
  marks: '✋ Tap squares: you tap each square yourself when it’s called.\n🤖 Auto-mark: squares get marked for you.\n🤷 Each player picks: everyone chooses for themselves.',
  auto: 'How the calls come. “I tap” means the host taps for each new call. A number of seconds means a new call comes by itself that often.',
  free: 'When this is On, the square in the middle of every card is free, so it already counts as marked. When it’s Off, you need it called like the rest.',
  cards: 'How many bingo cards each player gets. More cards means more chances to win, but more to watch! The host can give some people more, or 0 to just watch.',
  media: `Whether players can turn on their mic and camera to see and hear each other. It only works in rooms of up to ${MEDIA_MAX} players.`,
  look: '🎈 Fun: bright colors.\n💼 Clean: plain and simple, good for work or school.',
  myMarks: '🤖 Auto-mark: your squares get marked for you.\n✋ I’ll tap: you tap each square yourself when it’s called.',
};

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// The host decides when to stop, so this guesses 3 rounds. A round: the calls until the winners are found (from
// test games: CALLS, out of 75 things to call, for 1, 4, 16, 64 and 256 cards in play), one call every few seconds.
const CALLS = { line: [40, 31, 23, 18, 13], two: [49, 40, 34, 30, 25], corners: [62, 48, 37, 29, 23], x: [67, 60, 53, 47, 39],
  plus: [68, 59, 51, 45, 39], frame: [71, 67, 63, 59, 55], stamp: [45, 32, 24, 18, 13], t: [67, 60, 52, 44, 40], l: [68, 61, 53, 48, 41],
  blackout: [73, 70, 68, 65, 62], mystery: [62, 53, 46, 40, 34] };
const GUESS_ROUNDS = 3;
function lengthGuess(c, players, cards, th) {
  const poolN = th.cols.reduce((n, col) => n + (c.pool && col.items.length > c.pool ? c.pool : col.items.length), 0) || 75;
  const t = CALLS[c.pattern] || CALLS.line, at = Math.min(4, Math.max(0, Math.log(Math.max(1, cards)) / Math.log(4)));
  const i = Math.min(3, Math.floor(at)), first = (t[i] + (t[i + 1] - t[i]) * (at - i)) * poolN / 75;
  const calls = Math.round(Math.min(poolN, first * (c.winners === 1 ? 1 : c.winners === 3 ? 1.3 : 1.6)));
  const callSec = c.auto || 8;   // 👆 the host taps: about 8 s a call
  const roundSec = 4 + calls * callSec + (c.claim === 'auto' ? 4 : 6) + 40;   // + the winners, and setting up the next round
  return {
    minutes: GUESS_ROUNDS * roundSec / 60, players,
    key: `pat=${c.pattern}|pool=${poolN}|win=${c.winners}|call=${c.auto}|cards=${c.cards}`,
    how: `About ${GUESS_ROUNDS} rounds (the host decides when to stop) of about ${Math.max(1, Math.round(roundSec / 60))} min each: about ${calls} calls, one every ${callSec} seconds, with ${players} ${players === 1 ? 'player' : 'players'} and ${cards} ${cards === 1 ? 'card' : 'cards'}.`,
  };
}
function bingoGuess() {
  const withCards = active().filter((x) => x.c > 0);
  return lengthGuess(cfg(), withCards.length, withCards.reduce((n, x) => n + x.c, 0), lobbyTheme());
}
function lobbyHTML() {
  const host = isHost(), c = cfg(), L = roster(), th = lobbyTheme(), me = meP();
  const share = `<div class="row"><button class="btn gray small" data-a="share">📤 Share link</button>${host ? '<button class="btn gray small" data-a="open" data-v="people">👥 Players &amp; cards</button>' : ''}</div>`;
  const names = L.slice(0, 40).map((x) => `<span class="chip">${avatarHTML(x.u, '🙂')} ${esc(x.n)}${x.p === R.st.h ? ' 👑' : ''}${x.p === R.st.b ? ' ⭐' : ''}${x.c !== c.cards ? ` <small>${x.c === 0 ? '👀' : `🎫×${x.c}`}</small>` : ''}</span>`).join('') + (L.length > 40 ? `<span class="chip">+ ${L.length - 40} more</span>` : '');
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  const head = `<div class="panel center">${GAME_TAG}<h2>🔑 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p class="soft">Everyone opens <b>James Games → Bingo</b> and types this code.</p>${share}
    <p><b>${plural(L.length, 'player')}</b> <span class="soft">(up to ${MAX_PLAYERS})</span></p><div class="chips">${names}</div>${timeEstimate('bingo', bingoGuess())}${media}</div>`;
  if (NET.role === 'screen') return head + `<div class="panel center"><p class="soft">📺 This screen will show the calls when the game starts.</p><p>${th.emoji} ${esc(th.name)} · ${patInfo(c.pattern).emoji} ${esc(patInfo(c.pattern).name)}</p><div class="row"><button class="btn gray small" data-a="leave">🚪 Leave</button></div></div>`;
  if (!host) {
    return head + `<div class="panel center">
      <p>${me ? `✅ You’re in! You’ll get <b>${me.c === 0 ? 'no cards (just watching)' : plural(me.c, 'card')}</b>.` : '⏳ Joining…'}</p>
      <p>${th.emoji} <b>${esc(th.name)}</b> · ${patternMini(c.pattern)} <b>${esc(patInfo(c.pattern).name)}</b></p>
      <p class="soft">${esc(patInfo(c.pattern).desc)}</p>
      ${c.marks === 'choose' ? `<div class="row"><span>${tip('Marking:', CFG_HELP.myMarks, 'Marking')}</span>${seg([['auto', '🤖 Auto-mark'], ['tap', '✋ I’ll tap']], markMode(), 'myMarks')}</div>` : ''}
      <p class="soft">⏳ Waiting for the host to start…</p>
      ${lobbyHelpButton('open', 'help')}${inviteButton(NET.code)}
      ${settingsList([
        { label: '🎨 Theme', value: `${th.emoji} ${esc(th.name)}`, text: CFG_HELP.theme },
        th.cols.some((col) => col.items.length > 15) && { label: '🎯 Teams per column', value: labelOf(POOLS, c.pool), text: CFG_HELP.pool },
        { label: '🏁 Pattern to win', value: esc(patInfo(c.pattern).name), text: CFG_HELP.pattern },
        { label: '🏆 Winners per round', value: labelOf(WINNERS, c.winners), text: CFG_HELP.winners },
        { label: '🎉 Who calls BINGO?', value: labelOf(CLAIMS, c.claim), text: CFG_HELP.claim },
        c.claim === 'tap' && { label: '👀 Hint for a missed bingo', value: labelOf(HINTS, c.hint), text: CFG_HELP.hint },
        { label: '✋ Marking squares', value: labelOf(MARKS, c.marks), text: CFG_HELP.marks },
        { label: '⏱️ Next call', value: labelOf(CALL_TIMES, c.auto), text: CFG_HELP.auto },
        { label: '⭐ Free middle square', value: c.free ? 'On' : 'Off', text: CFG_HELP.free },
        { label: '🎫 Cards each', value: String(c.cards), text: CFG_HELP.cards },
        { label: '🎤 Mic &amp; camera', value: c.media ? 'On' : 'Off', text: CFG_HELP.media },
        { label: '🎈 Look', value: labelOf(LOOKS, c.look), text: CFG_HELP.look },
      ])}
      <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div></div>`;
  }
  return head + `<div class="panel">${lobbyHelpButton('open', 'help')}${inviteButton(NET.code)}${settingsHTML(false)}
    <div class="row"><button class="btn go big1" data-a="start">▶️ Start!</button></div>
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Close the room</button></div></div>`;
}

// The host's settings (in the lobby, and between rounds).
function settingsHTML(between) {
  const c = S.cfg, customs = loadJSON(K.custom) || [];
  const themeBtn = (t, v, cur) => `<button class="tbtn ${cur ? 'on' : ''}" data-a="theme" data-v="${esc(v)}"><span class="te">${t.emoji}</span><span>${esc(t.name)}</span></button>`;
  const big = (c.theme === 'custom' ? S.custom : E.themeById(c.theme))?.cols.some((col) => col.items.length > 15);
  return `<h3>${between ? '⚙️ Next round' : '⚙️ Set up the game'}</h3>
    <h4>${tip('🎨 Theme', CFG_HELP.theme)}</h4>
    <div class="tgrid">${THEMES.map((t) => themeBtn(t, t.id, c.theme === t.id)).join('')}
      ${customs.map((x) => themeBtn({ emoji: '✏️', name: x.theme.name }, 'custom:' + x.id, c.theme === 'custom' && S.custom?.localId === x.id)).join('')}
      <button class="tbtn" data-a="open" data-v="custom"><span class="te">➕</span><span>Make your own</span></button>
      <button class="tbtn" data-a="upload"><span class="te">📂</span><span>Upload Excel</span></button></div>
    ${c.theme === 'custom' && S.custom ? `<div class="imp ok"><b>✏️ ${esc(S.custom.name)}</b>${boardSummaryHTML(S.custom)}<div class="row"><button class="btn small gray" data-a="open" data-v="preview">👀 Sample card</button><button class="btn small gray" data-a="editBoard" data-v="${esc(S.custom.localId || '')}">✏️ Edit</button></div></div>`
      : `<p class="soft small">${esc(lobbyTheme().blurb || lobbyTheme().cols.map((x) => x.name).join(' · '))}</p>`}
    ${big ? `<div class="step"><span>${tip('🎯 Teams per column', CFG_HELP.pool)}</span>${seg(POOLS, c.pool, 'cfg:pool')}</div><p class="soft small">“All of them” makes the game longer.</p>` : ''}
    <h4>${tip('🏁 Pattern to win', CFG_HELP.pattern)}</h4>
    <div class="pgrid">${[...E.PATTERNS, E.MYSTERY].map((p) => `<button class="pbtn ${c.pattern === p.id ? 'on' : ''}" data-a="cfg:pattern" data-v="${p.id}">${patternMini(p.id)}<span>${p.name}</span></button>`).join('')}</div>
    <p class="soft small">${esc(patInfo(c.pattern).desc)}</p>
    <div class="step"><span>${tip('🏆 Winners per round', CFG_HELP.winners)}</span>${seg(WINNERS, c.winners, 'cfg:winners')}</div>
    <div class="step"><span>${tip('🎉 Who calls BINGO?', CFG_HELP.claim)}</span>${seg(CLAIMS, c.claim, 'cfg:claim')}</div>
    ${c.claim === 'tap' ? `<div class="step"><span>${tip('👀 Hint for a missed bingo', CFG_HELP.hint)}</span>${seg(HINTS, c.hint, 'cfg:hint')}</div>` : ''}
    <div class="step"><span>${tip('✋ Marking squares', CFG_HELP.marks)}</span>${seg(MARKS, c.marks, 'cfg:marks')}</div>
    <div class="step"><span>${tip('⏱️ Next call', CFG_HELP.auto)}</span>${seg(CALL_TIMES, c.auto, 'cfg:auto')}</div>
    <div class="step"><span>${tip('⭐ Free middle square', CFG_HELP.free)}</span>${seg([[true, 'On'], [false, 'Off']], c.free, 'cfg:free')}</div>
    <div class="step"><span>${tip('🎫 Cards each', CFG_HELP.cards)}</span><span class="stepper"><button class="btn small gray" data-a="allCards" data-v="-1">−</button><b>${c.cards}</b><button class="btn small gray" data-a="allCards" data-v="1">+</button></span></div>
    <p class="soft small">Give some people more (or 0 to just watch) in 👥 Players.</p>
    <div class="step"><span>${tip('🎤 Mic &amp; camera', CFG_HELP.media)}</span>${seg([[true, 'On'], [false, 'Off']], c.media, 'cfg:media')}</div>
    <p class="soft small">${active().length > MEDIA_MAX ? `Off automatically with more than ${MEDIA_MAX} players: use Teams or Zoom for a big group.` : `Only in rooms of up to ${MEDIA_MAX} players.`}</p>
    <div class="step"><span>${tip('🎈 Look', CFG_HELP.look)}</span>${seg(LOOKS, c.look, 'cfg:look')}</div>`;
}

function callBoxHTML(big) {
  const r = rd(), th = roundTheme(r);
  const last = r.calls[r.calls.length - 1];
  const total = E.poolSize(E.makePool(th, r.seed, r.po));
  const cur = last == null ? `<div class="callnow wait">${r.paused && !cfg().auto ? (isHost() ? 'Tap ▶️ Next call to begin!' : 'Get ready…') : 'Get ready…'}</div>` : callHTML(th, last, true);
  const recent = r.calls.slice(-6, -1).reverse().map((ref) => `<span class="rc" style="--c:${th.cols[E.colOf(ref)].color}">${esc(shortCall(th, ref))}</span>`).join('');
  const nx = r.nx && !r.paused ? Math.ceil(Math.max(0, r.nx - (now() - R.stAt)) / 1000) : 0;
  return `<div class="callbox ${big ? 'big' : ''}">
    <div class="callhead"><span>${patternMini(shownPat(r))} <b>${shownPat(r) !== r.pat ? '❓ ' : ''}${esc(patInfo(shownPat(r)).name)}</b></span><span class="soft">Call ${r.calls.length} of ${total}</span>${nx ? `<span class="pill" id="nx">Next in ${nx}</span>` : r.paused && cfg().auto ? '<span class="pill">⏸️ Paused</span>' : ''}</div>
    ${cur}
    ${recent ? `<div class="recent"><span class="soft">Before:</span> ${recent}</div>` : ''}
    <div class="row"><button class="btn gray small" data-a="open" data-v="calls">📋 All calls</button>${r.calls.length ? '<button class="btn gray small" data-a="again">🔁 Say it again</button>' : ''}</div>
  </div>`;
}
function callHTML(th, ref, huge) {
  const it = E.item(th, ref), col = th.cols[E.colOf(ref)];
  return `<div class="callnow ${huge ? 'huge' : ''}" style="--c:${col.color}"><span class="ccol">${th.numbers ? esc(col.name) : `${esc(col.emoji)} ${esc(col.name)}`}</span>
    ${th.numbers ? `<span class="cnum">${esc(it.t)}</span>` : `${it.e ? `<span class="cemo">${it.e}</span>` : ''}<span class="ctext">${esc(it.c || it.t)}</span>${it.s && !it.c ? `<span class="csub">${esc(it.s)}</span>` : ''}`}</div>`;
}
const shortCall = (th, ref) => { const it = E.item(th, ref); return th.numbers ? `${th.cols[E.colOf(ref)].name}${it.t}` : `${it.e ? it.e + ' ' : ''}${it.c || it.t}`; };

function hostControlsHTML() {
  const r = S.rd, c = S.cfg, found = checkCards();
  const closing = r.closingAt ? Math.ceil((r.closingAt - now()) / 1000) : 0;
  return `<div class="panel hostbox">
    ${closing ? `<p class="note">🏁 Round ending in a few seconds (anyone else with a bingo on this call can still call it).</p>` : ''}
    <div class="row">
      <button class="btn go big1" data-a="next" ${r.closingAt ? 'disabled' : ''}>▶️ Next call</button>
      ${c.auto ? `<button class="btn ${r.paused ? 'go' : 'gray'}" data-a="pause">${r.paused ? '▶️ Auto' : '⏸️ Pause'}</button>` : ''}
    </div>
    <div class="step"><span>⏱️ Calls</span>${seg(CALL_TIMES, c.auto, 'live:auto')}</div>
    <div class="row">
      <button class="btn ${found.length ? 'warn' : 'gray'}" data-a="open" data-v="check">👀 Check cards${found.length ? ` <b>${found.length} have bingo!</b>` : ''}</button>
      <button class="btn gray" data-a="open" data-v="endRound">🏁 End round</button>
    </div></div>`;
}

function winnersHTML(w) {
  if (!w.length) return '';
  return `<div class="winners">${w.map((x) => `<span class="wchip">${medal(x.pl)} ${esc(x.p === PID ? 'You' : x.nm)}</span>`).join('')}</div>`;
}

function playHTML() {
  const host = isHost(), r = rd(), me = meP();
  const cards = NET.role === 'screen' ? [] : myCards();
  const showBoard = NET.role === 'screen' || (host && bigScreen) || !cards.length;
  let h = '', cardsH = '';
  if (host) h += hostControlsHTML();
  h += callBoxHTML(NET.role === 'screen' || (host && bigScreen));
  h += winnersHTML(winnersNow());
  if (showBoard) h += boardHTML(r, roundTheme(r), true);
  if (!showBoard || (host && !bigScreen && cards.length)) {
    if (cards.length) {
      const mode = markMode();
      if (cfg().marks === 'choose') h += `<div class="row small">${seg([['auto', '🤖 Auto-mark'], ['tap', '✋ I’ll tap']], mode, 'myMarks')}</div>`;
      cardsH = `<div class="cards n${Math.min(cards.length, 4)}">${cards.map((cells, k) => cardHTML(cells, k, mode)).join('')}</div>`;
    }
  }
  // One card on a wide screen: the call on the left and a big card on the right.
  h = cardsH && cards.length === 1 && !showBoard ? `<div class="playgrid"><div class="side">${h}</div>${cardsH}</div>` : h + cardsH;
  if (!host && me && !me.c && NET.role === 'player') h += '<p class="soft center">👀 You’re watching this round (no cards).</p>';
  return h;
}

function cardHTML(cells, k, mode) {
  const r = rd(), th = roundTheme(r), won = myWin()?.k === k;
  const secret = shownPat(r) === 'mystery' && !won, pat = E.realPattern(r.pat, r.seed);
  const called = new Set(r.calls);
  const marked = mode === 'auto' ? called : myMarks(k);
  const st = E.status(cells, won ? called : marked, secret ? 'blackout' : pat);
  const showNeed = !secret && st.away === 1;
  const lastRef = r.calls[r.calls.length - 1];
  const long = th.cols.some((c) => c.items.some((s) => String(s).split('|')[0].length > 12));
  const cellHTML = (ref, i) => {
    if (ref === E.FREE) return `<div class="cell free marked"><span class="ce">⭐</span><span class="ct">FREE</span></div>`;
    const it = E.item(th, ref), isMarked = marked.has(ref);
    const cls = ['cell', isMarked ? 'marked' : '', ref === lastRef && mode === 'auto' ? 'fresh' : '', (st.away === 0 || won) && st.mask & (1 << i) ? 'win' : '', showNeed && st.mask & (1 << i) && !isMarked ? 'need' : ''].join(' ');
    const inner = cellInner(th, it);
    return mode === 'tap' ? `<button class="${cls}" data-a="mark" data-v="${k}:${i}">${inner}</button>` : `<div class="${cls}">${inner}</div>`;
  };
  const head = th.cols.map((c) => `<div class="ch" style="--c:${c.color}">${th.numbers ? esc(c.name) : `<span>${esc(c.emoji)}</span><small>${esc(c.name)}</small>`}</div>`).join('');
  const foot = won ? `${medal(myWin().pl)} BINGO!` : secret ? '❓ Secret pattern' : st.away === 0 ? '🎉 BINGO! Tap the button!' : st.away === 1 ? '🔥 1 away!' : `${st.away} to go`;
  return `<div class="card ${long ? 'long' : ''} ${won ? 'won' : secret ? '' : st.away === 0 ? 'hasbingo' : st.away === 1 ? 'near' : ''}">
    <div class="chead">${head}</div><div class="cgrid">${cells.map(cellHTML).join('')}</div>
    <div class="cfoot">${myCards().length > 1 ? `Card ${k + 1} · ` : ''}${foot}</div></div>`;
}

// Everything that can be called, by column, with the called ones lit up.
function boardHTML(r, th, inline) {
  const pool = E.makePool(th, r.seed, r.po), called = new Set(r.calls), last = r.calls[r.calls.length - 1];
  return `<div class="board ${inline ? 'inline' : ''} ${th.numbers ? 'nums' : ''}">${pool.map((refs, c) => `<div class="bcol"><div class="ch" style="--c:${th.cols[c].color}">${esc(th.cols[c].emoji)} ${th.numbers ? '' : esc(th.cols[c].name)}</div>
    ${refs.map((ref) => { const it = E.item(th, ref); return `<div class="bi ${called.has(ref) ? 'on' : ''} ${ref === last ? 'last' : ''}" style="--c:${th.cols[c].color}">${th.numbers ? esc(it.t) : `${it.e ? it.e + ' ' : ''}${esc(it.c || it.t)}`}</div>`; }).join('')}</div>`).join('')}</div>`;
}

function roundOverHTML() {
  const h = R.ro?.hist || [], last = h[h.length - 1];
  const host = isHost();
  let out = `<div class="panel center"><h2>🏁 Round ${last ? last.n : ''} is over!</h2>`;
  if (last) {
    out += `<p class="soft">${esc(last.thName)} · ${esc(last.patName)} · ${plural(last.calls.length, 'call')}</p>`;
    out += last.w.length ? `<div class="podium">${last.w.map((w) => `<div class="pod">${medal(w.pl)} <b>${esc(w.p === PID ? 'You' : w.nm)}</b> <span class="soft">${ord(w.pl)} · card ${w.k + 1} · call ${w.at}</span></div>`).join('')}</div>` : '<p>Nobody got BINGO this round.</p>';
  }
  out += `<p class="soft">${plural(h.length, 'round')} played so far.</p>
    <div class="row"><button class="btn gray small" data-a="open" data-v="report">📄 Report</button></div></div>`;
  if (host) out += `<div class="panel">${settingsHTML(true)}<div class="row"><button class="btn go big1" data-a="start">▶️ Next round</button><button class="btn gray" data-a="open" data-v="finish">🏁 Finish the game</button></div></div>`;
  else out += '<p class="soft center">⏳ Waiting for the host to start the next round…</p>';
  return out;
}

function finalHTML() {
  const h = R.ro?.hist || [];
  const tally = new Map();
  for (const r of h) for (const w of r.w) { const t = tally.get(w.p) || { nm: w.nm, firsts: 0, bingos: 0 }; t.bingos++; if (w.pl === 1) t.firsts++; tally.set(w.p, t); }
  const top = [...tally.entries()].sort((a, b) => b[1].firsts - a[1].firsts || b[1].bingos - a[1].bingos).slice(0, 10);
  return `<div class="panel center"><h2>🎉 Game over!</h2><p class="soft">${plural(h.length, 'round')} · ${plural(roster().length, 'player')}</p>
    ${top.length ? `<div class="podium">${top.map(([p, t], i) => `<div class="pod">${i < 3 ? medal(i + 1) : '🎫'} <b>${esc(p === PID ? 'You' : t.nm)}</b> <span class="soft">${plural(t.firsts, 'win')}${t.bingos > t.firsts ? `, ${plural(t.bingos, 'bingo')} in all` : ''}</span></div>`).join('')}</div>` : '<p>No winners this time.</p>'}
    ${friendButton(roster().filter((x) => x.u).map((x) => ({ userId: x.u, name: x.n })))}
    ${reportNote()}
    <div class="row"><button class="btn go" data-a="open" data-v="report">📄 Winners report</button></div>
    <div class="row">${isHost() ? '<button class="btn" data-a="newGame">🔄 New game, same room</button>' : ''}<button class="btn gray" data-a="leave">🚪 Leave</button></div></div>`;
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft small">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  return { sending: '<p class="soft small">📊 Saving to your stats…</p>', sent: '<p class="soft small">📊 Saved to your stats!</p>', later: '<p class="soft small">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}

/* ───────── windows on top ───────── */
let modalKey = '';
function renderModal() {
  const box = $('modal');
  if (!ui) { box.classList.add('hidden'); modalKey = ''; return; }
  // Don't redraw a window while someone is typing in it.
  const typing = box.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (typing && modalKey === ui) return;
  if (['custom', 'stats', 'imported', 'preview'].includes(ui) && modalKey === ui) return;
  modalKey = ui;
  box.classList.remove('hidden');
  const html = { menu: menuModal, people: peopleModal, check: checkModal, calls: callsModal, help: helpModal, report: reportModal, reports: reportsModal,
    custom: customModal, imported: importedModal, preview: previewModal, stats: () => '<h2>📊 Stats</h2><div id="statsBox"><p class="soft">Loading…</p></div><div class="row"><button class="btn" data-a="close">👍 OK</button></div>',
    leave: () => GAME_TAG + confirmHTML(!isHost() ? 'Leave this game?' : S.backupPid && S.phase !== 'over' ? `${esc(nameOf(S.backupPid))} will become the host, and the game goes on without you.` : 'Close the room? Everyone’s game will stop (the report is saved on this device).', 'leave', isHost() && !(S.backupPid && S.phase !== 'over') ? '🚪 Close it' : '🚪 Leave'),
    endRound: () => confirmHTML('End this round now?', 'endRound', '🏁 End round'),
    finish: () => confirmHTML('Finish the game? You’ll see the final winners and the report.', 'finish', '🏁 Finish'),
  }[ui];
  $('modalBox').innerHTML = html ? html() : '';
  if (ui === 'stats') loadStats();
}
const confirmHTML = (text, a, yes) => `<h2>🤔 Are you sure?</h2><p>${esc(text)}</p><div class="row"><button class="btn gray" data-a="close">↩️ No</button><button class="btn warn" data-a="${a}">${yes}</button></div>`;

function menuModal() {
  return `${GAME_TAG}<h2>☰ Menu</h2>
    <div class="col">
      <button class="btn" data-a="close">▶️ Back to the game</button>
      <button class="btn gray" data-a="open" data-v="help">❓ How to play</button>
      ${R.ro?.hist?.length ? '<button class="btn gray" data-a="open" data-v="report">📄 Winners report</button>' : ''}
      ${isHost() && R.st?.ph === 'play' ? '<button class="btn gray" data-a="open" data-v="finish">🏁 Finish the game</button>' : ''}
      <button class="btn gray" data-a="share">📤 Share the room link</button>
      <button class="btn warn" data-a="askLeave">🚪 ${isHost() ? 'Close the room' : 'Leave the game'}</button>
    </div><p class="soft small center">Room ${esc(NET.code)}${isHost() ? ' · you’re the host 👑' : R.st?.b === PID ? ' · you’re the backup host ⭐' : ''}</p>`;
}

function peopleModal() {
  const host = isHost(), L = roster(), st = R.st, c = cfg();
  const f = form.search.trim().toLowerCase();
  const list = f ? L.filter((x) => x.n.toLowerCase().includes(f)) : L;
  const w = winnersNow();
  const row = (x) => {
    const tags = `${x.p === st.h ? ' <span class="tag">👑 host</span>' : ''}${x.p === st.b ? ' <span class="tag">⭐ backup</span>' : ''}${x.p === PID ? ' <span class="tag">you</span>' : ''}${x.o ? ' <span class="tag">🙈 out</span>' : ''}`;
    const win = w.find((y) => y.p === x.p);
    const ctl = host ? `<span class="stepper"><button class="btn small gray" data-a="cards" data-v="${esc(x.p)}:-1" aria-label="Fewer cards">−</button><b title="cards">🎫${x.c}</b><button class="btn small gray" data-a="cards" data-v="${esc(x.p)}:1" aria-label="More cards">+</button></span>
      ${x.p !== st.h ? `<button class="btn small ${x.p === st.b ? 'go' : 'gray'}" data-a="backup" data-v="${esc(x.p)}" title="Backup host">⭐</button><button class="btn small gray" data-a="handOver" data-v="${esc(x.p)}" title="Make them the host">👑</button>
      <button class="btn small ${x.o ? 'go' : 'gray'}" data-a="${x.o ? 'letIn' : 'kick'}" data-v="${esc(x.p)}">${x.o ? '↩️ Back in' : '✖ Out'}</button>` : ''}`
      : `<span class="soft">🎫${x.c}</span>`;
    return `<div class="prow2"><span class="av">${avatarHTML(x.u, '🙂')}</span><span class="nm">${esc(x.n)}${win ? ' ' + medal(win.pl) : ''}${tags}${mediaTags(x)}</span>${ctl}</div>`;
  };
  return `<h2>👥 Players (${L.length})</h2>
    ${host ? `<p class="soft small">🎫 cards each · ⭐ backup host (takes over if you leave) · 👑 hand over hosting · ✖ take out of the game</p>
      <div class="step"><span>🎫 Everyone</span><span class="stepper"><button class="btn small gray" data-a="allCards" data-v="-1">−</button><b>${c.cards}</b><button class="btn small gray" data-a="allCards" data-v="1">+</button></span></div>
      ${!st.b ? '<p class="note">⭐ Tip: pick a backup host, so the game keeps going if your device drops.</p>' : ''}` : ''}
    ${L.length > 8 ? `<input data-f="search" value="${esc(form.search)}" placeholder="🔎 Find a name" class="search">` : ''}
    <div class="plist">${list.slice(0, 300).map(row).join('')}</div>
    <div class="row"><button class="btn" data-a="close">👍 Done</button></div>`;
}

function checkModal() {
  if (!isHost() || !S.rd) return '<p>Nothing to check.</p><div class="row"><button class="btn" data-a="close">OK</button></div>';
  const r = S.rd, found = checkCards(), near = nearCount();
  const nm = (p) => esc(S.players.find((x) => x.p === p)?.n || '?');
  const cards = (p) => S.players.find((x) => x.p === p)?.c || 1;
  const pat = E.realPattern(r.pat, r.seed);
  return `<h2>👀 Who has bingo?</h2>
    <p class="soft small">Your device checks every card against the calls. Players can’t see this.${r.pat === 'mystery' ? ` Secret pattern: <b>${esc(E.patternById(pat).name)}</b>.` : ''}</p>
    <h3>🎉 Has BINGO, hasn’t called it (${found.length})</h3>
    ${found.length ? found.map((f) => `<div class="prow2"><span class="nm"><b>${nm(f.p)}</b>${cards(f.p) > 1 ? ` · card ${f.k + 1}` : ''} <span class="soft">since call ${f.done} (${plural(r.calls.length - f.done, 'call')} ago)</span>${r.nudged[f.p] != null ? ' <span class="tag">👋 hinted</span>' : ''}</span>
      <button class="btn small gray" data-a="nudge" data-v="${esc(f.p)}:${f.k}">👋 Hint</button><button class="btn small go" data-a="award" data-v="${esc(f.p)}">🏆 Award</button></div>`).join('') : '<p class="soft">Nobody right now.</p>'}
    <h3>🔥 One away (${near.length})</h3>
    <p class="soft small">${near.length ? near.slice(0, 30).map((x) => nm(x.p)).join(', ') + (near.length > 30 ? ` and ${near.length - 30} more` : '') : 'Nobody yet.'}</p>
    <h3>🏆 Winners this round (${r.winners.length})</h3>
    ${r.winners.map((w) => `<div class="prow2"><span class="nm">${medal(w.pl)} <b>${esc(w.nm)}</b> <span class="soft">${w.by === 'claim' ? `called it on call ${w.at} (had it since call ${w.done})` : w.by === 'auto' ? `automatic, call ${w.at}` : `awarded on call ${w.at}`}</span></span><button class="btn small gray" data-a="undoWin" data-v="${esc(w.p)}">↩️ Undo</button></div>`).join('') || '<p class="soft">None yet.</p>'}
    <div class="row"><button class="btn" data-a="close">👍 Done</button></div>`;
}

function callsModal() {
  const r = rd();
  if (!r) return '<div class="row"><button class="btn" data-a="close">OK</button></div>';
  const th = roundTheme(r);
  return `<h2>📋 Called so far (${r.calls.length})</h2>${boardHTML(r, th, false)}
    <p class="soft small">In the order they were called: ${r.calls.map((ref) => esc(shortCall(th, ref))).join(' · ') || 'none yet'}</p>
    <div class="row"><button class="btn" data-a="close">👍 OK</button></div>`;
}

function helpModal() {
  return `<h2>❓ How to play Bingo</h2>
    <p>🎫 You get a card with 25 squares. The host <b>calls</b> things one at a time (and your device reads them out loud 🔊).</p>
    <p>✋ When something on your card is called, it gets marked (or you tap it, if you mark by hand).</p>
    <p>🏁 Make the <b>pattern</b> shown at the top, like a line or four corners, then tap <b>🎉 BINGO!</b> fast!</p>
    <p>🙈 Tapping BINGO when you don’t have it means waiting ${PEN_CALLS} calls before you can try again.</p>
    <h3>👑 For hosts</h3>
    <p>• Pick a theme (or ✏️ make your own with 5 categories), a pattern, and how many winners each round.</p>
    <p>• 👥 Players: give people more cards (0 = just watching), take someone out, pick a ⭐ <b>backup host</b>, or 👑 hand over hosting.</p>
    <p>• ⭐ The backup host has a copy of everything. If you leave, it takes over at once. If your device drops, it takes over after about ${TAKEOVER / 1000} seconds and the game keeps going.</p>
    <p>• 👀 shows who has bingo but hasn’t noticed. Give them a 👋 hint or 🏆 award it.</p>
    <p>• 📺 Big screen: open Bingo on a TV or shared screen and tap 📺 Big screen with the room code, or tap 📺 in the top bar.</p>
    <p>• 📄 The winners report (CSV for Excel, or print/PDF) is saved on your device after every round.</p>
    <p>• Big games: up to ${MAX_PLAYERS} players. Use a laptop for the host, and Teams or Zoom for talking (mic and camera here are for up to ${MEDIA_MAX}).</p>
    <div class="row"><button class="btn" data-a="close">👍 Got it</button></div>`;
}

/* ───────── winners report ───────── */
function reportData() {
  if (uiArg?.hist) return uiArg;
  const ro = R.ro;
  return ro ? { gid: ro.gid, code: NET.code, started: ro.started, hist: ro.hist || [], players: ro.players.length } : { hist: [] };
}
const fmtTime = (t) => (t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const howWon = (w) => (w.by === 'claim' ? 'Called BINGO' : w.by === 'auto' ? 'Automatic' : 'Awarded by host');
function reportModal() {
  const d = reportData();
  const rows = d.hist.map((h) => `<tr><td>${h.n}</td><td>${esc(h.thName)}<br><span class="soft">${esc(h.patName)}</span></td><td>${h.w.length ? h.w.map((w) => `${medal(w.pl)} <b>${esc(w.nm)}</b> <span class="soft">card ${w.k + 1}, call ${w.at}${w.done && w.done !== w.at ? ` (had it on call ${w.done})` : ''}</span>`).join('<br>') : '<span class="soft">No winner</span>'}</td><td>${h.calls.length}</td></tr>`).join('');
  return `<h2>📄 Winners report</h2>
    <p class="soft small">Room ${esc(d.code || '')} · ${fmtTime(d.started)} · ${plural(d.hist.length, 'round')}</p>
    ${d.hist.length ? `<div class="tablewrap"><table class="rep"><tr><th>#</th><th>Theme &amp; pattern</th><th>Winners</th><th>Calls</th></tr>${rows}</table></div>` : '<p class="soft">No rounds finished yet. The report fills in after each round.</p>'}
    <div class="row">${d.hist.length ? '<button class="btn go" data-a="csv">⬇️ CSV (Excel)</button><button class="btn" data-a="print">🖨️ Print / PDF</button>' : ''}<button class="btn gray" data-a="close">Close</button></div>`;
}
function csvOf(d) {
  const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['Game', 'Room', 'Round', 'Theme', 'Pattern', 'Place', 'Winner', 'Card', 'Completed on call', 'Claimed on call', 'How', 'Time', 'Calls in round', 'Players in round'];
  const lines = [head];
  for (const h of d.hist) {
    if (!h.w.length) lines.push([d.gid, d.code, h.n, h.thName, h.patName, '', '(no winner)', '', '', '', '', new Date(h.ended).toLocaleString(), h.calls.length, h.players]);
    for (const w of h.w) lines.push([d.gid, d.code, h.n, h.thName, h.patName, w.pl, w.nm, w.k + 1, w.done || w.at, w.at, howWon(w), new Date(w.time).toLocaleString(), h.calls.length, h.players]);
  }
  return lines.map((l) => l.map(cell).join(',')).join('\r\n');
}
function downloadCSV() {
  const d = reportData();
  const blob = new Blob(['﻿' + csvOf(d)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `bingo-winners-${d.code || 'game'}-${new Date(d.started || now()).toISOString().slice(0, 10)}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// A printable page: every round, its winners with their winning card, and the calls in order.
function printReport() {
  const d = reportData();
  const parts = d.hist.map((h) => {
    const th = h.custom || E.themeById(h.th) || THEMES[0];
    const pool = E.makePool(th, h.seed, h.po);
    const calledAll = new Set(h.calls);
    const cardsHTML = h.w.map((w) => {
      const cells = E.makeCard(pool, h.seed, E.cardKey(w.p, w.k), h.fr);
      const calledThen = new Set(h.calls.slice(0, w.at));
      const st = E.status(cells, calledThen, h.pat);
      return `<div class="pcard"><div class="pname">${medal(w.pl)} ${esc(w.nm)} · card ${w.k + 1}</div><table>${[0, 1, 2, 3, 4].map((r) => `<tr>${[0, 1, 2, 3, 4].map((c) => {
        const i = r * 5 + c, ref = cells[i], it = E.item(th, ref);
        return `<td class="${ref === E.FREE || calledThen.has(ref) ? 'm' : ''} ${st.mask & (1 << i) ? 'w' : ''}">${ref === E.FREE ? 'FREE' : esc(th.numbers ? it.t : (it.t))}</td>`;
      }).join('')}</tr>`).join('')}</table></div>`;
    }).join('');
    const calls = h.calls.map((ref, i) => `${i + 1}. ${esc(shortCall(th, ref))}`).join(' &nbsp; ');
    return `<section><h2>Round ${h.n}: ${esc(h.thName)}, ${esc(h.patName)}</h2>
      <p>${fmtTime(h.started)} to ${fmtTime(h.ended)} · ${plural(h.calls.length, 'call')} · ${plural(h.players, 'player')}</p>
      <table class="pw"><tr><th>Place</th><th>Winner</th><th>Card</th><th>Completed on call</th><th>Claimed on call</th><th>How</th><th>Time</th></tr>
      ${h.w.map((w) => `<tr><td>${ord(w.pl)}</td><td>${esc(w.nm)}</td><td>${w.k + 1}</td><td>${w.done || w.at}</td><td>${w.at}</td><td>${howWon(w)}</td><td>${new Date(w.time).toLocaleTimeString()}</td></tr>`).join('') || '<tr><td colspan="7">No winner</td></tr>'}</table>
      <div class="pcards">${cardsHTML}</div><p class="pcalls"><b>Calls in order:</b> ${calls}</p>${calledAll.size ? '' : ''}</section>`;
  }).join('');
  $('print').innerHTML = `<h1>🎱 Bingo winners report</h1><p>Room ${esc(d.code || '')} · ${fmtTime(d.started)} · ${plural(d.hist.length, 'round')} · game ${esc(d.gid || '')}</p>${parts}
    <p class="pfoot">Green squares were called when the winner got bingo; the bold ones made the winning pattern.</p>`;
  setTimeout(() => window.print(), 50);
}
function reportsModal() {
  const list = loadJSON(K.reports) || [];
  return `<h2>📄 Past reports</h2><p class="soft small">Games hosted on this device (the last 25).</p>
    ${list.length ? list.map((x, i) => `<div class="prow2"><span class="nm"><b>Room ${esc(x.code)}</b> <span class="soft">${fmtTime(x.started)} · ${plural(x.hist.length, 'round')} · ${plural(x.players, 'player')}</span></span><button class="btn small" data-a="openReport" data-v="${i}">📄 Open</button></div>`).join('') : '<p class="soft">Nothing yet. Host a game and its report will be kept here.</p>'}
    <div class="row"><button class="btn" data-a="close">👍 OK</button></div>`;
}

/* ───────── make your own theme (typed in, or from an Excel / CSV file) ───────── */
const MAX_BOARDS = 40;
let draft = null;
const savedBoards = () => loadJSON(K.custom) || [];
const draftFrom = (theme, id) => ({ id: id || null, name: theme?.name || '',
  cols: [0, 1, 2, 3, 4].map((c) => ({ name: theme?.cols[c].name || '', emoji: theme?.cols[c].emoji || '', items: (theme?.cols[c].items || []).map(E.itemLine).join('\n') })) });
const countNote = (n) => `${n} ${n >= 15 ? '✅' : n >= 5 ? '(15+ is best)' : '(need 5+)'}`;
function customModal() {
  if (!draft) draft = isHost() && S.custom ? draftFrom(S.custom, S.custom.localId) : draftFrom(null);
  const boards = savedBoards();
  return `<h2>✏️ Make your own board</h2>
    <div class="drop" id="drop">
      <p><b>📂 From a spreadsheet:</b> row 1 has the 5 column names (A to E), and each column’s items go underneath, 15 or more each. Every sheet becomes its own board.</p>
      <div class="row"><button class="btn go" data-a="upload">📂 Upload Excel or CSV</button><button class="btn gray" data-a="template">⬇️ Template (.xlsx)</button></div>
      <p class="soft small center">…or drag the file onto this window.</p>
    </div>
    <h3>⌨️ Or type it here ${draft.id ? '<span class="tag">editing a saved board</span>' : ''}</h3>
    <p class="soft small">One item per line. Start an item with an emoji to show it on the card (like “🍕 Pizza”).</p>
    <div class="prow"><span class="lab">Name</span><input data-d="name" value="${esc(draft.name)}" maxlength="30" placeholder="Like: Our team"></div>
    <div class="cedit">${draft.cols.map((c, i) => {
      const count = c.items.split('\n').filter((x) => x.trim()).length;
      return `<div class="ccol"><div class="prow"><input data-d="e${i}" value="${esc(c.emoji)}" maxlength="4" placeholder="🙂" class="emo"><input data-d="n${i}" value="${esc(c.name)}" maxlength="${E.MAX_HEAD}" placeholder="Name ${i + 1}"></div>
      <textarea data-d="i${i}" rows="9" placeholder="One per line">${esc(c.items)}</textarea><div class="soft small" id="cnt${i}">${countNote(count)}</div></div>`;
    }).join('')}</div>
    <div class="row"><button class="btn gray small" data-a="newBoard">➕ Start a blank board</button><button class="btn gray small" data-a="draftSample">👀 Sample card</button></div>
    <div id="draftSample"></div>
    ${boards.length ? `<h3>💾 Saved boards (${boards.length})</h3>${boards.map((x) => `<div class="prow2"><span class="nm"><b>${esc(x.theme.name)}</b> <span class="soft small">${x.theme.cols.map((c) => `${esc(c.name)} ${c.items.length}`).join(' · ')}</span></span>
      <button class="btn small gray" data-a="previewBoard" data-v="${esc(x.id)}">👀</button><button class="btn small gray" data-a="editBoard" data-v="${esc(x.id)}">✏️</button><button class="btn small gray" data-a="delCustom" data-v="${esc(x.id)}" aria-label="Delete">🗑️</button></div>`).join('')}` : ''}
    <div class="row"><button class="btn gray" data-a="closeCustom">Close</button><button class="btn go" data-a="saveCustom">💾 Save${isHost() ? ' &amp; use' : ''}</button></div>`;
}
function readDraft() {
  if (!draft) return;
  document.querySelectorAll('[data-d]').forEach((el) => {
    const k = el.dataset.d;
    if (k === 'name') draft.name = el.value;
    else draft.cols[+k.slice(1)][{ e: 'emoji', n: 'name', i: 'items' }[k[0]]] = el.value;
  });
}
const draftTheme = () => E.cleanCustom({ name: draft.name, cols: draft.cols.map((c) => ({ name: c.name, emoji: c.emoji, items: c.items.split('\n') })) });

// Save a board on this device (a board with the same id, or the same name from a file, is replaced).
function saveBoard(theme, id) {
  const list = savedBoards().filter((x) => x.id !== id);
  theme.localId = id;
  saveJSON(K.custom, [{ id, theme }, ...list].slice(0, MAX_BOARDS));
}
function useBoard(id) {
  const b = savedBoards().find((x) => x.id === id);
  if (!b || !isHost()) return;
  S.custom = b.theme; S.cfg.theme = 'custom';
  saveJSON(K.cfg, { ...S.cfg }); Object.assign(cfgSaved, S.cfg);
  changed(true);
}

// A pretend card from a board, so the host can see how it looks before playing.
let sampleSeed = 'sample';
function sampleCardHTML(th) {
  const pool = E.makePool(th, sampleSeed, 15), cells = E.makeCard(pool, sampleSeed, 'preview', true);
  const head = th.cols.map((c) => `<div class="ch" style="--c:${c.color}"><span>${esc(c.emoji)}</span><small>${esc(c.name)}</small></div>`).join('');
  return `<div class="card sample"><div class="chead">${head}</div><div class="cgrid">${cells.map((ref) => (ref === E.FREE ? '<div class="cell free"><span class="ce">⭐</span><span class="ct">FREE</span></div>' : `<div class="cell">${cellInner(th, E.item(th, ref))}</div>`)).join('')}</div></div>`;
}
function cellInner(th, it) {
  if (th.numbers) return `<span class="cn">${esc(it.t)}</span>`;
  if (th.emojiOnly) return `<span class="ce big">${it.e}</span>`;
  return `${it.e ? `<span class="ce">${it.e}</span>` : ''}<span class="ct">${esc(it.t)}</span>${it.s && !th.facts ? `<span class="cs">${esc(it.s)}</span>` : ''}`;
}
/* One text size for a whole card (and for the column names), so the card looks tidy:
   start big, and step down until every square's text fits without splitting a word.
   Cards side by side get the same size. Sizes are remembered for the same card at the same width. */
const fitMemo = new Map();
const cellFits = (el) => { const c = el.parentElement; return c.scrollHeight <= c.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1 && c.scrollWidth <= c.clientWidth + 1; };
const headFits = (el) => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= parseFloat(el.style.fontSize) * 1.1 * 2 + 2;
function fitUniform(els, fits, key) {
  els.forEach((e) => { e.style.fontSize = ''; });
  const base = parseFloat(getComputedStyle(els[0]).fontSize);
  let size = Math.min(base, fitMemo.get(key) || base);
  const set = (x) => els.forEach((e) => { e.style.fontSize = `${x}px`; });
  set(size);
  while (size > 6 && !els.every(fits)) { size -= 0.5; set(size); }
  fitMemo.set(key, size);
  return size;
}
// Below this size, long words are hyphenated ("Nondiscrimi-nation") rather than making the whole card tiny.
const HYPHEN_BELOW = 11;
function fitSquares(card, cts, key) {
  const memo = fitMemo.get(`${key}:who`);
  cts.forEach((e) => e.classList.remove('hy'));
  const plain = fitUniform(cts, cellFits, key);
  if (plain >= HYPHEN_BELOW) return { size: plain, hy: false };
  // Only the squares with a word too wide to fit at a readable size get hyphenated.
  let wide = memo;
  if (!wide) {
    cts.forEach((e) => { e.style.fontSize = `${HYPHEN_BELOW}px`; });
    wide = cts.map((e) => e.scrollWidth > e.clientWidth + 1);
    fitMemo.set(`${key}:who`, wide);
  }
  cts.forEach((e, i) => e.classList.toggle('hy', wide[i]));
  const hy = fitUniform(cts, cellFits, `${key}:hy`);
  if (hy > plain) return { size: hy, hy: true };
  cts.forEach((e) => e.classList.remove('hy'));
  return { size: plain, hy: false };
}
function fitCells() {
  const groups = new Map();
  for (const card of document.querySelectorAll('.card')) {
    if (!card.offsetWidth) continue;
    const cts = [...card.querySelectorAll('.cell:not(.free) .ct')], heads = [...card.querySelectorAll('.ch small')];
    const w = card.offsetWidth, sig = (els) => els.map((e) => e.textContent).join('|');
    const sq = cts.length ? fitSquares(card, cts, `c${w}:${sig(cts)}`) : { size: 0, hy: false };
    const r = { card, cts, heads, ct: sq.size, hy: sq.hy, hd: heads.length ? fitUniform(heads, headFits, `h${w}:${sig(heads)}`) : 0 };
    const g = groups.get(card.parentElement) || []; g.push(r); groups.set(card.parentElement, g);
  }
  // Cards side by side get the same sizes.
  for (const g of groups.values()) {
    const ct = Math.min(...g.map((r) => r.ct || 99)), hd = Math.min(...g.map((r) => r.hd || 99));
    for (const r of g) {
      r.cts.forEach((e) => { e.style.fontSize = `${ct}px`; });
      r.heads.forEach((e) => { e.style.fontSize = `${hd}px`; });
    }
  }
}
let fitQueued = false;
const queueFit = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitCells(); }); } };
new MutationObserver((list) => { if (list.some((m) => m.addedNodes.length)) queueFit(); }).observe(document.body, { childList: true, subtree: true });
addEventListener('resize', queueFit);
// What a board has: its columns, how many items each, and anything to know.
function boardSummaryHTML(th, notes = []) {
  const short = th.cols.filter((c) => c.items.length < 15);
  return `<div class="chips">${th.cols.map((c) => `<span class="chip ${c.items.length < 15 ? 'warnchip' : ''}" style="border-left:6px solid ${c.color}">${esc(c.emoji)} <b>${esc(c.name)}</b> · ${c.items.length}</span>`).join('')}</div>
    ${short.length ? `<p class="note small">⚠️ ${short.map((c) => `“${esc(c.name)}”`).join(', ')} ${short.length > 1 ? 'have' : 'has'} fewer than 15 items. It works, but cards will look alike.</p>` : ''}
    ${notes.length ? `<ul class="soft small notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`;
}

// Files dropped or picked: every sheet becomes a board, saved on this device. Then show what came in.
async function importFiles(files) {
  const results = [];
  for (const f of [...files].slice(0, 5)) {
    let sheets;
    try { sheets = await readSheets(f); } catch (e) { results.push({ file: f.name, sheet: f.name, error: e.message || String(e) }); continue; }
    if (!sheets.length) results.push({ file: f.name, sheet: f.name, error: 'There are no sheets in this file.' });
    for (const sh of sheets) {
      const res = E.customFromRows(sh.name, sh.rows);
      if (res.empty) { results.push({ file: f.name, sheet: sh.name, empty: true }); continue; }
      if (res.error) { results.push({ file: f.name, sheet: sh.name, error: res.error }); continue; }
      // Importing the same board again (same name) replaces the old copy.
      const id = savedBoards().find((x) => x.theme.name === res.theme.name)?.id || randId(6);
      saveBoard(res.theme, id);
      results.push({ file: f.name, sheet: sh.name, id, notes: res.notes });
    }
  }
  const first = results.find((x) => x.id);
  if (first && isHost()) useBoard(first.id);
  sampleSeed = randId(6);
  ui = 'imported'; uiArg = { results }; modalKey = '';
  render();
}
function importedModal() {
  const res = uiArg?.results || [], ok = res.filter((x) => x.id);
  const cur = isHost() && S.cfg.theme === 'custom' ? S.custom?.localId : null;
  const files = [...new Set(res.map((x) => x.file))];
  return `<h2>${ok.length ? '✅' : '❌'} ${ok.length ? `${plural(ok.length, 'board')} imported` : 'Nothing imported'}</h2>
    <p class="soft small">From ${files.map((f) => `<b>${esc(f)}</b>`).join(', ')}. ${ok.length ? 'Saved on this device.' : ''}</p>
    ${res.map((x) => {
      if (x.empty) return `<div class="imp"><p class="soft">⏭️ Sheet “${esc(x.sheet)}” is empty, so it was skipped.</p></div>`;
      if (x.error) return `<div class="imp bad"><h3>❌ “${esc(x.sheet)}”</h3><p>${esc(x.error)}</p><p class="soft small">Row 1 should have 5 column names in A1 to E1, with each column’s items underneath. The ⬇️ Template shows how.</p></div>`;
      const b = savedBoards().find((y) => y.id === x.id);
      if (!b) return '';
      return `<div class="imp ok"><h3>✅ ${esc(b.theme.name)} ${cur === x.id ? '<span class="tag">🎯 playing this one</span>' : ''}</h3>
        ${boardSummaryHTML(b.theme, x.notes)}
        <div class="sampwrap">${sampleCardHTML(b.theme)}</div>
        <div class="row">${isHost() && cur !== x.id ? `<button class="btn go small" data-a="useBoard" data-v="${esc(x.id)}">🎯 Play this board</button>` : ''}<button class="btn gray small" data-a="editBoard" data-v="${esc(x.id)}">✏️ Fix something</button><button class="btn gray small" data-a="resample">🎲 Another sample card</button></div></div>`;
    }).join('')}
    ${!isHost() && ok.length ? '<p class="note small">👉 Start a room, and pick it under 🎨 Theme in the game setup.</p>' : ''}
    <div class="row"><button class="btn gray" data-a="upload">📂 Upload another</button><button class="btn" data-a="close">👍 Done</button></div>`;
}
function previewModal() {
  const b = uiArg?.id ? savedBoards().find((x) => x.id === uiArg.id) : null;
  const th = b ? b.theme : lobbyTheme();
  const cur = isHost() && S.cfg.theme === 'custom' ? S.custom?.localId : null;
  return `<h2>👀 ${esc(th.name)}</h2>${boardSummaryHTML(th)}<div class="sampwrap">${sampleCardHTML(th)}</div>
    <p class="soft small center">A sample card. Each player gets a different mix.</p>
    <div class="row"><button class="btn gray small" data-a="resample">🎲 Another sample card</button>
      ${b && isHost() && cur !== b.id ? `<button class="btn go small" data-a="useBoard" data-v="${esc(b.id)}">🎯 Play this board</button>` : ''}
      ${th.custom ? `<button class="btn gray small" data-a="editBoard" data-v="${esc(b?.id || th.localId || '')}">✏️ Edit</button>` : ''}
      <button class="btn" data-a="close">👍 OK</button></div>`;
}
let fileIn = null;
function pickFile() {
  if (!fileIn) {
    fileIn = document.createElement('input');
    fileIn.type = 'file'; fileIn.multiple = true; fileIn.hidden = true;
    fileIn.accept = '.xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    fileIn.addEventListener('change', () => { if (fileIn.files.length) importFiles(fileIn.files); fileIn.value = ''; });
    document.body.append(fileIn);
  }
  fileIn.click();
}
function downloadTemplate() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(templateXlsx());
  a.download = 'bingo-board-template.xlsx';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Drag a file anywhere onto the board window (or the game setup, or the start screen).
const canDrop = () => ['custom', 'imported'].includes(ui) || (!inRoom() && !ui) || (isHost() && ['lobby', 'between'].includes(S?.phase) && !ui);
document.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files') && canDrop()) { e.preventDefault(); document.body.classList.add('dropping'); } });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
document.addEventListener('drop', (e) => {
  document.body.classList.remove('dropping');
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  if (canDrop()) importFiles(e.dataTransfer.files);
});

/* ───────── stats ───────── */
async function loadStats() {
  const el = $('statsBox');
  try {
    const [mine, all] = await Promise.all([account.user ? rpc('bingo_stats', { p: account.user.id }) : null, rpc('bingo_leaderboard')]);
    if (!el.isConnected) return;
    const s = mine?.summary;
    el.innerHTML = `${s ? `<div class="statgrid"><div><b>${s.games}</b><small>games</small></div><div><b>${s.wins}</b><small>1st places</small></div><div><b>${s.bingos}</b><small>bingos</small></div><div><b>${s.blackouts}</b><small>blackouts</small></div></div>` : ''}
      <h3>🏆 Everyone</h3>${(all || []).length ? `<div class="tablewrap"><table class="rep"><tr><th></th><th>Name</th><th>Games</th><th>🥇</th><th>🎉</th></tr>${all.slice(0, 50).map((x, i) => `<tr><td>${i + 1}</td><td>${avatarHTML(x.id, '🙂')} ${esc(x.name)}</td><td>${x.games}</td><td>${x.wins}</td><td>${x.bingos}</td></tr>`).join('')}</table></div>` : '<p class="soft">No games saved yet.</p>'}
      <p class="soft small">Stats are kept for signed-in players. See every game on the <a href="../stats/">🏆 Leaderboard</a>.</p>`;
    wantAvatars((all || []).slice(0, 50).map((x) => x.id));
  } catch (e) { if (el.isConnected) el.innerHTML = `<p class="note">${esc(statsError(e))}</p>`; }
}

/* ───────── input ───────── */
function hostCfg(k, v) {
  const c = S.cfg;
  if (k === 'pool' || k === 'winners' || k === 'auto' || k === 'hint') v = +v;
  if (k === 'free' || k === 'media') v = v === 'true';
  c[k] = v;
  saveJSON(K.cfg, { ...c });
  Object.assign(cfgSaved, c);
  changed(true);
}
async function act(a, v, el) {
  const [p, d] = String(v ?? '').split(':');
  if (a === 'learn') { startPractice(); return; }
  if (practice && a === 'menu') { coach.exit(); return; }
  if (practice && !practiceAllows(a, v)) return;
  if (a.startsWith('cfg:')) { if (isHost()) hostCfg(a.slice(4), v); return; }
  switch (a) {
    case 'host': return hostGame(null);
    case 'resume': { const x = loadJSON(K.host); if (x?.S) return hostGame(x.S); return; }
    case 'join': return joinGame(form.code);
    case 'rejoin': return joinGame(v, loadJSON(K.last)?.role === 'screen');
    case 'screen': return joinGame(form.code || (await askCode()), true);
    case 'look': localStorage.setItem(K.look, v); render(); return;
    case 'open': ui = v; uiArg = null; if (v === 'custom') draft = null; if (v === 'preview') sampleSeed = randId(6); render(); return;
    case 'close': ui = null; uiArg = null; render(); return;
    case 'menu': ui = 'menu'; render(); return;
    case 'askLeave': ui = 'leave'; render(); return;
    case 'leave': return leave();
    case 'share': return share();
    case 'sound': sound = !sound; localStorage.setItem(K.sound, sound ? '1' : '0'); if (!sound) speechSynthesis?.cancel(); else speak('Sound on'); renderTop(); return;
    case 'again': { const r = rd(); if (r?.calls.length) { const was = sound; sound = true; speak(E.sayText(roundTheme(r), r.calls[r.calls.length - 1])); sound = was; } return; }
    case 'bigScreen': bigScreen = !bigScreen; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'myMarks': localStorage.setItem(K.auto, v); render(); return;
    case 'mark': toggleMark(+p, +d); return;
    case 'claim':
      if (practice) { practiceClaim(); return; }
      if (claimBusy) return;
      if (isHost()) { claim(PID); return; }
      claimBusy = true; renderBar();
      await NET.room?.tell('claim', { p: PID });
      setTimeout(() => { claimBusy = false; renderBar(); }, 1500);
      return;
    case 'takeOver': return takeOver(true);
    case 'showSignIn': form.showSignIn = true; render(); return;
    case 'hideSignIn': form.showSignIn = false; render(); return;
    case 'signIn':
      try { await signIn(form.signName, form.pin, v === '1'); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); } catch (e) { NET.msg = e.message; }
      render(); return;
    case 'signOut': await signOut(); render(); return;
    case 'openReport': uiArg = (loadJSON(K.reports) || [])[+v]; ui = 'report'; modalKey = ''; render(); return;
    case 'csv': return downloadCSV();
    case 'print': return printReport();
    case 'closeCustom': draft = null; ui = null; render(); return;
    case 'delCustom': {
      const b = savedBoards().find((x) => x.id === v);
      if (!b || !confirm(`Delete the board “${b.theme.name}” from this device?`)) return;
      saveJSON(K.custom, savedBoards().filter((x) => x.id !== v));
      if (draft?.id === v) draft.id = null;
      modalKey = ''; render(); return;
    }
    case 'upload': pickFile(); return;
    case 'template': downloadTemplate(); return;
    case 'newBoard': draft = draftFrom(null); modalKey = ''; render(); return;
    case 'editBoard': { const b = savedBoards().find((x) => x.id === v); draft = b ? draftFrom(b.theme, b.id) : draft; ui = 'custom'; modalKey = ''; render(); return; }
    case 'previewBoard': ui = 'preview'; uiArg = { id: v }; sampleSeed = randId(6); modalKey = ''; render(); return;
    case 'resample': sampleSeed = randId(6); modalKey = ''; render(); return;
    case 'useBoard': useBoard(v); toast('🎯 Playing this board!'); modalKey = ''; render(); return;
    case 'draftSample': {
      readDraft();
      const res = draftTheme(), box = $('draftSample');
      if (box) box.innerHTML = res.error ? `<p class="note">${esc(res.error)}</p>` : `${boardSummaryHTML(res.theme, res.notes)}<div class="sampwrap">${sampleCardHTML(res.theme)}</div>`;
      return;
    }
    case 'saveCustom': {
      readDraft();
      const res = draftTheme();
      if (res.error) { toast(res.error); return; }
      const id = draft.id || randId(6);
      saveBoard(res.theme, id);
      draft = null;
      if (isHost()) useBoard(id);
      // Show what was saved, with a sample card.
      ui = 'imported'; uiArg = { results: [{ file: 'what you typed', sheet: res.theme.name, id, notes: res.notes }] }; modalKey = '';
      render();
      toast(`✏️ “${res.theme.name}” saved!`);
      return;
    }
  }
  if (!isHost()) return;
  // ── host only ──
  const x = S.players.find((y) => y.p === p);
  switch (a) {
    case 'theme':
      if (v.startsWith('custom:')) { useBoard(v.slice(7)); return; }
      else S.cfg.theme = v;
      saveJSON(K.cfg, { ...S.cfg }); Object.assign(cfgSaved, S.cfg);
      changed(true); return;
    case 'allCards': {
      const n = Math.max(0, Math.min(MAX_CARDS, S.cfg.cards + +v));
      S.cfg.cards = n; saveJSON(K.cfg, { ...S.cfg }); Object.assign(cfgSaved, S.cfg);
      for (const y of S.players) y.c = n;
      changed(true); return;
    }
    case 'cards': if (x) { x.c = Math.max(0, Math.min(MAX_CARDS, x.c + +d)); changed(true); } return;
    case 'backup': S.backupPid = p; changed(true, true); if (S.backupPid) toast(`⭐ ${x?.n} is the backup host.`); return;
    case 'handOver': return handOver(p);
    case 'kick': if (x) { x.o = true; changed(true); toast(`${x.n} is out of the game.`); } return;
    case 'letIn': if (x) { x.o = false; changed(true); } return;
    case 'start': { const err = startRound(); if (err) toast(err); else ui = null; render(); return; }
    case 'next': { const err = nextCall(); if (err) toast(err); return; }
    case 'pause': S.rd.paused = !S.rd.paused; S.rd.nextAt = S.rd.paused ? 0 : now() + 1500; changed(); return;
    case 'live:auto': S.cfg.auto = +v; S.rd.paused = !S.cfg.auto; S.rd.nextAt = S.cfg.auto ? now() + S.cfg.auto * 1000 : 0; saveJSON(K.cfg, { ...S.cfg }); changed(true); return;
    case 'nudge': S.rd.nudged[p] = +d; changed(); toast(`👋 Hint sent to ${x?.n}.`); return;
    case 'award': { const f = checkCards().find((y) => y.p === p); if (f) award(p, f.k, S.rd.calls.length, f.done, 'host'); changed(); return; }
    case 'undoWin': undoWin(p); return;
    case 'endRound': ui = null; endRound(); return;
    case 'finish': ui = null; finishGame(); return;
    case 'newGame': newGame(); return;
  }
}
async function askCode() {
  const c = prompt('Room code to show on this screen:');
  return (c || '').toUpperCase();
}
async function share() {
  const u = new URL(location.href);
  u.search = ''; u.searchParams.set('room', NET.code);
  const link = u.toString();
  try {
    if (navigator.share) await navigator.share({ title: 'Bingo', text: `Join my Bingo game! Room code ${NET.code}`, url: link });
    else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
  } catch (e) { /* cancelled */ }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (el.closest('#modal') && ui === 'custom') readDraft();
  act(el.dataset.a, el.dataset.v, el);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset?.f;
  if (f) {
    form[f] = f === 'code' ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) : e.target.value;
    if (f === 'code') e.target.value = form.code;
    if (f === 'search') { const pos = e.target.selectionStart; modalKey = ''; renderModal(); const s = document.querySelector('[data-f="search"]'); s?.focus(); s?.setSelectionRange(pos, pos); }
    return;
  }
  const d = e.target.dataset?.d;
  if (d && d[0] === 'i') { const n = e.target.value.split('\n').filter((s) => s.trim()).length; const c = $('cnt' + d.slice(1)); if (c) c.textContent = `${n} ${n >= 15 ? '✅' : n >= 5 ? '(15+ is best)' : '(need 5+)'}`; }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.f === 'code') joinGame(form.code);
  if (e.key === 'Enter' && e.target.dataset?.f === 'name' && form.code.length === 5) joinGame(form.code);
});
$('modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !['custom', 'leave', 'imported'].includes(ui)) { ui = null; render(); } });
// The "next call in…" countdown.
setInterval(() => {
  const el = $('nx'), r = rd();
  if (el && r?.nx) el.textContent = `Next in ${Math.max(0, Math.ceil((r.nx - (now() - R.stAt)) / 1000))}`;
  if (isHost() && S?.rd?.closingAt) renderStage();
}, 500);
// Avoid the screen going to sleep while hosting or showing a big screen (where the browser allows it).
let wakeLock = null;
async function keepAwake() { try { if (inRoom() && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* not allowed */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); if (isHost()) { sendRo(); sendSt(); } } });
document.addEventListener('click', keepAwake, { once: true });
onAvatars(() => render());


/* ───────── 🎓 learn to play ─────────
   A pretend round on this device (no room, nothing sent): one card, calls that come by themselves, and the coach
   (pinochle/js/coach.js) showing how to find and tap each call and when to tap 🎉 BINGO!. Only the called square can be
   tapped. Nothing is saved or counted. */
let practice = null;   // { intro, calls: every call in order, n: how many are out, timer, marksWas }
const coach = new window.JGCoach({ name: '🎱 Bingo', avoid: '.card', onExit: () => endPractice() });
const B_INTRO = [
  { title: '🎱 Welcome to Bingo!', body: '<p>The <b>caller</b> calls out one square at a time, like <b>B 7</b>.</p><p>If it’s on your card, tap it! Get <b>5 in a row</b> and tap 🎉 <b>BINGO!</b></p>' },
  { title: '⭐ Your card', body: '<p>This card is yours. B, I, N, G and O are the columns: B 7 is in the <b>B</b> column.</p><p>The ⭐ <b>FREE</b> space in the middle is already marked. Let’s play!</p>' },
];
function startPractice() {
  if (inRoom()) return;
  const th = E.themeById('numbers') || THEMES[0], seed = 'practice-seed-2';
  const pool = E.makePool(th, seed, 15);
  const cells = E.makeCard(pool, seed, E.cardKey(PID, 0), true);
  const decoys = pool.flat().filter((x) => !cells.includes(x));
  const calls = [decoys[3], cells[10], cells[11], decoys[20], cells[13], decoys[40], cells[14]];
  practice = { intro: 0, calls, n: 0, timer: 0, marksWas: marks };
  marks = { seed: '', m: {} };
  NET.role = 'demo'; NET.code = '';
  R.ro = { e: 1, v: 1, h: 'leo', code: '', cfg: { ...DEFAULTS, theme: 'numbers', marks: 'tap', claim: 'tap', hint: 0, auto: 0, cards: 1, look: localStorage.getItem(K.look) || 'fun' },
    players: [{ p: PID, n: 'You', c: 1 }, { p: 'leo', n: 'Leo', c: 1 }], hist: [] };
  R.st = { e: 1, v: 1, h: 'leo', code: '', ph: 'play', t: now(), rd: { n: 1, seed, pat: 'line', th: th.id, po: 15, fr: true, calls: [], paused: true, nx: 0, cl: 0 }, w: [], pen: {}, ng: [] };
  R.stAt = now(); ui = null;
  render();
}
function endPractice(then) {
  if (!practice) return;
  clearTimeout(practice.timer);
  marks = practice.marksWas; practice = null;
  coach.close();
  NET.role = 'off'; NET.code = ''; R.st = R.ro = null; ui = null;
  render();
  if (then === 'again') startPractice();
}
// Put out the next call (read aloud like a real one).
function practiceCall() {
  if (!practice || practice.n >= practice.calls.length) return;
  practice.n++;
  const r = R.st.rd;
  r.calls = practice.calls.slice(0, practice.n);
  R.stAt = now();
  speak(E.sayText(roundTheme(r), r.calls[r.calls.length - 1]));
  render();
}
function practiceLater(ms) { clearTimeout(practice.timer); practice.timer = setTimeout(practiceCall, ms); }
function practiceState() {
  const r = R.st.rd, cells = myCards()[0], last = r.calls[r.calls.length - 1];
  const mine = myMarks(0), st = E.status(cells, mine, 'line');
  if (R.st.w.length) return { kind: 'won' };
  if (st.away === 0) return { kind: 'bingo' };
  if (last == null) return { kind: 'start' };
  const i = cells.indexOf(last);
  if (i >= 0 && !mine.has(last)) return { kind: 'find', i, last };
  return { kind: i >= 0 ? 'got' : 'miss', last };
}
function practiceAllows(a, v) {
  if (['close', 'again', 'sound'].includes(a) || (a === 'open' && v === 'calls')) return true;
  const s = practiceState();
  if (a === 'mark' && s.kind === 'find' && v === `0:${s.i}`) return true;
  if (a === 'claim' && s.kind === 'bingo') return true;
  toast(a === 'claim' ? 'Not yet! You need 5 in a row first.' : 'Wait for the caller, then tap the square they call.');
  return false;
}
function practiceTip() {
  const i = practice.intro;
  if (i < B_INTRO.length) return { ...B_INTRO[i], step: `${i + 1}/${B_INTRO.length}`, next: () => { practice.intro++; if (practice.intro >= B_INTRO.length) practiceLater(800); render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const s = practiceState(), th = roundTheme(), say = s.last != null ? `<b>${esc(shortCall(th, s.last))}</b>` : '';
  const row = E.status(myCards()[0], myMarks(0), 'line').away;
  switch (s.kind) {
    case 'start': return { title: '👂 Listen…', body: '<p>Here comes the first call!</p>' };
    case 'find': return { title: `📣 ${shortCall(th, s.last)}!`, point: `[data-a="mark"][data-v="0:${s.i}"]`, body: `<p>The caller said ${say}. It’s on your card! Tap it.</p>${practice.n > 2 ? `<p>${row} more for a row!</p>` : ''}` };
    case 'got': return { title: '✅ Marked!', body: `<p>Now wait for the next call…</p>${row === 1 ? '<p>🔥 You’re <b>1 away</b> from a row!</p>' : ''}` };
    case 'miss': return { title: `📣 ${shortCall(th, s.last)}`, body: `<p>The caller said ${say}. Look at your card: it isn’t there. 🤷</p><p>Nothing to tap this time. Wait for the next call…</p>` };
    case 'bingo': return { title: '🎉 5 in a row!', point: '[data-a="claim"]', body: '<p>Your middle row is full (the ⭐ counts)! Quick, tap <b>BINGO!</b></p><p>Tap it only when you really have one: a wrong BINGO makes you wait 3 calls.</p>' };
    default: return { title: '🥇 You won!', where: 'top',
      body: '<p>That’s Bingo! In a real game the host picks the pattern (a row, 4 corners, the whole card…) and how many winners there are.</p><p>Tap <b>🏠 Start a room</b> to be the caller, or join a friend’s room with its code.</p>',
      buttons: [['👍 Got it', () => endPractice()], ['🔁 Practice again', () => endPractice('again')]] };
  }
}
// After each change: move the round along (a new call when the last one is dealt with).
function practiceTick() {
  if (!practice || practice.intro < B_INTRO.length) return;
  const s = practiceState();
  if ((s.kind === 'got' || s.kind === 'miss') && practice.waitN !== practice.n) { practice.waitN = practice.n; practiceLater(s.kind === 'miss' ? 3500 : 1500); }
}
function practiceClaim() {
  R.st.w = [{ p: PID, nm: 'You', u: null, k: 0, pl: 1, at: R.st.rd.calls.length, done: R.st.rd.calls.length, by: 'claim', time: now() }];
  R.st.rd.paused = true;
  confetti(60); speak('Bingo! You got 1st place!');
  render();
}

/* ───────── a pretend game for the picture on the home page (?demo=1) ───────── */
function demo() {
  NET.role = 'demo'; NET.code = 'BINGO';
  const th = E.themeById(q.get('theme') || 'sports') || THEMES[1];
  const seed = 'demo-seed-4';
  const pool = E.makePool(th, seed, 15);
  const cards = [0, 1].map((k) => E.makeCard(pool, seed, E.cardKey(PID, k), true));
  const want = [...new Set([...cards[0].filter((x, i) => x !== E.FREE && [0, 6, 18, 24, 3, 9].includes(i)), ...cards[1].filter((x, i) => x !== E.FREE && [5, 7, 11].includes(i))])];
  const extra = pool.flat().filter((x) => !want.includes(x) && !cards[0].includes(x)).slice(0, 4);
  const calls = [...extra.slice(0, 2), ...want, ...extra.slice(2)];
  R.ro = { e: 1, v: 1, h: 'x', code: 'BINGO', cfg: { ...DEFAULTS, marks: 'auto', look: q.get('look') || 'fun' }, players: [{ p: PID, n: 'You', c: 2 }, { p: 'x', n: 'Host', c: 1 }], hist: [] };
  R.st = { e: 1, v: 1, h: 'x', code: 'BINGO', ph: 'play', rd: { n: 2, seed, pat: 'x', th: th.id, po: 15, fr: true, calls, paused: false, nx: 0, cl: 0 }, w: [], pen: {}, ng: [] };
  R.stAt = now();
  sound = false;
  render();
}

/* ───────── start ───────── */
verify().then(() => { render(); flushPending(); });
if (q.get('demo')) demo();
else {
  render();
  const last = loadJSON(K.last), toOpen = roomToOpen();   // toOpen: a game night's room
  if (toOpen) { const x = loadJSON(K.host); if (x?.S?.code === toOpen) hostGame(x.S); else hostGame(null, toOpen); }
  else if (form.code && form.code.length === 5 && cleanName(account.user?.name || form.name) && !(loadJSON(K.host)?.S?.code === form.code)) joinFromLink(form.code, { net: { get mode() { return NET.role === 'player' ? 'client' : NET.role; }, get msg() { return NET.msg; }, set msg(t) { NET.msg = t; } }, join: (c) => joinGame(c), render });
  else if (last?.code && last.role !== 'host' && form.code === last.code) joinGame(last.code, last.role === 'screen');
}
