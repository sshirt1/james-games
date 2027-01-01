// Letter Lists screens, controls, computer players, online play and stats.
// The rules live in engine.js (window.LetterListsEngine), the categories in words.js (window.LL_CATS).
// Ways to play:
//  - against computers on this device (the game runs here, and is saved so it can be picked up later);
//  - online with a room code: the host's browser runs the game and everyone else connects to it over
//    PeerJS (like Mind Match and Yaniv). Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
// Host tools: the 👥 players panel and the countdown pill (shared by the online games).
import { HostTools } from '../pinochle/js/hosttools.js';

import { usageGame, lastWay } from '../pinochle/js/usage.js';
// 🎓 Practice round with a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no list, and nobody's list until time's up).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { Duels } from './duel.js';
const NAME_TAG = gameNameTag('📝 Letter Lists');   // shown at the top of what ☰ opens and of the waiting room
const E = window.LetterListsEngine;
const PACKS = window.LL_PACKS;
const LOCAL_KEY = 'letterLists.local.v1', ONLINE_KEY = 'letterLists.online.v1', CFG_KEY = 'letterLists.setup', BOTS_KEY = 'letterLists.bots';
const EASY_KEY = 'letterLists.easy', CUSTOM_KEY = 'letterLists.customCats';
const DONE_KEY = 'letterLists.reported', PENDING_KEY = 'letterLists.pendingReports', NAME_KEY = 'letterLists.name', TOKEN_KEY = 'letterLists.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 8;
const BOT_NAMES = ['Robo', 'Bolt', 'Pixel', 'Gizmo', 'Sparky', 'Chip', 'Zippy'];
const LEVELS = [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard']];
const ROUNDS = [3, 5, 8, 10];
const TARGETS = [10, 20, 30, 50];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
// Online host time limits, so nobody gets stuck: checking the answers, and the scores before the next round.
const CHECK_TIMES = [[60, '1 min'], [120, '2 min'], [180, '3 min'], [0, '∞ None']];
const NEXT_TIMES = [[0, '👆 Host taps'], [15, '15 s'], [30, '30 s'], [60, '1 min']];
const DEFAULT_CFG = { mode: 'classic', count: 6, time: 120, allLetters: false, packs: ['easy'], cancel: true, bonus: false, endType: 'rounds', endValue: 5, checkTime: 120, nextTime: 30 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
for (const [k, opts] of [['checkTime', CHECK_TIMES], ['nextTime', NEXT_TIMES]]) if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = DEFAULT_CFG[k];
cfg.packs = E.levelPacks(E.levelOf(cfg.packs), E.cleanPacks(cfg.packs).includes('custom'));   // no Holidays pack (Jan 1, 2027); always a level, Ours beside it
let bots = loadJSON(BOTS_KEY) || [{ level: 'medium' }, { level: 'easy' }];
let easyOn = localStorage.getItem(EASY_KEY) === '1';
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false, newCat: '' };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// 📬 team challenges with a friend (duel.js): their box on the start screen, and their own screens over the game
const duels = new Duels({
  me: () => account.user?.id || null, myName: () => myName(), render: () => render(),
  signIn: () => { ui = 'menu'; form.showSignIn = true; form.signName = form.signName || form.name; render(); document.querySelector('#modal [data-f=signName]')?.scrollIntoView({ block: 'center' }); },
  inMenu: () => !!document.getElementById('duels'),
});
let S = null;          // the game (on a joined device: the host's copy, with other lists hidden while writing)
let mine = [];         // my answers this round
let mineKey = '';      // which game and round `mine` belongs to
let sheet = null;       // the answer being looked at closely while checking: { p, c }
let ui = 'menu';       // screen on top: 'menu' | 'setup' | 'custom' | 'stats' | 'help' | 'confirmLeave' | 'confirmNew' | null
let uiBack = null;
let statsView = null;

// mode: 'offline' (on this device: a game against computers, or the menu), 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
const online = () => NET.mode !== 'offline';
const runsGame = () => NET.mode !== 'client';   // this device runs the rules
const isHost = () => NET.mode === 'host';
const isLocal = () => NET.mode === 'offline' && !!S;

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
foldPlayers('letter-lists');   // 👥 the players strip folds into one button on small screens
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
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these (host first)
    const picked = modePicked; modePicked = true;  // same settings: don't re-pick the mode for the new number of players
    lastReport = ''; backToLobby(); startOnline();
    modePicked = picked;
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const c = { ...NET.cfg };
    delete c.customCount;
    if (S?.cfg) Object.assign(c, S.cfg);
    if (S?.timers) Object.assign(c, { checkTime: S.timers.check || 0, nextTime: S.timers.next || 0 });
    return hostGame(null, { code, cfg: c, custom: S?.custom || [] });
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
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out && !(p.kind === 'bot') })).filter((p) => p.seat !== NET.seat),
  clocks: ['deadline', 'endsAt', 'goAt', 'drawStart', 'endedAt'],
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});
// The categories made by the host before a 🔁 handover (null = this device's own "Our categories").
let hostCustom = null;
const roomCustom = () => hostCustom || customList;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* */ } }

/* ───────── who's who ───────── */
const mySeat = () => (S ? (isLocal() ? 0 : (S.players[NET.seat] ? NET.seat : null)) : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : p.kind === 'bot' ? '🤖' : avatarHTML(p.userId, '🙂'));
const catLabel = (c) => `${c.emoji} ${esc(c.name)}`;

