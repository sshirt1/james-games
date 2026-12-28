// 🏁 Bonus Round Race: 2 to 8 players solve the same hidden phrase, each on their own device with their own letters.
// The rules are in rules.js; the puzzles, the board and the keyboard are Bonus Round's (../bonus-round/: engine.js, puzzles.js,
// board.js, style.css). The online parts are the same as Cryptogram Race's (../cryptograms-race/game.js): the host's browser runs the game.
// Bonus Round alone and its 📬 challenges (../bonus-round/) don't use this file.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import * as R from './rules.js';
import { CATS, catName, puzzle as makePuzzle, more as puzzleNo, isVowel, GIVEN, canPick, allPicked, autoPick, shown, blanks, solved, full, nextBlank, empty, merge, joinSeen, hasSeen, addSeen } from '../bonus-round/engine.js';
import { tilesHTML, pickKeysHTML, typeKeysHTML, rackHTML, pickText, fitTiles, PRACTICE, LESSON_PICK, LESSON_TYPE } from '../bonus-round/board.js';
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
// 👀 Watch mode: people who join only to watch (no seat, no board, and never the answer until a round ends).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';

const LABEL = '🏁 Bonus Round Race';
const NAME_TAG = gameNameTag(LABEL);   // shown at the top of what ☰ opens and of the waiting room
const KEY = 'bonusRoundRace';
const ONLINE_KEY = KEY + '.online.v1', NAME_KEY = KEY + '.name', TOKEN_KEY = KEY + '.token', CFG_KEY = KEY + '.setup';
const SET_KEY = KEY + '.settings', USED_KEY = KEY + '.used', DONE_KEY = KEY + '.reported', PENDING_KEY = KEY + '.pending';
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };
const raw = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
let myToken = raw(TOKEN_KEY);
if (!myToken) { myToken = rid(); try { localStorage.setItem(TOKEN_KEY, myToken); } catch { /* */ } }
// The puzzles this player has had are kept with their Bonus Round save (on the account when signed in), so games bring new ones.
const save = smallSave({ game: 'bonus_round', key: 'bonusRound.v1', empty, merge });
const solo = load('bonusRound.v1', {})?.data?.set || {};
const settings = { sound: !solo.mute, ...load(SET_KEY, {}) };
const saveSettings = () => store(SET_KEY, settings);
const cfg = R.cleanCfg(load(CFG_KEY, {}));
const form = { name: raw(NAME_KEY), code: '', signName: '', pin: '', showSignIn: false };
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);

const DIFF_NAMES = { easy: '🐣 Easy', medium: '🙂 Medium', hard: '🔥 Hard', mix: '🎲 Mixed' };
const DIFF_SHORT = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const CLOCK_NAMES = { 20: '20 sec', 30: '30 sec', 45: '45 sec' };
const PICK_NAMES = { 20: '20 sec', 40: '40 sec', 0: '∞ No limit' };
const CFG_HELP = {
  diff: '🐣 Easy puzzles show a lot of letters at the start. 🙂 Medium ones show fewer. 🔥 Hard ones are short, with hardly any. 🎲 Mixed picks one of the three each round.',
  rounds: 'How many puzzles to play. Each one hands out ⭐ stars, and after the last one the most stars wins.',
  clock: 'How long everyone has to type the answer once their letters are showing. 45 seconds is good for younger kids or slower typing.',
  pick: 'How long there is to pick a category. When it runs out, the computer picks one. With no limit, the host can still go on without waiting. Picking letters always has 30 seconds.',
};
const ping = (f, d = .12, w = 0, type) => { if (settings.sound) note(f, d, w, type); };
const oops = () => ping(190, .2, 0, 'sine'), tick = (hi) => ping(hi ? 880 : 520, hi ? .35 : .12);
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => ping(f, .3, i * .12));

/* ───────── the game and the network ───────── */
let S = null;          // the game (on a joined device: the host's copy)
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
const pickerName = () => (S.picker === mySeat() ? 'You' : S.players[S.picker]?.name || '?');

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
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
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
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
  clocks: ['endsAt', 'goAt'],
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.code = NET.code; st.hostSeat = k; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

// This round's puzzle, once its category is picked (the same on every device).
const puzCache = { key: '', p: null };
function puzzle() {
  const z = S?.puz; if (!z || (z.q == null && !z.layout && !z.practice) || S.phase === 'cat') return null;
  const key = z.practice ? 'practice' : z.layout ? `w.${S.id}.${S.round}` : `${z.q}`;
  if (puzCache.key !== key) { puzCache.key = key; puzCache.p = z.practice ? makePuzzle(PRACTICE) : z.layout || puzzleNo(z.q); }
  return puzCache.p;
}

