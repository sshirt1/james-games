// ♠️♥️ Spades and Hearts: screens, controls, the practice hand, online play and stats.
// The page says which game it is (window.TRICK = 'spades' or 'hearts'); the rules and computer players are in
// engine.js (window.TK). Offline: you against 3 computers. Online: 2–4 people, each on their own device, and
// computers take the empty seats; the host's browser runs the game (PeerJS, like Yaniv).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';
import { usageGame } from '../pinochle/js/usage.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, TURN_TIME_TEXT, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
import '../pinochle/js/coach.js';

const E = window.TK;
const G = window.TRICK;
const SPADES = G === 'spades';
const TITLE = SPADES ? 'Spades' : 'Hearts';
const EMOJI = SPADES ? '♠️' : '♥️';
const LABEL = `${EMOJI} ${TITLE}`;
const KEY = `${G}.v1`, ONLINE_KEY = `${G}.online.v1`, SETUP_KEY = `${G}.setup`;
const DONE_KEY = `${G}.reported`, PENDING_KEY = `${G}.pendingReports`;
const NAME_KEY = `${G}.name`, TOKEN_KEY = `${G}.token`, SPEED_KEY = `${G}.speed`;
const $ = (id) => document.getElementById(id);
const BOTS = [{ name: 'Bolt', av: '🤖' }, { name: 'Pixel', av: '👾' }, { name: 'Gizmo', av: '🦊' }];
const PEOPLE_AV = ['🙂', '😎', '🤠', '🥳'];
const LEVELS = ['easy', 'medium', 'hard'];
const LEVEL_TXT = { easy: '🟢 Easy', medium: '🔵 Medium', hard: '🔴 Hard' };
const DELAYS = { slow: 1500, fast: 600 }, HOLD_MS = 1800;
let speed = localStorage.getItem(SPEED_KEY) === 'fast' ? 'fast' : 'slow';

let S = null;            // the game (on a joined device: the host's copy, with other hands hidden)
let sel = [];            // card(s) I've picked up
let hintMove = null;
let timer = 0;
// Screen on top of the table: 'menu' | 'offline' | 'online' | 'stats' | 'help' | 'scores' | 'last'
// | 'lesson' | 'confirmNew' | 'confirmLeave' | 'paused' | null
let ui = null, uiBack = 'menu';
let statsView = null;
let lessonPage = 0;
let holdN = 0, holdUntil = 0, holdTimer = 0; // the finished trick stays on the table for a moment

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const setup = Object.assign({ name: '', levels: ['medium', 'medium', 'medium'], opts: {} }, loadJSON(SETUP_KEY) || {});
setup.opts = E.cleanOpts(G, setup.opts);
const saveSetup = () => { try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* */ } };
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// Online state. mode: 'offline', 'host' or 'client'. partner (Spades): the join token of the host's partner, or 'bot'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, opts: { ...setup.opts }, partner: null, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const inProgress = () => { const g = S && !S.tutorial && !online() ? S : loadJSON(KEY); return !!g && g.v === 1 && g.phase !== 'over'; };
const isBot = (p) => p.ai && !p.sub;

