// Chinese Patience screen, controls and online play. The rules and computer players live in engine.js (window.CP).
// Offline: you against 1–3 computer players. Online: 2–4 people, each on their own device; the host's
// browser runs the game and the others connect to it over PeerJS (like Yaniv, Pinochle and Tile Tycoon).
// Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// Camera and microphone: Pinochle's peer-to-peer Media class (each person calls every other person), as in Yaniv.
import { Media } from '../pinochle/js/media.js';
// Host tools: a turn time limit and the 👥 players panel (shared by the online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';

import { usageGame, startScreen } from '../pinochle/js/usage.js';
// 🎓 Practice turn: a fixed deal with a coach that says what to tap (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 🤖 Computers the host can add to empty online seats (shared: pinochle/js/botseats.js).
import { BotSeats } from '../pinochle/js/botseats.js';
const KEY = 'chinesePatience.v1', ONLINE_KEY = 'chinesePatience.online.v1', SETUP_KEY = 'chinesePatience.setup';
const DONE_KEY = 'chinesePatience.reported', PENDING_KEY = 'chinesePatience.pendingReports';
const NAME_KEY = 'chinesePatience.name', TOKEN_KEY = 'chinesePatience.token';
const $ = (id) => document.getElementById(id);
const { DEFAULTS } = CP;
const BOTS = [{ name: 'Panda', av: '🐼' }, { name: 'Tiger', av: '🐯' }, { name: 'Dragon', av: '🐲' }];
const PEOPLE_AV = ['🙂', '😎', '🤠', '🥳'];
const LEVELS = ['easy', 'medium', 'hard'];
const LEVEL_TXT = { easy: '🟢 Easy', medium: '🔵 Medium', hard: '🔴 Hard' };
const MAX_PLAYERS = 4, BOT_FIRST = 1100, BOT_STEP = 700, SHOUT_MS = 1800;
const bots = new BotSeats({ max: MAX_PLAYERS, names: BOTS.map((b) => b.name), avs: BOTS.map((b) => b.av) });
const isBot = (p) => !!p.ai && !p.sub;