/* ───────── my own board ───────── */
// L: { key, picks: my letters so far, locked: sent, g: what I typed { place: letter }, sel, ms: when I solved it, sentAt }
let L = null;
const roundKey = () => (S && S.puz ? `${S.id}.${S.round}` : '');
const newL = (pr) => ({ key: roundKey(), picks: pr?.picks || '', locked: !!pr?.lock, g: { ...pr?.g }, sel: -1, ms: pr?.doneMs ?? null, sentAt: 0 });
function syncLocal() {
  if (watching()) { if (S?.puz && L?.key !== roundKey()) L = newL(null); return; }
  const me = mySeat(); if (!S?.puz || me == null || !S.prog[me]) return; const pr = S.prog[me];
  if (!L || L.key !== roundKey()) L = newL(pr);
  if (pr.lock) { L.picks = pr.picks; L.locked = true; }
  // a message got lost (or the backup host has an older copy): send it again
  else if (L.locked && S.phase === 'letters' && now() - L.sentAt > 1500) sendLetters();
  if (S.phase === 'play' && L.ms != null && pr.doneMs == null && now() - L.sentAt > 1500) sendAnswer();
}
const sendLetters = (auto) => { L.locked = true; L.sentAt = now(); send({ t: 'letters', p: L.picks, auto: !!auto }); };
const sendAnswer = () => { L.sentAt = now(); send({ t: 'solve', g: L.g, ms: L.ms }); };
const myProg = () => (S && mySeat() != null ? S.prog[mySeat()] : null);
const iAmDone = () => !!L && (L.ms != null || myProg()?.doneMs != null);
const active = () => !!S && mySeat() != null && !!L && L.key === roundKey() && !watching() && !S.hold && !S.pause?.agreed && !S.players[mySeat()].out;
const canLetters = () => active() && S.phase === 'letters' && !L.locked && !(endsAt() && now() >= endsAt());
const canType = () => active() && S.phase === 'play' && !iAmDone() && now() >= goAt() && (!!practice || now() < endsAt());

/* ───────── the host: runs the game ───────── */
const seenBy = new Map();   // host: seat token → what they've had
const seenHere = () => [save.data.race, ...S.players.filter((p, k) => k !== HS() && !p.away && !p.out).map((p) => seenBy.get(p.token) || '')];
// a player's device: remember this puzzle, and tell the host what I've had
let toldSeen = '';
function noteSeen() {
  if (practice || watching()) return;
  if (S?.puz?.q != null && mySeat() != null && !hasSeen(save.data.race, S.puz.q)) { save.data.race = addSeen(save.data.race, S.puz.q); save.put(); }
  if (NET.mode === 'client' && !NET.lost) { const k = `${NET.code}.${roundKey()}.${S?.phase}`; if (k !== toldSeen && (!S || S.phase === 'results')) { toldSeen = k; send({ t: 'seen', h: save.data.race }); } }
}
function nextRound() { R.startRound(S, now(), Math.random, practice ? [] : seenHere()); }
function pump() {
  checkAllBack();
  saveHost(); broadcast(); syncLocal(); render(); sounds(); maybeReport();
}
function saveHost() { if (isHost() && S && !practice) store(ONLINE_KEY, S); }
// Moves the round along when a step is finished or its time is up.
function hostTick() {
  if (!isHost() || !S || holding() || S.pause?.agreed) return;
  const d = R.due(S, now()); if (d) goOn(d);
}
function goOn(step, why = 'done') {
  if (step === 'cat') R.pickCat(S, Math.floor(Math.random() * S.puz.opts.length), now());
  else if (step === 'letters') R.startSolving(S, now());
  else if (step === 'play') R.endRound(S, now(), why);
  if (step === 'cat' && !practice) store(USED_KEY, S.used.slice(-60));
  pump();
}
// A request from a player (or the host's own player). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  const host = seat === HS();
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'cat': if (seat === S.picker && !holding() && R.pickCat(S, +msg.i, now())) { if (!practice) store(USED_KEY, S.used.slice(-60)); pump(); } return null;
    case 'letters': if (!holding() && R.lockLetters(S, seat, msg.p, !!msg.auto)) { hostTick(); if (S.phase === 'letters') pump(); } return null;
    case 'solve': if (!holding() && !S.pause?.agreed && S.puz && R.answer(S, seat, msg, now())) { hostTick(); if (S.phase === 'play') pump(); } return null;
    case 'goOn':
      if (!host) return 'Only the host can do that.';
      if (['cat', 'letters', 'play'].includes(S.phase) && !holding() && msg.step === S.phase && (S.phase !== 'play' || now() >= S.goAt)) goOn(S.phase, 'host');
      return null;
    case 'next':
      if (!host) return 'Only the host can start the next round.';
      if (S.phase === 'results') { nextRound(); pump(); }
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

/* ───────── 🎓 practice game ─────────
   One easy puzzle on this device against Leo 🦁, a pretend player, with no network (the same host code as a real room) and no
   clock. The coach explains each step and rings what to tap. Leo solves it just after you. Nothing is saved or counted. */