/* ───────── clocks ───────── */
// The host's clock times (goAt, endsAt) in this device's clock.
const goAt = () => (S ? S.goAt + NET.skew : 0);
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => (S?.paused != null ? S.paused.left : endsAt() - Date.now());
const rolling = () => !!(S && S.phase === 'write' && (S.paused != null ? S.paused.go > 0 : Date.now() < goAt()));
const canWrite = () => !!(S && S.phase === 'write' && mySeat() != null && !rolling() && timeLeft() > 0 && S.paused == null);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* ───────── saving ───────── */
function save() {
  if (practice) return;   // 🎓 a practice round is never saved
  try {
    if (isLocal()) localStorage.setItem(LOCAL_KEY, JSON.stringify({ S, mine, mineKey }));
    else if (isHost() && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full */ }
}
const savedLocal = () => { const x = loadJSON(LOCAL_KEY); return x && x.S && x.S.phase !== 'over' ? x : null; };

/* ───────── the game loop (on the device that runs the game) ───────── */
function pump() {
  checkAllBack();
  if (isHost() && NET.lobby) autoMode(NET.cfg, NET.lobby.length);
  if (isHost() && S) { armTimer(); until = S.deadline || 0; }
  if (runsGame() && S && S.phase === 'write' && mySeat() != null && mineKey === roundKey()) E.setAnswers(S, mySeat(), mine);
  recordTeam(); save(); broadcast(); syncMine(); render(); sounds(); maybeReport();
}
let pumpTimer = 0;
function pumpSoon() { clearTimeout(pumpTimer); pumpTimer = setTimeout(pump, 350); }

// Time's up (or everyone is done): the computers finish their lists, and the answers are checked.
function finishWriting() {
  if (!S || S.phase !== 'write') return;
  if (mySeat() != null && mineKey === roundKey()) E.setAnswers(S, mySeat(), mine);
  E.botTick(S, S.endsAt);
  E.judge(S, awaySeats());
  pump();
}

let voteTimer = 0, timerKey = '';
let until = 0;   // this device's clock time when the checking (or the scores on show) runs out; 0 = no clock
// A new step starts its clock: the host's time for checking the answers, or for looking at the scores.
function armTimer() {
  const key = `${S.id}:${S.round}:${S.phase}`;
  if (key === timerKey) return;
  timerKey = key;
  const secs = !S.timers ? 0 : S.phase === 'vote' ? S.timers.check : S.phase === 'reveal' ? S.timers.next : 0;
  S.deadline = secs ? Date.now() + secs * 1000 : 0;
}
function hostTimeUp() {
  if (!isHost() || !S || !S.deadline || Date.now() < S.deadline) return;
  S.deadline = 0;
  if (S.phase === 'vote') { E.finishVotes(S); pump(); }
  else if (S.phase === 'reveal') { if (!E.next(S)) pump(); }
}
function tick() {
  if (practice) coach.show(practiceTip());   // 🎓 the tip follows the clock
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  hostTimeUp();
  if (!S || !runsGame() || S.paused != null) return;
  const now = Date.now();
  if (S.phase === 'write') {
    if (E.botTick(S, now)) { save(); broadcast(); renderPlayers(); }
    const grace = isHost() ? 1500 : 0; // let the last answers from other devices arrive
    const humansDone = now >= S.goAt && E.allDone(S, awaySeats()) && S.players.some((p, k) => p.kind === 'human' && S.done[k]);
    if (now >= S.endsAt + grace || humansDone) finishWriting();
  } else if (S.phase === 'vote' && E.checkDone(S, awaySeats()) && !voteTimer) {
    // everyone has tapped ✅ Done checking
    voteTimer = setTimeout(() => { voteTimer = 0; if (S && S.phase === 'vote' && E.checkDone(S, awaySeats())) { E.finishVotes(S); pump(); } }, 600);
  }
}
setInterval(tick, 250);

// A request from a player (or this device's own player). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'ans':
      if (S.phase !== 'write') return null; // too late: ignore quietly
      E.setAnswers(S, seat, Array.isArray(msg.a) ? msg.a : []); pumpSoon(); return null;
    case 'done':
      if (S.phase !== 'write') return null;
      if (Array.isArray(msg.a)) E.setAnswers(S, seat, msg.a);
      E.setDone(S, seat, !!msg.on); pump(); return null;
    case 'vote': {
      const err = E.vote(S, seat, msg.p | 0, msg.c | 0, msg.v == null ? null : !!msg.v);
      if (!err) pump();
      return err;
    }
    case 'flip': {
      if (seat !== HS()) return 'Only the host can change an answer.';
      const err = E.flip(S, msg.p | 0, msg.c | 0);
      if (!err) pump();
      return err;
    }
    case 'endVotes': if (seat !== HS()) return 'Only the host can stop the voting.'; E.finishVotes(S); pump(); return null;
    case 'checked': E.setChecked(S, seat, !!msg.on); pump(); return null;
    case 'same': {
      const err = E.setSame(S, seat, msg.c | 0, msg.p | 0, msg.q | 0, !!msg.on);
      if (!err) pump();
      return err;
    }
    case 'endNow': if (seat !== HS()) return 'Only the host can stop the timer.'; finishWriting(); return null;
    case 'more':
      if (seat !== HS()) return 'Only the host can do that.';
      if (S.phase === 'write' && S.paused == null && Date.now() >= S.goAt) { S.endsAt = Math.max(S.endsAt, Date.now()) + 30000; S.cfg.time += 30; pump(); }
      else if (S.deadline) { S.deadline += (S.phase === 'vote' ? 30 : 15) * 1000; pump(); }
      return null;
    case 'hold':
      if (seat !== HS()) return 'Only the host can do that.';
      S.deadline = 0; pump(); return null;
    case 'next': {
      if (seat !== HS()) return 'Only the host can start the next round.';
      const err = E.next(S);
      if (!err) pump();
      return err;
    }
  }
  return 'Unknown move.';
}
/* ───────── ⏸️ finish later (online) ───────── */
// Anyone can ask to stop and finish later (☰ → ⏸️ Finish later). When everyone here says OK, the host saves the game
// in Supabase and it shows in ⏸️ Paused games at the top of the home page. If someone says no, the one who asked can
// keep playing or leave (then the game goes on without them). Whoever taps ▶️ Resume becomes the host (HS()), and the
// game waits, with its clock stopped, until everyone is back or the host taps ▶️ Play now.
const HS = () => { const x = typeof V !== 'undefined' && V && !isHost() ? V : S; return x?.online?.hostSeat ?? x?.hostSeat ?? 0; };
const PV = () => (isHost() ? S : S);
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => S.players[k].kind !== 'bot' && !S.players[k].away && !S.players[k].out);
let pausedGuests = false, pauseNoSeen = 0;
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
  state.pausedAt = Date.now();
  const people = S.players.map((p) => ({ userId: p.kind === 'bot' ? null : p.userId || null, name: p.name }));
  try {
    await savePaused({ game: 'letter-lists', label: '📝 Letter Lists', state, players: people, summary: S.round ? `Round ${S.round}` : null });
    if (S.resumeId) donePaused(S.resumeId);   // it was already a resumed game: the new save takes its place
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => p.kind !== 'bot' && !p.out && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);   // let the others see "Paused!" before the room closes
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
// The game is saved: close the room on this device and show where to find it.
function closePaused() {
  if (!PV()?.pause?.saved) return;
  pausedGuests = !!PV().pause.guests;
  if (isHost()) localStorage.removeItem(ONLINE_KEY);
  clearTimeout(retryTimer);
  leaveOnline(true);
  setURL({});
  S = null; ui = 'paused';
  render();
}
// Open a paused game from the home page's ⏸️ list (?resume=<id>): this device becomes the host.
async function resumeFromList(id) {
  await verify().catch(() => {});
  if (!account.user) { ui = 'online'; NET.msg = 'Sign in with your account to finish a paused game.'; render(); return; }
  NET.busy = true; NET.msg = 'Opening your paused game…'; ui = 'online'; render();
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { NET.busy = false; NET.msg = e.message; render(); return; }
  NET.busy = false;
  if (!row.state) { form.code = row.code; NET.msg = `${row.hostName || 'Someone'} already opened it. Joining…`; joinGame(row.code); return; }
  const st = row.state, k = st.players.findIndex((p) => p.kind !== 'bot' && p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  Object.assign(st.players[k], { token: myToken, out: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id; st.holdFrom = st.pausedAt || Date.now();
  st.wasPaused = true;   // its clock includes the pause, so its length isn't sent for the ⏱ time guess
  delete st.pause; delete st.pausedAt;
  hostGame(st);
}
const awayPerson = (p) => p.kind !== 'bot' && p.away && !p.out;
const holding = () => backup.holding() || (isHost() && !!S?.resumeId && !S.goNow && S.phase !== 'over' && S.players.some(awayPerson));
const holdPeople = () => S.players.filter((p) => p.kind !== 'bot' && !p.out).map((p) => ({ name: p.name, back: !p.away }));
// When everyone is back (or the host taps ▶️ Play now) the clocks start again where they stopped, and when everyone
// is back the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (!isHost() || !S?.resumeId) return;
  const all = !S.players.some(awayPerson) || S.phase === 'over';
  if ((all || S.goNow) && S.holdFrom) {
    const d = Date.now() - S.holdFrom; delete S.holdFrom;
    if (d > 0) for (const f of ['deadline', 'endsAt', 'goAt', 'drawStart', 'endedAt']) if (typeof S[f] === 'number' && S[f] > 0) S[f] += d;
  }
  if (all) { donePaused(S.resumeId); delete S.resumeId; delete S.goNow; }
}

function send(msg) {
  if (NET.mode === 'client') { NET.net.send(msg); return; }
  const err = handle(mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── my answers ───────── */
const roundKey = () => (S ? `${S.id}.${S.round}` : '');
// A new round clears my list; after a reconnect, the host's copy of my list comes back.
function syncMine() {
  if (!S || mySeat() == null) return;
  if (mineKey !== roundKey()) {
    mineKey = roundKey();
    mine = (S.answers?.[mySeat()] || []).slice();
  }
  while (mine.length < S.cats.length) mine.push('');
}
let sendTimer = 0;
function answersChanged() {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendAnswers, 400);
}
function sendAnswers() {
  clearTimeout(sendTimer);
  if (!S || S.phase !== 'write') return;
  if (NET.mode === 'client') NET.net?.send({ t: 'ans', a: mine.slice() });
  else if (mySeat() != null) { E.setAnswers(S, mySeat(), mine); save(); broadcast(); renderPlayers(); }
}
const iAmDone = () => !!(S && mySeat() != null && S.done[mySeat()]);

/* ───────── on this device: against computers ───────── */

/* ───────── 🎓 practice round ─────────
   One round on this device against Bolt, with a coach (pinochle/js/coach.js) saying what to do: the letter B and
   3 easy categories, with plenty of time. Nothing is saved or counted. */
let practice = null;   // { intro }
const coach = new window.JGCoach({ name: '📝 Letter Lists', avoid: '#bar, [data-ans]', onExit: () => endPractice() });
const PINTRO = [
  { title: '📝 Welcome to Letter Lists!', body: '<p>Each round rolls a <b>letter</b> and shows a list of <b>categories</b>, like Animals or Foods.</p><p>Before time runs out, write an answer for each one that <b>starts with the letter</b>.</p>' },
  { title: '⭐ How to score', body: '<p><b>+1</b> for every good answer.</p><p>👯 If two players write the <b>same</b> answer, it doesn’t count for either of them, so try to be different!</p><p>You’re playing against <b>Bolt</b> 🤖. The clock starts when you tap Next.</p>' },
];
function startPractice() {
  const people = [{ name: myName() || 'You', kind: 'human' }, { name: 'Bolt', kind: 'bot', level: 'easy' }];
  S = E.newGame({ players: people, cfg: { ...DEFAULT_CFG, mode: 'classic', count: 6, time: 120, packs: ['easy'], cancel: true, bonus: false, endType: 'rounds', endValue: 1 } });
  S.local = true;
  E.startRound(S);
  const want = ['animals', 'foods', 'toys'], all = E.pool(['easy'], []);
  S.letter = 'B';
  S.cats = want.map((id) => all.find((c) => c.id === id)).filter(Boolean);
  S.cfg.count = S.cats.length;
  S.answers = S.players.map(() => S.cats.map(() => ''));
  S.plan = [[], [{ i: 0, text: 'Bear', at: 8000 }, { i: 1, text: 'Banana', at: 16000 }]];   // Bolt fills 2 of 3
  S.paused = { left: 120000, go: 1500 };   // the clock waits for the tips
  practice = { intro: 0 };
  mine = ['', '', '']; mineKey = ''; ui = null;
  pump();
}
function endPractice(then = 'menu') {
  if (!practice) return;
  practice = null; coach.close();
  S = null; mine = []; mineKey = ''; ui = then;
  render();
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; if (practice.intro >= PINTRO.length) resumeClock(); else render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (ui) return { title: '⏸️ Paused', body: '<p>The clock is stopped. Tap <b>▶️ Back to the game</b> to keep practicing.</p>' };
  if (S.phase === 'write') {
    if (S.paused != null) return { title: '⏸️ Paused', point: '[data-a="resume"]', body: '<p>Tap <b>▶️ Keep playing</b> to start the clock again.</p>' };
    if (rolling()) return { title: '🎲 Rolling the letter…', body: '<p>Here it comes!</p>' };
    if (S.done[0]) return { title: '⏳ Waiting for Bolt', body: '<p>When everyone is done, or the time runs out, it’s time to check the answers.</p>' };
    const empty = S.cats.findIndex((_, k) => !E.norm(mine[k] || ''));
    if (empty >= 0) {
      const ex = { animals: 'Bear? Bee? Buffalo?', foods: 'Bread? Burger?', toys: 'Ball? Blocks?' }[S.cats[empty].id] || '';
      return { title: `🅱️ ${S.cats[empty].emoji || ''} ${S.cats[empty].name}`, point: `[data-ans="${empty}"]`,
        body: `<p>The letter is <b>B</b>! Type an answer for <b>${esc(S.cats[empty].name)}</b> that starts with <b>B</b>. ${empty === 0 ? `Like ${ex}` : ''}</p>${empty === 0 ? '<p>💡 Bolt might pick the same one, and then it won’t count. Try something different!</p>' : ''}` };
    }
    return { title: '✅ All filled in!', point: '[data-a="done"]', body: '<p>Tap <b>✅ Done</b> so nobody has to wait for the clock.</p>' };
  }
  if (S.phase === 'vote') {
    return { title: '🔍 Check the answers', point: '[data-a="checked"]', body: '<p>Everyone looks over the answers. If the game doesn’t know a word, tap 👍 or 👎 to vote on it. Tap an answer to see it closely.</p><p>When it all looks right, tap <b>✅ Done checking</b>.</p>' };
  }
  const me = S.scores[0];
  return {
    title: '🎉 That’s Letter Lists!', where: 'top',
    body: `<p>You got <b>${me}</b> point${me === 1 ? '' : 's'}! Any answer you and Bolt both wrote gets crossed out.</p><p>A real game has 6 to 12 categories and more rounds. In 👯 <b>Match</b> mode it’s the other way around: you score for writing the <b>same</b> answers!</p>`,
    buttons: [['🤖 Play for real', () => endPractice('setup')], ['🔁 Practice again', () => startPractice()]],
  };
}

function startLocal() {
  const people = [{ name: myName() || 'You', kind: 'human' }, ...bots.map((b, i) => ({ name: BOT_NAMES[i], kind: 'bot', level: b.level }))];
  const c = { ...cfg };
  try { S = E.newGame({ players: people, cfg: c, custom: customList }); } catch (e) { toast(e.message); return; }
  S.players[0].userId = account.user?.id || null;
  S.local = true;
  E.startRound(S);
  mineKey = ''; lastReport = ''; ui = null;
  saveCfg(c);
  pump();
}
function resumeLocal() {
  const x = savedLocal(); if (!x) return;
  S = x.S; mine = x.mine || []; mineKey = x.mineKey || '';
  // Picking up a game in the middle of writing: it waits, paused, until you're ready.
  if (S.phase === 'write' && S.paused == null) pauseLocal(true);
  ui = null; pump();
}
// ☰ during a game on this device stops the clock.
function pauseLocal(force) {
  if (!isLocal() || S.phase !== 'write' || S.paused != null) return;
  const now = Date.now();
  S.paused = { left: Math.max(force ? 15000 : 0, S.endsAt - now), go: Math.max(0, S.goAt - now) };
  save();
}
function resumeClock() {
  if (!S || S.paused == null) return;
  const now = Date.now(), p = S.paused;
  const total = S.cfg.time * 1000;
  S.goAt = p.go > 0 ? now + p.go : now - (total - p.left);
  S.endsAt = p.go > 0 ? S.goAt + total : now + p.left;
  delete S.paused;
  lastTick = -1;
  pump();
}
function endLocal() { localStorage.removeItem(LOCAL_KEY); S = null; mine = []; mineKey = ''; ui = 'menu'; render(); }

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, cfg, custom }: the host left, so this device opens the same room again (🔁 rematch.js).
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
    hostCustom = takeOver?.custom?.length ? takeOver.custom.slice() : null;
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, peerId: null });
      });
    } else {
      NET.cfg = { ...(takeOver?.cfg || cfg) }; modePicked = !!takeOver?.cfg;   // a handed-over room keeps the last game's mode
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
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.kind !== 'bot' && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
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

// The host takes someone out: the game stops waiting for them. They come back by joining with the code.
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
  return S.players.map((p, k) => [p, k]).filter(([p, k]) => k > 0 && p.kind === 'human').map(([p, k]) => ({
    seat: k, name: p.name, avatar: pAvatar(p), canKick: !p.out,
    status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
      : S.phase === 'write' ? (S.done[k] ? '✅ done writing' : '✏️ still writing')
      : S.phase === 'vote' ? (S.checked?.[k] ? '✅ done checking' : '🔍 still checking') : '🙂 here',
  }));
}
function kick(k) {
  if (!isHost() || k <= 0) return;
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
  const on = S && (S.phase === 'vote' || S.phase === 'reveal') && until;
  tools.clock(on ? until : 0, S?.phase === 'vote' ? 'Checking' : 'Next round in', true);
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name, kind: 'human' })), cfg: c, custom: roomCustom() }); } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code };
  S.timers = { check: c.checkTime || 0, next: c.nextTime || 0, write: c.time }; timerKey = '';   // write: the writing time it started with (➕ adds to S.cfg.time), for the ⏱ guess
  E.startRound(S);
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null; lastReport = '';
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, no computer plans, and nobody else's list until time's up.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  delete v.plan; delete v.seed;
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : 0;
  delete v.deadline;
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'write') {
    v.filledCount = S.answers.map((_, k) => E.filled(S, k));
    v.answers = v.answers.map((a, k) => (k === seat ? a : a.map(() => '')));
  }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: seat -1 is nobody's, so while people are writing every list is blank (only how many