/* ───────── 😀 quick reactions and 🔁 play again ───────── */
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
  phase: () => (watching() || !online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !!p.host, bot: isBot(p), gone: !!p.away }))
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
    return hostGame(null, { code, opts: { ...(S?.opts || NET.opts) }, turnTime: S?.turnTime ?? NET.turnTime });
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
  playing: () => !!S && !S.tutorial && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !((p.ai && !p.sub) || p.sub) })).filter((p) => p.seat !== NET.seat),
  clocks: [],
  ready: (st, k) => { st.players.forEach((p, i) => { p.host = i === k; }); Object.assign(st.players[k], { token: myToken, ai: false, sub: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
  left: (k) => kick(k),
});

/* ───────── host tools, so nobody gets stuck ───────── */
NET.turnTime = okTurnTime(setup.turnTime) ? setup.turnTime : TURN_DEFAULT;
let moves = 0, turnUntil = 0;
const waitingOn = () => (!S ? [] : S.phase === 'pass' ? [0, 1, 2, 3].filter((k) => !S.players[k].pass) : S.phase === 'bid' || S.phase === 'play' ? [S.cur] : []);
const turnClock = new TurnClock({
  key: () => (NET.mode === 'host' && S && S.turnTime && waitingOn().some((k) => !S.players[k].ai) ? (S.phase === 'pass' ? `${S.id}|pass|${S.round}` : `${S.id}|${S.cur}|${moves}`) : ''),
  seconds: () => S?.turnTime || 0,
  onTimeUp: turnTimeUp,
});
function turnTimeUp() {
  if (NET.mode !== 'host' || !S || holding()) return;
  for (const k of waitingOn()) {
    const p = S.players[k];
    if (p.ai) continue;
    const err = E.apply(S, k, E.choose(S, k, 'medium'));
    if (err) console.warn('timed-out move failed', err); else S.log.push(`⏱️ Time’s up! The computer played for ${p.name}.`);
  }
  moves++; pump();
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
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && !isBot(p)).map(([p, k]) => ({
      seat: k, name: p.name, avatar: avatarHTML(p.userId, p.av || '🙂'),
      status: p.sub ? '🤖 the computer plays for them until they come back' : p.away ? '💤 away' : waitingOn().includes(k) ? '👉 their turn' : '🙂 here',
      canKick: !p.sub,
      actions: p.away && !p.ai ? [{ id: 'takeover', label: '🤖 Computer plays' }] : [],
    }));
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
}
function takeSeat(p) { Object.assign(p, { ai: true, sub: true, level: 'medium' }); }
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
  const p = S.players[k]; if (!p || isBot(p)) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  takeSeat(p);
  S.log.push(`🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const who = waitingOn().filter((k) => !S.players[k].ai);
  const on = online() && S && turnUntil && who.length;
  tools.clock(on ? turnUntil : 0, on ? (who.includes(mySeat()) ? 'Your turn' : who.length === 1 ? S.players[who[0]].name : 'Passing') : '');
}

function save() {
  try {
    if (!S || S.tutorial) return;
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
function mySeat() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  return 0;
}
// Do I have something to do right now?
const myTurn = () => {
  const me = mySeat();
  if (!S || me == null || watching() || S.players[me].ai) return false;
  return S.phase === 'pass' ? !S.players[me].pass : (S.phase === 'bid' || S.phase === 'play') && S.cur === me;
};
const isHolding = () => Date.now() < holdUntil;
// A trick just ended: keep it on the table a moment before the next move.
function noteTrick() {
  const n = S?.lastTrick?.n || 0;
  if (n && n !== holdN) {
    holdUntil = Date.now() + HOLD_MS;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(render, HOLD_MS + 30);
  }
  holdN = n;
}
function seen() { holdN = S?.lastTrick?.n || 0; holdUntil = 0; }

/* ───────── running the game ───────── */
function pump() {
  clearTimeout(timer);
  if (S && NET.mode !== 'client' && S.phase === 'pass' && !holding()) {
    for (let k = 0; k < 4; k++) if (S.phase === 'pass' && S.players[k].ai && !S.players[k].pass) E.apply(S, k, E.choose(S, k, S.players[k].level));
  }
  if (S) noteTrick();
  if (NET.mode === 'host' && S) { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
  if (S && (S.phase === 'bid' || S.phase === 'play') && NET.mode !== 'client' && S.players[S.cur].ai && !holding()) {
    const wait = Math.max(DELAYS[speed], holdUntil - Date.now() + 250);
    timer = setTimeout(() => {
      if (!S || (S.phase !== 'bid' && S.phase !== 'play') || !S.players[S.cur].ai) return;
      const err = E.apply(S, S.cur, E.choose(S, S.cur, S.players[S.cur].level));
      if (err) console.warn('computer move failed', err);
      moves++; pump();
    }, wait);
  }
  save();
  broadcast();
  render();
  maybeReport();
}
function applyAction(seat, a) {
  if (!S) return 'No game.';
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  if (a?.t === 'next' && NET.mode === 'host' && seat !== mySeat()) return 'The host starts the next round.';
  const err = E.apply(S, seat, a);
  if (!err) { moves++; pump(); }
  return err;
}
function doAction(a) {
  hintMove = null;
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); return; }
  const err = applyAction(mySeat(), a);
  if (err) toast(err);
}

/* ───────── ⏸️ finish later (online) ───────── */
const pauseVoters = () => [0, 1, 2, 3].filter((k) => !S.players[k].ai && !S.players[k].away);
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
  const people = S.players.map((p) => ({ userId: isBot(p) ? null : p.userId, name: p.name }));
  try {
    await savePaused({ game: G, label: LABEL, state, players: people, summary: `Round ${S.round}: ${scoreLine()}` });
    if (S.resumeId) donePaused(S.resumeId);
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.ai && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
const scoreLine = () => (SPADES ? [0, 1].map((t) => `${S.players[t].name} & ${S.players[t + 2].name} ${S.teams[t].score}`).join(' · ')
  : S.players.map((p) => `${p.name} ${p.score}`).join(' · '));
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
  st.resumeId = id; st.resumed = true;
  delete st.pause;
  hostGame(st);
}
const awayPerson = (p) => !isBot(p) && p.away;
function holding() { return backup.holding() || (NET.mode !== 'offline' && !!S?.resumeId && !S.goNow && S.players.some(awayPerson)); }
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  if (!S.players.some(awayPerson)) { donePaused(S.resumeId); delete S.resumeId; delete S.goNow; }
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }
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
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < 4, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = S.online.hostSeat ?? 0;
      S.players.forEach((p, k) => {
        p.cam = false; p.mic = false;
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else if (!isBot(p)) Object.assign(p, { away: true, peerId: null });
      });
      seen();
    } else {
      S = null; NET.seat = 0; NET.opts = E.cleanOpts(G, takeOver?.opts || setup.opts); NET.partner = null;
      if (takeOver && okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; sel = []; setURL({ host: code });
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
    if (i < 0) {
      if (L.length >= 4) return { error: 'This room is full (4 players).' };
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    return { seat: i };
  }
  let k = S.players.findIndex((p) => token && p.token === token && !p.host);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && !p.host);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  const p = S.players[k];
  Object.assign(p, { name, userId, token, peerId: conn.peer, away: false, cam: false, mic: false });
  if (p.sub) { p.ai = false; p.sub = false; p.level = null; }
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
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    if (NET.seat > seat) NET.seat--;
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  S.log.push(`${p.name} left. The game waits for them to come back.`);
  pump();
}
// Who sits where: a list of 4 lobby entries (null = computer). The host is seat 0; in Spades seat 2 is their partner.
function seating(L) {
  const host = L.find((x) => x.host), others = L.filter((x) => x !== host);
  const seats = [host, null, null, null];
  if (SPADES) {
    let mate = NET.partner === 'bot' ? null : others.find((x) => x.token === NET.partner) || others[0] || null;
    if (!mate && others.length === 3) mate = others[1];
    seats[2] = mate;
    const rest = others.filter((x) => x !== mate);
    seats[1] = rest[0] || null; seats[3] = rest[1] || null;
  } else {
    const order = others.length === 1 ? [2] : others.length === 2 ? [1, 2] : [1, 2, 3];
    others.forEach((x, i) => { seats[order[i]] = x; });
  }
  return seats;
}
function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  const seats = seating(L);
  let b = 0;
  const cfg = seats.map((x) => (x ? { name: x.name, userId: x.userId } : { name: BOTS[b].name, ai: true, level: setup.levels[b++] }));
  S = E.newGame(G, cfg, NET.opts);
  let bot = 0;
  S.players.forEach((p, k) => {
    const x = seats[k];
    if (x) Object.assign(p, { token: x.token, peerId: x.peerId, host: x.host, away: false, cam: x.cam, mic: x.mic, av: PEOPLE_AV[k] });
    else Object.assign(p, { av: BOTS[bot++].av, away: false });
  });
  // connections now point at their new seats
  for (const [c] of NET.net.conns) {
    const k = S.players.findIndex((p) => p.peerId === c.peer);
    if (k >= 0) NET.net.conns.set(c, k); else NET.net.conns.delete(c);
  }
  S.online = { code: NET.code, hostSeat: 0 };
  S.turnTime = NET.turnTime; turnClock.reset();
  NET.seat = 0; NET.lobby = null; sel = []; hintMove = null; lastReport = ''; seen();
  pump();
}
function backToLobby() {
  const mate = SPADES ? S.players[(S.online.hostSeat + 2) % 4] : null;
  NET.partner = mate ? (isBot(mate) ? 'bot' : mate.token) : null;
  const stay = S.players.filter((p) => !isBot(p) && (!p.away || p.host));
  stay.sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0));
  NET.lobby = stay.map((p) => lobbySeat({ name: p.name, host: !!p.host, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }));
  for (const [c] of NET.net.conns) {
    const i = NET.lobby.findIndex((x) => x.peerId === c.peer);
    if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
  }
  NET.seat = 0; NET.opts = { ...S.opts };
  NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}
// What each device gets: everything except other people's cards, passes and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.players.forEach((p, k) => {
    delete p.token;
    if (k === seat) return;
    p.hand = Array(p.hand.length).fill(-1);
    p.pass = p.pass ? true : null; p.got = null;
  });
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, peerId, userId, cam, mic }) => ({ name, host, peerId, userId, cam, mic }));
const tableNames = () => { let b = 0; return seating(NET.lobby).map((x) => (x ? x.name : BOTS[b++].name)); };
const lobbyMsg = (seat) => ({ t: 'lobby', seat, lobby: lobbyView(), table: tableNames(), opts: NET.opts, turnTime: NET.turnTime, code: NET.code });
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code };
  if (NET.lobby) return lobbyMsg(-1);
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) NET.net.broadcast(lobbyMsg);
  NET.watch?.send();
  backup.send();
}

/* ───────── online: joining ───────── */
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
    watchClient(client, { onChange: render, onSeat: () => joinGame(code) });
    await client.connect();
    leaveOnline(true);
    Object.assign(NET, { mode: 'client', code, peer, net: client, msg: '', lost: false, seat: watch ? -1 : 0, watching: watch });
    setupMedia(peer);
    setURL(watch ? { watch: code } : { join: code });
    ui = null; sel = []; S = null;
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
      const wasMine = myTurn(), first = !S || S.id !== msg.S.id;
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      if (ui === 'menu' || ui === 'online') ui = null;
      S = msg.S;
      if (first) { seen(); lastReport = ''; }
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      noteTrick();
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      sel = sel.filter((c) => S.players[NET.seat]?.hand.includes(c));
      if (!myTurn()) hintMove = null;
      render();
      if (!wasMine && myTurn()) ding();
      maybeReport();
      break;
    }
    case 'lobby':
      if (ui === 'menu' || ui === 'online') ui = null;
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.table = msg.table; NET.opts = E.cleanOpts(G, msg.opts); NET.turnTime = msg.turnTime ?? 0; S = null; render(); break;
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
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; releasePaused(S.resumeId, st); }
  }
  setURL({});
  restoreLocal();
  ui = 'menu';
  pump();
}
// Back to this device's own unfinished game (if there is one).
function restoreLocal() {
  const saved = loadJSON(KEY);
  S = saved && saved.v === 1 && saved.phase !== 'over' ? saved : null;
  sel = []; hintMove = null; seen();
}

/* ───────── online: camera and microphone ───────── */
let mediaWant = null;
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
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
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
const vids = new Map();
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = S ? mySeat() : NET.seat;
  for (const x of people) {
    const mine = x.k === me;
    const stream = mine ? (m.cam ? m.local : null) : (x.cam && x.peerId ? m.remote.get(x.peerId) : null);
    // the picture goes where that player's face is on show: the pop-up on top first, then the table
    const spot = stream && stream.getVideoTracks().length ? (document.querySelector(`#overlay.show [data-vid="${x.k}"]`) || document.querySelector(`[data-vid="${x.k}"]`)) : null;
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
const PEER_PARAMS = ['peerHost', 'peerPort', 'peerPath', 'peerSecure'];
function setURL(params) {
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  for (const k of [...PEER_PARAMS, 'sbUrl', 'sbKey']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
function shareLink() {
  const u = new URL(location.href); u.search = '';
  u.searchParams.set('join', NET.code);
  for (const k of PEER_PARAMS) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  return u.toString();
}

/* ───────── sounds ───────── */
let actx = null;
function beep(freq, len, when = 0) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + len + 0.05);
  } catch (e) { /* no sound */ }
}
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* */ } });
function ding() { beep(880, 0.15); beep(1320, 0.2, 0.12); }

