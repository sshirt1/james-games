// Tile Tycoon screen, controls and online play. The rules live in engine.js (window.TT).
// Offline: you against computer players. Online: the host's browser runs the game and the
// others connect to it over PeerJS (like Pinochle). Sign-in uses the same accounts
// as Pinochle. Any device can also join as the "board screen" (for a TV or a spare iPad).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { Media } from './media.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// Host tools: a turn time limit and the 👥 players panel (shared by the online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';

import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice game (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, nobody's tiles). Not the same as a 📺 board screen:
// a watcher is a person, with a name, 🎤 and 📷.
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
const KEY = 'tileTycoon.v1', ONLINE_KEY = 'tileTycoon.online.v1', SETUP_KEY = 'tileTycoon.solo';
const DONE_KEY = 'tileTycoon.reported', PENDING_KEY = 'tileTycoon.pendingReports';
const FAST_KEY = 'tileTycoon.fast', NAME_KEY = 'tileTycoon.name', TOKEN_KEY = 'tileTycoon.token', HANDVIEW_KEY = 'tileTycoon.handView';
const $ = (id) => document.getElementById(id);
const { CHAINS, money, cn, label } = TT;
const BOT_NAMES = ['Robo Rita', 'Bolt', 'Pixel', 'Gizmo', 'Sprocket'];
const MAX_PLAYERS = 6, WATCH = 100; // seat numbers from 100 up are board screens

let S = null;               // the game (on a joined device: the host's copy, with other hands left out)
let selTile = null, cart = [], disp = null, timer = 0;
// Screen on top of the board: 'menu' (main screen) | 'offline' | 'online' | 'stats' | 'help'
// | 'confirmNew' | 'confirmEnd' | 'confirmLeave' | null (just the game)
let ui = null, uiBack = 'menu';
let statsView = null;       // what the stats screen shows: { loading } | { err } | { d, lb }
let peek = null;            // key of the decision the player is hiding to look at the board
let fast = localStorage.getItem(FAST_KEY) === '1';
let handView = localStorage.getItem(HANDVIEW_KEY) === '1';
const solo = Object.assign({ name: '', bots: 3, show: false }, loadJSON(SETUP_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
const hiddenScreens = new Set(); // shared screens this device closed

// Online state. mode: 'offline', 'host' or 'client'. seat >= WATCH means this device is a board screen.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, media: null, lobby: null, opts: { show: false }, watchers: [], screens: 0, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';
const isScreen = () => online() && NET.seat >= WATCH;

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
// A board screen (a TV) shows everyone's reactions but has no 😀 button, and isn't part of Play again: when the
// room moves to a new host it just reconnects to the same code by itself.
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !isScreen(),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
const again = new Rematch({
  phase: () => watching() ? '' : (!online() || (NET.mode === 'client' && isScreen()) ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  // computer players stay in the next game; a person the computer covers (p.away) has gone
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === S.online?.hostSeat, bot: !!p.ai, gone: !!p.away }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host, bot: !!x.ai }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    backToLobby(keep); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const bots = (S ? S.players : NET.lobby || []).filter((p) => p.ai).map((p) => p.name);
    return hostGame(null, { code, opts: { ...(S?.opts || NET.opts) }, bots });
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
// The host picks a turn time limit in the lobby (2 minutes to start; it lives in NET.opts / S.opts). When a
// person's time runs out (placing a tile, picking a company, selling or buying, or tapping OK on a merger),
// the computer does that step for them. From 👥 the host can take a stuck player out: the computer plays
// their seat until they come back with the code.
const savedTurn = Number(localStorage.getItem('tileTycoon.turnTime'));
NET.opts.turnTime = okTurnTime(savedTurn) && localStorage.getItem('tileTycoon.turnTime') != null ? savedTurn : TURN_DEFAULT;
let moves = 0;        // host: counts moves, so every move restarts the clock
let turnUntil = 0;    // this device's clock time when the current step runs out (0 = no clock)
// Whose decision the game is waiting for, if it's a person's.
function waitingOn() {
  if (!S || S.phase === 'over') return null;
  const k = S.phase === 'bonus' ? bonusAcker() : TT.decider(S);
  return k != null && !computerPlays(k) ? k : null;
}
const turnClock = new TurnClock({
  key: () => { const k = NET.mode === 'host' && S?.opts?.turnTime ? waitingOn() : null; return k == null ? '' : `${S.id}|${S.phase}|${k}|${moves}`; },
  seconds: () => S?.opts?.turnTime || 0,
  onTimeUp: turnTimeUp,
});
function turnTimeUp() {
  if (NET.mode !== 'host') return;
  const k = waitingOn(); if (k == null) return;
  try { if (S.phase === 'bonus') TT.ackBonus(S); else TT.aiAct(S); } catch (e) { console.warn('timed-out move failed', e); return; }
  moves++;
  S.log.push(`⏱️ Time’s up! The computer played for ${S.players[k].name}.`);
  pump();
}
const tools = new HostTools({
  before: $('newBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The computer plays for them from now on.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && p.remote).map(([p, k]) => ({
      seat: k, name: p.name, avatar: pAvatar(p),
      status: p.away ? '🤖 the computer plays for them until they come back' : waitingOn() === k ? '👉 their turn' : '🙂 here',
      canKick: !p.away,
    }));
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host && !x.ai).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
}
// The host takes someone out: in the lobby they just leave; in a game the computer takes their seat.
function kick(k) {
  if (NET.mode !== 'host' || k === NET.seat) return;
  const bye = { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' };
  if (!S) {
    const L = NET.lobby; if (!L?.[k] || L[k].host || L[k].ai) return;
    NET.net.kick(k, bye);
    L.splice(k, 1); shiftConns(k + 1, -1);
    if (NET.seat < WATCH && NET.seat > k) NET.seat--;
    pump(); return;
  }
  const p = S.players[k]; if (!p || !p.remote || p.away) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, peerId: null, mic: false, cam: false, screen: false });
  S.log.push(`🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const k = online() && turnUntil ? waitingOn() : null;
  tools.clock(k != null ? turnUntil : 0, k != null ? (k === mySeat() ? 'Your turn' : S.players[k].name) : '');
}
// What the host's waiting-room settings mean, for the pop-up when someone taps one.
const OPT_HELP = {
  turnTime: 'How long each player gets for each step: placing a tile, buying shares, or choosing what to do in a merger. When the time runs out, the computer does that step for them, so nobody is left waiting. “∞ None” means there is no time limit.',
  show: 'When it’s 🙈 Secret, you can see which companies the other players own, but not how many shares they have. You have to remember!\nWhen it’s 👀 Shown, everyone can see exactly how many shares each player has.',
  board: 'Tap 📺 to make the host’s device the board screen: it shows the whole board in the middle of the table and doesn’t play.\nTap 🙂 to have the host play from it too.',
};
const turnLabel = () => (TURN_TIMES.find((o) => o[0] === (NET.opts.turnTime ?? 0)) || [, '?'])[1];
function turnTimeHTML(host) {
  const cur = NET.opts.turnTime ?? 0;
  if (!host) return '';
  return `<div class="row" style="margin-top:6px;align-items:center"><b>${tip('⏱️ Time for each turn', OPT_HELP.turnTime)}</b>${TURN_TIMES.map(([v, t]) => `<button class="btn ${cur === v ? 'on' : 'gray'} small" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the computer does that step. 👥 lets you take out someone who’s stuck.</p>`;
}

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() {
  try {
    if (!S || practice) return;
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const textOn = (hex) => (hex === '#e0a800' || hex === '#15aabf' || hex === '#f08c00' ? '#14213d' : '#fff');
const tierTxt = (c) => ['$', '$$', '$$$'][CHAINS[c].tier];

// Who plays which seat?
const computerPlays = (k) => !!(S.players[k].ai || S.players[k].away);
const pIcon = (p) => (p.ai ? '🤖' : p.away ? '💤' : '🙂');
// The player's avatar from their account, or the emoji above.
const pAvatar = (p) => (p.ai || p.away ? pIcon(p) : avatarHTML(p.userId, pIcon(p)));
// The seat this device plays (offline: the one person; online: our seat; board screen: none).
function mySeat() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const k = S.players.findIndex((p) => !p.ai);
  return k >= 0 ? k : null;
}
const canAct = (k) => k != null && k === mySeat() && !computerPlays(k);
// Who has to tap OK on a merger announcement? null = it moves on by itself.
function bonusAcker() {
  if (online()) return computerPlays(S.cur) ? null : S.cur;
  return mySeat();
}
// Can this device see exactly how many shares player k has?
const seesCounts = (k) => !!(S.opts?.show || k === mySeat() || S.phase === 'over');


/* ───────── 🎓 learn to play ─────────
   A practice game on this device against Robo 🤖, with a fixed board: the coach (pinochle/js/coach.js) shows playing a
   tile, starting a company and buying shares. Only the coached move can be made. The practice game is never saved,
   counted or reported, and a saved game on this device comes back after. */
let practice = null;   // { intro, saved: your saved game, bought: shares bought }
const coach = new window.JGCoach({ name: '🏢 Tile Tycoon', avoid: '#board', onExit: () => endPractice() });
const P_TILE = 15;   // 4B, next to the loose tile 3B
const P_INTRO = [
  { title: '🏢 Welcome to Tile Tycoon!', body: '<p>Everyone starts with 💵 $6,000 and 6 tiles. Each tile has a spot on the board, like <b>4B</b>.</p><p>Tiles that touch make <b>companies</b>. Buy their shares, and get rich when companies grow and merge!</p>' },
  { title: '🔄 A turn', body: '<p>1️⃣ Put down one tile.</p><p>2️⃣ Buy up to <b>3 shares</b> of companies on the board.</p><p>Let’s play a turn against <b>Robo</b> 🤖!</p>' },
];
function startPractice() {
  if (online()) return;
  clearTimeout(timer);
  practice = { intro: 0, saved: inProgress() ? S : null, bought: 0 };
  S = TT.newGame([{ name: 'You', ai: false }, { name: 'Robo', ai: true }]);
  S.opts = { show: true }; S.id = 'practice';
  S.board.fill(TT.EMPTY);
  for (const t of [14, 64, 89]) S.board[t] = TT.LOOSE;
  const mine = [P_TILE, 30, 54, 79, 95, 105], robo = [3, 44, 70, 86, 100, 107];
  S.players[0].tiles = mine; S.players[1].tiles = robo;
  S.pool = S.pool.filter((t) => S.board[t] === TT.EMPTY && !mine.includes(t) && !robo.includes(t));
  S.cur = 0; S.phase = 'play'; S.turn = 1;
  S.log = ['🎓 Practice game'];
  ui = null; selTile = null; cart = []; disp = null; peek = null;
  pump();
}
function endPractice(then) {
  if (!practice) return;
  clearTimeout(timer);
  const sv = practice.saved; practice = null;
  coach.close();
  S = sv; selTile = null; cart = []; disp = null; peek = null;
  ui = then === 'play' ? 'offline' : 'menu';
  render();
  if (then === 'again') startPractice();
}
function pStep() {
  if (practice.intro < P_INTRO.length) return 'intro';
  if (S.cur !== 0 || S.phase === 'over') return S.turn >= 3 || S.phase === 'over' ? 'done' : 'wait';
  if (S.turn >= 3) return 'done';
  if (S.phase === 'play') return selTile === P_TILE ? 'place' : 'tile';
  if (S.phase === 'found') return 'found';
  if (S.phase === 'buy') return cart.length < 2 ? 'buy' : 'done1';
  return 'other';
}
function practiceAllows(a, v) {
  if (['help', 'close', 'peek', 'unpeek', 'unbuy'].includes(a)) return true;
  const st = pStep(), ch = TT.activeChains(S)[0];
  const ok = (st === 'tile' && (a === 'tile' || a === 'cell') && +v === P_TILE) || (st === 'place' && (a === 'place' || (a === 'cell' && +v === P_TILE)))
    || (st === 'found' && a === 'found') || (st === 'buy' && a === 'buy' && +v === ch) || (st === 'done1' && a === 'done');
  if (!ok) toast(st === 'intro' ? 'Tap Next ▶️ in the tip box first.' : st === 'wait' ? 'Wait for Robo 🤖…' : 'In practice, tap what the 👆 shows.');
  return ok;
}
function practiceTip() {
  const i = practice.intro;
  if (i < P_INTRO.length) return { ...P_INTRO[i], step: `${i + 1}/${P_INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const ch = TT.activeChains(S)[0], c = ch != null ? CHAINS[ch] : null;
  switch (pStep()) {
    case 'tile': return { title: '🧩 Pick a tile', point: `[data-a="tile"][data-v="${P_TILE}"]`, body: `<p>These are your tiles. Tile <b>${label(P_TILE)}</b> goes right next to the gray tile <b>${label(14)}</b> on the board. Tap it!</p>` };
    case 'place': return { title: '✅ Put it down', point: '[data-a="place"]', body: '<p>When two tiles touch, they start a new company! Tap <b>Place</b>.</p>' };
    case 'found': return { title: '🎉 A new company!', point: '[data-a="found"]', body: '<p>You started a company, so you pick which one, and you get <b>1 free share</b>!</p><p>$$$ companies cost more, but are worth more.</p>' };
    case 'buy': return { title: '🛒 Buy shares', point: `[data-a="buy"][data-v="${ch}"]`, body: `<p>Buy 2 shares of ${c.emoji} <b>${esc(c.name)}</b>: tap it ${cart.length ? 'once more' : 'twice'}.</p><p>A share’s price goes up as its company gets bigger.</p>` };
    case 'done1': return { title: '💵 Pay', point: '[data-a="done"]', body: '<p>Tap the green button to buy them. Then you get a new tile, and it’s Robo’s turn.</p>' };
    case 'wait': return { title: '🤖 Robo’s turn', body: '<p>Robo is thinking…</p>' };
    case 'done': return { title: '🎉 That’s how it works!', where: 'top',
      body: `<p>When a tile joins two companies, the bigger one <b>buys</b> the smaller one. Its two biggest shareholders get a 💰 <b>bonus</b>, and everyone can sell their shares.</p><p>At the end, all shares are sold and the richest player wins!</p>`,
      buttons: [['▶️ Play for real', () => endPractice('play')], ['🔁 Practice again', () => endPractice('again')]] };
    default: return { title: '…', body: '' };
  }
}

/* ───────── game loop (on this device, or on the host) ───────── */
function pump() {
  if (NET.mode === 'host' && S) { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
  clearTimeout(timer); save(); broadcast(); render(); turnDing(); maybeReport();
  if (!S || S.phase === 'over' || NET.mode === 'client') return;
  const wait = fast ? 350 : 1100;
  if (S.phase === 'bonus') {
    if (bonusAcker() == null) timer = setTimeout(() => { TT.ackBonus(S); pump(); }, online() ? 4500 : wait);
    return;
  }
  const d = TT.decider(S);
  if (d != null && computerPlays(d) && !holding()) timer = setTimeout(function go() {
    if (ui === 'help' && !online()) { timer = setTimeout(go, 400); return; }
    TT.aiAct(S); pump();
  }, wait);
}

// Apply one move for a seat. Returns an error message, or null when it worked.
function applyAction(seat, a) {
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  if (!S || S.phase === 'over' || !a) return 'The game is over.';
  const d = TT.decider(S), mine = seat === d;
  const n = (x) => (Number.isInteger(x) ? x : -1);
  try {
    switch (a.t) {
      case 'place':
        if (S.phase !== 'play' || !mine || !S.players[d].tiles.includes(n(a.tile)) || !TT.analyze(S, a.tile).ok) return "You can't play that tile now.";
        TT.playTile(S, a.tile); break;
      case 'found':
        if (S.phase !== 'found' || !mine || n(a.ch) < 0 || a.ch >= TT.NC || TT.activeChains(S).includes(a.ch)) return 'Pick a company that is not on the board.';
        TT.foundChain(S, a.ch); break;
      case 'surv':
        if (S.phase !== 'survivor' || !mine || !S.pending.tied.includes(a.ch)) return 'Pick one of the tied companies.';
        TT.chooseSurvivor(S, a.ch); break;
      case 'ackBonus':
        if (S.phase !== 'bonus' || seat !== bonusAcker()) return null;
        TT.ackBonus(S); break;
      case 'dispose':
        if (S.phase !== 'dispose' || !mine) return 'Not your turn to decide.';
        TT.dispose(S, n(a.sell), n(a.trade)); break;
      case 'buy': {
        if (S.phase !== 'buy' || !mine) return 'Not your turn to buy.';
        const c = Array.isArray(a.cart) ? a.cart.slice(0, TT.MAX_BUY).map(n).filter((x) => x >= 0 && x < TT.NC) : [];
        TT.buyAndEnd(S, c, !!a.end); break;
      }
      default: return 'Unknown move.';
    }
  } catch (e) { return "That move isn't allowed."; }
  moves++;
  pump();
  return null;
}
/* ───────── ⏸️ finish later (online) ───────── */
// The people who must say OK: everyone in the room (not computers, and not anyone who's away).
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].ai && !S.players[k].away);
let pausedGuests = false, pauseNoSeen = 0;
function pauseAction(seat, ok, leave = false) {
  if (!S) return 'No game.';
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
    await savePaused({ game: 'tile-tycoon', label: '🏢 Tile Tycoon', state, players: people,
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
  S = null; ui = 'paused'; selTile = null; cart = [];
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
  // the host is the one player seat that isn't "remote"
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

function doAction(a) {
  peek = null;
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); return; }
  const err = applyAction(mySeat(), a);
  if (err) toast(err);
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', ai: false, host: false, token: null, userId: null, peerId: null, mic: false, cam: false, screen: false, away: false, ...extra }; }
// Seat numbers of connections at or after `from` move by `delta` (a lobby seat was added or removed).
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from && s < WATCH) NET.net.conns.set(c, s + delta); }

// takeOver = { code, opts, bots }: the host left, so this device opens the same room again (🔁 rematch.js),
// with the same settings and computer players.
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
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, watchers: [] });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && (NET.lobby.length < MAX_PLAYERS || NET.lobby.some((x) => x.ai)), onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null;
      const hs = S.online.hostSeat ?? 0;
      NET.seat = hs >= 0 ? hs : WATCH;
      S.players.forEach((p, k) => {
        if (k === hs) Object.assign(p, { peerId: peer.id, mic: false, cam: false, screen: false, away: false, userId: account.user?.id || p.userId || null });
        else if (p.remote) Object.assign(p, { away: true, peerId: null, mic: false, cam: false, screen: false });
      });
    } else {
      S = null; NET.seat = 0; NET.opts = { show: false, turnTime: NET.opts.turnTime ?? TURN_DEFAULT };
      if (takeOver?.opts) NET.opts = { show: !!takeOver.opts.show, turnTime: okTurnTime(takeOver.opts.turnTime) ? takeOver.opts.turnTime : NET.opts.turnTime };
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
      for (const b of (takeOver?.bots || []).slice(0, MAX_PLAYERS - 1)) NET.lobby.push(lobbySeat({ name: String(b).slice(0, 16), ai: true }));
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
  if (msg.watch) { // a board screen
    const id = WATCH + 1 + NET.watchers.length + Math.floor(Math.random() * 1000);
    NET.watchers.push({ id, peerId: conn.peer });
    return { seat: id };
  }
  const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  const who = { name, token, userId, peerId: conn.peer, mic: false, cam: false, screen: false, away: false, ai: false, remote: true };
  if (!S) { // still in the lobby
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0 && L.length < MAX_PLAYERS) { L.push(lobbySeat(who)); i = L.length - 1; }
    if (i < 0) i = L.findIndex((x) => x.ai);
    if (i < 0) return { error: 'This room is full (6 players).' };
    L[i] = lobbySeat(who);
    setTimeout(() => NET.media?.recall(conn.peer), 800);
    return { seat: i };
  }
  let k = S.players.findIndex((p) => token && p.token === token && p.remote);
  // after ⏸️ finish later: the same account on any device gets its own seat back
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && p.remote);
  if (k < 0) {
    k = S.players.findIndex((p) => p.ai);
    if (k < 0) return { error: 'This game is full. Ask the host to start a new one.' };
    S.log.push(`${name} took over for ${S.players[k].name}`);
  } else S.log.push(`${name} is back!`);
  Object.assign(S.players[k], who);
  setTimeout(() => NET.media?.recall(conn.peer), 800);
  return { seat: k };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'act') { const err = applyAction(seat, msg.a); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'media' && seat < WATCH) {
    const x = S ? S.players[seat] : NET.lobby[seat];
    if (x) { x.mic = !!msg.mic; x.cam = !!msg.cam; x.screen = !!msg.screen; }
    pump();
  }
}

function hostOnLeave(seat) {
  if (seat >= WATCH) { NET.watchers = NET.watchers.filter((w) => w.id !== seat); pump(); return; }
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    if (NET.seat < WATCH && NET.seat > seat) NET.seat--;
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, mic: false, cam: false, screen: false });
  S.log.push(`${p.name} left. A computer plays for them until they come back.`);
  pump();
}

// The host's own device can be just the board (for a TV) instead of a player.
function setHostPlays(plays) {
  const L = NET.lobby, i = L.findIndex((x) => x.host);
  if (plays && i < 0) {
    if (L.length >= MAX_PLAYERS) { toast('The room is full.'); return; }
    L.unshift(lobbySeat({ name: myName() || 'Host', host: true, token: myToken, userId: account.user?.id || null, peerId: NET.peer.id, mic: !!NET.media?.mic, cam: !!NET.media?.cam, screen: !!NET.media?.screen }));
    shiftConns(0, 1); NET.seat = 0;
  } else if (!plays && i >= 0) {
    L.splice(i, 1); shiftConns(i + 1, -1); NET.seat = WATCH;
  }
  pump();
}

function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Add a computer or wait for someone to join.'); return; }
  S = TT.newGame(L.map((x) => ({ name: x.name, ai: x.ai })));
  S.players.forEach((p, k) => { const x = L[k]; Object.assign(p, { token: x.token, userId: x.userId, peerId: x.peerId, mic: x.mic, cam: x.cam, screen: x.screen, away: false, remote: !x.ai && !x.host }); });
  S.opts = { show: !!NET.opts.show, turnTime: NET.opts.turnTime || 0 };
  turnClock.reset();
  S.online = { code: NET.code, hostSeat: L.findIndex((x) => x.host) };
  NET.lobby = null; selTile = null; cart = []; disp = null; peek = null;
  pump();
}
// Back to the lobby with the same people, for another game. keep (🔁 Play again): only these seats come along
// (the others were sent away); without it, anyone who left becomes a computer player.
function backToLobby(keep) {
  const hs = S.online?.hostSeat ?? 0;
  const ks = S.players.map((p, k) => k).filter((k) => !keep || keep.includes(k));
  NET.lobby = ks.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, ai: p.ai || p.away, host: k === hs, token: p.token, userId: p.userId, peerId: p.away ? null : p.peerId, mic: p.mic, cam: p.cam, screen: p.screen }); });
  if (keep) {
    // seats moved up: tell the connections their new seat numbers (board screens keep theirs)
    for (const [c, s] of [...NET.net.conns]) {
      if (s >= WATCH) continue;
      const i = ks.indexOf(s);
      if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
    }
    if (NET.seat < WATCH) NET.seat = Math.max(0, ks.indexOf(NET.seat));
  }
  NET.opts = { show: !!S.opts?.show, turnTime: S.opts?.turnTime ?? 0 };
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: everything except other people's tiles and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.pool = Array(S.pool.length).fill(-1);
  v.players.forEach((p, k) => { if (k !== seat) p.tiles = []; delete p.token; });
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, ai, host, mic, cam, screen, peerId, userId }) => ({ name, ai, host, mic, cam, screen, peerId, userId })); }
function screensCount() { return NET.watchers.length + (NET.mode === 'host' && NET.seat >= WATCH ? 1 : 0); }
// 👀 What a watcher gets: nobody's tiles (seat -1 is nobody's), and with 🙈 secret share counts only which companies
// each player owns (what the other players see), with the shares left in the bank sent on their own.
function watchView() {
  if (S) {
    const v = viewFor(-1);
    if (!S.opts?.show && S.phase !== 'over') {
      v.bankLeft = CHAINS.map((_, c) => TT.bank(S, c));
      v.players.forEach((p) => { p.shares = p.shares.map((n) => (n ? 1 : 0)); });
    }
    return { t: 'state', seat: -1, S: v, code: NET.code, screens: NET.screens };
  }
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), opts: NET.opts, code: NET.code, screens: NET.screens };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  NET.screens = screensCount();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, screens: NET.screens }));
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, opts: NET.opts, code: NET.code, screens: NET.screens })); }
  updateMediaTargets();
  NET.watch?.send();
  backup.send();
}

/* ───────── online: joining someone's game ───────── */
// watch: join as a 📺 board screen. look: join as a 👀 watcher (a person who doesn't play).
async function joinGame(code, watch, look = false) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!watch && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  if (!/^[A-Z0-9]{5}$/.test(code)) { NET.msg = 'The room code has 5 letters and numbers.'; render(); return; }
  NET.busy = true; NET.msg = `Joining ${code}…`; render();
  let peer = null;
  try {
    peer = await createPeer();
    const client = new NetClient(peer, code, {
      name: watch ? 'Board' : myName(), token: myToken, userId: account.user?.id || null, watch: watch ? 'board' : !!look,
      onMessage: clientOnMessage,
      onClose: () => { if (NET.mode === 'client' && NET.net === client) { if (!watch && again.hostGone()) return; NET.lost = true; retries = 0; autoReconnect(); render(); } },
    });
    // 👀 the watcher list, and the host giving a watcher a seat (they join again as a player). Not for a board screen.
    if (!watch) watchClient(client, { onChange: () => { updateMediaTargets(); render(); }, onSeat: () => joinGame(code) });
    await client.connect();
    leaveOnline(true); // hang up any old, broken connection
    Object.assign(NET, { mode: 'client', code, peer, net: client, msg: '', lost: false, seat: watch ? WATCH : look ? -1 : 0, watching: !watch && !!look });
    if (!watch) setupMedia(peer);
    setURL(watch ? { board: code } : look ? { watch: code } : { join: code });
    ui = null;
  } catch (e) {
    try { peer?.destroy(); } catch (x) { /* */ }
    NET.msg = e.message || String(e);
  } finally { NET.busy = false; render(); }
}
// Lost the host: keep trying to get back in by ourselves (a TV has nobody to tap Reconnect).
let retryTimer = 0, retries = 0;
function autoReconnect() {
  clearTimeout(retryTimer);
  if (!NET.lost || retries >= 40) return;
  retryTimer = setTimeout(async () => {
    if (!NET.lost) return;
    retries++;
    if (await backup.takeOver()) return;   // ⭐ the host is gone and I'm the backup
    await joinGame(NET.code, isScreen(), NET.watching);
    if (NET.lost) autoReconnect(); else retries = 0;
  }, backup.wait());
}
function clientOnMessage(msg) {
  if (backup.fromHost(msg)) return;
  if (reacts.fromHost(msg) || again.fromHost(msg)) return;
  switch (msg.t) {
    case 'welcome': NET.seat = msg.seat; break;
    case 'state': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; NET.screens = msg.screens || 0;
      if (!S || S.phase !== msg.S.phase || S.cur !== msg.S.cur) cart = [];
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      if (selTile != null && !(S.players[NET.seat]?.tiles || []).includes(selTile)) selTile = null;
      updateMediaTargets(); render(); turnDing(); maybeReport(); break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.opts = msg.opts || {}; NET.screens = msg.screens || 0; S = null; updateMediaTargets(); render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}

// Stop being online. quiet = we're about to connect again, so leave the screen alone.
function leaveOnline(quiet) {
  clearTimeout(timer);
  try { NET.media?.stopAll(); } catch (e) { /* */ }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, media: null, lobby: null, lost: false, watchers: [], screens: 0, watch: null, watching: quiet ? NET.watching : false });
  turnUntil = 0; turnClock.reset();
  $('audio').innerHTML = ''; $('screens').innerHTML = '';
  if (quiet) return;
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; releasePaused(S.resumeId, st); }
  }
  setURL({});
  const saved = loadJSON(KEY);
  S = saved && saved.v === 1 && saved.phase !== 'over' ? saved : null;
  selTile = null; cart = []; disp = null; peek = null;
  ui = 'menu';
  pump();
}
function setURL(params) {
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  // keep test settings for a private PeerJS server
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
const shareLink = () => { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); };

/* ───────── voice, camera and screen sharing ───────── */
function setupMedia(peer) {
  NET.media = new Media(() => { renderAudio(); renderScreens(); renderCams(); renderHeader(); });
  NET.media.onScreenEnded = () => reportMedia();
  NET.media.attach(peer);
}
function updateMediaTargets() {
  if (!NET.media) return;
  const list = S ? S.players.filter((p) => !p.away && !p.ai) : (NET.lobby || []).filter((x) => !x.ai);
  NET.media.setTargets(isScreen() ? [] : [...list.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
}
function reportMedia() {
  const mic = !!NET.media?.mic, cam = !!NET.media?.cam, screen = !!NET.media?.screen;
  if (NET.mode === 'client') NET.net.send({ t: 'media', mic, cam, screen });
  else if (NET.mode === 'host') { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.mic = mic; x.cam = cam; x.screen = screen; } pump(); }
  render();
}
// Taps are done one after another, so tapping 🎤 and 📷 quickly can't undo each other.
let mediaQueue = Promise.resolve();
function queueMedia(fn) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await fn(m); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
const toggleMic = () => queueMedia((m) => m.setMic(!m.mic));
const toggleCam = () => queueMedia((m) => m.setCam(!m.cam));
const toggleScreen = () => queueMedia((m) => m.setScreen(!m.screen));
function nameOfPeer(id) {
  const list = S ? S.players : NET.lobby || [];
  return list.find((x) => x.peerId === id)?.name || 'Someone';
}
function renderAudio() {
  const box = $('audio'); if (!NET.media) { box.innerHTML = ''; return; }
  const wp = new Set(watchPeers()); // 👀 watchers' sound is played by watchMedia()
  const want = new Map([...NET.media.remote].filter(([id, st]) => st.getAudioTracks().length && !wp.has(id)));
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
}
// Other players' shared screens show in little windows in the corner.
function renderScreens() {
  const box = $('screens'); if (!NET.media) { box.innerHTML = ''; return; }
  const want = new Map([...NET.media.remoteScreen].filter(([id, st]) => st.getVideoTracks().length && !hiddenScreens.has(id + ':' + st.id)));
  for (const el of [...box.children]) {
    const v = el.querySelector('video');
    if (!want.has(el.dataset.peer) || v.srcObject !== want.get(el.dataset.peer)) el.remove(); else { want.delete(el.dataset.peer); el.querySelector('b').textContent = `🖥️ ${nameOfPeer(el.dataset.peer)}'s screen ${el.classList.contains('min') ? '▸' : '▾'}`; }
  }
  for (const [id, stream] of want) {
    const el = document.createElement('div'); el.className = 'shot' + (innerWidth <= 900 ? ' min' : ''); el.dataset.peer = id; el.dataset.stream = stream.id;
    el.innerHTML = `<div class="shotbar"><b data-a="minScreen"></b><button data-a="bigScreen" aria-label="Bigger">⤢</button><button data-a="hideScreen" aria-label="Close">✖</button></div><video autoplay playsinline muted></video>`;
    el.querySelector('b').textContent = `🖥️ ${nameOfPeer(id)}'s screen ${el.classList.contains('min') ? '▸' : '▾'}`;
    const v = el.querySelector('video'); v.srcObject = stream; v.play().catch(() => {});
    box.append(el);
  }
}
// Puts each person's camera picture where their face goes (any element with data-vid="<seat>"),
// the same way as Yaniv, Casino and the other games.
const vids = new Map(); // seat -> <video>
function renderCams() {
  const m = NET.media;
  const people = !online() || !m ? [] : S ? S.players.map((p, k) => ({ k, peerId: !p.away && !p.ai ? p.peerId : null, cam: p.cam }))
    : (NET.lobby || []).map((x, k) => ({ k, peerId: x.ai ? null : x.peerId, cam: x.cam }));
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
  watchMedia(m); // 👀 watchers' sound and pictures
}
// iPads only play sound after a tap, so try again on every tap.
document.addEventListener('pointerdown', () => { for (const a of document.querySelectorAll('#audio audio, #screens video, video.cam')) if (a.paused) a.play().catch(() => {}); });

// A little "ding" when it becomes your turn in an online game.
let lastDing = '';
function turnDing() {
  if (!online() || !S || S.phase === 'over') return;
  const d = TT.decider(S), key = S.turn + ':' + S.phase + ':' + d;
  if (canAct(d) && (S.phase === 'play' || S.phase === 'dispose') && key !== lastDing) {
    lastDing = key;
    try {
      const ac = turnDing.ac || (turnDing.ac = new (window.AudioContext || window.webkitAudioContext)());
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.4);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.4);
    } catch (e) { /* no sound */ }
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(80);
  }
}

/* ───────── stats (accounts in Supabase) ───────── */
// When a game ends, a signed-in player's device sends the result once. If it can't
// (offline, or stats not set up yet), it keeps it and tries again later.
let lastReport = '';
function maybeReport() {
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null) return;
  if (NET.mode === 'offline' && !S.players[me].userId) { S.players[me].userId = account.user.id; save(); }
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', turns: S.turn, sharesShown: !!S.opts?.show, startedAt: S.startedAt,
    players: S.players.map((p) => ({ userId: p.userId || null, name: p.name.replace(' 🤖', ''), isBot: !!p.ai, cash: p.cash,
      bonuses: p.stats?.bonuses || 0, founded: p.stats?.founded || 0, mergers: p.stats?.mergers || 0 })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run tile-tycoon/supabase/tiletycoon.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('tiletycoon_report_game', { g }); lastReport = 'sent'; }
  catch (e) {
    const msg = statsError(e);
    // Keep it for later unless the server said the game itself is wrong.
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
    try { await rpc('tiletycoon_report_game', { g }); } catch (e) { if (!/only report games|Bad game|Unknown player/i.test(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('tiletycoon_stats', { p: userId }) : null, rpc('tiletycoon_leaderboard')]);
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
  if (v.loading) return h + '<p class="soft">Loading…</p><div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>';
  if (v.err) return h + `<p class="note">${esc(v.err)}</p><div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when it ends and someone wins.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.avgPlace ?? '—'}</b><span>🎖️ average place</span></div>
        <div class="stat"><b>${money(s.bestCash || 0)}</b><span>💰 best finish</span></div>
        <div class="stat"><b>${money(s.avgCash || 0)}</b><span>💵 average finish</span></div>
        <div class="stat"><b>${money(s.bonuses || 0)}</b><span>🎁 bonuses earned</span></div>
        <div class="stat"><b>${s.founded}</b><span>🎉 companies started</span></div>
        <div class="stat"><b>${s.mergers}</b><span>🤝 mergers made</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>👥 wins with real people</span></div>
      </div>`;
      if (d.timeline.length > 1) {
        let w = 0;
        const pts = d.timeline.map((t, i) => { w += t.w; return Math.round((100 * w) / (i + 1)); });
        h += '<h4>Win % over time</h4><div class="spark">' + pts.map((p, i) => `<span style="height:${Math.max(4, p)}%" class="${d.timeline[i].w ? 'w' : 'l'}"></span>`).join('') + '</div>';
      }
      if (d.opponents.length) {
        h += '<h4>Against each person</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>You finished ahead</th><th>Behind</th></tr>'
          + d.opponents.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${o.user_id}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.ahead}</td><td>${o.behind}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Money</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${money(r.cash)}</td><td class="tbl">${r.table.map((p) => `${p.bot ? '🤖' : '🙂'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Best finish</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${p.id}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${money(p.bestCash || 0)}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function renderHeader() {
  const scr = isScreen(), player = online() && !scr;
  $('speedBtn').style.display = NET.mode === 'client' ? 'none' : '';
  $('speedBtn').textContent = fast ? '🐇' : '🐢';
  $('micBtn').style.display = player ? '' : 'none';
  $('micBtn').textContent = NET.media?.mic ? '🎤' : '🔇';
  $('micBtn').classList.toggle('on', !!NET.media?.mic);
  $('camBtn').style.display = player ? '' : 'none';
  $('camBtn').textContent = NET.media?.cam ? '📷' : '🚫';
  $('camBtn').classList.toggle('on', !!NET.media?.cam);
  $('shareBtn').style.display = player && !watching() && Media.canShareScreen() ? '' : 'none';
  $('shareBtn').classList.toggle('on', !!NET.media?.screen);
  $('viewBtn').style.display = S && !scr && !watching() ? '' : 'none'; // 👀 a watcher has no tiles to show big
  $('viewBtn').textContent = handView ? '🗺️' : '📋';
  $('roomTag').textContent = online() && NET.code ? '🌐 ' + NET.code : '';
  document.body.classList.toggle('tv', scr && !!S);
  document.body.classList.toggle('handview', handView && !!S && !scr && !watching());
}

// One player's shares: exact numbers if you're allowed to see them, otherwise just which companies.
function sharesHTML(p, k) {
  const exact = seesCounts(k);
  const sh = p.shares.map((n, c) => (n ? `<span style="color:${CHAINS[c].color};filter:brightness(1.4)">${CHAINS[c].emoji}${exact ? n : ''}</span>` : '')).join('');
  return sh || '<span style="opacity:.6">no shares</span>';
}

function render() {
  if (NET.mode === 'client') updateMediaTargets(); // 👀 new watchers join the camera/mic list
  renderMain(); renderCams(); renderHostTools();
  if (practice) coach.show(practiceTip()); else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // the usageGame call counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('tile-tycoon', S.id, lengthGuess(S.players.length, S.players.filter((p) => !p.ai).length, S.opts?.turnTime || 0), S.startedAt, { skip: !!S.resumed });
}
function renderMain() {
  sizeBoard(); renderHeader();
  if (!S) { for (const id of ['board', 'players', 'companies', 'log', 'hand', 'actions', 'msg', 'mine', 'turnBox']) $(id).innerHTML = ''; renderModal(); return; }
  const z = TT.sizes(S), me = mySeat(), mine = me != null ? new Set(S.players[me].tiles) : new Set();
  const d = TT.decider(S), myPlay = canAct(d) && S.phase === 'play';

  // board
  let h = '';
  for (let i = 0; i < TT.N; i++) {
    const v = S.board[i]; let cls = 'cell', style = '', txt = label(i);
    if (v === TT.LOOSE) cls += ' loose';
    else if (v >= 0) { cls += ' chain' + (z[v] >= TT.SAFE ? ' safe' : ''); style = `background:${CHAINS[v].color}`; txt = CHAINS[v].emoji; }
    else if (i === selTile && myPlay) cls += ' sel';
    else if (mine.has(i)) cls += ' mine';
    if (i === S.lastTile) cls += ' last';
    h += `<div class="${cls}" style="${style}" data-a="cell" data-v="${i}">${txt}</div>`;
  }
  $('board').innerHTML = h;

  // header
  const cp = S.players[S.cur];
  $('turnBox').textContent = S.phase === 'over' ? '🏁 Game over!' : `${S.cur === me ? '⭐ Your' : pIcon(cp) + ' ' + cp.name + "'s"} turn · 🧱 ${S.pool.length} tiles left`;

  // players
  wantAvatars(S.players.map((p) => p.userId));
  $('players').innerHTML = S.players.map((p, k) => {
    const tags = (online() && k === me ? ' <span class="you">you</span>' : '') + (p.mic && !p.away ? ' 🎤' : '') + (p.cam && !p.away ? ' 📷' : '') + (p.screen && !p.away ? ' 🖥️' : '') + (p.away ? ' <span class="away">away</span>' : '');
    return `<div class="pl ${k === S.cur && S.phase !== 'over' ? 'cur' : ''}"><div class="pic" data-vid="${k}">${pAvatar(p)}</div>
      <div style="flex:1;min-width:0"><div style="display:flex;gap:6px"><span class="nm">${esc(p.name)}${tags}</span><span class="cash">${money(p.cash)}</span></div>
      <div class="sh">${sharesHTML(p, k)}</div></div></div>`;
  }).join('') + (S.opts?.show ? '' : '<div class="hint">🙈 Other players’ share counts are hidden.</div>');

  // companies
  $('companies').innerHTML = '<tr><th>Company</th><th>Size</th><th>Price</th><th>Left</th></tr>' + CHAINS.map((c, k) =>
    `<tr class="${z[k] ? '' : 'off'}"><td><span class="dot" style="background:${c.color}"></span>${c.emoji} ${c.name} <span style="color:var(--muted);font-size:12px">${tierTxt(k)}</span></td>
     <td>${z[k] ? z[k] + (z[k] >= TT.SAFE ? ' 🔒' : '') : '—'}</td><td>${money(TT.priceAt(k, Math.max(2, z[k])))}</td><td>${S.bankLeft?.[k] ?? TT.bank(S, k)}</td></tr>`).join('');

  // With hidden shares you have to remember who bought what, so only the latest news is shown.
  $('log').innerHTML = S.log.slice(S.opts?.show ? -30 : -6).reverse().map((l) => `<div>${esc(l)}</div>`).join('');

  // my money and shares, and my tiles
  $('mine').innerHTML = me == null ? (watching() ? '<span class="watchnote">👀 Watching</span>' : '') : `<span class="cash">💵 ${money(S.players[me].cash)}</span> ${S.players[me].shares.some((n) => n) ? sharesHTML(S.players[me], me) : S.phase === 'over' ? '' : '<span style="opacity:.6">no shares yet</span>'}`;
  $('hand').innerHTML = me == null ? '' : S.players[me].tiles.slice().sort((a, b) => a - b).map((t) => {
    const a = TT.analyze(S, t), bad = !a.ok;
    const mark = a.dead ? '<small>✖</small>' : a.blocked ? '<small>⏳</small>' : '';
    return `<button class="tile ${bad ? 'bad' : ''} ${t === selTile && myPlay ? 'sel' : ''}" data-a="tile" data-v="${t}" ${myPlay && !bad ? '' : 'disabled'}>${label(t)}${mark}</button>`;
  }).join('');

  // message + actions
  let msg = '', act = '';
  const last = S.log[S.log.length - 1] || '';
  if (S.phase === 'over') msg = '🏁 ' + esc(S.final.why);
  else if (myPlay) {
    msg = `Your turn, ${esc(S.players[d].name)}! Tap a tile to play 👇`;
    if (selTile != null) {
      const a = TT.analyze(S, selTile);
      const what = { single: '', grow: ' (grows a company)', found: ' (starts a company! 🎉)', merge: ' (MERGER! 🤝)' }[a.type];
      act = `<button class="btn go" data-a="place">✅ Place ${label(selTile)}${what}</button>`;
    }
  } else if (S.phase === 'buy' && canAct(d)) {
    const spent = cart.reduce((t, c) => t + TT.price(S, c), 0);
    msg = `🛒 Buy up to 3 shares · You have ${money(cp.cash - spent)}`;
    const act2 = TT.activeChains(S);
    if (!act2.length) msg = 'No companies to buy yet.';
    act = act2.map((c) => `<button class="co" style="background:${CHAINS[c].color};color:${textOn(CHAINS[c].color)}" data-a="buy" data-v="${c}" ${TT.canBuy(S, c, cart) ? '' : 'disabled'}>
      <b>${CHAINS[c].emoji}</b>${money(TT.price(S, c))}<span class="n">${TT.bank(S, c) - cart.filter((x) => x === c).length} left</span></button>`).join('');
    act += `<div id="cart">${cart.map((c, k) => `<button data-a="unbuy" data-v="${k}" aria-label="remove">${CHAINS[c].emoji}✖</button>`).join('')}</div>`;
    act += `<button class="btn go" data-a="done">${cart.length ? `✅ Buy (${money(spent)})` : '✅ Done'}</button>`;
    if (TT.canEnd(S)) act += `<button class="btn warn" data-a="askEnd">🏁 End game</button>`;
  } else if (canAct(d)) msg = esc(last);
  else if (d != null && computerPlays(d)) msg = `🤖 ${esc(S.players[d].name)} is thinking… <span class="soft">${esc(last)}</span>`;
  else if (d != null && online()) msg = `⏳ Waiting for ${esc(S.players[d].name)}… <span class="soft">${esc(last)}</span>`;
  else msg = esc(last);
  $('msg').innerHTML = msg;
  $('actions').innerHTML = act;
  renderModal();
}

// The decision or announcement on screen right now, if any: [key, html].
function decisionModal() {
  const d = TT.decider(S);
  const key = [S.turn, S.phase, S.merge?.k, S.merge?.j].join(':');
  if (S.phase === 'bonus' && !isScreen()) return [key, bonusHTML()];
  if (S.phase === 'bonus' && isScreen()) return [key, bonusHTML(true)];
  if (S.phase === 'found' && canAct(d)) {
    const act = new Set(TT.activeChains(S));
    return [key, `<h2>🎉 You started a new company!</h2><p>Pick which one. You get 1 free share. ($$$ companies cost more but are worth more.)</p><div class="row">` +
      CHAINS.map((c, k) => act.has(k) ? '' : `<button class="co" style="background:${c.color};color:${textOn(c.color)};min-width:120px" data-a="found" data-v="${k}"><b>${c.emoji}</b>${c.name}<span class="n">${tierTxt(k)}</span></button>`).join('') + `</div>${peekBtn()}`];
  }
  if (S.phase === 'survivor' && canAct(d)) {
    return [key, `<h2>🤝 It's a tie!</h2><p>These companies are the same size. Which one should take over the others?</p><div class="row">` +
      S.pending.tied.map((k) => `<button class="co" style="background:${CHAINS[k].color};color:${textOn(CHAINS[k].color)};min-width:130px" data-a="surv" data-v="${k}"><b>${CHAINS[k].emoji}</b>${CHAINS[k].name}</button>`).join('') + `</div>${peekBtn()}`];
  }
  if (S.phase === 'dispose' && canAct(d)) return [key, disposeHTML()];
  return null;
}
const peekBtn = () => '<div class="row"><button class="btn gray small" data-a="peek">👀 Look at the board</button></div>';

function renderModal() {
  let m = '';
  $('peekBar').classList.remove('show');
  if (ui === 'paused') m = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) m = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
  else if (S && holding()) m = waitHTML(S.players.filter((p) => !p.ai).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (NET.lost) m = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>The host's game isn't answering. They may have closed or reloaded the page.</p><p class="soft">${retries < 40 ? '🔁 Trying to reconnect by itself…' : 'Tap Reconnect when they’re back.'} ${isScreen() ? '' : 'Your seat is saved.'}</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button><button class="btn go" data-a="reconnect">🔁 Reconnect</button></div>`;
  else if (ui === 'help') m = helpHTML();
  else if (ui === 'stats') m = statsHTML();
  else if (ui === 'offline') m = offlineHTML();
  else if (ui === 'online') m = onlineHTML();
  else if (ui === 'menu' || (!S && !NET.lobby)) m = menuHTML();
  else if (ui === 'confirmNew') m = `<h2>Start a new game?</h2><p>Your game in progress will be thrown away.</p><div class="row"><button class="btn gray" data-a="go" data-v="offline">↩️ No</button><button class="btn warn" data-a="startNow">🔄 New game</button></div>`;
  else if (ui === 'confirmLeave') m = `${gameNameTag('🏢 Tile Tycoon')}<h2>🚪 Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : isScreen() ? 'This device stops showing the board.' : watching() ? 'You stop watching. You can watch again with the same code.' : 'A computer will play for you. You can come back with the same code.'}</p>${S && S.phase !== 'over' && !isScreen() && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !isScreen() && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn warn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmEnd') m = `<h2>🏁 End the game?</h2><p>Everyone gets their bonuses and sells all their shares. The richest player wins!</p><div class="row"><button class="btn gray" data-a="close">↩️ Not yet</button><button class="btn warn" data-a="endNow">🏁 End it</button></div>`;
  else if (!S && NET.lobby) m = lobbyHTML();
  else if (S.phase === 'over') m = overHTML();
  else {
    const dm = decisionModal();
    if (dm) {
      if (peek === dm[0]) $('peekBar').classList.add('show');
      else { peek = null; m = dm[1]; }
    }
  }
  $('modal').innerHTML = m;
  $('modal').classList.toggle('wide', ui === 'stats');
  $('overlay').classList.toggle('show', !!m);
}

function bonusHTML(screen) {
  const mg = S.merge, dch = mg.defuncts[mg.k];
  const rows = mg.bonuses.length ? mg.bonuses.map((b) => `<div class="rank"><span>${pAvatar(S.players[b.k])} ${esc(S.players[b.k].name)} <small style="opacity:.7">(${b.kind})</small></span><b>+${money(b.amt)}</b></div>`).join('')
    : '<p>Nobody owned any shares, so no bonus.</p>';
  const ack = bonusAcker();
  const btn = screen || ack == null ? '<p class="soft">⏳ Moving on in a moment…</p>'
    : ack === mySeat() ? `<div class="row"><button class="btn gray" data-a="peek">👀 Look at the board</button><button class="btn go" data-a="ackBonus">👍 OK</button></div>`
    : `<p class="soft">⏳ Waiting for ${esc(S.players[ack].name)} to tap OK…</p>${peekBtn()}`;
  return `<h2>🤝 Merger!</h2><p><b>${cn(mg.surv)}</b> (size ${TT.sizeOf(S, mg.surv)}) swallows <b>${cn(dch)}</b> (size ${mg.dsize}).</p>
    <p>💰 Bonuses for the biggest ${CHAINS[dch].emoji} shareholders:</p>${rows}
    ${mg.order.length ? `<p class="soft">Next, everyone with ${CHAINS[dch].emoji} shares picks: sell, trade, or keep.</p>` : ''}${btn}`;
}

// Who owns the most of company c, as far as this device is allowed to know.
function ownersHTML(c) {
  const me = mySeat();
  const list = S.players.map((p, k) => ({ p, k, n: p.shares[c] })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  if (!list.length) return 'Nobody owns any yet.';
  if (S.opts?.show) return list.map((x, i) => `${i === 0 ? '👑 ' : ''}${x.k === me ? '<b>You</b>' : esc(x.p.name)} ${x.n}`).join(' · ');
  const mineN = me != null ? S.players[me].shares[c] : 0;
  const others = list.filter((x) => x.k !== me).map((x) => esc(x.p.name));
  return `${mineN ? `<b>You</b> ${mineN}` : 'You have none'}${others.length ? ` · ${others.join(', ')} ${others.length > 1 ? 'have' : 'has'} some 🙈` : ' · nobody else has any'}`;
}

function disposeHTML() {
  const info = TT.disposeInfo(S), key = S.turn + ':' + S.merge.k + ':' + S.merge.j;
  if (!disp || disp.key !== key) disp = { key, sell: info.have, trade: 0 };
  const keep = info.have - disp.sell - disp.trade, D = CHAINS[info.d], V = CHAINS[info.surv];
  const after = TT.survivorSizeAfter(S), vPrice = TT.priceAt(info.surv, after), left = TT.bank(S, info.surv);
  return `<h2>${D.emoji} ${D.name} is gone!</h2>
    <p>You have <b>${info.have}</b> ${D.emoji} shares. What do you want to do with them?</p>
    <div class="facts">
      <div>💵 <b>${D.emoji} ${D.name}</b> sells for <b>${money(info.price)}</b> a share.</div>
      <div>🔁 <b>${V.emoji} ${V.name}</b> will have ${after} tiles: <b>${money(vPrice)}</b> a share · <b>${left}</b> left to trade for.</div>
      <div>👥 Who owns ${V.emoji}: ${ownersHTML(info.surv)}</div>
    </div>
    <div class="step"><span class="lab">💵 Sell for ${money(info.price)}</span><button data-a="dsp" data-v="sell,-1">−</button><span class="v">${disp.sell}</span><button data-a="dsp" data-v="sell,1">+</button></div>
    <div class="step"><span class="lab">🔁 Trade 2 ${D.emoji} → 1 ${V.emoji}</span><button data-a="dsp" data-v="trade,-2">−</button><span class="v">${disp.trade}</span><button data-a="dsp" data-v="trade,2">+</button></div>
    <div class="step"><span class="lab">📦 Keep</span><span class="v" style="min-width:184px">${keep}</span></div>
    <p class="soft" style="font-size:15px">Selling gets ${money(disp.sell * info.price)}. Trading gets ${disp.trade / 2} ${V.emoji} share${disp.trade === 2 ? '' : 's'} (worth ${money(disp.trade / 2 * vPrice)}).
    Kept shares only count again if ${D.name} starts up again later.${info.maxTrade < info.have - (info.have % 2) ? ` (Only ${info.maxTrade / 2} ${V.emoji} shares left to trade for.)` : ''}</p>
    <div class="row"><button class="btn gray" data-a="peek">👀 Look at the board</button><button class="btn go" data-a="dspDone">✅ Done</button></div>`;
}

function overHTML() {
  const ranked = S.players.map((p, k) => ({ p, k })).sort((a, b) => b.p.cash - a.p.cash);
  const top = ranked[0].p.cash;
  const bon = S.final.chains.map((c) => c.bonuses.map((b) => `${CHAINS[c.ch].emoji} ${esc(S.players[b.k].name)} +${money(b.amt)}`).join(' · ')).filter(Boolean).join('<br>');
  const friendsBtn = watching() ? '' : friendButton(S.players);   // 👥 ask the other players to be friends
  const btns = isScreen() && NET.mode === 'client' ? '<p class="soft">⏳ The host can start another game.</p><div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>'
    : NET.mode === 'client' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>'
    : NET.mode === 'host' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn go" data-a="go" data-v="offline">🔄 Play again</button><button class="btn gray" data-a="go" data-v="menu">☰ Menu</button></div>';
  return `<h2>🏆 ${ranked.filter((r) => r.p.cash === top).map((r) => esc(r.p.name)).join(' & ')} win${ranked[1] && ranked[1].p.cash === top ? '' : 's'}!</h2>
    <p class="soft">${esc(S.final.why)} Final bonuses were paid and all shares were sold.</p>
    ${ranked.map((r, i) => `<div class="rank ${r.p.cash === top ? 'win' : ''}"><span>${['🥇', '🥈', '🥉'][i] || '🎖️'} ${pAvatar(r.p)} ${esc(r.p.name)}</span><b>${money(r.p.cash)}</b></div>`).join('')}
    ${bon ? `<p style="font-size:14px" class="soft">Final bonuses:<br>${bon}</p>` : ''}${watching() ? '' : reportNote()}${friendsBtn}${btns}`;
}

const shareTip = () => tip('🔢 Share counts', OPT_HELP.show);
const showToggle = (on, act) => `<button class="btn ${on ? '' : 'gray'} small" data-a="${act}">${on ? '👀 Everyone’s shares are shown' : '🙈 Share counts are secret'}</button>`;
const inProgress = () => NET.mode === 'offline' && S && S.phase !== 'over';
// The main screen: pick a way to play, see stats, sign in.
function menuHTML() {
  return `<div class="setup menu"><h2 class="title">🏢 Tile Tycoon</h2><p class="soft">Build companies, buy shares, get rich in mergers!</p>
    ${accountHTML()}
    ${inProgress() ? `<button class="big go" data-a="continue">▶️ Continue your game<small>vs ${S.players.filter((p) => p.ai).length} computer${S.players.filter((p) => p.ai).length > 1 ? 's' : ''} · turn ${S.turn}</small></button>` : ''}
    <div class="menugrid">
      <button class="big" data-a="go" data-v="offline">📴 Play offline<small>You against the computer</small></button>
      <button class="big" data-a="go" data-v="online">🌐 Play online<small>Each person on their own device</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>The rules, quickly</small></button>
      <button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice turn with a coach</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div></div>`;
}
function offlineHTML() {
  return `<div class="setup"><h2>📴 Play offline</h2><p>You against the computer players.</p>
    <div class="prow"><span class="lab2">Your name</span><input data-f="soloName" value="${esc(solo.name || myName())}" maxlength="14" placeholder="Name"></div>
    <div class="step"><span class="lab">🤖 Computers</span><button data-a="bots" data-v="-1">−</button><span class="v">${solo.bots}</span><button data-a="bots" data-v="1">+</button></div>
    <div style="font-size:30px;margin:-4px 0 6px">🙂 ${'🤖'.repeat(solo.bots)}</div>
    <div class="row" style="margin-top:0;align-items:center">${shareTip()}${showToggle(solo.show, 'soloShow')}</div>
    ${account.user ? `<p class="soft" style="font-size:15px">📊 This game will count in ${esc(account.user.name)}’s stats.</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button>
      <button class="btn go" data-a="start">▶️ ${inProgress() ? 'Start a new game' : 'Start!'}</button></div></div>`;
}
function onlineHTML() {
  return `<div class="setup"><h2>🌐 Play online</h2>
    <p>Everyone plays on their own device, and you can talk with 🎤.</p>
    ${account.user ? `<div class="acct">🙂 Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    <p style="margin-top:18px">…or join someone's room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:14px">👀 Watch: see the game without playing.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="joinBoard" ${NET.busy ? 'disabled' : ''}>📺 Join as the board screen</button></div>
    <p class="soft" style="font-size:14px">📺 Board screen: put a TV or a spare iPad in the middle to show the whole board, while everyone plays from their own device.</p>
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
// A game usually ends after about 70 tiles are placed, one a turn, shared out among the players. A person's turn (place a
// tile and buy shares) takes about 30 seconds (less with a short turn timer), a computer's about 3. Plus about 6 mergers.
function lengthGuess(players, people, turnTime) {
  const bots = Math.max(0, players - people);
  const humanSec = turnTime ? Math.min(30, turnTime * 0.5) : 30;
  const turns = 70;
  const sec = turns * (people * humanSec + bots * 3) / Math.max(1, players) + 6 * (people * Math.min(12, humanSec) + 5);
  return {
    minutes: sec / 60, players,
    key: `people=${people}|turn=${turnTime || 0}`,
    how: `A game is about ${turns} turns, about ${Math.round(turns / Math.max(1, players))} each for ${players} players (${people} ${people === 1 ? 'person' : 'people'}). A person's turn takes about ${Math.round(humanSec)} seconds and a computer's about 3.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host', hostPlays = L.some((x) => x.host);
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="prow lob"><span class="pic" style="font-size:26px" data-vid="${i}">${x.ai ? '🤖' : avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${x.mic ? ' 🎤' : ''}${x.cam ? ' 📷' : ''}${x.screen ? ' 🖥️' : ''}</span>
    ${host && x.ai ? `<button class="x" data-a="lobbyRm" data-v="${i}" aria-label="Remove">✖</button>` : ''}</div>`).join('');
  const screens = NET.screens ? `<div class="prow lob"><span style="font-size:26px">📺</span><span class="nm2">${NET.screens} board screen${NET.screens > 1 ? 's' : ''}${isScreen() ? ' <span class="you">this device</span>' : ''}</span></div>` : '';
  const media = isScreen() ? '' : watching() ? `<button class="btn ${NET.media?.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media?.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button>`
    + `<button class="btn ${NET.media?.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media?.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button>` : `<button class="btn ${NET.media?.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media?.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button>`
    + `<button class="btn ${NET.media?.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media?.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button>`
    + (Media.canShareScreen() ? `<button class="btn ${NET.media?.screen ? 'go' : 'gray'} small" data-a="screen">${NET.media?.screen ? '🖥️ Sharing screen' : '🖥️ Share screen'}</button>` : '');
  return `${gameNameTag('🏢 Tile Tycoon')}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Tile Tycoon → 🌐 Online</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button>${media}</div>
    <div style="margin:14px 0">${rows}${screens}</div>
    ${watchLobbyHTML()}
    ${timeEstimate('tile-tycoon', lengthGuess(Math.max(2, L.length), L.filter((x) => !x.ai).length, NET.opts.turnTime || 0))}
    ${turnTimeHTML(host)}
    ${host ? `<div class="row" style="margin-top:0;align-items:center">${shareTip()}${showToggle(NET.opts.show, 'onlineShow')}</div>
      <div class="row" style="margin-top:0;align-items:center">${tip('📺 Board screen', OPT_HELP.board)}<button class="btn ${hostPlays ? 'gray' : ''} small" data-a="hostPlays">${hostPlays ? '📺 Make this device the board' : '🙂 I want to play too'}</button></div>
      <div class="row">${L.length < MAX_PLAYERS ? '<button class="btn gray" data-a="lobbyAdd">➕ Add computer</button>' : ''}<button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>`
      : `${settingsList([
        { label: '⏱️ Time for each turn', value: turnLabel(), text: OPT_HELP.turnTime },
        { label: '🔢 Share counts', value: NET.opts.show ? '👀 Shown' : '🙈 Secret', text: OPT_HELP.show },
      ])}<p class="soft">⏳ Waiting for the host to start…</p>`}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2><ul>
  <li>🎯 <b>Goal:</b> have the most money at the end.</li>
  <li>🧱 <b>Your turn:</b> place one of your tiles on its matching spot (tile <b>5C</b> goes in column 5, row C). Then buy up to <b>3 shares</b> and you get a new tile.</li>
  <li>🎉 <b>Start a company:</b> put a tile next to a lonely grey tile. You pick the company and get a free share.</li>
  <li>📈 <b>Grow:</b> tiles touching a company join it. Bigger companies have more expensive shares.</li>
  <li>🤝 <b>Merger:</b> a tile that joins two companies makes the bigger one swallow the smaller one. The players with the <b>most</b> and <b>2nd most</b> shares of the small company get a cash bonus! Then everyone with those shares picks: 💵 sell them, 🔁 trade 2 for 1 share of the big company, or 📦 keep them. Tap 👀 to look at the board before you decide.</li>
  <li>🙈 <b>Secret shares:</b> normally you can see which companies other players own, but not how many shares. You have to remember! The host can choose to show everyone's shares instead.</li>
  <li>🔒 <b>Safe:</b> a company with 11 or more tiles can't be swallowed. A tile that would join two safe companies can never be played (✖), and it gets swapped for a new one.</li>
  <li>⏳ You can't start an 8th company, so that tile waits until a spot opens up.</li>
  <li>🏁 <b>The end:</b> when one company has 41+ tiles, or every company has 11+, a player can end the game on their turn. Everyone gets bonuses for every company, sells all their shares, and the richest player wins!</li>
  <li>🌐 <b>Online:</b> one person taps <b>Start a room</b> and shares the code. Everyone else taps <b>Join</b> on their own device. 🔇 turns your mic on, and 🖥️ shares your screen (on a computer). 📋 hides the board on your device so you just see your tiles and shares.</li>
  <li>📺 <b>Board screen:</b> a TV or spare iPad can join as the board screen to show the whole game in the middle of the table. The host's device can be the board too.</li>
  <li>💡 <b>Tip:</b> try to own the most shares of small companies that are about to be swallowed.</li>
  </ul><div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  if (a === 'learn') { startPractice(); return; }
  if (practice && !practiceAllows(a, v)) return;
  const n = +v;
  // 👀 watchers can't play (or share their screen)
  if (watching() && ['cell', 'tile', 'place', 'buy', 'unbuy', 'done', 'askEnd', 'endNow', 'found', 'surv', 'ackBonus', 'dsp', 'dspDone', 'screen'].includes(a)) return;
  switch (a) {
    case 'cell': if (n === selTile) return act('place'); if (mySeat() != null && S.players[mySeat()].tiles.includes(n)) return act('tile', v); return;
    case 'tile': if (S.phase !== 'play' || !TT.analyze(S, n).ok || !canAct(S.cur)) return; selTile = selTile === n ? null : n; render(); return;
    case 'place': { if (selTile == null || S.phase !== 'play' || !canAct(S.cur)) return; const t = selTile; selTile = null; cart = []; doAction({ t: 'place', tile: t }); return; }
    case 'buy': if (TT.canBuy(S, n, cart)) cart.push(n); render(); return;
    case 'unbuy': cart.splice(n, 1); render(); return;
    case 'done': { if (S.phase !== 'buy') return; const c = cart; cart = []; doAction({ t: 'buy', cart: c, end: false }); return; }
    case 'askEnd': ui = 'confirmEnd'; render(); return;
    case 'endNow': { ui = null; const c = cart; cart = []; doAction({ t: 'buy', cart: c, end: true }); return; }
    case 'found': doAction({ t: 'found', ch: n }); return;
    case 'surv': doAction({ t: 'surv', ch: n }); return;
    case 'ackBonus': doAction({ t: 'ackBonus' }); return;
    case 'peek': { const dm = decisionModal(); peek = dm ? dm[0] : null; render(); return; }
    case 'unpeek': peek = null; render(); return;
    case 'dsp': {
      const [f, dlt] = v.split(','), info = TT.disposeInfo(S), x = disp[f] + +dlt;
      if (x < 0) return;
      if (f === 'trade' && (x > info.maxTrade || x + disp.sell > info.have)) { if (x <= info.maxTrade && disp.sell >= 2) { disp.sell -= 2; disp.trade = x; } else return; }
      else if (f === 'sell' && x + disp.trade > info.have) return;
      else disp[f] = x;
      render(); return;
    }
    case 'dspDone': { const x = disp; disp = null; doAction({ t: 'dispose', sell: x.sell, trade: x.trade }); return; }
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ui === 'help' && ['menu', 'offline', 'online'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v !== 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'continue': ui = null; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'bots': solo.bots = Math.max(1, Math.min(MAX_PLAYERS - 1, solo.bots + n)); render(); return;
    case 'soloShow': solo.show = !solo.show; render(); return;
    case 'start': if (inProgress()) { ui = 'confirmNew'; render(); return; } return act('startNow');
    case 'startNow': {
      solo.name = (solo.name || myName() || 'Player').trim().slice(0, 14) || 'Player';
      localStorage.setItem(SETUP_KEY, JSON.stringify(solo));
      const cfg = [{ name: solo.name, ai: false }, ...BOT_NAMES.slice(0, solo.bots).map((b) => ({ name: b, ai: true }))];
      S = TT.newGame(cfg); S.opts = { show: solo.show }; S.players[0].userId = account.user?.id || null;
      ui = null; selTile = null; cart = []; disp = null; peek = null; pump(); return;
    }
    // online
    case 'host': rememberName(); hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'joinBoard': joinGame(form.code, true); return;
    case 'watch': rememberName(); joinGame(form.code, false, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('board') || q.get('watch'), isScreen() || !!q.get('board'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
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
    case 'mic': toggleMic(); return;
    case 'cam': toggleCam(); return;
    case 'screen': toggleScreen(); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Tile Tycoon', text: `Join my Tile Tycoon game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'onlineShow': NET.opts.show = !NET.opts.show; pump(); return;
    case 'hostPlays': setHostPlays(!NET.lobby.some((x) => x.host)); return;
    case 'lobbyAdd': if (NET.lobby.length < MAX_PLAYERS) NET.lobby.push(lobbySeat({ name: BOT_NAMES.find((b) => !NET.lobby.some((p) => p.name === b)) || 'Bot', ai: true })); pump(); return;
    case 'lobbyRm': if (NET.lobby[n]?.ai) { NET.lobby.splice(n, 1); shiftConns(n + 1, -1); if (NET.seat < WATCH && NET.seat > n) NET.seat--; } pump(); return;
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.opts.turnTime = n;
      try { localStorage.setItem('tileTycoon.turnTime', String(n)); } catch (e) { /* */ }
      pump(); return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': backToLobby(); return;
    case 'minScreen': { const el = lastTap?.closest('.shot'); el?.classList.toggle('min'); renderScreens(); if (el && !el.classList.contains('min')) el.querySelector('video').play().catch(() => {}); return; }
    case 'bigScreen': { const el = lastTap?.closest('.shot'); el?.classList.toggle('big'); return; }
    case 'hideScreen': { const el = lastTap?.closest('.shot'); if (el) { hiddenScreens.add(el.dataset.peer + ':' + el.dataset.stream); el.remove(); } return; }
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
let lastTap = null;
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  lastTap = e.target;
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f === 'soloName') solo.name = e.target.value;
  else if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => act('help');
$('newBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
$('speedBtn').onclick = () => { fast = !fast; localStorage.setItem(FAST_KEY, fast ? '1' : '0'); render(); };
$('micBtn').onclick = () => toggleMic();
$('camBtn').onclick = () => toggleCam();
$('shareBtn').onclick = () => toggleScreen();
$('viewBtn').onclick = () => { handView = !handView; localStorage.setItem(HANDVIEW_KEY, handView ? '1' : '0'); render(); };

function sizeBoard() {
  const wrap = $('boardWrap'), phone = innerWidth <= 900 && !document.body.classList.contains('tv');
  const w = wrap.clientWidth - 20 - 12 - 33, hgt = phone ? 1e9 : wrap.clientHeight - 8 - 12 - 24;
  const cell = Math.max(22, Math.min(110, Math.floor(Math.min(w / 12, hgt / 9))));
  document.documentElement.style.setProperty('--cell', cell + 'px');
}
addEventListener('resize', render);
onAvatars(() => render());
// Closing or leaving the page: hang up straight away so the others notice quickly.
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin a room from a link, or resume this device's game.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY), saved = loadJSON(KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  ui = 'online'; openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('board')) {
  ui = 'online'; form.code = q.get('board').toUpperCase(); joinGame(form.code, true);
} else if (q.get('resume')) {
  ui = 'online'; render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  ui = 'online'; form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) { // 👀 a watch link
  ui = 'online'; form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, false, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else {
  // Older saved games could have several people on one device; this device now plays the first one.
  if (saved && saved.v === 1 && saved.phase !== 'over') {
    S = saved;
    const me = S.players.findIndex((p) => !p.ai);
    S.players.forEach((p, k) => { if (k !== me && !p.ai) { p.ai = true; p.name += ' 🤖'; } });
  }
  ui = 'menu';
  pump();
}
// Check the sign-in is still good, then send any game results that couldn't be sent before.
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__tt = { get S() { return S; }, set S(v) { S = v; }, pump, NET };