// each has filled in); they all show once time's up, the same as for the players.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: { ...NET.cfg, customCount: customList.length }, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg, customCount: roomCustom().length }, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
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
    if (isLocal()) { save(); S = null; } // a game against computers stays saved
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
    case 'state':
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S; if (S.pause?.saved) setTimeout(closePaused, 1200);
      until = S.timeLeft ? Date.now() + S.timeLeft : 0;
      if (msg.now) NET.skew = Date.now() - msg.now;
      syncMine(); render(); sounds(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; render(); }
      break;
  }
}

// The online end screen's 🔁 Play again box, Leave, and (host) ⚙️ Change settings.
const againButtons = () => again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
  : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');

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
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; mine = []; mineKey = ''; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Yaniv and Mind Match) ───────── */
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
  watchMedia(m);   // 👀 watchers' sound and pictures
}
const mediaTags = (x) => (x?.mic ? ' 🎤' : '') + (x?.cam ? ' 📷' : '');

function setURL(params) {
  const u = new URL(location.href);
  const keep = ['peerHost', 'peerPort', 'peerPath', 'peerSecure'].filter((k) => u.searchParams.has(k)).map((k) => [k, u.searchParams.get(k)]);
  u.search = '';
  for (const [k, v] of [...Object.entries(params), ...keep]) u.searchParams.set(k, v);   // a local test server stays in the address
  history.replaceState(null, '', u);
}
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

/* ───────── our own categories (saved with the account, or on this device) ───────── */
let customList = loadJSON(CUSTOM_KEY) || [];
let customWhere = 'device'; // 'device' | 'account'
let customMsg = '';
async function loadCustom() {
  customList = loadJSON(CUSTOM_KEY) || [];
  customWhere = 'device';
  if (!account.user || !sb) return;
  try {
    const local = customList.slice();
    let list = await rpc('letter_lists_my_categories', {});
    // Categories made on this device before signing in move to the account.
    for (const nm of local) if (!list.some((x) => x.toLowerCase() === nm.toLowerCase())) list = await rpc('letter_lists_add_category', { p_name: nm });
    customList = list; customWhere = 'account'; customMsg = '';
    localStorage.removeItem(CUSTOM_KEY);
  } catch (e) { customMsg = statsError(e).replace('Stats aren’t', 'Saving to your account isn’t'); }
}
function saveCustomLocal() { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(customList)); } catch (e) { /* */ } }
async function addCustom() {
  const nm = form.newCat.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (nm.length < 2) { toast('Type a category first, like “Things Grandma says”.'); return; }
  if (customList.some((x) => x.toLowerCase() === nm.toLowerCase())) { toast('You already have that one.'); return; }
  if (customWhere === 'account') {
    try { customList = await rpc('letter_lists_add_category', { p_name: nm }); } catch (e) { toast(statsError(e)); return; }
  } else { customList.push(nm); saveCustomLocal(); }
  form.newCat = ''; render();
  setTimeout(() => document.querySelector('[data-f="newCat"]')?.focus(), 30);
}
async function removeCustom(nm) {
  if (customWhere === 'account') {
    try { customList = await rpc('letter_lists_remove_category', { p_name: nm }); } catch (e) { toast(statsError(e)); return; }
  } else { customList = customList.filter((x) => x !== nm); saveCustomLocal(); }
  render();
}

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
  if (S.phase === 'vote') beep([392, 330], 0.3);
  else if (S.phase === 'reveal' || S.phase === 'over') beep([523, 659, 784]);
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, online: !S.local, mode: S.cfg.mode, cats: S.cfg.count, seconds: S.cfg.time, rounds: S.round, endType: S.cfg.endType, endValue: S.cfg.endValue,
    cancel: S.cfg.cancel, bonus: S.cfg.bonus, team: !!S.team, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({
      userId: p.kind === 'bot' ? null : p.userId || null, name: p.name, isBot: p.kind === 'bot', level: p.kind === 'bot' ? p.level : null,
      score: S.scores[k], good: p.stats.good, unique: p.stats.unique, bonus: p.stats.bonus, best: p.stats.best, matches: p.stats.matches || 0,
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run letter-lists/supabase/letter_lists.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('letter_lists_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('letter_lists_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('letter_lists_stats', { p: userId }) : null, rpc('letter_lists_leaderboard')]);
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
        <div class="stat"><b>${s.answers}</b><span>✅ good answers</span></div>
        <div class="stat"><b>${s.unique}</b><span>🎯 answers that scored</span></div>
        <div class="stat"><b>${s.matches ?? 0}</b><span>👯 matches with others</span></div>
        <div class="stat"><b>${s.bonus}</b><span>⭐ bonus points</span></div>
        <div class="stat"><b>${s.bestRound}</b><span>🚀 best round</span></div>
        ${s.teamGames ? `<div class="stat"><b>${s.bestTeam}</b><span>🤝 best team score (${s.teamGames} team games)</span></div>` : ''}
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.online ? '🌐' : '🤖'}</td><td>${r.team ? '🤝 team' : placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => (p.bot ? '🤖 ' : '') + esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Answers</th></tr>'
    + ((v.lb || []).map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.answers}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && S?.phase === 'over') logGameLength('letter-lists', S.id, lengthGuess({ ...S.cfg, time: S.timers?.write || S.cfg.time, checkTime: S.timers?.check || 0, nextTime: S.timers?.next || 0 }, S.players.length), S.startedAt, { skip: !!S.wasPaused });
  renderTop();
  renderBar();
  renderPlayers();
  renderList();
  renderModal();
  renderSheet();
  renderMedia();
  renderHostTools();
  if (practice) coach.show(practiceTip()); else coach.close();
}

