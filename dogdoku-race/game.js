// Sudogku Race: 2 to 8 players race to solve the same Sudogku puzzle, each on their own device.
// The race rules (scoring, when a puzzle ends) are in rules.js, the puzzles in ../dogdoku/engine.js and the dogs in
// ../dogdoku/dogs.js. Online play is the same as the other online games: the host's browser runs the race (PeerJS,
// net.js), with Pinochle's shared account, avatars, mic/camera, ⏸️ Finish later, host tools and waiting-room help.
// Solo Sudogku (../dogdoku/) doesn't use this file.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools } from '../pinochle/js/hosttools.js';
import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice race with a pretend player and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { BREEDS, BREED_BY_ID, dogSVG } from '../dogdoku/dogs.js';
// 👀 Watch mode: people who join only to watch (no seat, no board of their own, never where the dogs are until a puzzle ends).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';

const D = window.Sudogku, R = window.DogRace;
const LABEL = '🏁 Sudogku Race';
const NAME_TAG = gameNameTag(LABEL);   // shown at the top of what ☰ opens and of the waiting room
const KEY = 'dogdokuRace';
const ONLINE_KEY = KEY + '.online.v1', NAME_KEY = KEY + '.name', TOKEN_KEY = KEY + '.token', CFG_KEY = KEY + '.setup';
const SET_KEY = KEY + '.settings', DONE_KEY = KEY + '.reported', PENDING_KEY = KEY + '.pending';
const PEN = ['#9be08f', '#8fcfff', '#ffc27a', '#cfa8ff', '#fff07a', '#ffa8c5', '#7fe8d6', '#e0c49a', '#ff9f8f', '#dcdde3'];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
let myToken = localStorage.getItem(TOKEN_KEY);
if (!myToken) { myToken = rid(); try { localStorage.setItem(TOKEN_KEY, myToken); } catch { /* */ } }

// One set of settings for all of Sudogku: the race and Sudogku itself both use Sudogku's (sounds, paw prints,
// 🔀 Find / Mark switch). The race's own old sound setting is only read once, for anyone who changed it before.
const DOG_SET_KEY = 'dogdoku.v1.settings';
const settings = { sound: true, voice: true, auto: true, switcher: false, ...load(SET_KEY, {}), ...load(DOG_SET_KEY, {}) };
const saveSettings = () => { const s = { ...load(DOG_SET_KEY, {}), sound: settings.sound, auto: settings.auto, switcher: settings.switcher }; delete s.taps; store(DOG_SET_KEY, s); };
const cfg = R.cleanCfg(load(CFG_KEY, {}));
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);

const DIFF_NAMES = { easy: '🐶 Easy 5×5', medium: '🐕 Medium 7×7', hard: '🦮 Hard 8×8', ultra: '🐺 Ultra 10×10', mix: '🎲 Mixed' };
const DIFF_SHORT = { easy: 'Easy', medium: 'Medium', hard: 'Hard', ultra: 'Ultra' };
const WRONG_NAMES = { out: '🚫 None', hearts: '❤️ 3 hearts', any: '🐱 Any' };
const SNIFF_NAMES = { 0: '🚫 None', 1: '👃 1', 2: '👃👃 2' };
const TIME_NAMES = { 120: '2 min', 300: '5 min', 600: '10 min', 0: '∞ None' };
const CFG_HELP = {
  diff: 'How big each puzzle is. 🐶 Easy is a 5×5 yard, 🐕 Medium 7×7, 🦮 Hard 8×8 and 🐺 Ultra a giant 10×10 with 10 dogs. 🎲 Mixed picks Easy, Medium or Hard at random for each puzzle. Every puzzle is new and random, and everyone gets the same one.',
  rounds: 'How many puzzles to race. Each puzzle hands out 🦴 bones, and after the last one the most bones wins.',
  sniffs: 'How many 👃 sniffs each player gets for each puzzle. A sniff shows you where one dog is hiding. “None” means no hints at all.',
  wrong: 'What happens when someone taps a spot with no dog. 🚫 None: one wrong tap and you’re out of that puzzle. ❤️ 3 hearts: you’re out after 3 wrong taps. 🐱 Any: wrong taps are allowed, but each one freezes your board for 5 seconds.',
  time: 'How long everyone has for each puzzle. When the time runs out, the puzzle ends and only the players who finished get bones. The host can add a minute or end the puzzle early. “∞ None” means no time limit.',
};

/* ───────── sounds (made on the fly, as in Sudogku) ───────── */
let ac = null;
function audio() {
  if (!settings.sound) return null;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { return null; }
  return ac;
}
function tone(f0, f1, dur, { type = 'sine', vol = 0.25, at = 0, filter } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; f.Q.value = 5; o.connect(f); node = f; }
  node.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, freq, vol, at = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.5; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
}
function bark(b) {
  if (b.howl) { tone(380, 720, 0.5, { type: 'triangle', vol: 0.3 }); tone(720, 480, 0.6, { type: 'triangle', vol: 0.28, at: 0.45 }); return; }
  const p = b.pitch || 1, times = p > 1.5 ? [0, 0.16] : [0, 0.22];
  for (const at of times) { tone(520 * p, 190 * p, 0.17, { type: 'sawtooth', vol: 0.35, at, filter: 1500 * p }); noise(0.07, 1100 * p, 0.35, at); }
}
const meow = () => { tone(600, 950, 0.22, { type: 'sawtooth', vol: 0.18, filter: 2200 }); tone(950, 520, 0.4, { type: 'sawtooth', vol: 0.18, at: 0.2, filter: 2200 }); };
const thud = () => tone(160, 50, 0.3, { vol: 0.45 });
const blip = () => tone(700, 900, 0.06, { vol: 0.12 });
const tick = (hi) => tone(hi ? 880 : 520, hi ? 880 : 520, hi ? 0.35 : 0.12, { type: 'triangle', vol: 0.2 });
const sniffSnd = () => { for (let i = 0; i < 3; i++) noise(0.06, 2500, 0.25, i * 0.11); };
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, { type: 'triangle', vol: 0.25, at: i * 0.13 }));
const sadTrombone = () => [392, 370, 349, 294].forEach((f, i) => tone(f, f * 0.97, 0.4, { type: 'sawtooth', vol: 0.12, at: i * 0.35, filter: 900 }));

/* ───────── little effects ───────── */
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}
const centerOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top }; };
function burst(el, emojis, count = 10, spread = 100) {
  const c = centerOf(el);
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span'), a = Math.random() * Math.PI * 2, d = spread * (0.5 + Math.random() * 0.7);
    s.className = 'pt'; s.textContent = emojis[i % emojis.length];
    s.style.cssText = `left:${c.x}px;top:${c.y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 20}px;--rot:${Math.random() * 360 - 180}deg`;
    $('fx').append(s); setTimeout(() => s.remove(), 1100);
  }
}
function bubble(el, text, cls = '') {
  const c = centerOf(el), b = document.createElement('div');
  b.className = 'bubble ' + cls; b.textContent = text;
  $('fx').append(b);
  const w = b.offsetWidth / 2 + 8;
  b.style.left = Math.max(w, Math.min(innerWidth - w, c.x)) + 'px'; b.style.top = Math.max(b.offsetHeight + 10, c.top - 4) + 'px';
  setTimeout(() => b.remove(), 1950);
}
function confetti(n = 40) {
  const em = ['🐾', '🦴', '⭐', '🎉', '❤️', '🐶', '🏁'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'conf'; s.textContent = em[i % em.length];
    s.style.cssText = `left:${Math.random() * 100}vw;animation-duration:${1.8 + Math.random() * 1.6}s;animation-delay:${Math.random() * 0.6}s;--rot:${Math.random() * 720 - 360}deg;font-size:${22 + Math.random() * 18}px`;
    $('fx').append(s); setTimeout(() => s.remove(), 4200);
  }
}
const catSVG = () => `<svg class="cat" viewBox="0 0 100 100"><path d="M18 40 L22 8 L44 28 Z M82 40 L78 8 L56 28 Z" fill="#8d8d99" stroke="#444" stroke-width="2" stroke-linejoin="round"/>
  <path d="M24 32 L25 16 L37 27 Z M76 32 L75 16 L63 27 Z" fill="#f7b6c2"/><ellipse cx="50" cy="56" rx="34" ry="30" fill="#9d9daa" stroke="#444" stroke-width="2"/>
  <ellipse cx="37" cy="50" rx="7" ry="8" fill="#9be15d"/><ellipse cx="63" cy="50" rx="7" ry="8" fill="#9be15d"/><ellipse cx="37" cy="50" rx="2" ry="7" fill="#111"/><ellipse cx="63" cy="50" rx="2" ry="7" fill="#111"/>
  <path d="M45 62 L55 62 L50 67 Z" fill="#ff8fa8"/><path d="M50 67 q-5 6 -10 2 M50 67 q5 6 10 2" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round"/>
  <g stroke="#333" stroke-width="1.5"><path d="M30 64 L8 60 M30 68 L8 72 M70 64 L92 60 M70 68 L92 72"/></g></svg>`;

/* ───────── the race and the network ───────── */
let S = null;          // the race (on a joined device: the host's copy)
let ui = 'menu';       // what's on top: 'menu' | 'help' | 'gameMenu' | 'confirmLeave' | 'paused' | 'peek' | null
let uiBack = null;
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0, media: null };
const online = () => NET.mode !== 'offline';
const isHost = () => NET.mode === 'host';
const mySeat = () => (S && S.players[NET.seat] ? NET.seat : null);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k]?.name || '?');
const now = () => Date.now();
const goAt = () => (S ? S.goAt + NET.skew : 0);          // this device's clock
const endsAt = () => (S && S.endsAt ? S.endsAt + NET.skew : 0);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtTime = (ms) => { const s = Math.max(0, ms / 1000); return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
const playing = () => (S ? S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out) : []);
const placeIcon = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;

