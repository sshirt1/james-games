// Island Builders: the screen, controls and online play. The rules and computer players live in engine.js (window.IB).
// On one device: people (pass-and-play) and computer players. Online: 2–4 seats, people on their own devices
// (plus computers if the host adds them); the host's browser runs the game and the others connect to it over
// PeerJS, like Yaniv. Sign-in, avatars, camera/mic and host tools reuse Pinochle's shared code.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';

import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice game (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, nobody's cards).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
const { RES, RES_EMOJI, CARDS } = IB;
const KIDS_NAME = '🌈 Little Builders';   // the easier game for younger kids (S.kids, opts.kids; rules in engine.js)
const GAME_LABEL = '🏝️ Island Builders';
const KEY = 'islandBuilders.v1', ONLINE_KEY = 'islandBuilders.online.v1', SETUP_KEY = 'islandBuilders.setup';
const NAME_KEY = 'islandBuilders.name', TOKEN_KEY = 'islandBuilders.token';
const DONE_KEY = 'islandBuilders.reported', PENDING_KEY = 'islandBuilders.pendingReports';
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TILE = {
  wood: { fill: '#2f9e44', icon: '🌲' }, brick: { fill: '#c8643b', icon: '🧱' }, wheat: { fill: '#f2c94c', icon: '🌾' },
  wool: { fill: '#94d82d', icon: '🐑' }, stone: { fill: '#9aa5b1', icon: '⛰️' }, desert: { fill: '#e9d8a6', icon: '🌵' },
};
const BOT_NAMES = ['Robo Rita', 'Captain Bolt', 'Ziggy', 'Professor Pip'];
const MAX = 4, U = 100;
const zero = () => IB.zero();

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function setupOpts() {
  const o = loadJSON(SETUP_KEY);
  if (o && Array.isArray(o.seats) && o.seats.length === 4) return o;
  return { n: 4, target: 10, friendly: true, map: 'classic', wild: false, turnTime: TURN_DEFAULT, seats: [
    { name: 'You', kind: 'human', level: 'smart' }, { name: BOT_NAMES[0], kind: 'bot', level: 'easy' },
    { name: BOT_NAMES[1], kind: 'bot', level: 'easy' }, { name: BOT_NAMES[2], kind: 'bot', level: 'easy' }] };
}
// the choices that make a game: points to win, friendly raccoon, which island, wild numbers,
// and kids: 🌈 Little Builders instead of the full game
function gameOpts(o) {
  const kids = !!o.kids, targets = kids ? IB.KID_TARGETS : [8, 10, 12];
  return { kids, target: targets.includes(o.target) ? o.target : kids ? targets[0] : 10, friendly: o.friendly !== false,
    map: IB.MAPS[o.map] ? o.map : 'classic', wild: !!o.wild };
}
const OPTS = setupOpts();
const saveOpts = () => { try { localStorage.setItem(SETUP_KEY, JSON.stringify(OPTS)); } catch (e) { /* */ } };
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
const newId = () => 'ib-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

let S = null;          // the game (on a joined device: the host's copy with other people's cards hidden)
// Pop-up chosen by a tap: 'menu' | 'setup' | 'online' | 'stats' | 'help' | 'gameMenu' | 'confirmNew' | 'confirmLeave'
// | 'trade' | 'card' | null. Other pop-ups (pass the iPad, give back cards, take a card, a trade offer, the winner)
// come from the game itself.
let ui = 'menu', uiBack = null;
let mode = null;       // build mode: 'road' | 'house' | 'castle'
let pick = null;       // a chosen spot waiting for a second tap: { kind, id }
let viewer = null;     // on one device with several people: whose cards are showing
let botTimer = 0, hot = null, hotTimer = 0, rolling = false, flash = null, seenSeq = null, overSeen = null;
let statsView = null, lastReport = '';
const T = { give: zero(), get: zero(), bg: null, card: null, picks: [], discard: zero(), asking: null };

// Online state. mode: 'offline', 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, msg: '', busy: false, lost: false,
  opts: gameOpts(OPTS), turnTime: okTurnTime(OPTS.turnTime) ? OPTS.turnTime : TURN_DEFAULT };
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
  // computer players stay in the next game; a person the computer covers (p.sub) has gone
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !!p.host, bot: p.kind === 'bot' && !p.sub, gone: !!p.sub || !!p.away }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host, bot: !!x.bot }))),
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
    const bots = S ? S.players.filter((p) => p.kind === 'bot' && !p.sub) : (NET.lobby || []).filter((x) => x.bot);
    return hostGame(null, { code, opts: S ? gameOpts({ ...S, map: S.mapPick }) : { ...NET.opts }, turnTime: S?.turnTime ?? NET.turnTime,
      bots: bots.map((b) => ({ name: b.name, level: b.level })) });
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
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !(p.kind !== 'human') })).filter((p) => p.seat !== NET.seat),
  clocks: [],
  ready: (st, k) => { st.players.forEach((p, i) => { p.host = i === k; }); Object.assign(st.players[k], { token: myToken, kind: 'human', sub: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 14);

const isHuman = (p) => S.players[p].kind === 'human';
const humans = () => (S ? S.players.map((_, i) => i).filter(isHuman) : []);
const nm = (p) => esc(S.players[p].name);
function faceHTML(k) {
  const p = S.players[k];
  return avatarHTML(p.kind === 'bot' && !p.sub ? null : p.userId, p.kind === 'bot' && !p.sub ? '🤖' : '😀');
}
// The seat this device shows.
function me() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const hs = humans();
  return hs.length === 1 ? hs[0] : viewer;
}
// On one device: the person who must act now (for the "pass the iPad" screen).
function actorNow() {
  if (!S || S.phase === 'over') return null;
  if (S.phase === 'discard') { const ps = Object.keys(S.discard).map(Number).filter(isHuman); return ps.length ? ps[0] : null; }
  return isHuman(S.turn) ? S.turn : null;
}
const needCover = () => !online() && S && humans().length > 1 && actorNow() != null && viewer !== actorNow();
const canAct = () => !!S && S.phase !== 'over' && S.phase !== 'discard' && isHuman(S.turn) && me() === S.turn && !needCover();

function toast(msg, ms) {
  const t = $('toast'); t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms || 2400);
}
function save() {
  try {
    if (!S || practice) return;
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const savedGame = () => { const s = loadJSON(KEY); return s && s.v === 1 && s.phase !== 'over' ? s : null; };

/* ───────── host tools, so nobody gets stuck ───────── */
// The host picks a time for each turn (2 minutes to start). When it runs out, the computer finishes that
// turn. A person who is taken out, or whose connection drops, is played by the computer until they rejoin.
let turnUntil = 0;
function clockKey() {
  if (NET.mode !== 'host' || !S || !S.turnTime || S.phase === 'over') return '';
  if (S.phase === 'discard') return Object.keys(S.discard).some((p) => isHuman(+p)) ? `${S.id}|d|${S.round}|${S.turn}` : '';
  return isHuman(S.turn) ? `${S.id}|${S.turn}|${S.round}|${S.setup.i}` : '';
}
const turnClock = new TurnClock({ key: clockKey, seconds: () => S?.turnTime || 0, onTimeUp: turnTimeUp });
function turnTimeUp() {
  if (NET.mode !== 'host' || !S || S.phase === 'over') return;
  if (holding()) return;
  if (S.phase === 'discard') {
    for (const p of Object.keys(S.discard).map(Number)) if (isHuman(p)) { IB.apply(S, { type: 'discard', p, cards: IB.botDiscard(S, p) }); S.seq++; }
    S.log.push('⏱️ Time’s up! The computer gave back cards.');
    pump(); return;
  }
  const k = S.turn;
  if (!isHuman(k)) return;
  S.offer = null;
  for (let i = 0; i < 300 && S.turn === k && S.phase !== 'over' && S.phase !== 'discard'; i++) {
    const a = IB.botMove(S);
    let r = a ? IB.apply(S, a) : { ok: false };
    if (!r.ok) r = IB.apply(S, S.phase === 'main' ? { type: 'end' } : S.phase === 'roll' ? { type: 'roll' } : { type: 'skipRoads' });
    if (!r.ok) break;
    S.seq++;
  }
  S.ev = null; S.stolen = null;
  S.log.push(`⏱️ Time’s up! The computer played for ${S.players[k].name}.`);
  pump();
}
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The computer plays for them from now on.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && (p.kind === 'human' || p.sub)).map(([p, k]) => ({
      seat: k, name: p.name, avatar: avatarHTML(p.userId, '😀'),
      status: p.sub ? '🤖 the computer plays for them until they come back' : S.turn === k && S.phase !== 'over' ? '👉 their turn' : '🙂 here',
      canKick: !p.sub,
    }));
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host && !x.bot).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '😀'), status: 'in the room', canKick: true }));
}
function kick(k) {
  if (NET.mode !== 'host' || k === NET.seat) return;
  const bye = { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' };
  if (!S) {
    const L = NET.lobby; if (!L?.[k] || L[k].host) return;
    NET.net.kick(k, bye); removeLobby(k); pump(); return;
  }
  const p = S.players[k]; if (!p || p.sub || p.kind !== 'human') return;
  NET.net.kick(k, bye);
  toComputer(k, `🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function toComputer(k, msg) {
  const p = S.players[k];
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false, kind: 'bot', sub: true });
  if (S.offer && S.offer.ans[k] === 'wait') S.offer.ans[k] = 'no';
  S.log.push(msg);
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const on = online() && S && turnUntil && S.phase !== 'over';
  const who = S && S.phase === 'discard' ? 'Give back' : S ? (S.turn === me() ? 'Your turn' : S.players[S.turn].name) : '';
  tools.clock(on ? turnUntil : 0, on ? who : '');
}

/* ───────── running the game ───────── */
function pump() {
  clearTimeout(botTimer);
  if (S && NET.mode !== 'client') {
    if (S.phase === 'discard' && !holding()) {  // computers give back cards right away
      for (const p of Object.keys(S.discard).map(Number)) if (!isHuman(p) && S.phase === 'discard' && S.discard[p]) { IB.apply(S, { type: 'discard', p, cards: IB.botDiscard(S, p) }); S.seq++; }
    }
    if (NET.mode === 'host') { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
    if (S.phase !== 'over' && S.phase !== 'discard' && !isHuman(S.turn) && !holding()) {
      const wait = S.phase === 'setupHouse' || S.phase === 'setupRoad' ? 650 : S.phase === 'roll' ? 900 : 850;
      botTimer = setTimeout(botStep, wait);
    }
  }
  save();
  broadcast();
  render();
  maybeReport();
}
const paused = () => !online() && ['menu', 'setup', 'help', 'gameMenu', 'confirmNew', 'stats', 'online'].includes(ui);
function botStep() {
  if (!S || NET.mode === 'client' || S.phase === 'over' || S.phase === 'discard' || isHuman(S.turn)) return;
  if (paused()) { botTimer = setTimeout(botStep, 600); return; }
  const a = IB.botMove(S);
  if (a && !applyAction(null, a)) return;
  console.warn('computer move failed', a);
  const fb = S.phase === 'main' ? { type: 'end' } : S.phase === 'roll' ? { type: 'roll' } : S.phase === 'roads' ? { type: 'skipRoads' } : null;
  if (fb) applyAction(null, fb);
}
const cleanHand = (h) => { const o = zero(); for (const r of RES) o[r] = Math.max(0, Math.min(30, Math.floor(+(h && h[r]) || 0))); return o; };

// Apply one move. seat = the online seat that sent it, or null for this device (offline, or the host's computers).
// Returns an error message, or null when it worked.
function applyAction(seat, a) {
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  if (!S || !a) return 'No game.';
  const local = seat == null;
  switch (a.type) {
    case 'offer': {
      if (!local && seat !== S.turn) return 'Wait for your turn.';
      if (S.phase !== 'main' || S.kids) return 'Not now.';
      const give = cleanHand(a.give), get = cleanHand(a.get);
      if (!IB.count(give) || !IB.count(get)) return 'Pick cards on both sides.';
      if (!IB.has(S.players[S.turn].hand, give)) return 'You don’t have those cards.';
      S.offer = { from: S.turn, give, get, ans: {} };
      S.players.forEach((o, i) => {
        if (i === S.turn) return;
        S.offer.ans[i] = !IB.has(o.hand, get) ? 'cant' : o.kind === 'bot' ? (IB.botAccepts(S, i, S.turn, give, get) ? 'yes' : 'no') : 'wait';
      });
      break;
    }
    case 'answer': {
      const who = local ? a.seat : seat;
      if (!S.offer || S.offer.ans[who] !== 'wait') return 'That trade is gone.';
      S.offer.ans[who] = a.yes && IB.has(S.players[who].hand, S.offer.get) ? 'yes' : 'no';
      break;
    }
    case 'cancelOffer':
      if (!local && seat !== S.turn) return 'Wait for your turn.';
      S.offer = null; break;
    default: {
      if (a.type === 'trade') {
        const o = S.offer;
        if (!o || o.ans[a.to] !== 'yes') return 'They haven’t said yes.';
        a = { type: 'trade', to: a.to, give: o.give, get: o.get };
      }
      let who = S.turn;
      if (a.type === 'discard') { if (!local) a = { ...a, p: seat }; who = a.p; a.cards = cleanHand(a.cards); }
      else if (!local && seat !== S.turn) return 'Wait for your turn.';
      S.stolen = null;
      const r = IB.apply(S, a);
      if (!r.ok) return r.err;
      S.offer = null;
      S.ev = { type: a.type, seat: who, gains: S.gains, stolen: S.stolen, card: a.type === 'buyCard' ? S.bought : null, res: a.res || null };
      S.stolen = null;
    }
  }
  S.seq = (S.seq || 0) + 1;
  pump();
  return null;
}
/* ───────── ⏸️ finish later (online) ───────── */
// The people who must say OK: everyone in the room (not computers, and not anyone who's away).
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => S.players[k].kind === 'human' && !S.players[k].away);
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
  const people = S.players.map((p) => ({ userId: p.kind === 'human' || p.sub ? p.userId : null, name: p.name }));
  try {
    await savePaused({ game: 'island-builders', label: '🏝️ Island Builders', state, players: people,
      summary: `Round ${S.round}: ` + S.players.map((p) => p.name).join(', ') });
    if (S.resumeId) donePaused(S.resumeId);   // it was already a resumed game: the new save takes its place
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => p.kind === 'human' && !p.userId) };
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
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  st.players.forEach((p, i) => { p.host = i === k; });
  Object.assign(st.players[k], { token: myToken, kind: 'human', sub: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id;
  st.resumed = true;   // ⏱ this game's clock includes the pause, so its length isn't sent
  delete st.pause;
  hostGame(st);
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => (p.kind === 'human' || p.sub) && p.away;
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
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); return true; }
  const err = applyAction(online() ? NET.seat : null, a);
  if (err) { toast('🙈 ' + esc(err)); render(); return false; }
  return true;
}

/* ───────── dice with dots ───────── */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHTML = (n, cls) => `<div class="die ${cls || ''}" aria-label="${n}">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => `<i${PIPS[n].includes(k) ? ' class="on"' : ''}></i>`).join('')}</div>`;
// the big roll on top of the board: both dice, the total, and who got what
let fxTimer = 0;
function rollFx() {
  const box = $('rollFx'); if (!box || !S.dice) return;
  const n = IB.diceSum(S), g = S.lastGains, rac = S.kids && n === IB.KID_RACCOON;
  let h = `<div class="rfDice">${S.dice.map((d) => dieHTML(d, 'lg roll')).join('')}<div class="rfTot${n === 7 ? ' seven' : ''}">${rac ? '🦝' : n}</div></div>`;
  if (rac) h += '<div class="rfLine">🦝 Move the raccoon, get 2 cards!</div>';
  else if (n === 7) h += '<div class="rfLine">🦝 The raccoon wakes up!</div>';
  else {
    const lines = g ? S.players.map((o, i) => (IB.count(g[i]) ? `<div class="rfLine"><span class="dot" style="background:${o.color}"></span>${nm(i)} <b>+${IB.fmt(g[i])}</b></div>` : '')).join('') : '';
    h += lines || '<div class="rfLine soft">Nobody gets anything.</div>';
  }
  box.innerHTML = h; box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  clearTimeout(fxTimer); fxTimer = setTimeout(() => box.classList.remove('show'), rac ? 1500 : 3200);   // sooner when a tile must be picked
}

const KID_SURPRISE = { roads: 'A free road! Tap where it goes.', plenty: 'You got 2 cards!' };
/* ───────── what just happened (dice, cards gained, steals) ───────── */
function effects() {
  if (!S || S.seq === seenSeq) return;
  const first = seenSeq == null;
  seenSeq = S.seq;
  const ev = S.ev, m = me();
  if (first || !ev) return;
  if (ev.type === 'roll' && S.dice) {
    const n = IB.diceSum(S);
    hot = n === 7 ? null : n; rolling = true;
    clearTimeout(hotTimer); hotTimer = setTimeout(() => { hot = null; render(); }, 2400);
    setTimeout(() => { rolling = false; }, 600);
    beep(520, 0.08); beep(700, 0.08, 0.08);
    rollFx();
  }
  if (m != null && ev.gains && ev.gains[m] && IB.count(ev.gains[m])) {
    flash = ev.gains[m];
    if (ev.type !== 'roll') toast(`${humans().length > 1 && !online() ? nm(m) : 'You'} got ${IB.fmt(ev.gains[m])}`);
  }
  if (ev.stolen && m != null) {
    const st = ev.stolen;
    if (st.from === m) toast(`🦝 ${nm(st.to)} took ${st.r ? 'your ' + RES_EMOJI[st.r] : 'a card'}!`, 2800);
    else if (st.to === m) toast(`🦝 You took ${st.r ? RES_EMOJI[st.r] : 'a card'} from ${nm(st.from)}!`, 2800);
  }
  if (ev.type === 'buyCard' && ev.seat === m && ev.card) { const c = CARDS[ev.card]; toast(S.kids ? `${c.emoji} ${KID_SURPRISE[ev.card]}${ev.gains && ev.gains[m] ? ' ' + IB.fmt(ev.gains[m]) : ''}` : `🎁 You got ${c.emoji} ${c.name}!`, 2800); }
  if (online() && canAct() && (ev.type === 'end' || ev.type === 'setupRoad')) ding();
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, bot: false, level: 'smart', token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }
function removeLobby(i) {
  NET.lobby.splice(i, 1); shiftConns(i + 1, -1);
  if (NET.seat > i) NET.seat--;
}
// takeOver = { code, opts, turnTime, bots }: the host left, so this device opens the same room again (🔁 rematch.js),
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
        if (fixed && !handoff) await new Promise((r) => setTimeout(r, 3000));
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    leaveOnline(true);
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && (NET.lobby.length < MAX || NET.lobby.some((x) => x.bot)), onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = S.online.hostSeat ?? 0;
      S.players.forEach((p, k) => {
        p.cam = false; p.mic = false;
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else if (p.kind === 'human') toComputer(k, `🤖 The computer plays for ${p.name} until they come back.`);
      });
      seenSeq = S.seq;
    } else {
      S = null; NET.seat = 0;
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
      if (takeOver) {
        if (takeOver.opts) NET.opts = gameOpts(takeOver.opts);
        if (okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
        for (const b of (takeOver.bots || []).slice(0, MAX - 1)) NET.lobby.push(lobbySeat({ name: String(b.name).slice(0, 14), bot: true, level: b.level || 'smart' }));
      }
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
  const name = String(msg.name || 'Player').trim().slice(0, 14) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  if (!S) {
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (L.length >= MAX) {
        // a computer gives up its seat for a person
        const b = L.findIndex((x) => x.bot);
        if (b < 0) return { error: 'This room is full (4 players).' };
        removeLobby(b);
      }
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p) => token && p.token === token && !p.host);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && !p.host);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  const p = S.players[k];
  Object.assign(p, { name, userId, token, peerId: conn.peer, away: false, cam: false, mic: false });
  if (p.sub) { p.kind = 'human'; p.sub = false; }
  S.log.push(`${name} is back!`);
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
  if (!S) { if (NET.lobby[seat]) { removeLobby(seat); pump(); } return; }
  const p = S.players[seat]; if (!p || p.kind !== 'human') return;
  toComputer(seat, `${p.name} left. The computer plays for them until they come back.`);
  pump();
}
function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join, or add a computer.'); return; }
  const players = L.map((x, i) => ({ name: x.name, kind: x.bot ? 'bot' : 'human', level: x.level, color: IB.COLORS[i],
    userId: x.bot ? null : x.userId, token: x.token, peerId: x.peerId, host: x.host, away: false, cam: x.cam, mic: x.mic }));
  S = IB.newGame({ players, ...gameOpts(NET.opts) });
  Object.assign(S, { id: newId(), startedAt: Date.now(), seq: 0, ev: null, offer: null, turnTime: NET.turnTime });
  S.online = { code: NET.code, hostSeat: L.findIndex((x) => x.host) };
  NET.seat = S.online.hostSeat; NET.lobby = null;
  turnClock.reset(); resetLocal(); seenSeq = 0; overSeen = null;
  pump();
}
function backToLobby() {
  NET.lobby = S.players.filter((p) => (p.kind === 'human' && !p.away) || p.host || (p.kind === 'bot' && !p.sub))
    .map((p) => lobbySeat({ name: p.name, host: !!p.host, bot: p.kind === 'bot', level: p.level, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }));
  for (const [c] of NET.net.conns) {
    const i = NET.lobby.findIndex((x) => x.peerId === c.peer);
    if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
  }
  NET.seat = NET.lobby.findIndex((x) => x.host);
  NET.opts = gameOpts({ ...S, map: S.mapPick });
  NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}
// What each device gets: everything except other people's cards, the deck, the dice's future and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'over') return v;
  v.rng = 0; v.deck = v.deck.map(() => '?'); delete v.bought;
  v.players.forEach((p, k) => {
    if (k === seat) return;
    const n = IB.count(p.hand);
    p.hand = { ...zero(), wood: n }; p.hidden = true;
    if (!S.kids) p.cards = p.cards.map((c) => ({ t: '?', r: c.r }));
  });
  if (v.ev) {
    if (v.ev.seat !== seat) v.ev.card = null;
    if (v.ev.stolen && v.ev.stolen.from !== seat && v.ev.stolen.to !== seat) v.ev.stolen.r = null;
  }
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, host, bot, level, peerId, userId, cam, mic }) => ({ name, host, bot, level, peerId, userId, cam, mic })); }
// 👀 What a watcher gets: viewFor(-1) is nobody's seat, so every hand is just a count, every 🎁 card is '?',
// the deck, the dice's future and who-took-what are hidden, and join tokens are gone.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), opts: NET.opts, turnTime: NET.turnTime, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, opts: NET.opts, turnTime: NET.turnTime, code: NET.code })); }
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
      if (ui === 'menu' || ui === 'online') ui = null;
      if (!S || S.id !== msg.S.id) { resetLocal(); seenSeq = msg.S.seq; }
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      if (mode && !canAct()) mode = null;
      render(); maybeReport();
      break;
    }
    case 'lobby':
      if (ui === 'menu' || ui === 'online') ui = null;
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.opts = msg.opts || NET.opts; NET.turnTime = msg.turnTime ?? 0; S = null; render(); break;
    case 'error': toast('🙈 ' + esc(msg.error));
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}
// Stop being online. quiet = about to connect again, so leave the screen alone.
function leaveOnline(quiet) {
  clearTimeout(botTimer);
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
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = savedGame(); resetLocal(); seenSeq = S ? S.seq : null;
  ui = 'menu';
  pump();
}
function resetLocal() { mode = null; pick = null; viewer = null; flash = null; lastReport = ''; Object.assign(T, { give: zero(), get: zero(), bg: null, discard: zero(), asking: null }); }

/* ───────── online: camera and microphone (Pinochle's Media, as in Yaniv) ───────── */
let mediaWant = null;
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
function mediaPeople() {
  if (S) return S.players.map((p, k) => ({ k, peerId: p.kind === 'human' && !p.away ? p.peerId : null, cam: p.cam, mic: p.mic }));
  return (NET.lobby || []).map((x, k) => ({ k, peerId: x.bot ? null : x.peerId, cam: x.cam, mic: x.mic }));
}
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (NET.mode === 'host') { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.cam = cam; x.mic = mic; } pump(); }
  render();
}
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(esc(e.message)); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
const vids = new Map();
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const mine = S ? me() : NET.seat;
  for (const x of people) {
    const isMe = x.k === mine;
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

/* ───────── sounds ───────── */
let actx = null;
function beep(freq, len, when = 0) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + len + 0.05);
  } catch (e) { /* no sound */ }
}
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* */ } });
function ding() { beep(880, 0.15); beep(1320, 0.2, 0.12); }

/* ───────── stats (accounts, like Yaniv) ───────── */
function places() {
  const pts = S.players.map((_, k) => IB.points(S, k));
  const order = S.players.map((_, k) => k).sort((a, b) => (a === S.winner ? -1 : b === S.winner ? 1 : pts[b] - pts[a]));
  const place = [];
  order.forEach((k, i) => { place[k] = i > 0 && k !== S.winner && order[i - 1] !== S.winner && pts[order[i - 1]] === pts[k] ? place[order[i - 1]] : i + 1; });
  return place;
}
// The seat whose stats this device sends: online, my seat; on one device, the seat with my account.
function statsSeat() {
  if (!S || !account.user) return null;
  if (online()) return S.players[NET.seat]?.userId === account.user.id ? NET.seat : null;
  const k = S.players.findIndex((p) => p.userId === account.user.id);
  return k >= 0 ? k : null;
}
function maybeReport() {
  if (S?.kids) return;   // 🌈 the easier game is just for fun, so its quick wins don't fill the Leaderboard or medals
  if (practice || !S || S.phase !== 'over' || !S.id || !account.user || !sb || watching()) return;   // 👀 watchers don't count
  if (statsSeat() == null) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const pl = places();
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', rounds: S.round, startedAt: S.startedAt, target: S.target,
    players: S.players.map((p, k) => {
      const b = Object.values(S.houses).filter((x) => x.p === k);
      return {
        userId: p.userId || null, name: p.name, isBot: p.kind === 'bot' && !p.sub, level: p.kind === 'bot' ? p.level : null,
        points: IB.points(S, k), place: pl[k], houses: b.filter((x) => !x.castle).length, castles: b.filter((x) => x.castle).length,
        roads: 15 - p.left.road, roadLen: IB.roadLength(S, k), longest: S.longest === k, army: S.army === k, rangers: p.rangers,
        stars: p.cards.filter((c) => c.t === 'star').length, bought: p.st?.bought || 0, trades: p.st?.trades || 0,
      };
    }),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run island-builders/supabase/island_builders.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('island_builders_report_game', { g }); lastReport = 'sent'; } catch (e) {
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
    try { await rpc('island_builders_report_game', { g }); } catch (e) { if (!/only report games|Bad game|Unknown player/i.test(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (S?.kids) return '<p class="soft" style="font-size:14px">🌈 Little Builders is just for fun, so it isn’t in the stats.</p>';
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the start screen to keep stats for your games.</p>' : '';
  if (statsSeat() == null) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('island_builders_stats', { p: userId }) : null, rpc('island_builders_leaderboard')]);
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
    h += `<h3>${avatarHTML(d.user.id, '😀')} ${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when someone wins.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.avgPlace ?? '—'}</b><span>🎖️ average place</span></div>
        <div class="stat"><b>${s.points}</b><span>⭐ points scored</span></div>
        <div class="stat"><b>${s.houses}</b><span>🏠 houses standing at the end</span></div>
        <div class="stat"><b>${s.castles}</b><span>🏰 castles built</span></div>
        <div class="stat"><b>${s.longest}</b><span>🛤️ Longest Roads</span></div>
        <div class="stat"><b>${s.army}</b><span>🛡️ Biggest Ranger Teams</span></div>
        <div class="stat"><b>${s.bestRoad}</b><span>📏 longest road ever</span></div>
        <div class="stat"><b>${s.trades}</b><span>🤝 trades with players</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>👥 wins with real people</span></div>
      </div>`;
      if (d.opponents.length) {
        h += '<h4>Against each person</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>You finished ahead</th><th>Behind</th></tr>'
          + d.opponents.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.ahead}</td><td>${o.behind}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>⭐</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${r.points}</td><td class="tbl">${r.table.map((p) => `${p.bot ? '🤖' : '😀'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the start screen to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>🏰</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.castles}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ════════════ the board (SVG) ════════════ */
function boardSVG() {
  const G = IB.geo(S), sv = $('board'), B = G.box;
  const bx = B.x0 * U - 80, by = B.y0 * U - 80, bw = (B.x1 - B.x0) * U + 160, bh = (B.y1 - B.y0) * U + 160;
  const V = (i) => [G.verts[i].x * U, G.verts[i].y * U];
  const p = S.turn, tapping = canAct() && !modalShown;
  let h = '';
  h += `<defs><radialGradient id="sea" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#4dabf7"/><stop offset="1" stop-color="#1864ab"/></radialGradient></defs>`;
  h += `<rect x="${bx - 30}" y="${by - 30}" width="${bw + 60}" height="${bh + 60}" rx="60" fill="url(#sea)"/>`;
  for (let k = 0; k < 7; k++) h += `<text x="${bx + 60 + ((k * 157) % (bw - 120))}" y="${by + 50 + ((k * 263) % (bh - 100))}" font-size="30" class="emo" opacity=".35">〰️</text>`;
  const poly = (hx, sc) => { const pts = []; for (let i = 0; i < 6; i++) { const a = (Math.PI / 180) * (60 * i - 90); pts.push(((hx.x + Math.cos(a) * sc) * U).toFixed(1) + ',' + ((hx.y + Math.sin(a) * sc) * U).toFixed(1)); } return pts.join(' '); };
  G.hexes.forEach((hx) => { h += `<polygon class="beach" points="${poly(hx, 1.16)}"/>`; });
  for (const hb of S.harbors) {
    const e = G.edges[hb.edge], hx = G.hexes[e.hexes[0]];
    const [ax, ay] = V(e.a), [bx, by] = V(e.b), mx = (ax + bx) / 2, my = (ay + by) / 2;
    let dx = mx - hx.x * U, dy = my - hx.y * U; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    const cx = mx + dx * 52, cy = my + dy * 52;
    h += `<line class="pier" x1="${ax}" y1="${ay}" x2="${ax + (cx - ax) * 0.55}" y2="${ay + (cy - ay) * 0.55}"/>`;
    h += `<line class="pier" x1="${bx}" y1="${by}" x2="${bx + (cx - bx) * 0.55}" y2="${by + (cy - by) * 0.55}"/>`;
    h += `<circle class="harb" cx="${cx}" cy="${cy}" r="31"/>`;
    if (hb.type === 'any') h += `<text class="htx" x="${cx}" y="${cy - 5}" font-size="23">3:1</text><text class="htx" x="${cx}" y="${cy + 17}" font-size="16">⛵</text>`;
    else h += `<text class="emo" x="${cx}" y="${cy - 8}" font-size="26">${RES_EMOJI[hb.type]}</text><text class="htx" x="${cx}" y="${cy + 18}" font-size="17">2:1</text>`;
  }
  G.hexes.forEach((hx, i) => {
    const t = S.tiles[i], x = hx.x * U, y = hx.y * U, tl = TILE[t.res];
    h += `<polygon class="hex${hot && t.num === hot ? ' hot' : ''}" points="${poly(hx, 0.985)}" fill="${tl.fill}"/>`;
    const rob = S.robber === i;
    if (!rob) {
      if (t.res === 'wood') h += `<text class="emo" x="${x - 26}" y="${y - 40}" font-size="40">🌲</text><text class="emo" x="${x + 24}" y="${y - 46}" font-size="46">🌲</text>`;
      else if (t.res === 'wool') h += `<text class="emo" x="${x - 22}" y="${y - 42}" font-size="38">🐑</text><text class="emo" x="${x + 26}" y="${y - 38}" font-size="30">🐑</text>`;
      else h += `<text class="emo" x="${x}" y="${y - 42}" font-size="50">${tl.icon}</text>`;
    }
    if (t.num) {
      const red = t.num === 6 || t.num === 8, pp = S.kids ? 0 : IB.pips(t.num);
      h += `<circle class="tok" cx="${x}" cy="${y + 26}" r="34"/><text class="tnum${red ? ' red' : ''}" x="${x}" y="${y + (S.kids ? 27 : 20)}">${t.num}</text>`;
      for (let k = 0; k < pp; k++) h += `<circle class="pip${red ? ' red' : ''}" cx="${x + (k - (pp - 1) / 2) * 9}" cy="${y + 45}" r="3.4"/>`;
    }
    if (rob) h += `<polygon class="dim" points="${poly(hx, 0.985)}"/><circle cx="${x}" cy="${y - 40}" r="34" fill="rgba(0,0,0,.45)"/><text class="emo" x="${x}" y="${y - 38}" font-size="52">🦝</text>`;
  });
  const roadLine = (e, color, cls) => {
    const ed = G.edges[e], [ax, ay] = V(ed.a), [bx, by] = V(ed.b);
    const x1 = ax + (bx - ax) * 0.17, y1 = ay + (by - ay) * 0.17, x2 = ax + (bx - ax) * 0.83, y2 = ay + (by - ay) * 0.83;
    return `<g class="${cls || ''}"><line class="road" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d1d1d" stroke-width="19"/><line class="road" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="12"/></g>`;
  };
  for (const [e, o] of Object.entries(S.roads)) h += roadLine(e, S.players[o].color);
  const bld = (v, color, castle, cls) => {
    const [x, y] = V(v);
    const d = castle ? 'M-24,14 L24,14 L24,-10 L17,-10 L17,-3 L10,-3 L10,-28 L4,-28 L4,-22 L-4,-22 L-4,-28 L-10,-28 L-10,-3 L-17,-3 L-17,-10 L-24,-10 Z'
      : 'M-18,12 L18,12 L18,-6 L0,-22 L-18,-6 Z';
    return `<path class="bld ${cls || ''}" transform="translate(${x},${y}) scale(1.3)" d="${d}" fill="${color}"/>`;
  };
  for (const [v, b] of Object.entries(S.houses)) h += bld(v, S.players[b.p].color, b.castle);
  if (tapping) {
    const col = S.players[p].color, t = targets();
    if (t.kind === 'hex') for (const i of t.ids) h += `<polygon class="hexTgt" data-hex="${i}" points="${poly(G.hexes[i], 0.92)}"/>`;
    else if (t.kind === 'edge') {
      for (const e of t.ids) {
        if (pick && pick.id === e) { h += roadLine(e, col, 'ghost'); continue; }
        const ed = G.edges[e], [ax, ay] = V(ed.a), [bx, by] = V(ed.b);
        h += `<circle class="tgt" data-edge="${e}" cx="${(ax + bx) / 2}" cy="${(ay + by) / 2}" r="21"/>`;
      }
    } else if (t.kind === 'vert') {
      for (const v of t.ids) {
        if (pick && pick.id === v) { h += bld(v, col, t.castle, 'ghost'); continue; }
        const [x, y] = V(v);
        h += `<circle class="tgt" data-vert="${v}" cx="${x}" cy="${y}" r="${t.castle ? 30 : 24}"${t.castle ? ' fill-opacity=".25"' : ''}/>`;
      }
    }
    if (pick) {
      let x, y;
      if (pick.kind === 'edge') { const ed = G.edges[pick.id]; const [ax, ay] = V(ed.a), [bx, by] = V(ed.b); x = (ax + bx) / 2; y = (ay + by) / 2; } else [x, y] = V(pick.id);
      h += `<g data-ok="1" style="cursor:pointer"><circle cx="${x}" cy="${y - 62}" r="34" fill="#2b8a3e" stroke="#fff" stroke-width="5"/><text x="${x}" y="${y - 60}" font-size="44" font-weight="900" fill="#fff" text-anchor="middle" dominant-baseline="central" data-ok="1">✓</text></g>`;
    }
  }
  sv.setAttribute('viewBox', `${bx} ${by} ${bw} ${bh}`);
  sv.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  sv.innerHTML = h;
}
function targets() {
  const p = S.turn;
  switch (S.phase) {
    case 'setupHouse': return { kind: 'vert', ids: IB.houseSpots(S, p) };
    case 'setupRoad': return { kind: 'edge', ids: IB.roadSpots(S, p) };
    case 'robber': return { kind: 'hex', ids: IB.robberSpots(S) };
    case 'roads': return { kind: 'edge', ids: IB.roadSpots(S, p) };
    case 'main':
      if (mode === 'road') return { kind: 'edge', ids: IB.roadSpots(S, p) };
      if (mode === 'house') return { kind: 'vert', ids: IB.houseSpots(S, p) };
      if (mode === 'castle') return { kind: 'vert', ids: IB.castleSpots(S, p), castle: true };
  }
  return { kind: null, ids: [] };
}
$('board').addEventListener('click', (ev) => {
  if (!S || modalShown || !canAct()) return;
  const el = ev.target.closest('[data-hex],[data-edge],[data-vert],[data-ok]');
  if (!el) { if (pick) { pick = null; render(); } return; }
  if (el.dataset.ok) return confirmPick();
  if (practice && el.dataset.vert != null && S.phase === 'setupHouse' && Number(el.dataset.vert) !== pBestSpot()) { toast('In practice, tap the corner with the 👆'); return; }
  if (el.dataset.hex != null) return doAction({ type: 'robber', hex: Number(el.dataset.hex) });
  const kind = el.dataset.edge != null ? 'edge' : 'vert', id = Number(el.dataset.edge != null ? el.dataset.edge : el.dataset.vert);
  if (pick && pick.kind === kind && pick.id === id) return confirmPick();
  pick = { kind, id }; render();
});
function confirmPick() {
  if (!pick) return;
  const id = pick.id, m = mode; pick = null;
  const ph = S.phase;
  if (ph === 'setupHouse') return doAction({ type: 'setupHouse', v: id });
  if (ph === 'setupRoad') return doAction({ type: 'setupRoad', e: id });
  if (ph === 'roads') return doAction({ type: 'road', e: id });
  mode = null;
  if (m === 'road') return doAction({ type: 'road', e: id });
  if (m === 'house') return doAction({ type: 'house', v: id });
  if (m === 'castle') return doAction({ type: 'castle', v: id });
}


/* ════════════ 🎓 learn to play ════════════ */
// A practice game on this device: you and Sunny 🤖 on a fixed island. The coach (pinochle/js/coach.js) shows the
// first two houses and roads, a roll, building a road and ending the turn. Only the coached move can be made, and the
// practice game is never saved, counted or reported (a saved game on this device is kept and comes back after).
let practice = null;   // { intro, saved: your saved game }
const coach = new window.JGCoach({ name: GAME_LABEL, avoid: '#board', onExit: () => endPractice() });
const P_INTRO = [
  { title: '🏝️ Welcome to Island Builders!', body: '<p>Each land tile makes something: 🌲 wood, 🧱 brick, 🌾 wheat, 🐑 wool or 🪨 stone.</p><p>Build houses next to tiles, and when the dice roll a tile’s number, its houses get that card!</p>' },
  { title: '⭐ Points', body: '<p>A 🏠 house is 1 ⭐ and a 🏰 castle is 2 ⭐. In a real game the first to 10 ⭐ wins.</p><p>Let’s practice against <b>Sunny</b> 🤖. First everyone places 2 houses, each with a road.</p>' },
];
const P_INTRO_KIDS = [
  { title: '🌈 Welcome to Little Builders!', body: '<p>Each tile makes a card: 🌲 wood, 🧱 brick, 🌾 wheat or 🐑 wool.</p><p>Roll a tile’s number, and the houses next to it get its card!</p>' },
  { title: '🏠 Build houses', body: '<p>You already have 2 houses. In a real game, the first to 7 wins!</p><p>Let’s practice with <b>Sunny</b> 🤖. You’re red.</p>' },
];
const pIntro = () => (S?.kids ? P_INTRO_KIDS : P_INTRO);
function startPractice(kids) {
  if (online()) return;
  clearTimeout(botTimer);
  practice = { intro: 0, saved: !online() && S && S.phase !== 'over' ? S : null };
  const players = [{ name: 'You', kind: 'human', level: 'smart', userId: null, color: IB.COLORS[0] }, { name: 'Sunny', kind: 'bot', level: 'easy', userId: null, color: IB.COLORS[1] }];
  S = IB.newGame({ players, target: 10, friendly: true, map: 'classic', wild: false, kids: !!kids, seed: 20241 });
  Object.assign(S, { id: 'practice', startedAt: Date.now(), seq: 0, ev: null, offer: null });
  seenSeq = 0; resetLocal(); ui = null; overSeen = null;
  pump();
}
function endPractice(then) {
  if (!practice) return;
  clearTimeout(botTimer);
  const sv = practice.saved, kids = !!S?.kids; practice = null;
  if (then === 'play') { if (!!OPTS.kids !== kids) OPTS.target = 0; OPTS.kids = kids; Object.assign(OPTS, gameOpts(OPTS)); saveOpts(); }
  coach.close();
  S = sv; resetLocal(); ui = then === 'play' ? 'setup' : 'menu';
  render();
  if (then === 'again') startPractice(kids);
}
// The best free spot for a house: the most dots under the numbers, and (for the 2nd house) wood and brick.
function pBestSpot() {
  const G = IB.geo(S), second = S.setup.i >= S.players.length;
  let best = null, bs = -1;
  for (const v of IB.houseSpots(S, 0)) {
    const ts = G.verts[v].hexes.map((h) => S.tiles[h]);
    let sc = ts.reduce((a, t) => a + (t.num ? IB.pips(t.num) : 0), 0) + ts.length * 0.1;
    if (second && ts.some((t) => t.res === 'wood') && ts.some((t) => t.res === 'brick')) sc += 6;
    if (sc > bs) { bs = sc; best = v; }
  }
  return best;
}
// The dice for your roll: a number on one of your houses' tiles (never 7).
function pDice() {
  const G = IB.geo(S), nums = new Set();
  for (const [v, b] of Object.entries(S.houses)) if (b.p === 0) for (const h of G.verts[v].hexes) if (S.tiles[h].num && h !== S.robber) nums.add(S.tiles[h].num);
  if (S.kids) return [[...nums][0] || 1];
  const n = [6, 8, 5, 9, 4, 10, 3, 11, 2, 12].find((x) => nums.has(x)) || 6;
  const a = Math.max(1, n - 6); return [a, n - a];
}
function pStep() {
  if (practice.intro < pIntro().length) return 'intro';
  if (S.phase === 'over' || (S.round >= 2 && S.turn === 0)) return 'done';
  if (S.turn !== 0) return 'wait';
  if (S.phase === 'setupHouse') return 'house';
  if (S.phase === 'setupRoad') return 'road1';
  if (S.phase === 'roll') return 'roll';
  if (S.phase === 'main') return S.players[0].left.road === IB.PIECES.road - 2 ? 'build' : 'end';
  return 'other';
}
function practiceAllows(a, v) {
  if (['help', 'close', 'unpick'].includes(a)) return true;
  const st = pStep();
  const ok = (a === 'ok' && ['house', 'road1', 'build'].includes(st)) || (st === 'roll' && a === 'roll')
    || (st === 'build' && a === 'mode' && v === 'road') || (st === 'end' && a === 'end');
  if (!ok) toast(st === 'intro' ? 'Tap Next ▶️ in the tip box first.' : st === 'wait' ? 'Wait for Sunny 🤖…' : 'In practice, tap what the 👆 shows.');
  return ok;
}
function practiceTip() {
  const i = practice.intro;
  if (i < pIntro().length) return { ...pIntro()[i], step: `${i + 1}/${pIntro().length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const ok = pick ? (window.matchMedia('(max-width: 700px)').matches ? '[data-a="ok"]' : '#board [data-ok]') : null;
  switch (pStep()) {
    case 'house': {
      const second = S.setup.i >= S.players.length, v = pBestSpot();
      if (pick) return { title: '✅ Build it', point: ok, body: '<p>Tap the ✓ to build your house here.</p>' };
      return { title: second ? '🏠 Your 2nd house' : '🏠 Your first house', point: `#board [data-vert="${v}"]`,
        body: second ? '<p>This spot touches 🌲 wood and 🧱 brick, which you need for roads. Tap it!</p><p>Your 2nd house also gives you one card from each tile it touches.</p>'
          : S.kids ? '<p>Houses go on the corners where tiles meet. Tap the glowing corner.</p>' : '<p>Houses go on the corners where tiles meet. Big numbers with more dots (like 6 and 8) are rolled more often.</p><p>Tap the glowing corner.</p>' };
    }
    case 'road1': {
      if (pick) return { title: '✅ Build it', point: ok, body: '<p>Tap the ✓ to build the road.</p>' };
      const e = IB.roadSpots(S, 0)[0];
      return { title: '🛤️ A road', point: `#board [data-edge="${e}"]`, body: '<p>Every house starts with a road. Roads lead to new spots for more houses. Tap a circle next to your house.</p>' };
    }
    case 'wait': return { title: '🤖 Sunny’s turn', body: '<p>Sunny is building…</p>' };
    case 'roll': return { title: '🎲 Roll!', point: '[data-a="roll"]', body: '<p>Every turn starts with a roll. Every house next to a tile with that number gets its card, for everyone!</p>' };
    case 'build':
      if (pick) return { title: '✅ Build it', point: ok, body: '<p>Tap the ✓ to build.</p>' };
      if (mode === 'road') { const e = IB.roadSpots(S, 0)[0]; return { title: '🛤️ Pick a spot', point: `#board [data-edge="${e}"]`, body: '<p>Tap a circle to put your new road there.</p>' }; }
      return { title: '🛠️ Build a road', point: '[data-a="mode"][data-v="road"]', body: `<p>A road costs 🌲 + 🧱, and you have them! Tap <b>Road</b>.</p>${S.kids ? '<p>A 🏠 house costs 🌲🧱🌾🐑.</p>' : `<p>A 🏠 house costs 🌲🧱🌾🐑, and a 🏰 castle ${costHTML(IB.costOf(S).castle)} (it replaces a house).</p>`}` };
    case 'end': return { title: '✅ Done', point: '[data-a="end"]', body: S.kids ? '<p>Tap <b>Done</b> to end your turn. You can 🔄 <b>Swap</b> 2 matching cards for 1 you want first.</p>' : '<p>Nothing else to build now. Tap <b>Done</b> to end your turn. You can also 🔄 <b>Trade</b> cards with others first.</p>' };
    case 'done': return { title: '🎉 That’s how it works!', where: 'top',
      body: S.kids ? '<p>Roll, collect and build! Roll a 6 to move the 🦝 raccoon and get 2 cards. Nobody can take your cards.</p><p>A 🎁 surprise can be 2 cards or a free road.</p>' : '<p>Roll, collect, build, and grow your island! A 7 wakes the 🦝 raccoon, who blocks a tile and takes a card.</p><p>The longest road and the most 🛡️ rangers earn 2 ⭐ extra.</p>',
      buttons: [['▶️ Play for real', () => endPractice('play')], ['🔁 Practice again', () => endPractice('again')]] };
    default: return { title: '…', body: '' };
  }
}

