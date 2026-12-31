// Casino screen, controls, online play and stats. The rules live in engine.js (window.CasinoEngine).
// Offline: you against 1–3 computer players. Online: the host's browser runs the game and the others
// connect to it over PeerJS (like Pinochle and Tile Tycoon). Sign-in uses the same accounts.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// Camera and microphone: Pinochle's peer-to-peer Media class (each person calls every other person), as in Yaniv.
import { Media } from '../pinochle/js/media.js';
// Host tools: a turn time limit and the 👥 players panel (shared by the online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';

import { usageGame, startScreen } from '../pinochle/js/usage.js';
// 🎓 Practice round: a fixed deal with a coach that says what to tap (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, TURN_TIME_TEXT, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, nobody's cards).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 🤖 Computers the host can add to empty online seats (shared: pinochle/js/botseats.js).
import { BotSeats } from '../pinochle/js/botseats.js';
const E = window.CasinoEngine;
const KEY = 'casino.v1', ONLINE_KEY = 'casino.online.v1', SETUP_KEY = 'casino.setup';
const DONE_KEY = 'casino.reported', PENDING_KEY = 'casino.pendingReports', NAME_KEY = 'casino.name', TOKEN_KEY = 'casino.token';
const $ = (id) => document.getElementById(id);
const BOT_NAMES = ['Robo Rita', 'Bolt', 'Pixel'];
const LV = { easy: { label: 'Easy', icon: '🐣' }, medium: { label: 'Medium', icon: '🙂' }, hard: { label: 'Hard', icon: '🧠' } };
const SEAT_COLORS = ['#4dabf7', '#ff8787', '#ffd43b', '#8ce99a'];
const FACE = { J: '🤴', Q: '👸', K: '👑' };
const MAX_PLAYERS = 4;
const bots = new BotSeats({ max: MAX_PLAYERS, names: BOT_NAMES, avs: BOT_NAMES.map(() => '🤖') });

