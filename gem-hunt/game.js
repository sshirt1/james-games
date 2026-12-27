// Gem Hunt screens, controls, computer players, online play and stats.
// The rules live in engine.js (window.GemHuntEngine), the questions in prompts.js (window.GH_PROMPTS).
// Ways to play:
//  - on this device: alone (for a best score) or against computers (saved so it can be picked up later);
//  - online with a room code: the host's browser runs the game and everyone else connects to it over
//    PeerJS (like Letter Lists and Mind Match). Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
// Host tools: the 👥 players panel and the countdown pill (shared by the online games).
import { HostTools } from '../pinochle/js/hosttools.js';
import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice round with a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no answer, and nobody's answer until time's up).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
const NAME_TAG = gameNameTag('💎 Gem Hunt');   // shown at the top of what ☰ opens and of the waiting room

const E = window.GemHuntEngine;
const PACKS = window.GH_PACKS;
const T = E.TIERS;
const LOCAL_KEY = 'gemHunt.local.v1', ONLINE_KEY = 'gemHunt.online.v1', CFG_KEY = 'gemHunt.setup', BOTS_KEY = 'gemHunt.bots';
const EASY_KEY = 'gemHunt.easy', BEST_KEY = 'gemHunt.best.v1';
const DONE_KEY = 'gemHunt.reported', PENDING_KEY = 'gemHunt.pendingReports', NAME_KEY = 'gemHunt.name', TOKEN_KEY = 'gemHunt.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 8;
const BOT_NAMES = ['Robo', 'Bolt', 'Pixel', 'Gizmo', 'Sparky', 'Chip', 'Zippy'];
const LEVELS = [['easy', '🟢 Easy'], ['medium', '🟡 Medium'], ['hard', '🔴 Hard']];
const ROUNDS = [5, 7, 10];
const TIMES = [[20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '1 min']];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
// Online host time limits, so nobody gets stuck: voting on answers, and the scores before the next round.
const CHECK_TIMES = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [0, '∞ None']];
const NEXT_TIMES = [[0, '👆 Host taps'], [10, '10 s'], [20, '20 s'], [40, '40 s']];
const DEFAULT_CFG = { rounds: 7, time: 30, packs: ['easy'], copy: true, checkTime: 60, nextTime: 20 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
for (const [k, opts] of [['checkTime', CHECK_TIMES], ['nextTime', NEXT_TIMES], ['time', TIMES]]) if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = DEFAULT_CFG[k];
if (!ROUNDS.includes(cfg.rounds)) cfg.rounds = DEFAULT_CFG.rounds;
cfg.packs = validPacks(cfg.packs);
// Only packs that still exist (an old save may have one that was taken out).
function validPacks(list) {
  const ok = (Array.isArray(list) ? list : []).filter((id) => window.GH_PACKS.some((p) => p.id === id));
  return ok.length ? ok : DEFAULT_CFG.packs.slice();
}
// The questions this device asked lately, so a new game asks different ones first.
const RECENT_KEY = 'gemHunt.recent';
const recentQs = () => { const r = loadJSON(RECENT_KEY); return Array.isArray(r) ? r : []; };
let lastNoted = '';
function noteRecent(S) {
  const id = S?.prompt?.id;
  if (!id) return;
  const r = recentQs().filter((x) => x !== id);
  r.push(id);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(-200))); } catch (e) { /* full */ }
}
let bots = loadJSON(BOTS_KEY) || [{ level: 'medium' }];
let easyOn = localStorage.getItem(EASY_KEY) === '1';
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

let S = null;          // the game (on a joined device: the host's copy, with other answers hidden while writing)
let mine = '';         // my answer this round
let mineKey = '';      // which game and round `mine` belongs to
let ui = 'menu';       // screen on top: 'menu' | 'setup' | 'stats' | 'help' | 'confirmLeave' | 'confirmNew' | 'confirmEnd' | null
let uiBack = null;
let statsView = null;

// mode: 'offline' (on this device, or the menu), 'host' or 'client'.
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
foldPlayers('gem-hunt');   // 👥 the players strip folds into one button on small screens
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
    lastReport = ''; backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const c = { ...NET.cfg };
    if (S?.cfg) Object.assign(c, { rounds: S.cfg.rounds, time: S.cfg.time, packs: validPacks(S.cfg.packs), copy: S.cfg.copy });
    if (S?.timers) Object.assign(c, { checkTime: S.timers.check || 0, nextTime: S.timers.next || 0 });
    return hostGame(null, { code, cfg: c });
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

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* */ } }

/* ───────── who's who ───────── */
const mySeat = () => (S ? (isLocal() ? 0 : (S.players[NET.seat] ? NET.seat : null)) : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : p.kind === 'bot' ? '🤖' : avatarHTML(p.userId, '🙂'));
const gemBadge = (t, extra = '', cls = '') => (t ? `<span class="gem t${t} ${cls}">${T[t].emoji} +${T[t].pts}${extra}</span>` : `<span class="gem t0 ${cls}">❌ 0${extra}</span>`);