function renderTop() {
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (S) {
    if (S.phase === 'write') {
      if (S.paused != null) t = '⏸️ Paused';
      else if (rolling()) t = '🎲 Rolling the letter…';
      else if (timeLeft() <= 0) t = '⏰ Time’s up!';
      else if (watching()) t = `👀 Watching: words that start with <b>${S.letter}</b>`;
      else if (iAmDone()) {
        const wait = S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !S.done[k] && !S.players[k].away && k !== mySeat());
        t = wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '✅ Done!';
      } else t = `✍️ Words that start with <b>${S.letter}</b>`;
    } else if (S.phase === 'vote') {
      const wait = S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !S.players[k].away && !S.checked?.[k] && k !== mySeat());
      t = watching() ? '👀 Watching: checking the answers' : S.checked?.[mySeat()] ? (wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '✅ Done!') : '🔍 Check the answers';
    }
    else if (S.phase === 'reveal') t = `⭐ Round ${S.round} scores`;
    else if (S.team) t = `🤝 Team score: ${S.scores[0]}!`;
    else t = `🏆 ${esc(S.winners.map(nameOf).join(' & '))} win${S.winners.length === 1 && S.winners[0] !== mySeat() ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

const modeTxt = (m) => (m === 'match' ? '👯 Match' : '🦄 Regular');
function roundTxt() {
  return modeTxt(S.cfg.mode) + ' · ' + (S.cfg.endType === 'rounds' ? `Round ${S.round} of ${S.cfg.endValue}` : `Round ${S.round} · first to ${S.cfg.endValue}`);
}
function renderBar() {
  if (!S) { $('bar').innerHTML = ''; return; }
  const w = S.phase === 'write';
  const me = mySeat();
  let btns = '';
  if (w && me != null) {
    btns += `<button class="btn ${easyOn ? 'go' : 'gray'} small" data-a="easy" aria-label="Easy mode">👶 Easy${easyOn ? ' ✓' : ''}</button>`;
    if (!rolling() && S.paused == null && timeLeft() > 0) {
      btns += iAmDone() ? '<button class="btn gray" data-a="undone">✏️ Keep writing</button>' : '<button class="btn go" data-a="done">✅ Done</button>';
      if (isHost() && iAmDone()) btns += '<button class="btn gray small" data-a="endNow">⏹️ Stop timer</button>';
      if (isHost()) btns += '<button class="btn gray small" data-a="more">➕ Time</button>';
    }
    if (isLocal() && S.paused != null) btns += '<button class="btn go" data-a="resume">▶️ Keep playing</button>';
  }
  $('bar').innerHTML = `<div class="tile" id="tile">${w && rolling() ? '?' : S.letter}</div>
    <div class="clock" id="clock"><div class="t"><span id="tleft">${w ? fmt(timeLeft()) : '⏰'}</span><small>${roundTxt()}</small></div><div class="tbar"><i id="tbar"></i></div></div>${btns}`;
  barKey = `${S.phase}|${rolling()}|${iAmDone()}|${timeLeft() > 0}|${S.paused != null}`;
  updateClock();
}
// Every quarter second: the clock, the rolling letter, and the ticks near the end.
let barKey = '', wasRolling = false;
function updateClock() {
  if (!S) return;
  const w = S.phase === 'write';
  const key = `${S.phase}|${rolling()}|${iAmDone()}|${timeLeft() > 0}|${S.paused != null}`;
  if (key !== barKey) { renderTop(); renderBar(); renderList(); return; }
  const tile = $('tile'), left = timeLeft(), total = S.cfg.time * 1000;
  if (!tile) return;
  const roll = w && rolling();
  tile.classList.toggle('roll', roll);
  if (roll) tile.textContent = E.EASY_LETTERS[Math.floor(Math.random() * E.EASY_LETTERS.length)];
  else if (tile.textContent !== S.letter) tile.textContent = S.letter;
  if (wasRolling && !roll && w) { tile.classList.remove('pop'); void tile.offsetWidth; tile.classList.add('pop'); beep([523, 784], 0.3); }
  wasRolling = roll;
  if (!w) { $('tbar').style.width = '0%'; return; }
  $('tleft').textContent = roll ? fmt(total) : fmt(left);
  $('tbar').style.width = `${roll ? 100 : Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', !roll && left < 10000);
  // tick for the last 5 seconds, buzz at the end
  const sec = Math.ceil(left / 1000);
  if (!roll && S.paused == null && sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { beep([220, 196], 0.35, 0.1, 0.2); timeUp(); }
    lastTick = sec;
  }
}
// My clock ran out: send my final list.
function timeUp() {
  document.querySelectorAll('[data-ans]').forEach((el) => { el.readOnly = true; el.blur(); });
  sendAnswers();
}

function renderPlayers() {
  if (!S) { $('players').innerHTML = ''; return; }
  wantAvatars(S.players.map((p) => p.userId));
  const me = mySeat();
  const filledN = (k) => (S.filledCount ? S.filledCount[k] : E.filled(S, k));
  $('players').innerHTML = S.players.map((p, k) => {
    let st = '';
    if (p.out) st = '🚫';
    else if (p.away) st = '💤';
    else if (S.phase === 'write') st = (S.done[k] ? '✅ ' : '✏️ ') + `${k === me ? mine.filter((a) => E.norm(a)).length : filledN(k)}/${S.cats.length}`;
    else if (S.phase === 'vote' && p.kind === 'human') st = S.checked?.[k] ? '✅' : '🔍';
    return `<div class="pl ${k === me ? 'me' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${S.scores[k]}</span></div>`;
  }).join('');
}