/* ───────── 😀 quick reactions and 🔁 race again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !practice,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
const again = new Rematch({
  phase: () => watching() || practice ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: false, gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new race. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these (and the same settings)
    backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, cfg: { ...(S ? S.cfg : NET.cfg) } });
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
  playing: () => !!S && !practice && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out })).filter((p) => p.seat !== NET.seat),
  clocks: ['endsAt', 'goAt', 'waitAway'],
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.code = NET.code; st.hostSeat = k; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

// The puzzle each round, made again from its seed (the same on every device).
const puzCache = { key: '', puz: null, breeds: null };
function puzzle() {
  if (!S?.puz) return null;
  if (S.puz.seed == null) { // 👀 a watcher during a puzzle gets the pens only (no seed, so no dogs) until it ends
    const key = `w.${S.id}.${S.round}`;
    if (puzCache.key !== key) { puzCache.key = key; puzCache.puz = { n: S.puz.n, reg: S.puz.reg, dogs: [], diff: S.puz.diff }; puzCache.breeds = S.puz.breeds; }
    return puzCache.puz;
  }
  const key = `${S.puz.diff}.${S.puz.seed}`;
  if (puzCache.key !== key) {
    const p = D.practicePuzzle(S.puz.diff, S.puz.seed);
    puzCache.key = key; puzCache.puz = p;
    puzCache.breeds = D.levelBreeds(S.puz.seed, p.n, BREEDS.length).map((i) => BREEDS[i].id);
  }
  return puzCache.puz;
}

/* ───────── my own board (taps are checked here, so dogs pop up at once) ───────── */
// L: { key, found, bad, marks, hints, hintCell, frozenUntil }
let L = null, tool = 'mark';   // ✖️ Mark first: most taps cross out spots
// One tap marks, two quick taps find, unless Sudogku's 🔀 Find / Mark switch is on.
const tapsOn = () => !settings.switcher;   // one tap = ✖, two taps = 🐶 (unless the 🔀 Find / Mark switch is on)
const taps = () => tapsOn() && !practice;   // 🎓 practice always uses Find / Mark
let lastTap = null;   // { i, t } of the last single tap
const DOUBLE_MS = 400;
function toolRowHTML() {
  if (taps()) return `<div class="tapkey"><span>👆 1 tap = ✖️</span><span>👆👆 2 taps = 🐶</span></div>`;
  return `<div class="seg"><button class="${tool === 'find' ? 'on' : ''}" data-a="tool" data-v="find">🐶 Find</button><button class="${tool === 'mark' ? 'on' : ''}" data-a="tool" data-v="mark">✖️ Mark</button></div>`;
}
const roundKey = () => (S && S.puz ? `${S.id}.${S.round}` : '');
function syncLocal() {
  // 👀 a watcher's board is empty: no dogs found, no marks (where the dogs are shows when the puzzle ends)
  if (watching()) { if (S && S.puz && (!L || L.key !== roundKey())) L = { key: roundKey(), found: [], bad: [], marks: [], hints: 0, hintCell: -1, frozenUntil: 0 }; return; }
  const me = mySeat();
  if (!S || !S.puz || me == null || !S.prog[me]) return;
  const pr = S.prog[me], key = roundKey();
  if (!L || L.key !== key) {
    L = { key, found: [...pr.found], bad: [...pr.bad], marks: [], hints: pr.hints || 0, hintCell: -1, frozenUntil: 0 };
    return;
  }
  // after a reload or a lost message: keep both, and tell the host what it's missing
  let mine = false;
  for (const i of pr.found) if (!L.found.includes(i)) L.found.push(i);
  for (const i of pr.bad) if (!L.bad.includes(i)) L.bad.push(i);
  L.hints = Math.max(L.hints, pr.hints || 0);
  if (L.found.some((i) => !pr.found.includes(i)) || L.bad.some((i) => !pr.bad.includes(i)) || L.hints > (pr.hints || 0)) mine = true;
  if (mine && S.phase === 'play' && !R.finished(pr)) sendProg();
}
function sendProg() { if (L) send({ t: 'prog', found: L.found, bad: L.bad, hints: L.hints, marks: L.marks }); }
// ✖ marks go to the host a moment after they change, so players who have finished can follow along on this board.
let markTimer = 0;
function queueMarks() {
  clearTimeout(markTimer);
  markTimer = setTimeout(() => { if (S?.phase === 'play' && L && L.key === roundKey() && !R.finished(myProg())) sendProg(); }, 350);
}
const myProg = () => (S && mySeat() != null ? S.prog[mySeat()] : null);
const livesLeft = () => (L && S ? R.livesLeft(S.cfg, L.bad.length) : 0);
const iAmDone = () => !!(L && puzzle() && L.found.length >= puzzle().n);
const iAmOut = () => !!(S && L && livesLeft() <= 0) || myProg()?.outMs != null;
const frozenLeft = () => (L ? Math.max(0, L.frozenUntil - now()) : 0);
const holdingView = () => !!(S && (S.hold || (S.pause && !S.pause.no && S.pause.yes?.length)));
function canTap() {
  if (!S || S.phase !== 'play' || mySeat() == null || !L || !puzzle()) return false;
  if (now() < goAt() || (endsAt() && now() >= endsAt())) return false;
  if (iAmDone() || iAmOut() || frozenLeft() > 0 || S.hold || S.pause?.agreed) return false;
  if (S.players[mySeat()].out) return false;
  return true;
}

/* ───────── the host: runs the race ───────── */
let lastRoundEnd = 0;
function pump() {
  checkAllBack();
  saveHost(); broadcast(); syncLocal(); render(); sounds(); maybeReport();
}
function saveHost() { if (isHost() && S && !practice) store(ONLINE_KEY, S); }
function hostTick() {
  if (!isHost() || !S || S.phase !== 'play' || holding()) return;
  const was = S.waitAway || 0;
  if (R.shouldEnd(S, now(), playing())) endRound(S.endsAt && now() >= S.endsAt ? 'time' : 'done');
  else if ((S.waitAway || 0) !== was) pump();   // started or stopped waiting for a 💤 racer: tell everyone
}
function endRound(why = 'done') {
  if (!isHost() || !S || S.phase !== 'play') return;
  R.endRound(S, now(), puzzle()?.n || 0, why);
  lastRoundEnd = now();
  pump();
}
// A request from a player (or the host's own player). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The race hasn’t started.';
  const host = seat === HS();
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'prog': {
      if (holding() || S.pause?.agreed) return null;
      const p = puzzle(); if (!p) return null;
      if (R.progress(S, seat, msg, now(), p)) { hostTick(); if (S.phase === 'play') pump(); }
      return null;
    }
    case 'more':
      if (!host) return 'Only the host can add time.';
      if (S.phase === 'play' && S.endsAt) { S.endsAt = Math.max(S.endsAt, now()) + 60000; pump(); }
      return null;
    case 'endNow': if (!host) return 'Only the host can end the puzzle.'; endRound('host'); return null;
    case 'next':
      if (!host) return 'Only the host can start the next puzzle.';
      if (S.phase === 'results') { R.startRound(S, now()); pump(); }
      return null;
    case 'again': if (!host) return 'Only the host can do that.'; if (S.phase === 'over') backToLobby(); return null;
  }
  return 'Unknown move.';
}
function send(msg) {
  if (NET.mode === 'client') { NET.net?.send(msg); return; }
  if (!isHost()) return;
  const err = handle(mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── 🎓 practice race ─────────
   A one-puzzle race on this device against Leo 🦁, a pretend player, with no network (the same host code as a real
   room). The coach (pinochle/js/coach.js) explains the race and rings each dog's spot with why it must be there; only
   that spot can be tapped. Leo finds a dog every few seconds and finishes just after you. Nothing is saved or counted. */
let practice = null;   // { intro, timers: [], leo: dogs Leo has found }
const coach = new window.JGCoach({ name: '🏁 Sudogku Race', avoid: '#board', onExit: () => endPractice() });
const PSEED = 3;
const PINTRO = [
  { title: '🏁 Welcome to Sudogku Race!', body: '<p>Everyone gets the <b>same</b> puzzle at the same time. Who can find all the hidden dogs first?</p><p>🥇 First to finish gets 3 🦴, second 2, everyone else who finishes 1.</p>' },
  { title: '🐶 The rules', body: '<p>Each <b>row</b>, <b>column</b> and colored <b>pen</b> has exactly <b>one</b> dog, and dogs never <b>touch</b> (not even at the corners).</p><p>A wrong tap finds a 🐱 and costs a ❤️.</p><p>Let’s race <b>Leo</b> 🦁, a pretend player!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, timers: [], leo: [] }; tool = 'find'; lastTap = null;   // the coach asks for dog taps
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false, skew: 0,
    net: { send() {}, broadcast() {}, kick() {}, conns: new Map(), close() {} } });
  S = R.newGame({ players: [{ name: myName() || 'You', userId: null }, { name: 'Leo', userId: null, emoji: '🦁' }], cfg: { diff: 'easy', rounds: 1, sniffs: 1, wrong: 'hearts', time: 0 } });
  S.hostSeat = 0;
  R.startRound(S, now());
  S.puz.seed = PSEED;
  S.goAt = now() + 3600 * 1000;   // the countdown starts after the tips
  L = null; ui = null;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null; tool = 'mark';
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; L = null; ui = then === 'again' ? null : then;
  render();
  if (then === 'again') startPractice();
}
// Leo finds a dog every 7 seconds, but saves the last one until you're done.
function practiceBots() {
  if (!practice || !S || S.phase !== 'play' || now() < S.goAt || practice.ticking) return;
  practice.ticking = true;
  practice.timers.push(setTimeout(() => {
    if (!practice || !S || S.phase !== 'play') return;
    practice.ticking = false;
    const p = puzzle(), you = L ? L.found.length : 0;
    if (practice.leo.length < p.n - 1 || you >= p.n) {
      const next = p.dogs.find((i) => !practice.leo.includes(i));
      if (next != null) { practice.leo.push(next); handle(1, { t: 'prog', found: practice.leo.slice(), bad: [], hints: 0 }); }
    }
    render();
  }, L && L.found.length >= puzzle().n ? 1500 : 7000));
}
// The next dog to find and why it has to be there (the only free spot in a pen, a row or a column).
function lessonTarget() {
  const P = puzzle(); if (!P || !L) return null;
  const n = P.n, rc = (i) => [(i / n) | 0, i % n], taken = new Set(L.found);
  const blocked = new Set(); for (const i of L.found) for (const j of blockedBy(i)) blocked.add(j);
  const free = [...Array(n * n).keys()].filter((j) => !taken.has(j) && !blocked.has(j));
  const doneP = new Set(L.found.map((i) => P.reg[i])), doneR = new Set(L.found.map((i) => rc(i)[0])), doneC = new Set(L.found.map((i) => rc(i)[1]));
  for (const g of new Set(P.reg)) { const f = free.filter((j) => P.reg[j] === g); if (!doneP.has(g) && f.length === 1) return { i: f[0], why: 'pen', size: P.reg.filter((x) => x === g).length }; }
  for (let r = 0; r < n; r++) { const f = free.filter((j) => rc(j)[0] === r); if (!doneR.has(r) && f.length === 1) return { i: f[0], why: 'row' }; }
  for (let c = 0; c < n; c++) { const f = free.filter((j) => rc(j)[1] === c); if (!doneC.has(c) && f.length === 1) return { i: f[0], why: 'col' }; }
  const left = P.dogs.find((i) => !taken.has(i));
  return left == null ? null : { i: left, why: 'only' };
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; if (practice.intro >= PINTRO.length) { S.goAt = now() + R.COUNTDOWN_MS; } pump(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (!S) return { title: '…', body: '' };
  if (S.phase === 'over') return { title: '🏆 You won the race!', where: 'top',
    body: '<p>You finished first, so you get 3 🦴. Leo was second: 2 🦴.</p><p>A real race can have 1, 3 or 5 puzzles, and the most bones wins! Tap <b>🌐 Start a room</b> and share the code with friends.</p>',
    buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => endPractice('again')]] };
  if (now() < S.goAt) return { title: '3… 2… 1…', body: '<p>Get ready to race!</p>' };
  if (!L) return { title: '…', body: '' };
  if (L.found.length >= puzzle().n) return { title: '🎉 All found!', body: '<p>Waiting for Leo to finish…</p>' };
  const t = lessonTarget(); if (!t) return { title: '…', body: '' };
  const point = `#board .cell[data-i="${t.i}"]`;
  const leo = practice.leo.length ? `<p>🦁 Leo has found ${practice.leo.length}. Hurry!</p>` : '';
  if (!L.found.length) return { title: '👆 Go! Start small', point, body: `<p>The tiny pen${t.size === 1 ? ' has only <b>one</b> square, so its' : '’s'} dog can only be in one spot. Tap it!</p>` };
  if (L.found.length === 1) return { title: '🐾 Paw prints', point, body: `<p>🐾 Paw prints show where no dog can be. This pen has only <b>one</b> spot left without one. Tap it!</p>${leo}` };
  const why = { pen: 'This pen has only <b>one</b> free spot left.', row: 'This <b>row</b> has only <b>one</b> free spot left.', col: 'This <b>column</b> has only <b>one</b> free spot left.', only: 'Everywhere else is ruled out!' }[t.why];
  return { title: `🔎 Dog ${L.found.length + 1} of ${puzzle().n}`, point, body: `<p>${why} Tap it.</p>${leo}` };
}