let practice = null;   // { intro, timer }
const coach = new window.JGCoach({ name: LABEL, avoid: '#board, #cat, #keys, #rack', onExit: () => endPractice() });
const PINTRO = [
  { title: '🏁 Bonus Round Race!', body: '<p>Everyone gets the <b>same</b> hidden phrase, but picks their <b>own letters</b>. Who can solve it first?</p><p>🥇 First gets 3 ⭐, second 2, everyone else who solves it 1.</p>' },
  { title: 'Free letters', body: '<p>Players take turns picking the category. This one is a <b>food</b>. Every <b>R, S, T, L, N</b> and <b>E</b> shows already.</p><p>Let’s play <b>Leo</b> 🦁, a pretend player!</p>', point: '#board' },
];
function startPractice() {
  if (online()) return; clearTimeout(practice?.timer); practice = { intro: 0, timer: 0 };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false, skew: 0, net: { send() {}, broadcast() {}, kick() {}, conns: new Map(), close() {} } });
  S = R.newGame({ players: [{ name: myName() || 'You', userId: null }, { name: 'Leo', userId: null, emoji: '🦁' }], cfg: { diff: 'easy', rounds: 3, clock: 45, pick: 0 } });
  S.hostSeat = 0; S.cfg.rounds = 1; R.startRound(S, now()); Object.assign(S, { puz: { practice: 1, diff: 'easy', opts: [] }, phase: 'letters', endsAt: 0 });
  L = null; ui = null; document.body.classList.add('prac'); pump();
}
function endPractice(then = 'menu') {
  if (!practice) return; clearTimeout(practice.timer); practice = null; coach.close(); document.body.classList.remove('prac');
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false }); S = null; L = null; ui = then === 'again' ? null : then; render(); if (then === 'again') startPractice();
}
// Leo is ready right after you, and solves it right after you. (The practice puzzle isn't one of the numbered ones, so this doesn't go through R.answer.)
function practiceBots() {
  if (!practice || !L || practice.timer) return; const later = (f) => { practice.timer = setTimeout(() => { if (practice) { practice.timer = 0; f(); } }, 900); };
  if (S.phase === 'letters' && L.locked && !S.prog[1].lock) later(() => { R.lockLetters(S, 0, L.picks); R.lockLetters(S, 1, 'CDMA'); R.startSolving(S, now()); S.endsAt = 0; pump(); });
  else if (S.phase === 'play' && L.ms != null) later(() => { S.prog[0].doneMs = L.ms; S.prog[1].doneMs = L.ms + 1300; R.endRound(S, now()); pump(); });
}
function practiceTip() {
  const i = practice.intro, top = { where: innerWidth < 900 ? 'top' : undefined }, of = PINTRO.length + 9;
  if (i < PINTRO.length) return { ...top, ...PINTRO[i], step: `${i + 1}/${of}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (S.phase === 'over') return { done: true, title: '🏆 You won!', body: '<p>You solved it first, so you get 3 ⭐. Leo was second: 2 ⭐.</p><p>A real game has 3, 5 or 7 puzzles, with a clock, and the most stars wins. Tap <b>🌐 Start a room</b> and share the code with friends!</p>', buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => endPractice('again')]] };
  if (S.phase === 'letters') {
    const n = L?.picks.length || 0, l = LESSON_PICK[n]; if (L?.locked) return { ...top, title: 'Letters picked!', body: '<p>Waiting for Leo…</p>' };
    return l ? { ...top, key: `p${n}`, step: `${n + 3}/${of}`, title: l[1], body: l[2], point: `#keys [data-l="${l[0]}"]` } : { ...top, key: 'go', step: `7/${of}`, title: 'All set!', body: '<p>Tap <b>Ready!</b> Nobody sees your letters until the puzzle is over.</p>', point: '#go' };
  }
  if (now() < S.goAt) return { ...top, title: '3… 2… 1…', body: '<p>Your letters turn over at GO!</p>' };
  const n = Object.keys(L.g).length, l = LESSON_TYPE[n]; if (!l || L.ms != null) return { ...top, title: '🎉 Solved it!', body: '<p>Waiting for Leo to finish…</p>' };
  return { ...top, key: `t${n}`, step: `${n + 8}/${of}`, title: l[1], body: l[2], point: `#keys [data-l="${l[0]}"]` };
}

