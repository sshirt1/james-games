// 🏁 Cryptogram Race: 2 to 8 players race to crack the same secret quote, each on their own device.
// The race rules are in rules.js, the quotes in quotes.js, the code and the board in ../cryptograms/ (engine.js, board.js,
// style.css). The online parts are the same as Sudogku Race's (../dogdoku-race/game.js): the host's browser runs the race.
// Solo Cryptograms (../cryptograms/) links here and doesn't use this file.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import * as R from './rules.js';
import { cipher, puzzle as makePuzzle, solved, full, wrong, empty, merge, joinSeen, hasSeen, addSeen } from '../cryptograms/engine.js';
import { tilesHTML, keysHTML, fitTiles, moreBelow, countText, codeMark, LESSON, PRACTICE } from '../cryptograms/board.js';
import { $, esc, note, toast, confetti } from '../pinochle/js/kidkit.js';
import { smallSave } from '../pinochle/js/smallsave.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools } from '../pinochle/js/hosttools.js';
import { usageGame } from '../pinochle/js/usage.js';
import '../pinochle/js/coach.js';   // 🎓 the practice race's coach
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 👀 Watch mode: people who join only to watch (no seat, no board, and never the answer until a quote ends).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';

const LABEL = '🏁 Cryptogram Race';
const NAME_TAG = gameNameTag(LABEL);   // shown at the top of what ☰ opens and of the waiting room
const KEY = 'cryptogramsRace';
const ONLINE_KEY = KEY + '.online.v1', NAME_KEY = KEY + '.name', TOKEN_KEY = KEY + '.token', CFG_KEY = KEY + '.setup';
const SET_KEY = KEY + '.settings', USED_KEY = KEY + '.used', DONE_KEY = KEY + '.reported', PENDING_KEY = KEY + '.pending';
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };
const raw = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
let myToken = raw(TOKEN_KEY);
if (!myToken) { myToken = rid(); try { localStorage.setItem(TOKEN_KEY, myToken); } catch { /* */ } }
// starts out like solo Cryptograms' settings
// The quotes this player has had are kept with their Cryptograms save (on the account when signed in), so races bring new ones.
const save = smallSave({ game: 'cryptograms', key: 'cryptograms.v1', empty, merge });
const solo = load('cryptograms.v1', {})?.data?.set || {};
const settings = { sound: !solo.mute, nums: !!solo.nums, ...load(SET_KEY, {}) };
const saveSettings = () => store(SET_KEY, settings);
const cfg = R.cleanCfg(load(CFG_KEY, {}));
const form = { name: raw(NAME_KEY), code: '', signName: '', pin: '', showSignIn: false };
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);

const DIFF_NAMES = { easy: '🐣 Easy', medium: '🔎 Medium', hard: '🗝️ Hard', mix: '🎲 Mixed' };
const DIFF_SHORT = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const HINT_NAMES = { 0: '🚫 None', 1: '💡 1', 3: '💡 3' };
const SHOW_NAMES = { off: '🙈 No', on: '🔴 Yes' };
const TIME_NAMES = { 180: '3 min', 300: '5 min', 600: '10 min', 0: '∞ None' };
const CFG_HELP = {
  diff: '🐣 Easy quotes are short sayings with several letters filled in. 🔎 Medium ones are longer with fewer letters. 🗝️ Hard ones are long with only a couple of letters. 🎲 Mixed picks one of the three each time. Everyone gets the same quote in the same code.',
  rounds: 'How many quotes to race. Each one hands out ⭐ stars, and after the last one the most stars wins.',
  hints: 'How many 💡 hints each player gets for each quote. A hint fills in one right letter.',
  show: '🔴 Yes: a wrong letter turns red right away, and freezes your keyboard for 3 seconds so guessing doesn’t pay. 🙈 No: nobody tells you. Once every space is full, you see how many letters are off.',
  time: 'How long everyone has for each quote. When the time runs out, only the players who finished get stars. The host can add a minute or end the quote early.',
};
const ping = (f, d = .12, w = 0, type) => { if (settings.sound) note(f, d, w, type); };
const oops = () => ping(190, .2, 0, 'sine'), tick = (hi) => ping(hi ? 880 : 520, hi ? .35 : .12);
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => ping(f, .3, i * .12));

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

// The quote each round, made from S.puz (the same on every device).
const puzCache = { key: '', p: null };
function puzzle() {
  const z = S?.puz; if (!z) return null;
  const key = z.practice ? 'practice' : z.layout ? `w.${S.id}.${S.round}` : `${z.diff}.${z.q}.${z.seed}`;
  if (puzCache.key !== key) { puzCache.key = key; puzCache.p = z.practice ? { by: 'Practice', from: '', ...makePuzzle(...PRACTICE, cipher(12)) } : z.layout || R.puzzleOf(z); }
  return puzCache.p;
}