/* ───────── ⏸️ finish later (copied from Gem Hunt's everyone-plays-at-once version) ───────── */
// Anyone can ask (☰ → ⏸️ Finish later). When everyone here says OK, the host saves the race in Supabase and it shows
// in ⏸️ Paused games at the top of the home page. Whoever taps ▶️ Resume becomes the host (HS()), and the race waits,
// with its clock stopped, until everyone is back or the host taps ▶️ Play now.
const HS = () => S?.hostSeat ?? 0;
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out);
let pausedGuests = false, pauseNoSeen = 0, pausedWatch = false;
function pauseAction(seat, ok, leave = false) {
  if (!isHost()) return 'Only online races can be paused.';
  if (S.phase === 'over') return 'The race is over.';
  if (S.pause?.agreed && !S.pause.failed) return null;
  if (leave) { if (seat !== NET.seat) { kick(seat); if (S.pause?.by === seat) S.pause = null; pump(); } return null; }
  if (ok && !S.pause && !canPause()) return 'To finish later, the host needs to sign in with an account.';
  if (S.pause?.failed) S.pause = null;
  const r = pauseVote(S, seat, ok, pauseVoters());
  if (r === 'no') { const at = S.pause?.at; setTimeout(() => { if (S?.pause?.no != null && S.pause.at === at) { S.pause = null; pump(); } }, 20000); }
  if (r === 'agreed') savePause();
  pump();
  return null;
}
async function savePause() {
  const state = JSON.parse(JSON.stringify(S));
  delete state.pause; delete state.resumeId; delete state.goNow; delete state.holdFrom;
  state.pausedAt = now();
  const people = S.players.map((p) => ({ userId: p.userId || null, name: p.name }));
  try {
    await savePaused({ game: 'dogdoku-race', label: LABEL, state, players: people, summary: S.round ? `Puzzle ${S.round} of ${S.cfg.rounds}` : null });
    if (S.resumeId) donePaused(S.resumeId);
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.out && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
function closePaused() {
  if (!S?.pause?.saved) return;
  pausedGuests = !!S.pause.guests;
  const w = watching();
  if (isHost()) store(ONLINE_KEY, null);
  clearTimeout(retryTimer);
  leaveOnline(true);
  NET.watching = false; pausedWatch = w;
  setURL({});
  S = null; L = null; ui = 'paused';
  render();
}
let resumedId = null;   // a resumed ⏸️ race's clock includes the time it was paused, so it isn't counted
async function resumeFromList(id) {
  await verify().catch(() => {});
  if (!account.user) { ui = 'menu'; NET.msg = 'Sign in with your account to finish a paused race.'; render(); return; }
  NET.busy = true; NET.msg = 'Opening your paused race…'; ui = 'menu'; render();
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { NET.busy = false; NET.msg = e.message; render(); return; }
  NET.busy = false;
  if (!row.state) { form.code = row.code; NET.msg = `${row.hostName || 'Someone'} already opened it. Joining…`; joinGame(row.code); return; }
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that race.'; render(); return; }
  Object.assign(st.players[k], { token: myToken, out: false });
  st.code = code; st.hostSeat = k;
  st.resumeId = id; resumedId = st.id; st.holdFrom = st.pausedAt || now();
  delete st.pause; delete st.pausedAt;
  hostGame(st);
}
const awayPerson = (p) => p.away && !p.out;
const holding = () => backup.holding() || (isHost() && !!S?.resumeId && !S.goNow && S.phase !== 'over' && S.players.some(awayPerson));
const holdPeople = () => S.players.filter((p) => !p.out).map((p) => ({ name: p.name, back: !p.away }));
// When everyone is back (or the host taps ▶️ Play now) the clocks start again where they stopped.
function checkAllBack() {
  if (!isHost() || !S?.resumeId) return;
  const all = !S.players.some(awayPerson) || S.phase === 'over';
  if ((all || S.goNow) && S.holdFrom) { R.shiftClocks(S, now() - S.holdFrom); delete S.holdFrom; }
  if (all) { donePaused(S.resumeId); delete S.resumeId; delete S.goNow; }
}

/* ───────── online: hosting ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, cfg }: the host left, so this device opens the same room again (🔁 rematch.js).
async function hostGame(resume, takeOver, handoff) {   // handoff = { tries, sure }: ⭐ backup.js
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  const fixed = resume ? resume.code : takeOver?.code;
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
    S = null; L = null;
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, seat: 0, skew: 0 });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < R.MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else if (!p.out) Object.assign(p, { away: true, peerId: null });
      });
    } else {
      NET.cfg = R.cleanCfg(takeOver?.cfg || cfg);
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
    const Lb = NET.lobby;
    let i = Lb.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (Lb.length >= R.MAX_PLAYERS) return { error: `This room is full (${R.MAX_PLAYERS} players).` };
      Lb.push(lobbySeat()); i = Lb.length - 1;
    }
    Lb[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
  if (k < 0) return { error: 'This race has already started. Ask the host to start a new one.' };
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
  if (msg.t === 'help') return;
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

// 👥 host tools: take out someone who is stuck, so the race doesn't wait for them.
const tools = new HostTools({
  before: $('helpBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The race won’t wait for them anymore. Their 🦴 bones are kept.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (!isHost()) return [];
  if (!S) return (NET.lobby || []).map((x, k) => [x, k]).filter(([x]) => !x.host).map(([x, k]) => ({ seat: k, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
  const n = puzzle()?.n || 0;
  return S.players.map((p, k) => [p, k]).filter(([, k]) => k !== HS()).map(([p, k]) => {
    const pr = S.prog[k];
    return {
      seat: k, name: p.name, avatar: p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'), canKick: !p.out,
      status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
        : S.phase !== 'play' ? '🙂 here' : pr?.doneMs != null ? '✅ finished' : pr?.outMs != null ? '🙀 out of this puzzle' : `🐶 ${pr?.found.length || 0} of ${n} dogs`,
    };
  });
}
function kick(k) {
  if (!isHost() || k === HS()) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const Lb = NET.lobby; if (!Lb?.[k]) return;
    NET.net.kick(k, bye('room'));
    Lb.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('race'));
  Object.assign(p, { out: true, away: false, peerId: null, cam: false, mic: false });
  toast(`${p.name} is out of the race.`);
  pump();
}
function renderHostTools() { tools.show(isHost() && !practice && !!(S || NET.lobby)); tools.refresh(); }

function startOnline() {
  const Lb = NET.lobby, c = R.cleanCfg(NET.cfg);
  if (Lb.length < 2) { toast('Wait for someone to join.'); return; }
  try { S = R.newGame({ players: Lb.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false, out: false })), cfg: c }); }
  catch (e) { toast(e.message); return; }
  S.code = NET.code; S.hostSeat = 0;
  R.startRound(S, now());
  store(CFG_KEY, c); Object.assign(cfg, c);
  NET.lobby = null; lastReport = '';
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.cfg = { ...S.cfg };
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; L = null; ui = null; store(ONLINE_KEY, null);
  pump();
}
// What each device gets: everything but the join tokens.
function viewFor() {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  delete v.holdFrom;
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const t = now();
  if (S) { const v = viewFor(); NET.net.broadcast((seat) => ({ t: 'state', seat, S: v, code: NET.code, now: t })); }
  else if (NET.lobby) {
    const l = NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg }, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}
// 👀 What a watcher gets. Players' devices make the puzzle (and so the answer) from its seed, so while a puzzle is on,
// a watcher gets only the pens (and which dog breed lives in each), with no seed, and each player's dogs found and
// wrong taps as counts only (no spots). Once the puzzle ends everyone sees where the dogs were, so the seed comes too.
function watchView() {
  if (S) {
    const v = viewFor();
    if (v.phase === 'play' && v.puz) {
      const P = puzzle();
      v.puz = { diff: S.puz.diff, n: P.n, reg: P.reg.slice(), breeds: puzCache.breeds.slice() };
      v.prog = v.prog.map((pr) => ({ ...pr, found: pr.found.map(() => -1), bad: pr.bad.map(() => -1), marks: [] }));
    }
    return { t: 'state', seat: -1, S: v, code: NET.code, now: now() };
  }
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
    leaveOnline(true);
    Object.assign(NET, { mode: 'client', code, peer, net: client, msg: '', lost: false, seat: watch ? -1 : 0, watching: watch });
    setupMedia(peer);
    setURL(watch ? { watch: code } : { join: code });
    ui = null;
  } catch (e) {
    try { peer?.destroy(); } catch { /* */ }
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
    case 'state':
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S;
      if (msg.now) NET.skew = now() - msg.now;
      if (S.pause?.saved) setTimeout(closePaused, 1200);
      syncLocal(); render(); sounds(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null; L = null; render(); break;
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
  try { NET.net?.close(); } catch { /* */ }
  try { NET.peer?.destroy(); } catch { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, skew: 0, watch: null, watching: quiet ? NET.watching : false });
  if (quiet) return;
  if (was === 'host') {
    store(ONLINE_KEY, null);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; L = null; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Letter Dash and Gem Hunt) ───────── */
let mediaWant = null;
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
function mediaPeople() {
  if (S) return S.players.map((p, k) => ({ k, peerId: !p.away && !p.out ? p.peerId : null, cam: p.cam, mic: p.mic }));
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
    if (!spot) { if (v) { v.srcObject = null; v.remove(); vids.delete(x.k); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.k, v); }
    v.classList.toggle('mirror', isMe);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) spot.append(v);
    v.play().catch(() => {});
  }
  for (const [k, v] of vids) if (!people.some((x) => x.k === k)) { v.srcObject = null; v.remove(); vids.delete(k); }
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