/* ───────── ⏸️ finish later (copied from Gem Hunt's everyone-plays-at-once version) ───────── */
// Anyone can ask (☰ → ⏸️ Finish later). When everyone here says OK, the host saves the game in Supabase and it shows
// in ⏸️ Paused games at the top of the home page. Whoever taps ▶️ Resume becomes the host (HS()), and the game waits,
// with its clock stopped, until everyone is back or the host taps ▶️ Play now.
const HS = () => S?.hostSeat ?? 0;
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out);
let pausedGuests = false, pauseNoSeen = 0, pausedWatch = false;
function pauseAction(seat, ok, leave = false) {
  if (!isHost()) return 'Only online games can be paused.';
  if (S.phase === 'over') return 'The game is over.';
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
    await savePaused({ game: 'bonus-round-race', label: LABEL, state, players: people, summary: S.round ? `Round ${S.round} of ${S.cfg.rounds}` : null });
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
let resumedId = null;   // a resumed ⏸️ game's clock includes the time it was paused, so it isn't counted
async function resumeFromList(id) {
  await verify().catch(() => {});
  if (!account.user) { ui = 'menu'; NET.msg = 'Sign in with your account to finish a paused game.'; render(); return; }
  NET.busy = true; NET.msg = 'Opening your paused game…'; ui = 'menu'; render();
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { NET.busy = false; NET.msg = e.message; render(); return; }
  NET.busy = false;
  if (!row.state) { form.code = row.code; NET.msg = `${row.hostName || 'Someone'} already opened it. Joining…`; joinGame(row.code); return; }
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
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
  if (k < 0) {   // 🙋 someone new, in the middle: they can join in right away
    if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
    if (!R.canJoin(S)) return { error: `This game is full (${R.MAX_PLAYERS} players).` };
    const seat = R.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false, out: false });
    S.joined = true;   // ⏱ the game's length no longer fits its settings
    setTimeout(() => toast(`👋 ${name} joined the game!`), 0);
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

// 👥 host tools: take out someone who is stuck, so the game doesn't wait for them.
const tools = new HostTools({
  before: $('helpBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The game won’t wait for them anymore. Their ⭐ stars are kept.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (!isHost()) return [];
  if (!S) return (NET.lobby || []).map((x, k) => [x, k]).filter(([x]) => !x.host).map(([x, k]) => ({ seat: k, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
  return S.players.map((p, k) => [p, k]).filter(([, k]) => k !== HS()).map(([p, k]) => {
    const pr = S.prog[k];
    return {
      seat: k, name: p.name, avatar: p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'), canKick: !p.out,
      status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
        : S.phase === 'cat' ? (k === S.picker ? '🗂️ picking a category' : '🙂 here') : S.phase === 'letters' ? (pr?.lock ? '✅ ready' : '🔤 picking letters') : S.phase !== 'play' ? '🙂 here' : pr?.doneMs != null ? '✅ solved it' : '✏️ solving',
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
  NET.net.kick(k, bye('game'));
  Object.assign(p, { out: true, away: false, peerId: null, cam: false, mic: false });
  toast(`${p.name} is out of the game.`);
  pump();
}
function renderHostTools() { tools.show(isHost() && !practice && !!(S || NET.lobby)); tools.refresh(); }

function startOnline() {
  const Lb = NET.lobby, c = R.cleanCfg(NET.cfg);
  if (Lb.length < 2) { toast('Wait for someone to join.'); return; }
  try { S = R.newGame({ players: Lb.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false, out: false })), cfg: c, used: load(USED_KEY, []) }); }
  catch (e) { toast(e.message); return; }
  S.code = NET.code; S.hostSeat = 0;
  nextRound();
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
  // nobody's letters or answers go to the others until the round is over
  v.show = S.phase === 'results' || S.phase === 'over';
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const t = now();
  if (S) { const v = viewFor(), hide = (seat) => (v.show ? v : { ...v, prog: v.prog.map((pr, k) => (k === seat ? pr : { lock: pr.lock, doneMs: pr.doneMs, picks: '', g: {} })) }); NET.net.broadcast((seat) => ({ t: 'state', seat, S: hide(seat), code: NET.code, now: t })); }
  else if (NET.lobby) {
    const l = NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg }, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}
// 👀 What a watcher gets while a round is on: the category and the free letters, but not the rest, and who has solved it.
// Once it ends, everyone sees the answer.
function watchView() {
  if (S) {
    const v = viewFor();
    if (!v.show && v.puz) {
      const p = puzzle(), hid = (a) => (GIVEN.includes(a) ? a : '');
      v.puz = { diff: S.puz.diff, cats: S.puz.opts.map((q) => puzzleNo(q).cat), q: null, opts: [], layout: p && { cat: p.cat, words: p.words.map((w) => w.map((t) => (t.p ? { p: t.p } : { a: hid(t.a), i: t.i }))), cells: p.cells.map(hid) } };
      v.prog = v.prog.map((pr) => ({ lock: pr.lock, doneMs: pr.doneMs, picks: '', g: {} }));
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

/* ───────── sounds when the game changes ───────── */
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

/* ───────── stats (accounts in Supabase: ../bonus-round/supabase/bonus_round.sql) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || watching() || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = load(DONE_KEY, []);
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const st = R.standings(S), placeOf = new Map(st.map((x) => [x.seat, x.place]));
  const g = {
    id: S.id, rounds: S.round, diff: S.cfg.diff, clock: S.cfg.clock, startedAt: S.startedAt,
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
  try { await rpc('bonus_round_race_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('bonus_round_race_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not for a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('bonus-round-race', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: S.id === resumedId || !!S.joined });
}
function renderTop() {
  let t = LABEL;
  if (S && S.phase !== 'over') t = `🏁 Round ${S.round} <small>of ${S.cfg.rounds}${online() ? ` · ${esc(NET.code)}${NET.lost ? ' ⚠️' : ''}` : ''}</small>`;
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
    const key = S.phase === 'cat' ? 'cat' : 'play:' + L.key;
    if (viewKey !== key) { viewKey = key; viewHTML = ''; $('view').innerHTML = S.phase === 'cat' ? catHTML() : playHTML(); roomy.disconnect(); if ($('paper')) roomy.observe($('paper')); boardHTML = keyHTML = racersHTML = barHTML = hostHTML = rackDone = ''; }
    updatePlay(); return;
  }
  if (NET.lobby) { setView('lobby', `<div class="wrap"><div class="card">${lobbyHTML()}</div></div>`); return; }
  setView('menu', `<div class="wrap">${menuHTML()}</div>`);
}
const barDiv = '<div id="racebar"><span class="say" id="say"></span><span class="clockpill" id="clock" role="timer"></span></div>';
const catHTML = () => `<div class="play"><div class="racers" id="racers"></div>${barDiv}<div class="cats" id="cats"></div><div class="tools" id="hostbar"></div></div>`;
const playHTML = () => `<div class="play"><div class="racers" id="racers"></div>${barDiv}
  <div class="paperbox"><main id="paper"><div id="board"></div></main><div class="cover" id="cover" hidden></div></div>
  <p id="cat"></p>${watching() ? '' : '<div id="rack"></div><div id="keys"></div>'}
  <div class="tools" id="hostbar"></div></div>`;
const roomy = new ResizeObserver(() => fit());   // the board changed size: fit the tiles again

let boardHTML = '', keyHTML = '', racersHTML = '', barHTML = '', hostHTML = '', rackDone = '';
function updatePlay() {
  const p = puzzle(), me = mySeat(), ph = S.phase, going = ph === 'play' && now() >= goAt(), w = watching(); wantAvatars(S.players.map((x) => x.userId));
  const order = S.players.map((_, k) => k).filter((k) => !S.players[k].out || k === me).sort((a, b) => (b === me) - (a === me));
  const rows = order.map((k) => {
    const x = S.players[k], pr = S.prog[k] || {}, ms = pr.doneMs ?? (k === me ? L.ms : null);
    const st = x.out ? '🚫' : ms != null ? `${placeIcon(S.prog.filter((y, j) => j !== k && y.doneMs != null && y.doneMs < ms).length + 1)} ${fmtTime(ms)}` : x.away ? '💤' : ph === 'cat' ? (k === S.picker ? '🗂️' : '') : ph === 'letters' ? (pr.lock || (k === me && L.locked) ? '✅' : '🔤') : ph === 'play' ? '✏️' : '❌';
    return `<div class="racer${k === me ? ' me' : ''}${x.away || x.out ? ' gone' : ''}"><span class="rav" data-vid="${k}">${avatarHTML(x.userId, x.emoji || '🙂')}</span><div class="rinfo"><div class="rname">${esc(k === me ? 'You' : x.name)}${mediaTags(x)}</div><small>⭐ ${x.pts}</small></div><div class="rstat">${st}</div></div>`;
  }).join('');
  if (rows !== racersHTML) { racersHTML = rows; $('racers').innerHTML = rows; }
  let t = '';
  if (ph === 'over') t = '🏁 The game is over!'; else if (ph === 'results') t = `🏁 Round ${S.round} is over!`;
  else if (ph === 'cat') t = S.picker === me ? '🗂️ Your turn to pick a category for everyone!' : `🗂️ ${esc(pickerName())} is picking a category…`;
  else if (w) t = ph === 'letters' ? '👀 They’re picking letters…' : '👀 Can you solve it too?';
  else if (S.players[me]?.out) t = '🚫 The host took you out of the game.';
  else if (ph === 'letters') t = L.locked ? '✅ Waiting for the others…' : pickText(L.picks).replace('Show your letters!', 'Tap the button!');
  else t = iAmDone() ? `🎉 You solved it in ${fmtTime(myProg()?.doneMs ?? L.ms)}!` : 'Type the answer!';
  if (t !== barHTML) { barHTML = t; $('say').innerHTML = t; }
  if (ph === 'cat') {
    const c = (S.puz.cats || S.puz.opts.map((q) => puzzleNo(q).cat)).map((k, i) => `<button data-a="cat" data-v="${i}" ${S.picker === me && !w ? '' : 'disabled'}><span>${CATS[k][1]}</span>${CATS[k][0]}</button>`).join('');
    if (c !== boardHTML) { boardHTML = c; $('cats').innerHTML = c; }
  } else {
    const ended = ph === 'results' || ph === 'over', picks = going || ended ? (w ? '' : L.picks) : '';
    const html = tilesHTML(p, { picks, g: w ? {} : L.g, sel: canType() ? L.sel : -1, all: ended });
    if (html !== boardHTML) { boardHTML = html; $('board').innerHTML = html; }
    $('paper').classList.toggle('show', going && now() < goAt() + 600 && !w); $('paper').classList.toggle('won', iAmDone() && !ended); $('cat').textContent = catName(p.cat);
    if ($('keys')) {
      const step = ph === 'letters' && !L.locked ? 'pick' : ph === 'play' && !iAmDone() ? 'type' : '', k = step === 'pick' ? pickKeysHTML(L.picks) : step === 'type' ? typeKeysHTML(going ? L.picks : '') : '';
      if (k !== keyHTML) { keyHTML = k; $('keys').innerHTML = k; } $('keys').hidden = !k;
      const rk = ended ? '' : `${rackHTML(L.picks)}${step === 'pick' ? `<button class="go" id="go" data-a="ready" ${allPicked(L.picks) ? '' : 'disabled'}>Ready!</button>` : ''}`;
      if (rk !== rackDone) { rackDone = rk; $('rack').innerHTML = rk; } $('rack').hidden = !rk;
    }
  }
  let hb = ''; if (isHost() && !practice && (ph === 'cat' || ph === 'letters' || ph === 'play')) hb += `<button class="btn small gray" data-a="goOn" data-v="${ph}">${ph === 'cat' ? '⏭️ Pick for them' : ph === 'letters' ? '⏭️ Go on without waiting' : '⏹️ End round'}</button>`;
  if ((ph === 'results' || ph === 'over') && ui === 'peek') hb += `<button class="btn green" data-a="unpeek">🏁 ${ph === 'over' ? 'Final scores' : 'Scores'}</button>`;
  if (hb !== hostHTML) { hostHTML = hb; $('hostbar').innerHTML = hb; }
  updateClock();
}
function fit() { if ($('board') && puzzle()) fitTiles(puzzle(), $('board'), $('paper'), practice && innerHeight < 800 ? 38 : 60); }
document.fonts?.ready.then(fit);
// Ten times a second: the 3-2-1 count, the clock, and running out of time to pick.
let lastCountNum = null, lastBeep = 0, wasGoing = false;
function updateClock() {
  if (!S || !$('clock')) return; const cov = $('cover'), t = now(); let html = '';
  if (cov) {
    if (!S.hold && S.phase === 'play' && t < goAt()) {
      const n = Math.ceil((goAt() - t) / 1000); html = `<div>${DIFF_SHORT[S.puz.diff]} · Round ${S.round} of ${S.cfg.rounds}<div class="n">${n > 3 ? '🎁' : n}</div>Get ready!</div>`;
      if (n !== lastCountNum) { lastCountNum = n; if (n <= 3) tick(false); }
    }
    if (cov.dataset.h !== html) { cov.dataset.h = html; cov.innerHTML = html; cov.hidden = !html; }
    const going = S.phase === 'play' && t >= goAt();
    if (going && !wasGoing) { wasGoing = true; lastBeep = 6; tick(true); if (L.sel < 0 && !watching()) L.sel = nextBlank(puzzle(), L.picks, L.g, -1); updatePlay(); return; }
    if (!going) wasGoing = false;
  }
  const on = !S.hold && !!S.endsAt && ['cat', 'letters', 'play'].includes(S.phase), ms = S.phase === 'play' && t < goAt() ? S.cfg.clock * 1000 : Math.max(0, endsAt() - t), s = Math.ceil(ms / 1000);
  const txt = on ? `⏱️ ${s}` : ''; if ($('clock').textContent !== txt) $('clock').textContent = txt; $('clock').hidden = !on; $('clock').classList.toggle('low', on && ms <= 5000); $('clock').classList.toggle('bigc', S.phase === 'play');
  if (S.phase === 'play' && on && t >= goAt() && s < lastBeep && s > 0 && s <= 5 && !iAmDone()) { lastBeep = s; ping(520, .08); }
  if (on && S.phase === 'letters' && active() && !L.locked && s !== lastBeep && s > 0 && s <= 5) { lastBeep = s; ping(520, .08); }
  if (on && S.phase === 'letters' && !ms && active() && !L.locked) sendLetters(true);   // time's up: send what I have, the rest is filled in
}
setInterval(() => { hostTick(); if (online()) { noteSeen(); if (S && !isHost()) syncLocal(); } if (S && L && (viewKey === 'cat' || viewKey.startsWith('play:'))) updateClock(); if (practice) { coach.show(practiceTip()); practiceBots(); } }, 100);

/* ───────── playing ───────── */
function pick(l) {
  if (!canLetters()) return;
  if (practice) { const want = LESSON_PICK[L.picks.length]?.[0]; if (practice.intro < PINTRO.length || !want) return; if (l !== want) { oops(); toast(`Tap ${want} this time`); return; } }
  if (L.picks.includes(l)) L.picks = L.picks.replace(l, '');
  else if (canPick(L.picks, l)) L.picks += l;
  else { oops(); toast(GIVEN.includes(l) ? `${l} is showing already!` : isVowel(l) ? 'You have your vowel. Tap it to change it.' : 'You have 3 consonants. Tap one to change it.'); return; }
  ping(520 + 40 * L.picks.length, .08); render();
}
function ready() { if (!canLetters() || !allPicked(L.picks)) return; ping(660, .15); sendLetters(); render(); }
function type(l) {
  if (!canType()) return; const p = puzzle();
  if (shown(L.picks).has(l)) return;   // shows everywhere already: someone is typing the whole answer
  if (practice) { const want = LESSON_TYPE[Object.keys(L.g).length]?.[0]; if (l !== want) { oops(); toast(`Type ${want}`); return; } }
  if (L.sel < 0) L.sel = nextBlank(p, L.picks, L.g, -1);
  const was = full(p, L.picks, L.g); L.g[L.sel] = l; ping(620, .06);
  if (solved(p, L.picks, L.g)) { L.ms = Math.max(1, now() - goAt()); fanfare(); confetti(30); if (!practice) sendAnswer(); render(); return; }
  L.sel = nextBlank(p, L.picks, L.g, L.sel);
  if (!was && full(p, L.picks, L.g)) { L.sel = blanks(p, L.picks)[0]; oops(); const b = $('paper'); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); toast('Not quite! Type over it to fix it.'); }
  render();
}
function erase() {
  if (practice) return; if (canLetters()) { L.picks = L.picks.slice(0, -1); render(); return; } if (!canType()) return;
  const b = blanks(puzzle(), L.picks); if (!L.g[L.sel]) L.sel = b[Math.max(0, b.indexOf(L.sel) - 1)]; delete L.g[L.sel]; updatePlay();
}
const press = (l) => (S?.phase === 'letters' ? pick(l) : type(l));
document.addEventListener('keydown', (e) => {
  if (!S || !L || $('ov').classList.contains('on') || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input,textarea,dialog,[contenteditable]')) return; const k = e.key;
  if (/^[a-z]$/i.test(k)) press(k.toUpperCase()); else if (k === 'Backspace') { e.preventDefault(); erase(); }
  else if (k === 'Enter' && canLetters() && allPicked(L.picks)) { e.preventDefault(); ready(); }
  else if (/^Arrow(Left|Right)$/.test(k) && canType() && !practice) { e.preventDefault(); const b = blanks(puzzle(), L.picks), i = b.indexOf(L.sel); L.sel = b[(i + (k === 'ArrowLeft' ? b.length - 1 : 1)) % b.length]; updatePlay(); }
});
$('view').addEventListener('click', (e) => {
  const l = e.target.closest('#keys [data-l]')?.dataset.l; if (l) { if (l === 'del') erase(); else press(l); return; }
  const i = e.target.closest('#board .t:not(:disabled)')?.dataset.i; if (i != null && canType() && !practice) { L.sel = +i; updatePlay(); }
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
  if (ui === 'settings') return settingsPanelHTML();
  if (ui === 'confirmLeave') {
    return `${NAME_TAG}<h2>🚪 Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You’re the host, so the game ends for everyone.' : 'The game goes on without you. You can come back with the room code.'}</p>
      <div class="row"><button class="btn gray" data-a="back">↩️ Stay</button><button class="btn" data-a="leave">🚪 Leave</button></div>`;
  }
  if (ui === 'paused' && pausedWatch) {
    return `${NAME_TAG}<h2>⏸️ Paused!</h2><p>The players saved the game to finish another time.</p>
      <div class="row"><a class="btn green" href="../">🏠 Home page</a><button class="btn gray" data-a="toMenu">☰ Menu</button></div>`;
  }
  if (ui === 'paused') {
    return `${NAME_TAG}<h2>⏸️ Paused!</h2><p>The game is saved. To finish it, tap <b>▶️ Resume</b> in <b>⏸️ Paused games</b> at the top of the home page${pausedGuests ? ' (people without an account can join with the room code once it’s open again)' : ''}.</p>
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
function resultRows(results) {
  return results.filter((r) => !r.gone || r.ms != null).map((r) => {
    const p = S.players[r.seat], what = r.ms != null ? `🏁 ${fmtTime(r.ms)}` : r.away ? '💤 lost connection' : '❌ didn’t solve it';
    const place = r.ms != null ? placeIcon(results.filter((x) => x.ms != null && x.ms < r.ms).length + 1) : '🎁';
    return `<div class="res${r.first ? ' win' : ''}"><span class="pl">${place}</span><span class="av">${avatarHTML(p.userId, p.emoji || '🙂')}</span><span class="nm">${esc(nameOf(r.seat))}<small>${what}${r.picks ? ` · 🔤 ${esc(r.picks)}` : ''}</small></span><span class="bn">${r.pts ? `+${r.pts}` : '0'} ⭐</span></div>`;
  }).join('');
}
const answerHTML = () => { const p = puzzle(); return p?.text ? `<p class="q"><small>${esc(catName(p.cat))}</small>${esc(p.text)}</p>` : ''; };
function standingsRows() {
  return R.standings(S).map((x) => {
    const p = S.players[x.seat];
    return `<div class="res${x.place === 1 ? ' win' : ''}"><span class="pl">${placeIcon(x.place)}</span><span class="av">${avatarHTML(p.userId, p.emoji || '🙂')}</span>
      <span class="nm">${esc(nameOf(x.seat))}<small>${p.firsts ? `🥇 first ${p.firsts}×` : ''}${p.firsts && p.solved ? ' · ' : ''}${p.solved ? `🏁 solved ${p.solved}` : ''}</small></span><span class="bn">${p.pts} ⭐</span></div>`;
  }).join('');
}
const whyEnded = (last) => (last?.why === 'host' ? '<p class="soft14">⏹️ The host ended this round early.</p>' : last && last.results.every((r) => r.ms == null) ? '<p>Nobody got this one!</p>' : '');
function resultsHTML() {
  const last = S.last; if (!last) return '';
  return `${NAME_TAG}<h2>🏁 Round ${last.round} of ${S.cfg.rounds}</h2>${answerHTML()}${whyEnded(last)}
    <div class="results">${resultRows(last.results)}</div>
    ${last.round > 1 ? `<h3>⭐ Stars so far</h3><div class="results">${standingsRows()}</div>` : ''}
    <div class="row">${isHost() ? `<button class="btn huge green" data-a="next">▶️ Next round (${S.round + 1} of ${S.cfg.rounds})</button>` : '<p class="soft">⏳ Waiting for the host to start the next round…</p>'}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the board</button></div>`;
}
function overHTML() {
  const w = S.winners, me = mySeat(), title = !w.length ? '🤝 Nobody got one this time!' : w.length > 1 ? `🤝 ${esc(w.map(nameOf).join(' & '))} tie!` : w[0] === me ? '🏆 You win!' : `🏆 ${esc(nameOf(w[0]))} wins!`;
  return `${NAME_TAG}<h2>${title}</h2>${answerHTML()}
    ${S.last ? `<h3>Last round</h3>${whyEnded(S.last)}<div class="results">${resultRows(S.last.results)}</div>` : ''}
    <h3>⭐ Final stars</h3><div class="results">${standingsRows()}</div>
    ${watching() ? '' : friendButton(S.players) + reportNote()}
    ${again.html(esc)}
    <div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button>${isHost() ? '<button class="btn gray" data-a="again">⚙️ Change settings</button>' : ''}</div>
    <div class="row"><button class="btn small gray" data-a="peek">👀 See the board</button></div>`;
}
const swSound = () => `<button class="btn white" data-a="sound">${settings.sound ? '🔊 Sound on' : '🔇 Sound off'}</button>`;
const settingsPanelHTML = () => `${NAME_TAG}<h2>⚙️ Settings</h2><div class="menugrid">${swSound()}<button class="btn green" data-a="back">✔ Done</button></div>`;
function gameMenuHTML() {
  const inGame = S && S.phase !== 'over';
  return `${NAME_TAG}<h2>☰ Menu</h2>
    <div class="menugrid">
      <button class="btn green" data-a="back">▶️ Back to the game</button>
      <button class="btn blue" data-a="help">❓ How to play</button>
      ${inGame && online() && !watching() ? '<button class="btn" data-a="pauseAsk">⏸️ Finish later</button>' : ''}
      ${swSound()}
      <button class="btn gray" data-a="askLeave">🚪 Leave the ${S ? 'game' : 'room'}</button>
    </div>`;
}
function helpHTML() {
  const r = (e, t) => `<div class="rule"><span class="ico">${e}</span><span>${t}</span></div>`;
  return `${NAME_TAG}<h2>❓ How to play</h2><div class="helpgrid">
    ${r('🗂️', 'Players take turns picking <b>1 of 3 categories</b>. Everyone gets the <b>same hidden phrase</b>.')}
    ${r('🔤', 'Every <b>R, S, T, L, N</b> and <b>E</b> shows. Pick your own <b>3 consonants</b> and <b>1 vowel</b>, then tap Ready. You have <b>30 seconds</b>, or the rest get picked for you.')}
    ${r('⌨️', 'After 3-2-1, your letters show and the clock starts. Type the missing letters, or the whole answer.')}
    ${r('🔁', 'Wrong? Keep trying until time runs out. Tap a space to change its letter.')}
    ${r('⭐', 'First to solve it gets <b>3 stars</b>, second <b>2</b>, and everyone else who solves it <b>1</b>.')}
    ${r('🏆', 'After the last round, the <b>most stars</b> wins. A tie goes to whoever came first more often.')}
  </div><div class="row"><button class="btn huge green" data-a="back">👍 Got it!</button></div>`;
}

/* the start screen */
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
    <span>Playing as <b>${esc(account.user.name)}</b></span><button class="btn small gray" data-a="avatar">🎨 Avatar</button><button class="btn small gray" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in</button><span class="soft14">Same name and PIN in every James Games game.</span></div>';
  return `<p style="margin:0 0 8px;font-weight:800">🔑 Sign in with your James Games account</p>
    <div class="row" style="flex-wrap:nowrap"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name" autocomplete="username"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN" autocomplete="current-password"></div>
    <div class="row" style="margin-top:8px"><button class="btn small gray" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn small blue" data-a="signIn" data-v="1">New account</button></div>`;
}
function menuHTML() {
  return `<div class="row" style="justify-content:flex-start;margin:0 0 4px"><a class="btn blue" href="../bonus-round/">⬅️ 🎁 Bonus Round</a></div>
    <div class="hero"><p class="title">Bonus Round Race</p><p>Same puzzle, your own letters. Solve it first! 🏁</p></div>
    <div class="card">${accountHTML()}
      ${account.user ? '' : `<div class="prow"><span style="font-weight:800">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
      <div style="margin-top:10px"><button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to 8 players, each on their own device</small></button></div>
    ${pickCodeButton()}
      <p style="margin:14px 0 4px;font-weight:800">…or join someone’s room:</p>
      <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
        <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
      <p class="soft14" style="margin:4px 0 0">👀 Watch: see the game without playing.</p>
      ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    </div>
    <div class="menugrid">
      <button class="btn green" data-a="help">❓ How to play</button>
      <button class="btn white" data-a="settings">⚙️ Settings</button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round against a pretend player</small></button>
      <a class="btn gray" href="../">🏠 All games</a>
    </div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;
const ROWS = [['diff', '🎁 Puzzles', DIFF_NAMES], ['rounds', '🔁 How many', { 3: '3', 5: '5', 7: '7' }], ['clock', '⏱️ Time to solve', CLOCK_NAMES], ['pick', '🗂️ Time to pick a category', PICK_NAMES]];
function settingsHTML(c, edit) {
  if (!edit) return `<div class="settings">${settingsList(ROWS.map(([k, label, names]) => ({ label, value: names[c[k]], text: CFG_HELP[k] })))}</div>`;
  return `<div class="settings">${ROWS.map(([k, label, names]) => `<div class="step"><span>${tip(label, CFG_HELP[k])}</span>${seg(R.CHOICES[k].map((v) => [v, names[v]]), c[k], `cfg-${k}`)}</div>`).join('')}
    <p class="soft14">During the game, you can ⏭️ go on without waiting, and 👥 take out someone who is stuck. Friends can join with the code even after you start.</p></div>`;
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess):
// a round is picking a category and letters, the count, solving, and looking at the scores.
function lengthGuess(cfg, players) {
  const c = R.cleanCfg(cfg), m = (8 + 22 + 5 + c.clock * .85 + 14 + players) / 60;
  return { minutes: c.rounds * m, players, key: `diff=${c.diff}|rounds=${c.rounds}|clock=${c.clock}|pick=${c.pick}`, how: `${c.rounds} rounds of a bit over a minute each with ${players} players: pick a category, pick letters, then ${c.clock} seconds to solve.` };
}
function lobbyHTML() {
  const Lb = NET.lobby, host = isHost();
  wantAvatars(Lb.map((x) => x.userId));
  const people = Lb.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2 style="text-align:center">🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p style="text-align:center">Others open <b>James Games → Bonus Round → 🏁 Start a room</b> and type this code, or open the link.</p>
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${watchLobbyHTML()}
    ${NET.media ? `<div class="row" style="justify-content:center"><button class="btn small ${NET.media.mic ? 'green' : 'gray'}" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn small ${NET.media.cam ? 'green' : 'gray'}" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('bonus-round-race', lengthGuess(NET.cfg, Math.max(2, Lb.length)))}
    ${settingsHTML(NET.cfg, host)}
    ${host ? `<div class="row" style="justify-content:center"><button class="btn huge green" data-a="startOnline" ${Lb.length >= 2 ? '' : 'disabled'}>🏁 Start the game!</button></div>${Lb.length < 2 ? '<p class="soft" style="text-align:center">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft" style="text-align:center">⏳ Waiting for the host to start…</p>'}
    <div class="row" style="justify-content:center"><button class="btn small gray" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── buttons ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'cat': if (active() && S.picker === mySeat()) { ping(660, .15); send({ t: 'cat', i: n }); } return;
    case 'ready': ready(); return;
    case 'goOn': send({ t: 'goOn', step: v }); return;
    case 'next': send({ t: 'next' }); return;
    case 'again': send({ t: 'again' }); return;
    case 'peek': ui = 'peek'; render(); return;
    case 'unpeek': ui = null; render(); return;
    case 'help': if (ui !== 'help') uiBack = ui; ui = 'help'; render(); return;
    case 'settings': uiBack = ui; ui = 'settings'; render(); return;
    case 'back': ui = uiBack && uiBack !== 'help' ? uiBack : (S || NET.lobby ? null : 'menu'); uiBack = null; render(); return;
    case 'sound': settings.sound = !settings.sound; saveSettings(); render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Bonus Round Race', text: `Can you solve it before me? Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch { /* cancelled */ }
      return;
    }
    case 'cfg-diff': case 'cfg-rounds': case 'cfg-clock': case 'cfg-pick': {
      if (!isHost() || !NET.lobby) return; const k = a.slice(4), val = k === 'diff' ? v : n; if (!R.CHOICES[k].includes(val)) return;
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

// Start: re-open a room after the host reloads, open a paused game, join a room from a link, or show the start screen.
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
window.__br = { get S() { return S; }, get L() { return L; }, get ui() { return ui; }, NET, act, puzzle, type, pick };   // for tests