/* ───────── my own board ───────── */
// L: { key, g: my letters, k: hinted codes, h: hints used, v: version, sel, bad: codes in red, undo, frozenUntil, sentAt }
let L = null;
const roundKey = () => (S && S.puz ? `${S.id}.${S.round}` : '');
const newL = (pr) => ({ key: roundKey(), g: { ...pr?.g }, k: [...(pr?.k || [])], h: pr?.h || 0, v: pr?.v || 0, sel: 0, bad: [], undo: [], frozenUntil: 0, sentAt: 0 });
const boardOf = (g) => R.board(puzzle(), g);
const fixed = (c) => c in puzzle().given || !!L?.k.includes(c);
const code = () => puzzle().order[L.sel];
function syncLocal() {
  if (watching()) { if (S?.puz && L?.key !== roundKey()) L = newL(null); return; }
  const me = mySeat(); if (!S?.puz || me == null || !S.prog[me]) return; const pr = S.prog[me];
  if (!L || L.key !== roundKey()) { L = newL(pr); L.sel = Math.max(0, puzzle().order.findIndex((c) => !boardOf(L.g)[c])); return; }
  // a message got lost (or the backup host has an older copy): send my board again
  if (pr.v > L.v) L.v = pr.v;
  else if (pr.v < L.v && S.phase === 'play' && !R.finished(pr) && now() - L.sentAt > 1500) sendProg();
}
let sendTimer = 0;
function sendProg() { clearTimeout(sendTimer); sendTimer = 0; if (L) { L.sentAt = now(); send({ t: 'prog', g: L.g, k: L.k, h: L.h, v: L.v }); } }
// Typing is bundled up a little: the others only need to see how far along you are. A finished quote goes at once.
function changed() { L.v++; if (iAmDone()) sendProg(); else if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = 0; if (S?.phase === 'play' && L?.key === roundKey()) sendProg(); }, 600); }
const myProg = () => (S && mySeat() != null ? S.prog[mySeat()] : null);
const iAmDone = () => !!(L && puzzle() && !watching() && solved(puzzle(), boardOf(L.g)));
const iAmOut = () => myProg()?.outMs != null;
const frozenLeft = () => (L ? Math.max(0, L.frozenUntil - now()) : 0);
function canType() {
  if (!S || S.phase !== 'play' || mySeat() == null || !L || !puzzle() || watching() || S.hold || S.pause?.agreed) return false;
  if (now() < goAt() || (endsAt() && now() >= endsAt())) return false;
  return !(iAmDone() || iAmOut() || R.finished(myProg()) || frozenLeft() > 0 || S.players[mySeat()].out);
}

/* ───────── the host: runs the race ───────── */
// a new quote, remembered so this host doesn't get it again soon
const seenBy = new Map();   // host: seat token → what they've had
const seenHere = () => [save.data.race, ...S.players.filter((p, k) => k !== HS() && !p.away && !p.out).map((p) => seenBy.get(p.token) || '')];
// a player's device: remember this quote, and tell the host what I've had
let toldSeen = '';
function noteSeen() {
  if (practice || watching()) return;
  if (S?.puz?.q != null && mySeat() != null && now() >= goAt() && !hasSeen(save.data.race, S.puz.q)) { save.data.race = addSeen(save.data.race, S.puz.q); save.put(); }
  if (NET.mode === 'client' && !NET.lost) { const k = `${NET.code}.${roundKey()}.${S?.phase === 'play'}`; if (k !== toldSeen && S?.phase !== 'play') { toldSeen = k; send({ t: 'seen', h: save.data.race }); } }
}
function nextQuote() { R.startRound(S, now(), Math.random, practice ? [] : seenHere()); if (!practice) store(USED_KEY, S.used.slice(-45)); }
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
  R.endRound(S, now(), puzzle(), why);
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
    case 'endNow': if (!host) return 'Only the host can end the quote.'; endRound('host'); return null;
    case 'next':
      if (!host) return 'Only the host can start the next quote.';
      if (S.phase === 'results') { nextQuote(); pump(); }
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
   One tiny quote on this device against Leo 🦁, a pretend player, with no network (the same host code as a real room).
   The coach explains the race and rings each letter to type. Leo finishes just after you. Nothing is saved or counted. */