/* ───────── sounds when the race changes ───────── */
let lastPhase = '';
function sounds() {
  const key = S ? `${S.id}.${S.round}.${S.phase}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key;
  if (first || !S) return;
  if (S.phase === 'results' || S.phase === 'over') {
    const me = mySeat(), r = S.last?.results.find((x) => x.seat === me);
    if (S.phase === 'over' && S.winners.includes(me)) { fanfare(); confetti(); }
    else if (r?.first) { fanfare(); confetti(30); }
    else tone(523, 523, 0.25, { type: 'triangle', vol: 0.2 });
    if (ui === 'peek') ui = null;
  }
}

/* ───────── stats (accounts in Supabase: supabase/dogdoku_race.sql) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = load(DONE_KEY, []);
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const st = R.standings(S), placeOf = new Map(st.map((x) => [x.seat, x.place]));
  const g = {
    id: S.id, rounds: S.round, diff: S.cfg.diff, sniffs: S.cfg.sniffs, wrong: S.cfg.wrong, time: S.cfg.time, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ userId: p.userId || null, name: p.name, place: placeOf.get(k), bones: p.bones, firsts: p.firsts, solved: p.solved, dogs: p.dogs, bestMs: p.best })),
  };
  store(DONE_KEY, [...done, S.id].slice(-50));
  sendReport(g);
}
async function rpc(fn, args) {
  if (!sb) throw new Error('Stats need the James Games account system, which didn’t load. Check your internet.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('dogdoku_race_report_game', { g }); lastReport = 'sent'; }
  catch (e) {
    if (!permanent(e?.message || '')) store(PENDING_KEY, [...load(PENDING_KEY, []).filter((x) => x.id !== g.id), g].slice(-20));
    lastReport = 'later';
  }
  render();
}
async function flushPending() {
  if (!account.user || !sb) return;
  const pend = load(PENDING_KEY, []);
  if (!pend.length) return;
  const keep = [];
  for (const g of pend) {
    if (!g.players.some((p) => p.userId === account.user.id)) { keep.push(g); continue; }
    try { await rpc('dogdoku_race_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  store(PENDING_KEY, keep);
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft14">🔑 Sign in on the Sudogku Race start screen to keep stats for your races.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft14">📊 Saving to your stats…</p>', sent: '<p class="soft14">📊 Saved to your stats! See them on the 🏆 Leaderboard.</p>', later: '<p class="soft14">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}

/* ───────── drawing ───────── */
function render() {
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // counts each race once for the 📈 Usage page (not for 👀 watchers)
  renderTop();
  renderView();
  renderModal();
  renderMedia();
  renderHostTools();
  // ⏱ the host sends how long the online race took, so the waiting room's time guess learns (not for a resumed ⏸️ race)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('dogdoku-race', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: S.id === resumedId });
}
function renderTop() {
  let t = '🏁 Sudogku Race';
  if (S && S.phase !== 'over') t = `🏁 Puzzle ${S.round} <small>of ${S.cfg.rounds}${online() ? ` · ${esc(NET.code)}${NET.lost ? ' ⚠️' : ''}` : ''}</small>`;
  else if (NET.lobby) t = `🏁 Room ${esc(NET.code)}`;
  if ($('title').innerHTML !== t) $('title').innerHTML = t;
}

let viewKey = '', viewHTML = '';
function setView(key, html) {
  if (key === viewKey && html === viewHTML) return false;
  viewKey = key; viewHTML = html;
  $('view').innerHTML = html;
  return true;
}
function renderView() {
  if (S && S.puz && (mySeat() != null || watching()) && L) {
    const key = 'play:' + L.key;
    if (viewKey !== key) {
      viewKey = key; viewHTML = '';
      $('view').innerHTML = playHTML();
      drawBoard();
    }
    updatePlay();
    return;
  }
  if (NET.lobby) { setView('lobby', `<div class="wrap"><div class="card">${lobbyHTML()}</div></div>`); return; }
  setView('menu', `<div class="wrap">${menuHTML()}</div>`);
}

/* the board */
function borderStyle(i, n, reg) {
  const [r, c] = [(i / n) | 0, i % n], th = 'max(2px,calc(var(--cs) * .045))', tn = '.5px';
  const side = (rr, cc) => (rr < 0 || cc < 0 || rr >= n || cc >= n ? '0' : reg[rr * n + cc] !== reg[i] ? th : tn);
  return `border-width:${side(r - 1, c)} ${side(r, c + 1)} ${side(r + 1, c)} ${side(r, c - 1)}`;
}
function playHTML() {
  const sn = S.cfg.sniffs;
  return `<div class="play">
    <div class="boardbox"><div id="board"></div><div class="cover" id="cover" hidden></div></div>
    <div class="side">
      <div class="racers" id="racers"></div>
      <div class="racebar" id="racebar"></div>
      ${watching() ? '' : `<div class="tools" id="toolRow">${toolRowHTML()}</div>
      <div class="tools">
        ${sn ? `<button class="tbtn" data-a="hint" id="hintBtn">👃 Sniff<span class="n" id="hintN">${sn - (L?.hints || 0)}</span></button>` : ''}
        <button class="tbtn" data-a="clearMarks" aria-label="Clear marks">🧽 Clear ✖</button>
      </div>`}
      <div class="tools" id="hostbar"></div>
    </div></div>`;
}
const cellEl = (i) => document.querySelector(`#board .cell[data-i="${i}"]`);
const rc = (i) => { const n = puzzle().n; return [(i / n) | 0, i % n]; };
const breedAt = (i) => BREED_BY_ID[puzCache.breeds[puzzle().reg[i]]];
const cellsOfPen = (g) => puzzle().reg.map((r, i) => (r === g ? i : -1)).filter((i) => i >= 0);
function blockedBy(i) {
  const P = puzzle(), n = P.n, [r, c] = rc(i), out = new Set();
  for (let j = 0; j < n * n; j++) {
    const [r2, c2] = rc(j);
    if (j !== i && (r2 === r || c2 === c || P.reg[j] === P.reg[i] || (Math.abs(r2 - r) <= 1 && Math.abs(c2 - c) <= 1))) out.add(j);
  }
  return out;
}
function autoSet() { const s = new Set(), b = B(); if (b && settings.auto) for (const i of b.found) for (const j of blockedBy(i)) s.add(j); return s; }

/* 👀 Following along: once you've finished (or are out of ❤️), your board can show another racer's board instead,
   live: their dogs, wrong taps and ✖ marks. It starts by itself a moment after you finish; tap a racer to switch. */
let follow = null;          // the seat whose board is shown, or null for your own
let followPicked = false;   // you picked (or picked your own board), so don't switch by yourself
let followSeen = null;      // what the followed board looked like last time: { seat, found, bad, marks }
let followTimer = 0, followRound = '';
const following = () => follow != null;
function B() {
  if (follow != null && S?.prog[follow]) { const pr = S.prog[follow]; return { found: pr.found, bad: pr.bad, marks: pr.marks || [], hintCell: -1 }; }
  return L;
}
// You can follow once you can't tap any more in this puzzle (and not in 🎓 practice or as a 👀 watcher).
function canFollow() {
  if (!S || S.phase !== 'play' || practice || watching() || mySeat() == null || !L) return false;
  return iAmDone() || iAmOut() || R.finished(myProg()) || !!S.players[mySeat()]?.out;
}
// Racers you could follow: still racing first, then the ones who have finished.
function followable() {
  const me = mySeat(), ks = S.players.map((p, k) => k).filter((k) => k !== me && S.prog[k]);
  const racing = ks.filter((k) => !R.finished(S.prog[k]) && !S.players[k].away && !S.players[k].out);
  return { racing, all: [...racing, ...ks.filter((k) => !racing.includes(k))] };
}
function setFollow(k, picked) {
  if (k != null && (!canFollow() || k === mySeat() || !S.prog[k])) return;
  if (picked) followPicked = true;
  if (k === follow) return;
  follow = k; followSeen = null;
  drawBoard();
  updatePlay();
}
// Called whenever the play screen updates.
function syncFollow() {
  const rk = roundKey();
  if (rk !== followRound) { followRound = rk; followPicked = false; clearTimeout(followTimer); followTimer = 0; if (follow != null) { follow = null; followSeen = null; drawBoard(); } }
  if (!canFollow()) {
    if (follow != null) { follow = null; followSeen = null; drawBoard(); }
    return;
  }
  const { racing } = followable();
  // by itself: a moment after you finish, follow someone still racing; when they finish, move on to the next one
  const want = !followPicked && racing.length && (follow == null || !racing.includes(follow));
  if (want && !followTimer) followTimer = setTimeout(() => { followTimer = 0; if (!followPicked && canFollow()) { const r = followable().racing; if (r.length && (follow == null || !r.includes(follow))) setFollow(r[0], false); } }, follow == null ? 2500 : 3000);
  if (follow == null) return;
  // show what changed on their board since last time
  const pr = S.prog[follow]; if (!pr) return;
  const now2 = { seat: follow, found: pr.found.slice(), bad: pr.bad.slice(), marks: (pr.marks || []).slice() };
  const was = followSeen; followSeen = now2;
  if (!was || was.seat !== follow) return;
  const newDogs = now2.found.filter((i) => !was.found.includes(i)), newBad = now2.bad.filter((i) => !was.bad.includes(i));
  for (const i of newDogs) { putDog(i, true); refreshMarks(true, i); const el = cellEl(i); if (el) burst(el, ['🐾', '⭐'], 6); }
  for (const i of newBad) { const el = cellEl(i); if (el) { el.insertAdjacentHTML('beforeend', catSVG()); setTimeout(() => el.querySelector('.cat')?.remove(), 1450); } }
  if (!newDogs.length && (newBad.length || now2.marks.join() !== was.marks.join())) refreshMarks(false);
}
function drawBoard() {
  const b = $('board'), P = puzzle(); if (!b || !P) return;
  const n = P.n;
  b.style.gridTemplateColumns = b.style.gridTemplateRows = `repeat(${n},1fr)`;
  b.style.setProperty('--cs', `calc(var(--bs) / ${n})`);
  b.parentElement.style.setProperty('--cs', `calc(var(--bs) / ${n})`);
  b.innerHTML = P.reg.map((g, i) => `<div class="cell" data-i="${i}" role="button" aria-label="Row ${((i / n) | 0) + 1}, column ${(i % n) + 1}" style="background-color:${PEN[g]};${borderStyle(i, n, P.reg)}"><span class="mk"></span></div>`).join('');
  for (const i of B().found) putDog(i, false);
  refreshMarks(false);
  revealed = false;
  $('board').parentElement.classList.toggle('following', follow != null);
  document.querySelector('.play .side')?.classList.toggle('following', follow != null);
}
function putDog(i, fresh) {
  const el = cellEl(i), b = breedAt(i); if (!el) return;
  el.querySelector('.dog.reveal')?.remove();
  el.insertAdjacentHTML('beforeend', dogSVG(b.id, { cls: fresh ? 'pop happy' : '' }));
  el.querySelector('.dog').style.setProperty('--d', `${(-Math.random() * 5).toFixed(2)}s`);
  for (const j of cellsOfPen(puzzle().reg[i])) cellEl(j)?.classList.add('done-pen');
  el.classList.remove('x', 'auto', 'hint');
  if (fresh) setTimeout(() => el.querySelector('.dog')?.classList.remove('pop', 'happy'), 1500);
}
function refreshMarks(animate, from = -1) {
  const b = B(); if (!b) return;
  const auto = autoSet(), marks = new Set(b.marks), bad = new Set(b.bad), dogs = new Set(b.found);
  document.querySelectorAll('#board .cell').forEach((el) => {
    const i = +el.dataset.i;
    const isAuto = auto.has(i) && !dogs.has(i) && !bad.has(i);
    if (isAuto && animate && !el.classList.contains('auto') && from >= 0) {
      const [r, c] = rc(i), [r0, c0] = rc(from);
      el.style.setProperty('--ad', `${(Math.max(Math.abs(r - r0), Math.abs(c - c0)) * 0.07).toFixed(2)}s`);
    }
    el.classList.toggle('auto', isAuto);
    el.classList.toggle('x', marks.has(i) && !dogs.has(i) && !bad.has(i) && !isAuto);
    el.classList.toggle('bad', bad.has(i));
    el.classList.toggle('hint', i === b.hintCell && !dogs.has(i));
  });
}
// After a puzzle ends, everyone sees where the dogs they missed were hiding.
let revealed = false;
function revealDogs() {
  if (revealed || !L || !puzzle()) return;
  revealed = true;
  for (const i of puzzle().dogs) {
    if (L.found.includes(i)) continue;
    const el = cellEl(i); if (!el || el.querySelector('.dog')) continue;
    el.classList.remove('x', 'auto', 'hint');
    el.insertAdjacentHTML('beforeend', dogSVG(breedAt(i).id, { cls: 'reveal still' }));
  }
}

/* the parts of the play screen that change */
let racersHTML = '', barHTML = '', hostHTML = '', lastCount = -1;
function updatePlay() {
  const P = puzzle(), me = mySeat();
  // the racers
  wantAvatars(S.players.map((p) => p.userId));
  const rows = S.players.map((p, k) => {
    const pr = S.prog[k] || { found: [], bad: [] };
    const nf = pr.found.length, pct = Math.round((100 * nf) / P.n);
    let st;
    if (p.out) st = '🚫';
    else if (pr.doneMs != null) { const place = S.prog.filter((x) => x.doneMs != null && x.doneMs < pr.doneMs).length + 1; st = `${placeIcon(place)} ${fmtTime(pr.doneMs)}`; }
    else if (pr.outMs != null) st = '🙀 out';
    else if (p.away) st = '💤';
    else st = `🐶 ${nf}/${P.n}`;
    const hearts = S.cfg.wrong === 'any' || p.out ? '' : `${'❤️'.repeat(R.livesLeft(S.cfg, pr.bad.length))}`;
    const fol = canFollow() && k !== me ? ` data-a="follow" data-v="${k}" role="button"` : k === me && following() ? ' data-a="follow" data-v="me" role="button"' : '';
    return `<div class="racer${k === me ? ' me' : ''}${k === follow ? ' followed' : ''}${fol ? ' tappable' : ''}${p.away || p.out ? ' gone' : ''}"${fol}><span class="rav" data-vid="${k}">${avatarHTML(p.userId, p.emoji || '🙂')}</span>
      <div class="rinfo"><div class="rname">${esc(k === me ? 'You' : p.name)}${mediaTags(p)}</div><div class="rbar"><i style="width:${pct}%"></i></div></div>
      <div class="rstat">${st}<small>🦴 ${p.bones}${hearts ? ' · ' + hearts : ''}</small></div></div>`;
  }).join('');
  if (rows !== racersHTML) { racersHTML = rows; $('racers').innerHTML = rows; }
  syncFollow();
  // my status: hearts, clock, what's happening
  const lives = livesLeft();
  const heartTxt = watching() ? '<span class="pill">👀 Watching</span>' : S.cfg.wrong === 'any' ? '<span class="pill">🐱 Wrong taps freeze you</span>' : `<div class="hearts">${Array.from({ length: S.cfg.wrong === 'out' ? 1 : R.HEARTS }, (_, i) => `<span class="${i < lives ? '' : 'gone'}">❤️</span>`).join('')}</div>`;
  let banner = '';
  const pr = myProg();
  if (S.phase === 'play' && S.waitAway && R.awayRacing(S).length) {
    banner = `⏳ Waiting up to a minute for <b>${esc(R.awayRacing(S).map(nameOf).join(' & '))}</b> to come back and finish…${isHost() ? ' (or tap ⏹️ End puzzle)' : ''}`;
  } else if (S.phase === 'play') {
    if (watching()) banner = '👀 You’re watching. Can you spot the dogs too?';
    else if (following()) banner = `👀 You’re following <b>${esc(S.players[follow].name)}</b>’s board${R.finished(S.prog[follow]) ? (S.prog[follow].doneMs != null ? ': all done! 🎉' : ': out of this puzzle 🙀') : ''}. Tap a racer to switch.`;
    else if (pr?.doneMs != null) banner = `🎉 You finished in ${fmtTime(pr.doneMs)}! Watch the others…`;
    else if (iAmDone()) banner = '🎉 All dogs found! Checking your time…';
    else if (iAmOut()) banner = S.cfg.wrong === 'out' ? '🙀 A wrong tap! You’re out of this puzzle.' : '🙀 Out of ❤️! Watch the others finish.';
    else if (S.players[me].out) banner = '🚫 The host took you out of the race.';
  } else banner = S.phase === 'over' ? '🏁 The race is over!' : `🏁 Puzzle ${S.round} is over!`;
  const bar = `${heartTxt}<span class="clockpill" id="clock"></span>${banner ? `<div class="banner" style="width:100%">${banner}</div>` : ''}`;
  if (bar !== barHTML) { barHTML = bar; $('racebar').innerHTML = bar; }
  // host tools in the play area, and the way back to the scores
  let hb = '';
  if (S.phase === 'play' && isHost()) {
    if (S.endsAt) hb += '<button class="btn small gray" data-a="more">➕ 1 min</button>';
    hb += '<button class="btn small gray" data-a="endNow">⏹️ End puzzle</button>';
  }
  if (following()) hb += '<button class="btn small blue" data-a="follow" data-v="me">🐶 My board</button>';
  else if (canFollow() && followable().all.length) hb += `<button class="btn small blue" data-a="follow" data-v="${followable().racing[0] ?? followable().all[0]}">👀 Follow ${esc(S.players[followable().racing[0] ?? followable().all[0]].name)}</button>`;
  if (S.phase !== 'play' && ui === 'peek') hb += `<button class="btn green" data-a="unpeek">🏁 ${S.phase === 'over' ? 'Final scores' : 'Scores'}</button>`;
  if (hb !== hostHTML) { hostHTML = hb; $('hostbar').innerHTML = hb; }
  const hb2 = $('hintBtn');
  if (hb2) { const left = S.cfg.sniffs - (L?.hints || 0); $('hintN').textContent = left; hb2.disabled = left <= 0 || !canTap(); }
  if (S.phase !== 'play') revealDogs();
  if (L && !following() && L.found.length !== lastCount) { lastCount = L.found.length; refreshMarks(false); }
  updateClock();
}
// Four times a second: the 3-2-1 count, the clock, a frozen board.
let lastCountNum = null, goFlash = 0;
function updateClock() {
  if (!S || !$('cover')) return;
  const cov = $('cover'), t = now();
  let html = '', light = false;
  if (S.hold) html = '';
  else if (S.phase === 'play' && t < goAt()) {
    const n = Math.ceil((goAt() - t) / 1000);
    const show = n > 3 ? '🐾' : n;
    html = `<div><div style="font-size:clamp(20px,4vw,30px)">${esc(DIFF_SHORT[S.puz.diff])} ${puzzle().n}×${puzzle().n} · Puzzle ${S.round} of ${S.cfg.rounds}</div><div class="n">${show}</div><div>Get ready!</div></div>`;
    if (n !== lastCountNum) { lastCountNum = n; if (n <= 3) tick(false); }
  } else if (S.phase === 'play' && frozenLeft() > 0) {
    light = true;
    html = `<div>🐱 Frozen!<br>${Math.ceil(frozenLeft() / 1000)}</div>`;
  } else if (S.phase === 'play' && t < goFlash) {
    light = true;
    html = '<div class="n">GO!</div>';
  }
  if (S.phase === 'play' && t >= goAt() && lastCountNum != null && lastCountNum <= 3) { lastCountNum = null; goFlash = t + 800; tick(true); }
  if (cov.dataset.h !== html) { cov.dataset.h = html; cov.innerHTML = html; cov.hidden = !html; cov.classList.toggle('light', light); }
  const clk = $('clock');
  if (clk) {
    const left = S.phase === 'play' && endsAt() ? Math.max(0, endsAt() - Math.max(t, goAt())) : 0;
    const txt = S.phase === 'play' ? (endsAt() ? `⏱️ ${fmt(left)}` : `⏱️ ${fmt(Math.max(0, t - goAt()) + 999)}`) : '';
    if (clk.textContent !== txt) clk.textContent = txt;
    clk.hidden = !txt;
    clk.classList.toggle('low', !!endsAt() && S.phase === 'play' && t >= goAt() && left <= 10000);
  }
  const hint = $('hintBtn'); if (hint) hint.disabled = S.cfg.sniffs - (L?.hints || 0) <= 0 || !canTap();
}
setInterval(() => { hostTick(); if (S && L && viewKey.startsWith('play:')) updateClock(); if (practice) { coach.show(practiceTip()); practiceBots(); } }, 250);

/* ───────── playing ───────── */
function findTap(i) {
  if (!canTap() || L.found.includes(i) || L.bad.includes(i)) return;
  if (practice && i !== lessonTarget()?.i) { toast('In practice, tap the spot with the 👆'); return; }
  const el = cellEl(i);
  if (autoSet().has(i)) {
    el.classList.remove('wiggle'); void el.offsetWidth; el.classList.add('wiggle'); blip();
    if (!findTap.told) { findTap.told = true; toast('🐾 No dog can hide on a paw print'); }
    return;
  }
  if (L.marks.includes(i)) { L.marks = L.marks.filter((x) => x !== i); refreshMarks(false); return; }
  if (puzzle().dogs.includes(i)) foundDog(i); else wrongSpot(i);
}
function foundDog(i) {
  L.found.push(i);
  L.marks = L.marks.filter((x) => x !== i);
  if (L.hintCell === i) L.hintCell = -1;
  const b = breedAt(i), el = cellEl(i);
  putDog(i, true);
  refreshMarks(true, i);
  lastCount = L.found.length;
  // In a race nothing pops up over the board (no "Woof!" bubble, no flying emoji): it would cover spots and slow you down.
  bark(b);
  sendProg();
  if (iAmDone()) { fanfare(); confetti(30); }
  updatePlay();
}
function wrongSpot(i) {
  L.bad.push(i);
  const el = cellEl(i);
  el.insertAdjacentHTML('beforeend', catSVG());
  setTimeout(() => el.querySelector('.cat')?.remove(), 1450);
  meow(); setTimeout(thud, 250);
  $('board').classList.add('shake'); setTimeout(() => $('board')?.classList.remove('shake'), 450);
  if (S.cfg.wrong === 'any') { L.frozenUntil = now() + R.FREEZE_MS; bubble(el, '🐱 Meow! Frozen for 5 seconds!', 'cat'); }
  else bubble(el, 'Meow! Not a dog!', 'cat');
  setTimeout(() => refreshMarks(false), 900);
  sendProg();
  if (livesLeft() <= 0) setTimeout(sadTrombone, 600);
  updatePlay(); updateClock();
}
function hint() {
  if (!canTap() || L.hints >= S.cfg.sniffs) return;
  const cell = D.hintCell(puzzle(), L.found);
  if (cell == null) return;
  L.hints++; L.hintCell = cell;
  L.marks = L.marks.filter((x) => x !== cell);
  refreshMarks(false);
  const el = cellEl(cell);
  bubble(el, '👃 Sniff sniff… a dog is here!', 'sniff');
  burst(el, ['💨', '👃', '🐾'], 6, 60);
  sniffSnd();
  sendProg();
  updatePlay();
}
function setMark(i, on) {
  if (!L || L.found.includes(i) || L.bad.includes(i) || autoSet().has(i)) return;
  const has = L.marks.includes(i);
  if (on && !has) L.marks.push(i);
  else if (!on && has) L.marks = L.marks.filter((x) => x !== i);
  else return;
  refreshMarks(false);
  queueMarks();
}
// Board touches: Find mode taps; Mark mode taps or drags. Holding a finger in Find mode marks a spot.
// Without the 🔀 Find / Mark switch, one tap (or a drag) marks and a quick second tap on the same spot finds.
let drag = null;
const marking = () => taps() || tool === 'mark';
const cellFromPoint = (x, y) => { const el = document.elementFromPoint(x, y)?.closest?.('#board .cell'); return el ? +el.dataset.i : -1; };
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('#board .cell');
  if (!el || !L) return;
  e.preventDefault();
  audio();
  if (!canTap()) return;
  const i = +el.dataset.i;
  drag = { start: i, last: i, moved: false, long: false, id: e.pointerId };
  if (taps() && lastTap && lastTap.i === i && e.timeStamp - lastTap.t < DOUBLE_MS) { drag.second = true; return; }
  if (marking()) { drag.paint = !L.marks.includes(i); setMark(i, drag.paint); }
  else drag.timer = setTimeout(() => { if (!drag || drag.moved) return; drag.long = true; setMark(i, !L.marks.includes(i)); navigator.vibrate?.(20); }, 450);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const i = cellFromPoint(e.clientX, e.clientY);
  if (i < 0 || i === drag.last) return;
  drag.last = i; drag.moved = true;
  if (drag.second) { drag.second = false; drag.paint = !L.marks.includes(drag.start); setMark(drag.start, drag.paint); }
  if (marking()) setMark(i, drag.paint);
});
document.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  clearTimeout(drag.timer);
  const d = drag; drag = null;
  if (taps()) {
    if (d.second) {
      // Second quick tap: take back the first tap's ✖ and look for a dog there.
      lastTap = null;
      if (L?.marks.includes(d.start)) { L.marks = L.marks.filter((x) => x !== d.start); refreshMarks(false); }
      findTap(d.start);
      return;
    }
    lastTap = d.moved ? null : { i: d.start, t: e.timeStamp };
    return;
  }
  if (tool === 'mark') return;
  if (!d.moved && !d.long) findTap(d.start);
});
document.addEventListener('pointercancel', () => { if (drag) clearTimeout(drag.timer); drag = null; });