/* ════════════ the side panel ════════════ */
function statusText() {
  if (!S) return NET.lobby ? '🌐 Waiting for players…' : '';
  const p = S.turn, mine = canAct() || (me() === p && isHuman(p));
  const who = mine ? (humans().length > 1 && !online() ? nm(p) + ': ' : '') : nm(p) + ' ';
  const away = S.players[p].sub ? ' 🤖' : '';
  switch (S.phase) {
    case 'setupHouse': return mine ? `🏠 ${who}tap a spot for a house` : `🏠 ${who}${away}is picking a spot…`;
    case 'setupRoad': return mine ? `🛤️ ${who}tap a road next to it` : `🛤️ ${who}${away}is building a road…`;
    case 'roll': return mine ? `🎲 ${who}roll the dice!` : `🎲 ${who}${away}is rolling…`;
    case 'discard': return '🦝 Too many cards! Give half back.';
    case 'robber': return mine ? `🦝 ${who}tap a tile for the raccoon` : `🦝 ${who}is moving the raccoon…`;
    case 'steal': return mine ? `🦝 ${who}take a card from someone` : `🦝 ${who}is taking a card…`;
    case 'roads': return mine && pick ? '🛤️ Not built yet! Tap ✅ Build here' : mine ? `🛤️ ${who}tap a free road (${S.freeRoads} left)` : `🛤️ ${who}is building free roads…`;
    case 'main':
      if (!mine) return `🔨 ${who}${away}is building…`;
      if (mode && pick) return `${{ road: '🛤️', house: '🏠', castle: '🏰' }[mode]} Not built yet! Tap ✅ Build here`;
      if (mode) return { road: '🛤️ Tap where the road goes', house: '🏠 Tap where the house goes', castle: '🏰 Tap a house to make it a castle' }[mode];
      return `🔨 ${who}build, ${S.kids ? 'swap' : 'trade'}, then ✅ Done`;
    case 'over': return `🏆 ${nm(S.winner)} wins!`;
  }
  return '';
}
function costHTML(c) { return Object.entries(c).map(([r, n]) => RES_EMOJI[r].repeat(n)).join(''); }
function sideHTML() {
  const p = S.turn, act = canAct(), pl = S.players[p], v = needCover() ? null : me(), COST = IB.costOf(S);
  wantAvatars(S.players.map((x) => x.userId));
  let h = '<div class="box"><div class="plrs">';
  S.players.forEach((o, i) => {
    const vp = i === v || S.phase === 'over' ? IB.points(S, i) : IB.shownPoints(S, i);
    const tag = o.sub ? ' <small class="soft">🤖 for now</small>' : o.kind === 'bot' ? ` <small class="soft">${o.level === 'easy' ? '🐣' : '🦉'}</small>` : '';
    h += `<div class="plr${i === p && S.phase !== 'over' ? ' turn' : ''}"><div class="face" data-vid="${i}" style="border-color:${o.color};background:${o.color}">${faceHTML(i)}</div>
      <div class="pn">${esc(o.name)}${tag}${online() ? mediaTags(o) : ''}${S.lastGains && S.lastGains[i] && IB.count(S.lastGains[i]) && S.phase !== 'over' ? `<span class="gain">+${IB.fmt(S.lastGains[i])}</span>` : ''}</div>
      <div class="st"><span class="vp">${S.kids ? '🏠' : '⭐'}${vp}</span><span title="cards">🃏${IB.count(o.hand)}</span>${o.cards.length ? `<span title="surprise cards">🎁${o.cards.length}</span>` : ''}
      ${S.longest === i ? '<span class="badge">🛤️+2</span>' : ''}${S.army === i ? '<span class="badge">🛡️+2</span>' : ''}</div></div>`;
  });
  h += `</div><div class="soft" style="text-align:center;font-size:14px;margin-top:4px">First to ${S.target} ${S.kids ? '🏠' : '⭐'} wins</div></div>`;

  h += '<div class="box"><div class="srow">';
  if (S.dice) h += `<div class="dice">${S.dice.map((d) => dieHTML(d, rolling ? 'roll' : '')).join('')}<div class="tot${IB.diceSum(S) === 7 ? ' seven' : ''}">${S.kids && IB.diceSum(S) === IB.KID_RACCOON ? '🦝' : IB.diceSum(S)}</div></div>`;
  h += `<div class="prompt">${statusText()}</div></div>`;
  if (act) {
    if (S.phase === 'roll') h += `<div class="acts" style="margin-top:6px"><button class="act go wide" data-a="roll"><span class="e">🎲</span>Roll</button></div>`;
    if (S.phase === 'roads') h += `<div class="acts" style="margin-top:6px"><button class="act wide" data-a="skipRoads" style="background:#4f6d80;box-shadow:0 5px 0 #2f4554">Skip</button></div>`;
    if (pick) h += `<div class="acts" style="margin-top:6px"><button class="act green" data-a="ok" style="grid-column:span 2"><span class="e">✅</span>Build here</button><button class="act" data-a="unpick"><span class="e">✖️</span>No</button></div>`;
  }
  if (S.phase === 'over') h += `<div class="acts" style="margin-top:6px"><button class="act go wide" data-a="showOver"><span class="e">🏆</span>Scores</button></div>`;
  h += '</div>';

  if (act && S.phase === 'main') {
    const can = (k) => IB.has(pl.hand, COST[k]);
    const dis = {
      road: !can('road') || !pl.left.road || !IB.roadSpots(S, p).length,
      house: !can('house') || !pl.left.house || !IB.houseSpots(S, p).length,
      castle: !can('castle') || !pl.left.castle || !IB.castleSpots(S, p).length,
      card: !can('card') || !S.deck.length,
    };
    h += '<div class="box"><div class="acts">';
    h += `<button class="act${mode === 'road' ? ' on' : ''}" data-a="mode" data-v="road" ${dis.road ? 'disabled' : ''}><span class="e">🛤️</span>Road<small>${costHTML(COST.road)}</small></button>`;
    h += `<button class="act${mode === 'house' ? ' on' : ''}" data-a="mode" data-v="house" ${dis.house ? 'disabled' : ''}><span class="e">🏠</span>House<small>${costHTML(COST.house)}</small></button>`;
    if (!S.kids) h += `<button class="act${mode === 'castle' ? ' on' : ''}" data-a="mode" data-v="castle" ${dis.castle ? 'disabled' : ''}><span class="e">🏰</span>Castle<small>${costHTML(COST.castle)}</small></button>`;
    h += `<button class="act" data-a="buy" ${dis.card ? 'disabled' : ''}><span class="e">🎁</span>Surprise<small>${costHTML(COST.card)}</small></button>`;
    h += `<button class="act" data-a="trade" ${IB.count(pl.hand) ? '' : 'disabled'}><span class="e">🔄</span>${S.kids ? 'Swap' : 'Trade'}</button>`;
    h += `<button class="act green" data-a="end"${S.kids ? ' style="grid-column:span 2"' : ''}><span class="e">✅</span>Done</button>`;
    h += '</div></div>';
  }
  if (v != null && S.players[v]) {
    const hand = S.players[v].hand;
    h += `<div class="box"><h3><span>${humans().length > 1 && !online() ? nm(v) + '’s' : 'Your'} cards (${IB.count(hand)})</span></h3><div class="hand"${S.kids ? ' style="grid-template-columns:repeat(4,minmax(0,1fr))"' : ''}>`;
    for (const r of IB.resOf(S)) h += `<div class="card${hand[r] ? '' : ' zero'}${flash && flash[r] ? ' plus' : ''}"><span class="e">${RES_EMOJI[r]}</span><b>${hand[r]}</b></div>`;
    h += '</div>';
    const cards = S.players[v].cards;
    if (cards.length) {
      h += '<div class="lbl">🎁 Surprise cards</div><div class="devs">';
      const groups = {};
      for (const c of cards) { const k = c.t + (c.r < S.round || c.t === 'star' ? '' : '.new'); groups[k] = (groups[k] || 0) + 1; }
      for (const [k, n] of Object.entries(groups)) {
        const [t, nw] = k.split('.'), C = CARDS[t];
        if (!C) continue;
        const can = act && v === p && !nw && t !== 'star' && !S.playedCard && (S.phase === 'main' || (S.phase === 'roll' && t === 'ranger'));
        h += `<button class="dev${nw ? ' new' : ''}" data-a="card" data-v="${t}" ${can || t === 'star' || nw ? '' : 'disabled'}><span class="e">${C.emoji}</span>${C.name}${n > 1 ? ' ×' + n : ''}${nw ? ' (new)' : ''}</button>`;
      }
      h += '</div>';
    }
    h += '</div>';
  }
  if (watching()) h += '<div class="box"><h3>👀 Watching</h3><p class="soft" style="margin:4px 0">You can see the island, but not anybody’s cards. They show at the end.</p></div>';
  h += '<div class="box"><h3>📜 What happened</h3><div class="log">' + S.log.slice(-6).reverse().map((l) => `<div>${esc(l)}</div>`).join('') + '</div></div>';
  return h;
}