/* ───────── clocks ───────── */
const goAt = () => (S ? S.goAt + NET.skew : 0);
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => (S?.paused != null ? S.paused.left : endsAt() - Date.now());
const rolling = () => !!(S && S.phase === 'write' && (S.paused != null ? S.paused.go > 0 : Date.now() < goAt()));
const canWrite = () => !!(S && S.phase === 'write' && mySeat() != null && !rolling() && timeLeft() > 0 && S.paused == null);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}`; };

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
  if (isHost() && S) { armTimer(); until = S.deadline || 0; }
  if (runsGame() && S && S.phase === 'write' && mySeat() != null && mineKey === roundKey()) E.setAnswer(S, mySeat(), mine);
  recordBest(); save(); broadcast(); syncMine(); render(); sounds(); maybeReport();
}
let pumpTimer = 0;
function pumpSoon() { clearTimeout(pumpTimer); pumpTimer = setTimeout(pump, 350); }

// Time's up (or everyone is done): the computers finish, and the answers are checked.
function finishWriting() {
  if (!S || S.phase !== 'write') return;
  if (mySeat() != null && mineKey === roundKey()) E.setAnswer(S, mySeat(), mine);
  E.botTick(S, S.endsAt + 1);
  E.judge(S);
  pump();
}

let voteTimer = 0, timerKey = '';
let until = 0;   // this device's clock time when the voting (or the scores on show) runs out; 0 = no clock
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
  if (practice) coach.show(practiceTip());   // 🎓 the tip follows the clock (get ready → type)
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  hostTimeUp();
  if (!S || !runsGame() || S.paused != null) return;
  const now = Date.now();
  if (S.phase === 'write') {
    if (E.botTick(S, now)) { save(); broadcast(); renderPlayers(); }
    const grace = isHost() ? 1500 : 0; // let the last answers from other devices arrive
    // everyone has answered: the computers don't make people wait
    const humansDone = now >= S.goAt && S.players.every((p, k) => p.kind === 'bot' || awaySeats().includes(k) || S.done[k]) && S.players.some((p, k) => p.kind === 'human' && S.done[k]);
    if (now >= S.endsAt + grace || humansDone) finishWriting();
  } else if (S.phase === 'vote' && (E.checkDone(S, awaySeats()) || E.votesDone(S, awaySeats())) && !voteTimer) {
    // everyone has voted (or tapped ✅ Done)
    voteTimer = setTimeout(() => { voteTimer = 0; if (S && S.phase === 'vote' && (E.checkDone(S, awaySeats()) || E.votesDone(S, awaySeats()))) { E.finishVotes(S); pump(); } }, 900);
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
      E.setAnswer(S, seat, String(msg.a ?? '')); pumpSoon(); return null;
    case 'done':
      if (S.phase !== 'write') return null;
      if (msg.a != null) E.setAnswer(S, seat, String(msg.a));
      E.setDone(S, seat, !!msg.on); pump(); return null;
    case 'vote': {
      const err = E.vote(S, seat, msg.p | 0, msg.v == null ? null : !!msg.v);
      if (!err) pump();
      return err;
    }
    case 'flip': {
      if (seat !== HS()) return 'Only the host can change an answer.';
      const err = E.flip(S, msg.p | 0);
      if (!err) pump();
      return err;
    }
    case 'endVotes': if (seat !== HS()) return 'Only the host can stop the voting.'; E.finishVotes(S); pump(); return null;
    case 'checked': E.setChecked(S, seat, !!msg.on); pump(); return null;
    case 'endNow': if (seat !== HS()) return 'Only the host can stop the timer.'; finishWriting(); return null;
    case 'more':
      if (seat !== HS()) return 'Only the host can do that.';
      if (S.phase === 'write' && S.paused == null && Date.now() >= S.goAt) { S.endsAt = Math.max(S.endsAt, Date.now()) + 15000; S.cfg.time += 15; pump(); }
      else if (S.deadline) { S.deadline += 15000; pump(); }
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
    await savePaused({ game: 'gem-hunt', label: '💎 Gem Hunt', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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

/* ───────── my answer ───────── */
const roundKey = () => (S ? `${S.id}.${S.round}` : '');
function syncMine() {
  if (!S || mySeat() == null) return;
  if (mineKey !== roundKey()) { mineKey = roundKey(); mine = String(S.answers?.[mySeat()] || ''); }
}
let sendTimer = 0;
function answerChanged() { clearTimeout(sendTimer); sendTimer = setTimeout(sendAnswer, 400); }
function sendAnswer() {
  clearTimeout(sendTimer);
  if (!S || S.phase !== 'write') return;
  if (NET.mode === 'client') NET.net?.send({ t: 'ans', a: mine });
  else if (mySeat() != null) { E.setAnswer(S, mySeat(), mine); save(); broadcast(); renderPlayers(); }
}
const iAmDone = () => !!(S && mySeat() != null && S.done[mySeat()]);

/* ───────── on this device: alone or against computers ───────── */

/* ───────── 🎓 practice round ─────────
   One question on this device against Robo, with a coach (pinochle/js/coach.js) saying what to do: Name a fruit,
   with plenty of time. Nothing is saved, counted or remembered as a recent question. */
let practice = null;   // { intro }
const coach = new window.JGCoach({ name: '💎 Gem Hunt', avoid: '#bar, #myAns, .ans', onExit: () => endPractice() });
const PINTRO = [
  { title: '💎 Welcome to Gem Hunt!', body: '<p>Each round asks a question, like <b>Name a fruit</b>. Everyone types <b>one</b> answer before the time runs out.</p><p>The twist: <b>rare</b> answers score the most!</p>' },
  { title: '⭐ How to score', body: '<p>🪨 Pebble <b>+1</b>: what almost everybody says (Apple)<br>🔹 Crystal <b>+2</b>: common, but not first (Pear)<br>💎 Gem <b>+4</b>: fewer people think of it (Papaya)<br>👑 Treasure <b>+8</b>: hardly anyone says it!</p><p>You’re playing against <b>Robo</b> 🤖. The clock starts when you tap Next.</p>' },
];
function startPractice() {
  const people = [{ name: myName() || 'You', kind: 'human' }, { name: 'Robo', kind: 'bot', level: 'easy' }];
  S = E.newGame({ players: people, cfg: { rounds: 1, time: 90, packs: ['easy'], copy: true } });
  S.local = true;
  E.startRound(S);
  S.prompt = { id: 'fruit', q: 'Name a fruit', emoji: '🍎' };
  S.plan = [null, { text: 'Apple', at: 6000 }];   // Robo says the one everybody says
  S.paused = { left: 90000, go: 1500 };           // the clock waits for the tips
  practice = { intro: 0 };
  mine = ''; mineKey = ''; ui = null;
  pump();
}
function endPractice(then = 'menu') {
  if (!practice) return;
  practice = null; coach.close();
  S = null; mine = ''; mineKey = ''; ui = then;
  render();
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; if (practice.intro >= PINTRO.length) resumeClock(); else render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (ui) return { title: '⏸️ Paused', body: '<p>The clock is stopped. Tap <b>▶️ Back to the game</b> to keep practicing.</p>' };
  if (S.phase === 'write') {
    if (S.paused != null) return { title: '⏸️ Paused', point: '[data-a="resume"]', body: '<p>Tap <b>▶️ Keep playing</b> to start the clock again.</p>' };
    if (rolling()) return { title: '🎲 Get ready…', body: '<p>Here comes the question!</p>' };
    if (S.done[0]) return { title: '⏳ Waiting for Robo', body: '<p>When everyone is done, or the time runs out, the answers are checked.</p>' };
    if (!E.norm(mine)) return { title: '🍎 Name a fruit!', point: '#myAns', body: '<p>Type a fruit in the box. Apple is what <b>everybody</b> says, so try to think of a <b>rare</b> one! 🥭🍈🫐</p>' };
    return { title: '✅ Tap Done', point: '[data-a="done"]', body: `<p>“${esc(mine)}”, nice! Tap <b>✅ Done</b>. (You can still change it.)</p>` };
  }
  if (S.phase === 'vote') {
    const v = document.querySelector('#stage [data-a="vote"]:not(.on)');
    return { title: '🗳️ Does it count?', point: v ? '#stage [data-a="vote"]' : '[data-a="checked"]', body: '<p>The game didn’t know an answer, so the players <b>vote</b>: 👍 if it counts, 👎 if it doesn’t. An answer the game doesn’t know counts as a 💎 Gem!</p>' };
  }
  const me = S.scores[0];
  return {
    title: '🎉 That’s Gem Hunt!', where: 'top',
    body: `<p>You got <b>${me}</b> point${me === 1 ? '' : 's'}. Robo said Apple, a 🪨 Pebble.</p><p>👯 If two players give the <b>same</b> answer, both drop a level, so think different!</p><p>Play alone, against computers (🙂 Play here) or online with friends.</p>`,
    buttons: [['🙂 Play for real', () => endPractice('setup')], ['🔁 Practice again', () => startPractice()]],
  };
}

function startLocal() {
  const people = [{ name: myName() || 'You', kind: 'human' }, ...bots.map((b, i) => ({ name: BOT_NAMES[i], kind: 'bot', level: b.level }))];
  const c = { ...cfg };
  try { S = E.newGame({ players: people, cfg: c, avoid: recentQs() }); } catch (e) { toast(e.message); return; }
  S.players[0].userId = account.user?.id || null;
  S.local = true;
  E.startRound(S);
  mineKey = ''; lastReport = ''; ui = null;
  saveCfg(c);
  pump();
}
function resumeLocal() {
  const x = savedLocal(); if (!x) return;
  S = x.S; mine = x.mine || ''; mineKey = x.mineKey || '';
  if (S.phase === 'write' && S.paused == null) pauseLocal(true);
  ui = null; pump();
}
// ☰ during a game on this device stops the clock.
function pauseLocal(force) {
  if (!isLocal() || S.phase !== 'write' || S.paused != null) return;
  const now = Date.now();
  S.paused = { left: Math.max(force ? 10000 : 0, S.endsAt - now), go: Math.max(0, S.goAt - now) };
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
function endLocal() { localStorage.removeItem(LOCAL_KEY); S = null; mine = ''; mineKey = ''; ui = 'menu'; render(); }

// My best score on this device, for each number of rounds (and alone or not).
const bestKey = () => `${S.solo ? 'solo' : 'vs'}|${S.cfg.rounds}`;
const bestOf = () => (loadJSON(BEST_KEY) || {})[bestKey()] || null;
function recordBest() {
  if (practice || !S || S.phase !== 'over' || mySeat() == null) return;
  const all = loadJSON(BEST_KEY) || {}, key = bestKey(), rec = all[key], sc = S.scores[mySeat()];
  if (rec && (rec.id === S.id || (rec.seen || []).includes(S.id))) return;
  const seen = [...(rec?.seen || []), S.id].slice(-30);
  all[key] = !rec || sc > rec.score ? { score: sc, id: S.id, prev: rec ? rec.score : null, seen } : { ...rec, seen };
  try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch (e) { /* */ }
}
function bestHTML() {
  const rec = bestOf(); if (!rec || mySeat() == null) return '';
  const sc = S.scores[mySeat()];
  if (rec.id === S.id) return rec.prev == null ? `<h3>🏆 Your first record: ${sc}! Can you beat it?</h3>` : `<h3>🎉 NEW BEST! You beat ${rec.prev} by ${sc - rec.prev}!</h3>`;
  return sc === rec.score ? `<h3>🤝 You tied your best: ${rec.score}!</h3>` : `<h3>🏆 Your best is ${rec.score}. Only ${rec.score - sc} more to beat it!</h3>`;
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
    } else {
      NET.cfg = { ...(takeOver?.cfg || cfg) };
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    if (takeOver) { S = null; leaveOnline(); }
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
      : S.phase === 'write' ? (S.done[k] ? '✅ answered' : '✏️ still thinking')
      : S.phase === 'vote' ? (S.checked?.[k] ? '✅ done voting' : '🗳️ still voting') : '🙂 here',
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
  tools.clock(on ? until : 0, S?.phase === 'vote' ? 'Voting' : 'Next round in', true);
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name, kind: 'human' })), cfg: c, avoid: recentQs() }); } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code };
  S.timers = { check: c.checkTime || 0, next: c.nextTime || 0, write: c.time }; timerKey = '';   // write: the answer time it started with (➕ adds to S.cfg.time), for the ⏱ guess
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

// What each device gets: no join tokens, no computer plans, and nobody else's answer until time's up.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  delete v.plan; delete v.seed;
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : 0;
  delete v.deadline;
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'write') v.answers = v.answers.map((a, k) => (k === seat ? a : ''));
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: seat -1 is nobody's, so while people are writing every answer is blank (they all show
// once time's up, the same as for the players).
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: { ...NET.cfg }, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg }, code: NET.code }));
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
    if (isLocal()) { save(); S = null; } // a game on this device stays saved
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
      syncMine(); recordBest(); render(); sounds(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null; render(); break;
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
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; mine = ''; mineKey = ''; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Yaniv and Letter Lists) ───────── */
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
  else if (S.phase === 'reveal') {
    const t = mySeat() != null ? S.last?.tier[mySeat()] : 0;
    beep(t === 4 ? [523, 659, 784, 1047, 1319] : t === 3 ? [523, 659, 784, 1047] : t ? [523, 659] : [330, 262], 0.25, 0.08, 0.1);
  } else if (S.phase === 'over') beep([523, 659, 784]);
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, online: !S.local, rounds: S.round, seconds: S.cfg.time, copy: S.cfg.copy, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({
      userId: p.kind === 'bot' ? null : p.userId || null, name: p.name, isBot: p.kind === 'bot', level: p.kind === 'bot' ? p.level : null,
      score: S.scores[k], answers: p.stats.answers, gems: p.stats.gems, treasures: p.stats.treasures, best: p.stats.best,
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run gem-hunt/supabase/gem_hunt.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 1|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('gem_hunt_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('gem_hunt_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('gem_hunt_stats', { p: userId }) : null, rpc('gem_hunt_leaderboard')]);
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
        <div class="stat"><b>${s.wins} / ${s.vsGames}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.games}</b><span>🎮 games played (${s.soloGames} alone)</span></div>
        <div class="stat"><b>${s.bestScore}</b><span>⭐ best score</span></div>
        <div class="stat"><b>${s.gems}</b><span>💎 gems or better</span></div>
        <div class="stat"><b>${s.treasures}</b><span>👑 treasures</span></div>
        <div class="stat"><b>${s.answers}</b><span>✅ answers that counted</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.online ? '🌐' : r.players === 1 ? '🙂' : '🤖'}</td><td>${r.players === 1 ? '—' : placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => (p.bot ? '🤖 ' : '') + esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Best</th><th>👑</th></tr>'
    + ((v.lb || []).map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.vsGames}</td><td>${p.bestScore}</td><td>${p.treasures}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && S?.phase === 'over') logGameLength('gem-hunt', S.id, lengthGuess({ ...S.cfg, time: S.timers?.write || S.cfg.time, checkTime: S.timers?.check || 0, nextTime: S.timers?.next || 0 }, S.players.length), S.startedAt, { skip: !!S.wasPaused });
  if (S?.prompt && !practice && S.prompt.id !== lastNoted) { lastNoted = S.prompt.id; noteRecent(S); }
  renderTop();
  renderBar();
  renderPlayers();
  renderList();
  renderModal();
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
      else if (rolling()) t = '✨ Get ready…';
      else if (timeLeft() <= 0) t = '⏰ Time’s up!';
      else if (watching()) t = '👀 Watching: everyone is thinking…';
      else if (iAmDone()) {
        const wait = S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !S.done[k] && !S.players[k].away && !S.players[k].out && k !== mySeat());
        t = wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '✅ Done!';
      } else t = '💎 Think of a <b>rare</b> one!';
    } else if (S.phase === 'vote') t = '🗳️ Vote on the answers';
    else if (S.phase === 'reveal') t = `⭐ Round ${S.round} of ${S.cfg.rounds}`;
    else if (S.solo) t = `🏁 You scored ${S.scores[0]}!`;
    else t = `🏆 ${esc(S.winners.map(nameOf).join(' & '))} win${S.winners.length === 1 && S.winners[0] !== mySeat() ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

function renderBar() {
  if (!S || S.phase !== 'write') { $('bar').innerHTML = ''; barKey = S ? 'x' + S.phase : ''; return; }
  const me = mySeat();
  let btns = '';
  if (me != null && !rolling() && S.paused == null && timeLeft() > 0) {
    btns += iAmDone() ? '<button class="btn gray" data-a="undone">✏️ Change it</button>' : '<button class="btn go" data-a="done">✅ Done</button>';
    if (isHost() && iAmDone()) btns += '<button class="btn gray small" data-a="endNow">⏹️ Stop timer</button>';
    if (isHost()) btns += '<button class="btn gray small" data-a="more">➕ Time</button>';
  }
  if (isLocal() && S.paused != null) btns += '<button class="btn go" data-a="resume">▶️ Keep playing</button>';
  $('bar').innerHTML = `<div class="clock" id="clock"><div class="t"><span id="tleft">${fmt(timeLeft())}</span><small>Round ${S.round} of ${S.cfg.rounds}</small></div><div class="tbar"><i id="tbar"></i></div></div>${btns}`;
  barKey = clockKey();
  updateClock();
}
const clockKey = () => `${S?.phase}|${rolling()}|${iAmDone()}|${timeLeft() > 0}|${S?.paused != null}`;
// Every quarter second: the clock, and the ticks near the end.
let barKey = '', wasRolling = false;
function updateClock() {
  if (!S) return;
  if (S.phase !== 'write') return;
  if (clockKey() !== barKey) { renderTop(); renderBar(); renderList(); return; }
  if (!$('tbar')) return;
  const left = timeLeft(), total = S.cfg.time * 1000, roll = rolling();
  if (wasRolling && !roll) { beep([523, 784], 0.3); setTimeout(() => { const el = $('myAns'); if (el && !el.readOnly && !easyOn) el.focus(); }, 50); }
  wasRolling = roll;
  $('tleft').textContent = roll ? fmt(total) : fmt(left);
  $('tbar').style.width = `${roll ? 100 : Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', !roll && left < 6000);
  const sec = Math.ceil(left / 1000);
  if (!roll && S.paused == null && sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { beep([220, 196], 0.35, 0.1, 0.2); timeUp(); }
    lastTick = sec;
  }
}
// My clock ran out: send my final answer.
function timeUp() { const el = $('myAns'); if (el) { el.readOnly = true; el.blur(); } sendAnswer(); }

function renderPlayers() {
  if (!S || (S.solo && S.phase === 'write')) { $('players').innerHTML = ''; return; }
  wantAvatars(S.players.map((p) => p.userId));
  const me = mySeat();
  $('players').innerHTML = S.players.map((p, k) => {
    let st = '';
    if (p.out) st = '🚫';
    else if (p.away) st = '💤';
    else if (S.phase === 'write') st = S.done[k] ? '✅' : '💭';
    else if (S.phase === 'vote' && p.kind === 'human') st = S.checked?.[k] ? '✅' : '🗳️';
    return `<div class="pl ${k === me ? 'me' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${S.scores[k]}</span></div>`;
  }).join('');
}