let S = null;                       // the game (on a joined device: the host's copy, other hands hidden)
let sel = { card: null, items: [] }; // what you've picked: one hand card and some table items
let hintMsg = '';
// Screen on top of the table: 'menu' | 'offline' | 'online' | 'stats' | 'help' | 'confirmNew' | 'confirmLeave' | null
let ui = null, uiBack = 'menu';
let statsView = null, timer = 0;
const setup = Object.assign({ name: '', bots: ['medium'], target: 21 }, loadJSON(SETUP_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// Online state. mode: 'offline', 'host' or 'client'.
// mates: with 2 people and 2 computers, whether the two people are partners (true) or on different teams.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, target: 21, mates: true, msg: '', busy: false, lost: false };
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
  // computer players (p.ai) are ones the host added; a seat the computer covers (p.away) is someone who has gone
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !p.remote && !p.ai, bot: !!p.ai, gone: !!p.away }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    lastReport = ''; backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, target: S?.target ?? NET.target, turnTime: S?.turnTime ?? NET.turnTime, bots: S ? S.players.filter((p) => p.ai).map((p) => p.ai) : bots.list, mates: NET.mates });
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
  ready: (st, k) => { st.players.forEach((p, i) => { if (!p.ai) p.remote = i !== k; }); Object.assign(st.players[k], { token: myToken, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
  left: (k) => kick(k),
});

/* ───────── host tools, so nobody gets stuck ───────── */
// The host picks a turn time limit in the lobby (2 minutes to start). When a person's turn runs out, the
// computer plays that card for them, and they play their next turn as normal. From 👥 the host can take a stuck
// player out: the computer plays their seat until they come back with the code.
NET.turnTime = okTurnTime(setup.turnTime) ? setup.turnTime : TURN_DEFAULT;
let moves = 0;        // host: counts moves, so every move restarts the clock
let turnUntil = 0;    // this device's clock time when the current turn runs out (0 = no clock)
const turnClock = new TurnClock({
  key: () => (NET.mode === 'host' && S && S.phase === 'play' && S.turnTime && !S.preview && !botPlays(S.turn) ? `${S.id}|${S.handNo}|${S.turn}|${moves}` : ''),
  seconds: () => S?.turnTime || 0,
  onTimeUp: turnTimeUp,
});
function turnTimeUp() {
  if (NET.mode !== 'host' || !S || S.phase !== 'play' || S.preview) return;
  if (holding()) return;
  const k = S.turn, p = S.players[k];
  if (botPlays(k)) return;
  try { E.apply(S, k, E.chooseMove(S, k, 'medium')); } catch (e) { console.warn('timed-out move failed', e); return; }
  moves++;
  S.log.push(`⏱️ Time’s up! The computer played for ${p.name}.`);
  pump();
}
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The computer plays their cards from now on.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && p.remote).map(([p, k]) => ({
      seat: k, name: p.name, avatar: pAvatar(p),
      status: p.away ? '🤖 the computer plays for them until they come back' : S.phase === 'play' && S.turn === k ? '👉 their turn' : '🙂 here',
      canKick: !p.away,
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
    pump(); return;
  }
  const p = S.players[k]; if (!p || !p.remote || p.away) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  S.log.push(`🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const on = online() && S && S.phase === 'play' && turnUntil && !S.preview && !botPlays(S.turn);
  tools.clock(on ? turnUntil : 0, on ? (S.turn === mySeat() ? 'Your turn' : S.players[S.turn].name) : '');
}
// What the host's settings mean, for the pop-up when someone taps one.
const TARGET_HELP = 'Hands keep going until someone has this many points. The first to get there wins. A bigger number makes a longer game. If two players tie at the top, you play another hand.';
const turnLabel = () => (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
function turnTimeHTML(host) {
  if (!host) return '';
  return `<div class="step"><span>${tip('⏱️ Turn time', TURN_TIME_TEXT)}</span><div class="seg">${TURN_TIMES.map(([v, t]) => `<button class="${NET.turnTime === v ? 'on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div></div>
    <p class="soft" style="font-size:14px">When time runs out, the computer plays that turn. 👥 lets you take out someone who’s stuck.</p>`;
}

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() {
  try {
    if (!S || practice) return;   // 🎓 a practice round is never saved
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);

/* ───────── who's who ───────── */
function mySeat() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const k = S.players.findIndex((p) => !p.ai);
  return k >= 0 ? k : null;
}
const botPlays = (k) => !!(S.players[k].ai || S.players[k].away);
const canAct = () => !!S && S.phase === 'play' && !S.preview && S.turn === mySeat() && !botPlays(S.turn);
const side = (k) => E.sideOf(S, k);
const colorOf = (k) => SEAT_COLORS[S.n === 4 ? k % 2 : k];
const pIcon = (p) => (p.ai ? '🤖' : p.away ? '💤' : '🙂');
// The player's avatar from their account, or the emoji above.
const pAvatar = (p) => (p.ai || p.away ? pIcon(p) : avatarHTML(p.userId, pIcon(p)));
function sideName(i) {
  const ks = S.players.map((_, k) => k).filter((k) => side(k) === i);
  return ks.map((k) => (k === mySeat() ? 'You' : S.players[k].name)).join(' & ');
}
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k].name);

/* ───────── game loop (on this device, or on the host) ───────── */
function pump() {
  if (NET.mode === 'host' && S) { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
  clearTimeout(timer); save(); broadcast(); render(); turnDing(); maybeReport();
  if (!S || NET.mode === 'client' || S.phase !== 'play' || holding()) return;
  const p = S.turn;
  if (!botPlays(p)) return;
  timer = setTimeout(function go() {
    if (!online() && ui) { timer = setTimeout(go, 400); return; } // offline: wait while a screen is open
    if (!S.preview) {
      // Show what the computer is about to do, then do it.
      S.preview = { seat: p, move: practice ? practiceBotMove(p) : E.chooseMove(S, p, S.players[p].ai || 'medium') };
      pump(); return;
    }
    const mv = S.preview.move; S.preview = null;
    try { E.apply(S, p, mv); } catch (e) { E.apply(S, p, E.chooseMove(S, p, 'medium')); }
    pump();
  }, S.preview ? 1500 : 650);
}

// A person's move. Returns an error message, or null when it worked.
function applyMove(seat, mv) {
  if (!S || S.phase !== 'play' || S.preview || S.turn !== seat || botPlays(seat)) return 'Not your turn.';
  if (!mv || typeof mv.card !== 'string' || !Array.isArray(mv.items) || mv.items.some((x) => typeof x !== 'string')) return 'Unknown move.';
  const m = { type: String(mv.type), card: mv.card, items: mv.items.slice(0, 20), value: Number.isInteger(mv.value) ? mv.value : undefined };
  const L = E.legal(S, seat, m);
  if (!L.ok) return L.why;
  E.apply(S, seat, m);
  moves++;
  pump();
  return null;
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
  const people = S.players.map((p) => ({ userId: p.ai ? null : p.userId, name: p.name }));
  try {
    await savePaused({ game: 'casino', label: '♦️ Casino', state, players: people,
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
  S = null; ui = 'paused'; sel = { card: null, items: [] };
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
  // the host is the one seat that isn't "remote"
  st.players.forEach((p, i) => { if (!p.ai) p.remote = i !== k; });
  Object.assign(st.players[k], { token: myToken, away: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id;
  st.resumed = true;   // ⏱ this game's clock includes the pause, so its length isn't sent
  delete st.pause;
  hostGame(st);
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => !p.ai && p.away;
const holding = () => backup.holding() || (NET.mode !== 'offline' && !!S?.resumeId && !S.goNow && S.players.some(awayPerson));
// When everyone is back, the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  if (!S.players.some(awayPerson)) {
    donePaused(S.resumeId); delete S.resumeId; delete S.goNow;
    S.log.push('Everyone is back! 🎉');
  }
}

function pauseSend(ok) {
  if (NET.mode === 'client') { NET.net.send({ t: 'pause', ok }); return; }
  const err = pauseAction(mySeat(), ok);
  if (err) toast(err);
}

function doMove(mv) {
  sel = { card: null, items: [] }; hintMsg = '';
  if (NET.mode === 'client') { NET.net.send({ t: 'move', mv }); render(); return; }
  const err = applyMove(mySeat(), mv);
  if (err) toast(err);
}
function nextHand() {
  if (NET.mode === 'client') { NET.net.send({ t: 'next' }); return; }
  if (S?.phase === 'handover') { E.nextHand(S); sel = { card: null, items: [] }; pump(); }
}


/* ───────── 🎓 practice round ─────────
   A short hand on a fixed deal: you against Rita. The coach (pinochle/js/coach.js) shows a match (5 takes 5), an
   add-up (7 takes 4 + 3), a build (6 on the 2 makes 8) and taking the build with your 8. Only the move the coach
   asks for works, nothing is saved or counted, and a game in progress comes back afterwards. */
const LESSON = {
  you: ['5H', '7S', '6C', '8C'], rita: ['2H', 'QH', 'AD', '10S'], table: ['5S', '4D', '3H', 'JC'],
  // your moves: the hand card, then the table cards (by card id; 'B' = your build)
  mine: [{ type: 'capture', card: '5H', items: ['5S'] }, { type: 'capture', card: '7S', items: ['4D', '3H'] },
    { type: 'build', card: '6C', items: ['2H'], value: 8 }, { type: 'capture', card: '8C', items: ['B'] }],
};
const INTRO = [
  { title: '🃏 Welcome to Casino!', body: '<p>Take cards from the table with the cards in your hand. Cards you take score points at the end!</p><p>🅰️ Ace = 1 · 2 to 10 = their number · J Q K have no number.</p>' },
  { title: 'Your turn: one card', body: '<p>On your turn, play <b>one</b> card from your hand:</p><p>✋ <b>Take</b> table cards that <b>match</b> it or <b>add up</b> to it,<br>🧱 <b>Build</b> a number to take next turn, or<br>⬇️ <b>Drop</b> it on the table.</p><p>Let’s play against <b>Rita</b> 🤖!</p>' },
];
let practice = null;   // { saved: the real game to bring back, intro: page }
const coach = new window.JGCoach({ name: '🃏 Casino', avoid: '#hand, #actions', onExit: () => endPractice() });
function startPractice() {
  clearTimeout(timer);
  practice = { saved: practice ? practice.saved : S, intro: 0 };
  S = E.newGame({ players: [{ name: setup.name || myName() || 'You' }, { name: 'Rita', ai: 'easy' }], target: 11 });
  const all = [...S.deck, ...S.hands.flat(), ...S.table.flatMap((t) => (t.kind === 'card' ? [t.card] : t.cards))];
  const card = (id) => all.find((c) => c.id === id);
  const used = [...LESSON.you, ...LESSON.rita, ...LESSON.table];
  S.dealer = 1; S.turn = 0;
  S.hands = [LESSON.you.map(card), LESSON.rita.map(card)];
  S.nextId = 1; S.table = LESSON.table.map((id) => ({ kind: 'card', id: 't' + S.nextId++, card: card(id) }));
  S.deck = all.filter((c) => !used.includes(c.id));
  S.log = ['Practice hand: you go first.'];
  ui = null; sel = { card: null, items: [] }; hintMsg = '';
  pump();
}
function endPractice(then = 'menu') {
  if (!practice) return;
  clearTimeout(timer);
  coach.close();
  S = practice.saved; practice = null;
  sel = { card: null, items: [] }; hintMsg = ''; ui = then;
  render();
}
const myDone = () => LESSON.you.filter((id) => !S.hands[0].some((c) => c.id === id)).length;
// The table item for a card id (or 'B': my build).
const itemFor = (id) => (id === 'B' ? S.table.find((t) => t.kind === 'build' && t.owner === 0) : S.table.find((t) => t.kind === 'card' && t.card.id === id));
const lessonWant = () => (practice && practice.intro >= INTRO.length && S.phase === 'play' && S.turn === 0 && !S.preview ? LESSON.mine[myDone()] || null : null);
const cn = (id) => { const c = id && (S.hands.flat().find((x) => x.id === id) || itemFor(id)?.card); return c ? `<b>${E.cardName(c)}</b>` : ''; };
function practiceTip() {
  const i = practice.intro;
  if (i < INTRO.length) return { ...INTRO[i], step: `${i + 1}/${INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const n = myDone();
  if (n >= LESSON.mine.length) return {
    title: '🎉 You’ve got it!', where: 'top',
    body: '<p>When everyone’s cards run out, 4 more are dealt. At the end of the hand you score points for what you took:</p><p>🃏 Most cards 3 · ♠ Most spades 1 · 10♦ Big casino 2 · 2♠ Little casino 1 · each Ace 1</p><p>First to the target score wins!</p>',
    buttons: [['🤖 Play the computer', () => endPractice('offline')], ['🔁 Practice again', () => startPractice()]],
  };
  if (S.phase !== 'play' || S.turn !== 0 || S.preview) return { title: '🤖 Rita’s turn', body: '<p>Rita has nothing to take, so she drops a card on the table.</p>' };
  const want = LESSON.mine[n];
  const what = [
    `<p>Your ${cn('5H')} <b>matches</b> the ${cn('5S')} on the table.</p>`,
    `<p>${cn('4D')} + ${cn('3H')} = <b>7</b>, and you have the ${cn('7S')}! Cards that <b>add up</b> to your card can be taken together.</p>`,
    `<p>Here’s a trick: put your ${cn('6C')} on the ${cn('2H')} to <b>build 8</b> (6 + 2). You have the ${cn('8C')} to take it next turn!</p>`,
    '<p>Rita couldn’t take your build. Now take it with your <b>8</b>!</p>',
  ][n];
  if (sel.card !== want.card) return { title: ['✋ Take a match', '➕ Add them up', '🧱 Build 8', '✋ Take your build'][n], point: `#hand [data-v="${want.card}"]`, body: `${what}<p>Tap ${cn(want.card)} in your hand.</p>` };
  const left = want.items.map(itemFor).filter((t) => t && !sel.items.includes(t.id));
  if (left.length) return { title: 'Now the table', point: `[data-a="item"][data-v="${left[0].id}"]`, body: `${what}<p>Tap ${want.items[0] === 'B' ? 'your 🧱 build' : left.length > 1 ? 'both table cards' : cn(left[0].card.id) + ' on the table'}.</p>` };
  return want.type === 'build'
    ? { title: 'Tap 🧱 Build 8', point: '[data-a="build"][data-v="8"]', body: '<p>Now no one can take the 2 alone, and the 8 is yours to take… unless someone else has an 8!</p>' }
    : { title: 'Tap ✋ Take', point: '[data-a="take"]', body: '<p>The cards go into your pile.</p>' };
}
// Rita drops her cards one by one (then whatever a computer would do).
function practiceBotMove(k) {
  const c = S.hands[k][0];
  return c && LESSON.rita.includes(c.id) ? { type: 'trail', card: c.id, items: [] } : E.chooseMove(S, k, 'easy');
}
// In practice, only the move the coach asks for works.
function practiceAllows(a, v) {
  if (practice.intro < INTRO.length) { toast('Tap Next ▶️ in the tip box first.'); return false; }
  const want = lessonWant();
  if (!want) return false;
  const ids = want.items.map((x) => itemFor(x)?.id);
  const ok = a === 'card' ? v === want.card
    : a === 'item' ? sel.card === want.card && ids.includes(v)
    : a === 'take' ? want.type === 'capture' && sel.card === want.card && ids.every((x) => sel.items.includes(x))
    : a === 'build' ? want.type === 'build' && sel.card === want.card && ids.every((x) => sel.items.includes(x)) && +v === want.value
    : a === 'clear';
  if (!ok) toast('In practice, tap what the 👆 shows.');
  return ok;
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, target, turnTime }: the host left, so this device opens the same room again (🔁 rematch.js).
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
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, seat: resume?.online?.hostSeat ?? 0 });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null;
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else if (p.remote) Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; NET.target = takeOver?.target || setup.target || 21;
      if (takeOver && okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
      bots.set(takeOver?.bots); NET.mates = takeOver?.mates !== false;
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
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
  if (!S) {
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) { if (L.length >= MAX_PLAYERS) return { error: 'This room is full (4 players).' }; L.push(null); i = L.length - 1; }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    bots.joined(L.length);
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p) => token && p.token === token && p.remote);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && p.remote);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  Object.assign(S.players[k], { name, token, userId: userId || S.players[k].userId, away: false, peerId: conn.peer, cam: false, mic: false });
  S.log.push(`${name} is back!`);
  return { seat: k };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'pause') { const err = S ? pauseAction(seat, !!msg.ok, !!msg.leave) : null; if (err) NET.net.sendConn(conn, { t: 'error', error: err }); return; }
  if (msg.t === 'move') { const err = applyMove(seat, msg.mv); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'next') nextHand();
  else if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
  }
}

function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  S.log.push(`${p.name} left. The computer plays for them until they come back.`);
  pump();
}