/* ════════════ pop-ups ════════════ */
function resPicker(a, opts) {
  return '<div class="pickrow">' + IB.resOf(S).map((r) => {
    const o = opts(r);
    return `<button class="pk${o.on ? ' on' : ''}" data-a="${a}" data-v="${r}" ${o.dis ? 'disabled' : ''}><span class="e">${RES_EMOJI[r]}</span>${o.label != null ? o.label : ''}${o.small ? `<small>${o.small}</small>` : ''}</button>`;
  }).join('') + '</div>';
}
// Which pop-up to show now: one picked by a tap, or one the game needs.
function currentModal() {
  if (ui === 'paused') return 'paused';
  if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) return 'pause';
  if (S && holding()) return 'wait';
  if (NET.lost && online()) return 'lost';
  if ((ui === 'trade' || ui === 'card') && !(S && me() != null)) ui = null;
  if (ui === 'trade' && !canAct()) { ui = null; T.asking = null; }
  if (ui === 'unbuilt' && !(canAct() && (pick || mode || S.phase === 'roads'))) ui = null;
  if (ui) return ui;
  if (!S) return NET.lobby ? 'lobby' : 'menu';
  if (needCover()) return 'cover';
  const m = me();
  if (S.phase === 'over') return overSeen === S.id ? null : 'over';
  if (S.phase === 'discard' && m != null && S.discard[m] && (online() || viewer === m || humans().length === 1)) return 'discard';
  if (S.phase === 'steal' && canAct()) return 'steal';
  if (online() && S.offer && S.offer.ans[m] === 'wait') return 'offer';
  return null;
}
function modalHTML(k) {
  switch (k) {
    case 'paused': return pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
    case 'pause': return pauseHTML(S.pause, me(), (i) => S.players[i]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
    case 'wait': return waitHTML(S.players.filter((p) => (p.kind === 'human' || p.sub)).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
    case 'lost': return again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn go" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
    case 'menu': {
      const saved = !online() && S && S.phase !== 'over' ? S : savedGame();
      let h = `<div style="font-size:64px">🏝️</div><h2 class="title">Island Builders</h2><p class="soft">Build roads, houses and castles. Trade and grow your island!</p>${accountHTML()}`;
      if (saved) h += `<button class="big green" data-a="continue" style="margin-top:10px">▶️ Keep playing<small>Round ${saved.round || 1} · ${saved.players.map((p) => esc(p.name)).join(', ')}</small></button>`;
      h += `<div class="menugrid"><button class="big go" data-a="newgame">🤖 Play here<small>Computers, or pass the iPad</small></button>
        <button class="big" data-a="newgame" data-v="kids" style="background:#c2255c;box-shadow:0 5px 0 #8a1a41">${KIDS_NAME}<small>Easier and quicker, for younger kids</small></button>
        <button class="big" data-a="go" data-v="online">🌐 Play online<small>Everyone on their own device</small></button>
        <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
        <button class="big" data-a="help" style="grid-column:1/-1;margin:0">❓ How to play<small>Quick rules</small></button>
        <button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice game with a coach</small></button></div>`;
      h += `<div class="row"><a class="btn small gray" href="../">🏠 All games</a></div>`;
      return h;
    }
    case 'setup': {
      let h = `<h2>${OPTS.kids ? KIDS_NAME : '🤖 Play here'}</h2>`;
      h += `<div class="opt"><span class="ol">👥 Players</span>${[2, 3, 4].map((n) => `<button class="chip${OPTS.n === n ? ' on' : ''}" data-a="setN" data-v="${n}">${n}</button>`).join('')}</div>`;
      for (let i = 0; i < OPTS.n; i++) {
        const s = OPTS.seats[i];
        h += `<div class="seat"><div class="face" style="background:${IB.COLORS[i]}">${s.kind === 'human' ? '😀' : '🤖'}</div>
          <input class="txt" data-f="seat${i}" value="${esc(s.name)}" maxlength="14" aria-label="Name">
          <button class="chip${s.kind === 'human' ? ' on' : ''}" data-a="kind" data-v="${i}:human">😀 Person</button>
          <button class="chip${s.kind === 'bot' ? ' on' : ''}" data-a="kind" data-v="${i}:bot">🤖 Computer</button>
          ${s.kind === 'bot' ? `<button class="chip${s.level === 'easy' ? ' on' : ''}" data-a="lvl" data-v="${i}:easy">🐣 Easy</button><button class="chip${s.level === 'smart' ? ' on' : ''}" data-a="lvl" data-v="${i}:smart">🦉 Smart</button>` : ''}</div>`;
      }
      h += optionsHTML(OPTS, true, 'opt');
      if (OPTS.kids) h += '<div class="row"><button class="btn small" data-a="learn" data-v="kids" style="background:#7048e8;box-shadow:0 5px 0 #4c2fb0">🎓 Learn to play</button><button class="btn small gray" data-a="help">❓ How to play</button></div>';
      if (account.user && !OPTS.kids) h += `<p class="soft" style="font-size:15px">📊 This game counts in ${esc(account.user.name)}’s stats (the first 😀 person).</p>`;
      h += `<div class="row"><button class="btn gray" data-a="go" data-v="menu">⬅️ Back</button><button class="btn go" data-a="start">🏝️ Start!</button></div>`;
      return h;
    }
    case 'online': return onlineHTML();
    case 'lobby': return lobbyHTML();
    case 'stats': return statsHTML();
    case 'confirmNew': return `<h2>Start a new island?</h2><p>The game you’re playing now will be lost.</p><div class="row"><button class="btn gray" data-a="go" data-v="menu">⬅️ No, go back</button><button class="btn red" data-a="go" data-v="setup">🆕 Yes, new game</button></div>`;
    case 'unbuilt': {   // Done (or Skip) was tapped with something not built yet
      const free = S.phase === 'roads', what = free ? 'road' : mode || 'road', e = { road: '🛤️', house: '🏠', castle: '🏰' }[what];
      return `<div style="font-size:56px">${e}</div><h2>Your ${what} isn’t built yet!</h2>
        <p>${free ? `You still have ${S.freeRoads} free road${S.freeRoads === 1 ? '' : 's'}. If you skip, you lose ${S.freeRoads === 1 ? 'it' : 'them'}.` : `${pick ? '' : 'You didn’t pick a spot. '}You still have your cards. You only pay when it’s built.`}</p>
        <div style="display:grid;gap:12px;margin-top:12px">${pick ? '<button class="big green" data-a="ubBuild">✅ Build it</button>' : ''}
        <button class="big${pick ? '' : ' green'}" data-a="close">🗺️ ${pick ? 'Go back' : 'Pick a spot'}</button>
        <button class="big gray" data-a="ubLeave">${free ? '⏭️ Skip free roads' : '➡️ End turn without it'}</button></div>`;
    }
    case 'confirmLeave': return `${gameNameTag(GAME_LABEL)}<h2>Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : 'You can come back with the same room code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn go" data-a="leave">🚪 Leave</button></div>`;
    case 'gameMenu': return `${gameNameTag(GAME_LABEL)}<h2>☰ Menu</h2><p class="soft">Your game is saved. You can keep playing later.</p><div class="menugrid">
      <button class="big green" data-a="close">▶️ Keep playing</button><button class="big" data-a="go" data-v="menu">🏝️ Start screen</button></div>
      <div class="row"><button class="btn small gray" data-a="help">❓ How to play</button><a class="btn small gray" href="../">🏠 All games</a></div>`;
    case 'cover': { const c = actorNow(); return `<div class="cover">📱</div><h2>Pass to ${nm(c)}!</h2><p class="soft">${S.phase === 'discard' ? 'Too many cards: time to give some back.' : 'It’s your turn.'}</p>
      <div class="row"><button class="btn go" data-a="uncover" data-v="${c}" style="background:${S.players[c].color}">😀 I’m ${nm(c)}. Go!</button></div>`; }
    case 'discard': {
      const p = me(), need = S.discard[p], hand = S.players[p].hand;
      if (!IB.has(hand, T.discard) || IB.count(T.discard) > need) T.discard = zero();
      const got = IB.count(T.discard);
      let h = `<h2>🦝 Give back ${need} cards</h2><p>${humans().length > 1 ? nm(p) + ', you' : 'You'} have more than 7 cards. Tap the cards to give back.</p>`;
      h += resPicker('dc', (r) => ({ dis: hand[r] - T.discard[r] <= 0 || got >= need, label: hand[r] - T.discard[r] }));
      h += `<div class="lbl">Giving back: ${got} / ${need}</div>` + resPicker('du', (r) => ({ dis: !T.discard[r], label: T.discard[r] }));
      h += `<div class="row"><button class="btn green" data-a="discardOk" ${got === need ? '' : 'disabled'}>✅ Give back</button></div>`;
      return h;
    }
    case 'steal': {
      const vs = IB.victims(S, S.robber);
      return `<h2>🦝 Take a card from…</h2><div class="answers">${vs.map((v) => `<button class="btn" data-a="steal" data-v="${v}" style="background:${S.players[v].color}">${faceHTML(v)} ${nm(v)} · 🃏${IB.count(S.players[v].hand)}</button>`).join('')}</div>`;
    }
    case 'offer': {
      const o = S.offer;
      return `<h2>🤝 ${nm(o.from)} wants to trade!</h2><p>You get <b style="font-size:26px">${IB.fmt(o.give)}</b></p><p>You give <b style="font-size:26px">${IB.fmt(o.get)}</b></p>
        <div class="row"><button class="btn red" data-a="answer" data-v="0">❌ No thanks</button><button class="btn green" data-a="answer" data-v="1">✅ Yes!</button></div>`;
    }
    case 'card': return cardHTML();
    case 'trade': return tradeHTML();
    case 'over': {
      const w = S.winner;
      const rows = S.players.map((o, i) => {
        const b = Object.values(S.houses).filter((x) => x.p === i);
        return { i, pts: IB.points(S, i), houses: b.filter((x) => !x.castle).length, castles: b.filter((x) => x.castle).length, stars: o.cards.filter((c) => c.t === 'star').length };
      }).sort((a, b) => b.pts - a.pts);
      let h = `<div style="font-size:64px">🏆</div><h2>${w === me() ? 'You win!' : nm(w) + ' wins!'}</h2><table class="score"><tr><th></th>${S.kids ? '<th>🏠</th>' : '<th>⭐</th><th>🏠</th><th>🏰</th><th>🛤️</th><th>🛡️</th><th>🌟</th>'}</tr>`;
      for (const r of rows) h += `<tr><td style="text-align:left;font-weight:800">${faceHTML(r.i)} ${nm(r.i)}</td><td><b>${r.pts}</b></td>${S.kids ? '' : `<td>${r.houses}</td><td>${r.castles}</td><td>${S.longest === r.i ? '+2' : ''}</td><td>${S.army === r.i ? '+2' : ''}</td><td>${r.stars || ''}</td>`}</tr>`;
      h += `</table>${watching() ? '' : reportNote()}`;
      if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
      if (NET.mode === 'client') h += again.html(esc) + '<div class="row"><button class="btn gray" data-a="seeIsland">🗺️ See island</button><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>';
      else if (NET.mode === 'host') h += again.html(esc) + '<div class="row"><button class="btn gray" data-a="seeIsland">🗺️ See island</button><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>';
      else h += '<div class="row"><button class="btn gray" data-a="seeIsland">🗺️ See island</button><button class="btn go" data-a="again">🔁 Play again</button><button class="btn" data-a="go" data-v="setup">🆕 New players</button></div>';
      return h;
    }
    case 'help': return helpHTML();
  }
  return '';
}
// a little picture of an island's shape, for the island chooser
function mapPic(key) {
  const cells = IB.mapCells(key);
  if (!cells) return `<span class="mpEmo">${IB.MAPS[key].emoji}</span>`;
  const G = IB.geo({ cells }), b = G.box, poly = (hx) => { const pts = []; for (let i = 0; i < 6; i++) { const a = (Math.PI / 180) * (60 * i - 90); pts.push((hx.x + Math.cos(a) * 0.96).toFixed(2) + ',' + (hx.y + Math.sin(a) * 0.96).toFixed(2)); } return pts.join(' '); };
  return `<svg class="mp" viewBox="${b.x0} ${b.y0} ${b.x1 - b.x0} ${b.y1 - b.y0}" aria-hidden="true">${G.hexes.map((hx, i) => `<polygon points="${poly(hx)}" fill="${['#2f9e44', '#d9822b', '#f2c94c', '#8ce99a', '#868e96'][i % 5]}"/>`).join('')}</svg>`;
}
// What each choice means, for the pop-up when someone taps it (in the waiting room and when setting up).
const OPT_HELP = {
  kids: '🏝️ Full game: five kinds of card, two dice, trading, surprise cards and the raccoon.\n🌈 Little Builders: an easier, quicker game for younger kids. One die, four kinds of card, a small island, and nobody ever loses a card. Your first houses are already placed. Roll a 6 to move the raccoon and get 2 cards. The first to 7 houses wins!',
  kidTarget: 'How many houses you need to win. Everyone starts with 2. 7 is the usual game, 5 is a quick one.',
  map: 'Which island you build on this game. Each one has a different shape. On islands with sea between them, roads can’t cross the water, so pick your first houses well!',
  wild: 'Fair: the red 6 and 8 tiles (the numbers rolled most) are kept apart, so nobody gets all the best spots.\nWild: the numbers go anywhere, so red 6s and 8s can sit side by side.',
  target: 'How many ⭐ points you need to win. Houses are worth 1 ⭐ and castles 2 ⭐. 8 is a quick game, 12 is a long one.',
  friendly: 'On: the raccoon can’t be put next to anyone with 2 ⭐ or less, and they can’t be robbed, so new builders get a fair start.\nOff: the raccoon can go anywhere.',
  turnTime: 'How long each player gets for a turn. When the time runs out, the computer finishes that turn for them, so nobody is left waiting. “∞ None” means there is no time limit.',
};
function optionsHTML(o, editable, a) {
  const m = IB.MAPS[o.map] || IB.MAPS.classic, k = !!o.kids, tg = gameOpts(o).target;
  if (!editable && k) return settingsList([
    { label: '🎮 Game', value: KIDS_NAME, text: OPT_HELP.kids },
    { label: '🏠 Houses to win', value: `${tg}`, text: OPT_HELP.kidTarget }]);
  const which = `<div class="opt"><span class="ol">${tip('🎮 Game', OPT_HELP.kids)}</span><button class="chip${k ? '' : ' on'}" data-a="${a}" data-v="kids:0">🏝️ Full game</button><button class="chip${k ? ' on' : ''}" data-a="${a}" data-v="kids:1">${KIDS_NAME}</button>
      ${k ? '<span class="soft" style="font-size:15px;width:100%">One die, a small island, and nobody loses cards.</span>' : ''}</div>`;
  if (k) return `${which}<div class="opt"><span class="ol">${tip('🏠 Houses to win', OPT_HELP.kidTarget)}</span>${IB.KID_TARGETS.map((n) => `<button class="chip${tg === n ? ' on' : ''}" data-a="${a}" data-v="target:${n}">${n}${n === 5 ? ' (quick)' : ''}</button>`).join('')}</div>`;
  if (!editable) return settingsList([
    { label: '🎮 Game', value: '🏝️ Full game', text: OPT_HELP.kids },
    { label: '🗺️ Island', value: `${m.emoji} ${esc(m.name)}`, text: `${OPT_HELP.map}\n${m.emoji} ${m.name}: ${m.text}` },
    { label: '🔢 Numbers', value: o.wild ? '🎰 Wild' : 'Fair', text: OPT_HELP.wild },
    { label: '⭐ Points to win', value: `${o.target}`, text: OPT_HELP.target },
    { label: '🦝 Friendly raccoon', value: o.friendly ? 'On' : 'Off', text: OPT_HELP.friendly }]);
  return `${which}<div class="opt"><span class="ol">${tip('🗺️ Island', OPT_HELP.map)}</span><div class="maps">${IB.MAP_KEYS.map((k) => `<button class="mapc${o.map === k ? ' on' : ''}" data-a="${a}" data-v="map:${k}" aria-label="${IB.MAPS[k].name}">${mapPic(k)}<span>${IB.MAPS[k].name}</span></button>`).join('')}</div>
      <span class="soft" style="font-size:15px;width:100%">${m.emoji} ${m.text}</span></div>
    <div class="opt"><span class="ol">${tip('🔢 Numbers', OPT_HELP.wild)}</span><button class="chip${o.wild ? '' : ' on'}" data-a="${a}" data-v="wild:0">Fair</button><button class="chip${o.wild ? ' on' : ''}" data-a="${a}" data-v="wild:1">🎰 Wild</button>
      <span class="soft" style="font-size:15px">Wild: the red 6s and 8s can sit side by side.</span></div>
    <div class="opt"><span class="ol">${tip('⭐ Points to win', OPT_HELP.target)}</span>${[8, 10, 12].map((n) => `<button class="chip${o.target === n ? ' on' : ''}" data-a="${a}" data-v="target:${n}">${n}${n === 8 ? ' (quick)' : ''}</button>`).join('')}</div>
    <div class="opt"><span class="ol">${tip('🦝 Friendly raccoon', OPT_HELP.friendly)}</span><button class="chip${o.friendly ? ' on' : ''}" data-a="${a}" data-v="friendly:1">On</button><button class="chip${o.friendly ? '' : ' on'}" data-a="${a}" data-v="friendly:0">Off</button>
      <span class="soft" style="font-size:15px">On: the raccoon leaves players with 2 ⭐ or less alone.</span></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input class="txt" data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input class="txt" data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
function onlineHTML() {
  return `<h2>🌐 Play online</h2><p>2 to 4 players, each on their own device. The host can add computers too.</p>
    ${account.user ? `<div class="acct">${avatarHTML(account.user.id, '😀')} Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><input class="txt" data-f="name" value="${esc(form.name)}" maxlength="14" placeholder="Your name"></div>`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    <p style="margin-top:18px">…or join someone’s room:</p>
    <div class="prow"><input class="txt" data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:15px">👀 Watch: see the game without playing.</p>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
}
function turnTimeHTML(host) {
  const label = (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
  if (!host) return settingsList([{ label: '⏱️ Time for each turn', value: label, text: OPT_HELP.turnTime }], '');
  return `<div class="opt"><span class="ol">${tip('⏱️ Time for each turn', OPT_HELP.turnTime)}</span>${TURN_TIMES.map(([v, t]) => `<button class="chip${NET.turnTime === v ? ' on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the computer finishes that turn. 👥 lets you take out someone who’s stuck.</p>`;
}
// ⏱ How long a game takes (pinochle/js/gametime.js learns from real games and fixes this guess).
// From computer games: about points to win × (1.3 + 4.4 ÷ players) rounds. A person's turn takes about 25 seconds
// (less with a short turn timer), a computer's about 3. Plus placing the first 2 houses and roads.
function lengthGuess(target, players, people, turnTime, kids) {
  const bots = Math.max(0, players - people);
  const humanSec = turnTime ? Math.min(25, turnTime * 0.5) : 25;
  const rounds = kids ? target * (0.5 + 1.9 / Math.max(2, players)) : target * (1.3 + 4.4 / Math.max(2, players));
  const sec = rounds * (people * humanSec + bots * 3) + 2 * (people * 20 + bots * 1.5);
  return {
    minutes: sec / 60, players,
    key: `${kids ? 'kids=1|' : ''}target=${target}|people=${people}|turn=${turnTime || 0}`,
    how: `About ${Math.round(rounds)} rounds to reach ${target} ${kids ? 'houses' : '⭐'} with ${players} players (${people} ${people === 1 ? 'person' : 'people'}). A person's turn takes about ${Math.round(humanSec)} seconds and a computer's about 3.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host';
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="seat"><div class="face" data-vid="${i}" style="background:${IB.COLORS[i]}">${x.bot ? '🤖' : avatarHTML(x.userId, '😀')}</div>
    <span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>
    ${x.bot ? (host ? `<button class="chip${x.level === 'easy' ? ' on' : ''}" data-a="botLvl" data-v="${i}:easy">🐣 Easy</button><button class="chip${x.level === 'smart' ? ' on' : ''}" data-a="botLvl" data-v="${i}:smart">🦉 Smart</button><button class="chip" data-a="botDel" data-v="${i}" aria-label="Remove">✖</button>` : `<span class="soft">${x.level === 'easy' ? '🐣 Easy' : '🦉 Smart'}</span>`) : ''}</div>`).join('');
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'green' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'green' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  return `${gameNameTag(GAME_LABEL)}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Island Builders → 🌐 Play online</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:12px 0;text-align:left">${rows}</div>
    ${host && L.length < MAX ? '<div class="row"><button class="btn small" data-a="botAdd">➕ Add a computer</button></div>' : ''}
    ${media}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('island-builders', lengthGuess(NET.opts.target, Math.max(2, L.length), L.filter((x) => !x.bot).length, NET.turnTime || 0, NET.opts.kids))}
    ${optionsHTML(NET.opts, host, 'onlineOpt')}
    ${turnTimeHTML(host)}
    ${L.length < MAX ? `<p class="soft">Room for ${MAX - L.length} more.</p>` : '<p class="soft">The room is full.</p>'}
    ${host ? `<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">You need at least 2 players.</p>' : ''}`
      : '<p class="soft">⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>'}`;
}
function cardHTML() {
  const C = CARDS[T.card];
  let h = `<div style="font-size:64px">${C.emoji}</div><h2>${C.name}</h2><p>${C.text}</p>`;
  const v = me(), pl = S.players[v];
  const ready0 = pl.cards.some((c) => c.t === T.card && c.r < S.round);
  const playable = ready0 && !S.playedCard && T.card !== 'star' && canAct() && (S.phase === 'main' || (S.phase === 'roll' && T.card === 'ranger'));
  if (!playable) {
    const why = T.card === 'star' ? 'It already counts for you. Shh, it’s a secret!' : !ready0 ? 'New cards can be played from your next turn.' : S.playedCard ? 'You can only play one surprise card each turn.' : 'You can play it on your turn.';
    return h + `<p class="soft">${why}</p><div class="row"><button class="btn" data-a="close">👍 OK</button></div>`;
  }
  if (T.card === 'plenty') {
    h += `<p class="lbl">Pick 2 cards (${T.picks.length}/2)</p>` + resPicker('pp', (r) => ({ dis: T.picks.length >= 2 || S.bank[r] - T.picks.filter((x) => x === r).length <= 0, label: T.picks.filter((x) => x === r).length || '' }));
    if (T.picks.length) h += `<p>${T.picks.map((r) => RES_EMOJI[r]).join(' ')} <button class="chip" data-a="ppClear">↩️</button></p>`;
  }
  if (T.card === 'grab') h += '<p class="lbl">Pick one kind</p>' + resPicker('gp', (r) => ({ on: T.picks[0] === r }));
  const ready = T.card === 'plenty' ? T.picks.length === 2 : T.card === 'grab' ? T.picks.length === 1 : true;
  h += `<div class="row"><button class="btn gray" data-a="close">⬅️ Not now</button><button class="btn go" data-a="playCard" ${ready ? '' : 'disabled'}>${C.emoji} Play it!</button></div>`;
  return h;
}
function tradeHTML() {
  const p = S.turn, pl = S.players[p];
  if (T.asking != null && S.offer && S.offer.ans[T.asking] === 'wait') {
    const o = T.asking;
    return `<h2>🤝 ${nm(o)}, want to trade?</h2><p>${nm(p)} gives you <b style="font-size:26px">${IB.fmt(S.offer.give)}</b></p><p>You give <b style="font-size:26px">${IB.fmt(S.offer.get)}</b></p>
      <div class="row"><button class="btn red" data-a="askNo">❌ No</button><button class="btn green" data-a="askYes">✅ Yes!</button></div>`;
  }
  let h = '<h2>🔄 Trade</h2>';
  h += '<div class="tsec"><h3>🏦 With the bank</h3><div class="lbl">Give</div>';
  h += resPicker('bg', (r) => { const n = IB.rate(S, p, r); return { on: T.bg === r, dis: pl.hand[r] < n, label: n + '×', small: n < 4 ? '⛵' : '' }; });
  h += '<div class="lbl">Get 1</div>' + resPicker('bget', (r) => ({ dis: !T.bg || r === T.bg || S.bank[r] < 1 }));
  h += '</div>';
  if (S.kids) return `<h2>🔄 Swap</h2><p>Give <b>2</b> that match, get <b>1</b> you want!</p><div class="tsec"><div class="lbl">Give 2</div>${
    resPicker('bg', (r) => ({ on: T.bg === r, dis: pl.hand[r] < 2, label: pl.hand[r] }))}<div class="lbl">Get 1</div>${
    resPicker('bget', (r) => ({ dis: !T.bg || r === T.bg || S.bank[r] < 1 }))}</div><div class="row"><button class="btn" data-a="close">✅ Done swapping</button></div>`;
  const others = S.players.map((_, i) => i).filter((i) => i !== p);
  h += '<div class="tsec"><h3>🤝 With players</h3><div class="lbl">I give</div>';
  h += resPicker('tg', (r) => ({ dis: pl.hand[r] - T.give[r] <= 0, label: T.give[r] || '', on: T.give[r] > 0 }));
  h += '<div class="lbl">I want</div>' + resPicker('tw', (r) => ({ label: T.get[r] || '', on: T.get[r] > 0 }));
  const ready = IB.count(T.give) && IB.count(T.get);
  h += `<div class="row"><button class="btn small gray" data-a="tClear">↩️ Clear</button><button class="btn go" data-a="ask" ${ready ? '' : 'disabled'}>🙋 Ask everyone</button></div>`;
  const o = S.offer;
  if (o && o.from === p) {
    h += `<p class="soft">Asking for <b>${IB.fmt(o.get)}</b> for your <b>${IB.fmt(o.give)}</b>:</p><div class="answers">`;
    for (const k of others) {
      const ans = o.ans[k], who = `${faceHTML(k)} ${nm(k)}`;
      if (ans === 'wait') h += online() ? `<div class="soft">⏳ ${who} is thinking…</div>` : `<button class="btn" data-a="askHuman" data-v="${k}" style="background:${S.players[k].color}">🙋 Ask ${nm(k)}</button>`;
      else if (ans === 'yes') h += `<button class="btn green" data-a="deal" data-v="${k}">✅ ${who} says yes! Trade</button>`;
      else if (ans === 'cant') h += `<div class="soft">${who} doesn’t have those cards.</div>`;
      else h += `<div class="soft">❌ ${who} says no thanks.</div>`;
    }
    h += '</div>';
  }
  h += '</div><div class="row"><button class="btn" data-a="close">✅ Done trading</button></div>';
  return h;
}
function kidsHelpHTML() {
  const COST = IB.costOf({ kids: true }), target = S?.kids ? S.target : NET.lobby ? gameOpts(NET.opts).target : gameOpts({ ...OPTS, kids: true }).target;
  return `<div class="help"><h2 style="text-align:center">${KIDS_NAME}</h2>
  <p>The first to <b>${target} 🏠</b> wins!</p>
  <h3>1. Start</h3><p>You already have 2 houses and 2 roads.</p>
  <h3>2. Roll 🎲</h3><p>Is your house next to that number? You get that tile’s card!</p>
  <p>🦝 <b>Roll a 6:</b> put the raccoon on a tile and get 2 cards. That tile gives no cards until the raccoon moves.</p>
  <h3>3. Build 🔨</h3><div class="costs">
    <b>🛤️ Road</b><span>${costHTML(COST.road)}</span>
    <b>🏠 House</b><span>${costHTML(COST.house)} · at a corner your road touches</span>
    <b>🎁 Surprise</b><span>${costHTML(COST.card)} · 2 cards or a free road</span></div>
  <h3>🔄 Swap</h3><p>Give 2 cards that match. Get 1 you want.</p>
  <p>💛 Nobody can take your cards.</p>
  <div class="row"><button class="btn" data-a="close">👍 Got it</button></div></div>`;
}
function helpHTML() {
  // from the start screen: the full rules. Otherwise the rules of the game being set up or played.
  if (uiBack !== 'menu' && (uiBack === 'setup' ? OPTS.kids : S ? S.kids : NET.lobby && NET.opts.kids)) return kidsHelpHTML();
  const COST = IB.COST;
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🏝️ Build on the island. Every <b>house</b> is worth 1 ⭐ and every <b>castle</b> is worth 2 ⭐. The first to <b>${S && !S.kids ? S.target : NET.lobby ? NET.opts.target : 10} ⭐</b> wins!</p>
  <p>🗺️ Pick a different island for each game: Classic, Lagoon, Big, Long, Twins, Many, 🎲 a brand-new Random shape, or 🔀 Shuffle for a surprise. On islands with sea between them, roads can’t cross the water, so pick your first houses well!</p>
  <h3>1. Start</h3><p>Everyone puts down 2 houses, each with a road. Your second house gives you your first cards.</p>
  <h3>2. Roll 🎲</h3><p>Each tile has a number. When the dice show that number, every house touching the tile gets its card (castles get 2).</p>
  <p>🌲 Forest → Wood · 🧱 Clay hills → Brick · 🌾 Farm → Wheat · 🐑 Meadow → Wool · ⛰️ Mountain → Stone. 🌵 The desert gives nothing.</p>
  <p>Big numbers in <b style="color:#ff8fab">red</b> (6 and 8) come up the most. More dots = more often.</p>
  <h3>3. Build 🔨</h3><div class="costs">
    <b>🛤️ Road</b><span>${costHTML(COST.road)}</span>
    <b>🏠 House</b><span>${costHTML(COST.house)} · on your road, never right next to another house</span>
    <b>🏰 Castle</b><span>${costHTML(COST.castle)} · turns a house into a castle</span>
    <b>🎁 Surprise</b><span>${costHTML(COST.card)}</span></div>
  <h3>🎁 Surprise cards</h3><p>The pile has ${Object.values(IB.CARD_COUNTS).reduce((t, x) => t + x, 0)} cards, shuffled fresh every game. More than half are Rangers, so you’ll get lots of those!</p><p>${Object.entries(CARDS).map(([k, c]) => `${c.emoji} <b>${c.name}</b> ×${IB.CARD_COUNTS[k]}: ${c.text}`).join('<br>')}</p>
  <h3>🔄 Trade</h3><p>Trade 4 of the same card to the bank for 1 you want. Houses on a harbor ⛵ trade cheaper: 3:1, or 2:1 for that card. You can also trade with the other players.</p>
  <h3>🦝 The raccoon</h3><p>Roll a 7 and the raccoon wakes up! Anyone with more than 7 cards gives half back. Then move the raccoon to a tile: it stops that tile giving cards, and you take a card from someone who lives there.</p>
  <h3>⭐ Bonus points</h3><p>🛤️ <b>Longest Road</b> (5 or more in a row): +2 ⭐. 🛡️ <b>Biggest Ranger Team</b> (3 or more Rangers played): +2 ⭐.</p>
  <h3>🌈 Little Builders</h3><p>An easier, quicker game for younger kids: one die, four kinds of card, a small island, and nobody loses cards. Pick it on the start screen, or in the waiting room online.</p>
  <h3>🌐 Online</h3><p>One person taps 🏠 Start a room and shares the code. Everyone else taps 🔑 Join on their own device. The host can add computers, pick a time for each turn, and take out someone who is stuck with 👥.</p>
  <div class="row"><button class="btn" data-a="close">👍 Got it</button></div></div>`;
}

/* ════════════ input ════════════ */
async function act(a, v) {
  if (a === 'learn') { startPractice(v === 'kids'); return; }
  if (practice && !practiceAllows(a, v)) return;
  const n = +v;
  switch (a) {
    // the game
    case 'roll':
      if (practice) {   // 🎓 a roll that pays you, and enough for a road
        const h = S.players[0].hand;
        for (const r of ['wood', 'brick']) if (!h[r]) { h[r]++; S.bank[r]--; }
        doAction({ type: 'roll', dice: pDice() }); return;
      }
      doAction({ type: 'roll' }); return;
    case 'skipRoads': if (canAct() && S.phase === 'roads') { ui = 'unbuilt'; render(); } return;
    // the "not built yet" box: build it, go back, or finish without it
    case 'ubBuild': ui = null; if (pick) confirmPick(); else render(); return;
    case 'ubLeave': { const free = S?.phase === 'roads'; ui = null; mode = null; pick = null; doAction({ type: free ? 'skipRoads' : 'end' }); return; }
    case 'ok': confirmPick(); return;
    case 'unpick': pick = null; render(); return;
    case 'mode': mode = mode === v ? null : v; pick = null; render(); return;
    case 'buy': mode = null; pick = null; doAction({ type: 'buyCard' }); return;
    case 'end':
      if (pick || mode) { ui = 'unbuilt'; render(); return; }   // something was started but not built: ask first
      doAction({ type: 'end' }); return;
    case 'trade': mode = null; pick = null; Object.assign(T, { bg: null, give: zero(), get: zero(), asking: null }); ui = 'trade'; render(); return;
    case 'card': T.card = v; T.picks = []; ui = 'card'; render(); return;
    case 'pp': T.picks.push(v); render(); return;
    case 'ppClear': T.picks = []; render(); return;
    case 'gp': T.picks = [v]; render(); return;
    case 'playCard': {
      ui = null;
      const x = { type: 'play', card: T.card };
      if (T.card === 'plenty') { x.res = T.picks[0]; x.res2 = T.picks[1]; }
      if (T.card === 'grab') x.res = T.picks[0];
      doAction(x); return;
    }
    case 'dc': T.discard[v]++; render(); return;
    case 'du': T.discard[v]--; render(); return;
    case 'discardOk': { const cards = { ...T.discard }; T.discard = zero(); doAction({ type: 'discard', p: me(), cards }); return; }
    case 'steal': doAction({ type: 'steal', target: n }); return;
    case 'bg': T.bg = T.bg === v ? null : v; render(); return;
    case 'bget': { const g = T.bg; T.bg = null; if (doAction({ type: 'bank', give: g, get: v })) toast(`🏦 Traded for ${RES_EMOJI[v]}!`); return; }
    case 'tg': case 'tw': (a === 'tg' ? T.give : T.get)[v]++; if (S.offer) doAction({ type: 'cancelOffer' }); else render(); return;
    case 'tClear': T.give = zero(); T.get = zero(); if (S.offer) doAction({ type: 'cancelOffer' }); else render(); return;
    case 'ask': doAction({ type: 'offer', give: T.give, get: T.get }); return;
    case 'askHuman': T.asking = n; render(); return;
    case 'askYes': case 'askNo': { const k = T.asking; T.asking = null; doAction({ type: 'answer', seat: k, yes: a === 'askYes' }); return; }
    case 'answer': doAction({ type: 'answer', yes: v === '1' }); return;
    case 'deal': if (doAction({ type: 'trade', to: n })) { toast(`🤝 Traded with ${nm(n)}!`); T.give = zero(); T.get = zero(); } return;
    case 'uncover': viewer = n; ui = null; render(); return;
    case 'showOver': overSeen = null; render(); return;
    case 'seeIsland': overSeen = S.id; render(); return;
    case 'again': {
      const players = S.players.map((p) => ({ name: p.name, kind: p.kind, level: p.level, userId: p.userId || null }));
      startGame(players, gameOpts({ ...S, map: S.mapPick })); return;
    }
    // menus
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'close': ui = ui === 'help' && uiBack && uiBack !== 'help' ? uiBack : null; uiBack = null; T.asking = null; if (!S && !NET.lobby && !ui) ui = 'menu'; pump(); return;
    case 'go':
      if (v === 'menu' && online() && ui !== 'online') { ui = 'confirmLeave'; render(); return; }
      ui = v; NET.msg = ''; render(); return;
    case 'continue': if (!S) { S = savedGame(); seenSeq = S?.seq ?? null; } ui = null; viewer = null; pump(); return;
    case 'newgame': if (OPTS.kids !== (v === 'kids')) { OPTS.kids = v === 'kids'; OPTS.target = 0; } Object.assign(OPTS, gameOpts(OPTS)); saveOpts(); ui = savedGame() || (S && !online() && S.phase !== 'over') ? 'confirmNew' : 'setup'; render(); return;
    case 'setN': OPTS.n = n; saveOpts(); render(); return;
    case 'kind': {
      const [i, k] = v.split(':'), s = OPTS.seats[i]; s.kind = k;
      if (k === 'bot' && (!s.name || s.name === 'You' || /^Player/.test(s.name))) s.name = BOT_NAMES[i];
      if (k === 'human' && BOT_NAMES.includes(s.name)) s.name = 'Player ' + (Number(i) + 1);
      saveOpts(); render(); return;
    }
    case 'lvl': { const [i, l] = v.split(':'); OPTS.seats[i].level = l; saveOpts(); render(); return; }
    case 'opt': case 'onlineOpt': {
      const [k, x] = v.split(':');
      const o = a === 'opt' ? OPTS : NET.opts;
      if (a === 'onlineOpt' && NET.mode !== 'host') return;
      o[k] = k === 'friendly' || k === 'wild' || k === 'kids' ? x === '1' : k === 'map' ? (IB.MAPS[x] ? x : 'classic') : +x;
      if (k === 'kids') o.target = 0;
      Object.assign(o, gameOpts(o));   // each game has its own points to win
      if (a === 'opt') { saveOpts(); render(); } else { Object.assign(OPTS, gameOpts(NET.opts)); saveOpts(); pump(); }
      return;
    }
    case 'start': {
      const seats = OPTS.seats.slice(0, OPTS.n);
      let gave = false;
      const players = seats.map((s, i) => {
        const p = { name: (s.name || '').trim().slice(0, 14) || (s.kind === 'bot' ? BOT_NAMES[i] : 'Player ' + (i + 1)), kind: s.kind, level: s.level, userId: null };
        if (s.kind === 'human' && !gave && account.user) { p.userId = account.user.id; gave = true; }
        return p;
      });
      startGame(players, gameOpts(OPTS)); return;
    }
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Island Builders', text: `Join my Island Builders game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'startOnline': if (NET.mode === 'host') startOnline(); return;
    case 'lobbyAgain': if (NET.mode === 'host') backToLobby(); return;
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.turnTime = n; OPTS.turnTime = n; saveOpts(); pump(); return;
    case 'botAdd': {
      if (NET.mode !== 'host' || NET.lobby.length >= MAX) return;
      const used = NET.lobby.map((x) => x.name);
      NET.lobby.push(lobbySeat({ bot: true, name: BOT_NAMES.find((b) => !used.includes(b)) || 'Robot', level: 'easy' }));
      pump(); return;
    }
    case 'botLvl': { if (NET.mode !== 'host') return; const [i, l] = v.split(':'); if (NET.lobby[i]?.bot) NET.lobby[i].level = l; pump(); return; }
    case 'botDel': if (NET.mode === 'host' && NET.lobby[n]?.bot) { removeLobby(n); pump(); } return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${esc(account.user?.name)}! 👋`); flushPending(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; render(); return;
  }
}
function startGame(players, o) {
  clearTimeout(botTimer);
  players.forEach((p, i) => { p.color = IB.COLORS[i]; });
  S = IB.newGame({ players, ...gameOpts(o) });
  Object.assign(S, { id: newId(), startedAt: Date.now(), seq: 0, ev: null, offer: null });
  seenSeq = 0; resetLocal(); ui = null; overSeen = null;
  pump();
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  if (f.startsWith('seat')) { OPTS.seats[f.slice(4)].name = e.target.value; saveOpts(); return; }
  form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  ui = online() ? 'confirmLeave' : S ? (ui === 'gameMenu' ? null : 'gameMenu') : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());

/* ════════════ drawing everything ════════════ */
let modalShown = false;
function layout() {
  const port = innerWidth < innerHeight * 1.05 || innerWidth < 760;
  $('main').classList.toggle('port', port);
}
function render() {
  if (practice) coach.show(practiceTip()); else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  // (players who left and were taken over by the computer still count as people: they started the game)
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('island-builders', S.id, lengthGuess(S.target, S.players.length, S.players.filter((p) => p.kind === 'human' || p.sub).length, S.turnTime || 0, S.kids), S.startedAt, { skip: !!S.resumed });
  // a spot picked earlier is forgotten once the turn is over (time ran out, say)
  if ((pick || mode) && !canAct()) { pick = null; mode = null; }
  layout();
  const k = currentModal();
  modalShown = !!k;
  if (S) {
    effects();
    boardSVG();
    $('side').innerHTML = sideHTML();
    const st = $('status'); st.innerHTML = statusText(); st.classList.toggle('mine', canAct());
  } else { $('board').innerHTML = ''; $('side').innerHTML = ''; $('status').innerHTML = statusText(); }
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  flash = null;
  const ov = $('overlay'), m = $('modal');
  if (k) {
    const h = modalHTML(k);
    if (m.dataset.html !== h) {
      const f = document.activeElement?.dataset?.f, pos = document.activeElement?.selectionStart;
      m.innerHTML = h; m.dataset.html = h;
      if (f) { const el = m.querySelector(`[data-f="${f}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* */ } } }
    }
    ov.classList.add('show');
    ov.classList.toggle('solid', ['menu', 'cover', 'setup', 'online', 'lobby', 'stats'].includes(k) || (k === 'confirmNew' && !S));
  } else { ov.classList.remove('show'); m.dataset.html = ''; m.innerHTML = ''; }   // (emptied, so a hidden waiting room doesn't hide the 👀 pill)
  renderMedia();
  renderHostTools();
}
addEventListener('resize', () => render());
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin a room from a link, or show the start screen.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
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
  S = savedGame(); seenSeq = S ? S.seq ?? null : null;
  if (S && S.seq == null) Object.assign(S, { id: S.id || newId(), startedAt: S.startedAt || Date.now(), seq: 0, ev: null, offer: null });
  ui = 'menu';
  pump();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__ib = { get S() { return S; }, set S(v) { S = v; }, pump, NET, act, applyAction };