// The question and my answer. Only redrawn when the round changes, so typing isn't interrupted.
let listKey = '';
function seedFor() { let h = 0; for (const ch of `${S.id}|${S.round}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
const LADDER = `<div class="ladder">${[1, 2, 3, 4].map((t) => `<div class="rung"><b>${T[t].emoji}</b><span>${T[t].name}</span>+${T[t].pts}</div>`).join('')}</div>`;
function renderList() {
  const box = $('list');
  if (S && S.phase === 'write' && watching()) {   // 👀 a watcher sees the question, not anyone's answer
    const wait = rolling() || S.paused != null, key = `w|${roundKey()}|${wait}`;
    if (key === listKey) return;
    listKey = key;
    box.innerHTML = `<div class="q ${wait ? 'wait' : ''}"><div class="qe">${wait ? '❔' : S.prompt.emoji}</div><div class="qt">${wait ? 'Get ready…' : esc(S.prompt.q)}</div>
      <div class="qs">👀 You’re watching. Everyone’s answers show when time’s up.</div></div>`;
    return;
  }
  if (!S || S.phase !== 'write' || mySeat() == null) { box.innerHTML = ''; listKey = ''; return; }
  syncMine();
  const live = canWrite() && !iAmDone(), wait = rolling() || S.paused != null;
  const key = `${roundKey()}|${easyOn}|${live}|${wait}`;
  if (key === listKey) return;
  listKey = key;
  const p = S.prompt;
  const ch = easyOn && live ? E.choices(p.id, seedFor()) : [];
  const chips = ch.length ? `<div class="chips">${ch.map((w) => `<button class="chip ${E.norm(mine) === E.norm(w) ? 'on' : ''}" data-a="choose" data-v="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : '';
  box.innerHTML = `<div class="q ${wait ? 'wait' : ''}"><div class="qe">${wait ? '❔' : p.emoji}</div><div class="qt">${wait ? 'Get ready…' : esc(p.q)}</div>
      <div class="qs">${iAmDone() ? '✅ Got it! You can still change it.' : 'One answer. The rarer, the better!'}</div>
      <input id="myAns" value="${esc(mine)}" maxlength="40" placeholder="${wait ? '' : 'Type your answer…'}" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="done" ${live ? '' : 'readonly'}>${chips}</div>
    <div class="row" style="margin:0"><button class="btn ${easyOn ? 'go' : 'gray'} small" data-a="easy">👶 Easy${easyOn ? ' ✓' : ''}</button></div>`;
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
  else if (ui === 'setup') h = setupHTML();
  else if (ui === 'confirmLeave') h = `${NAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmNew') h = '<h2>Start a new game?</h2><p>The game you are playing now will end.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="newGame">🆕 New game</button></div>';
  else if (ui === 'confirmEnd') h = '<h2>End this game?</h2><p>It won’t count, and you can’t pick it up again.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="endLocal">🗑️ End it</button></div>';
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (!S && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (S && S.phase === 'write' && S.paused != null) h = `<h2>⏸️ Paused</h2><p>Round ${S.round} of ${S.cfg.rounds} · ${fmt(S.paused.left)} seconds left</p><div class="row"><button class="btn go" data-a="resume">▶️ Keep playing</button></div>`;
  else if (S && S.phase !== 'write') { h = resultsHTML(); wide = false; }
  const m = $('modal');
  const screen = S && S.phase !== 'write' && !ui ? `res${S.round}${S.phase}` : ui || '';
  const keepScroll = m.dataset.screen === screen ? m.scrollTop : 0;
  // Don't redraw a screen with a text box someone is typing in.
  const focused = document.activeElement;
  if (focused && m.contains(focused) && focused.dataset.f && m.innerHTML.length && ui && ui === m.dataset.screen) {
    const f = focused.dataset.f;
    m.innerHTML = h;
    const box = m.querySelector(`[data-f="${f}"]`);
    if (box) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) { /* */ } }
  } else m.innerHTML = h;
  const newScreen = m.dataset.screen !== screen;
  m.dataset.screen = screen;
  m.scrollTop = keepScroll;
  m.classList.toggle('wide', wide);
  if (newScreen) m.querySelectorAll('.gem.gbig').forEach((g) => g.classList.add('pop'));
  $('overlay').classList.toggle('show', !!h);
}

// Voting on answers the game doesn't know (phase 'vote'), and the round's scores ('reveal', 'over').
function resultsHTML() {
  const me = mySeat(), phase = S.phase, away = awaySeats();
  const voting = phase === 'vote', final = phase === 'over';
  const L = S.last, p = S.prompt;
  const pillRoom = online() && until && (voting || phase === 'reveal') ? '<div style="height:44px"></div>' : '';
  const people = S.players.filter((pl, k) => pl.kind === 'human' && !away.includes(k)).length;
  let h = pillRoom;
  if (final) h += `<h2>${S.solo ? '🏁 All done!' : '🏆 Game over!'}</h2>`;
  else h += `<h2>${p.emoji} ${esc(p.q)}</h2>`;
  if (!final) {
    if (voting && watching()) h += '<p>🟨 The game doesn’t know the <b>yellow</b> ones, so the players vote: 👍 counts, 👎 doesn’t. If it counts, it’s a 💎 Gem!</p><p class="soft">👀 You’re watching.</p>';
    else if (voting) h += `<p>🟨 The game doesn’t know the <b>yellow</b> ones. ${people === 1 ? 'You decide: 👍 counts, 👎 doesn’t.' : 'Vote! 👍 counts, 👎 doesn’t. A tie counts.'} If it counts, it’s a 💎 Gem!</p>`;
    // everyone's answers, rarest first in the scores
    const order = S.players.map((_, k) => k);
    if (!voting) order.sort((a, b) => (L.pts[b] - L.pts[a]) || (a - b));
    for (const k of order) {
      const pl = S.players[k], x = S.checks[k];
      const who = `<span class="who"><span class="av" style="font-size:22px">${pAvatar(pl)}</span>${esc(nameOf(k))}</span>`;
      if (x.status === 'empty') { h += `<div class="ans">${who}<span class="w none">— no answer</span>${voting ? '' : gemBadge(0)}</div>`; continue; }
      const fixed = x.word && !x.flipped && E.norm(x.word) !== E.norm(x.text) ? `<small>✨ ${esc(x.word)}</small>` : '';
      const flipBtn = isBoss() && (people > 1 || !voting) ? `<button class="flipbtn" data-a="flip" data-v="${k}" aria-label="Host: change if it counts">🔄</button>` : '';
      if (voting) {
        const st = E.verdict(S, k);
        if (x.init === 'vote') {
          const t = E.tally(S, k), v = (S.votes[k] || {})[me];
          const canVote = me != null && E.voters(S, k, away).includes(me);
          const cnt = t.yes || t.no ? `<span class="cnt">👍${t.yes} 👎${t.no}</span>` : '';
          h += `<div class="ans need">${who}<span class="w ${st === 'bad' ? 'out' : ''}">${esc(x.text)}<small>🤔 not on our list</small></span><span class="vote">${canVote ? `<button class="${v === 1 ? 'on' : ''}" data-a="vote" data-v="${k}|1" aria-label="Counts">👍</button><button class="${v === 0 ? 'on' : ''}" data-a="vote" data-v="${k}|0" aria-label="Doesn't count">👎</button>` : (k === me ? '<span class="cnt">⏳ others vote</span>' : '')}${cnt}</span>${flipBtn}</div>`;
        } else {
          h += `<div class="ans">${who}<span class="w ${st === 'bad' ? 'out' : ''}">${esc(x.text)}${fixed}</span>${st === 'ok' ? '<span class="gem t1" style="background:#2bb673">✅</span>' : gemBadge(0)}${flipBtn}</div>`;
        }
        continue;
      }
      const t = L.tier[k];
      const notes = [];
      if (x.status !== 'ok') notes.push(x.flipped ? '🔄 host said no' : x.voted ? '👎 voted out' : '');
      else {
        if (x.init === 'vote') notes.push('🗳️ voted in');
        if (L.copied[k] && S.cfg.copy) notes.push('👯 someone else said it too, so it dropped a level');
        else if (L.copied[k]) notes.push('👯 someone else said it too');
        if (x.flipped) notes.push('🔄 host changed it');
      }
      const note = notes.filter(Boolean).join(' · ');
      h += `<div class="ans">${who}<span class="w ${x.status !== 'ok' ? 'out' : ''}">${esc(x.text)}${fixed}${note ? `<small>${note}</small>` : ''}</span>${t ? `<span class="gem t${t} gbig">${T[t].emoji} ${T[t].name} +${T[t].pts}</span>` : gemBadge(0, '', 'gbig')}${flipBtn}</div>`;
    }
  }
  if (voting) {
    const left = E.voteItems(S).filter((q) => me != null && E.voters(S, q, away).includes(me) && !(me in (S.votes[q] || {}))).length;
    const mineDone = !!S.checked?.[me];
    if (watching()) { const w = S.players.map((_, k) => k).filter((k) => S.players[k].kind === 'human' && !away.includes(k) && !S.checked?.[k]); h += `<p class="soft">⏳ Waiting for ${w.map((k) => esc(S.players[k].name)).join(', ') || '…'}</p>`; }
    else h += `<p class="soft">${left ? `👆 ${left} to vote on.` : '👍 You’ve voted.'}</p>`;
    h += '<div class="row">' + (me == null ? '' : mineDone ? '<button class="btn gray" data-a="checked" data-v="0">✏️ Wait, not done</button>' : '<button class="btn go" data-a="checked" data-v="1">✅ Done</button>')
      + (isHost() && people > 1 ? '<button class="btn gray small" data-a="endVotes">⏭️ Score it now</button>' : '') + (isHost() && until ? '<button class="btn gray small" data-a="more">➕ Time</button>' : '') + (isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : '') + '</div>';
    return h;
  }
  if (!final) {
    const ideas = E.ideas(S, seedFor());
    if (ideas.length) h += `<h4>💡 Nobody said…</h4><div class="ideas">${ideas.map((i) => `<span class="idea" style="border:2px solid ${T[i.tier].color}">${T[i.tier].emoji} ${esc(i.word)}</span>`).join('')}</div>`;
  }
  // Standings
  const pl = E.places(S), order = S.players.map((_, k) => k).sort((a, b) => S.scores[b] - S.scores[a]);
  if (S.solo) h += `<div class="rank ${final ? 'win' : ''}"><span><span class="av">${pAvatar(S.players[0])}</span> ${final ? 'Your score' : 'Score so far'}</span><b>${S.scores[0]}</b></div>`;
  else h += `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3>` + order.map((k) => `<div class="rank ${final && pl[k] === 1 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(S.players[k])}</span> ${esc(nameOf(k))} ${final ? '' : `<small>+${L.pts[k]}</small>`}</span><b>${S.scores[k]}</b></div>`).join('');
  if (final) {
    const me2 = mySeat();
    if (me2 != null) {
      const st = S.players[me2].stats;
      h += `<p>${st.treasures ? `👑 ${st.treasures} treasure${st.treasures === 1 ? '' : 's'}! ` : ''}💎 ${st.gems} gem${st.gems === 1 ? '' : 's'} or better · ✅ ${st.answers} of ${S.round} answers counted</p>`;
    }
    if (!watching()) {   // 👀 a watcher has no stats and isn't one of the players
      h += bestHTML() + reportNote();
      h += friendButton(S.players);   // 👥 ask the other players to be friends
    }
    if (isLocal()) h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="toMenu">☰ Menu</button></div>';
    else h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
      : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  } else {
    const last = E.isLastRound(S);
    h += isBoss() ? `<div class="row"><button class="btn go" data-a="next">${last ? (S.solo ? '🏁 See my score' : '🏆 See who won') : '▶️ Next question'}</button>${isHost() && until ? '<button class="btn gray small" data-a="hold">✋ Wait</button>' : ''}${isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>` : '<p class="soft">⏳ Waiting for the host…</p>';
    if (isBoss()) h += '<p class="soft" style="font-size:14px">🔄 = host: make an answer count or not.</p>';
  }
  return h;
}

function menuHTML() {
  const saved = !S && savedLocal();
  const inGame = isLocal() && S.phase !== 'over';
  return `<h2 class="title">💎 Gem Hunt</h2><p class="soft">Think of the answer <b>nobody else</b> would say!</p>
    ${inGame ? '<button class="big go" data-a="close">▶️ Back to the game<small>The clock is paused</small></button><div class="row" style="margin:8px 0 4px"><button class="btn gray small" data-a="askEnd">🗑️ End this game</button></div>' : ''}
    ${saved ? `<button class="big go" data-a="resume">▶️ Keep playing<small>Round ${saved.S.round} of ${saved.S.cfg.rounds}</small></button>` : ''}
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="menugrid">
      <button class="big ${inGame || saved ? '' : 'go'}" data-a="setup">🙂 Play here<small>Alone or vs computers</small></button>
      <button class="big" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to 8 players, each on their own device</small></button>
    </div>
    ${pickCodeButton()}
    <p style="margin-top:16px">…or join someone's room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:15px;margin:2px 0 0">👀 Watch: see the game without playing.</p>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="menugrid">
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

// What each setting means, for the pop-up when someone taps it (in the waiting room and on the setup screen).
const CFG_HELP = {
  easy: 'Just for you, on this device. When it’s On, you get 4 answers to tap instead of typing. One of them is a 👑 Treasure. Can you guess which?',
  rounds: 'How many questions to play. After the last one, the most points wins. Playing alone? Try to beat your best score.',
  time: 'How long everyone has to type an answer to each question. When the time runs out, the answers are locked in.',
  packs: 'Which kinds of questions can come up. 🧒 Easy is for young kids. 🙂 Medium is for older kids. 🧠 Hard is for big kids and grown-ups. You can turn on more than one.',
  copy: 'What happens when two people give the same answer. Drop a level: it wasn’t so rare after all, so it is worth less (a 💎 Gem becomes a 🔹 Crystal). Keep their gem: everyone keeps the full points.',
  checkTime: 'How long everyone gets to vote on answers the game doesn’t know. When the time runs out, the answers are scored with the votes so far. “∞ None” means no time limit.',
  nextTime: 'How long the scores stay on the screen before the next question starts by itself. “👆 Host taps” means the next question only starts when the host taps ▶️ Next question.',
};
const timeName = (list, v) => (list.find((o) => o[0] === (v ?? 0)) || [, '?'])[1];

// The host's choices (on the setup screen, or in the online lobby).
function settingsHTML(c, edit, n) {
  if (!edit) {
    const kinds = PACKS.filter((p) => c.packs.includes(p.id)).map((p) => `${p.emoji} ${p.name}`).join(', ');
    return `<div class="settings">${settingsList([
      { label: '🔁 Questions', value: `${c.rounds}`, text: CFG_HELP.rounds },
      { label: '⏱️ Time', value: timeName(TIMES, c.time), text: CFG_HELP.time },
      { label: '📚 Kinds', value: `<span style="white-space:normal">${esc(kinds)}</span>`, text: CFG_HELP.packs },
      n > 1 ? { label: '👯 Copycats', value: c.copy ? 'Drop a level' : 'Keep their gem', text: CFG_HELP.copy } : null,
      online() ? { label: '🗳️ Time to vote', value: timeName(CHECK_TIMES, c.checkTime), text: CFG_HELP.checkTime } : null,
      online() ? { label: '⏭️ Next question', value: timeName(NEXT_TIMES, c.nextTime), text: CFG_HELP.nextTime } : null,
    ])}</div>`;
  }
  const packs = PACKS.map((p) => `<button class="${c.packs.includes(p.id) ? 'on' : ''}" data-a="cfgPack" data-v="${p.id}">${p.emoji} ${p.name}</button>`).join('');
  return `<div class="settings">
    <div class="step"><span>${tip('🔁 Questions', CFG_HELP.rounds)}</span>${seg(ROUNDS.map((v) => [v, `${v}`]), c.rounds, 'cfgRounds')}</div>
    <div class="step"><span>${tip('⏱️ Time', CFG_HELP.time)}</span>${seg(TIMES, c.time, 'cfgTime')}</div>
    <div class="step"><span>${tip('📚 Kinds', CFG_HELP.packs)}</span><div class="seg">${packs}</div></div>
    ${n > 1 ? `<div class="step"><span>${tip('👯 Copycats', CFG_HELP.copy)}</span>${seg([[1, 'Drop a level'], [0, 'Keep their gem']], c.copy ? 1 : 0, 'cfgCopy')}</div>
    <p class="soft" style="font-size:14px">Copycats: if two people say the same thing, it wasn’t so rare after all!</p>` : ''}
    ${online() ? `<div class="step"><span>${tip('🗳️ Time to vote', CFG_HELP.checkTime)}</span>${seg(CHECK_TIMES, c.checkTime ?? 0, 'cfgCheckTime')}</div>
    <div class="step"><span>${tip('⏭️ Next question', CFG_HELP.nextTime)}</span>${seg(NEXT_TIMES, c.nextTime ?? 0, 'cfgNextTime')}</div>
    <p class="soft" style="font-size:14px">When voting time runs out, the answers are scored. 👥 lets you take out someone who’s stuck.</p>` : ''}
  </div>`;
}
const editCfg = () => (online() ? NET.cfg : cfg);

function setupHTML() {
  const rows = bots.map((b, i) => `<div class="botrow"><span class="av">🤖</span><span class="nm2">${BOT_NAMES[i]}</span>${seg(LEVELS, b.level, `botLevel${i}`)}<button class="btn gray small" data-a="botRemove" data-v="${i}" aria-label="Remove">❌</button></div>`).join('');
  return `<h2>🙂 Play here</h2>
    <h3>Computer players</h3>${rows || '<p class="soft">None: you play alone and try to beat your best score.</p>'}
    ${bots.length < MAX_PLAYERS - 1 ? '<div class="row" style="margin-top:6px"><button class="btn gray small" data-a="botAdd">➕ Add a computer</button></div>' : ''}
    <div class="step"><span>${tip('👶 Easy mode for me', CFG_HELP.easy)}</span>${seg([[0, 'Off'], [1, 'On']], easyOn ? 1 : 0, 'easySet')}</div>
    <p class="soft" style="font-size:15px">Easy mode shows 4 answers to tap, so you don’t have to type. Which one is the rarest?</p>
    ${settingsHTML(cfg, true, bots.length + 1)}
    <div class="row sticky"><button class="btn gray" data-a="menu">↩️ Back</button><button class="btn go" data-a="startLocal">▶️ Start!</button></div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// A question: 3 s to read it, typing (people use about 70% of the time), sometimes a vote on an answer the game
// doesn't know (about 25 s, less with a short vote time), then the scores (the next-question time, or about 15 s until the host taps).
function lengthGuess(c, players) {
  const n = Math.max(2, players);
  const writeSec = 3 + (c.time || 30) * 0.7 + 1.5;
  const voteSec = Math.min(0.8, 0.15 * n) * (c.checkTime ? Math.min(25, c.checkTime * 0.7) : 25);
  const roundMin = (writeSec + voteSec + (c.nextTime || 15)) / 60;
  const rounds = c.rounds || 7;
  return {
    minutes: rounds * roundMin, players: n,
    key: `rounds=${rounds}|time=${c.time || 0}|vote=${c.checkTime || 0}|next=${c.nextTime || 0}`,
    how: `${rounds} questions of about ${Math.max(1, Math.round(roundMin * 2) / 2)} min each with ${n} players, counting typing, voting and looking at the scores.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Gem Hunt</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${watching() ? '' : `<div class="step"><span>${tip('👶 Easy mode for me', CFG_HELP.easy)}</span>${seg([[0, 'Off'], [1, 'On']], easyOn ? 1 : 0, 'easySet')}</div>`}
    ${timeEstimate('gem-hunt', lengthGuess(c, Math.max(2, L.length)))}
    ${settingsHTML(c, host, Math.max(2, L.length))}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play Gem Hunt</h2>
  <p>💬 Each round shows a <b>question</b>, like <b>Name a fruit</b>.</p>
  <p>✍️ Before the time runs out, type <b>one</b> answer.</p>
  <p>💎 The <b>rarer</b> your answer, the more it’s worth!</p>
  ${LADDER}
  <div class="ex">🍎 <b>Name a fruit</b><br>Apple → 🪨 Pebble +1 (everybody says it)<br>Pear → 🔹 Crystal +2<br>Papaya → 💎 Gem +4<br>Durian → 👑 Treasure +8 (hardly anyone says it!)</div>
  <p>✨ The game knows thousands of answers, even spelled a bit wrong.</p>
  <h3>🗳️ Not on the list?</h3>
  <p>If the game doesn’t know your answer, everyone else votes: 👍 it counts, 👎 it doesn’t. A tie counts. If it counts, it’s a 💎 Gem! The host can change any answer with 🔄.</p>
  <h3>👯 Copycats</h3>
  <p>If two people say the same thing, it wasn’t so rare after all: it drops one level. (The host can turn this off.)</p>
  <h3>👶 Easy mode</h3>
  <p>Tap <b>👶 Easy</b> to get 4 answers to tap instead of typing. One of them is a 👑 Treasure. Can you guess which?</p>
  <h3>🏁 The end</h3>
  <p>After all the questions, the most points wins. Playing alone? Beat your best score!</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  if (a.startsWith('botLevel')) { const i = +a.slice(8); if (bots[i]) { bots[i].level = v; saveBots(); render(); } return; }
  switch (a) {
    case 'choose': {
      if (!canWrite() || iAmDone()) return;
      mine = E.norm(mine) === E.norm(v) ? '' : v;
      const inp = $('myAns'); if (inp) inp.value = mine;
      document.querySelectorAll('[data-a="choose"]').forEach((b) => b.classList.toggle('on', E.norm(b.dataset.v) === E.norm(mine)));
      answerChanged(); return;
    }
    case 'easy': case 'easySet':
      easyOn = a === 'easySet' ? !!n : !easyOn; localStorage.setItem(EASY_KEY, easyOn ? '1' : '0'); render(); return;
    case 'done':
      if (!E.norm(mine)) { toast('Type an answer first! ✍️'); $('myAns')?.focus(); return; }
      sendAnswer(); send({ t: 'done', on: true, a: mine }); document.activeElement?.blur?.(); return;
    case 'undone': send({ t: 'done', on: false }); return;
    case 'endNow': send({ t: 'endNow' }); return;
    case 'vote': { const [p, y] = v.split('|').map(Number); const cur = (S.votes[p] || {})[mySeat()]; send({ t: 'vote', p, v: cur === y ? null : y }); return; }
    case 'flip': send({ t: 'flip', p: n }); return;
    case 'endVotes': send({ t: 'endVotes' }); return;
    case 'more': send({ t: 'more' }); return;
    case 'people': tools.open(); return;
    case 'hold': send({ t: 'hold' }); return;
    case 'checked': send({ t: 'checked', on: !!n }); return;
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
    case 'practice': rememberName(); startPractice(); return;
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
      Object.assign(cfg, { rounds: old.cfg.rounds, packs: validPacks(old.cfg.packs), copy: old.cfg.copy }); startLocal(); return;
    }
    case 'botAdd': if (bots.length < MAX_PLAYERS - 1) { bots.push({ level: bots[bots.length - 1]?.level || 'medium' }); saveBots(); render(); } return;
    case 'botRemove': bots.splice(n, 1); saveBots(); render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Gem Hunt', text: `Join my Gem Hunt game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // settings (the setup screen, or the host in the lobby)
    case 'cfgCheckTime': if (isHost() && CHECK_TIMES.some((o) => o[0] === n)) { NET.cfg.checkTime = n; pump(); } return;
    case 'cfgNextTime': if (isHost() && NEXT_TIMES.some((o) => o[0] === n)) { NET.cfg.nextTime = n; pump(); } return;
    case 'cfgRounds': case 'cfgTime': case 'cfgCopy': case 'cfgPack': {
      if (online() && !isHost()) return;
      const c = editCfg();
      if (a === 'cfgRounds') c.rounds = n;
      else if (a === 'cfgTime') c.time = n;
      else if (a === 'cfgCopy') c.copy = !!n;
      else if (a === 'cfgPack') {
        const has = c.packs.includes(v);
        if (has && c.packs.length === 1) { toast('Keep at least one kind of question.'); return; }
        c.packs = has ? c.packs.filter((x) => x !== v) : [...c.packs, v];
      }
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
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); }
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
  const t = e.target;
  if (t.id === 'myAns') {
    if (!canWrite() || iAmDone()) return;
    mine = t.value.slice(0, 40);
    document.querySelectorAll('[data-a="choose"]').forEach((b) => b.classList.toggle('on', E.norm(b.dataset.v) === E.norm(mine)));
    answerChanged();
    if (practice) coach.show(practiceTip());
    return;
  }
  const f = t.dataset.f;
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'myAns') { e.preventDefault(); if (E.norm(mine)) act('done'); return; }
  const f = t.dataset?.f;
  if (f === 'code') act('join');
});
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
addEventListener('pagehide', () => { if (isLocal()) { if (canWrite()) E.setAnswer(S, 0, mine); save(); } try { NET.net?.close(); } catch (e) { /* */ } });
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
} else render();
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__gh = { get S() { return S; }, NET, E, act, get mine() { return mine; }, get ui() { return ui; }, get practice() { return practice; } };