function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  const seats = seatOrder();
  S = E.newGame({ players: seats.map((t) => (t.x ? { name: t.x.name, ai: null } : { name: t.b.name, ai: t.b.level })), target: NET.target });
  S.players.forEach((p, k) => { const x = seats[k].x; Object.assign(p, x ? { token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false, remote: !x.host } : { away: false, remote: false }); });
  // People may have moved seats (partners sit across): the connections follow them.
  for (const [c, s] of NET.net.conns) { const i = seats.findIndex((t) => t.x === L[s]); if (i >= 0) NET.net.conns.set(c, i); }
  NET.seat = seats.findIndex((t) => t.x?.host);
  S.online = { code: NET.code };
  S.turnTime = NET.turnTime; turnClock.reset();
  NET.lobby = null; sel = { card: null, items: [] };
  pump();
}
function backToLobby() {
  // The host (the one seat that isn't remote; after ⏸️ resume it may not be seat 0) goes first, then everyone still here.
  const hk = Math.max(0, S.players.findIndex((p) => !p.remote && !p.ai));
  bots.set(S.players.filter((p) => p.ai).map((p) => p.ai));
  const order = [hk, ...S.players.map((p, k) => k).filter((k) => k !== hk && !S.players[k].away && !S.players[k].ai)];
  NET.lobby = order.map((k, i) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: i === 0, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  // Connections keep their old seat numbers; put them back in order.
  for (const [c, s] of NET.net.conns) { const i = order.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  NET.target = S.target;
  NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: everything except other people's cards, the deck order and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.deck = v.deck.map(() => null);
  // the card a computer is about to play (S.preview) is shown to everyone, so they can see what it does
  const pv = S.preview;
  v.hands = v.hands.map((h, k) => (k === seat ? h : h.map((c) => (pv && pv.seat === k && c && c.id === pv.move.card ? c : null))));
  v.players.forEach((p) => { delete p.token; });
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: the table with every hand face down (seat -1 is nobody's, so viewFor hides all hands and the deck).
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), bots: bots.list, mates: NET.mates, target: NET.target, turnTime: NET.turnTime, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, bots: bots.list, mates: NET.mates, target: NET.target, turnTime: NET.turnTime, code: NET.code }));
  }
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
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      const turnMoved = !S || S.turn !== msg.S.turn || S.phase !== msg.S.phase || S.handNo !== msg.S.handNo;
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      if (turnMoved) { sel = { card: null, items: [] }; hintMsg = ''; }
      sel.items = sel.items.filter((id) => S.table.some((t) => t.id === id));
      if (sel.card && !S.hands[NET.seat]?.some((c) => c && c.id === sel.card)) sel.card = null;
      render(); turnDing(); maybeReport(); break;
    }
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; bots.set(msg.bots); NET.mates = msg.mates !== false; NET.target = msg.target; NET.turnTime = msg.turnTime ?? 0; S = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}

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
  sel = { card: null, items: [] };
  ui = 'menu';
  pump();
}
/* ───────── online: camera and microphone (the same way as Yaniv) ───────── */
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
  // keep test settings for a private PeerJS server (as Yaniv does)
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