// The list of categories with my answers. Only redrawn when the round changes, so typing isn't interrupted.
let listKey = '';
function seedFor(i) { let h = 0; for (const ch of `${S.id}|${S.round}|${i}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
function renderList() {
  const box = $('list');
  if (S && S.phase === 'write' && watching()) {   // 👀 a watcher sees the categories, not anyone's list
    const wait = rolling() || S.paused != null, key = `w|${roundKey()}|${wait}`;
    box.classList.toggle('wait', wait);
    if (key === listKey) return;
    listKey = key;
    box.innerHTML = `<p class="soft" style="text-align:center;margin:4px 0 10px">👀 You’re watching. Everyone’s lists show when time’s up.</p>`
      + S.cats.map((c, i) => `<div class="cat"><div class="ch"><span class="num">${i + 1}</span><span>${catLabel(c)}</span></div></div>`).join('');
    return;
  }
  if (!S || mySeat() == null) { box.innerHTML = ''; listKey = ''; return; }
  syncMine();
  const live = canWrite() && !iAmDone();
  const key = `${roundKey()}|${S.phase === 'write'}|${easyOn}|${live}|${rolling()}`;
  box.classList.toggle('wait', rolling() || S.paused != null);
  if (key === listKey) return;
  listKey = key;
  box.innerHTML = S.cats.map((c, i) => {
    const ch = easyOn && live ? E.choices(c, S.letter, seedFor(i)) : [];
    const chips = ch.length ? `<div class="chips">${ch.map((x) => `<button class="chip ${E.norm(mine[i]) === E.norm(x.w) ? 'on' : ''}" data-a="choose" data-v="${i}|${esc(x.w)}">${esc(x.w)}</button>`).join('')}</div>` : '';
    return `<div class="cat"><div class="ch"><span class="num">${i + 1}</span><span>${catLabel(c)}</span></div>
      <input data-ans="${i}" value="${esc(mine[i] || '')}" maxlength="40" placeholder="${S.phase === 'write' && !rolling() ? `${S.letter}…` : ''}" autocomplete="off" autocapitalize="words" enterkeyhint="${i < S.cats.length - 1 ? 'next' : 'done'}" ${live ? '' : 'readonly'}>${chips}</div>`;
  }).join('');
}

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '', wide = false;
  const PS = PV(), hold = isHost() ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'custom') h = customHTML();
  else if (ui === 'setup') h = setupHTML();
  else if (ui === 'confirmLeave') h = `${NAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmNew') h = '<h2>Start a new game?</h2><p>The game you are playing now will end.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="newGame">🆕 New game</button></div>';
  else if (ui === 'confirmEnd') h = '<h2>End this game?</h2><p>It won’t count, and you can’t pick it up again.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="endLocal">🗑️ End it</button></div>';
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (!S && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (S && S.phase === 'write' && S.paused != null) h = `<h2>⏸️ Paused</h2><p>Letter <b>${rolling() ? '?' : S.letter}</b> · ${fmt(S.paused.left)} left</p><div class="row"><button class="btn go" data-a="resume">▶️ Keep playing</button></div>`;
  else if (S && S.phase !== 'write') { h = resultsHTML(); wide = true; }
  const m = $('modal');
  const keepScroll = m.dataset.screen === (wide ? `res${S?.round}${S?.phase}` : ui) ? m.scrollTop : 0;
  // Don't redraw a screen with a text box someone is typing in.
  const focused = document.activeElement;
  if (focused && m.contains(focused) && focused.dataset.f && m.innerHTML.length && ui && ui === m.dataset.screen) {
    const f = focused.dataset.f;
    m.innerHTML = h;
    const box = m.querySelector(`[data-f="${f}"]`);
    if (box) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) { /* */ } }
  } else m.innerHTML = h;
  m.dataset.screen = wide ? `res${S?.round}${S?.phase}` : ui || '';
  m.scrollTop = keepScroll;
  m.classList.toggle('wide', wide);
  $('overlay').classList.toggle('show', !!h);
}

// Checking the answers (phase 'vote') and the round's scores ('reveal', 'over').
// Tap any answer to vote on it, or to say which answers are the same (see sheetHTML).
const GROUP_COLORS = ['#ff922b', '#22b8cf', '#f06595', '#94d82d', '#cc5de8', '#fcc419', '#4dabf7', '#ff6b6b'];
const isBoss = () => isHost() || isLocal();
function statusOf(k, ci) { return S.phase === 'vote' ? E.verdict(S, k, ci) : S.checks[k][ci].status; }
// Match mode's colored "👯2" tag: answers with the same color count as the same answer. Regular never shows it:
// it looked like extra points for matching, when a match there is worth 0 (or nothing extra).
function sameTag(k, ci) {
  if (S.cfg.mode !== 'match') return '';
  const others = E.sameAs(S, ci, k);
  if (!others.length) return '';
  const color = GROUP_COLORS[S.same[ci][k] % GROUP_COLORS.length];
  return `<span class="same" style="background:${color}">👯${others.length + 1}</span>`;
}
function resultsHTML() {
  const me = mySeat(), phase = S.phase, away = awaySeats();
  const voting = phase === 'vote', final = phase === 'over', match = S.cfg.mode === 'match', cancel = !match && !!S.cfg.cancel;
  const L = S.last;
  const pillRoom = online() && until && (voting || phase === 'reveal') ? '<div style="height:44px"></div>' : '';
  const people = S.players.filter((p, k) => p.kind === 'human' && !away.includes(k)).length;
  let h = pillRoom + `<h2>${voting ? '🔍 Check the answers' : final ? '🏆 Game over!' : `⭐ Round ${S.round}`} <span class="tile" style="display:inline-grid;width:52px;height:52px;font-size:36px;border-radius:12px;vertical-align:middle;box-shadow:0 4px 0 var(--golddk)">${S.letter}</span> <span class="modechip">${modeTxt(S.cfg.mode)}</span></h2>`;
  const W = watching();   // 👀 a watcher only looks: no voting, no answer sheet
  if (voting && W) h += '<p>🟨 <b>Yellow</b> ones: the game doesn’t know them, so the players vote. 👍 counts, 👎 doesn’t.</p><p class="soft" style="font-size:16px">👀 You’re watching.</p>';
  else if (voting) {
    h += `<p>🟨 <b>Yellow</b> ones: the game doesn’t know them. ${people === 1 ? 'You decide: 👍 counts, 👎 doesn’t.' : 'Vote! 👍 counts, 👎 doesn’t. A tie counts.'}</p>
      <p class="soft" style="font-size:16px">👆 Tap <b>any</b> ${cancel ? 'other ' : ''}answer to vote on it, ${match ? 'or to say it’s the <b>same</b> as someone else’s (👯 same color = same answer).' : cancel ? 'or to say it’s the <b>same</b> as someone else’s.<br>👯 <b>0</b> = two people wrote it, so it’s 0 points. No need to vote on those.' : 'even one the game knows.'}</p>`;
  } else if (!final && !W && (match || cancel || isBoss())) h += `<p class="soft" style="font-size:15px">👆 ${match || cancel ? `Tap an answer to change which answers are the same.${isBoss() ? ' Host: you can also make an answer count or not.' : ''}` : 'Host: tap an answer to make it count or not.'}</p>`;
  h += '<div class="vcats">';
  S.cats.forEach((c, ci) => {
    h += `<div class="vc"><div class="vh">${ci + 1}. ${catLabel(c)}</div>`;
    S.players.forEach((p, k) => {
      const x = S.checks[k][ci];
      const who = `<span class="who"><span class="av" style="font-size:18px">${pAvatar(p)}</span>${esc(nameOf(k))}</span>`;
      if (x.status === 'empty') { h += `<div class="ans">${who}<span class="w none">—</span></div>`; return; }
      const fixed = x.word && !x.flipped && !E.forms(E.norm(x.text)).includes(E.norm(x.word).replace(/ /g, '')) ? `<small>✨ ${esc(x.word)}</small>` : '';
      const st = statusOf(k, ci);
      let mark = '', cls = '', wcls = '';
      if (E.canceled(S, k, ci)) { mark = '<span class="mark same">👯 0</span>'; wcls = 'out'; }   // someone else wrote it too: 0, nothing to vote on
      else if (voting) {
        const t = E.tally(S, k, ci), v = (S.votes[`${k}.${ci}`] || {})[me];
        const unknown = x.init === 'vote';
        const canVote = me != null && E.voters(S, k, away).includes(me);
        const cnt = t.yes || t.no ? `<span class="cnt">👍${t.yes} 👎${t.no}</span>` : '';
        if (unknown) {
          cls = 'need';
          mark = `<span class="vote">${canVote ? `<button class="${v === 1 ? 'on' : ''}" data-a="vote" data-v="${k}|${ci}|1" aria-label="Counts">👍</button><button class="${v === 0 ? 'on' : ''}" data-a="vote" data-v="${k}|${ci}|0" aria-label="Doesn't count">👎</button>` : ''}${cnt}</span>`;
        } else {
          mark = `${cnt}<span class="mark ${st === 'ok' ? 'good' : 'bad'} ${x.flipped ? 'flip' : ''}">${st === 'ok' ? '✅' : x.why === 'letter' && st === x.init ? `❌ not ${S.letter}` : '❌'}${v === 1 ? ' 👍' : v === 0 ? ' 👎' : ''}</span>`;
        }
        if (st === 'bad') wcls = 'out';
      } else {
        const pts = L.pts[k][ci];
        if (x.status !== 'ok') { mark = `<span class="mark bad ${x.flipped ? 'flip' : ''}">❌${x.why === 'letter' && !x.flipped ? ` not ${S.letter}` : ''}</span>`; wcls = 'out'; }
        else if (match) mark = pts ? `<span class="mark good">+${pts} 👯</span>` : '<span class="mark">0</span>';
        else mark = `<span class="mark good">+${pts}${pts > 1 ? ' ⭐' : ''}</span>`;
      }
      h += `<div class="ans tap ${cls}" data-a="${final || W ? '' : 'ans'}" data-v="${k}|${ci}">${who}<span class="w ${wcls}">${esc(x.text)}${fixed}</span>${sameTag(k, ci)}${mark}</div>`;
    });
    h += '</div>';
  });
  h += '</div>';
  if (voting) {
    const left = E.voteItems(S).filter(({ p, c }) => me != null && E.voters(S, p, away).includes(me) && !(me in (S.votes[`${p}.${c}`] || {}))).length;
    const mineDone = !!S.checked?.[me];
    const waiting = S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !away.includes(k) && !S.checked?.[k]);
    if (W) h += `<p class="soft">⏳ Waiting for ${waiting.map((k) => esc(S.players[k].name)).join(', ') || '…'} to finish checking.</p>`;
    else h += `<p class="soft">${left ? `👆 ${left} yellow answer${left === 1 ? '' : 's'} to vote on.` : '👍 You’ve voted on all the yellow ones.'}${!mineDone || people === 1 ? '' : ` ⏳ Waiting for ${waiting.map((k) => esc(S.players[k].name)).join(', ') || '…'}`}</p>`;
    h += '<div class="row">' + (me == null ? '' : mineDone ? '<button class="btn gray" data-a="checked" data-v="0">✏️ Keep checking</button>' : '<button class="btn go" data-a="checked" data-v="1">✅ Done checking</button>')
      + (isHost() && people > 1 ? '<button class="btn gray small" data-a="endVotes">⏭️ Score it now</button>' : '') + (isHost() && until ? '<button class="btn gray small" data-a="more">➕ Time</button>' : '') + (isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : '') + '</div>';
    return h;
  }
  h += `<p class="soft" style="font-size:15px">${match ? '👯 Match mode: 1 point if someone else has the same answer · no match = 0'
    : `✅ = 1 point${S.cfg.bonus ? ' · ⭐ = bonus for extra words starting with the letter' : ''}${cancel ? ' · 👯 0 = same answer as someone else, so no points' : ' · same answers both score'}`}</p>`;
  // Standings (a 2-player Match game is one team)
  if (S.team) {
    h += `<div class="rank ${final ? 'win' : ''}"><span>🤝 ${S.players.map((p) => `<span class="av">${pAvatar(p)}</span>`).join('')} ${esc(S.players.map((_, k) => nameOf(k)).join(' & '))} <small>+${L.roundPts[0]} this round</small></span><b>${S.scores[0]}</b></div>`;
    if (!W) h += teamBestHTML(final);
    if (final) {
      if (!W) h += friendButton(S.players);   // 👥 ask the other players to be friends
      if (isLocal()) h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="toMenu">☰ Menu</button></div>';
      else h += againButtons();
      return h + (W ? '' : reportNote());
    }
  }
  const pl = E.places(S), order = S.players.map((_, k) => k).sort((a, b) => S.scores[b] - S.scores[a]);
  if (!S.team) h += `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3>` + order.map((k) => `<div class="rank ${final && pl[k] === 1 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(S.players[k])}</span> ${esc(nameOf(k))} <small>+${L.roundPts[k]} this round</small></span><b>${S.scores[k]}</b></div>`).join('');
  if (final) {
    if (!W) h += reportNote();   // 👀 a watcher has no stats
    if (isLocal()) h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="toMenu">☰ Menu</button></div>';
    else h += againButtons();
  } else {
    const last = E.isLastRound(S);
    h += `<p class="soft">${last ? 'That was the last round!' : S.cfg.endType === 'rounds' ? `${S.cfg.endValue - S.round} round${S.cfg.endValue - S.round === 1 ? '' : 's'} left.` : `First to ${S.cfg.endValue} wins.`}</p>`;
    h += isBoss() ? `<div class="row"><button class="btn go" data-a="next">${last ? (S.team ? '🤝 See our score' : '🏆 See who won') : '▶️ Next round'}</button>${isHost() && until ? '<button class="btn gray small" data-a="hold">✋ Wait</button>' : ''}${isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>` : '<p class="soft">⏳ Waiting for the host…</p>';
  }
  return h;
}

// A 2-player Match team's best score, kept on this device for each pair and set of rules.
const TEAM_KEY = 'letterLists.teamBest.v1';
function teamKey() {
  const who = S.players.map((p) => (p.kind === 'bot' ? 'bot:' + p.level : p.userId ? 'u:' + p.userId : 'n:' + String(p.name).trim().toLowerCase())).sort().join('+');
  return `${who}|${S.cfg.count}|${S.cfg.time}|${S.cfg.endType}${S.cfg.endValue}`;
}
const teamBest = () => (loadJSON(TEAM_KEY) || {})[teamKey()] || null;
// When a team game ends, remember it if it beat the pair's best. Each game counts once.
function recordTeam() {
  if (!S?.team || S.phase !== 'over') return;
  const all = loadJSON(TEAM_KEY) || {}, key = teamKey(), rec = all[key];
  if (rec && (rec.id === S.id || (rec.seen || []).includes(S.id))) return;
  const seen = [...(rec?.seen || []), S.id].slice(-30);
  all[key] = !rec || S.scores[0] > rec.score ? { score: S.scores[0], id: S.id, prev: rec ? rec.score : null, seen } : { ...rec, seen };
  try { localStorage.setItem(TEAM_KEY, JSON.stringify(all)); } catch (e) { /* */ }
}
function teamBestHTML(final) {
  const rec = teamBest(), sc = S.scores[0];
  if (!final) return rec ? `<div class="rank"><span>🏆 Your best together</span><b>${rec.score}</b></div>` : '';
  if (rec && rec.id === S.id) return rec.prev == null ? `<h3>🏆 Your first team record: ${sc}! Can you beat it next time?</h3>` : `<h3>🎉 NEW BEST! You beat ${rec.prev} by ${sc - rec.prev}!</h3>`;
  if (rec) return sc === rec.score ? `<h3>🤝 You tied your best: ${rec.score}!</h3>` : `<h3>🏆 Your best is ${rec.score}. Only ${rec.score - sc} more to beat it!</h3>`;
  return '';
}