let S = null;          // the game (on a joined device: the host's copy, with face-down cards hidden)
let sel = null;        // the card I picked up: {z:'up'} | {z:'waste'} | {z:'tab', i}
let hintMove = null;   // what the 💡 button suggested
let timer = 0, botTurn = -1;
// Screen on top of the table: 'menu' | 'offline' | 'online' | 'stats' | 'help' | 'scores'
// | 'confirmNew' | 'confirmLeave' | 'confirmOwn' | null (just the table)
let ui = null, uiBack = 'menu';
let statsView = null;
let shownResult = '', shoutUntil = 0, seenMove = -1, seenTurnMine = false;

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const setup = Object.assign({ name: '', bots: ['medium'], opts: { ...DEFAULTS } }, loadJSON(SETUP_KEY) || {});
setup.opts = Object.assign({ ...DEFAULTS }, setup.opts);
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// Online state. mode: 'offline', 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, opts: { ...DEFAULTS }, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';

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
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  // online games have no computer players of their own; a seat the computer covers (p.sub) or that's away is someone who has gone
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !!p.host, bot: !!p.ai && !p.sub, gone: !!p.away || !!p.sub }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, opts: { ...(S?.opts || NET.opts) }, turnTime: S?.turnTime ?? NET.turnTime, bots: S ? S.players.filter(isBot).map((p) => p.level) : bots.list });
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
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !(p.ai) })).filter((p) => p.seat !== NET.seat),
  clocks: [],
  ready: (st, k) => { st.players.forEach((p, i) => { p.host = i === k; }); Object.assign(st.players[k], { token: myToken, ai: false, sub: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
  left: (k) => kick(k),
});

/* ───────── host tools, so nobody gets stuck ───────── */
// The host picks a turn time limit in the lobby (2 minutes to start). When a person's turn runs out, the
// computer finishes their turn for them, and they play their next turn as normal. From 👥 the host can take a stuck
// player out: the computer plays their seat until they come back with the code.
NET.turnTime = okTurnTime(setup.turnTime) ? setup.turnTime : TURN_DEFAULT;
let moves = 0;        // host: counts moves, so every move restarts the clock
let turnUntil = 0;    // this device's clock time when the current turn runs out (0 = no clock)
const turnClock = new TurnClock({
  key: () => (NET.mode === 'host' && S && S.phase === 'play' && S.turnTime && !S.players[S.cur].ai ? `${S.id}|${S.cur}|${moves}` : ''),
  seconds: () => S?.turnTime || 0,
  onTimeUp: turnTimeUp,
});
function turnTimeUp() {
  if (NET.mode !== 'host' || !S || S.phase !== 'play') return;
  const k = S.cur, p = S.players[k];
  if (p.ai) return;
  for (let i = 0; i < 200 && S.phase === 'play' && S.cur === k; i++) {   // finish their turn
    const m = CP.chooseMove(S, k, 'medium');
    const err = m ? CP.apply(S, k, m) : 'no move';
    if (err) { console.warn('timed-out move failed', err, m); break; }
  }
  moves++;
  toast(`⏱️ Time’s up! The computer played for ${p.name}.`);
  pump();
}
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The computer plays their cards from now on.' : 'They leave the room.'),
  onKick: kick,
  onAction: (id, seat) => act(id, seat),
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && (!p.ai || p.sub)).map(([p, k]) => ({
      seat: k, name: p.name, avatar: avatarHTML(p.userId, p.av || '🙂'),
      status: p.sub ? '🤖 the computer plays for them until they come back' : p.away ? '💤 away' : S.phase === 'play' && S.cur === k ? '👉 their turn' : '🙂 here',
      canKick: !p.sub,
      actions: p.away && !p.ai ? [{ id: 'takeover', label: '🤖 Computer plays' }] : [],
    }));
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
}
// The host takes someone out: in the lobby they just leave; in a game the computer takes their seat.
function kick(k) {
  if (NET.mode !== 'host' || k === NET.seat) return;
  const bye = { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' };
  if (!S) {
    const L = NET.lobby; if (!L?.[k] || L[k].host) return;
    NET.net.kick(k, bye);
    L.splice(k, 1); shiftConns(k + 1, -1);
    if (NET.seat > k) NET.seat--;
    pump(); return;
  }
  const p = S.players[k]; if (!p || (p.ai && !p.sub)) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false, ai: true, sub: true, level: 'medium' });
  toast(`🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const on = online() && S && S.phase === 'play' && turnUntil && !S.players[S.cur].ai;
  tools.clock(on ? turnUntil : 0, on ? (S.cur === mySeat() ? 'Your turn' : S.players[S.cur].name) : '');
}
const TURN_HELP = 'How long each player gets for a turn. When the time runs out, the computer finishes that turn for them, so nobody is left waiting. “∞ None” means there is no time limit.';
const turnLabel = () => (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
function turnTimeHTML(host) {
  if (!host) return '';
  return `<div class="opt"><span class="ol">${tip('⏱️ Time for each turn', TURN_HELP)}</span>${TURN_TIMES.map(([v, t]) => `<button class="chip ${NET.turnTime === v ? 'on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the computer plays that turn. 👥 lets you take out someone who’s stuck.</p>`;
}

function save() {
  try {
    if (!S || practice) return;   // 🎓 practice is never saved
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const inProgress = () => !!S && !online() && S.phase !== 'over';

// The seat this device plays.
function mySeat() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const k = S.players.findIndex((p) => !p.ai);
  return k >= 0 ? k : 0;
}
const computerPlays = (k) => !!S.players[k].ai;
const myTurn = () => S && S.phase === 'play' && S.cur === mySeat() && !computerPlays(S.cur);

/* ───────── running the game ───────── */
function pump() {
  clearTimeout(timer);
  if (NET.mode === 'host' && S) { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
  if (S && S.phase === 'play' && NET.mode !== 'client' && computerPlays(S.cur) && !holding()) {
    // A bit of a pause when a computer starts its turn, then one move at a time so people can follow.
    const first = botTurn !== S.turns;
    const wait = Math.max(first ? BOT_FIRST : BOT_STEP, shoutUntil - Date.now());
    timer = setTimeout(() => {
      if (!S || S.phase !== 'play' || !computerPlays(S.cur)) return;
      botTurn = S.turns;
      const k = S.cur, m = CP.chooseMove(S, k, S.players[k].level);
      const err = m ? CP.apply(S, k, m) : 'no move';
      if (err) console.warn('computer move failed', err, m);
      pump();
    }, wait);
  }
  save();
  broadcast();
  render();
  maybeReport();
}

// Apply one move for a seat. Returns an error message, or null when it worked.
function applyAction(seat, a) {
  if (!S) return 'No game.';
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  const err = CP.apply(S, seat, a);
  if (!err) { moves++; pump(); }
  return err;
}
/* ───────── ⏸️ finish later (online) ───────── */
// The people who must say OK: everyone in the room (not computers, and not anyone who's away).
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].ai && !S.players[k].away);
let pausedGuests = false, pauseNoSeen = 0;
function pauseAction(seat, ok, leave = false) {
  if (NET.mode !== 'host') return 'Only online games can be paused.';
  if (S.phase === 'over') return 'The game is over.';
  if (S.pause?.agreed && !S.pause.failed) return null;
  if (leave) { if (seat !== NET.seat) { kick(seat); if (S.pause?.by === seat) S.pause = null; pump(); } return null; }
  if (ok && !S.pause && !canPause()) return 'To finish later, the host needs to sign in with an account.';
  if (S.pause?.failed) S.pause = null;
  const r = pauseVote(S, seat, ok, pauseVoters());
  if (r === 'no') setTimeout(() => { if (S?.pause?.no != null) { S.pause = null; pump(); } }, 20000);
  if (r === 'agreed') savePause();
  pump();
  return null;
}
async function savePause() {
  const state = JSON.parse(JSON.stringify(S));
  delete state.pause; delete state.resumeId;
  const people = S.players.map((p) => ({ userId: p.ai && !p.sub ? null : p.userId, name: p.name }));
  try {
    await savePaused({ game: 'chinese-patience', label: '🐉 Chinese Patience', state, players: people,
      summary: S.players.map((p) => p.name).join(', ') });
    if (S.resumeId) donePaused(S.resumeId);   // it was already a resumed game: the new save takes its place
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.ai && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);   // let the others see "Paused!" before the room closes
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
// The game is saved: close the room on this device and show where to find it.
function closePaused() {
  if (!S?.pause?.saved) return;
  pausedGuests = !!S.pause.guests;
  if (NET.mode === 'host') localStorage.removeItem(ONLINE_KEY);
  clearTimeout(retryTimer);
  leaveOnline(true);
  setURL({});
  S = null; ui = 'paused'; sel = [];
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
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  st.players.forEach((p, i) => { p.host = i === k; });
  Object.assign(st.players[k], { token: myToken, ai: false, sub: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id;
  st.resumed = true;   // ⏱ this game's clock includes the pause, so its length isn't sent
  delete st.pause;
  hostGame(st);
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => (!p.ai || p.sub) && p.away;
const holding = () => backup.holding() || (NET.mode !== 'offline' && !!S?.resumeId && !S.goNow && S.players.some(awayPerson));
// When everyone is back, the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  if (!S.players.some(awayPerson)) {
    donePaused(S.resumeId); delete S.resumeId; delete S.goNow;
    toast('Everyone is back! 🎉');
  }
}

function doAction(a) {
  hintMove = null; sel = null;
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); render(); return; }
  const err = applyAction(mySeat(), a);
  if (err) { toast(err); render(); }
}


/* ───────── 🎓 practice turn ─────────
   One whole turn on a fixed deal against Robo: an Ace on its Ace pile, a 2 from a row after it, a card under a row,
   a card given to Robo’s pile, a card in an empty row, and a card on your own pile to end the turn. The coach
   (pinochle/js/coach.js) rings each thing to tap; only that move works. Nothing is saved or counted. */
const C = (r, s) => s * 13 + r - 1;   // rank 1–13, suit 0 ♠ 1 ♥ 2 ♦ 3 ♣
const LESSON = {
  tab: [C(9, 0), C(2, 1), C(13, 3), C(6, 2)],
  draws: [C(1, 1), C(8, 1), C(3, 3), C(10, 2), C(11, 1)],   // your deck, top first
  robo: C(4, 3),                                             // the top of Robo’s pile
  // what to tap at each move (S.moves): [action, value]
  steps: [['deck'], ['found', 1], ['tab', 1, 'found'], ['deck'], ['tab', 0], ['deck'], ['opp', 1], ['deck'], ['tab', 1], ['deck'], ['pile']],
};
const INTRO = [
  { title: '🐉 Welcome to Chinese Patience!', body: '<p>Everyone has their own <b>deck</b> and <b>pile</b>. Be the first to get rid of <b>all</b> your cards!</p><p>In the middle are 4 <b>Ace piles</b> (Ace, 2, 3… of one suit) and 4 <b>rows</b> everyone shares.</p>' },
  { title: 'Your turn', body: '<p>Turn over cards from your deck one at a time and put each one somewhere: an Ace pile, a row, or <b>someone else’s pile</b>! 🎁</p><p>When a card fits nowhere, it goes on <b>your own pile</b> and your turn ends.</p><p>Let’s play a turn against <b>Robo</b> 🤖.</p>' },
];
let practice = null;   // { saved: the real game to bring back, intro: page }
const coach = new window.JGCoach({ name: '🐉 Chinese Patience', avoid: '#me', onExit: () => endPractice() });
function startPractice() {
  clearTimeout(timer);
  practice = { saved: practice ? practice.saved : S, intro: 0 };
  S = CP.newGame([{ name: setup.name || myName() || 'You', ai: false }, { name: 'Robo', ai: true, level: 'easy' }], { ...DEFAULTS }, 1);
  const used = [...LESSON.tab, ...LESSON.draws, LESSON.robo];
  const rest = [...Array(52).keys()].filter((c) => !used.includes(c));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const half = Math.floor(rest.length / 2);
  S.tab = LESSON.tab.map((c) => [c]); S.found = [0, 0, 0, 0]; S.up = null; S.cur = 0; S.moves = 0; S.turns = 0; S.last = null;
  S.players[0].stock = [...rest.slice(0, half), ...LESSON.draws.slice().reverse()]; S.players[0].waste = [];
  S.players[1].stock = rest.slice(half); S.players[1].waste = [LESSON.robo];
  ui = null; sel = null; hintMove = null;
  pump();
}
function endPractice(then = 'menu') {
  if (!practice) return;
  clearTimeout(timer);
  coach.close();
  S = practice.saved; practice = null;
  sel = null; hintMove = null; ui = then;
  render();
}
const cn = (c) => `<b>${CP.name(c)}</b>`;
const lessonStep = () => (practice && practice.intro >= INTRO.length && S.cur === 0 && S.phase === 'play' ? LESSON.steps[S.moves] || null : null);
function practiceTip() {
  const i = practice.intro;
  if (i < INTRO.length) return { ...INTRO[i], step: `${i + 1}/${INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const st = lessonStep();
  if (!st) return {
    title: '🎉 That’s a turn!', where: 'top',
    body: '<p>Now Robo takes a turn the same way. Watch out: Robo can put cards on <b>your</b> pile too!</p><p>When your deck runs out, your pile flips over to be your new deck. The first to get rid of every card wins! 🏆</p>',
    buttons: [['🤖 Play the computer', () => endPractice('offline')], ['🔁 Practice again', () => startPractice()]],
  };
  const up = S.up;
  switch (S.moves) {
    case 0: return { title: '👆 Turn over a card', point: '[data-a="deck"]', body: '<p>Tap <b>your deck</b> to turn over its top card.</p>' };
    case 1: return { title: '🅰️ An Ace!', point: '[data-a="found"][data-v="1"]', body: `<p>You turned over the ${cn(up)}. Aces start the <b>Ace piles</b>. It has to go there!</p><p>Tap the ♥ Ace pile.</p>` };
    case 2: return sel && sel.z === 'tab' && sel.i === 1
      ? { title: 'Now the Ace pile', point: '[data-a="found"][data-v="1"]', body: `<p>Tap the ♥ Ace pile to put the ${cn(C(2, 1))} on the Ace.</p>` }
      : { title: '2️⃣ The 2♥ can go next!', point: '[data-a="tab"][data-v="1"]', body: `<p>Ace piles go up: A, 2, 3… in one suit. The ${cn(C(2, 1))} in the row is next!</p><p>Tap it to pick it up.</p>` };
    case 3: case 5: case 7: case 9: return { title: '👆 Turn over the next card', point: '[data-a="deck"]', body: '<p>Tap your deck again.</p>' };
    case 4: return { title: '⬇️ Put it in a row', point: '[data-a="tab"][data-v="0"]', body: `<p>In the rows, a card goes under one that is <b>one higher</b> and the <b>other color</b>.</p><p>Red ${cn(up)} goes under the black ${cn(C(9, 0))}. Tap that row.</p>` };
    case 6: return { title: '🎁 Give it to Robo!', point: '[data-a="opp"][data-v="1"]', body: `<p>A card can go on <b>someone else’s pile</b> if it’s the <b>same suit</b> and <b>one up or down</b>.</p><p>Your ${cn(up)} fits on Robo’s ${cn(LESSON.robo)}. Now Robo has more cards to get rid of! Tap Robo’s pile.</p>` };
    case 8: return { title: '⬜ An empty row', point: '[data-a="tab"][data-v="1"]', body: `<p><b>Any</b> card can go in an empty row. Put your ${cn(up)} there.</p>` };
    case 10: return { title: '🛑 It fits nowhere', point: '[data-a="pile"]', body: `<p>The ${cn(up)} doesn’t fit on an Ace pile, a row or Robo’s pile.</p><p>Put it on <b>your own pile</b>. That ends your turn.</p>` };
  }
  return { title: '…', body: '' };
}
function practiceAllows(a, v) {
  if (a === 'hint' || a === 'up') return true;
  if (practice.intro < INTRO.length) { toast('Tap Next ▶️ in the tip box first.'); return false; }
  const st = lessonStep();
  if (!st) return false;
  let want = st;
  if (st[2] && sel && sel.z === 'tab' && sel.i === st[1]) want = [st[2]];
  const ok = a === want[0] && (want[1] == null || a === 'found' || +v === want[1]);
  if (!ok) toast('In practice, tap what the 👆 shows.');
  return ok;
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, opts, turnTime }: the host left, so this device opens the same room again (🔁 rematch.js).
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
        if (fixed && !handoff) await new Promise((r) => setTimeout(r, 3000)); // the old page may still hold the code for a moment
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    leaveOnline(true);
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = S.online.hostSeat ?? 0;
      S.players.forEach((p, k) => {
        p.cam = false; p.mic = false;
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else if (!p.ai || p.sub) Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; NET.seat = 0; NET.opts = { ...(takeOver?.opts || setup.opts) };
      if (takeOver && okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
      bots.set(takeOver?.bots);
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; sel = null; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    if (takeOver) { leaveOnline(); ui = 'online'; }
    NET.msg = e.message || String(e);
    if (resume && !handoff) setURL({});
  } finally { NET.busy = false; render(); }
}

function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  if (!S) { // still in the lobby
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (L.length >= MAX_PLAYERS) return { error: 'This room is full (4 players).' };
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    bots.joined(L.length);
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p) => token && p.token === token && !p.host);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && !p.host);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  const p = S.players[k];
  Object.assign(p, { name, userId, token, peerId: conn.peer, away: false, cam: false, mic: false });
  if (p.sub) { p.ai = false; p.sub = false; }
  toast(`${name} is back!`);
  return { seat: k };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'act') { const err = applyAction(seat, msg.a); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
  }
}

function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    if (NET.seat > seat) NET.seat--;
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  toast(`${p.name} left. The game waits for them to come back.`);
  pump();
}

function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  const cpu = bots.cfg();
  S = CP.newGame([...L.map((x) => ({ name: x.name, userId: x.userId })), ...cpu.map((b) => ({ name: b.name, ai: true, level: b.level }))], NET.opts);
  S.players.forEach((p, k) => {
    const x = L[k];
    if (!x) { Object.assign(p, { av: cpu[k - L.length].av, away: false, host: false }); return; }
    Object.assign(p, { token: x.token, peerId: x.peerId, host: x.host, away: false, cam: x.cam, mic: x.mic, av: PEOPLE_AV[k % PEOPLE_AV.length] });
  });
  S.online = { code: NET.code, hostSeat: L.findIndex((x) => x.host) };
  S.turnTime = NET.turnTime; turnClock.reset();
  NET.seat = S.online.hostSeat;
  NET.lobby = null; sel = null; hintMove = null;
  pump();
}
// Back to the lobby with the same people, for another game.
function backToLobby() {
  bots.set(S.players.filter(isBot).map((p) => p.level));
  NET.lobby = S.players.filter((p) => !isBot(p) && (!p.away || p.host)).map((p) => lobbySeat({ name: p.name, host: !!p.host, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }));
  for (const [c] of NET.net.conns) {
    const i = NET.lobby.findIndex((x) => x.peerId === c.peer);
    if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
  }
  NET.seat = NET.lobby.findIndex((x) => x.host);
  NET.opts = { ...S.opts };
  NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no face-down cards (decks, and piles under their top card) and no join tokens.
function viewFor() {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.players.forEach((p) => {
    p.stock = Array(p.stock.length).fill(-1);
    p.waste = p.waste.map((c, i) => (i === p.waste.length - 1 ? c : -1));
    delete p.token;
  });
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, host, peerId, userId, cam, mic }) => ({ name, host, peerId, userId, cam, mic })); }
// 👀 What a watcher gets: the same view every player gets (decks face down, only each pile's top card showing).
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), bots: bots.list, opts: NET.opts, turnTime: NET.turnTime, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) { const v = viewFor(); NET.net.broadcast((seat) => ({ t: 'state', seat, S: v, code: NET.code })); }
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, bots: bots.list, opts: NET.opts, turnTime: NET.turnTime, code: NET.code })); }
  NET.watch?.send();
  backup.send();
}

/* ───────── online: joining someone's game ───────── */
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
    ui = null; sel = null;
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
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      if (ui === 'menu' || ui === 'online') ui = null;
      if (S && msg.S.moves !== S.moves) { sel = null; hintMove = null; }
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      render();
      maybeReport();
      break;
    }
    case 'lobby': if (ui === 'menu' || ui === 'online') ui = null; NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; bots.set(msg.bots); NET.opts = msg.opts || { ...DEFAULTS }; NET.turnTime = msg.turnTime ?? 0; S = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}

// Stop being online. quiet = we're about to connect again, so leave the screen alone.
function leaveOnline(quiet) {
  clearTimeout(timer);
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, watch: null, watching: quiet ? NET.watching : false });
  turnUntil = 0; turnClock.reset();
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; releasePaused(S.resumeId, st); }
  }
  setURL({});
  const saved = loadJSON(KEY);
  S = saved && saved.v === 1 && saved.phase !== 'over' ? saved : null;
  sel = null; hintMove = null;
  ui = 'menu';
  pump();
}
/* ───────── online: camera and microphone ───────── */
let mediaWant = null; // camera/mic that were on before a reconnect, to turn back on
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
// The people (not computers) at the table, with the PeerJS id to call them on.
function mediaPeople() {
  if (S) return S.players.map((p, k) => ({ k, peerId: !p.away && !p.ai ? p.peerId : null, cam: p.cam, mic: p.mic }));
  return (NET.lobby || []).map((x, k) => ({ k, peerId: x.peerId, cam: x.cam, mic: x.mic }));
}
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (NET.mode === 'host') { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.cam = cam; x.mic = mic; } pump(); }
  render();
}
// Taps are done one after another, so tapping 🎤 and 📷 quickly can't undo each other.
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
// Puts each person's camera picture where their avatar is (any element with data-vid="<seat>"),
// and plays everyone's sound through hidden <audio> elements.
const vids = new Map(); // seat -> <video>
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = S ? mySeat() : NET.seat;
  for (const x of people) {
    const mine = x.k === me;
    const stream = mine ? (m.cam ? m.local : null) : (x.cam && x.peerId ? m.remote.get(x.peerId) : null);
    const spot = stream && stream.getVideoTracks().length ? document.querySelector(`[data-vid="${x.k}"]`) : null;
    let v = vids.get(x.k);
    if (!spot) { if (v) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(x.k); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.k, v); }
    v.classList.toggle('mirror', mine);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) { v.parentElement?.classList.remove('has-video'); spot.append(v); spot.classList.add('has-video'); }
    v.play().catch(() => {});
  }
  for (const [k, v] of vids) if (!people.some((x) => x.k === k)) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(k); }
  // sound
  const box = $('audio');
  const want = new Map(m ? [...m.remote].filter(([id, st]) => st.getAudioTracks().length && people.some((x) => x.peerId === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  // header buttons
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
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
function shareLink() {
  const u = new URL(location.href); u.search = '';
  u.searchParams.set('join', NET.code);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  return u.toString();
}

/* ───────── sounds and shouts ───────── */
let actx = null;
function beep(freq, len, when = 0, vol = 0.2) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + len + 0.05);
  } catch (e) { /* no sound */ }
}
// iPads only play sound after a tap, so wake the sound up on every tap.
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* */ } });
function ding() { beep(880, 0.15); beep(1320, 0.2, 0.12); }
function say(t) {
  try { const u = new SpeechSynthesisUtterance(t); u.rate = 1.05; u.pitch = 1.2; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* */ }
}
// Little sounds for each move, and a ding when it becomes my turn.
function moveSounds() {
  if (!S) return;
  const L = S.last, me = mySeat();
  if (L && L.n !== seenMove) {
    const fresh = seenMove >= 0;
    seenMove = L.n;
    if (fresh) {
      if (L.t === 'move' && L.to.z === 'found') { beep(660, 0.1, 0, 0.12); beep(880, 0.12, 0.08, 0.12); }
      else if (L.t === 'move' && L.to.z === 'opp' && L.to.p === me) { beep(220, 0.25, 0, 0.18); }
      else if (L.t === 'move' && L.to.z === 'opp') { beep(520, 0.08, 0, 0.12); beep(780, 0.1, 0.07, 0.12); }
      else beep(440, 0.06, 0, 0.08);
    }
  }
  const mine = myTurn();
  if (mine && !seenTurnMine && S.players.length > 1 && S.moves > 0) ding();
  seenTurnMine = mine;
}
// The game just ended: shout who won, then show the results.
function checkShout() {
  if (!S || S.phase !== 'over' || !S.result) return;
  if (S.id === shownResult) return;
  shownResult = S.id;
  const me = mySeat(), won = S.winner === me, el = $('shout');
  el.innerHTML = `<div class="${won ? '' : 'lose'}">${won ? 'YOU WIN!' : esc(S.players[S.winner].name.toUpperCase()) + ' WINS!'}</div>`;
  el.classList.add('show');
  say(won ? 'You win!' : `${S.players[S.winner].name} wins!`);
  if (won) { beep(523, 0.15); beep(659, 0.15, 0.15); beep(784, 0.15, 0.3); beep(1047, 0.35, 0.45); } else { beep(392, 0.2); beep(330, 0.3, 0.2); }
  shoutUntil = Date.now() + SHOUT_MS;
  setTimeout(() => { el.classList.remove('show'); el.innerHTML = ''; render(); }, SHOUT_MS);
}

/* ───────── stats ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null) return;
  if (NET.mode === 'offline' && !S.players[me].userId) { S.players[me].userId = account.user.id; save(); }
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const r = S.result;
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', turns: S.turns, startedAt: S.startedAt, opts: S.opts,
    players: S.players.map((p, k) => ({
      userId: p.userId || null, name: p.name, isBot: !!p.ai && !p.sub, level: p.ai ? p.level : null,
      left: r.left[k], place: r.places[k], found: p.stats.found, loaded: p.stats.loaded, got: p.stats.got,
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run chinese-patience/supabase/chinese_patience.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('chinese_patience_report_game', { g }); lastReport = 'sent'; } catch (e) {
    const msg = statsError(e);
    if (!/only report games|Bad game|Need 2|Unknown player|Nobody/i.test(msg)) {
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
    try { await rpc('chinese_patience_report_game', { g }); } catch (e) { if (!/only report games|Bad game|Unknown player/i.test(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  const me = mySeat();
  if (me == null || S.players[me].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('chinese_patience_stats', { p: userId }) : null, rpc('chinese_patience_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
function statsHTML() {
  const v = statsView || {};
  let h = '<h2>📊 Stats</h2>';
  const back = '<div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>';
  if (v.loading) return h + '<p class="soft">Loading…</p>' + back;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p>` + back;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when someone gets rid of all their cards.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.avgPlace ?? '—'}</b><span>🎖️ average place</span></div>
        <div class="stat"><b>${s.avgLeft ?? '—'}</b><span>🂠 cards left when you lose</span></div>
        <div class="stat"><b>${s.found}</b><span>🏁 cards put on Ace piles</span></div>
        <div class="stat"><b>${s.loaded}</b><span>🎁 cards given to others</span></div>
        <div class="stat"><b>${s.got}</b><span>📥 cards others gave you</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>👥 wins with real people</span></div>
      </div>`;
      if (d.timeline.length > 1) {
        let w = 0;
        const pts = d.timeline.map((t, i) => { w += t.w; return Math.round((100 * w) / (i + 1)); });
        h += '<h4>Win % over time</h4><div style="display:flex;align-items:flex-end;gap:2px;height:70px;background:rgba(255,255,255,.05);border-radius:10px;padding:4px">'
          + pts.map((p, i) => `<span style="flex:1;border-radius:3px 3px 0 0;height:${Math.max(4, p)}%;background:${d.timeline[i].w ? '#40c057' : '#fa5252'}"></span>`).join('') + '</div>';
      }
      if (d.opponents.length) {
        h += '<h4>Against each person</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>You finished ahead</th><th>Behind</th></tr>'
          + d.opponents.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.ahead}</td><td>${o.behind}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Cards left</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${r.cards_left}</td><td class="tbl">${r.table.map((p) => `${p.bot ? '🤖' : '🙂'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>🎁 Given</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.loaded}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function cardHTML(c, cls = '', attrs = '') {
  if (c == null) return '';
  if (c < 0) return `<div class="back ${cls}" ${attrs}></div>`;
  const r = CP.RANKS[CP.rank(c)], s = CP.SUITS[CP.suit(c)];
  return `<div class="card ${CP.red(c) ? 'red' : ''} ${cls}" ${attrs}><div class="tl">${r}<small>${s}</small></div><div class="pip">${s}</div><div class="br">${r}</div></div>`;
}
const cardTxt = (c) => `<b class="${CP.red(c) ? 'rd' : 'bk'}">${CP.name(c)}</b>`;
const pAv = (p, k) => avatarHTML(p.ai && !p.sub ? null : p.userId, p.av || (p.ai ? '🤖' : PEOPLE_AV[k % PEOPLE_AV.length]));
const top = (a) => (a.length ? a[a.length - 1] : null);

// Where can the picked-up card go?
function dstList(me) {
  const d = [{ z: 'found' }, { z: 'own' }];
  S.players.forEach((p, k) => { if (k !== me) d.push({ z: 'opp', p: k }); });
  for (let i = 0; i < 4; i++) d.push({ z: 'tab', i });
  return d;
}
function moveFor(src, dst) {
  if (src.z === 'tab' && dst.z === 'tab') return { t: 'move', from: { z: 'col', i: src.i }, to: dst };
  return { t: 'move', from: src, to: dst };
}
const dkey = (d) => (d.z === 'opp' ? 'opp' + d.p : d.z === 'tab' ? 'tab' + d.i : d.z);
function targets() {
  if (!sel || !myTurn()) return new Set();
  const me = mySeat();
  return new Set(dstList(me).filter((d) => !CP.check(S, me, moveFor(sel, d))).map(dkey));
}
const selCard = () => (sel ? (sel.z === 'up' ? S.up : sel.z === 'waste' ? top(S.players[mySeat()].waste) : top(S.tab[sel.i])) : null);
const pileTxt = (n) => `${n} card${n === 1 ? '' : 's'}`;

function sizeCards() {
  const W = $('table').clientWidth - 20, H = innerHeight, land = innerWidth > innerHeight * 1.05;
  // Wide and short (a phone on its side): the Ace piles go in one line next to the rows.
  let cw = land ? Math.min(Math.floor(W / 8.6), Math.floor(H * 0.125), Math.floor((H - 190) / 5.1)) : Math.min(Math.floor(W / 5), Math.floor(H * 0.085));
  const flat = land && cw < 70;
  if (flat) cw = Math.min(Math.floor(W / 9.8), Math.floor((H - 150) / 4.6));
  cw = Math.max(40, Math.min(112, cw));
  $('mid').classList.toggle('flat', flat);
  const nOpp = S ? S.players.length - 1 : 1;
  const ow = Math.max(34, Math.min(Math.round(cw * (land ? 0.66 : 0.6)), Math.floor((W / nOpp - 70) / 2.6)));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  document.documentElement.style.setProperty('--ow', ow + 'px');
  return cw;
}

// Who did what last, in words.
function lastTxt() {
  const L = S.last, me = mySeat();
  if (!L) return '';
  const who = L.seat === me ? 'You' : esc(S.players[L.seat].name);
  if (L.t === 'draw') return `${who} turned over ${L.seat === me ? 'a deck card' : 'a card'}${L.flip ? ' (the pile was turned over to make a new deck)' : ''}.`;
  if (L.t === 'join') return `${who} moved a whole row onto another row.`;
  const c = cardTxt(L.card);
  switch (L.to.z) {
    case 'found': return `${who} put the ${c} on its Ace pile. 🏁`;
    case 'opp': return `${who} gave ${L.to.p === me ? '<b>you</b>' : esc(S.players[L.to.p].name)} the ${c}! 🎁`;
    case 'tab': return `${who} put the ${c} in a row.`;
    case 'own': return L.end ? `${who} put the ${c} on ${L.seat === me ? 'your' : 'their'} own pile. Turn over!` : `${who} put the ${c} on ${L.seat === me ? 'your' : 'their'} own pile and ${L.seat === me ? 'keep' : 'keeps'} going.`;
  }
  return '';
}
// Was this spot where the last card landed? (for a little pop)
function landedAt(key) {
  const L = S.last;
  if (!L || L.t === 'draw') return false;
  const to = L.to.z === 'own' ? 'pile' + L.seat : L.to.z === 'opp' ? 'pile' + L.to.p : L.to.z === 'found' ? 'found' + CP.suit(L.card) : 'tab' + L.to.i;
  return to === key;
}
let popped = -1;

function render() {
  renderMain(); renderMedia(); renderHostTools();
  if (practice) coach.show(practiceTip()); else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // the usageGame call counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('chinese-patience', S.id, lengthGuess(S.opts || DEFAULTS, S.players.length, S.turnTime || 0), S.startedAt, { skip: !!S.resumed });
}
function renderMain() {
  renderHeader();
  if (!S) {
    for (const id of ['opps', 'found', 'tab', 'feed', 'msg', 'me']) $(id).innerHTML = '';
    if (!ui && !NET.lobby && !online()) ui = 'menu';
    renderModal(); return;
  }
  const cw = sizeCards();
  checkShout();
  moveSounds();
  // 👀 a watcher (no seat) sees the table from player 1's side: vk is the seat drawn at the bottom
  const W = watching(), me = mySeat(), vk = W ? 0 : me, P = S.players[vk], playing = S.phase === 'play', mine = myTurn();
  wantAvatars(S.players.map((p) => p.userId));
  // In the usual rules a turned deck card must be played before anything else, so pick it up for them.
  if (mine && !S.opts.peek && S.up != null && !sel) sel = { z: 'up' };
  if (sel && selCard() == null) sel = null;
  const T = targets(), sc = selCard();
  // Your own pile is always allowed for a turned card, but only glow it when nothing else fits.
  const glowT = new Set(T); if (glowT.size > 1) glowT.delete('own');
  const hintKey = hintMove && hintMove.t === 'move' ? dkey(hintMove.to) : null;
  const pop = S.last && S.last.n !== popped ? S.last.n : null;
  popped = S.last ? S.last.n : -1;
  const popCls = (key) => (pop != null && landedAt(key) ? 'pop' : '');
  const tgtCls = (key) => `${glowT.has(key) ? 'tgt' : ''} ${hintKey === key ? 'hintTgt' : ''}`;

  // other players across the top
  const order = []; for (let i = 1; i < S.players.length; i++) order.push((vk + i) % S.players.length);
  $('opps').innerHTML = order.map((k) => {
    const p = S.players[k], cur = playing && S.cur === k, w = top(p.waste);
    return `<div class="opp ${cur ? 'cur' : ''}">
      <div class="who"><div class="av" data-vid="${k}">${pAv(p, k)}</div>
        <div class="nm">${esc(p.name)}${p.ai && !p.sub ? ` <span class="lv">${LEVEL_TXT[p.level].split(' ')[1]}</span>` : ''}${p.away ? ' <span class="away">away</span>' : ''}${online() ? mediaTags(p) : ''}</div>
        <div class="left">${CP.cardsLeft(S, k)} <small>cards left</small></div></div>
      <div class="pile"><div class="deck sm ${p.stock.length ? '' : 'empty'}">${p.stock.length ? `<span>${p.stock.length}</span>` : ''}</div><div class="lab">Deck</div></div>
      <div class="pile" data-a="opp" data-v="${k}"><div class="spot sm ${tgtCls('opp' + k)}">${w != null ? cardHTML(w, popCls('pile' + k)) : '<span class="hole">pile</span>'}</div><div class="lab">Pile · ${p.waste.length}</div></div>
      ${cur && S.up != null ? `<div class="pile"><div class="spot sm">${cardHTML(S.up, 'turned')}</div><div class="lab">Turned</div></div>` : ''}
    </div>`;
  }).join('');

  // the four Ace piles
  $('found').innerHTML = [0, 1, 2, 3].map((s) => {
    const r = S.found[s], key = 'found' + s;
    const tgt = T.has('found') && sc != null && CP.suit(sc) === s ? 'tgt' : '';
    const hint = hintKey === 'found' && CP.suit(hintCard()) === s ? 'hintTgt' : '';
    return `<div class="spot fnd ${tgt} ${hint}" data-a="found" data-v="${s}">${r ? cardHTML(s * 13 + r - 1, popCls(key)) : `<span class="hole ${s === 1 || s === 2 ? 'rd' : ''}">A${CP.SUITS[s]}</span>`}</div>`;
  }).join('');

  // the four rows
  const tabEl = $('tab'), h = Math.max(tabEl.clientHeight, cw * 1.4 + 20), ch = cw * 1.4;
  $('tab').innerHTML = S.tab.map((col, i) => {
    const off = col.length > 1 ? Math.max(8, Math.min(cw * 0.46, (h - ch - 6) / (col.length - 1))) : 0;
    const picked = sel && sel.z === 'tab' && sel.i === i;
    const hintSrc = hintMove && hintMove.t === 'move' && (hintMove.from.z === 'tab' || hintMove.from.z === 'col') && hintMove.from.i === i;
    return `<div class="col ${tgtCls('tab' + i)} ${picked ? 'picked' : ''} ${hintSrc && !picked ? 'hintSrc' : ''}" data-a="tab" data-v="${i}">
      ${col.length ? col.map((c, j) => cardHTML(c, `${j === col.length - 1 ? popCls('tab' + i) : ''}`, `style="top:${Math.round(j * off)}px"`)).join('') : '<div class="spot empty"><span class="hole">empty</span></div>'}</div>`;
  }).join('');

  $('feed').innerHTML = lastTxt();

  // message for me
  let msg = '';
  if (!playing) msg = `🏆 ${S.winner === me ? 'You win!' : esc(S.players[S.winner].name) + ' wins!'}`;
  else if (mine) {
    const free = !S.opts.peek && S.up == null;
    if (hintMove && hintMove.t === 'draw') msg = '💡 Nothing to move. Tap your deck to turn over a card!';
    else if (hintMove) msg = '💡 Move the card with blue dashes to the spot with blue dashes.';
    else if (sel && sel.z === 'up' && T.size === 1 && T.has('own')) msg = `😕 The ${cardTxt(S.up)} doesn’t fit anywhere. Put it on your pile (that ends your turn).`;
    else if (sel && sel.z === 'up' && T.has('found') && S.opts.must !== 'never') msg = `🏁 The ${cardTxt(S.up)} goes on its Ace pile!`;
    else if (sel && T.size) msg = `👉 Now tap where the ${cardTxt(sc)} goes. The spots that glow fit!`;
    else if (sel) msg = `🤔 The ${cardTxt(sc)} can’t go anywhere right now.`;
    else if (free) msg = '👉 Your turn! Move cards, or tap your deck to turn one over.';
    else msg = `👉 Your turn! Tap a card to move it. Your turned card is the ${cardTxt(S.up)}.`;
  } else {
    const p = S.players[S.cur];
    if (p.away && !p.ai) msg = `💤 ${esc(p.name)} left. Waiting for them to come back…`;
    else msg = `⏳ ${esc(p.name)} is ${p.ai ? 'thinking' : 'playing'}…`;
  }
  $('msg').innerHTML = msg;

  // my things
  const w = top(P.waste), drawOK = mine && !CP.check(S, me, { t: 'draw' });
  const noMoves = drawOK && CP.legalMoves(S, me).length === 1;
  const hintDeck = hintMove && hintMove.t === 'draw';
  const awayCur = playing && NET.mode === 'host' && S.players[S.cur].away && !S.players[S.cur].ai;
  $('me').innerHTML = W ? `
    <div class="mebox ${playing && S.cur === vk ? 'cur' : ''}"><span class="meav" data-vid="${vk}">${pAv(P, vk)}</span><span><b>${esc(P.name)}</b>${P.away ? ' <span class="away">away</span>' : ''}${online() ? mediaTags(P) : ''}<br><span class="left">${CP.cardsLeft(S, vk)}</span> <small>cards left</small></span></div>
    <div class="pile"><div class="deck ${P.stock.length ? '' : 'empty'}">${P.stock.length ? `<span>${P.stock.length}</span>` : ''}</div><div class="lab">Deck</div></div>
    <div class="pile"><div class="spot">${playing && S.cur === vk && S.up != null ? cardHTML(S.up, 'turned') : '<span class="hole">turned<br>card</span>'}</div><div class="lab">Turned</div></div>
    <div class="pile"><div class="spot">${w != null ? cardHTML(w, popCls('pile' + vk)) : '<span class="hole">pile</span>'}</div><div class="lab">Pile · ${P.waste.length}</div></div>
    <div class="btns"><span class="watchnote">👀 Watching</span></div>` : `
    <div class="mebox ${playing && S.cur === me ? 'cur' : ''}"><span class="meav" data-vid="${me}">${pAv(P, me)}</span><span><b>${esc(P.name)}</b>${online() ? mediaTags(P) : ''}<br><span class="left">${CP.cardsLeft(S, me)}</span> <small>cards left</small></span></div>
    <div class="pile" data-a="deck"><div class="deck ${P.stock.length ? '' : 'empty'} ${drawOK && (noMoves || hintDeck) ? 'glow' : ''} ${hintDeck ? 'hintTgt' : ''}">${P.stock.length ? `<span>${P.stock.length}</span>` : P.waste.length ? '<span class="flip">🔄</span>' : ''}</div><div class="lab">My deck</div></div>
    <div class="pile" data-a="up"><div class="spot ${sel && sel.z === 'up' ? 'picked' : ''} ${hintMove?.from?.z === 'up' && !(sel && sel.z === 'up') ? 'hintSrc' : ''}">${mine && S.up != null ? cardHTML(S.up, 'turned') : '<span class="hole">turned<br>card</span>'}</div><div class="lab">Turned</div></div>
    <div class="pile" data-a="pile"><div class="spot ${tgtCls('own')} ${sel && sel.z === 'waste' ? 'picked' : ''} ${hintMove?.from?.z === 'waste' && !(sel && sel.z === 'waste') ? 'hintSrc' : ''}">${w != null ? cardHTML(w, popCls('pile' + me)) : '<span class="hole">my<br>pile</span>'}</div><div class="lab">My pile · ${P.waste.length}</div></div>
    <div class="btns">
      <button class="btn" data-a="hint" ${mine ? '' : 'disabled'}>💡 Hint</button>
      ${awayCur ? `<button class="btn gray small" data-a="takeover" data-v="${S.cur}">🤖 Computer plays for ${esc(S.players[S.cur].name)}</button>` : ''}
    </div>`;
  renderModal();
}
function hintCard() {
  if (!hintMove || hintMove.t !== 'move') return null;
  const f = hintMove.from;
  return f.z === 'up' ? S.up : f.z === 'waste' ? top(S.players[mySeat()].waste) : top(S.tab[f.i]);
}

function renderHeader() {
  let st = '';
  if (S) {
    const done = S.found.reduce((a, b) => a + b, 0);
    st = S.phase === 'play' ? `Turn ${S.turns + 1} · 🏁 ${done} of 52 on the Ace piles` : 'Game over';
  } else if (NET.lobby) st = 'Waiting for players…';
  $('status').textContent = st;
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('scoreBtn').style.display = S ? '' : 'none';
}

// The pop-up on top of the table, if any.
function renderModal() {
  let h = '', wide = false;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
  else if (S && holding()) h = waitHTML(S.players.filter((p) => (!p.ai || p.sub)).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (NET.lost && online()) {
    h = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn go" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  } else if (ui === 'menu') h = menuHTML();
  else if (ui === 'offline') h = offlineHTML();
  else if (ui === 'online') h = onlineHTML();
  else if (ui === 'stats') { h = statsHTML(); wide = true; }
  else if (ui === 'help') { h = helpHTML(); wide = true; }
  else if (ui === 'scores') { h = scoresHTML(); wide = true; }
  else if (ui === 'confirmNew') h = `<h2>Start a new game?</h2><p>Your game in progress will be lost.</p><div class="row"><button class="btn gray" data-a="go" data-v="offline">↩️ No</button><button class="btn go" data-a="startNow">✅ Yes, new game</button></div>`;
  else if (ui === 'confirmLeave') h = `${gameNameTag('🐉 Chinese Patience')}<h2>Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : 'You can come back with the same room code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn go" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmOwn') h = `<h2>🤔 End your turn?</h2><p>The ${S && S.up != null ? cardTxt(S.up) : 'card'} fits somewhere else! Putting it on your own pile ends your turn.</p><div class="row"><button class="btn gray" data-a="close">↩️ Go back</button><button class="btn go" data-a="ownNow">✅ Yes, end my turn</button></div>`;
  else if (NET.lobby && !S) h = lobbyHTML();
  else if (S && S.phase === 'over' && Date.now() >= shoutUntil) { h = resultHTML(); wide = true; }
  const ov = $('overlay');
  ov.classList.toggle('show', !!h);
  const m = $('modal');
  m.classList.toggle('wide', wide);
  if (m.dataset.html !== h) {
    const f = document.activeElement?.dataset?.f, pos = document.activeElement?.selectionStart;
    m.innerHTML = h; m.dataset.html = h;
    if (f) { const el = m.querySelector(`[data-f="${f}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* */ } } }
  }
}

function resultHTML() {
  const r = S.result, me = mySeat(), ps = S.players;
  const banner = `🏆 ${S.winner === me ? 'You win' : esc(ps[S.winner].name) + ' wins'}!`;
  const order = ps.map((p, k) => k).sort((a, b) => r.places[a] - r.places[b]);
  const rows = order.map((k) => {
    const p = ps[k];
    return `<tr class="${k === S.winner ? 'win' : ''}"><td>${placeTxt(r.places[k])}</td><td>${pAv(p, k)} ${esc(p.name)}${k === me ? ' <span class="you">you</span>' : ''}</td>
      <td><b style="font-size:22px">${r.left[k]}</b></td><td>${p.stats.found}</td><td>${p.stats.loaded}</td><td>${p.stats.got}</td></tr>`;
  }).join('');
  let btns;
  if (NET.mode === 'client') btns = again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>';
  else if (NET.mode === 'host') btns = again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>';
  else btns = '<div class="row"><button class="btn gray" data-a="go" data-v="menu">☰ Menu</button><button class="btn go" data-a="again">🔁 Play again</button></div>';
  if (!watching()) btns = friendButton(S.players) + btns;   // 👥 ask the other players to be friends
  return `<div class="banner">${banner}</div>
    ${r.timeUp ? `<p class="note">⏰ That went on for ${CP.MAX_TURNS} turns, so whoever had the fewest cards wins.</p>` : ''}
    <table class="res"><tr><th></th><th>Player</th><th>🂠 Cards left</th><th>🏁 On Ace piles</th><th>🎁 Gave</th><th>📥 Got</th></tr>${rows}</table>
    ${watching() ? '' : reportNote()}${btns}`;
}

function scoresHTML() {
  const ps = S.players, tally = S.tally || [];
  const head = `<tr><th>Game</th>${ps.map((p, k) => `<th>${pAv(p, k)} ${esc(p.name)}</th>`).join('')}</tr>`;
  const rows = tally.map((g, i) => `<tr><td>${i + 1}</td>${ps.map((p, k) => `<td>${k === g.winner ? '🏆' : `${g.left[k]} left`}</td>`).join('')}</tr>`).join('');
  const wins = ps.map((p, k) => tally.filter((g) => g.winner === k).length);
  const now = ps.map((p, k) => CP.cardsLeft(S, k));
  return `<h2>📋 Scores</h2><table class="res">${head}${rows}
    <tr><td><b>Now</b></td>${now.map((n) => `<td><b>${n}</b> cards</td>`).join('')}</tr>
    ${tally.length ? `<tr><td><b>Wins</b></td>${wins.map((n) => `<td><b>${n}</b></td>`).join('')}</tr>` : ''}</table>
    <p class="soft">Get rid of all your cards to win. ${rulesHTML(S.opts, false)}</p>
    <div class="row"><button class="btn go" data-a="close">👍 OK</button></div>`;
}

function menuHTML() {
  const bots = S ? S.players.filter((p) => p.ai).length : 0;
  return `<div class="setup menu"><h2 class="title">🐉 Chinese Patience</h2><p class="soft">Race to get rid of all your cards. Build the Ace piles, and give your cards to the other players!</p>
    ${accountHTML()}
    ${inProgress() ? `<button class="big go" data-a="continue">▶️ Continue your game<small>vs ${bots} computer${bots > 1 ? 's' : ''} · turn ${S.turns + 1}</small></button>` : ''}
    <div class="menugrid">
      <button class="big" data-a="go" data-v="offline">🤖 Play the computer<small>Up to 3 computer players</small></button>
      <button class="big" data-a="go" data-v="online">🌐 Play online<small>Everyone on their own device</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice turn that shows you what to do</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div></div>`;
}

const OPTS = [
  ['equal', '🟰 Same number on piles', [[true, 'On'], [false, 'Off']]],
  ['must', '🏁 Must go on Ace pile', [['stock', 'Deck card'], ['all', 'Any card'], ['never', 'Never']]],
  ['peek', '👀 Deck card always showing', [[true, 'On'], [false, 'Off']]],
  ['ownFit', '♻️ Fits my pile = keep going', [[true, 'On'], [false, 'Off']]],
];
// What each rule means, for the pop-up when someone taps it (in the waiting room and when setting up).
const OPT_HELP = {
  equal: 'When this is On, you can also give a card to another player’s pile if it has the same number as their top card, even if the suit is different. When it’s Off, it has to be the same suit and one up or one down.',
  must: 'Deck card: when you turn over a deck card that fits on an Ace pile, it has to go there.\nAny card: every card that fits on an Ace pile has to go there, even from your pile or a row.\nNever: you can always choose where a card goes.',
  peek: 'When this is On, your next deck card is always turned over, and you can play it whenever you like. When it’s Off, you only turn it over when you tap your deck.',
  ownFit: 'When this is On, a turned card that fits on your own pile (same suit, one up or one down) goes there and you keep playing. When it’s Off, putting a card on your own pile ends your turn.',
};
const optValue = (k, v) => (OPTS.find((o) => o[0] === k)?.[2].find((c) => c[0] === v) || [, '?'])[1];
function rulesHTML(opts, editable, action) {
  if (!editable) {
    return `Rules: same number on piles ${opts.equal ? 'on' : 'off'} · must go on Ace pile: ${{ stock: 'deck card', all: 'any card', never: 'never' }[opts.must]} · deck card always showing ${opts.peek ? 'on' : 'off'} · fits my pile = keep going ${opts.ownFit ? 'on' : 'off'}.`;
  }
  return '<h4>📏 Rules <button class="link" data-a="help">what do these mean?</button></h4>' + OPTS.map(([k, label, ch]) => `<div class="opt"><span class="ol">${tip(label, OPT_HELP[k])}</span>
    ${ch.map(([v, t]) => `<button class="chip ${opts[k] === v ? 'on' : ''}" data-a="${action}" data-v="${k}:${v}">${t}</button>`).join('')}</div>`).join('');
}
function offlineHTML() {
  const bots = setup.bots.map((lv, i) => `<div class="botc"><div class="av">${BOTS[i].av}</div><b>${BOTS[i].name}</b>
    <button class="lvl ${lv}" data-a="botLevel" data-v="${i}">${LEVEL_TXT[lv]}</button></div>`).join('');
  return `<div class="setup"><h2>🤖 Play the computer</h2>
    <div class="prow"><span class="lab2">Your name</span><input data-f="soloName" value="${esc(setup.name || myName())}" maxlength="14" placeholder="Name"></div>
    <div class="step"><span>Computers</span><button data-a="bots" data-v="-1" aria-label="Fewer">−</button><span class="v">${setup.bots.length}</span><button data-a="bots" data-v="1" aria-label="More">+</button></div>
    <div class="bots">${bots}</div>
    <p class="soft" style="font-size:14px">Tap a level to change it. It’s best with 1 or 2 computers.</p>
    ${rulesHTML(setup.opts, true, 'soloOpt')}
    ${account.user ? `<p class="soft" style="font-size:15px">📊 This game will count in ${esc(account.user.name)}’s stats.</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button>
      <button class="btn go" data-a="start">▶️ ${inProgress() ? 'Start a new game' : 'Start!'}</button></div></div>`;
}
function onlineHTML() {
  return `<div class="setup"><h2>🌐 Play online</h2>
    <p>2 to 4 people, each on their own device. The host can add computers to empty seats.</p>
    ${account.user ? `<div class="acct">${avatarHTML(account.user.id, '🙂')} Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
// ⏱ How long a game takes (pinochle/js/gametime.js learns from real games and fixes this guess).
// From computer games: about 50 − 4 × players turns in all (fewer with "same number"), and about 4 moves a turn
// (fewer with the deck card always showing). A person takes about 4 seconds a move, and a turn can't go past the turn timer.
function lengthGuess(o, players, turnTime) {
  const turns = Math.max(15, (50 - 4 * players) * (o.equal ? 1 - 0.1 * (players - 1) : 1));
  const movesPerTurn = o.peek ? 2.6 : 4.3;
  const turnSec = Math.min(movesPerTurn * 4 + 3, turnTime ? turnTime * 0.7 : Infinity);
  return {
    minutes: turns * turnSec / 60, players,
    key: `equal=${o.equal ? 1 : 0}|must=${o.must || 'stock'}|peek=${o.peek ? 1 : 0}|own=${o.ownFit ? 1 : 0}|turn=${turnTime || 0}`,
    how: `About ${Math.round(turns)} turns in all with ${players} players, about ${Math.round(turnSec)} seconds each. More players or "Same number on piles" makes it a bit shorter.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host';
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="prow lob"><span class="meav" data-vid="${i}">${avatarHTML(x.userId, PEOPLE_AV[i % PEOPLE_AV.length])}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  return `<div class="setup">${gameNameTag('🐉 Chinese Patience')}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${rows}${bots.html({ host, people: L.length })}</div>${media}
    ${watchLobbyHTML()}
    ${timeEstimate('chinese-patience', lengthGuess(NET.opts, Math.max(2, L.length + bots.list.length), NET.turnTime || 0))}
    ${turnTimeHTML(host)}
    ${L.length + bots.list.length < MAX_PLAYERS ? `<p class="soft">Room for ${MAX_PLAYERS - L.length - bots.list.length} more.</p>` : `<p class="soft">The room is full.${bots.list.length ? ' Someone who joins takes a computer’s seat.' : ''}</p>`}
    ${host ? `<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">You need at least 2 people.</p>' : ''}`
      : '<p class="soft">⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>'}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${host ? rulesHTML(NET.opts, true, 'onlineOpt') : settingsList([{ label: '⏱️ Time for each turn', value: turnLabel(), text: TURN_HELP },
      ...OPTS.map(([k, label]) => ({ label, value: optValue(k, NET.opts[k]), text: OPT_HELP[k] }))], '📏 Rules')}</div>`;
}

function helpHTML() {
  const c = (r, s) => s * 13 + r - 1; // s: 0 ♠ 1 ♥ 2 ♦ 3 ♣
  const ex = (cards, after = '') => `<div class="ex">${cards.map((x) => (typeof x === 'string' ? `<span class="arrow">${x}</span>` : cardHTML(x))).join('')}${after}</div>`;
  const o = S ? S.opts : NET.lobby ? NET.opts : setup.opts;
  return `<div class="help"><h2 style="text-align:center">❓ How to play Chinese Patience</h2>
    <h3>🎯 The goal</h3>
    <p>Everyone gets a face-down <b>deck</b> of cards. Be the <b>first to get rid of all your cards</b>: your deck and your own pile.</p>
    <h3>🏁 Ace piles</h3>
    <p>Start an Ace pile with an Ace, then add the 2, 3, 4… of the <b>same suit</b>, all the way up to the King.</p>
    ${ex([c(1, 1), '→', c(2, 1), '→', c(3, 1)], '<span class="ok">✅</span>')}
    <h3>🪜 The rows</h3>
    <p>In the four rows in the middle, each card goes under one that is <b>one higher</b> and the <b>other colour</b>:</p>
    ${ex([c(9, 0), c(8, 1), c(7, 3)], '<span class="ok">✅ black 9, red 8, black 7</span>')}
    <p>Any card can go in an <b>empty</b> row. Only the bottom card of a row can move (to an Ace pile or someone’s pile), or you can move a <b>whole row</b> under a card where its top card fits.</p>
    <h3>🎁 Give cards away!</h3>
    <p>You can put a card on <b>another player’s pile</b> if it’s the <b>same suit</b> and <b>one up or one down</b>${o.equal ? ', or the <b>same number</b> (that rule is on)' : ''}:</p>
    ${ex([c(6, 2), '👈 their pile', c(5, 2), '<span class="ok">✅</span>', c(7, 2), '<span class="ok">✅</span>'])}
    <h3>👉 Your turn</h3>
    <p>1️⃣ Tap a card (the top of your pile, or the bottom of a row), then tap where it goes. Spots that fit <b>glow</b>.</p>
    <p>2️⃣ When you’re done, tap <b>your deck</b> to turn a card over. ${o.must === 'stock' ? 'If it fits an Ace pile, it <b>has to</b> go there. ' : o.must === 'all' ? 'Any card that fits an Ace pile <b>has to</b> go there. ' : ''}Otherwise put it on an Ace pile, someone’s pile, or a row, and turn the next one.</p>
    <p>3️⃣ When a turned card <b>doesn’t fit anywhere</b>, put it on <b>your own pile</b>. That ends your turn.${o.ownFit ? ' (With the ♻️ rule, if it fits on your own pile you keep going!)' : ''}</p>
    <p>🔄 When your deck runs out, your pile flips over and becomes your new deck.</p>
    <h3>📏 Rule choices</h3>
    <p>🟰 <b>Same number on piles</b>: you can also give a card with the same number as the top of someone’s pile.</p>
    <p>🏁 <b>Must go on Ace pile</b>: a turned deck card (or any card) that fits an Ace pile has to go there.</p>
    <p>👀 <b>Deck card always showing</b>: your next deck card is turned over all the time, and you can play it whenever you like.</p>
    <p>♻️ <b>Fits my pile = keep going</b>: a turned card that fits on your own pile goes there and you carry on.</p>
    <h3>💡 Tips</h3>
    <p>Before you turn a deck card, look for moves from your pile and the rows. Moving a whole row makes an <b>empty space</b> for your next card. Tap 💡 Hint if you’re stuck!</p>
    <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
function pick(src) {
  if (!S || S.phase !== 'play') return;
  if (!myTurn()) { toast(`Wait for your turn. ${S.players[S.cur].name} is playing.`); return; }
  if (!S.opts.peek && S.up != null && src.z !== 'up') { toast('First put your turned card somewhere.'); sel = { z: 'up' }; render(); return; }
  if (sel && sel.z === src.z && sel.i === src.i) { sel = null; hintMove = null; render(); return; }
  sel = src; hintMove = null;
  const T = targets();
  if (!T.size) toast(src.z === 'tab' ? 'That card can’t move right now.' : `The ${CP.name(selCard())} can’t go anywhere right now.`);
  render();
}
function drop(dst) {
  if (!S || S.phase !== 'play') return;
  if (!myTurn()) { toast(`Wait for your turn. ${S.players[S.cur].name} is playing.`); return; }
  if (!sel) { toast('First tap a card to pick it up, then tap where it goes.'); return; }
  const me = mySeat(), m = moveFor(sel, dst), err = CP.check(S, me, m);
  if (err) { toast(err); return; }
  if (dst.z === 'own') {
    // It's allowed, but warn if the card fits somewhere else.
    const other = dstList(me).some((d) => d.z !== 'own' && !CP.check(S, me, moveFor(sel, d)));
    if (other) { ui = 'confirmOwn'; render(); return; }
  }
  doAction(m);
}
async function act(a, v) {
  const n = +v;
  if (watching() && ['deck', 'up', 'pile', 'tab', 'found', 'opp', 'ownNow', 'hint', 'takeover'].includes(a)) return; // 👀 watchers can't play
  if (practice && ['deck', 'up', 'pile', 'tab', 'found', 'opp', 'ownNow', 'hint', 'takeover'].includes(a) && !practiceAllows(a, v)) return;
  switch (a) {
    case 'practice': startPractice(); return;
    case 'deck': {
      if (!S || S.phase !== 'play') return;
      if (!myTurn()) { toast(`Wait for your turn. ${S.players[S.cur].name} is playing.`); return; }
      const err = CP.check(S, mySeat(), { t: 'draw' });
      if (err) { toast(err); if (S.up != null) { sel = { z: 'up' }; render(); } return; }
      doAction({ t: 'draw' });
      return;
    }
    case 'up': if (S && myTurn() && S.up != null) pick({ z: 'up' }); return;
    case 'pile': {
      if (!S || S.phase !== 'play') return;
      if (sel && sel.z === 'up') { drop({ z: 'own' }); return; }
      if (!S.players[mySeat()].waste.length) { toast('Your pile is empty.'); return; }
      pick({ z: 'waste' }); return;
    }
    case 'tab': {
      if (!S || S.phase !== 'play') return;
      if (sel && myTurn() && !(sel.z === 'tab' && sel.i === n)) {
        const me = mySeat(), m = moveFor(sel, { z: 'tab', i: n });
        if (!CP.check(S, me, m)) { doAction(m); return; }
        if (!S.tab[n].length || sel.z !== 'tab') { drop({ z: 'tab', i: n }); return; }
      }
      if (!S.tab[n].length) { if (myTurn()) toast('Pick up a card first, then tap here to put it in the empty row.'); return; }
      pick({ z: 'tab', i: n }); return;
    }
    case 'found': drop({ z: 'found' }); return;
    case 'opp': drop({ z: 'opp', p: n }); return;
    case 'ownNow': ui = null; if (myTurn() && sel) doAction(moveFor(sel, { z: 'own' })); else render(); return;
    case 'hint': {
      if (!myTurn()) return;
      hintMove = CP.hint(S, mySeat());
      if (hintMove && hintMove.t === 'move') {
        const f = hintMove.from;
        sel = f.z === 'col' ? { z: 'tab', i: f.i } : { ...f };
      } else sel = null;
      render(); return;
    }
    case 'again': {
      const cfg = S.players.map((p) => ({ name: p.name, ai: p.ai, level: p.level, userId: p.userId }));
      const avs = S.players.map((p) => p.av);
      const tally = [...(S.tally || []), { winner: S.winner, left: S.result.left }].slice(-30);
      S = CP.newGame(cfg, S.opts, S.dealer + 1); S.players.forEach((p, k) => { p.av = avs[k]; });
      S.tally = tally;
      sel = null; hintMove = null; ui = null; lastReport = ''; pump(); return;
    }
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.turnTime = n; setup.turnTime = n;
      try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* */ }
      pump(); return;
    case 'takeover': {
      if (NET.mode !== 'host' || !S) return;
      const p = S.players[n];
      if (p && p.away && !p.ai) { p.ai = true; p.sub = true; p.level = 'medium'; toast(`🤖 A computer plays for ${p.name} until they come back.`); pump(); }
      return;
    }
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ui === 'help' && !NET.lobby && ['menu', 'offline', 'online'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v !== 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'continue': ui = null; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'bots': {
      const k = Math.max(1, Math.min(3, setup.bots.length + n));
      while (setup.bots.length < k) setup.bots.push('medium');
      setup.bots.length = k; render(); return;
    }
    case 'botLevel': setup.bots[n] = LEVELS[(LEVELS.indexOf(setup.bots[n]) + 1) % 3]; render(); return;
    case 'soloOpt': case 'onlineOpt': {
      const [k, x] = v.split(':');
      const o = a === 'soloOpt' ? setup.opts : NET.opts;
      if (a === 'onlineOpt' && NET.mode !== 'host') return;
      o[k] = x === 'true' ? true : x === 'false' ? false : x;
      if (a === 'onlineOpt') pump(); else render();
      return;
    }
    case 'start': if (inProgress()) { ui = 'confirmNew'; render(); return; } return act('startNow');
    case 'startNow': {
      setup.name = (setup.name || myName() || 'Player').trim().slice(0, 14) || 'Player';
      localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
      const cfg = [{ name: setup.name, ai: false, userId: account.user?.id || null },
        ...setup.bots.map((lv, i) => ({ name: BOTS[i].name, ai: true, level: lv }))];
      S = CP.newGame(cfg, setup.opts);
      S.players[0].av = '🙂';
      S.players.slice(1).forEach((p, i) => { p.av = BOTS[i].av; });
      ui = null; sel = null; hintMove = null; lastReport = ''; seenMove = -1; pump(); return;
    }
    case 'scores': ui = 'scores'; render(); return;
    // online
    case 'host': rememberName(); hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { const q0 = new URLSearchParams(location.search); retries = 0; clearTimeout(retryTimer); joinGame(NET.code || q0.get('join') || q0.get('watch'), NET.watching || (!NET.code && !!q0.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'pauseAsk': case 'pauseYes': ui = null; doAction({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (NET.mode === 'host' && S?.pause?.failed) { S.pause = null; pump(); return; }
      doAction({ t: 'pause', ok: false }); return;
    case 'goNow': if (NET.mode === 'host' && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { doAction({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'leave': ui = null; clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Chinese Patience', text: `Join my Chinese Patience game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'botSeat': if (NET.mode === 'host' && NET.lobby && !S && bots.act(v, NET.lobby.length)) pump(); return;
    case 'lobbyAgain': backToLobby(); return;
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
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f === 'soloName') setup.name = e.target.value;
  else if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
onAvatars(() => render());
$('scoreBtn').onclick = () => act('scores');
$('menuBtn').onclick = () => { if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
addEventListener('resize', render);
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin a room from a link, or resume this device's game.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY), saved = loadJSON(KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  ui = 'online'; openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  ui = 'online'; render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  ui = 'online'; form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) { // 👀 a watch link
  ui = 'online'; form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else {
  if (saved && saved.v === 1 && saved.phase !== 'over') S = saved;
  ui = startScreen(S);   // the way you played last
  pump();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__cp = { get S() { return S; }, set S(v) { S = v; }, pump, NET, act, get practice() { return practice; } };