/* ───────── sounds ───────── */
let lastDing = '';
function turnDing() {
  const key = canAct() ? `${S.handNo}.${S.dealNo}.${S.hands[S.turn].length}.${S.turn}` : '';
  if (!key || key === lastDing) { if (!key) lastDing = ''; return; }
  lastDing = key;
  try {
    const ac = turnDing.ac || (turnDing.ac = new (window.AudioContext || window.webkitAudioContext)());
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.35);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.4);
  } catch (e) { /* no sound */ }
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice) return;
  if (!S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null) return;
  if (NET.mode === 'offline' && !S.players[me].userId) { S.players[me].userId = account.user.id; save(); }
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', hands: S.handNo, target: S.target, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ userId: p.userId || null, name: p.name, isBot: !!p.ai, level: p.ai || null, team: side(k), score: S.scores[side(k)],
      cards: p.stats.cards, spades: p.stats.spades, aces: p.stats.aces, big: p.stats.big, little: p.stats.little, takes: p.stats.takes, builds: p.stats.builds })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run casino/supabase/casino.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player|Nobody/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('casino_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('casino_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('casino_stats', { p: userId }) : null, rpc('casino_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const backBtn = '<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button>';
function statsHTML() {
  const v = statsView || {};
  let h = '<h2>📊 Stats</h2>';
  if (v.loading) return h + `<p class="soft">Loading…</p><div class="row">${backBtn}</div>`;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p><div class="row">${backBtn}</div>`;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when someone wins it.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.avgScore ?? '—'}</b><span>⭐ average final score</span></div>
        <div class="stat"><b>${s.cards}</b><span>🃏 cards taken</span></div>
        <div class="stat"><b>${s.aces}</b><span>🅰️ aces taken</span></div>
        <div class="stat"><b>${s.big}</b><span>💎 Big Casinos (10♦)</span></div>
        <div class="stat"><b>${s.little}</b><span>✨ Little Casinos (2♠)</span></div>
        <div class="stat"><b>${s.builds}</b><span>🧱 builds made</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>👥 wins with real people</span></div>
      </div>`;
      if (d.opponents.length) {
        h += '<h4>Against each person</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>You won</th><th>They won</th></tr>'
          + d.opponents.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.ahead}</td><td>${o.behind}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => `${p.bot ? '🤖' : '🙂'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Aces</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.aces}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function cardHTML(c, extra = '') {
  if (!c) return `<div class="cd back ${extra}"></div>`;
  const red = c.s === 'H' || c.s === 'D', sym = E.SUIT_SYM[c.s];
  const mid = E.isFace(c) ? `<em>${FACE[c.r]}</em><i>${sym}</i>` : `<b>${c.r}</b><i>${sym}</i>`;
  const star = c.id === '10D' ? '💎' : c.id === '2S' ? '✨' : '';
  return `<div class="cd ${red ? 'red' : ''} ${extra}"><span class="tl">${c.r}<br>${sym}</span><span class="mid">${mid}</span>${star ? `<span class="star">${star}</span>` : ''}</div>`;
}
const cardsTxt = (cs) => cs.map(E.cardName).join(' ');
function itemsTxt(ids) {
  return ids.map((id) => { const t = S.table.find((x) => x.id === id); return !t ? '' : t.kind === 'build' ? `the build of ${t.value}` : E.cardName(t.card); }).join(' + ');
}
const handCard = (id) => (S.hands[mySeat()] || []).find((c) => c && c.id === id);
function describe(mv) {
  const c = handCard(mv.card) || S.hands[mv.seat ?? S.turn]?.find((x) => x && x.id === mv.card);
  const cn = c ? E.cardName(c) : 'a card';
  if (mv.type === 'capture') return `take ${itemsTxt(mv.items)} with ${cn}`;
  if (mv.type === 'build') return `build ${mv.value}: put ${cn} on ${itemsTxt(mv.items)}`;
  return `drop ${cn} on the table`;
}

// What the running score looks like for one side.
function sideChips(i) {
  const p = S.piles[i] || [];
  const sp = p.filter((c) => c.s === 'S').length, ac = p.filter((c) => c.r === 'A').length;
  return `<div class="chips"><span>🃏 ${p.length}</span><span>♠ ${sp}</span><span>🅰️ ${ac}</span>`
    + (p.some((c) => c.id === '10D') ? '<span class="gold">💎 10♦</span>' : '')
    + (p.some((c) => c.id === '2S') ? '<span class="gold">✨ 2♠</span>' : '') + '</div>';
}
function seatHTML(k, isMe) {
  const p = S.players[k], cur = S.phase === 'play' && S.turn === k;
  const me = mySeat();
  const tag = S.n === 4 ? `<span class="tm" style="background:${colorOf(k)}">${me != null && side(k) === side(me) && k !== me ? '🤝 partner' : `Team ${side(k) + 1}`}</span>` : '';
  const lv = p.ai ? ` <span class="soft lvl" style="font-size:13px">${LV[p.ai].icon} ${LV[p.ai].label}</span>` : p.away ? ' <span class="soft lvl" style="font-size:13px">(away)</span>' : '';
  const backs = isMe ? '' : `<div class="backs" title="Cards in hand">${(S.hands[k] || []).map(() => '<i></i>').join('')}</div>`;
  return `<div class="seat ${cur ? 'cur' : ''}" style="${S.n === 4 ? `border-left:6px solid ${colorOf(k)}` : ''}"><div class="top"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(isMe ? 'You' : p.name)}${lv}</span>${online() && (p.mic || p.cam) ? `<span class="mt">${mediaTags(p).trim()}</span>` : ''}${tag}${backs}<span class="sc" title="Score">${S.scores[side(k)]} pts</span></div>${sideChips(side(k))}</div>`;
}

function sizeCards() {
  const w = innerWidth, h = innerHeight;
  const cw = Math.max(44, Math.min(104, Math.floor(Math.min(w / 9.5, (h - 150) / 6.4))));
  document.documentElement.style.setProperty('--cw', cw + 'px');
}

function render() {
  if (practice) coach.show(practiceTip()); else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('casino', S.id, lengthGuess(S.target, S.players.length, S.turnTime || 0), S.startedAt, { skip: !!S.resumed });
  sizeCards();
  renderTop();
  renderTable();
  renderModal();
  renderMedia();
  renderHostTools();
}

function renderTop() {
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('hintBtn').style.visibility = canAct() ? 'visible' : 'hidden';
  let t = '';
  if (S) {
    if (S.phase === 'play') {
      const p = S.turn;
      if (S.preview) t = `${pIcon(S.players[p])} ${esc(S.players[p].name)} is playing…`;
      else if (p === mySeat() && !botPlays(p)) t = '⭐ Your turn!';
      else if (botPlays(p)) t = `${pIcon(S.players[p])} ${esc(S.players[p].name)} is thinking…`;
      else t = `⏳ Waiting for ${esc(S.players[p].name)}…`;
    } else if (S.phase === 'handover') t = '🏁 Hand over!';
    else t = `🏆 ${esc(sideName(S.winner))} win${S.n !== 4 && S.winner !== mySeat() ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

function renderTable() {
  if (!S) { ['others', 'table', 'tableInfo', 'play', 'msg', 'actions', 'myPanel', 'hand'].forEach((id) => { $(id).innerHTML = ''; }); return; }
  const me = mySeat() ?? 0;
  wantAvatars(S.players.map((p) => p.userId));
  const others = []; for (let i = 1; i < S.n; i++) others.push((me + i) % S.n);
  $('others').innerHTML = others.map((k) => seatHTML(k, false)).join('');
  // 👀 a watcher sees the table from player 1's side, with player 1's cards face down too
  $('myPanel').innerHTML = mySeat() != null ? seatHTML(me, true) : watching() ? seatHTML(0, false) : '';

  const act = canAct();
  const pv = S.preview;
  let glow = new Set(), best = null;
  if (act && sel.card) ({ glow, best } = E.captureHelp(S, me, sel.card));
  $('tableInfo').textContent = S.phase === 'play' ? `Hand ${S.handNo} · Deal ${S.dealNo} of ${S.deals} · 🂠 ${S.deck.length} left · First to ${S.target}` : '';
  $('table').innerHTML = S.table.length ? S.table.map((t) => {
    const cls = ['item', t.kind === 'build' ? 'build' : '', sel.items.includes(t.id) ? 'sel' : '', glow.has(t.id) && !sel.items.includes(t.id) ? 'glow' : '', pv && pv.move.items.includes(t.id) ? 'tgt' : ''].join(' ');
    if (t.kind === 'card') return `<div class="${cls}" data-a="item" data-v="${t.id}">${cardHTML(t.card)}</div>`;
    return `<div class="${cls}" data-a="item" data-v="${t.id}"><div class="tag" style="background:${colorOf(t.owner)}">🧱 ${t.value}${t.multi ? ' ×2' : ''}</div><div class="stack">${t.cards.map((c) => cardHTML(c)).join('')}</div><div class="who">${esc(nameOf(t.owner))}</div></div>`;
  }).join('') : '<div class="empty">The table is empty</div>';

  // The computer (or another person) showing their move
  if (pv) {
    const c = S.hands[pv.seat].find((x) => x && x.id === pv.move.card) || null;
    const verb = pv.move.type === 'capture' ? 'takes' : pv.move.type === 'build' ? `builds ${pv.move.value}` : 'drops';
    $('play').innerHTML = `<span>${pIcon(S.players[pv.seat])} ${esc(S.players[pv.seat].name)} ${verb}</span>${cardHTML(c)}`;
  } else $('play').innerHTML = '';

  // Message line
  let msg = '';
  if (act) msg = hintMsg || (!sel.card ? '👇 Pick a card from your hand.' : glow.size ? '✨ The glowing cards can be taken. Tap ✋ Take, or tap cards to choose.' : 'Tap table cards to build, or drop your card.');
  else if (S.log.length) msg = S.log[S.log.length - 1].replace(new RegExp('^' + (S.players[mySeat()]?.name || '\0').replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' '), 'You ');
  $('msg').innerHTML = esc(msg);

  // Buttons
  let btns = '';
  if (act && sel.card) {
    const card = handCard(sel.card);
    const items = sel.items.map((id) => S.table.find((t) => t.id === id));
    let take = null;
    if (sel.items.length) { const m = { type: 'capture', card: sel.card, items: sel.items }; if (E.legal(S, me, m).ok) take = m; }
    else take = best;
        btns += `<button class="btn take" data-a="take" ${take ? '' : 'disabled'}>✋ Take</button>`;
    const blds = sel.items.length ? E.buildOptions(card, items, S.hands[me]).filter((o) => E.legal(S, me, { type: 'build', card: sel.card, items: sel.items, value: o.value }).ok) : [];
    if (blds.length) btns += blds.map((o) => `<button class="btn bld" data-a="build" data-v="${o.value}">🧱 Build ${o.value}${o.multi ? ' ×2' : ''}</button>`).join('');
    else btns += '<button class="btn bld" data-a="buildWhy">🧱 Build</button>';
    btns += `<button class="btn drop" data-a="drop" ${E.legal(S, me, { type: 'trail', card: sel.card, items: [] }).ok ? '' : 'data-why="1"'}>⬇️ Drop</button>`;
    if (sel.items.length) btns += '<button class="btn gray small" data-a="clear" aria-label="Clear">✖<span class="lbl"> Clear</span></button>';
  }
  $('actions').innerHTML = btns;

  // Your hand
  const hand = mySeat() != null ? (S.hands[me] || []).filter(Boolean).slice().sort((a, b) => E.RANKS.indexOf(a.r) - E.RANKS.indexOf(b.r) || a.s.localeCompare(b.s)) : [];
  $('hand').innerHTML = watching() ? '<p class="watchnote">👀 Watching</p>' : hand.map((c) => `<div class="item ${sel.card === c.id ? 'sel' : ''} ${act ? '' : 'off'}" data-a="card" data-v="${c.id}">${cardHTML(c)}</div>`).join('');
}

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '';
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
  else if (S && holding()) h = waitHTML(S.players.filter((p) => !p.ai).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (ui === 'menu') h = menuHTML();
  else if (ui === 'offline') h = offlineHTML();
  else if (ui === 'online') h = onlineHTML();
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'confirmNew') h = `<h2>Start a new game?</h2><p>Your game in progress will be lost.</p><div class="row"><button class="btn gray" data-a="go" data-v="offline">↩️ No, go back</button><button class="btn" data-a="startNow">✅ Yes, new game</button></div>`;
  else if (ui === 'confirmLeave') h = `${gameNameTag('♦️ Casino')}<h2>Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn" data-a="leave">🚪 Leave</button></div>`;
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || `<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  else if (!S && NET.lobby) h = lobbyHTML();
  else if (S && S.phase === 'handover') h = scoreHTML(false);
  else if (S && S.phase === 'over') h = scoreHTML(true);
  else if (!S) h = menuHTML();
  $('modal').innerHTML = h;
  $('overlay').classList.toggle('show', !!h);
}

function scoreHTML(final) {
  const sides = [...Array(S.sides).keys()];
  const r = S.result;
  const lo = S.last?.leftover;
  let h = final ? `<h2>🏆 ${esc(sideName(S.winner))} win${S.n !== 4 && S.winner !== mySeat() ? 's' : ''} the game!</h2>` : `<h2>🏁 Hand ${S.handNo} is over</h2>`;
  if (lo) h += `<p class="soft">${esc(nameOf(lo.seat))} took the last ${lo.cards.length} card${lo.cards.length > 1 ? 's' : ''} from the table.</p>`;
  h += `<table class="score"><tr><th></th>${sides.map((i) => `<th style="color:${SEAT_COLORS[i]}">${esc(sideName(i))}</th>`).join('')}</tr>`;
  for (const row of r.rows) {
    h += `<tr><td>${row.icon} ${row.label}</td>${sides.map((i) => `<td>${row.detail[i] === '' ? '' : `<small>${row.detail[i]}</small> `}${row.pts[i] ? `<span class="pts">+${row.pts[i]}</span>` : ''}</td>`).join('')}</tr>`;
  }
  h += `<tr class="tot"><td>This hand</td>${sides.map((i) => `<td>+${r.total[i]}</td>`).join('')}</tr>`;
  h += `<tr class="tot"><td>⭐ Total</td>${sides.map((i) => `<td style="color:#ffd43b">${S.scores[i]}</td>`).join('')}</tr></table>`;
  h += `<p class="soft">First to ${S.target} wins.${!final && S.scores.some((s) => s >= S.target) ? ' It’s a tie at the top, so we play another hand!' : ''}</p>`;
  if (final) {
    if (!watching()) {
      h += reportNote();
      h += friendButton(S.players);   // 👥 ask the other players to be friends
    }
    if (NET.mode === 'client') h += again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>';
    else if (NET.mode === 'host') h += again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>';
    else h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="go" data-v="menu">☰ Menu</button></div>';
  } else {
    const me = mySeat();
    h += me != null && !botPlays(me) ? '<div class="row"><button class="btn go" data-a="next">▶️ Next hand</button></div>' : '<p class="soft">⏳ Waiting for the next hand…</p>';
  }
  return h;
}

const inProgress = () => NET.mode === 'offline' && S && S.phase !== 'over';
function menuHTML() {
  const bots = S ? S.players.filter((p) => p.ai).length : 0;
  return `<h2 class="title">🃏 Casino</h2><p class="soft">Take cards that match or add up to yours!</p>
    ${accountHTML()}
    ${inProgress() ? `<button class="big go" data-a="continue">▶️ Continue your game<small>vs ${bots} computer${bots > 1 ? 's' : ''} · hand ${S.handNo} · ${S.scores.join(' – ')}</small></button>` : ''}
    <div class="menugrid">
      <button class="big" data-a="go" data-v="offline">📴 Play offline<small>You against the computer</small></button>
      <button class="big" data-a="go" data-v="online">🌐 Play online<small>Each person on their own device</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice hand that shows you what to do</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>`;
}
const targetSeg = (cur, a) => `<div class="seg">${[11, 21, 31].map((t) => `<button class="${t === cur ? 'on' : ''}" data-a="${a}" data-v="${t}">${t}</button>`).join('')}</div>`;
function offlineHTML() {
  const rows = setup.bots.map((lv, i) => `<div class="bot"><span>🤖</span><span class="nm2">${BOT_NAMES[i]}${setup.bots.length === 3 && i === 1 ? ' <span class="tm" style="background:#4dabf7">🤝 partner</span>' : ''}</span>
    <div class="seg">${E.LEVELS.map((l) => `<button class="${l === lv ? 'on' : ''}" data-a="lvl" data-v="${i},${l}">${LV[l].icon} ${LV[l].label}</button>`).join('')}</div></div>`).join('');
  return `<div class="setup"><h2>📴 Play offline</h2>
    <div class="prow"><span class="lab2">Your name</span><input data-f="soloName" value="${esc(setup.name || myName())}" maxlength="14" placeholder="Name"></div>
    <div class="step"><span>🤖 Computers</span><button data-a="bots" data-v="-1" aria-label="Fewer">−</button><span class="v">${setup.bots.length}</span><button data-a="bots" data-v="1" aria-label="More">+</button></div>
    ${rows}
    ${setup.bots.length === 3 ? '<p class="soft" style="font-size:15px">👥 4 players play as 2 teams. Your partner sits across from you, and you share your cards and score.</p>' : ''}
    <div class="step"><span>${tip('🎯 Points to win', TARGET_HELP)}</span>${targetSeg(setup.target, 'target')}</div>
    ${account.user ? `<p class="soft" style="font-size:15px">📊 This game will count in ${esc(account.user.name)}’s stats.</p>` : ''}
    <div class="row">${backBtn}<button class="btn go" data-a="start">▶️ ${inProgress() ? 'Start a new game' : 'Start!'}</button></div></div>`;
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
    <div class="row">${backBtn}</div></div>`;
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
// A hand: all 48 cards are played, one a turn, about 8 seconds each (less with a short turn timer), plus the score screen.
// A hand gives out 11 points; the leading side gets about 1.2 times its share, so hands = points to win ÷ that.
function lengthGuess(target, players, turnTime) {
  const sides = players === 4 ? 2 : Math.max(2, players);
  const turnSec = turnTime ? Math.min(8, turnTime / 4) : 8;
  const handMin = (48 * turnSec + 30) / 60;
  const hands = Math.max(1, target / (11 / sides * 1.2));
  return {
    minutes: hands * handMin, players,
    key: `target=${target}|turn=${turnTime || 0}`,
    how: `About ${Math.max(1, Math.round(hands))} ${Math.round(hands) > 1 ? 'hands' : 'hand'} of about ${Math.max(1, Math.round(handMin))} min each to reach ${target} points with ${players} players. Fewer points to win means a shorter game.`,
  };
}
// Who sits where when the game starts: the people in the room, then the host's computers. With 2 people and
// 2 computers the host picks whether the two people are partners (they sit across: seats 0 and 2).
function seatOrder() {
  const t = [...NET.lobby.map((x) => ({ x })), ...bots.cfg().map((b) => ({ b }))];
  return t.length === 4 && NET.lobby.length === 2 && NET.mates ? [t[0], t[2], t[1], t[3]] : t;
}
function teamsHTML(host) {
  const seats = seatOrder();
  if (seats.length !== 4) return '';
  const nm = (t) => esc(t.x ? t.x.name : `🤖 ${t.b.name}`);
  const pick = NET.lobby.length === 2 && bots.list.length === 2
    ? (host ? `<div class="row" style="gap:6px"><button class="btn small ${NET.mates ? 'go' : 'gray'}" data-a="mates" data-v="1">🤝 You two are partners</button><button class="btn small ${NET.mates ? 'gray' : 'go'}" data-a="mates" data-v="0">⚔️ You two play against each other</button></div>` : '')
    : '';
  return `${pick}<p class="soft" style="font-size:15px">👥 4 players play as 2 teams. Partners sit across from each other and share cards and score.</p>
    <p style="font-size:15px;margin:4px 0"><span class="tm" style="background:${SEAT_COLORS[0]}">Team 1</span> ${nm(seats[0])} + ${nm(seats[2])}
    &nbsp; <span class="tm" style="background:${SEAT_COLORS[1]}">Team 2</span> ${nm(seats[1])} + ${nm(seats[3])}</p>`;
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host', n = L.length + bots.list.length;
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${gameNameTag('♦️ Casino')}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${rows}${bots.html({ host, people: L.length })}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${teamsHTML(host)}
    ${timeEstimate('casino', lengthGuess(NET.target, Math.max(2, n), NET.turnTime || 0))}
    ${turnTimeHTML(host)}
    ${host ? `<div class="step"><span>${tip('🎯 Points to win', TARGET_HELP)}</span>${targetSeg(NET.target, 'onlineTarget')}</div>
      <div class="row"><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>
      ${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}`
      : `${settingsList([
        { label: '⏱️ Time for each turn', value: turnLabel(), text: TURN_TIME_TEXT },
        { label: '🎯 Points to win', value: NET.target, text: TARGET_HELP },
      ])}<p class="soft">⏳ Waiting for the host to start…</p>`}
    ${lobbyHelpButton('help', '', 'How Casino works')}${inviteButton(NET.code)}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  const C = (id) => ({ r: id.slice(0, -1), s: id.slice(-1), id });
  const cs = (ids) => ids.map((id) => cardHTML(C(id))).join('');
  const bld = (ids, v) => `<div class="item build" style="margin-top:14px;--cw:50px"><div class="tag" style="background:#4dabf7">🧱 ${v}</div><div class="stack">${cs(ids)}</div></div>`;
  return `<div class="help"><h2 style="text-align:center">❓ How to play Casino</h2>
  <p>🎯 <b>Goal:</b> take cards from the table into your pile. Points come from the cards you take. First to the target score wins!</p>
  <p>🃏 Everyone gets 4 cards and 4 go on the table. When everyone's hand is empty, you get 4 more until the deck runs out.</p>
  <p>🔢 <b>Card numbers:</b> Ace = 1, number cards are their number. 🤴 👸 👑 Jacks, queens and kings have no number.</p>
  <h3>On your turn, do ONE thing:</h3>
  <p><b>✋ Take</b> cards that match your card:</p>
  <div class="ex">${cs(['7H'])}<span class="arrow">➡️</span>${cs(['7C'])}<span>A 7 takes a 7</span></div>
  <p><b>✋ Take</b> cards that <b>add up</b> to your card (you can take more than one group!):</p>
  <div class="ex">${cs(['8D'])}<span class="arrow">➡️</span>${cs(['5S', '3C'])}<span>5 + 3 = 8</span><span>and</span>${cs(['8C'])}</div>
  <div class="ex">${cs(['QH'])}<span class="arrow">➡️</span>${cs(['QS'])}<span>A queen takes just ONE queen</span></div>
  <p><b>🧱 Build:</b> put a card on table cards to make a number you have in your hand. Take it on your next turn!</p>
  <div class="ex">${cs(['2H'])}<span class="arrow">➕</span>${cs(['4C'])}<span class="arrow">=</span>${bld(['4C', '2H'], 6)}<span>You need a 6 in your hand to take it later.</span></div>
  <p>⬆️ <b>Raise a build:</b> add a card to a build to make it bigger (if you have that number). Now it's yours!</p>
  <p>×2 <b>Double build:</b> put a build together with other cards that make the same number. One card takes them all!</p>
  <div class="ex">${bld(['4C', '2H'], 6)}<span class="arrow">➕</span>${cs(['6D'])}<span class="arrow">=</span><div class="item build" style="margin-top:14px;--cw:50px"><div class="tag" style="background:#4dabf7">🧱 6 ×2</div><div class="stack">${cs(['4C', '2H', '6D'])}</div></div></div>
  <p><b>⬇️ Drop:</b> can't take or build? Put one card on the table. (You can't drop while you have a build waiting.)</p>
  <h3>🎮 Tapping</h3>
  <p>Tap a card in your hand. Cards you can take will ✨glow. Tap <b>✋ Take</b> to grab the most, or tap table cards to choose, then tap <b>Take</b> or <b>Build</b>. Stuck? Tap 💡.</p>
  <h3>⭐ Points each hand</h3>
  <p>🃏 Most cards: <b>3</b> · ♠️ Most spades: <b>1</b> · 💎 Big Casino 10♦: <b>2</b> · ✨ Little Casino 2♠: <b>1</b> · 🅰️ Each ace: <b>1</b></p>
  <p>🧹 When the deck runs out, the last player to take cards gets what's left on the table.</p>
  <p>👥 <b>4 players:</b> two teams. Your partner sits across from you, and you share a pile.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  if (practice && ['card', 'item', 'take', 'build', 'drop', 'hint', 'buildWhy'].includes(a) && !practiceAllows(a, v)) return;
  switch (a) {
    case 'practice': startPractice(); return;
    case 'card':
      if (!canAct()) return;
      sel.card = sel.card === v ? null : v; hintMsg = ''; render(); return;
    case 'item':
      if (!canAct()) return;
      sel.items = sel.items.includes(v) ? sel.items.filter((x) => x !== v) : [...sel.items, v]; hintMsg = ''; render(); return;
    case 'clear': sel.items = []; render(); return;
    case 'take': {
      if (!canAct() || !sel.card) return;
      let mv = { type: 'capture', card: sel.card, items: sel.items };
      if (!sel.items.length) mv = E.captureHelp(S, mySeat(), sel.card).best;
      if (!mv) return;
      const L = E.legal(S, mySeat(), mv); if (!L.ok) { toast(L.why); return; }
      doMove(mv); return;
    }
    case 'build': {
      const mv = { type: 'build', card: sel.card, items: sel.items, value: n };
      const L = E.legal(S, mySeat(), mv); if (!L.ok) { toast(L.why); return; }
      doMove(mv); return;
    }
    case 'buildWhy': toast(sel.items.length ? 'You can only build a number you have in your hand (up to 10).' : 'Tap the table cards to build on first.'); return;
    case 'drop': {
      const mv = { type: 'trail', card: sel.card, items: [] };
      const L = E.legal(S, mySeat(), mv); if (!L.ok) { toast(L.why); return; }
      doMove(mv); return;
    }
    case 'hint': {
      if (!canAct()) return;
      const mv = E.chooseMove(S, mySeat(), 'hard');
      sel = { card: mv.card, items: mv.type === 'trail' ? [] : mv.items.slice() };
      hintMsg = `💡 Try this: ${describe(mv)}.`;
      render(); return;
    }
    case 'next': nextHand(); return;
    case 'again': return act('startNow');
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ui === 'help' && ['menu', 'offline', 'online'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v !== 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'continue': ui = null; pump(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'bots': {
      const k = Math.max(1, Math.min(3, setup.bots.length + n));
      while (setup.bots.length < k) setup.bots.push(setup.bots[setup.bots.length - 1] || 'medium');
      setup.bots.length = k; render(); return;
    }
    case 'lvl': { const [i, l] = v.split(','); if (E.LEVELS.includes(l)) setup.bots[+i] = l; render(); return; }
    case 'target': setup.target = n; render(); return;
    case 'start': if (inProgress()) { ui = 'confirmNew'; render(); return; } return act('startNow');
    case 'startNow': {
      setup.name = (setup.name || myName() || 'Player').trim().slice(0, 14) || 'Player';
      localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
      const players = [{ name: setup.name, ai: null }, ...setup.bots.map((lv, i) => ({ name: BOT_NAMES[i], ai: lv }))];
      S = E.newGame({ players, target: setup.target });
      S.players[0].userId = account.user?.id || null;
      ui = null; sel = { card: null, items: [] }; hintMsg = ''; lastReport = ''; pump(); return;
    }
    // online
    case 'host': rememberName(); hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('watch'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'pauseAsk': case 'pauseYes': ui = null; pauseSend(true); render(); return;
    case 'pauseNo':
      if (NET.mode === 'host' && S?.pause?.failed) { S.pause = null; pump(); return; }
      pauseSend(false); return;
    case 'goNow': if (NET.mode === 'host' && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { NET.net.send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'leave': ui = null; clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Casino', text: `Join my Casino card game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'onlineTarget': NET.target = n; pump(); return;
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.turnTime = n; setup.turnTime = n;
      try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* */ }
      pump(); return;
    case 'startOnline': startOnline(); return;
    case 'botSeat': if (NET.mode === 'host' && NET.lobby && !S && bots.act(v, NET.lobby.length)) pump(); return;
    case 'mates': if (NET.mode === 'host' && NET.lobby && !S) { NET.mates = v === '1'; pump(); } return;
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
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) {
    if (el.dataset.why) { const L = E.legal(S, mySeat(), { type: 'trail', card: sel.card, items: [] }); toast(L.why); return; }
    act(el.dataset.a, el.dataset.v);
  }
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
$('hintBtn').onclick = () => act('hint');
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
window.__casino = { get S() { return S; }, set S(v) { S = v; }, pump, NET, E, act, get practice() { return practice; } };