// One answer up close: vote on it, and say which other answers are the same.
function sheetHTML() {
  const { p, c } = sheet, me = mySeat(), away = awaySeats();
  const x = S.checks[p][c], cat = S.cats[c], voting = S.phase === 'vote';
  const st = statusOf(p, c), match = S.cfg.mode === 'match', out = E.canceled(S, p, c);
  let h = `<h3>${catLabel(cat)} · letter ${S.letter}</h3>
    <div class="bigans"><span class="av">${pAvatar(S.players[p])}</span> <span>${esc(nameOf(p))}:</span> <b>${esc(x.text)}</b>${x.word && !x.flipped && !E.forms(E.norm(x.text)).includes(E.norm(x.word).replace(/ /g, '')) ? ` <small>✨ ${esc(x.word)}</small>` : ''}</div>`;
  const why = x.init === 'vote' ? '🤔 The game doesn’t know this word.' : x.why === 'letter' ? `🔤 It doesn’t start with ${S.letter}.` : '📖 The game knows this one.';
  if (out) h += `<p>👯 <b>0 points</b> <span class="soft">· ${esc(E.sameAs(S, c, p).map((k) => nameOf(k)).join(' and '))} wrote it too, so it cancels out.${voting ? ' No need to vote.' : ''}</span></p>`;
  else h += `<p>${st === 'ok' ? '✅ <b>Counts</b>' : '❌ <b>Doesn’t count</b>'} <span class="soft">· ${why}${x.flipped ? ' · 🔄 the host changed it' : ''}</span></p>`;
  if (voting && !out) {
    const t = E.tally(S, p, c), v = (S.votes[`${p}.${c}`] || {})[me];
    const canVote = me != null && E.voters(S, p, away).includes(me);
    h += canVote ? `<div class="row"><button class="btn ${v === 1 ? 'gold' : 'gray'}" data-a="vote" data-v="${p}|${c}|1">👍 Counts</button><button class="btn ${v === 0 ? 'gold' : 'gray'}" data-a="vote" data-v="${p}|${c}|0">👎 Doesn’t count</button></div>`
      : '<p class="soft">You can’t vote on your own answer.</p>';
    h += `<p class="soft" style="font-size:15px">Votes: 👍${t.yes} 👎${t.no}. More 👍 = counts, more 👎 = doesn’t. A tie keeps what the game said.</p>`;
  }
  if (isBoss() && !out) h += `<div class="row"><button class="btn gray small" data-a="flip" data-v="${p}|${c}">🔄 Host: make it ${st === 'ok' ? '❌ not count' : '✅ count'}</button></div>`;
  if (!match && !S.cfg.cancel) return h + '<div class="row"><button class="btn go" data-a="sheetClose">👍 OK</button></div>';   // same answers change nothing here
  // the same as…
  const others = S.players.map((_, k) => k).filter((k) => k !== p && S.checks[k][c].status !== 'empty');
  h += `<h4>👯 Same answer as…</h4><p class="soft" style="font-size:15px">${match ? 'In 👯 Match mode, same answers score: everyone who has it gets 1 point.' : S.cfg.cancel ? 'Same answers cancel out: nobody scores them.' : 'Same answers both still score.'} Tap to change.</p>`;
  if (!others.length) h += '<p class="soft">Nobody else wrote anything here.</p>';
  else {
    const linked = E.sameAs(S, c, p);
    h += '<div class="samelist">' + others.map((k) => {
      const on = linked.includes(k);
      return `<button class="samebtn ${on ? 'on' : ''}" data-a="same" data-v="${p}|${c}|${k}|${on ? 0 : 1}" ${me == null ? 'disabled' : ''}><span class="av">${pAvatar(S.players[k])}</span> ${esc(nameOf(k))}: <b>${esc(S.checks[k][c].text)}</b> <span class="yn">${on ? '👯 Same' : '➖ Different'}</span></button>`;
    }).join('') + '</div>';
  }
  h += '<div class="row"><button class="btn go" data-a="sheetClose">👍 OK</button></div>';
  return h;
}
function renderSheet() {
  const ok = sheet && S && (S.phase === 'vote' || S.phase === 'reveal') && S.checks?.[sheet.p]?.[sheet.c] && sheet.key === roundKey() && !ui;
  if (!ok) sheet = null;
  const box = $('sheetBox'), keep = box.scrollTop;
  box.innerHTML = ok ? sheetHTML() : '';
  box.scrollTop = keep;
  $('sheet').classList.toggle('show', !!ok);
}