/* ───────── stats ───────── */
let lastReport = '';
function maybeReport() {
  if (!S || S.tutorial || S.phase !== 'over' || !S.id || !account.user || !sb || watching()) return;
  const me = mySeat(); if (me == null) return;
  if (NET.mode === 'offline' && !S.players[me].userId) { S.players[me].userId = account.user.id; save(); }
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const pl = E.places(S);
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', rounds: S.round, startedAt: S.startedAt, opts: S.opts,
    players: S.players.map((p, k) => ({
      userId: isBot(p) ? null : p.userId || null, name: p.name, isBot: isBot(p), level: isBot(p) ? p.level : null, score: p.score, place: pl[k],
      tricks: p.stats.tricks, made: p.stats.made, nils: p.stats.nils, nilTries: p.stats.nilTries, moons: p.stats.moons, queens: p.stats.queens, clean: p.stats.clean,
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return `Stats aren’t switched on yet. (One-time setup: run ${G}/supabase/${G}.sql in the Supabase project.)`;
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 4|Unknown player|Nobody/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc(`${G}_report_game`, { g }); lastReport = 'sent'; } catch (e) {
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
    try { await rpc(`${G}_report_game`, { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc(`${G}_stats`, { p: userId }) : null, rpc(`${G}_leaderboard`)]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const stat = (value, label) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
const bestOf = (s) => (SPADES ? s.bestScore : s.lowScore) ?? '—';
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
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when it ends and someone wins.</p>';
    else {
      h += '<div class="statgrid">'
        + stat(`${s.wins} / ${s.games}`, `🏆 games won (${pct(s.winPct)})`)
        + stat(bestOf(s), SPADES ? '🌟 best game score' : '🌟 best game (fewest points)')
        + (SPADES ? stat(s.made, '🤝 bids made') + stat(`${s.nils} / ${s.nilTries}`, '0️⃣ nils made') + stat(s.tricks, '🃏 tricks taken')
          : stat(s.moons, '🌙 moons shot') + stat(s.clean, '✨ rounds with no points') + stat(s.queens, '👑 times you got the Q♠'))
        + stat(`${s.peopleWins} / ${s.peopleGames}`, '👥 wins with real people')
        + '</div>';
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td class="tbl">${r.table.map((p) => `${p.bot ? '🤖' : '🙂'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += `<h4>You and your friends</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Best game</th></tr>`
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${bestOf(p)}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row"><button class="btn gray" data-a="medals">🏅 Medals</button>${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ───────── drawing the table ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
function cardHTML(c, cls = '', attrs = '') {
  if (c < 0) return `<div class="card ${cls}"></div>`;
  const r = E.RANKS[E.rank(c)], s = E.SUITS[E.suit(c)];
  return `<div class="card ${E.red(c) ? 'red' : 'black'} ${cls}" ${attrs}><div class="tl">${r}<small>${s}</small></div><div class="pip">${s}</div></div>`;
}
const pAv = (p, k) => avatarHTML(isBot(p) ? null : p.userId, p.av || (p.ai ? '🤖' : PEOPLE_AV[k % 4]));
const who = (k) => (k === mySeat() && !watching() ? 'You' : esc(S.players[k].name));
// The seat at the bottom of my screen (a watcher sits with player 1).
const viewSeat = () => (watching() ? 0 : mySeat() ?? 0);
const spotOf = (k) => ['b', 'l', 't', 'r'][(k - viewSeat() + 4) % 4];
function bidText(p) {
  if (SPADES) return p.bid == null ? (S.phase === 'bid' ? 'bidding…' : '') : `${p.bid === 0 ? 'Nil' : `Bid ${p.bid}`} · took ${p.taken}`;
  if (S.phase === 'pass') return p.pass ? '✅ passed' : 'choosing…';
  return `${p.points} this round`;
}
function teamsHTML() {
  if (!SPADES) return '';
  const mine = E.team(viewSeat());
  return `<div class="teams">${[mine, 1 - mine].map((t) => `<span class="team">${t === mine && !watching() ? 'Us' : esc(S.players[t].name) + ' &amp; ' + esc(S.players[t + 2].name)} <b>${S.teams[t].score}</b>${S.opts.bags ? ` · 👜 ${S.teams[t].bags}` : ''}</span>`).join('')}</div>`;
}
const PASS_TXT = { left: '⬅️ Pass left', right: '➡️ Pass right', across: '⬆️ Pass across' };

function sizeHand(n) {
  const narrow = innerWidth <= 900;
  const w = $('table').clientWidth - (narrow ? 14 : 28);
  let cw = Math.min(narrow ? 58 : 92, Math.max(44, Math.floor(innerHeight * 0.11)));
  let rows = 1;
  if ((w - cw) / Math.max(1, n - 1) < 40 && n > 7) { rows = 2; cw = Math.min(62, Math.max(46, Math.floor((w - 6 * 4) / 7))); }
  const per = Math.ceil(n / rows);
  const step = Math.min(cw + 5, Math.floor((w - cw) / Math.max(1, per - 1)));
  document.documentElement.style.setProperty('--cw', cw + 'px');
  $('hand').style.setProperty('--ov', (step - cw) + 'px');
  return { rows, per };
}

// The four cards in the middle shrink when camera pictures take up room, so they never cover my hand.
function fitTrick() {
  const mid = $('mid'), box = mid.firstElementChild;
  mid.style.removeProperty('--cw');
  if (!box) return;
  const base = parseFloat(getComputedStyle(mid).getPropertyValue('--cw')) || 80;
  const fit = Math.floor((mid.clientHeight + 14) / 4.25);
  if (fit < base) mid.style.setProperty('--cw', Math.max(30, fit) + 'px');
}
function render() {
  renderMain(); renderMedia(); renderHostTools(); fitTrick();
  if (ui === 'lesson' || S?.tutorial) coach.show(lessonTip()); else coach.close();
  if (!watching() && !S?.tutorial) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start');
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength(G, S.id, lengthGuess(S.opts, S.players.filter((p) => !isBot(p)).length, S.turnTime), S.startedAt, { skip: !!S.resumed });
}
function renderMain() {
  renderHeader();
  if (!S) {
    for (const id of ['seat-left', 'seat-top', 'seat-right', 'mid', 'msg', 'hand', 'bar', 'coach']) $(id).innerHTML = '';
    $('coach').hidden = true;
    if (!ui && !NET.lobby && !online()) ui = 'menu';
    renderModal(); return;
  }
  const W = watching(), me = viewSeat(), P = S.players[me], mine = myTurn(), holdNow = isHolding();
  wantAvatars(S.players.map((p) => p.userId));
  const active = (k) => !holdNow && waitingOn().includes(k);
  const hand = sortedHand(P.hand);
  const lay = sizeHand(Math.max(1, hand.length));
  const spots = { l: 'left', t: 'top', r: 'right' };
  for (let k = 0; k < 4; k++) {
    if (k === me) continue;
    const p = S.players[k];
    const mate = SPADES && E.team(k) === E.team(me);
    $('seat-' + spots[spotOf(k)]).innerHTML = `<div class="opp ${active(k) ? 'cur' : ''}">
      <div class="av" data-vid="${k}">${pAv(p, k)}</div>
      <div class="nm">${mate ? '🤝 ' : ''}${esc(p.name)}${isBot(p) ? ` <span class="lv">${LEVEL_TXT[p.level].split(' ')[1]}</span>` : ''}${p.sub ? ' <span class="away">🤖</span>' : p.away ? ' <span class="away">away</span>' : ''}${online() ? mediaTags(p) : ''}</div>
      ${SPADES ? '' : `<div class="sc">${p.score} pts</div>`}
      <div class="info">${bidText(p)}</div>
      <div class="cnt">${p.hand.length} cards</div></div>`;
  }
  // the middle: the four cards of this trick (or the one just won)
  const show = holdNow && S.lastTrick ? S.lastTrick.plays : S.trick;
  const winner = holdNow && S.lastTrick ? S.lastTrick.winner : null;
  const slot = (spot) => {
    const pl = show.find((x) => spotOf(x.seat) === spot);
    return `<div class="slot ${spot} ${pl && pl.seat === winner ? 'won' : ''}">${pl ? cardHTML(pl.card) : ''}</div>`;
  };
  const centre = winner != null ? `${who(winner)}<small>${winner === mySeat() ? 'take' : 'takes'} it</small>`
    : S.phase === 'pass' ? `${PASS_TXT[E.passDir(S)].split(' ')[0]}<small>passing</small>`
      : S.broken ? `<small>${SPADES ? '♠️ are open' : '💔 hearts are open'}</small>` : '';
  $('mid').innerHTML = `<div><div class="trick">${slot('t')}${slot('l')}<div class="center">${centre}</div>${slot('r')}${slot('b')}</div></div>`;
  // my hand
  const can = mine && S.phase === 'play' && !holdNow ? E.legal(S, mySeat()) : [];
  const sug = suggestion();
  const sugCards = sug?.t === 'pass' ? sug.cards : sug?.t === 'play' ? [sug.card] : [];
  const cards = W ? P.hand.map(() => '<div class="card" style="background:#c92a2a;border:2px solid #fff"></div>') : hand.map((c) => cardHTML(c,
    `${sel.includes(c) ? 'sel' : ''} ${sugCards.includes(c) && !sel.includes(c) ? 'hint' : ''} ${mine && S.phase === 'play' && !holdNow && !can.includes(c) ? 'off' : ''} ${P.got?.includes(c) && S.trickNo === 0 ? 'got' : ''}`,
    `data-a="card" data-v="${c}"`));
  $('hand').innerHTML = Array.from({ length: lay.rows }, (_, i) => `<div class="hrow">${cards.slice(i * lay.per, (i + 1) * lay.per).join('')}</div>`).join('');
  // message
  let msg = '';
  const cur = S.players[S.cur];
  if (S.phase === 'over') msg = `🏆 ${winnerText()}`;
  else if (S.phase === 'roundEnd') msg = 'Round over!';
  else if (holdNow) msg = '';
  else if (S.phase === 'pass') msg = mine ? `${PASS_TXT[E.passDir(S)]}: tap 3 cards you don’t want.` : '⏳ Waiting for everyone to pass…';
  else if (mine) msg = S.phase === 'bid' ? (S.opts.whiz ? '🧙 Whiz: bid your spades, or Nil.' : '🤔 How many tricks will you take?') : sel.length ? '👆 Tap it again (or ▶️ Play).' : can.length === 1 && can[0] === E.TWO_CLUBS ? '👉 You start: play the 2♣.' : '👉 Your turn!';
  else if (cur?.away && !cur.ai) msg = `💤 ${esc(cur.name)} left. Waiting for them to come back…`;
  else if (cur) msg = `⏳ ${esc(cur.name)} is ${cur.ai ? 'thinking' : S.phase === 'bid' ? 'bidding' : 'playing'}…`;
  $('msg').innerHTML = msg;
  // the practice hand's coach
  $('coach').hidden = true;   // (the practice hand's tips are in the coach box: lessonTip)
  // buttons
  let btns = '';
  if (!W && mine && S.phase === 'bid') {
    // Whiz: just two buttons, Nil or your number of spades
    const nums = S.opts.whiz ? [E.whizBid(S, mySeat())].filter(Boolean) : Array.from({ length: 13 }, (_, i) => i + 1);
    btns = `<div class="bids">${S.opts.nil ? `<button class="bid nil ${sug?.n === 0 ? 'sug' : ''}" data-a="bid" data-v="0">Nil</button>` : ''}${nums.map((n) => `<button class="bid ${sug?.n === n ? 'sug' : ''}" data-a="bid" data-v="${n}">${n}</button>`).join('')}</div>`;
  }
  const passBtn = mine && S.phase === 'pass' ? `<button class="btn go" data-a="doPass" ${sel.length === 3 ? '' : 'disabled'}>${PASS_TXT[E.passDir(S)]} (${sel.length}/3)</button>` : '';
  const playBtn = mine && S.phase === 'play' && sel.length ? '<button class="btn go" data-a="doPlay">▶️ Play</button>' : '';
  const hintBtn = mine && !S.tutorial ? '<button class="btn" data-a="hint">💡 Hint</button>' : '';
  const awayCur = NET.mode === 'host' && (S.phase === 'play' || S.phase === 'bid') && cur?.away && !cur.ai;
  $('bar').innerHTML = `${teamsHTML()}
    <div class="mebox ${active(me) ? 'cur' : ''}"><span class="meav" data-vid="${me}">${pAv(P, me)}</span><span>${esc(P.name)}${online() ? mediaTags(P) : ''}${bidText(P) ? ` <small>· ${bidText(P)}</small>` : ''}</span>${SPADES ? '' : `<span class="sc">${P.score} pts</span>`}</div>
    ${W ? '<div class="mebox">👀 Watching</div>' : ''}${btns}${passBtn}${playBtn}${hintBtn}
    ${awayCur ? `<button class="btn gray small" data-a="takeover" data-v="${S.cur}">🤖 Computer plays for ${esc(cur.name)}</button>` : ''}`;
  renderModal();
}
// Suits together, clubs ♣ ♦ ♠ ♥, low to high.
const sortedHand = (h) => h.slice().sort((a, b) => a - b);
function suggestion() {
  if (!myTurn()) return null;
  if (S.tutorial) return E.choose(S, mySeat(), 'medium');
  return hintMove;
}
function renderHeader() {
  let st = '';
  if (S) st = S.tutorial ? '🎓 Practice hand' : `Round ${S.round}<span class="long"> · ${SPADES ? 'first team to' : 'ends at'} ${S.opts.end}</span>`;
  else if (NET.lobby) st = 'Waiting for players…';
  $('status').innerHTML = st;
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('scoreBtn').style.display = S && !S.tutorial ? '' : 'none';
  $('lastBtn').style.display = S?.lastTrick ? '' : 'none';
  $('speedBtn').style.display = online() ? 'none' : '';
  $('speedBtn').textContent = speed === 'slow' ? '🐢' : '🐇';
  $('speedBtn').setAttribute('aria-label', speed === 'slow' ? 'Computers play slowly. Tap to speed up.' : 'Computers play fast. Tap to slow down.');
}
const winnerText = () => {
  const w = S.winners;
  if (SPADES) return !watching() && w.includes(mySeat()) ? 'Your team wins!' : `${w.map((k) => esc(S.players[k].name)).join(' & ')} win!`;
  return !watching() && w[0] === mySeat() ? 'You win!' : `${esc(S.players[w[0]].name)} wins!`;
};

/* ───────── pop-ups ───────── */
function renderModal() {
  let h = '', wide = false;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
  else if (S && holding()) h = waitHTML(S.players.filter((p) => !isBot(p)).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (NET.lost && online()) {
    h = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn go" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  } else if (ui === 'menu') h = menuHTML();
  else if (ui === 'offline') h = offlineHTML();
  else if (ui === 'online') h = onlineHTML();
  else if (ui === 'stats') { h = statsHTML(); wide = true; }
  else if (ui === 'help') { h = helpHTML(); wide = true; }
  else if (ui === 'lesson') h = lessonHTML();
  else if (ui === 'scores' && S) { h = scoresHTML(); wide = true; }
  else if (ui === 'last' && S?.lastTrick) h = lastHTML();
  else if (ui === 'confirmNew') h = '<h2>Start a new game?</h2><p>Your game in progress will be lost.</p><div class="row"><button class="btn gray" data-a="go" data-v="offline">↩️ No</button><button class="btn go" data-a="startNow">✅ Yes, new game</button></div>';
  else if (ui === 'confirmLeave') h = `${gameNameTag(LABEL)}<h2>Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : 'You can come back with the same room code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn go" data-a="leave">🚪 Leave</button></div>`;
  else if (NET.lobby && !S) h = lobbyHTML();
  else if (S && (S.phase === 'roundEnd' || S.phase === 'over') && !isHolding()) { h = resultHTML(); wide = true; }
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
function lastHTML() {
  const t = S.lastTrick;
  return `<h2>👀 Last trick</h2><div class="row">${t.plays.map((x) => `<div>${cardHTML(x.card)}<p style="margin:4px 0;font-weight:${x.seat === t.winner ? 900 : 400}">${who(x.seat)}${x.seat === t.winner ? ' 🏅' : ''}</p></div>`).join('')}</div>
    <div class="row"><button class="btn go" data-a="close">👍 OK</button></div>`;
}
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
function roundTable() {
  const r = S.result, me = mySeat();
  if (SPADES) {
    const rows = [0, 1].map((t) => {
      const x = r.teams[t], tags = [];
      for (const n of x.nils) tags.push(`<span class="tag ${n.ok ? 'h' : 'a'}">${esc(S.players[n.seat].name)}: nil ${n.ok ? 'made +100' : 'broken −100'}</span>`);
      if (x.bid) tags.push(`<span class="tag ${x.made ? '' : 'a'}">${x.made ? '✅ made it' : '❌ set'}</span>`);
      if (x.bagPenalty) tags.push(`<span class="tag a">👜 10 bags ${x.bagPenalty}</span>`);
      return `<tr class="${S.winners?.includes(t) ? 'win' : ''}"><td>${[t, t + 2].map((k) => `${pAv(S.players[k], k)} ${esc(S.players[k].name)}`).join('<br>')}<br>${tags.join('')}</td>
        <td>${x.bid}</td><td>${r.taken[t] + r.taken[t + 2]}</td><td>${signed(x.add)}</td><td><b style="font-size:22px">${x.after}</b></td></tr>`;
    }).join('');
    return `<table class="res"><tr><th>Team</th><th>Bid</th><th>Took</th><th>Points</th><th>Total</th></tr>${rows}</table>`;
  }
  const rows = S.players.map((p, k) => `<tr class="${S.winners?.includes(k) ? 'win' : ''}"><td>${pAv(p, k)} ${esc(p.name)}${k === me ? ' <span class="you">you</span>' : ''}${r.moon === k ? ' <span class="tag y">🌙 shot the moon</span>' : ''}</td>
    <td>${signed(r.add[k])}</td><td><b style="font-size:22px">${r.after[k]}</b></td></tr>`).join('');
  return `<table class="res"><tr><th>Player</th><th>This round</th><th>Total</th></tr>${rows}</table>`;
}
function resultHTML() {
  const r = S.result;
  let banner = S.phase === 'over' ? `🏆 ${winnerText()}` : 'Round over';
  if (!SPADES && r.moon != null) banner = `🌙 ${who(r.moon)} shot the moon!${S.phase === 'over' ? `<br>🏆 ${winnerText()}` : ''}`;
  if (S.tutorial) {
    return `<div class="banner">🎓 You did it!</div>${roundTable()}
      <p>That was one round. A real game keeps going until ${SPADES ? `a team reaches <b>${S.opts.end}</b>` : `someone reaches <b>${S.opts.end}</b>, and the <b>fewest</b> points wins`}.</p>
`;
  }
  let btns;
  if (S.phase === 'over') {
    btns = NET.mode === 'client' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>'
      : NET.mode === 'host' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
        : '<div class="row"><button class="btn gray" data-a="go" data-v="menu">☰ Menu</button><button class="btn go" data-a="again">🔁 Play again</button></div>';
    if (!watching()) btns = friendButton(S.players.filter((p) => !isBot(p))) + btns;
  } else btns = NET.mode !== 'client' ? '<div class="row"><button class="btn go" data-a="next">▶️ Next round</button></div>' : '<p class="soft">⏳ Waiting for the host to start the next round…</p>';
  // faces on the pop-up so cameras stay on show between rounds
  const faces = online() ? `<div class="row">${S.players.map((p, k) => (isBot(p) ? '' : `<span class="meav" data-vid="${k}">${pAv(p, k)}</span>`)).join('')}</div>` : '';
  return `<div class="banner">${banner}</div>${roundTable()}${faces}${S.phase === 'over' ? reportNote() : ''}${btns}`;
}
function scoresHTML() {
  const cols = SPADES ? [0, 1].map((t) => `${esc(S.players[t].name)} &amp; ${esc(S.players[t + 2].name)}`) : S.players.map((p, k) => `${pAv(p, k)} ${esc(p.name)}`);
  const rows = S.history.map((r) => `<tr><td>${r.round}</td>${SPADES ? r.teams.map((x) => `<td>${x.after} <small class="soft">(${signed(x.add)})</small></td>`).join('') : r.after.map((a, k) => `<td>${a}${r.moon === k ? ' 🌙' : ''}</td>`).join('')}</tr>`).join('');
  return `<h2>📋 Scores</h2><table class="res"><tr><th>Round</th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>${rows || `<tr><td colspan="5" class="soft">No rounds finished yet.</td></tr>`}</table>
    <p class="soft">${SPADES ? `First team to ${S.opts.end} wins. A team that drops to −200 loses.` : `The game ends when someone reaches ${S.opts.end}. Fewest points wins.`}</p>
    <div class="row"><button class="btn go" data-a="close">👍 OK</button></div>`;
}

function menuHTML() {
  return `<div class="setup menu"><h2 class="title">${EMOJI} ${TITLE}</h2><p class="soft">${SPADES ? 'Team up, bid your tricks, and take exactly what you said.' : 'Dodge the hearts and that sneaky Queen of Spades.'}</p>
    ${accountHTML()}
    ${inProgress() ? '<button class="big go" data-a="continue">▶️ Continue your game</button>' : ''}
    <div class="menugrid">
      <button class="big" data-a="go" data-v="offline">🤖 Play the computer<small>${SPADES ? 'You and a robot partner' : '3 computer players'}</small></button>
      <button class="big" data-a="go" data-v="online">🌐 Play online<small>2 to 4 people, with mic and camera</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="lesson" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>Play a practice hand with a coach</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Yours and your friends’' : 'Sign in to keep yours'}</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div></div>`;
}
const OPT_DEFS = SPADES ? {
  end: ['🏁 Play to', 'The first team to reach this many points wins. A bigger number means a longer game.'],
  nil: ['0️⃣ Nil bids', 'Lets you bid Nil: you promise to take NO tricks. Worth +100 if you do it, −100 if you take even one.'],
  whiz: ['🧙 Whiz mode', 'When On, you can only bid the number of spades in your hand, or Nil. No spades means you bid Nil. Nil bids are always allowed in Whiz.'],
  bags: ['👜 Bag penalty', 'Each extra trick over your team’s bid is a “bag”. When this is On, every 10 bags cost your team 100 points.'],
} : {
  end: ['🏁 Game ends at', 'The game ends when someone reaches this many points. The player with the FEWEST points wins.'],
  pass: ['🔁 Passing cards', 'Before each round you give 3 cards away: left, then right, then across, then nobody, and around again.'],
  jack: ['♦️ Jack of Diamonds', 'When On, whoever takes the Jack of Diamonds gets 10 points taken OFF their score.'],
};
function rulesHTML(opts, editable, action) {
  if (!editable) {
    return settingsList(Object.entries(OPT_DEFS).map(([k, [label, text]]) => ({ label, value: k === 'end' ? String(opts[k]) : opts[k] ? 'On' : 'Off', text })), '📏 Rules');
  }
  return '<h4>📏 Rules</h4>' + Object.entries(OPT_DEFS).map(([k, [label, text]]) => `<div class="opt"><span class="ol">${tip(label, text)}</span>${
    (k === 'end' ? E.CHOICES[G].end.map((v) => [v, v]) : [[1, 'On'], [0, 'Off']]).map(([v, t]) => `<button class="chip ${Number(opts[k]) === v ? 'on' : ''}" data-a="${action}" data-v="${k}:${v}">${t}</button>`).join('')}</div>`).join('');
}
function levelsHTML(n) {
  return `<div class="bots">${setup.levels.slice(0, n).map((lv, i) => `<div class="botc"><div class="av">${BOTS[i].av}</div><b>${BOTS[i].name}${SPADES && n === 3 && i === 1 ? ' 🤝' : ''}</b>
    <button class="lvl ${lv}" data-a="botLevel" data-v="${i}">${LEVEL_TXT[lv]}</button></div>`).join('')}</div>`;
}
function offlineHTML() {
  return `<div class="setup"><h2>🤖 Play the computer</h2>
    <div class="prow"><span class="lab2">Your name</span><input data-f="soloName" value="${esc(setup.name || myName())}" maxlength="14" placeholder="Name"></div>
    ${levelsHTML(3)}
    <p class="soft" style="font-size:14px">${SPADES ? '🤝 is your partner. ' : ''}Tap a level to change it.</p>
    ${rulesHTML(setup.opts, true, 'soloOpt')}
    ${account.user ? `<p class="soft" style="font-size:15px">📊 This game will count in ${esc(account.user.name)}’s stats.</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button>
      <button class="btn go" data-a="start">▶️ ${inProgress() ? 'Start a new game' : 'Start!'}</button></div></div>`;
}
function onlineHTML() {
  return `<div class="setup"><h2>🌐 Play online</h2>
    <p>2 to 4 people, each on their own device. Computers fill any empty seats.</p>
    ${account.user ? `<div class="acct">${avatarHTML(account.user.id, '🙂')} Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    <p style="margin-top:18px">…or join someone’s room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:15px">👀 Watch: see the game without playing.</p>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN as the other games.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
function lengthGuess(o, people, turnTime) {
  const turnSec = turnTime ? Math.min(7, turnTime / 8) : 7;
  const rounds = SPADES ? Math.max(3, o.end / 62) : Math.max(3, o.end / 10);
  const roundMin = (13 * people * turnSec + 13 * (4 - people) * 1.5 + 13 * 1.8 + 30) / 60;
  return {
    minutes: rounds * roundMin, players: people,
    key: `end=${o.end}|turn=${turnTime || 0}`,
    how: `About ${Math.round(rounds)} rounds of about ${Math.max(1, Math.round(roundMin))} min each with ${people} people. A bigger “${SPADES ? 'Play to' : 'Game ends at'}” number means more rounds.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host';
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="prow lob"><span class="meav" data-vid="${i}">${avatarHTML(x.userId, PEOPLE_AV[i % 4])}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  const t = (host ? tableNames() : NET.table) || [];
  let teams = '';
  if (SPADES && t.length === 4) {
    teams = `<div class="teams" style="margin-top:8px"><span class="team">🤝 ${esc(t[0])} &amp; ${esc(t[2])}</span><span class="team">🤝 ${esc(t[1])} &amp; ${esc(t[3])}</span></div>`;
    if (host && L.length >= 2) {
      const mate = seating(L)[2];
      teams += `<div class="opt" style="justify-content:center"><span>${tip('🤝 Your partner', 'Pick who is on your team. Your partner sits across from you.')}</span>${L.filter((x) => !x.host).map((x) => `<button class="chip ${mate === x ? 'on' : ''}" data-a="partner" data-v="${esc(x.token)}">${esc(x.name)}</button>`).join('')}${L.length < 4 ? `<button class="chip ${mate ? '' : 'on'}" data-a="partner" data-v="bot">🤖 Computer</button>` : ''}</div>`;
    }
  }
  const tt = (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
  const turn = !host ? settingsList([{ label: '⏱️ Time for each turn', value: tt, text: TURN_TIME_TEXT }], '')
    : `<div class="opt"><span class="ol">${tip('⏱️ Time for each turn', TURN_TIME_TEXT)}</span>${TURN_TIMES.map(([v, x]) => `<button class="chip ${NET.turnTime === v ? 'on' : ''}" data-a="turnTime" data-v="${v}">${x}</button>`).join('')}</div>`;
  return `<div class="setup">${gameNameTag(LABEL)}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → ${TITLE} → 🌐 Play online</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${rows}</div>${media}
    ${watchLobbyHTML()}
    ${teams}
    ${L.length < 4 ? `<p class="soft">🤖 ${4 - L.length === 1 ? 'A computer takes the empty seat' : 'Computers take the empty seats'}. Room for ${4 - L.length} more.</p>` : '<p class="soft">The room is full.</p>'}
    ${host && L.length < 4 ? levelsHTML(4 - L.length) : ''}
    ${timeEstimate(G, lengthGuess(NET.opts, Math.max(2, L.length), NET.turnTime))}
    ${turn}
    ${host ? `<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">You need at least 2 people.</p>' : ''}`
      : '<p class="soft">⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>'}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${rulesHTML(NET.opts, host, 'onlineOpt')}</div>`;
}

function helpHTML() {
  const c = (r, s) => E.card(r, E[s]);
  const ex = (cards, after = '') => `<div class="ex">${cards.map((x) => cardHTML(x)).join('')}${after}</div>`;
  const o = S ? S.opts : NET.lobby ? NET.opts : setup.opts;
  const basics = `<h3>🃏 A “trick”</h3>
    <p>Each person plays <b>one card</b>, going around the table. That group of 4 cards is a trick.</p>
    <p><b>Follow suit:</b> if you have a card of the suit that was played first, you must play one. If you don’t, you can play anything.</p>
    <p>Cards from low to high: 2, 3, 4 … 10, J, Q, K, <b>A</b>.</p>`;
  const tail = `<div class="row"><button class="btn gray" data-a="lesson">🎓 Practice hand</button><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
  if (SPADES) {
    return `<div class="help"><h2 style="text-align:center">❓ How to play Spades</h2>
      <h3>🎯 The goal</h3><p>You and your partner (sitting across from you) guess how many tricks you’ll take, then try to take them. First team to <b>${o.end}</b> points wins.</p>
      ${basics}
      <h3>♠️ Spades are trump</h3><p>A spade beats every card of the other suits:</p>${ex([c('A', 'HEARTS'), c(2, 'SPADES')], '<span class="arrow">👉 the 2♠ wins</span>')}
      <p>You can’t <b>start</b> a trick with a spade until someone has used one on another suit (or spades are all you have).</p>
      <h3>🤔 Bidding</h3><p>Look at your cards and say how many tricks you think you’ll take. Aces, kings and spades are good for tricks. Your bid and your partner’s are added together.</p>
      <p>🧙 <b>Whiz mode</b> (a setting): you can only bid the number of spades you hold, or Nil.</p>
      <h3>⭐ Points</h3>
      <p>✅ Make your team’s bid: <b>10 points for each trick you bid</b>, plus 1 for each extra trick (a “bag” 👜).</p>
      <p>❌ Miss it: <b>lose</b> 10 points for each trick you bid.</p>
      <p>👜 Every 10 bags costs 100 points (if that rule is on), so don’t take too many extras.</p>
      <p>0️⃣ <b>Nil</b>: bid that you’ll take no tricks at all. +100 if you do it, −100 if you take one.</p>
      <h3>💡 Tips</h3><p>If your partner is already winning the trick, throw a low card. If your partner bid Nil, try to win tricks so they don’t have to.</p>${tail}`;
  }
  return `<div class="help"><h2 style="text-align:center">❓ How to play Hearts</h2>
    <h3>🎯 The goal</h3><p>Take as <b>few points</b> as you can. Everyone plays for themselves. When someone reaches <b>${o.end}</b>, the player with the fewest points wins.</p>
    ${basics}
    <h3>💔 What gives you points</h3><p>Whoever plays the highest card of the first suit takes the trick, and any points in it.</p>
    <p>Each heart = 1 point:</p>${ex([c(2, 'HEARTS'), c(9, 'HEARTS'), c('A', 'HEARTS')])}
    <p>The Queen of Spades = <b>13 points</b>:</p>${ex([c('Q', 'SPADES')])}
    ${o.jack ? `<p>The Jack of Diamonds = <b>−10 points</b> (good!):</p>${ex([c('J', 'DIAMONDS')])}` : ''}
    <h3>🔁 Passing</h3><p>${o.pass ? 'Before a round, give away 3 cards you don’t want: to the left, then the right, then across, then a round with no passing.' : 'Passing is turned off in this game.'}</p>
    <h3>👉 Rules to know</h3><p>Whoever has the <b>2♣</b> starts. No hearts or Q♠ on the first trick.</p>
    <p>You can’t <b>start</b> a trick with a heart until one has been played (hearts are “broken”).</p>
    <h3>🌙 Shoot the moon</h3><p>If you take <b>all</b> the hearts <b>and</b> the Q♠ in one round, you get 0 and everyone else gets 26!</p>
    <h3>💡 Tips</h3><p>Pass away high cards, especially A♠, K♠ and Q♠ if you don’t have many spades. When you can’t follow suit, that’s your chance to dump the Q♠ or a big heart.</p>${tail}`;
}

/* ───────── 🎓 the practice hand ───────── */
// A fixed deal, so the lesson always goes the same way. You bid and lead first in Spades.
const LESSON = { seed: window.TRICK_SEED, dealer: 3 };
function seeded(a) { return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; }
function lessonPages() {
  return SPADES ? [
    ['Welcome to Spades!', '<p>You sit at the bottom. <b>Pixel</b>, across the table, is your <b>partner</b> 🤝. Bolt and Gizmo are the other team.</p><p>Each person gets <b>13 cards</b>, so there are 13 tricks to win.</p>'],
    ['Tricks and trump', '<p>Everyone plays one card. You must <b>follow suit</b> if you can. The highest card of that suit wins…</p><p>…unless someone plays a <b>♠️ spade</b>. Spades beat everything else!</p>'],
    ['Bidding', '<p>First, each player says how many tricks they expect to take. Count your <b>aces</b>, your <b>kings</b> and your <b>extra spades</b>.</p><p>Your coach will glow the number or card to try. Ready?</p>'],
  ] : [
    ['Welcome to Hearts!', '<p>Here everyone plays for themselves, and points are <b>bad</b>. You want as few as you can.</p><p>Each ♥️ heart is 1 point. The <b>Q♠</b> is 13 points!</p>'],
    ['Tricks', '<p>Everyone plays one card. You must <b>follow suit</b> if you can. The highest card of the first suit takes the trick, with all its points.</p>'],
    ['Passing', '<p>First you give away 3 cards to the player on your left.</p><p>Your coach will glow the cards to try. Ready?</p>'],
  ];
}
function lessonHTML() { return ''; }   // the intro pages are in the coach box (lessonTip)
// 🎓 The practice hand's tips go in the shared coach box (pinochle/js/coach.js), with a 👆 ring on the card or bid to try.
const coach = new window.JGCoach({ name: LABEL, avoid: '#hand', onExit: () => act('endLesson') });
let lessonDone = false;   // "I've got it": skip the rest of the hand
const lessonFinal = () => ({ title: '🎉 You can play ' + TITLE + '!', where: 'top',
  body: SPADES ? '<p>A real game keeps going, round after round, until a team reaches the target score.</p><p>Make your bid: every trick short costs your team!</p>'
    : '<p>A real game keeps going until someone reaches the end score, and the <b>fewest</b> points wins.</p><p>Watch out for ♥️ hearts and the <b>Q♠</b>!</p>',
  buttons: [['▶️ Play for real', () => act('endLesson', 'offline')], ['🔁 Practice again', () => act('lesson')]] });
function lessonTip() {
  if (ui === 'lesson') {
    const pages = lessonPages(), [title, body] = pages[lessonPage];
    return { title: '🎓 ' + title, body, step: `${lessonPage + 1}/${pages.length}`, next: () => act('lessonNext'), back: lessonPage ? () => { lessonPage--; render(); } : null };
  }
  if (lessonDone || S.phase === 'roundEnd' || S.phase === 'over') return lessonFinal();
  const holdNow = isHolding(), me = mySeat();
  const gotIt = S.trickNo >= 3 ? [['🏁 I’ve got it', () => { lessonDone = true; clearTimeout(timer); render(); }]] : null;
  if (holdNow && S.lastTrick) {
    const w = S.lastTrick.winner;
    return { title: `🏆 ${w === me ? 'You take' : esc(S.players[w].name) + ' takes'} the trick`,
      body: SPADES ? `<p>${E.team(w) === E.team(me) ? 'That trick counts for your team! 🤝' : 'That one goes to the other team.'}</p>` : `<p>${w === me ? 'Any ♥️ or Q♠ in it count against you.' : 'Whoever takes ♥️ hearts or the Q♠ gets their points.'}</p>`, buttons: gotIt };
  }
  if (!myTurn()) {
    const cur = S.players[S.cur];
    return { title: '👀 Watch', body: S.phase === 'pass' ? '<p>Everyone is passing cards…</p>' : `<p>${esc(cur?.name || '')} is ${S.phase === 'bid' ? 'bidding' : 'playing'}…</p>`, buttons: gotIt };
  }
  const sug = suggestion(); if (!sug) return { title: '…', body: '' };
  const card = (c) => `#hand [data-a="card"][data-v="${c}"]`;
  if (sug.t === 'bid') return { title: '🤔 Your bid', point: `[data-a="bid"][data-v="${sug.n}"]`, body: `<p>${coachText(sug)}</p>` };
  if (sug.t === 'pass') {
    const left = sug.cards.find((c) => !sel.includes(c));
    return { title: '🔁 Pass 3 cards', point: left != null ? card(left) : '[data-a="doPass"]', body: `<p>${left != null ? coachText(sug) : 'Now tap the green <b>Pass</b> button.'}</p>` };
  }
  const picked = sel[0] === sug.card;
  return { title: S.trick.length ? '🃏 Your turn' : '🃏 You start', point: picked ? '[data-a="doPlay"]' : card(sug.card), body: `<p>${picked ? 'Tap ▶️ <b>Play</b> (or tap the card again).' : coachText(sug)}</p>`, buttons: gotIt };
}

function startLesson() {
  S = E.newGame(G, [{ name: myName() || 'You' }, ...BOTS.map((b) => ({ name: b.name, ai: true, level: 'medium' }))], E.DEFAULTS[G], { rand: seeded(LESSON.seed), dealer: LESSON.dealer });
  S.tutorial = true;
  S.players.forEach((p, k) => { p.av = k ? BOTS[k - 1].av : '🙂'; });
  sel = []; hintMove = null; ui = null; lessonDone = false; seen(); pump();
}
const nm = (c) => `<span class="${E.red(c) ? 'red' : ''}">${E.name(c)}</span>`;
function coachText(sug) {
  const me = mySeat(), p = S.players[me];
  if (!sug) return '';
  if (sug.t === 'pass') return `Give away your 3 riskiest cards: <b>${sug.cards.map(nm).join(', ')}</b>. High cards win tricks, and winning tricks gets you points. Tap them, then tap Pass.`;
  if (sug.t === 'bid') {
    const aces = p.hand.filter((c) => E.rank(c) === 12).length, sp = p.hand.filter((c) => E.suit(c) === E.SPADES).length;
    return `You have <b>${aces}</b> ace${aces === 1 ? '' : 's'} and <b>${sp}</b> spades. A good bid is <b>${sug.n === 0 ? 'Nil' : sug.n}</b>. Tap it!`;
  }
  const c = sug.card, can = E.legal(S, me);
  if (!SPADES && c === E.TWO_CLUBS && S.trickNo === 0 && !S.trick.length) return 'The <b>2♣</b> always starts. Tap it twice to play it.';
  if (!S.trick.length) {
    if (SPADES && E.rank(c) === 12) return `You’re starting. Lead your <b>${nm(c)}</b>: an ace almost always wins the trick.`;
    return `You’re starting. <b>${nm(c)}</b> is a sensible card to lead. Tap it twice.`;
  }
  const led = E.suit(S.trick[0].card), follows = E.suit(c) === led;
  const wins = E.winnerIndex(G, [...S.trick, { seat: me, card: c }]) === S.trick.length;
  const best = S.trick[E.winnerIndex(G, S.trick)].seat;
  const must = follows ? `You have ${E.SUITS[led]}, so you must follow suit. ` : `You have no ${E.SUITS[led]}, so you can play anything. `;
  if (can.length === 1) return `${must}<b>${nm(c)}</b> is your only choice.`;
  if (SPADES) {
    if (wins) return `${must}<b>${nm(c)}</b> can win this trick, which helps your team make its bid.`;
    if (best === (me + 2) % 4) return `${must}Your partner is winning, so save your good cards: play <b>${nm(c)}</b>.`;
    return `${must}Play <b>${nm(c)}</b> and keep your winners for later.`;
  }
  if (c === E.QUEEN) return `${must}Dump the <b>${nm(c)}</b> now! Whoever wins this trick gets its 13 points.`;
  if (!follows) return `${must}Throw away a dangerous card: <b>${nm(c)}</b>.`;
  if (!wins) return `${must}Play <b>${nm(c)}</b>: it’s your highest card that still <b>won’t</b> win the trick.`;
  return `${must}You’ll take this one, so use <b>${nm(c)}</b>.`;
}
function lessonAllows(a) {
  const sug = E.choose(S, mySeat(), 'medium');
  if (a.t === 'play' && a.card !== sug.card) return `Try the glowing card: ${E.name(sug.card)}.`;
  if (a.t === 'bid' && a.n !== sug.n) return `For practice, bid ${sug.n === 0 ? 'Nil' : sug.n}.`;
  if (a.t === 'pass' && !sug.cards.every((c) => a.cards.includes(c))) return `For practice, pass ${sug.cards.map(E.name).join(', ')}.`;
  return '';
}
function move(a) {
  if (!S || !myTurn() || isHolding()) return;
  if (S.tutorial) { const no = lessonAllows(a); if (no) { toast(no); return; } }
  sel = [];
  doAction(a);
  render();
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'card': {
      if (!S || watching()) return;
      if (S.phase === 'pass') {
        if (!myTurn()) return;
        sel = sel.includes(n) ? sel.filter((x) => x !== n) : sel.length < 3 ? [...sel, n] : [...sel.slice(1), n];
        hintMove = null; render(); return;
      }
      if (S.phase === 'bid') { toast('Pick your bid first.'); return; }
      if (S.phase !== 'play' || isHolding()) return;
      if (!myTurn()) { toast(`Wait for your turn. ${S.players[S.cur].name} is playing.`); return; }
      if (sel[0] === n) { move({ t: 'play', card: n }); return; }
      if (!E.legal(S, mySeat()).includes(n)) {
        const led = S.trick.length ? E.suit(S.trick[0].card) : null;
        toast(led != null && S.players[mySeat()].hand.some((c) => E.suit(c) === led) ? `Follow suit: play a ${E.SUITS[led]}.` : 'You can’t play that card yet.');
        return;
      }
      sel = [n]; render(); return;
    }
    case 'doPlay': if (sel.length) move({ t: 'play', card: sel[0] }); return;
    case 'doPass': if (sel.length === 3) move({ t: 'pass', cards: sel.slice() }); return;
    case 'bid': move({ t: 'bid', n }); return;
    case 'hint': {
      if (!myTurn()) return;
      hintMove = E.choose(S, mySeat(), 'hard');
      if (hintMove.t === 'bid') toast(`💡 Try bidding ${hintMove.n === 0 ? 'Nil' : hintMove.n}.`);
      sel = hintMove.t === 'pass' ? hintMove.cards.slice() : hintMove.t === 'play' ? [hintMove.card] : [];
      render(); return;
    }
    case 'next': doAction({ t: 'next' }); return;
    case 'again': {
      const cfg = S.players.map((p) => ({ name: p.name, ai: p.ai, level: p.level, userId: p.userId }));
      const avs = S.players.map((p) => p.av);
      S = E.newGame(G, cfg, S.opts); S.players.forEach((p, k) => { p.av = avs[k]; });
      sel = []; hintMove = null; ui = null; lastReport = ''; seen(); pump(); return;
    }
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.turnTime = n; setup.turnTime = n; saveSetup(); pump(); return;
    case 'partner': if (NET.mode === 'host') { NET.partner = v; pump(); } return;
    case 'takeover': {
      if (NET.mode !== 'host' || !S) return;
      const p = S.players[n];
      if (p && p.away && !p.ai) { takeSeat(p); S.log.push(`🤖 A computer plays for ${p.name} until they come back.`); pump(); }
      return;
    }
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ['help', 'scores', 'last'].includes(ui) && ['menu', 'offline', 'online', 'lesson'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v !== 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'continue': if (!S || S.tutorial) restoreLocal(); ui = null; pump(); return;
    case 'lesson':
      if (online()) { toast('Leave the online game first.'); return; }
      lessonPage = 0; clearTimeout(timer); if (S && !S.tutorial) save(); S = null; ui = 'lesson'; render(); return;
    case 'lessonNext': if (lessonPage < lessonPages().length - 1) { lessonPage++; render(); } else startLesson(); return;
    case 'endLesson': clearTimeout(timer); restoreLocal(); ui = v || 'menu'; render(); return;
    case 'medals': try { localStorage.setItem('jamesGames.leaderboardWho', 'medals'); } catch (e) { /* */ } location.href = '../stats/'; return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'botLevel': setup.levels[n] = LEVELS[(LEVELS.indexOf(setup.levels[n]) + 1) % 3]; saveSetup(); render(); return;
    case 'soloOpt': case 'onlineOpt': {
      const [k, x] = v.split(':');
      if (a === 'onlineOpt' && NET.mode !== 'host') return;
      const o = a === 'soloOpt' ? setup.opts : NET.opts;
      o[k] = k === 'end' ? +x : x === '1';
      if (SPADES && o.whiz) o.nil = true; // Whiz needs Nil
      if (a === 'soloOpt') { saveSetup(); render(); } else pump();
      return;
    }
    case 'start': if (inProgress()) { ui = 'confirmNew'; render(); return; } return act('startNow');
    case 'startNow': {
      setup.name = (setup.name || myName() || 'Player').trim().slice(0, 14) || 'Player';
      saveSetup();
      S = E.newGame(G, [{ name: setup.name, userId: account.user?.id || null }, ...setup.levels.map((lv, i) => ({ name: BOTS[i].name, ai: true, level: lv }))], setup.opts);
      S.players.forEach((p, k) => { p.av = k ? BOTS[k - 1].av : '🙂'; });
      ui = null; sel = []; hintMove = null; lastReport = ''; seen(); pump(); return;
    }
    case 'scores': uiBack = ui; ui = 'scores'; render(); return;
    case 'last': uiBack = ui; ui = 'last'; render(); return;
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
        if (navigator.share) await navigator.share({ title: TITLE, text: `Join my ${TITLE} game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'startOnline': startOnline(); return;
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
$('scoreBtn').onclick = () => act('scores');
$('lastBtn').onclick = () => act('last');
$('speedBtn').onclick = () => {
  speed = speed === 'slow' ? 'fast' : 'slow';
  localStorage.setItem(SPEED_KEY, speed);
  toast(speed === 'slow' ? '🐢 Computers play slowly' : '🐇 Computers play fast');
  render();
};
$('menuBtn').onclick = () => {
  if (S?.tutorial || ui === 'lesson') { coach.exit(); return; }
  ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render();
};
onAvatars(() => render());
addEventListener('resize', render);
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin from a link, or resume this device's game.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  ui = 'online'; openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  ui = 'online'; render(); resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  ui = 'online'; form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) {
  ui = 'online'; form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else {
  restoreLocal();
  ui = 'menu';
  pump();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__tk = { get S() { return S; }, set S(v) { S = v; }, pump, NET, act };