let practice = null;   // { intro, timer, leo: how many letters Leo has }
const coach = new window.JGCoach({ name: LABEL, avoid: '#board, #keys', onExit: () => endPractice() });
const PINTRO = [
  { title: '🏁 Cryptogram Race!', body: '<p>Everyone gets the <b>same</b> secret quote at the same time. Every letter was swapped for another one. Who can crack it first?</p><p>🥇 First gets 3 ⭐, second 2, everyone else who finishes 1.</p>' },
  { title: '⌨️ Fill it in', body: '<p>The code letter is <b>under</b> each line. Type a letter once and it fills in everywhere.</p><p>Let’s race <b>Leo</b> 🦁, a pretend player!</p>' },
];
function startPractice() {
  if (online()) return; clearTimeout(practice?.timer); practice = { intro: 0, timer: 0, leo: 0 };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false, skew: 0, net: { send() {}, broadcast() {}, kick() {}, conns: new Map(), close() {} } });
  S = R.newGame({ players: [{ name: myName() || 'You', userId: null }, { name: 'Leo', userId: null, emoji: '🦁' }], cfg: { diff: 'easy', rounds: 1, hints: 0, show: 'off', time: 0 } });
  S.hostSeat = 0; R.startRound(S, now()); S.puz = { practice: 1, diff: 'easy' }; S.goAt = now() + 3600 * 1000;   // the count starts after the tips
  L = null; ui = null; document.body.classList.add('prac'); pump();
}
function endPractice(then = 'menu') {
  if (!practice) return; clearTimeout(practice.timer); practice = null; coach.close(); document.body.classList.remove('prac');
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false }); S = null; L = null; ui = then === 'again' ? null : then; render(); if (then === 'again') startPractice();
}
// Leo gets a letter every 6 seconds, but saves the last one until you're done.
function practiceBots() {
  if (!practice || S?.phase !== 'play' || now() < S.goAt || practice.timer) return;
  practice.timer = setTimeout(() => {
    if (!practice || S?.phase !== 'play') return; practice.timer = 0; const p = puzzle(), all = R.letters(p);
    if (practice.leo < all.length - 1 || iAmDone()) { practice.leo++; handle(1, { t: 'prog', v: practice.leo, g: Object.fromEntries(all.slice(0, practice.leo).map((c) => [c, p.answer[c]])) }); }
    render();
  }, iAmDone() ? 1200 : 6000);
}
const lesson = () => LESSON.find(([a]) => !Object.values(boardOf(L.g)).includes(a));
function practiceTip() {
  const i = practice.intro, top = { where: innerWidth < 900 ? 'top' : undefined };
  if (i < PINTRO.length) return { ...top, ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; if (practice.intro >= PINTRO.length) S.goAt = now() + R.COUNTDOWN_MS; pump(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (S.phase === 'over') return { done: true, title: '🏆 You won the race!', body: '<p>You finished first, so you get 3 ⭐. Leo was second: 2 ⭐.</p><p>A real race has 1, 3 or 5 famous quotes and sayings, and the most stars wins. Tap <b>🌐 Start a room</b> and share the code with friends!</p>', buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => endPractice('again')]] };
  if (now() < S.goAt) return { ...top, title: '3… 2… 1…', body: '<p>Get ready to race!</p>' };
  const l = lesson(); if (!l) return { ...top, title: '🎉 Cracked it!', body: '<p>Waiting for Leo to finish…</p>' };
  return { ...top, key: l[0], title: l[1], body: l[2], point: `#keys [data-l="${l[0]}"]` };
}
// keeps the coached letter's space chosen
function practiceSel() { const l = practice && L && lesson(); if (l) { const p = puzzle(), c = Object.keys(p.answer).find((x) => p.answer[x] === l[0]); if (code() !== c) L.sel = p.order.indexOf(c); } }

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
    await savePaused({ game: 'cryptograms-race', label: LABEL, state, players: people, summary: S.round ? `Quote ${S.round} of ${S.cfg.rounds}` : null });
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
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => (S ? R.canJoin(S) : !!NET.lobby && NET.lobby.length < R.MAX_PLAYERS), onChange: pump });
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
  if (k < 0) {   // 🙋 someone new, in the middle: they start on the quote being raced now
    if (S.phase === 'over') return { error: 'This race just ended. Ask the host to start a new one.' };
    if (!R.canJoin(S)) return { error: `This race is full (${R.MAX_PLAYERS} players).` };
    const seat = R.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false, out: false });
    S.joined = true;   // ⏱ the race's length no longer fits its settings
    setTimeout(() => toast(`👋 ${name} joined the race!`), 0);
    return { seat };
  }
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
  if (msg.t === 'seen') { const x = S ? S.players[seat] : NET.lobby?.[seat]; if (x?.token) seenBy.set(x.token, joinSeen(msg.h, '')); return; }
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
  kickText: () => (S ? 'The race won’t wait for them anymore. Their ⭐ stars are kept.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (!isHost()) return [];
  if (!S) return (NET.lobby || []).map((x, k) => [x, k]).filter(([x]) => !x.host).map(([x, k]) => ({ seat: k, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
  const p0 = puzzle(), n = p0 ? R.letters(p0).length : 0;
  return S.players.map((p, k) => [p, k]).filter(([, k]) => k !== HS()).map(([p, k]) => {
    const pr = S.prog[k];
    return {
      seat: k, name: p.name, avatar: p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'), canKick: !p.out,
      status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
        : S.phase !== 'play' ? '🙂 here' : pr?.doneMs != null ? '✅ finished' : pr?.outMs != null ? '🏳️ gave up this quote' : `✏️ ${Object.keys(pr?.g || {}).length} of ${n} letters`,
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
  try { S = R.newGame({ players: Lb.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false, out: false })), cfg: c, used: load(USED_KEY, []) }); }
  catch (e) { toast(e.message); return; }
  S.code = NET.code; S.hostSeat = 0;
  nextQuote();
  store(CFG_KEY, c); Object.assign(cfg, c);
  NET.lobby = null;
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
  delete v.holdFrom; delete v.used;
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
// 👀 What a watcher gets while a quote is on: the code and the filled-in letters, but not which quote it is, and only how many
// letters each racer has. Once it ends, everyone sees the answer.
function watchView() {
  if (S) {
    const v = viewFor();
    if (v.phase === 'play' && v.puz) {
      const p = puzzle(), hide = Object.fromEntries(Object.keys(p.answer).map((c) => [c, p.given[c] || '']));
      v.puz = { diff: S.puz.diff, layout: { words: p.words.map((w) => w.map((t) => (t.p ? { p: t.p } : { c: t.c, i: t.i }))), order: p.order, count: p.count, given: p.given, answer: hide } };
      v.prog = v.prog.map((pr) => ({ ...pr, n: Object.keys(pr.g).length, g: {}, k: [] }));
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
    else ping(523, .25);
    if (ui) ui = null;
  }
}

/* ───────── stats (accounts in Supabase: ../stats/supabase/level_games.sql) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || watching() || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = load(DONE_KEY, []);
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const st = R.standings(S), placeOf = new Map(st.map((x) => [x.seat, x.place]));
  const g = {
    id: S.id, rounds: S.round, diff: S.cfg.diff, time: S.cfg.time, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ userId: p.userId || null, name: p.name, place: placeOf.get(k), stars: p.pts, firsts: p.firsts, solved: p.solved, bestMs: p.best })),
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
  try { await rpc('cryptograms_race_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('cryptograms_race_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  store(PENDING_KEY, keep);
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft14">🔑 Sign in on the start screen to keep stats for your games.</p>' : '';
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
  if (isHost() && !practice && S?.phase === 'over') logGameLength('cryptograms-race', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: S.id === resumedId || !!S.joined });
}
function renderTop() {
  let t = LABEL;
  if (S && S.phase !== 'over') t = `🏁 Quote ${S.round} <small>of ${S.cfg.rounds}${online() ? ` · ${esc(NET.code)}${NET.lost ? ' ⚠️' : ''}` : ''}</small>`;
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
    if (viewKey !== key) { viewKey = key; viewHTML = ''; $('view').innerHTML = playHTML(); $('paper').addEventListener('scroll', more, { passive: true }); roomy.disconnect(); roomy.observe($('paper')); boardHTML = keyHTML = racersHTML = barHTML = hostHTML = ''; }
    updatePlay(); return;
  }
  if (NET.lobby) { setView('lobby', `<div class="wrap"><div class="card">${lobbyHTML()}</div></div>`); return; }
  setView('menu', `<div class="wrap">${menuHTML()}</div>`);
}
const playHTML = () => `<div class="play"><div class="racers" id="racers"></div>
  <div id="racebar"></div>
  <div class="paperbox"><main id="paper"><div id="board"></div><p id="by"></p><button id="more" data-a="more2" hidden>⬇️ More below</button></main><div class="cover" id="cover" hidden></div></div>
  ${watching() ? '' : `<div id="acts"><button data-a="undo" id="undo">↩️ Undo</button><button data-a="clear" id="clear">🧹 Clear</button>${S.cfg.hints ? '<button data-a="hint" id="hint"></button>' : ''}<button data-a="give" id="give">🏳️ Give up</button></div><div id="keys"></div>`}
  <div class="tools" id="hostbar"></div></div>`;
const roomy = new ResizeObserver(() => fit());   // the paper changed size: fit the tiles again
const more = () => { const x = $('paper'); if (x) $('more').hidden = !moreBelow(x); };

/* 👀 Following along: once you've finished (or given up), your board can show another racer's, live. It starts by itself a
   moment later; tap a racer to switch. */
let follow = null, followPicked = false, followTimer = 0, followRound = '';
const following = () => follow != null;
const canFollow = () => !!(S && S.phase === 'play' && !practice && !watching() && mySeat() != null && L) && (iAmDone() || R.finished(myProg()) || !!S.players[mySeat()].out);
function followable() {
  const me = mySeat(), ks = S.players.map((_, k) => k).filter((k) => k !== me && S.prog[k]), racing = ks.filter((k) => !R.finished(S.prog[k]) && !S.players[k].away && !S.players[k].out);
  return { racing, all: [...racing, ...ks.filter((k) => !racing.includes(k))] };
}
function syncFollow() {
  if (roundKey() !== followRound) { followRound = roundKey(); follow = null; followPicked = false; clearTimeout(followTimer); followTimer = 0; }
  if (!canFollow()) { follow = null; return; }
  const { racing } = followable(); if (followPicked || !racing.length || racing.includes(follow) || followTimer) return;
  followTimer = setTimeout(() => { followTimer = 0; if (!followPicked && canFollow()) { const r = followable().racing; if (r.length && !r.includes(follow)) { follow = r[0]; updatePlay(); } } }, 2500);
}
// What the board shows: my letters, the racer I follow, or the answer once the quote is over.
function shown() {
  const p = puzzle();
  if (S.phase !== 'play' && !watching()) return { g: p.answer, fixed: (c) => R.board(p, L.g)[c] === p.answer[c] };
  if (S.phase !== 'play') return { g: p.answer, fixed: () => false };
  if (following()) { const pr = S.prog[follow]; return { g: R.board(p, pr.g), fixed: (c) => c in p.given || (pr.k || []).includes(c) }; }
  if (watching()) return { g: p.given, fixed: () => true };
  return { g: boardOf(L.g), sel: L.sel, fixed, bad: L.bad, mine: true };
}

let boardHTML = '', keyHTML = '', racersHTML = '', barHTML = '', hostHTML = '', fitted = '';
function updatePlay() {
  const p = puzzle(), me = mySeat(), n = R.letters(p).length; if (practice) practiceSel(); syncFollow(); wantAvatars(S.players.map((x) => x.userId));
  const order = S.players.map((_, k) => k).filter((k) => !S.players[k].out || k === me).sort((a, b) => (b === me) - (a === me));
  const rows = order.map((k) => {
    const x = S.players[k], pr = S.prog[k] || { g: {} }, f = pr.doneMs != null ? n : k === me && L ? Object.keys(L.g).length : pr.n ?? Object.keys(pr.g).length;
    const st = x.out ? '🚫' : pr.doneMs != null ? `${placeIcon(S.prog.filter((y) => y.doneMs != null && y.doneMs < pr.doneMs).length + 1)} ${fmtTime(pr.doneMs)}` : pr.outMs != null ? '🏳️' : x.away ? '💤' : `${f}/${n}`;
    const tap = canFollow() && k !== me ? ` data-a="follow" data-v="${k}" role="button"` : k === me && following() ? ' data-a="follow" data-v="me" role="button"' : '';
    return `<div class="racer${k === me ? ' me' : ''}${k === follow ? ' followed' : ''}${x.away || x.out ? ' gone' : ''}"${tap}><span class="rav" data-vid="${k}">${avatarHTML(x.userId, x.emoji || '🙂')}</span><div class="rinfo"><div class="rname">${esc(k === me ? 'You' : x.name)}${mediaTags(x)}</div><div class="rbar"><i style="width:${Math.round(100 * f / n)}%"></i></div></div><div class="rstat">${st}<small>⭐ ${x.pts}</small></div></div>`;
  }).join('');
  if (rows !== racersHTML) { racersHTML = rows; $('racers').innerHTML = rows; }
  const pr = myProg(), away = S.phase === 'play' && S.waitAway ? R.awayRacing(S) : []; let t = '';
  if (away.length) t = `⏳ Waiting up to a minute for ${esc(away.map(nameOf).join(' & '))}…`;
  else if (S.phase !== 'play') t = S.phase === 'over' ? '🏁 The race is over!' : `🏁 Quote ${S.round} is over!`;
  else if (watching()) t = '👀 Watching. Can you crack it too?';
  else if (following()) t = `👀 ${esc(S.players[follow].name)}’s board${S.prog[follow].doneMs != null ? ': cracked! 🎉' : ''}`;
  else if (pr?.doneMs != null) t = `🎉 You cracked it in ${fmtTime(pr.doneMs)}!`;
  else if (iAmDone()) t = '🎉 You cracked it!';
  else if (iAmOut()) t = '🏳️ You gave up this one.';
  else if (S.players[me]?.out) t = '🚫 The host took you out of the race.';
  else t = countText(p, code(), settings.nums);
  const bar = `<span class="say">${t}</span><span class="clockpill" id="clock"></span>`; if (bar !== barHTML) { barHTML = bar; $('racebar').innerHTML = bar; }
  const b = shown(), html = tilesHTML(p, { nums: settings.nums, ...b });
  if (html !== boardHTML) { boardHTML = html; $('board').innerHTML = html; if (b.mine) $('board').querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
  $('paper').classList.toggle('followed', following()); $('by').innerHTML = p.by && !practice ? (S.puz.diff === 'hard' && S.phase === 'play' ? 'Who said it? Crack it to find out!' : `<b>${esc(p.by)}</b>${S.phase === 'play' ? '' : ` · ${esc(p.from)}`}`) : '';
  if ($('keys')) {
    const on = S.phase === 'play' && !iAmDone() && !iAmOut() && !following(), k = keysHTML(boardOf(L.g), on ? code() : '', fixed); if (k !== keyHTML) { keyHTML = k; $('keys').innerHTML = k; }
    const shut = on ? '' : 'none'; if ($('keys').style.display !== shut) { $('keys').style.display = $('acts').style.display = shut; fitted = ''; }
    $('undo').disabled = !L.undo.length || !!practice; $('clear').disabled = !!practice || !Object.keys(L.g).some((c) => !fixed(c)); $('give').disabled = !!practice;
    if ($('hint')) { const left = S.cfg.hints - L.h; $('hint').textContent = `💡 Hint ${left}`; $('hint').disabled = left <= 0; }
  }
  let hb = ''; if (S.phase === 'play' && isHost() && !practice) hb += `${S.endsAt ? '<button class="btn small gray" data-a="more">➕ 1 min</button>' : ''}<button class="btn small gray" data-a="endNow">⏹️ End quote</button>`;
  if (following()) hb += '<button class="btn small blue" data-a="follow" data-v="me">🔐 My board</button>';
  if (S.phase !== 'play' && ui === 'peek') hb += `<button class="btn green" data-a="unpeek">🏁 ${S.phase === 'over' ? 'Final scores' : 'Scores'}</button>`;
  if (hb !== hostHTML) { hostHTML = hb; $('hostbar').innerHTML = hb; fitted = ''; }
  const f = `${L.key}|${order.length}`; if (f !== fitted) { fitted = f; fit(); } more(); updateClock();
}
function fit() { if ($('board') && puzzle()) { fitTiles(puzzle(), $('board'), $('paper'), practice ? 34 : 50); more(); } }
 document.fonts?.ready.then(fit);
// Four times a second: the 3-2-1 count, the clock, a frozen keyboard.
let lastCountNum = null, goFlash = 0;
function updateClock() {
  if (!S || !$('cover')) return; const cov = $('cover'), t = now(); let html = '', light = false;
  if (S.hold) html = '';
  else if (S.phase === 'play' && t < goAt()) {
    const n = Math.ceil((goAt() - t) / 1000); html = `<div>${DIFF_SHORT[S.puz.diff]} · Quote ${S.round} of ${S.cfg.rounds}<div class="n">${n > 3 ? '🔐' : n}</div>Get ready!</div>`;
    if (n !== lastCountNum) { lastCountNum = n; if (n <= 3) tick(false); }
  } else if (S.phase === 'play' && frozenLeft() > 0) { light = true; html = `<div>🥶 Wrong letter! ${Math.ceil(frozenLeft() / 1000)}</div>`; }
  else if (S.phase === 'play' && t < goFlash) { light = true; html = '<div class="n">GO!</div>'; }
  if (S.phase === 'play' && t >= goAt() && lastCountNum != null && lastCountNum <= 3) { lastCountNum = null; goFlash = t + 700; tick(true); }
  if (cov.dataset.h !== html) { cov.dataset.h = html; cov.innerHTML = html; cov.hidden = !html; cov.classList.toggle('light', light); }
  const clk = $('clock'); if (!clk) return; const left = endsAt() ? Math.max(0, endsAt() - Math.max(t, goAt())) : 0;
  const txt = S.phase !== 'play' ? '' : endsAt() ? `⏱️ ${fmt(left)}` : `⏱️ ${fmt(Math.max(0, t - goAt()) + 999)}`;
  if (clk.textContent !== txt) clk.textContent = txt; clk.hidden = !txt; clk.classList.toggle('low', !!endsAt() && t >= goAt() && left <= 10000);
}
setInterval(() => { hostTick(); if (online()) noteSeen(); if (S && L && viewKey.startsWith('play:')) updateClock(); if (practice) { coach.show(practiceTip()); practiceBots(); } }, 250);

/* ───────── playing ───────── */
const remember = () => { L.undo.push(JSON.stringify(L.g)); if (L.undo.length > 60) L.undo.shift(); };
function forward() { const o = puzzle().order, g = boardOf(L.g); for (let i = 1; i <= o.length; i++) { const j = (L.sel + i) % o.length; if (!g[o[j]]) { L.sel = j; return; } } }
function type(l) {
  if (!canType() || following()) return; const c = code(), p = puzzle(), g = boardOf(L.g);
  if (practice && l !== lesson()?.[0]) { oops(); toast(`Try ${lesson()?.[0]} this time`); return; }
  if (fixed(c) || g[c] === l) { forward(); updatePlay(); return; }
  const at = Object.keys(g).find((x) => g[x] === l); if (at && fixed(at)) { toast(`${l} is already used`); return; }
  remember(); if (at) { delete L.g[at]; toast(`Moved ${l} from ${codeMark(at, settings.nums)}`); } L.g[c] = l; L.bad = L.bad.filter((x) => x !== c && x !== at);
  if (S.cfg.show === 'on' && l !== p.answer[c]) { L.bad.push(c); L.frozenUntil = now() + R.FREEZE_MS; oops(); changed(); updatePlay(); return; }
  ping(620, .07); landed();
}
function landed() {
  const p = puzzle(), g = boardOf(L.g); changed();
  if (iAmDone()) { fanfare(); confetti(30); }
  else if (full(p, g)) { const n = wrong(p, g).length; oops(); toast(n === 1 ? 'So close! 1 letter is off.' : `So close! ${n} letters are off.`, 2600); } else forward();
  render();
}
function erase() {
  if (!canType() || following() || practice) return; const c = code();
  if (L.g[c] && !fixed(c)) { remember(); delete L.g[c]; L.bad = L.bad.filter((x) => x !== c); changed(); } else if (L.sel) L.sel--; updatePlay();
}
function undo() {
  if (!canType() || practice || !L.undo.length) return; const p = puzzle(); L.g = JSON.parse(L.undo.pop());
  for (const c of L.k) { for (const x in L.g) if (L.g[x] === p.answer[c]) delete L.g[x]; L.g[c] = p.answer[c]; } L.bad = []; changed(); updatePlay();
}
function hint() {
  if (!canType() || L.h >= S.cfg.hints) return; const p = puzzle(), g = boardOf(L.g), need = (c) => g[c] !== p.answer[c];
  const c = need(code()) ? code() : Object.keys(p.answer).filter(need).sort((a, b) => p.count[b] - p.count[a])[0]; if (!c) return; const a = p.answer[c];
  for (const x of Object.keys(L.g)) if (L.g[x] === a) delete L.g[x]; L.g[c] = a; L.k.push(c); L.h++; L.bad = L.bad.filter((x) => L.g[x] && x !== c); if (code() !== c) L.sel = p.order.indexOf(c);
  ping(880, .2); toast(`${codeMark(c, settings.nums)} is ${a}`); landed();
}
document.addEventListener('keydown', (e) => {
  if (!S || S.phase !== 'play' || !L || $('ov').classList.contains('on') || e.altKey || e.target.closest?.('input,textarea,dialog,[contenteditable]')) return; const k = e.key;
  if (e.ctrlKey || e.metaKey) { if (k.toLowerCase() === 'z') { e.preventDefault(); undo(); } return; }
  if (/^[a-z]$/i.test(k)) type(k.toUpperCase()); else if (k === 'Backspace') { e.preventDefault(); erase(); }
  else if (/^Arrow(Left|Right)$/.test(k) && canType() && !practice) { e.preventDefault(); const n = puzzle().order.length; L.sel = (L.sel + (k === 'ArrowLeft' ? n - 1 : 1)) % n; updatePlay(); }
});
$('view').addEventListener('click', (e) => {
  const l = e.target.closest('#keys [data-l]')?.dataset.l; if (l) { if (l === 'del') erase(); else type(l); return; }
  const i = e.target.closest('#board .t')?.dataset.i; if (i != null && canType() && !following() && !practice) { L.sel = +i; updatePlay(); }
});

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
  if (ui === 'giveUp') return `<h2>🏳️ Give up this quote?</h2><p>You get no stars for it, but you can watch the others and race the next one.</p><div class="row"><button class="btn green" data-a="back">✏️ Keep trying</button><button class="btn gray" data-a="giveYes">🏳️ Give up</button></div>`;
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
  return results.filter((r) => !r.gone || r.right || r.ms != null).map((r) => {
    const p = S.players[r.seat], what = r.ms != null ? `🏁 ${fmtTime(r.ms)}` : `${r.out ? '🏳️ gave up · ' : r.away ? '💤 lost connection · ' : ''}✏️ ${r.right} of ${n} letters right`;
    const place = r.ms != null ? placeIcon(results.filter((x) => x.ms != null && x.ms < r.ms).length + 1) : '🔐';
    return `<div class="res${r.first ? ' win' : ''}"><span class="pl">${place}</span><span class="av">${avatarHTML(p.userId, p.emoji || '🙂')}</span><span class="nm">${esc(nameOf(r.seat))}<small>${what}${r.h ? ` · 💡 ${r.h}` : ''}</small></span><span class="bn">${r.pts ? `+${r.pts}` : '0'} ⭐</span></div>`;
  }).join('');
}
const quoteHTML = () => { const p = puzzle(); return p?.quote ? `<p class="q">“${esc(p.quote)}”<small><b>${esc(p.by)}</b> · ${esc(p.from)}</small></p>` : ''; };
function standingsRows() {
  return R.standings(S).map((x) => {
    const p = S.players[x.seat];
    return `<div class="res${x.place === 1 ? ' win' : ''}"><span class="pl">${placeIcon(x.place)}</span><span class="av">${avatarHTML(p.userId, p.emoji || '🙂')}</span>
      <span class="nm">${esc(nameOf(x.seat))}<small>${p.firsts ? `🥇 first ${p.firsts}×` : ''}${p.firsts && p.solved ? ' · ' : ''}${p.solved ? `🏁 finished ${p.solved}` : ''}</small></span><span class="bn">${p.pts} ⭐</span></div>`;
  }).join('');
}
// Why a quote ended before everyone finished, so nobody wonders why their race stopped.
function whyEnded(last) {
  if (!last || last.results.every((r) => r.ms != null || r.out)) return '';
  const t = { time: '⏰ Time ran out before everyone finished.', host: '⏹️ The host ended this quote early.' }[last.why]
    || (last.results.some((r) => r.away) ? '💤 Someone lost connection and didn’t come back in time.' : '');
  return t ? `<p class="soft14">${t}</p>` : '';
}
function resultsHTML() {
  const last = S.last; if (!last) return '';
  return `${NAME_TAG}<h2>🏁 Quote ${last.round} of ${S.cfg.rounds}</h2>${quoteHTML()}${whyEnded(last)}
    <div class="results">${resultRows(last.results, last.n)}</div>
    ${last.round > 1 ? `<h3>⭐ Stars so far</h3><div class="results">${standingsRows()}</div>` : ''}
    <div class="row">${isHost() ? `<button class="btn huge green" data-a="next">▶️ Next quote (${S.round + 1} of ${S.cfg.rounds})</button>` : '<p class="soft">⏳ Waiting for the host to start the next quote…</p>'}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the board</button></div>`;
}
function overHTML() {
  const w = S.winners, me = mySeat(), title = w.length > 1 ? `🤝 ${esc(w.map(nameOf).join(' & '))} tie!` : w[0] === me ? '🏆 You win!' : `🏆 ${esc(nameOf(w[0]))} wins!`;
  return `${NAME_TAG}<h2>${title}</h2>${quoteHTML()}
    ${S.last ? `<h3>Last quote</h3>${whyEnded(S.last)}<div class="results">${resultRows(S.last.results, S.last.n)}</div>` : ''}
    <h3>⭐ Final stars</h3><div class="results">${standingsRows()}</div>
    ${watching() ? '' : friendButton(S.players) + reportNote()}
    ${again.html(esc)}
    <div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button>${isHost() ? '<button class="btn gray" data-a="again">⚙️ Change settings</button>' : ''}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the board</button></div>`;
}
const swSound = () => `<button class="btn white" data-a="sound">${settings.sound ? '🔊 Sound on' : '🔇 Sound off'}</button>`;
const swNums = () => `<button class="btn white" data-a="nums">${settings.nums ? '🔢 Code: numbers' : '🔤 Code: letters'}</button>`;
const settingsPanelHTML = () => `${NAME_TAG}<h2>⚙️ Settings</h2><div class="menugrid">${swSound()}${swNums()}<button class="btn green" data-a="back">✔ Done</button></div>`;
function gameMenuHTML() {
  const inRace = S && S.phase !== 'over';
  return `${NAME_TAG}<h2>☰ Menu</h2>
    <div class="menugrid">
      <button class="btn green" data-a="back">▶️ Back to the race</button>
      <button class="btn blue" data-a="help">❓ How to play</button>
      ${inRace && online() && !watching() ? '<button class="btn" data-a="pauseAsk">⏸️ Finish later</button>' : ''}
      ${swSound()}${swNums()}
      <button class="btn gray" data-a="askLeave">🚪 Leave the ${S ? 'race' : 'room'}</button>
    </div>`;
}
function helpHTML() {
  const r = (e, t) => `<div class="rule"><span class="ico">${e}</span><span>${t}</span></div>`;
  return `${NAME_TAG}<h2>❓ How to race</h2><div class="helpgrid">
    ${r('🏁', 'Everyone gets the <b>same secret quote</b> at the same time. Race to crack it!')}
    ${r('🔐', 'Every letter was swapped for another one. The code is <b>under</b> each line, and it’s the same all the way through.')}
    ${r('⌨️', 'Tap a space and type a letter. It fills in <b>everywhere</b> that code shows up.')}
    ${r('🔎', 'Start small: a word with <b>one letter</b> is A or I. <b>THE</b> and <b>AND</b> show up a lot.')}
    ${r('⭐', 'First to crack it gets <b>3 stars</b>, second <b>2</b>, and everyone else who finishes <b>1</b>.')}
    ${r('💡', '<b>Hints</b> (the host picks 0, 1 or 3) fill in one right letter.')}
    ${r('🔴', 'If the host turned on <b>Show mistakes</b>, a wrong letter turns red and freezes you for 3 seconds. If not, you find out once every space is full.')}
    ${r('🏆', 'After the last quote, the <b>most stars</b> wins. A tie goes to whoever came first more often.')}
  </div><div class="row"><button class="btn huge green" data-a="back">👍 Got it!</button></div>`;
}

/* the start screen */
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
    <span>Racing as <b>${esc(account.user.name)}</b></span><button class="btn small gray" data-a="avatar">🎨 Avatar</button><button class="btn small gray" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in</button><span class="soft14">Same name and PIN in every James Games game.</span></div>';
  return `<p style="margin:0 0 8px;font-weight:800">🔑 Sign in with your James Games account</p>
    <div class="row" style="flex-wrap:nowrap"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name" autocomplete="username"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN" autocomplete="current-password"></div>
    <div class="row" style="margin-top:8px"><button class="btn small gray" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn small blue" data-a="signIn" data-v="1">New account</button></div>`;
}
function menuHTML() {
  return `<div class="row" style="justify-content:flex-start;margin:0 0 4px"><a class="btn blue" href="../cryptograms/">⬅️ 🔐 Cryptograms</a></div>
    <div class="hero"><p class="title">Cryptogram Race</p><p>Race your friends to crack the secret quote! 🏁</p></div>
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
      <a class="btn gray" href="../">🏠 All games</a>
    </div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;
const ROWS = [['diff', '🔐 Quotes', DIFF_NAMES], ['rounds', '🔁 How many', { 1: '1', 3: '3', 5: '5' }], ['hints', '💡 Hints', HINT_NAMES], ['show', '🔴 Show mistakes', SHOW_NAMES], ['time', '⏱️ Time for each quote', TIME_NAMES]];
function settingsHTML(c, edit) {
  if (!edit) return `<div class="settings">${settingsList(ROWS.map(([k, label, names]) => ({ label, value: names[c[k]], text: CFG_HELP[k] })))}</div>`;
  return `<div class="settings">${ROWS.map(([k, label, names]) => `<div class="step"><span>${tip(label, CFG_HELP[k])}</span>${seg(R.CHOICES[k].map((v) => [v, names[v]]), c[k], `cfg-${k}`)}</div>`).join('')}
    <p class="soft14">During the race, you can ➕ add a minute or ⏹️ end the quote, and 👥 take out someone who is stuck. Friends can join with the code even after you start.</p></div>`;
}
// ⏱ How long a race takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess):
// each quote lasts until the slowest racer cracks it, or the time limit, plus the count and the scores.
function lengthGuess(cfg, players) {
  const c = R.cleanCfg(cfg), T = { easy: 2, medium: 3.5, hard: 6.5, mix: 4 }; let m = T[c.diff] * (1 + .06 * Math.max(0, players - 2)) * (1 - .05 * c.hints); if (c.time) m = Math.min(m, c.time / 60); m += .5;
  return { minutes: c.rounds * m, players, key: `diff=${c.diff}|rounds=${c.rounds}|hints=${c.hints}|show=${c.show}|time=${c.time}`, how: `${c.rounds} ${c.rounds === 1 ? 'quote' : 'quotes'} of about ${Math.max(1, Math.round(m))} min each with ${players} players. A quote ends when everyone has cracked it or time runs out.` };
}
function lobbyHTML() {
  const Lb = NET.lobby, host = isHost();
  wantAvatars(Lb.map((x) => x.userId));
  const people = Lb.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2 style="text-align:center">🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p style="text-align:center">Others open <b>James Games → Cryptograms → 🏁 Race</b> and type this code, or open the link.</p>
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${watchLobbyHTML()}
    ${NET.media ? `<div class="row" style="justify-content:center"><button class="btn small ${NET.media.mic ? 'green' : 'gray'}" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn small ${NET.media.cam ? 'green' : 'gray'}" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('cryptograms-race', lengthGuess(NET.cfg, Math.max(2, Lb.length)))}
    ${settingsHTML(NET.cfg, host)}
    ${host ? `<div class="row" style="justify-content:center"><button class="btn huge green" data-a="startOnline" ${Lb.length >= 2 ? '' : 'disabled'}>🏁 Start the race!</button></div>${Lb.length < 2 ? '<p class="soft" style="text-align:center">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft" style="text-align:center">⏳ Waiting for the host to start…</p>'}
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── buttons ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'undo': undo(); return;
    case 'hint': hint(); return;
    case 'clear': if (canType() && !practice) { remember(); for (const c of Object.keys(L.g)) if (!fixed(c)) delete L.g[c]; L.bad = []; L.sel = Math.max(0, puzzle().order.findIndex((c) => !boardOf(L.g)[c])); changed(); updatePlay(); toast('Cleared. Tap ↩️ Undo to get it back.'); } return;
    case 'give': if (canType()) { uiBack = null; ui = 'giveUp'; render(); } return;
    case 'giveYes': ui = null; send({ t: 'prog', quit: true }); render(); return;
    case 'more2': $('paper').scrollBy({ top: $('paper').clientHeight * .7, behavior: 'smooth' }); return;
    case 'follow': if (canFollow()) { followPicked = true; follow = v === 'me' ? null : +v; updatePlay(); } return;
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
    case 'nums': settings.nums = !settings.nums; saveSettings(); render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Cryptogram Race', text: `Race me to crack a secret quote! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch { /* cancelled */ }
      return;
    }
    case 'cfg-diff': case 'cfg-rounds': case 'cfg-hints': case 'cfg-show': case 'cfg-time': {
      if (!isHost() || !NET.lobby) return; const k = a.slice(4), val = k === 'diff' || k === 'show' ? v : n; if (!R.CHOICES[k].includes(val)) return;
      NET.cfg = { ...NET.cfg, [k]: val }; store(CFG_KEY, R.cleanCfg(NET.cfg)); pump(); return;
    }
    case 'startOnline': startOnline(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = v === '1' ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, v === '1'); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user.name}!`); flushPending(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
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
window.__cr = { get S() { return S; }, get L() { return L; }, get ui() { return ui; }, NET, act, puzzle, type };   // for tests