function menuHTML() {
  const saved = !S && savedLocal();
  const inGame = isLocal() && S.phase !== 'over';
  return `<h2 class="title">📝 Letter Lists</h2><p class="soft">Roll a letter. Fill the list. Think fast!</p>
    ${inGame ? '<button class="big go" data-a="close">▶️ Back to the game<small>The clock is paused</small></button><div class="row" style="margin:8px 0 4px"><button class="btn gray small" data-a="askEnd">🗑️ End this game</button></div>' : ''}
    ${saved ? `<button class="big go" data-a="resume">▶️ Keep playing<small>Round ${saved.S.round} · letter ${esc(saved.S.letter)}</small></button>` : ''}
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="menugrid">
      <button class="big ${inGame || saved || lastWay() === 'online' ? '' : 'go'}" data-a="setup">🤖 Play vs computers<small>On this device</small></button>
      <button class="big ${!inGame && !saved && lastWay() === 'online' ? 'go' : ''}" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to 8 players, each on their own device</small></button>
    </div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="duelbox" id="duels">${duels.card()}</div>
    <div class="menugrid three">
      <button class="big" data-a="custom">✏️ Our categories<small>${customList.length ? `${customList.length} made` : 'Make your own'}</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Yours and everyone’s' : 'Everyone’s'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With examples</small></button>
      ${inGame ? '' : '<button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round with tips</small></button>'}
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
  mode: 'How you score points.\n🦄 Regular: think of answers nobody else has. 1 point for each good answer.\n👯 Match: think like everyone else! You get 1 point when your answer is the same as someone else’s (just 1, however many people match). With 2 players, Match makes you one team.',
  easy: 'Just for you, on this device. When it’s On, you see some answers you can tap instead of typing. Careful, some of them are tricks!',
  count: 'How many categories are on the list each round. More categories means more answers to write.',
  time: 'How long everyone has to write their answers each round. When the time runs out, the writing stops and the answers get checked.',
  packs: 'How hard the categories are. 🧒 Easy is for younger kids. 🧠 Hard is for older kids and grown-ups. 🙂 Medium mixes both.',
  ours: 'Mix in the categories your family made up (✏️ Our categories in the menu). Everyone votes on answers to those, since the game doesn’t know them.',
  letters: 'Which letters can be rolled. “No Q U V X Y Z” leaves out the hardest letters. “All 26” means any letter can come up.',
  cancel: 'What happens when two people write the same answer. Cancel out: nobody scores it (it shows 👯 0 by itself, no voting needed), so try to think of something different. Both score: everyone with that answer gets the point.',
  bonus: 'When this is On, you get a point for every word in your answer that starts with the letter. Big Brown Bear for the letter B = 3 points! When it’s Off, each good answer is 1 point.',
  end: 'How the game finishes. 🔁 After rounds: play that many rounds, then the best score wins. ⭐ At a score: the first to reach the points wins.',
  rounds: 'How many rounds to play before the game ends. A bigger number makes a longer game.',
  points: 'How many points you need to win. A bigger number makes a longer game.',
  checkTime: 'How long everyone gets to check the answers and vote after writing. When the time runs out, the answers are scored with the votes so far. “∞ None” means no time limit.',
  nextTime: 'How long the scores stay on the screen before the next round starts by itself. “👆 Host taps” means the next round only starts when the host taps ▶️ Next round.',
};
const timeName = (list, v) => (list.find((o) => o[0] === (v ?? 0)) || [, '?'])[1];

// The host's choices (on the computer setup screen, or in the online lobby).
// Regular or Match: big cards that explain each way to play.
// Until the host taps one, the mode follows the number of players: 2 = Match (a team), 3 or more = Regular.
let modePicked = false;
const autoModeFor = (n) => (n === 2 ? 'match' : 'classic');
function autoMode(c, n) { if (!modePicked) c.mode = autoModeFor(n); }
const MODES = [
  ['classic', '🦄 Regular', 'Think of answers <b>nobody else</b> has! 1 point for each good answer.'],
  ['match', '👯 Match', 'Think like <b>everyone else</b>! Same answer as someone else = 1 point each. No match = 0.'],
];
function modeHTML(c, edit, n) {
  const team = c.mode === 'match' && n === 2;
  const cards = MODES.filter(([id]) => edit || id === c.mode).map(([id, name, txt]) => `<button class="modecard ${c.mode === id ? 'on' : ''}" ${edit ? `data-a="cfgMode" data-v="${id}"` : 'disabled'}><b>${name}${c.mode === id ? ' ✓' : ''}</b><span>${txt}</span></button>`).join('');
  const note = team ? '🤝 With 2 players, Match makes you a <b>team</b>: you always have the same score, so match as many as you can and beat your best!'
    : edit && !modePicked ? `✨ Picked for ${n} players. (2 players: 👯 Match. 3 or more: 🦄 Regular.) Tap to change.` : '';
  return `<h3>${tip('🎮 How to score', CFG_HELP.mode)}</h3><div class="modes ${edit ? '' : 'one'}">${cards}</div>${note ? `<p class="soft" style="font-size:15px">${note}</p>` : ''}`;
}
function settingsHTML(c, edit, customCount) {
  const lvl = E.levelOf(c.packs), ours = c.packs.includes('custom');
  if (!edit) {
    const match = c.mode === 'match', rounds = c.endType === 'rounds';
    return `<div class="settings">${settingsList([
      { label: '📋 Categories', value: `${c.count}`, text: CFG_HELP.count },
      { label: '⏱️ Time', value: `${c.time / 60} min`, text: CFG_HELP.time },
      { label: '📦 How hard?', value: E.CAT_LEVELS.find((x) => x[0] === lvl)[1], text: CFG_HELP.packs },
      ours ? { label: '✏️ Our categories', value: 'On', text: CFG_HELP.ours } : null,
      { label: '🔤 Letters', value: c.allLetters ? 'All 26' : 'No Q U V X Y Z', text: CFG_HELP.letters },
      match ? null : { label: '👯 Same answers', value: c.cancel ? 'Cancel out' : 'Both score', text: CFG_HELP.cancel },
      match ? null : { label: '⭐ Bonus words', value: c.bonus ? 'On' : 'Off', text: CFG_HELP.bonus },
      { label: '🏁 Game ends', value: rounds ? '🔁 After rounds' : '⭐ At a score', text: CFG_HELP.end },
      rounds ? { label: '🔁 Rounds', value: `${c.endValue}`, text: CFG_HELP.rounds } : { label: '⭐ Points to win', value: `${c.endValue}`, text: CFG_HELP.points },
      online() ? { label: '🔍 Time to check', value: timeName(CHECK_TIMES, c.checkTime), text: CFG_HELP.checkTime } : null,
      online() ? { label: '⏭️ Next round', value: timeName(NEXT_TIMES, c.nextTime), text: CFG_HELP.nextTime } : null,
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('📋 Categories', CFG_HELP.count)}</span>${seg([[6, '6'], [9, '9'], [12, '12']], c.count, 'cfgCount')}</div>
    <div class="step"><span>${tip('⏱️ Time', CFG_HELP.time)}</span>${seg([[60, '1 min'], [120, '2 min'], [180, '3 min']], c.time, 'cfgTime')}</div>
    <div class="step"><span>${tip('📦 How hard?', CFG_HELP.packs)}</span>${seg(E.CAT_LEVELS.map(([v, n]) => [v, n]), lvl, 'cfgLevel')}</div>
    <div class="step"><span>${tip('✏️ Our categories', CFG_HELP.ours)}</span>${seg([[0, 'Off'], [1, `On (${customCount})`]], ours ? 1 : 0, 'cfgOurs')}</div>
    ${ours && !customCount ? '<p class="note" style="font-size:15px">✏️ You haven’t made any categories yet. <button class="link" data-a="custom">Make some</button></p>' : ''}
    <div class="step"><span>${tip('🔤 Letters', CFG_HELP.letters)}</span>${seg([[0, 'No Q U V X Y Z'], [1, 'All 26']], c.allLetters ? 1 : 0, 'cfgLetters')}</div>
    ${c.mode === 'match' ? '' : `<div class="step"><span>${tip('👯 Same answers', CFG_HELP.cancel)}</span>${seg([[1, 'Cancel out'], [0, 'Both score']], c.cancel ? 1 : 0, 'cfgCancel')}</div>
    <div class="step"><span>${tip('⭐ Bonus words', CFG_HELP.bonus)}</span>${seg([[0, 'Off'], [1, 'On']], c.bonus ? 1 : 0, 'cfgBonus')}</div>`}
    <div class="step"><span>${tip('🏁 Game ends', CFG_HELP.end)}</span>${seg([['rounds', '🔁 After rounds'], ['points', '⭐ At a score']], c.endType, 'cfgEnd')}</div>
    <div class="step"><span>${c.endType === 'rounds' ? tip('🔁 Rounds', CFG_HELP.rounds) : tip('⭐ Points to win', CFG_HELP.points)}</span>${seg((c.endType === 'rounds' ? ROUNDS : TARGETS).map((v) => [v, `${v}`]), c.endValue, 'cfgValue')}</div>
    ${online() ? `<div class="step"><span>${tip('🔍 Time to check', CFG_HELP.checkTime)}</span>${seg(CHECK_TIMES, c.checkTime ?? 0, 'cfgCheckTime')}</div>
    <div class="step"><span>${tip('⏭️ Next round', CFG_HELP.nextTime)}</span>${seg(NEXT_TIMES, c.nextTime ?? 0, 'cfgNextTime')}</div>
    <p class="soft" style="font-size:14px">When checking time runs out, the answers are scored. 👥 lets you take out someone who’s stuck.</p>` : ''}
  </div>`;
}
const editCfg = () => (online() ? NET.cfg : cfg);

function setupHTML() {
  const rows = bots.map((b, i) => `<div class="botrow"><span class="av">🤖</span><span class="nm2">${BOT_NAMES[i]}</span>${seg(LEVELS, b.level, `botLevel${i}`)}<button class="btn gray small" data-a="botRemove" data-v="${i}" ${bots.length <= 1 ? 'disabled' : ''} aria-label="Remove">❌</button></div>`).join('');
  autoMode(cfg, bots.length + 1);
  return `<h2>🤖 Play vs computers</h2>
    ${modeHTML(cfg, true, bots.length + 1)}
    <h3>Computer players</h3>${rows}
    ${bots.length < MAX_PLAYERS - 1 ? '<div class="row" style="margin-top:6px"><button class="btn gray small" data-a="botAdd">➕ Add a computer</button></div>' : ''}
    <div class="step"><span>${tip('👶 Easy mode for me', CFG_HELP.easy)}</span>${seg([[0, 'Off'], [1, 'On']], easyOn ? 1 : 0, 'easySet')}</div>
    <p class="soft" style="font-size:15px">Easy mode shows some answers to tap, so you don’t have to type. Some are right, some are tricks!</p>
    ${settingsHTML(cfg, true, customList.length)}
    <div class="row sticky"><button class="btn gray" data-a="menu">↩️ Back</button><button class="btn go" data-a="startLocal">▶️ Start!</button></div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// A round: 3.5 s for the letter, writing (people use about 80% of the time), checking everyone's answers (more
// categories and players take longer, capped by the check time), then the scores (next-round time, or about 20 s).
// Rounds: as set, or the points to win ÷ the leader's points a round (about 60% good answers, fewer when same answers cancel).
function lengthGuess(c, players) {
  const n = Math.max(2, players), count = c.count || 6, match = c.mode === 'match';
  const writeSec = 3.5 + (c.time || 120) * 0.8 + 1.5;
  const checkSec = c.checkTime ? Math.min(10 + count * n * 1.2, c.checkTime * 0.8) : 10 + count * n * 1.2;
  const roundMin = (writeSec + checkSec + (c.nextTime || 20)) / 60;
  const byPoints = c.endType === 'points';
  const perRound = match ? count * 0.6 * Math.min(0.7, 0.2 * (n - 1))
    : count * 0.6 * (c.cancel !== false ? 1 - Math.min(0.4, 0.08 * (n - 1)) : 1) * (c.bonus ? 1.2 : 1);
  const rounds = byPoints ? Math.max(2, Math.ceil((c.endValue || 20) / Math.max(0.5, perRound * 1.25))) : Math.max(1, c.endValue || 5);
  return {
    minutes: rounds * roundMin, players: n,
    key: `cats=${count}|time=${c.time || 0}|check=${c.checkTime || 0}|next=${c.nextTime || 0}|end=${byPoints ? 'points' : 'rounds'}|to=${c.endValue || 0}`
      + (byPoints ? `|mode=${match ? 'match' : 'classic'}${match ? '' : `|cancel=${c.cancel !== false ? 1 : 0}|bonus=${c.bonus ? 1 : 0}`}` : ''),
    how: `About ${rounds} rounds of about ${Math.max(1, Math.round(roundMin * 2) / 2)} min each with ${n} players, counting writing, checking and the scores.${byPoints ? ' A bigger "Points to win" number means more rounds.' : ''}`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${watching() ? '' : `<div class="step"><span>${tip('👶 Easy mode for me', CFG_HELP.easy)}</span>${seg([[0, 'Off'], [1, 'On']], easyOn ? 1 : 0, 'easySet')}</div>`}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('letter-lists', lengthGuess(c, Math.max(2, L.length)))}
    ${modeHTML(c, host, L.length)}
    ${settingsHTML(c, host, host ? roomCustom().length : c.customCount || 0)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function customHTML() {
  const where = customWhere === 'account' ? `Saved with <b>${esc(account.user?.name)}</b>’s account, so they’re on every device you sign in on.`
    : account.user ? 'Saved on this device for now.' : 'Saved on this device. 🔑 Sign in to keep them on every device.';
  return `<h2>✏️ Our categories</h2><p class="soft">Make up your own! Like “Things Grandma says” or “Things in our car”. Turn on <b>✏️ Ours</b> when you start a game to mix them in.</p>
    <p class="soft" style="font-size:15px">${where}</p>${customMsg ? `<p class="note" style="font-size:15px">${esc(customMsg)}</p>` : ''}
    <div class="prow"><input data-f="newCat" value="${esc(form.newCat)}" maxlength="40" placeholder="New category" autocomplete="off" enterkeyhint="done"><button class="btn go" data-a="addCat">➕ Add</button></div>
    <div class="mycats">${customList.map((nm) => `<span class="mycat">${esc(nm)}<button data-a="delCat" data-v="${esc(nm)}" aria-label="Delete ${esc(nm)}">❌</button></span>`).join('') || '<span class="soft">None yet.</span>'}</div>
    <p class="soft" style="font-size:14px">The game doesn’t know the answers to your categories, so everyone votes on them.</p>
    <div class="row">${backBtn}</div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play Letter Lists</h2>
  <p>🎲 Each round rolls a <b>letter</b> and shows a <b>list</b> of categories.</p>
  <p>✍️ Before the time runs out, write one answer for each category. <b>Every answer must start with the letter!</b></p>
  <div class="ex">Letter <b>B</b>:<br>🐾 Animals: <b>Bear</b> ✅<br>🍕 Foods: <b>Banana</b> ✅<br>👕 Clothes: <b>Shoes</b> ❌ (doesn’t start with B)</div>
  <p>✅ Each good answer scores <b>1 point</b>. The game knows lots of words, even spelled a bit wrong (elefant = Elephant ✨).</p>
  <p>🗳️ If the game doesn’t know a word, everyone votes: 👍 it counts, 👎 it doesn’t. A tie counts.</p>
  <h3>👯 Same answers</h3>
  <p>If the host says so, when two people write the same answer, <b>nobody</b> scores it. It shows <b>👯 0</b> by itself, and there’s no need to vote on it. So think of something different!</p>
  <h3>⭐ Bonus words</h3>
  <p>If the host turns it on, you get a point for every word that starts with the letter: <b>Big Brown Bear</b> = 3 points!</p>
  <h3>👶 Easy mode</h3>
  <p>Tap <b>👶 Easy</b> to see some answers you can tap instead of typing. Careful: some are tricks!</p>
  <h3>👯 Match mode</h3>
  <p>The host can pick <b>👯 Match</b> instead of <b>🦄 Regular</b>. Now you want the <b>same</b> answers as everyone else! If someone else has the same answer, everyone with it gets <b>1 point</b>, however many of you there are. No match = 0.</p>
  <p>With <b>2 players</b> the game picks 👯 Match for you: you’re a <b>🤝 team</b> with one score, trying to beat your best. With 3 or more it picks 🦄 Regular. The host can still change it.</p>
  <div class="ex">Letter <b>B</b>, 🐾 Animals:<br>You, Mom and Dad: <b>Bear</b> → 1 point each 👯<br>Grandpa: <b>Baboon</b> → 0 (nobody matched)</div>
  <h3>📬 Team up with a friend</h3>
  <p>Send a friend a <b>team challenge</b>: you both get the same letter and the same list, and each of you plays whenever you like. When you’ve both finished a round, you see each other’s answers. Every answer you <b>both</b> wrote is a point for your team 👯. Capitals, “the” and plurals don’t matter (<b>Bear</b> = <b>bears</b>), and neither do small spelling slips the game knows. There’s no voting: if you both thought of it, it counts!</p>
  <div class="ex">Letter <b>B</b>, 🐾 Animals: you <b>Bear</b>, your friend <b>Bears</b> → 👯 1 point together<br>🍕 Foods: you <b>Banana</b>, your friend <b>Bagel</b> → no point</div>
  <p>When you’ve both played, a new letter comes, and it keeps going as long as you both play. Try to beat your best round together! Either of you can 🏁 end the match whenever you like.</p>
  <h3>🔍 Checking</h3>
  <p>When time’s up, everyone checks the answers. Tap any answer to vote 👍 or 👎 on it, or to say it’s the <b>same</b> as someone else’s (like <b>Bears</b> and <b>Big Bear</b>). The game adds up the points. Tap <b>✅ Done checking</b> when you’re happy.</p>
  <h3>🏁 The end</h3>
  <p>The host chooses: play some rounds, or the first to a score wins.</p>
  <p>✏️ Make your own categories from the menu. 🤖 Play against the computer, or 🌐 online with friends.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  if (a.startsWith('botLevel')) { const i = +a.slice(8); if (bots[i]) { bots[i].level = v; saveBots(); render(); } return; }
  switch (a) {
    case 'choose': {
      if (!canWrite() || iAmDone()) return;
      const [i, w] = [parseInt(v, 10), v.slice(v.indexOf('|') + 1)];
      mine[i] = E.norm(mine[i]) === E.norm(w) ? '' : w;
      const inp = document.querySelector(`[data-ans="${i}"]`);
      if (inp) inp.value = mine[i];
      document.querySelectorAll(`[data-a="choose"][data-v^="${i}|"]`).forEach((b) => b.classList.toggle('on', E.norm(b.dataset.v.slice(b.dataset.v.indexOf('|') + 1)) === E.norm(mine[i])));
      answersChanged(); renderPlayers(); return;
    }
    case 'easy': case 'easySet':
      easyOn = a === 'easySet' ? !!n : !easyOn; localStorage.setItem(EASY_KEY, easyOn ? '1' : '0'); render(); return;
    case 'done': sendAnswers(); send({ t: 'done', on: true, a: mine.slice() }); document.activeElement?.blur?.(); return;
    case 'undone': send({ t: 'done', on: false }); return;
    case 'endNow': send({ t: 'endNow' }); return;
    case 'vote': { const [p, c, y] = v.split('|').map(Number); const cur = (S.votes[`${p}.${c}`] || {})[mySeat()]; send({ t: 'vote', p, c, v: cur === y ? null : y }); return; }
    case 'flip': { const [p, c] = v.split('|').map(Number); send({ t: 'flip', p, c }); return; }
    case 'endVotes': send({ t: 'endVotes' }); return;
    case 'more': send({ t: 'more' }); return;
    case 'people': tools.open(); return;
    case 'hold': send({ t: 'hold' }); return;
    case 'checked': send({ t: 'checked', on: !!n }); return;
    case 'ans': { const [p, c] = v.split('|').map(Number); sheet = { p, c, key: roundKey() }; renderSheet(); return; }
    case 'sheetClose': sheet = null; renderSheet(); return;
    case 'same': { const [p, c, q, on] = v.split('|').map(Number); send({ t: 'same', p, c, q, on: !!on }); return; }
    case 'next': send({ t: 'next' }); return;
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
    case 'toMenu': ui = 'menu'; if (S?.phase === 'over' && isLocal()) { localStorage.removeItem(LOCAL_KEY); S = null; } render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'custom': uiBack = ui; ui = 'custom'; render(); loadCustom().then(() => { if (ui === 'custom') render(); }); return;
    case 'addCat': addCustom(); return;
    case 'delCat': removeCustom(v); return;
    case 'practice': rememberName(); startPractice(); return;
    case 'setup':
      if (isLocal() && S.phase !== 'over' || savedLocal()) { ui = 'confirmNew'; render(); return; }
      rememberName(); modePicked = false; ui = 'setup'; render(); return;
    case 'newGame': endLocal(); rememberName(); modePicked = false; ui = 'setup'; render(); return;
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
    case 'host': rememberName(); if (isLocal()) { save(); S = null; } hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('watch'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'pauseAsk': case 'pauseYes': ui = null; send({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (isHost() && S?.pause?.failed) { S.pause = null; pump(); return; }
      send({ t: 'pause', ok: false }); return;
    case 'goNow': if (isHost() && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = PV()?.pause?.at || 0; render(); return;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Letter Lists', text: `Join my Letter Lists game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // settings (the computer setup screen, or the host in the lobby)
    case 'cfgCheckTime': if (isHost() && CHECK_TIMES.some((o) => o[0] === n)) { NET.cfg.checkTime = n; pump(); } return;
    case 'cfgNextTime': if (isHost() && NEXT_TIMES.some((o) => o[0] === n)) { NET.cfg.nextTime = n; pump(); } return;
    case 'cfgMode': case 'cfgCount': case 'cfgTime': case 'cfgLetters': case 'cfgCancel': case 'cfgBonus': case 'cfgEnd': case 'cfgValue': case 'cfgLevel': case 'cfgOurs': {
      if (online() && !isHost()) return;
      const c = editCfg();
      if (a === 'cfgMode') { c.mode = v === 'match' ? 'match' : 'classic'; modePicked = true; }
      else if (a === 'cfgCount') c.count = n;
      else if (a === 'cfgTime') c.time = n;
      else if (a === 'cfgLetters') c.allLetters = !!n;
      else if (a === 'cfgCancel') c.cancel = !!n;
      else if (a === 'cfgBonus') c.bonus = !!n;
      else if (a === 'cfgEnd') { c.endType = v; c.endValue = v === 'rounds' ? 5 : 20; }
      else if (a === 'cfgValue') c.endValue = n;
      else if (a === 'cfgLevel') c.packs = E.levelPacks(v, c.packs.includes('custom'));
      else if (a === 'cfgOurs') { c.packs = E.levelPacks(E.levelOf(c.packs), !!n); if (n) loadCustom().then(() => (online() ? pump() : render())); }
      if (!online()) saveCfg(cfg);
      if (isHost()) pump(); else render();
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); loadCustom().then(render); duels.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; duels.signedOut(); customWhere = 'device'; customList = loadJSON(CUSTOM_KEY) || []; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
function saveBots() { try { localStorage.setItem(BOTS_KEY, JSON.stringify(bots)); } catch (e) { /* */ } }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.ans != null) {
    const i = +t.dataset.ans;
    if (!canWrite() || iAmDone()) return;
    mine[i] = t.value.slice(0, 40);
    document.querySelectorAll(`[data-a="choose"][data-v^="${i}|"]`).forEach((b) => b.classList.toggle('on', E.norm(b.dataset.v.slice(b.dataset.v.indexOf('|') + 1)) === E.norm(mine[i])));
    answersChanged(); renderPlayers();
    if (practice) coach.show(practiceTip());
    return;
  }
  const f = t.dataset.f;
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.dataset?.ans != null) {
    e.preventDefault();
    const nextEl = document.querySelector(`[data-ans="${+t.dataset.ans + 1}"]`);
    if (nextEl && !nextEl.readOnly) nextEl.focus(); else t.blur();
    return;
  }
  const f = t.dataset?.f;
  if (f === 'newCat') act('addCat');
});
$('sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') { sheet = null; renderSheet(); } });
$('helpBtn').onclick = () => { if (isLocal()) pauseLocal(); act('help'); };
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  NET.msg = '';
  if (online()) { ui = 'confirmLeave'; render(); return; }
  if (isLocal()) pauseLocal();
  ui = 'menu'; render();
};
onAvatars(() => render());
addEventListener('resize', () => { renderPlayers(); renderModal(); });
addEventListener('pagehide', () => { if (isLocal()) { if (canWrite()) E.setAnswers(S, 0, mine); save(); } try { NET.net?.close(); } catch (e) { /* */ } });
document.addEventListener('visibilitychange', () => { if (document.hidden && isLocal()) { pauseLocal(); render(); } });

// Start: re-open a room after the host reloads, join a room from a link, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  ui = 'online'; render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) {   // 👀 a watch link
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else if (lastWay() === 'solo' && !savedLocal() && !q.get('g') && !q.get('challenge')) act('setup');   // the way you played last
else render();
verify().then(() => { render(); flushPending(); loadCustom().then(render); duels.start(); }).catch(() => {});
window.__ll = { get S() { return S; }, NET, E, act, duels, get mine() { return mine; }, get ui() { return ui; }, get practice() { return practice; } };