/* ───────── pop-ups ───────── */
let modalHTML = '';
function renderModal() {
  const html = modalContent();
  if (html === modalHTML) return;
  modalHTML = html;
  const ov = $('ov');
  if (!html) { ov.classList.remove('on'); ov.innerHTML = ''; return; }
  ov.innerHTML = `<div class="panel">${html}</div>`;
  ov.classList.add('on');
}
function modalContent() {
  const me = mySeat();
  if (S?.pause && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) {
    return pauseHTML(S.pause, me, (k) => nameOf(k), esc, { leave: 'continue', host: isHost() });
  }
  if (S?.hold) return waitHTML(S.hold, NET.code, isHost(), esc);
  if (ui === 'help') return helpHTML();
  if (ui === 'gameMenu') return gameMenuHTML();
  if (ui === 'settings') return settingsPanelHTML();
  if (ui === 'confirmLeave') {
    return `${NAME_TAG}<h2>🚪 Leave the race?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You’re the host, so the race ends for everyone.' : 'The race goes on without you. You can come back with the room code.'}</p>
      <div class="row"><button class="btn gray" data-a="back">↩️ Stay</button><button class="btn" data-a="leave">🚪 Leave</button></div>`;
  }
  if (ui === 'paused' && pausedWatch) {
    return `${NAME_TAG}<h2>⏸️ Paused!</h2><p>The players saved the race to finish another time.</p>
      <div class="row"><a class="btn green" href="../">🏠 Home page</a><button class="btn gray" data-a="toMenu">☰ Menu</button></div>`;
  }
  if (ui === 'paused') {
    return `${NAME_TAG}<h2>⏸️ Paused!</h2><p>The race is saved. To finish it, tap <b>▶️ Resume</b> in <b>⏸️ Paused games</b> at the top of the home page${pausedGuests ? ' (people without an account can join with the room code once it’s open again)' : ''}.</p>
      <div class="row"><a class="btn green" href="../">🏠 Home page</a><button class="btn gray" data-a="toMenu">☰ Menu</button></div>`;
  }
  if (NET.lost && online() && (again.lostHTML(esc) || backup.lostHTML())) return NAME_TAG + (again.lostHTML(esc) || backup.lostHTML());   // 🔁 the host left: the next host is opening the room
  if (NET.lost && online()) {
    return `${NAME_TAG}<h2>📡 Connection lost</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn green" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  }
  if (practice) return '';   // 🎓 the coach shows how the practice race ended
  if (S && (S.phase === 'results' || S.phase === 'over') && ui !== 'peek') return S.phase === 'over' ? overHTML() : resultsHTML();
  return '';
}
function resultRows(results, n) {
  return results.map((r) => {
    const p = S.players[r.seat];
    const what = r.ms != null ? `🏁 ${fmtTime(r.ms)}` : r.out ? `🙀 out · ${r.found} of ${n} dogs` : `${r.away ? '💤 lost connection · ' : ''}🐶 ${r.found} of ${n} dogs`;
    const extra = [r.hints ? `👃 ${r.hints}` : '', r.bad && S.cfg.wrong !== 'out' ? `🐱 ${r.bad}` : ''].filter(Boolean).join(' · ');
    const place = r.ms != null ? placeIcon(results.filter((x) => x.ms != null && x.ms < r.ms).length + 1) : '🐾';
    return `<div class="res${r.first ? ' win' : ''}"><span class="pl">${place}</span><span class="av" data-vid="m${r.seat}">${avatarHTML(p.userId, p.emoji || '🙂')}</span>
      <span class="nm">${esc(nameOf(r.seat))}<small>${what}${extra ? ' · ' + extra : ''}</small></span><span class="bn">${r.bones ? `+${r.bones} 🦴` : "0 🦴"}</span></div>`;
  }).join('');
}
function standingsRows() {
  return R.standings(S).map((x) => {
    const p = S.players[x.seat];
    return `<div class="res${x.place === 1 ? ' win' : ''}"><span class="pl">${placeIcon(x.place)}</span><span class="av">${avatarHTML(p.userId, p.emoji || '🙂')}</span>
      <span class="nm">${esc(nameOf(x.seat))}<small>${p.firsts ? `🥇 first ${p.firsts}×` : ''}${p.firsts && p.solved ? ' · ' : ''}${p.solved ? `🏁 finished ${p.solved}` : ''}</small></span><span class="bn">${p.bones} 🦴</span></div>`;
  }).join('');
}
// Why a puzzle ended before everyone finished, so nobody wonders why their race stopped.
function whyEnded(last) {
  if (!last || last.results.every((r) => r.ms != null || r.out)) return '';
  const t = { time: '⏰ Time ran out before everyone finished.', host: '⏹️ The host ended this puzzle early.' }[last.why]
    || (last.results.some((r) => r.away) ? '💤 Someone lost connection and didn’t come back in time.' : '');
  return t ? `<p class="soft14">${t}</p>` : '';
}
function resultsHTML() {
  const last = S.last; if (!last) return '';
  return `${NAME_TAG}<h2>🏁 Puzzle ${last.round} of ${S.cfg.rounds}</h2>${whyEnded(last)}
    <div class="results">${resultRows(last.results, last.n)}</div>
    <h3>🦴 Bones so far</h3><div class="results">${standingsRows()}</div>
    <div class="row">${isHost() ? `<button class="btn huge green" data-a="next">▶️ Next puzzle (${S.round + 1} of ${S.cfg.rounds})</button>` : '<p class="soft">⏳ Waiting for the host to start the next puzzle…</p>'}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the puzzle</button></div>`;
}
function overHTML() {
  const w = S.winners, me = mySeat();
  const title = w.length > 1 ? `🤝 ${esc(w.map(nameOf).join(' & '))} tie!` : w[0] === me ? '🏆 You win!' : `🏆 ${esc(nameOf(w[0]))} wins!`;
  return `${NAME_TAG}<h2>${title}</h2>
    <div class="dancers">${['beagle', 'corgi', 'dalmatian', 'pug'].filter((id) => BREED_BY_ID[id]).map((id) => dogSVG(id, { cls: 'dance happy' })).join('')}</div>
    ${S.last ? `<h3>Last puzzle</h3>${whyEnded(S.last)}<div class="results">${resultRows(S.last.results, S.last.n)}</div>` : ''}
    <h3>🦴 Final bones</h3><div class="results">${standingsRows()}</div>
    ${watching() ? '' : reportNote()}
    ${watching() ? '' : friendButton(S.players)}
    ${again.html(esc)}
    <div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button>${isHost() ? '<button class="btn gray" data-a="again">⚙️ Change settings</button>' : ''}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the puzzle</button></div>`;
}
// ⚙️ Settings, like Sudogku's (the same settings).
function settingsPanelHTML() {
  const row = (a, on, label, sub) => `<button class="toggle${on ? ' on' : ''}" data-a="${a}"><span>${label}<br><small class="soft14">${sub}</small></span><span class="sw"></span></button>`;
  return `${NAME_TAG}<h2>⚙️ Settings</h2>
    ${row('sound', settings.sound, '🔊 Sounds', 'Barks, meows and music')}
    ${row('taps', !tapsOn(), '🔀 Find / Mark switch', 'Use 🐶 Find and ✖️ Mark buttons instead of one tap = ✖, two quick taps = 🐶')}
    ${row('auto', settings.auto, '🐾 Paw prints', 'After you find a dog, cross out spots where dogs can’t be')}
    <p class="soft14" style="text-align:center">These are Sudogku’s settings, so they’re the same on the Dog Path.</p>
    <div class="row"><button class="btn" data-a="back">✔ Done</button></div>`;
}
function gameMenuHTML() {
  const inRace = S && S.phase !== 'over';
  return `${NAME_TAG}<h2>☰ Menu</h2>
    <div class="menugrid">
      <button class="btn green" data-a="back">▶️ Back to the race</button>
      <button class="btn blue" data-a="help">❓ How to play</button>
      ${inRace && online() && !watching() ? '<button class="btn" data-a="pauseAsk">⏸️ Finish later</button>' : ''}
      <button class="btn white" data-a="sound">${settings.sound ? '🔊 Sound on' : '🔇 Sound off'}</button>
      <button class="btn white" data-a="taps">${tapsOn() ? '🔀 Use a Find / Mark switch' : '👆👆 Use one tap ✖, two taps 🐶'}</button>
      <button class="btn gray" data-a="askLeave">🚪 Leave the ${S ? 'race' : 'room'}</button>
    </div>`;
}
function helpHTML() {
  const ex = D.generate(5, 0, 7);
  const breeds = D.levelBreeds(7, 5, D.STARTER).map((i) => BREEDS[i].id);
  const mini = ex.reg.map((g, i) => `<div class="cell" style="background-color:${PEN[g]};${borderStyle(i, 5, ex.reg)}">${ex.dogs.includes(i) ? dogSVG(breeds[g]) : ''}</div>`).join('');
  return `${NAME_TAG}<h2>❓ How to race</h2>
    <div class="mini" style="grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(5,1fr)">${mini}</div>
    <div class="helpgrid">
      <div class="rule"><span class="ico">🏁</span><span>Everyone gets the <b>same puzzle</b> at the same time. Race to find every hidden dog!</span></div>
      <div class="rule"><span class="ico">↔️</span><span>Every <b>row</b>, every <b>column</b> and every <b>color pen</b> has 1 dog.</span></div>
      <div class="rule"><span class="ico">🚫</span><span>Dogs <b>never touch</b>, not even at the corners.</span></div>
      <div class="rule"><span class="ico">🦴</span><span>First to find all the dogs gets <b>3 bones</b>, second gets <b>2</b>, and everyone else who finishes gets <b>1</b>.</span></div>
      <div class="rule"><span class="ico">🐱</span><span><b>Wrong taps</b> (the host picks): 🚫 none, so one wrong tap and you’re out of that puzzle; ❤️ 3 hearts; or 🐱 any number, but each one freezes you for 5 seconds.</span></div>
      <div class="rule"><span class="ico">👃</span><span><b>Sniffs</b> (the host picks 0, 1 or 2) show you where a dog is hiding.</span></div>
      <div class="rule"><span class="ico">✖️</span><span>${tapsOn() ? '<b>Tap once</b> to cross out a spot with no dog. <b>Tap twice</b> fast to find a dog.' : '<b>Mark</b> crosses out spots with no dog (or hold your finger on a spot).'} 🐾 Paw prints show where dogs can’t be. (Change it in ☰.)</span></div>
      <div class="rule"><span class="ico">⏱️</span><span>A puzzle ends when everyone has finished (or is out), or when the time runs out. Then you see where every dog was.</span></div>
      <div class="rule"><span class="ico">🏆</span><span>After the last puzzle, the <b>most bones</b> wins. A tie goes to whoever came first in more puzzles.</span></div>
    </div>
    <div class="row"><button class="btn huge" data-a="back">🐾 Got it!</button></div>`;
}

/* the start screen */
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
    <span>Racing as <b>${esc(account.user.name)}</b></span><button class="btn small gray" data-a="avatar">🎨 Avatar</button><button class="btn small gray" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><span class="soft14">Same name and PIN in every James Games game.</span></div>';
  return `<p style="margin:0 0 8px;font-weight:800">🔑 Sign in with your James Games account</p>
    <div class="row" style="flex-wrap:nowrap"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name" autocomplete="username"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN" autocomplete="current-password"></div>
    <div class="row" style="margin-top:8px"><button class="btn small gray" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn small blue" data-a="signIn" data-v="1">New account</button></div>`;
}
function menuHTML() {
  const pick = D.levelBreeds((now() / 86400000) | 0, 4, BREEDS.length).map((i) => BREEDS[i].id);
  return `<div class="row" style="justify-content:flex-start;margin:0 0 4px"><a class="btn blue" href="../dogdoku/">⬅️ 🐶 Sudogku</a></div>
    <div class="hero"><p class="title" style="font-size:clamp(40px,9vw,70px)">Sudogku Race</p><div class="dogs">${pick.map((id) => dogSVG(id, { cls: 'tongue-out' })).join('')}</div>
      <p style="margin:6px 0 0;font-weight:800;font-size:19px">Race your friends to find the hidden dogs! 🏁</p></div>
    <div class="card">${accountHTML()}
      ${account.user ? '' : `<div class="prow"><span style="font-weight:800">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
      <div style="margin-top:10px"><button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to 8 players, each on their own device</small></button></div>
    ${pickCodeButton()}
      <p style="margin:14px 0 4px;font-weight:800">…or join someone’s room:</p>
      <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
        <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
      <p class="soft14" style="margin:4px 0 0">👀 Watch: see the race without playing.</p>
      ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    </div>
    <div class="menugrid">
      <button class="btn green" data-a="help">❓ How to race</button>
      <button class="btn white" data-a="settings">⚙️ Settings</button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice race against a pretend player</small></button>
      <a class="btn white" href="../stats/">🏆 Leaderboard</a>
      <a class="btn gray" href="../">🏠 All games</a>
    </div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;
function settingsHTML(c, edit) {
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🐶 Puzzle size', value: DIFF_NAMES[c.diff], text: CFG_HELP.diff },
      { label: '🔁 Puzzles', value: `${c.rounds}`, text: CFG_HELP.rounds },
      { label: '👃 Sniffs', value: SNIFF_NAMES[c.sniffs], text: CFG_HELP.sniffs },
      { label: '🐱 Wrong taps', value: WRONG_NAMES[c.wrong], text: CFG_HELP.wrong },
      { label: '⏱️ Time for each puzzle', value: TIME_NAMES[c.time], text: CFG_HELP.time },
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('🐶 Puzzle size', CFG_HELP.diff)}</span>${seg(R.CHOICES.diff.map((v) => [v, DIFF_NAMES[v]]), c.diff, 'cfgDiff')}</div>
    <div class="step"><span>${tip('🔁 Puzzles', CFG_HELP.rounds)}</span>${seg(R.CHOICES.rounds.map((v) => [v, `${v}`]), c.rounds, 'cfgRounds')}</div>
    <div class="step"><span>${tip('👃 Sniffs', CFG_HELP.sniffs)}</span>${seg(R.CHOICES.sniffs.map((v) => [v, SNIFF_NAMES[v]]), c.sniffs, 'cfgSniffs')}</div>
    <div class="step"><span>${tip('🐱 Wrong taps', CFG_HELP.wrong)}</span>${seg(R.CHOICES.wrong.map((v) => [v, WRONG_NAMES[v]]), c.wrong, 'cfgWrong')}</div>
    <div class="step"><span>${tip('⏱️ Time for each puzzle', CFG_HELP.time)}</span>${seg(R.CHOICES.time.map((v) => [v, TIME_NAMES[v]]), c.time, 'cfgTime')}</div>
    <p class="soft14">During the race, you can ➕ add a minute or ⏹️ end the puzzle, and 👥 take out someone who is stuck.</p>
  </div>`;
}
// ⏱ How long a race takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
// A puzzle lasts until the slowest player finishes (about 2.5 min for Easy 5×5, 6 for Medium 7×7, 10 for Hard 8×8, a bit
// longer with more players), or the time limit; out-on-a-wrong-tap ends it sooner. Plus the 3-2-1 count and the results.
function lengthGuess(cfg, players) {
  const c = R.cleanCfg(cfg);
  const SOLVE = { easy: 2.5, medium: 6, hard: 10, ultra: 18 };
  let solve = c.diff === 'mix' ? (SOLVE.easy + SOLVE.medium + SOLVE.hard) / 3 : SOLVE[c.diff];
  solve *= (1 + 0.06 * Math.max(0, players - 2)) * ({ out: 0.75, hearts: 0.9, any: 1 }[c.wrong]) * (1 - 0.05 * c.sniffs);
  const puzzleMin = c.time ? Math.min(solve, c.time / 60) : solve;
  const roundMin = puzzleMin + (R.COUNTDOWN_MS / 1000 + 25) / 60;
  return {
    minutes: c.rounds * roundMin, players,
    key: `diff=${c.diff}|rounds=${c.rounds}|sniffs=${c.sniffs}|wrong=${c.wrong}|time=${c.time}`,
    how: `${c.rounds} ${c.rounds === 1 ? 'puzzle' : 'puzzles'} of about ${Math.max(1, Math.round(roundMin))} min each with ${players} players. A puzzle ends when everyone has found all the dogs or time runs out.`,
  };
}
function lobbyHTML() {
  const Lb = NET.lobby, host = isHost();
  wantAvatars(Lb.map((x) => x.userId));
  const people = Lb.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2 style="text-align:center">🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p style="text-align:center">Others open <b>James Games → Sudogku Race</b> and type this code, or open the link.</p>
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${watchLobbyHTML()}
    ${NET.media ? `<div class="row" style="justify-content:center"><button class="btn small ${NET.media.mic ? 'green' : 'gray'}" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn small ${NET.media.cam ? 'green' : 'gray'}" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('dogdoku-race', lengthGuess(NET.cfg, Math.max(2, Lb.length)))}
    ${settingsHTML(NET.cfg, host)}
    ${host ? `<div class="row" style="justify-content:center"><button class="btn huge green" data-a="startOnline" ${Lb.length >= 2 ? '' : 'disabled'}>🏁 Start the race!</button></div>${Lb.length < 2 ? '<p class="soft" style="text-align:center">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft" style="text-align:center">⏳ Waiting for the host to start…</p>'}
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── buttons ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'tool': tool = v; document.querySelectorAll('[data-a="tool"]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); blip(); return;
    case 'hint': hint(); return;
    case 'clearMarks': if (L && !following()) { L.marks = []; refreshMarks(false); queueMarks(); } return;
    case 'follow': setFollow(v === 'me' ? null : +v, true); return;
    case 'more': send({ t: 'more' }); return;
    case 'endNow': send({ t: 'endNow' }); return;
    case 'next': send({ t: 'next' }); return;
    case 'again': send({ t: 'again' }); return;
    case 'peek': ui = 'peek'; render(); return;
    case 'unpeek': ui = null; render(); return;
    case 'help': if (ui !== 'help') uiBack = ui; ui = 'help'; render(); return;
    case 'settings': uiBack = ui; ui = 'settings'; render(); return;
    case 'back': ui = uiBack && uiBack !== 'help' ? uiBack : (S || NET.lobby ? null : 'menu'); uiBack = null; render(); return;
    case 'sound': settings.sound = !settings.sound; saveSettings(); render(); return;
    case 'auto': settings.auto = !settings.auto; saveSettings(); refreshMarks(false); render(); return;
    case 'taps': { settings.switcher = !settings.switcher; saveSettings(); lastTap = null; render(); const tr = $('toolRow'); if (tr) tr.innerHTML = toolRowHTML(); return; }
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'toMenu': ui = 'menu'; render(); return;
    case 'host': rememberName(); hostGame(); return;
    case 'practice': rememberName(); startPractice(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { const q0 = new URLSearchParams(location.search); retries = 0; clearTimeout(retryTimer); joinGame(NET.code || q0.get('join') || q0.get('watch'), NET.watching || (!NET.code && !!q0.get('watch'))); return; }
    case 'askLeave': uiBack = null; ui = 'confirmLeave'; render(); return;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'pauseAsk': case 'pauseYes': ui = null; send({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (isHost() && S?.pause?.failed) { S.pause = null; pump(); return; }
      send({ t: 'pause', ok: false }); return;
    case 'goNow': if (isHost() && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Sudogku Race', text: `Race me in Sudogku! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch { /* cancelled */ }
      return;
    }
    case 'cfgDiff': case 'cfgRounds': case 'cfgSniffs': case 'cfgWrong': case 'cfgTime': {
      if (!isHost() || !NET.lobby) return;
      const k = { cfgDiff: 'diff', cfgRounds: 'rounds', cfgSniffs: 'sniffs', cfgWrong: 'wrong', cfgTime: 'time' }[a];
      const val = ['diff', 'wrong'].includes(k) ? v : n;
      if (!R.CHOICES[k].includes(val)) return;
      NET.cfg = { ...NET.cfg, [k]: val };
      store(CFG_KEY, R.cleanCfg(NET.cfg));
      pump();
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = v === '1' ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, v === '1'); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user.name}! 🐶`); flushPending(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  audio();
  act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => { const f = e.target.dataset?.f; if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value; });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const f = e.target.dataset?.f;
  if (f === 'code') act('join');
  else if (f === 'signName' || f === 'pin') act('signIn', '0');
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  NET.msg = '';
  if (online()) { uiBack = null; ui = 'gameMenu'; render(); return; }
  ui = 'menu'; render();
};
onAvatars(() => { racersHTML = ''; viewHTML = ''; render(); });
addEventListener('pagehide', () => { try { NET.net?.close(); } catch { /* */ } });

// Start: re-open a room after the host reloads, open a paused race, join a room from a link, or show the start screen.
const q = new URLSearchParams(location.search);
const savedOnline = load(ONLINE_KEY, null);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  form.code = q.get('join').toUpperCase().slice(0, 5);
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) { // 👀 a watch link
  form.code = q.get('watch').toUpperCase().slice(0, 5);
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else render();
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__dr = { get practice() { return practice; }, get S() { return S; }, get L() { return L; }, NET, act, puzzle, get ui() { return ui; }, watching, handle, send, HS };
