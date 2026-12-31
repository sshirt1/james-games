// Germ Patrol: the screen, online play, chat, camera/mic, host tools and stats. The rules live in engine.js.
// 📱 One device: 2–4 roles on this device, played by one person or passed around a family (no network, no stats).
// Online: 2–4 people, each on their own device. The host's browser runs the game and the others connect
// to it over PeerJS (like Yaniv). Everybody sees everything (all cards are face up), everybody can talk in the
// chat or with mic and camera, but only the player whose turn it is moves the pieces.
// Signing in with an account (the same as Pinochle) is optional: it keeps stats. Guests just type a name.
import * as GP from './engine.js';
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';
import { usageGame, lastWay } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice game with a pretend teammate (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn; they can read the chat but not type in it).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML, watcherCount } from '../pinochle/js/watch.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
const GAME_LABEL = '🦠 Germ Patrol';

const { LANDS, PLACES, ROADS, ROLES, EVENTS } = GP;
const ONLINE_KEY = 'germPatrol.online.v1', SETUP_KEY = 'germPatrol.setup', LOCAL_KEY = 'germPatrol.local.v1';
const DONE_KEY = 'germPatrol.reported', PENDING_KEY = 'germPatrol.pendingReports';
const NAME_KEY = 'germPatrol.name', TOKEN_KEY = 'germPatrol.token';
const MAX_PLAYERS = 4, AWAY_SKIP_MS = 2500, CHAT_KEEP = 80;
const PEOPLE_AV = ['🙂', '😎', '🤠', '🥳'];
const LEVEL_TXT = { easy: '🟢 Easy', medium: '🔵 Medium', hard: '🔴 Hard' };
const QUICK = ['👍', '👎', '🙏 Help!', '📍 Come here!', '🃏 Give me a card?', '💡 Good idea!', '🤔 Hmm…', '🎉 Yay!'];
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }

let S = null;          // the game (the host's copy, or the copy the host sent us)
// Screen on top: 'menu' | 'local' | 'online' | 'stats' | 'help' | 'confirmLeave' | 'confirmEnd' | null
let ui = null, uiBack = 'menu';
let pop = null;        // a game pop-up: { kind: 'place' | 'share' | 'cure' | 'discard' | 'build6' | 'event' | 'trash' | 'role' | 'card', ... }
let pick = null;       // waiting for a tap on the map: { kind: 'heli', pawn } | { kind: 'freeLab' }
let pawnSel = null;    // the Driver can pick whose pawn to move
let chosen = [];       // cards picked in a pop-up
let statsView = null;
let newsShown = -1, newsHideAt = 0, lastPhase = '', lastCur = -1;

const setup = Object.assign({ level: 'easy' }, loadJSON(SETUP_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
for (let k = 0; k < 4; k++) form[`ln${k}`] = localStorage.getItem(`germPatrol.localName${k}`) || '';
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// mode: 'none' (not in a room yet), 'host' or 'client'
const NET = { mode: 'none', seat: 0, code: '', peer: null, net: null, lobby: null, level: GP.LEVELS[setup.level] ? setup.level : 'easy', msg: '', busy: false, lost: false, chat: [] };
const online = () => NET.mode !== 'none';
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const mySeat = () => (S && S.players[NET.seat] ? NET.seat : null);
const myTurn = () => !!S && S.phase === 'act' && S.cur === mySeat();
const myDiscard = () => !!S && S.phase === 'discard' && S.discardSeat === mySeat();
const over = () => !!S && (S.phase === 'won' || S.phase === 'lost');
const landCol = (c) => LANDS[c].color;

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !practice && !local,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
const again = new Rematch({
  phase: () => watching() || practice || local ? '' : (!online() ? '' : S ? (over() ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  // no computer players here; someone who left or was taken out has gone
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !!p.host, bot: false, gone: !!p.away || !!p.out }))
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
    return hostGame(null, { code, level: S?.level ?? NET.level, turnTime: S?.turnTime ?? NET.turnTime });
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
  playing: () => !!S && !practice && !local && !['won', 'lost'].includes(S.phase),
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out })).filter((p) => p.seat !== NET.seat),
  clocks: [],
  ready: (st, k) => { st.players.forEach((p, i) => { p.host = i === k; }); Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
  left: (k) => kick(k),
});
const short = (n) => n.split(' ')[0];

/* ───────── host tools: time limits, skip, more time, take out ───────── */
NET.turnTime = okTurnTime(setup.turnTime) ? setup.turnTime : TURN_DEFAULT;
let moves = 0, turnUntil = 0;
// Who the game is waiting for right now (a seat), or null.
function waitingFor() {
  if (!S) return null;
  if (S.phase === 'act') return S.cur;
  if (S.phase === 'discard') return S.discardSeat;
  return null;
}
const turnClock = new TurnClock({
  key: () => { const k = waitingFor(); return NET.mode === 'host' && k != null && S.turnTime && !S.players[k].away ? `${S.id}|${S.phase}|${k}|${moves}` : ''; },
  seconds: () => S?.turnTime || 0,
  onTimeUp: () => { const k = waitingFor(); if (k != null) { log(`⏱️ Time’s up for ${S.players[k].name}!`); timeUp(k); } },
});
// Time ran out (or the player isn't here): skip the rest of their turn, or throw away cards for them.
function timeUp(k) {
  if (NET.mode !== 'host' || !S) return;
  if (S.phase === 'discard' && S.discardSeat === k) GP.apply(S, k, { t: 'discard', cards: GP.autoDiscard(S, k) });
  else if (S.phase === 'act' && S.cur === k) { log(`⏭️ ${S.players[k].name}’s turn was skipped. Cards were drawn and germs spread.`); GP.skipTurn(S); }
  moves++;
  pump();
}
function log(t) { S?.log.push(t); }
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  note: 'If someone is stuck, skip their turn or give more time. Taking someone out skips their turns until they come back with the code.',
  kickText: () => (S ? 'Their turns are skipped (cards are still drawn and germs still spread) until they come back.' : 'They leave the room.'),
  onKick: kick,
  onAction: (id, seat) => {
    if (id === 'skip') timeUp(seat);
    else if (id === 'more' && turnClock.ends) { turnClock.ends += 60000; S.turnEnds = turnClock.ends; pump(); }
    else if (id === 'back' && S?.players[seat]) { S.players[seat].out = false; log(`👋 ${S.players[seat].name} is back in the game.`); pump(); }
  },
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([, k]) => k !== NET.seat).map(([p, k]) => {
      const waiting = waitingFor() === k && !over();
      const actions = [];
      if (waiting) { actions.push({ id: 'skip', label: S.phase === 'discard' ? '🗑️ Throw away for them' : '⏭️ Skip turn' }); if (turnClock.ends) actions.push({ id: 'more', label: '➕ 1 min' }); }
      if (p.out && !p.away) actions.push({ id: 'back', label: '↩️ Let back in', kind: 'go' });
      return {
        seat: k, name: p.name, avatar: avatarHTML(p.userId, PEOPLE_AV[k % 4]),
        status: p.out ? '🚫 taken out: their turns are skipped' : p.away ? '💤 away: their turns are skipped' : waiting ? '👉 the game is waiting for them' : '🙂 here',
        canKick: !p.out, actions,
      };
    });
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
}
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
  const p = S.players[k]; if (!p) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, out: true, peerId: null, cam: false, mic: false });
  log(`🚫 ${p.name} was taken out. Their turns are skipped until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !practice && !local && !!(S || NET.lobby));
  tools.refresh();
  const k = waitingFor();
  const on = online() && S && k != null && turnUntil && !over();
  tools.clock(on ? turnUntil : 0, on ? (k === mySeat() ? (S.phase === 'discard' ? 'Throw away' : 'Your move') : S.players[k].name) : '');
}
// What the host's choices mean, for the pop-up when someone taps them in the waiting room.
const OPT_HELP = {
  level: `How many 💥 Germ Burst cards are hidden in the deck: Easy has ${GP.LEVELS.easy}, Medium ${GP.LEVELS.medium} and Hard ${GP.LEVELS.hard}. Each Germ Burst puts 3 germs on a new place and makes germs spread faster, so more of them makes the game harder.`,
  turnTime: 'How long the player whose turn it is gets for each action. The clock starts again after every action. When time runs out, the rest of that turn is skipped (cards are drawn and germs spread), or if they had to throw away cards, cards are picked for them. “∞ None” means there is no time limit.',
};
function turnTimeHTML(host) {
  const label = (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
  if (!host) return settingsList([
    { label: '🦠 How hard?', value: `${LEVEL_TXT[NET.level] || ''} (${GP.LEVELS[NET.level] || '?'} 💥)`, text: OPT_HELP.level },
    { label: '⏱️ Time for each action', value: label, text: OPT_HELP.turnTime }]);
  return `<div class="opt"><span class="ol">${tip('🦠 How hard?', OPT_HELP.level)}</span>${Object.keys(GP.LEVELS).map((l) => `<button class="chip ${NET.level === l ? 'on' : ''}" data-a="level" data-v="${l}">${LEVEL_TXT[l]} <small>(${GP.LEVELS[l]} 💥)</small></button>`).join('')}</div>
    <div class="opt"><span class="ol">${tip('⏱️ Time for each action', OPT_HELP.turnTime)}</span>${TURN_TIMES.map(([v, t]) => `<button class="chip ${NET.turnTime === v ? 'on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the rest of that turn is skipped. 👥 lets you skip a turn, add time, or take out someone who’s stuck.</p>`;
}

/* ───────── running the game (host) ───────── */
let awayTimer = 0;
function pump() {
  localSeat();
  if (NET.mode === 'host' && S) {
    checkAllBack();
    S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds;
    // don't wait for people who aren't here (but a resumed ⏸️ game waits for everyone to come back)
    clearTimeout(awayTimer);
    const k = waitingFor();
    if (k != null && S.players[k].away && !holding()) awayTimer = setTimeout(() => { if (waitingFor() === k && S.players[k].away) timeUp(k); }, AWAY_SKIP_MS);
    save();
  }
  broadcast();
  render();
  maybeReport();
}
function save() {
  try {
    if (local && S) { if (over()) localStorage.removeItem(LOCAL_KEY); else localStorage.setItem(LOCAL_KEY, JSON.stringify(S)); return; }
    if (NET.mode === 'host' && S && !practice) localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
function applyAction(seat, a) {
  if (!S) return 'No game.';
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  const err = GP.apply(S, seat, a);
  if (!err) { moves++; pump(); }
  return err;
}
/* ───────── ⏸️ finish later (online) ───────── */
// The people who must say OK: everyone in the room (not computers, and not anyone who's away).
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].away);
let pausedGuests = false, pauseNoSeen = 0;
function pauseAction(seat, ok, leave = false) {
  if (NET.mode !== 'host') return 'Only online games can be paused.';
  if (over()) return 'The game is over.';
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
  const people = S.players.map((p) => ({ userId: p.userId || null, name: p.name }));
  try {
    await savePaused({ game: 'germ-patrol', label: '🦠 Germ Patrol', state, players: people,
      summary: `Turn ${S.turn} · ${S.cured.filter(Boolean).length} of 4 cures` });
    if (S.resumeId) donePaused(S.resumeId);   // it was already a resumed game: the new save takes its place
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.userId) };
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
  S = null; ui = 'paused'; pop = null; pick = null;
  render();
}
let resumedId = null;   // a resumed ⏸️ game's clock includes the time it was paused, so it isn't counted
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
  Object.assign(st.players[k], { token: myToken, out: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id; resumedId = st.id;
  delete st.pause;
  hostGame(st);
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => p.away;
const holding = () => backup.holding() || (online() && !!S?.resumeId && !S.goNow && S.players.some(awayPerson));
// When everyone is back, the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  if (!S.players.some(awayPerson)) {
    donePaused(S.resumeId); delete S.resumeId; delete S.goNow;
    log('👋 Everyone is back. Let’s go!');
  }
}

function doAction(a) {
  pop = null; pick = null; chosen = [];
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); render(); return; }
  const err = applyAction(mySeat(), a);
  if (err) toast(err);
  render();
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, level, turnTime }: the host left, so this device opens the same room again (🔁 rematch.js).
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
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => { pump(); sendChat(); }, onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: () => { pump(); chatToWatchers(); } });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = S.online.hostSeat ?? 0; NET.chat = S.chat || [];
      newsShown = S.newsId;
      S.players.forEach((p, k) => {
        p.cam = false; p.mic = false;
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; NET.seat = 0; NET.chat = [];
      if (takeOver) {
        if (GP.LEVELS[takeOver.level]) NET.level = takeOver.level;
        if (okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
      }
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
  if (!S) { // still in the lobby
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (L.length >= MAX_PLAYERS) return { error: 'This room is full (4 players).' };
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    sysChat(`👋 ${name} joined.`);
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p) => token && p.token === token && !p.host);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && !p.host);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  const p = S.players[k];
  Object.assign(p, { name, userId, token, peerId: conn.peer, away: false, out: false, cam: false, mic: false });
  log(`👋 ${name} is back!`);
  sysChat(`👋 ${name} is back.`);
  return { seat: k };
}
function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'act') { const err = applyAction(seat, msg.a); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
  } else if (msg.t === 'chat') addChat(seat, msg.text);
}
function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    sysChat(`🚪 ${NET.lobby[seat].name} left.`);
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    if (NET.seat > seat) NET.seat--;
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  log(`💤 ${p.name} left. Their turns are skipped until they come back.`);
  sysChat(`💤 ${p.name} lost the connection.`);
  pump();
}
function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join. Germ Patrol needs 2 to 4 people.'); return; }
  S = GP.newGame(L.map((x) => ({ name: x.name, userId: x.userId })), { level: NET.level });
  S.players.forEach((p, k) => { const x = L[k]; Object.assign(p, { token: x.token, peerId: x.peerId, host: x.host, away: false, out: false, cam: x.cam, mic: x.mic }); });
  S.online = { code: NET.code, hostSeat: L.findIndex((x) => x.host) };
  S.turnTime = NET.turnTime; turnClock.reset();
  NET.seat = S.online.hostSeat;
  NET.lobby = null; pop = null; pick = null; lastReport = ''; newsShown = S.newsId;
  sysChat('🦠 The game started! Plan together, and find all 4 cures.');
  pump();
  shout('🦠 GO, GERM PATROL!');
}
function backToLobby() {
  NET.lobby = S.players.filter((p) => !p.away || p.host).map((p) => lobbySeat({ name: p.name, host: !!p.host, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }));
  for (const [c] of NET.net.conns) {
    const i = NET.lobby.findIndex((x) => x.peerId === c.peer);
    if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
  }
  NET.seat = NET.lobby.findIndex((x) => x.host);
  NET.level = S.level; NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; pop = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}
// Everything is face up, so everyone gets the whole game, except the order of the decks and the join tokens.
function viewFor() {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.deck = Array(S.deck.length).fill(-1);
  v.germDeck = Array(S.germDeck.length).fill(-1);
  delete v.seed; delete v.chat;
  v.players.forEach((p) => { delete p.token; });
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, host, peerId, userId, cam, mic }) => ({ name, host, peerId, userId, cam, mic })); }
// 👀 What a watcher gets: the same face-up game every player gets (the decks' order, the seed, the chat and the join
// tokens are already left out), with no seat.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), level: NET.level, turnTime: NET.turnTime, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) { const v = viewFor(); NET.net.broadcast((seat) => ({ t: 'state', seat, S: v, code: NET.code })); }
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, level: NET.level, turnTime: NET.turnTime, code: NET.code })); }
  NET.watch?.send();
  backup.send();
}
// 👀 watchers can read the room's chat (everyone in the room can), but anything they send is ignored by watch.js
function chatToWatchers() {
  const m = { t: 'chat', list: NET.chat };
  NET.watch?.toWatchers(m);
}

/* ───────── chat (the host keeps the list and sends it to everyone) ───────── */
const chatTimes = new Map(); // seat -> recent send times, so nobody floods the chat
function addChat(seat, text) {
  if (NET.mode !== 'host') return;
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  const now = Date.now(), times = (chatTimes.get(seat) || []).filter((t) => now - t < 5000);
  if (times.length >= 5) return;
  times.push(now); chatTimes.set(seat, times);
  const who = S ? S.players[seat] : NET.lobby?.[seat];
  if (!who) return;
  NET.chat.push({ n: who.name, k: seat, u: who.userId || null, text, at: now });
  sendChat();
}
function sysChat(text) { if (NET.mode !== 'host') return; NET.chat.push({ sys: true, text, at: Date.now() }); sendChat(); }
function sendChat() {
  if (NET.chat.length > CHAT_KEEP) NET.chat.splice(0, NET.chat.length - CHAT_KEEP);
  if (S) S.chat = NET.chat;
  save();
  NET.net?.broadcast({ t: 'chat', list: NET.chat });
  chatToWatchers();
  renderChat();
}
function say(text) {
  text = String(text || '').trim();
  if (!text || !online()) return;
  if (NET.mode === 'client') NET.net.send({ t: 'chat', text });
  else addChat(NET.seat, text);
}
let chatSeen = 0;
function renderChat() {
  const box = $('msgs');
  const list = online() && !local ? NET.chat : [];
  const key = list.length ? list.length + ':' + list[list.length - 1].at : local ? 'local' : '0';
  if (box.dataset.key !== key) {
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.dataset.key = key;
    box.innerHTML = list.length ? list.map((m) => (m.sys ? `<div class="m sys">${esc(m.text)}</div>` : `<div class="m"><b>${esc(m.n)}:</b> ${esc(m.text)}</div>`)).join('')
      : `<div class="m sys">${local ? '📱 On one device, talk it over out loud!' : online() ? 'Say hi! Everyone in the room can read this.' : 'Join a room to chat with your team.'}</div>`;
    if (atEnd || list[list.length - 1]?.k === NET.seat) box.scrollTop = box.scrollHeight;
    // new message from someone else: a little toast, in case the chat isn't on screen (phones)
    const fresh = list.slice(chatSeen).filter((m) => !m.sys && m.k !== NET.seat);
    if (chatSeen && fresh.length && innerWidth <= 900) toast(`💬 ${fresh[fresh.length - 1].n}: ${fresh[fresh.length - 1].text}`);
    chatSeen = list.length;
  }
  $('chatIn').disabled = !online() || watching() || !!local;   // 👀 watchers only read the chat
  $('chatIn').placeholder = watching() ? '👀 Read only' : 'Type a message…';
  $('quick').innerHTML = online() && !watching() && !local ? QUICK.map((q) => `<button type="button" data-a="quick" data-v="${esc(q)}">${esc(q)}</button>`).join('') : '';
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
      const fresh = !S || S.id !== msg.S.id;
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      if (fresh) { newsShown = S.newsId; pop = null; pick = null; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      render();
      maybeReport();
      break;
    }
    case 'lobby':
      if (ui === 'menu' || ui === 'online') ui = null;
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.level = msg.level || 'easy'; NET.turnTime = msg.turnTime ?? 0; S = null; pop = null; render(); break;
    case 'chat': NET.chat = Array.isArray(msg.list) ? msg.list : []; renderChat(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}
function leaveOnline(quiet) {
  clearTimeout(awayTimer);
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'none', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, chat: [], watch: null, watching: quiet ? NET.watching : false });
  turnUntil = 0; turnClock.reset(); chatSeen = 0;
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && !over()) { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; pop = null; pick = null;
  ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's media.js, like Yaniv) ───────── */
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
  const me = NET.seat;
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

/* ───────── sounds and big words ───────── */
let actx = null;
function beep(freq, len, when = 0, type = 'triangle') {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.frequency.value = freq; o.type = type;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + len + 0.05);
  } catch (e) { /* no sound */ }
}
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* */ } });
const sounds = {
  turn: () => { beep(880, 0.15); beep(1320, 0.2, 0.12); },
  pop: () => { beep(220, 0.25, 0, 'square'); beep(160, 0.3, 0.1, 'square'); },
  burst: () => { beep(300, 0.2, 0, 'sawtooth'); beep(200, 0.3, 0.15, 'sawtooth'); beep(120, 0.4, 0.3, 'sawtooth'); },
  cure: () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.25, i * 0.12)); },
  win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => beep(f, 0.3, i * 0.14)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => beep(f, 0.35, i * 0.2)); },
};
function shout(text, bad) {
  const el = $('shout');
  el.innerHTML = `<div class="${bad ? 'bad' : ''}">${esc(text)}</div>`;
  el.classList.add('show');
  clearTimeout(shout.t);
  shout.t = setTimeout(() => { el.classList.remove('show'); el.innerHTML = ''; }, 1900);
}
// Things that just happened: sounds, big words and the "what happened" box.
function noticeChanges() {
  if (!S) { lastPhase = ''; return; }
  if (S.newsId !== newsShown) {
    newsShown = S.newsId; newsHideAt = Date.now() + 12000;
    if (S.news.some((n) => n.kind === 'burst')) { sounds.burst(); shout('💥 GERM BURST!', true); } else if (S.news.some((n) => n.kind === 'pop')) { sounds.pop(); shout('💥 POP!', true); }
    $('news').classList.remove('show'); void $('news').offsetWidth;
  }
  const curKey = S.phase + ':' + S.cur + ':' + S.turn;
  if (curKey !== lastPhase) {
    if (S.phase === 'won') { sounds.win(); shout('🎉 WE WON!'); } else if (S.phase === 'lost') { sounds.lose(); shout('😱 Oh no!', true); } else if (myTurn() && lastCur !== S.turn) { sounds.turn(); lastCur = S.turn; if (local && S.players.length > 1) shout(`👉 ${S.players[S.cur].name}`); }
    lastPhase = curKey;
  }
  const cures = S.cured.filter(Boolean).length;
  if (noticeChanges.cures != null && cures > noticeChanges.cures && S.phase !== 'won') { sounds.cure(); shout('💊 CURE FOUND!'); }
  noticeChanges.cures = cures;
}


/* ───────── 📱 one device ─────────
   2 to 4 roles on this device: one person plays them all, or a family passes it around. The host code runs with a
   pretend connection (as in 🎓 practice), and "my" seat is always whoever the game is waiting for. Saved on this
   device after every move (▶️ Keep playing); no stats, no chat, no timer. */
let local = null;   // {} while a one-device game is on
const LOCAL_N = [2, 3, 4];
const localName = (k) => (form[`ln${k}`] || '').trim().slice(0, 16) || (k === 0 && myName()) || `Player ${k + 1}`;
function localSaved() { const x = loadJSON(LOCAL_KEY); return x && x.v === 1 && Array.isArray(x.players) && !['won', 'lost'].includes(x.phase) ? x : null; }
function startLocal(saved) {
  if (online()) return;
  local = {};
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false, chat: [],
    net: { send() {}, broadcast() {}, kick() {}, conns: new Map(), close() {} } });
  if (saved) S = saved;
  else {
    const n = LOCAL_N.includes(+setup.localN) ? +setup.localN : 2;
    S = GP.newGame(Array.from({ length: n }, (_, k) => ({ name: localName(k) })), { level: NET.level });
    S.players.forEach((p, k) => Object.assign(p, { away: false, out: false, host: k === 0 }));
    S.turnTime = 0;
    shout('🦠 GO, GERM PATROL!');
  }
  S.online = { code: '', hostSeat: 0 };
  ui = null; pop = null; pick = null; lastReport = ''; lastCur = -1;
  pump();
}
// Whoever the game waits for is the one tapping now.
function localSeat() { if (!local || !S) return; const k = waitingFor(); if (k != null) NET.seat = k; }
function endLocal(then) {
  local = null;
  Object.assign(NET, { mode: 'none', seat: 0, code: '', net: null, lobby: null, lost: false, chat: [] });
  S = null; pop = null; pick = null; ui = then === 'again' ? 'local' : 'menu';
  render();
}
function localHTML() {
  const n = LOCAL_N.includes(+setup.localN) ? +setup.localN : 2, saved = localSaved();
  return `${gameNameTag(GAME_LABEL)}<h2>📱 Play on one device</h2>
    <p>Play every role yourself, or pass the device around. A bigger screen, like a tablet or a computer, works best.</p>
    ${saved ? `<div class="row"><button class="btn go" data-a="localKeep">▶️ Keep playing<small style="display:block;font-size:14px;font-weight:600">${esc(saved.players.map((p) => p.name).join(', '))} · turn ${saved.turn}</small></button></div>` : ''}
    <div class="opt"><span class="ol">👥 How many roles?</span>${LOCAL_N.map((k) => `<button class="chip ${n === k ? 'on' : ''}" data-a="localN" data-v="${k}">${k}</button>`).join('')}</div>
    ${Array.from({ length: n }, (_, k) => `<div class="prow"><span class="lab2">${PEOPLE_AV[k]} Name</span><input data-f="ln${k}" value="${esc(form[`ln${k}`] || '')}" maxlength="16" placeholder="${esc(k === 0 && myName() ? myName() : `Player ${k + 1}`)}"></div>`).join('')}
    <div class="opt"><span class="ol">🦠 How hard?</span>${Object.keys(GP.LEVELS).map((l) => `<button class="chip ${NET.level === l ? 'on' : ''}" data-a="localLevel" data-v="${l}">${LEVEL_TXT[l]}</button>`).join('')}</div>
    <div class="row"><button class="btn ${saved ? 'gray' : 'go'}" data-a="localStart">${saved ? '🆕 New game' : '▶️ Start'}</button></div>
    ${saved ? '<p class="soft" style="font-size:14px">A new game takes the place of the saved one.</p>' : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
}

/* ───────── 🎓 learn to play ─────────
   A practice game on this device with a pretend teammate, Leo (no network: the host code runs with a fake connection).
   You're the 🧠 Brainiac at the HQ lab with 4 Candy Mountains cards. The coach (pinochle/js/coach.js) walks you through
   one turn (walk, clean, walk back, find a cure), then Leo takes a turn. Only the coached move can be made, and
   nothing is saved, counted or reported. */
let practice = null;   // { intro, timers: [], leo: steps Leo has done }
const coach = new window.JGCoach({ name: GAME_LABEL, avoid: '#bar', onExit: () => endPractice() });
const P_INTRO = [
  { title: '🦠 Welcome to Germ Patrol!', body: '<p>This is a <b>team</b> game: everyone works together against the germs.</p><p>The team wins by finding all <b>4 cures</b>. The germs win if they spread too far.</p>' },
  { title: '🗺️ The map', body: '<p>There are 4 lands, each with its own color of germs. 🏥 is a lab.</p><p>Your turn: <b>4 actions</b> ⚡. Move, clean germs, build a lab, swap a card, or find a cure.</p>' },
  { title: '🧠 You’re the Brainiac', body: '<p>Every player has a special power. You need only <b>4</b> cards of one color to find its cure (others need 5).</p><p>You have 4 <b style="color:#cc5de8">Candy Mountains</b> cards! Your teammate is <b>Leo</b> 🧽.</p>' },
];
function startPractice() {
  if (online()) return;
  practice = { intro: 0, timers: [], leo: 0 };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false, chat: [],
    net: { send() {}, broadcast() {}, kick() {}, conns: new Map(), close() {} } });
  S = GP.newGame([{ name: myName() || 'You' }, { name: 'Leo' }], { level: 'easy', seed: 7, roles: ['brainiac', 'scrubber'] });
  S.players.forEach((p, k) => Object.assign(p, { away: false, out: false, host: k === 0 }));
  S.online = { code: '', hostSeat: 0 };
  // a fixed board: a few germs, the right cards, and safe draws
  S.germs = S.germs.map(() => [0, 0, 0, 0]);
  for (const [pl, col, n] of [[21, 3, 1], [16, 3, 2], [2, 0, 3], [5, 0, 1], [30, 1, 2], [33, 1, 1], [40, 2, 2], [44, 2, 1]]) S.germs[pl][col] = n;
  S.supply = [0, 1, 2, 3].map((c) => GP.GERMS_EACH - S.germs.reduce((a, g) => a + g[c], 0));
  S.hot = [];
  S.players[0].hand = [12, 13, 14, 15, 0];
  S.players[0].at = 21;   // you start next door to the lab
  S.players[1].hand = [26, 40];
  const used = new Set([...S.players[0].hand, ...S.players[1].hand]);
  const deck = S.deck.filter((c) => !used.has(c) && !GP.isBurst(c)), bursts = S.deck.filter(GP.isBurst);
  S.deck = [...bursts, ...deck];
  const safe = [9, 46, 3, 38];   // where the germs spread: places with no germs yet
  S.germDeck = [...S.germDeck.filter((c) => !safe.includes(c)), ...safe];
  S.germDiscard = [];
  S.log = ['🎓 Practice game'];
  ui = null; pop = null; pick = null; newsShown = S.newsId;
  pump();
}
function endPractice(then) {
  if (!practice) return;
  for (const t of practice.timers) clearTimeout(t);
  practice = null; coach.close();
  Object.assign(NET, { mode: 'none', seat: 0, code: '', net: null, lobby: null, lost: false, chat: [] });
  S = null; pop = null; pick = null; ui = 'menu';
  render();
  if (then === 'again') startPractice();
}
// Leo's turn: walk next door to Taffy Town and clean it (the Scrubber cleans every germ of a color at once).
function practiceLeo() {
  if (!practice || !S || S.cur !== 1 || S.phase !== 'act' || practice.leoBusy) return;
  practice.leoBusy = true;
  practice.timers.push(setTimeout(() => {
    if (!practice || !S) return;
    practice.leoBusy = false;
    const steps = [{ t: 'move', to: 16, how: 'walk' }, { t: 'clean', col: 3 }, { t: 'end' }];
    const a = steps[practice.leo++] || { t: 'end' };
    if (GP.apply(S, 1, a)) GP.apply(S, 1, { t: 'end' });
    pump();
  }, 2600));
}
function practiceStep() {
  if (practice.intro < P_INTRO.length) return 'intro';
  if (over()) return 'done';
  if (S.turn >= 3) return 'done';
  if (S.cur === 1) return 'leo';
  const P = S.players[0];
  if (P.at === 21 && S.germs[21][3] > 0) return 'clean';
  if (P.at === 21) return 'back';
  if (!S.cured[3]) return pop?.kind === 'cure' ? 'cureNow' : 'cure';
  return ui === 'confirmEnd' ? 'endNow' : 'end';
}
function practiceAllows(a, v) {
  if (['help', 'closePop', 'hideNews', 'close'].includes(a)) return true;
  const st = practiceStep();
  const ok = (st === 'end' && a === 'end') || (st === 'endNow' && a === 'endNow') || (st === 'clean' && (a === 'clean' || a === 'cleanCol'))
    || (st === 'back' && a === 'place' && +v === GP.HQ) || (st === 'cure' && a === 'cure') || (st === 'cureNow' && a === 'cureNow');
  if (!ok) toast(st === 'intro' ? 'Tap Next ▶️ in the tip box first.' : st === 'leo' ? 'It’s Leo’s turn. Watch!' : 'In practice, tap what the 👆 shows.');
  return ok;
}
function practiceTip() {
  const i = practice.intro;
  if (i < P_INTRO.length) return { ...P_INTRO[i], step: `${i + 1}/${P_INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const place = (k) => `#map [data-a="place"][data-v="${k}"]`;
  switch (practiceStep()) {
    case 'clean': return { title: '🧽 Clean', point: '#bar [data-a="clean"]', body: '<p>You’re in <b>Cookie Crag</b>, and there’s a purple germ here! Tap <b>Clean</b> (1 ⚡).</p><p>If a place gets a 4th germ, it <b>pops</b> and spreads next door. Keep things clean!</p>' };
    case 'back': return { title: '🚶 Walk to the lab', point: place(GP.HQ), body: '<p>Cures can only be found at a 🏥 <b>lab</b>. Tap <b>Licorice Lake</b> next door to walk there (1 ⚡).</p>' };
    case 'cure': return { title: '💊 Find a cure!', point: '#bar [data-a="cure"]', body: '<p>You’re at a lab with 4 Candy Mountains cards. Tap <b>Cure</b> (1 ⚡)!</p>' };
    case 'cureNow': return { title: '💊 Use the cards', point: '[data-a="cureNow"]', body: '<p>Your 4 purple cards are picked. Tap <b>Find the cure!</b></p>' };
    case 'end': return { title: '🎉 Cure found!', point: '#bar [data-a="end"]', body: '<p>1 cure down, 3 to go! You have 1 ⚡ left, but nothing else to do here. Tap <b>End turn</b>.</p>' };
    case 'endNow': return { title: '⏭️ End your turn', point: '[data-a="endNow"]', body: '<p>Yes, end it now.</p>' };
    case 'leo': return { title: '🧽 Leo’s turn', where: 'top', body: `<p>At the end of your turn you drew 2 cards and the germs spread a little (see the news box).</p><p>Now Leo plays. You can help plan in 💬 chat!${S.players[1].at === 16 ? ' Leo is the 🧽 Scrubber: one Clean gets rid of <b>all</b> germs of one color.' : ''}</p>` };
    default: return { title: '🎉 That’s how it works!', where: 'top',
      body: '<p>Take turns, keep the germs down, collect 5 cards of a color (4 for the 🧠 Brainiac) and bring them to a lab.</p><p>💥 <b>Germ Burst</b> cards make germs spread faster. Find all 4 cures before that happens!</p>',
      buttons: [['🌐 Play for real', () => { endPractice(); ui = 'online'; render(); }], ['🔁 Practice again', () => endPractice('again')]] };
  }
}

/* ───────── stats (only for signed-in players; guests just play) ───────── */
let lastReport = '';
function maybeReport() {
  if (practice || local || !over() || !S.id || !account.user || !sb || watching()) return;   // 👀 watchers don't count
  const me = mySeat(); if (me == null) return;
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, won: S.phase === 'won', level: S.level, turns: S.turn, cures: S.cured.filter(Boolean).length, pops: S.pops,
    why: S.result?.why || null, startedAt: S.startedAt,
    players: S.players.map((p) => ({ userId: p.userId || null, name: p.name, role: p.role, ...p.stats })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run germ-patrol/supabase/germ_patrol.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('germ_patrol_report_game', { g }); lastReport = 'sent'; } catch (e) {
    const msg = statsError(e);
    if (!/only report games|Bad game|Need 2|Unknown player/i.test(msg)) {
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
    try { await rpc('germ_patrol_report_game', { g }); } catch (e) { if (!/only report games|Bad game|Unknown player/i.test(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the ☰ menu next time to keep stats and earn medals.</p>' : '';
  const me = mySeat();
  if (me == null || S.players[me].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('germ_patrol_stats', { p: userId }) : null, rpc('germ_patrol_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
function statsHTML() {
  const v = statsView || {};
  let h = '<h2>📊 Stats</h2>';
  const back = `<div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  if (v.loading) return h + '<p class="soft">Loading…</p>' + back;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p>` + back;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🎉 games the team won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.hardWins}</b><span>🔴 wins on Hard</span></div>
        <div class="stat"><b>${s.cures}</b><span>💊 cures you found</span></div>
        <div class="stat"><b>${s.cleaned}</b><span>🧽 germs you cleaned</span></div>
        <div class="stat"><b>${s.labs}</b><span>🏥 labs you built</span></div>
        <div class="stat"><b>${s.gave}</b><span>🤝 cards you gave</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Result</th><th>Role</th><th>Team</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${r.won ? '🎉 won' : '😱 lost'} <span class="tbl">${LEVEL_TXT[r.level] || ''}</span></td><td>${ROLES[r.role]?.ico || ''} ${esc(ROLES[r.role]?.name || '')}</td><td class="tbl">${r.team.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>💊 Cures</th><th>🧽 Cleaned</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.cures}</td><td>${p.cleaned}</td></tr>`).join('') || '<tr><td colspan="5" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ───────── drawing: the map ───────── */
function germ(x, y, col, s = 1) {
  const L = LANDS[col];
  return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})"><path d="M0-8 L2-10 L3-7 L7-7 L6-4 L9-1 L6 2 L7 6 L3 6 L1 9 L-2 7 L-5 9 L-6 5 L-9 3 L-7 0 L-9-4 L-5-5 L-4-9Z" fill="${L.color}" stroke="${L.dark}" stroke-width="1.6"/>`
    + '<circle cx="-2.6" cy="-1" r="2.3" fill="#fff"/><circle cx="2.6" cy="-1" r="2.3" fill="#fff"/><circle cx="-2.2" cy="-.6" r="1.1" fill="#111"/><circle cx="3" cy="-.6" r="1.1" fill="#111"/>'
    + `<path d="M-2.5 3 Q0 5 2.5 3" stroke="${L.dark}" stroke-width="1.2" fill="none"/></g>`;
}
function pawnSVG(k, x, y) {
  const p = S.players[k], r = ROLES[p.role];
  const cur = S.cur === k && !over();
  return `<g class="pawn" transform="translate(${x},${y})">${cur ? '<circle r="15" fill="none" stroke="#ffd43b" stroke-width="3"/>' : ''}
    <circle r="12" fill="${r.color}" stroke="#13315c" stroke-width="2.5"/><text y="5" text-anchor="middle" font-size="14">${r.ico}</text></g>`;
}
// Where the current player could move the selected pawn, and how: place -> [options]
function reachable() {
  const me = mySeat();
  if (!myTurn() || pick) return new Map();
  const pawn = pawnSel ?? me, out = new Map();
  for (let i = 0; i < GP.N; i++) { const o = GP.moveOptions(S, me, pawn, i); if (o.length) out.set(i, o); }
  return out;
}
const LAND_BOX = [[18, 18, 464, 314], [18, 358, 464, 324], [508, 358, 474, 324], [508, 18, 474, 314]];
function renderMap() {
  const svg = $('map');
  if (!S) { svg.innerHTML = ''; return; }
  const reach = reachable();
  let h = '<defs><filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity=".45"/></filter></defs>';
  // the four lands
  LAND_BOX.forEach(([x, y, w, hh], c) => {
    h += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="60" fill="${LANDS[c].color}" fill-opacity=".16" stroke="${LANDS[c].color}" stroke-opacity=".45" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>`;
    const lx = c === 3 || c === 2 ? x + w - 18 : x + 18, ly = y + 24;
    h += `<text x="${lx}" y="${ly}" text-anchor="${c === 3 || c === 2 ? 'end' : 'start'}" font-size="15" font-weight="900" fill="${LANDS[c].color}" opacity=".8" style="font-family:ui-rounded,system-ui">${LANDS[c].name}</text>`;
  });
  // roads
  h += '<g stroke="#fff" stroke-opacity=".45" stroke-width="4" stroke-linecap="round">' + ROADS.map(([a, b]) => `<line x1="${PLACES[a][2]}" y1="${PLACES[a][3]}" x2="${PLACES[b][2]}" y2="${PLACES[b][3]}"/>`).join('') + '</g>';
  // places
  const hot = new Set(S.hot || []);
  PLACES.forEach(([name, c, x, y], i) => {
    const words = name.split(' ');
    const lines = words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [name];
    const can = (reach.has(i) && reach.get(i).some((o) => o.cost === 1)) || (pick?.kind === 'heli' && S.players[pick.pawn]?.at !== i) || (pick?.kind === 'freeLab' && !S.labs.includes(i));
    const far = !can && reach.has(i); // only by walking 2 or more steps
    const lab = S.labs.includes(i);
    h += `<g class="pl" data-a="place" data-v="${i}" transform="translate(${x},${y})">
      <circle r="34" fill="transparent"/>
      ${hot.has(i) ? `<circle class="hot" r="18" fill="none" stroke="${LANDS[c].color}" stroke-width="4"/>` : ''}
      ${can ? '<circle class="can" r="23" fill="rgba(255,255,255,.12)" stroke="#fff" stroke-width="3.5" stroke-dasharray="5 4"/>' : far ? '<circle r="22" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-dasharray="2 5"/>' : ''}
      <circle r="17" fill="${LANDS[c].color}" stroke="${lab ? '#fff' : LANDS[c].dark}" stroke-width="${lab ? 4 : 3}" filter="url(#sh)"/>
      ${lab ? '<text y="6" text-anchor="middle" font-size="17">🏥</text>' : ''}
      <text class="lbl" y="${33}" text-anchor="middle">${lines.map((l, j) => `<tspan x="0" dy="${j ? 14 : 0}">${esc(l)}</tspan>`).join('')}</text></g>`;
  });
  // germs, around each place
  PLACES.forEach(([, , x, y], i) => {
    const list = [];
    for (let c = 0; c < 4; c++) for (let n = 0; n < S.germs[i][c]; n++) list.push(c);
    list.forEach((c, j) => {
      const ang = (-150 + j * 32) * Math.PI / 180, r = 24 + Math.floor(j / 10) * 10;
      h += `<g pointer-events="none">${germ(x + Math.cos(ang) * r, y + Math.sin(ang) * r, c, 0.95)}</g>`;
    });
  });
  // pawns: side by side under each place's name… no, to the right of the place
  const at = new Map();
  S.players.forEach((p, k) => { if (!at.has(p.at)) at.set(p.at, []); at.get(p.at).push(k); });
  for (const [i, ks] of at) {
    const [, , x, y] = PLACES[i];
    ks.forEach((k, j) => { h += `<g pointer-events="none">${pawnSVG(k, x + 22 + (j % 2) * 22, y - 4 + Math.floor(j / 2) * 24 - (ks.length > 2 ? 10 : 0))}</g>`; });
  }
  if (svg.dataset.html !== h) { svg.innerHTML = h; svg.dataset.html = h; }
  const wrap = $('mapWrap'), focus = S.cur + ':' + S.players[S.cur].at;
  if (wrap.scrollWidth > wrap.clientWidth + 4 && renderMap.focus !== focus) {
    renderMap.focus = focus;
    const [, , x, y] = PLACES[S.players[S.cur].at], k = svg.clientWidth / 1000;
    wrap.scrollTo({ left: x * k - wrap.clientWidth / 2, top: y * k - wrap.clientHeight / 2, behavior: 'smooth' });
  }
}

/* ───────── drawing: trackers, people, action bar ───────── */
function renderTrack() {
  if (!S) { $('track').innerHTML = NET.lobby ? '' : ''; $('track').style.display = S ? '' : 'none'; return; }
  $('track').style.display = '';
  const dots = Array.from({ length: GP.MAX_POPS }, (_, i) => `<i class="${i < S.pops ? 'on' : ''}"></i>`).join('');
  const vials = S.cured.map((c, i) => `<span class="vial ${c ? 'done' : ''}" style="border-color:${landCol(i)};${c ? `background:${landCol(i)}` : ''}" title="${esc(LANDS[i].germ)}">${c === 2 ? '✨' : c ? '💊' : ''}</span>`).join('');
  const supply = S.supply.map((n, i) => `<span style="display:inline-flex;align-items:center;gap:1px"><svg width="20" height="20" viewBox="-11 -11 22 22">${germ(0, 0, i, 1)}</svg>${n}</span>`).join(' ');
  const turnsLeft = GP.cardsLeftTurns(S);
  $('track').innerHTML = `
    <span class="tk ${S.pops >= 6 ? 'warn' : ''}">💥 <small>Pops</small> <span class="dots">${dots}</span></span>
    <span class="tk">🦠 <small>Spread</small> ${GP.rate(S)}</span>
    <span class="tk"><small>Cures</small> ${vials}</span>
    <span class="tk"><small>Germs left</small> ${supply}</span>
    <span class="tk ${turnsLeft <= 3 ? 'warn' : ''}">🃏 ${S.deck.length} <small>(${turnsLeft} turns)</small></span>
    <span class="tk">🏥 ${S.labs.length}/${GP.MAX_LABS}</span>`;
}
function cardHTML(c, opts = {}) {
  const attrs = opts.attrs || `data-a="card" data-v="${c}"`;
  if (GP.isEvent(c)) { const e = GP.eventOf(c); return `<button class="card ev ${opts.cls || ''}" ${attrs}>${e.ico} ${esc(e.name)}</button>`; }
  if (GP.isBurst(c)) return `<button class="card ${opts.cls || ''}" style="background:#c92a2a" ${attrs}>💥 Germ Burst</button>`;
  const L = LANDS[GP.landOf(c)];
  return `<button class="card ${opts.cls || ''}" style="background:${L.dark}" ${attrs}>${esc(GP.placeName(c))}</button>`;
}
function renderPeople() {
  const box = $('people');
  if (!online()) { box.innerHTML = `<div class="pp"><p style="margin:4px">🦠 <b>Germ Patrol</b> is a team game for 2 to 4 people, each on their own device.</p><p class="soft" style="margin:4px;font-size:15px">Start a room or join one from the menu.</p></div>`; return; }
  if (!S) {
    const L = NET.lobby || [];
    wantAvatars(L.map((x) => x.userId));
    box.innerHTML = L.map((x, i) => `<div class="pp"><div class="top"><span class="av" data-vid="${i}">${avatarHTML(x.userId, PEOPLE_AV[i % 4], '100%')}</span>
      <span class="nm">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}<small>${x.userId ? '🔑 signed in' : '🙂 guest'}</small></span></div></div>`).join('');
    return;
  }
  wantAvatars(S.players.map((p) => p.userId));
  const me = mySeat();
  box.innerHTML = S.players.map((p, k) => {
    const r = ROLES[p.role], cur = S.cur === k && !over();
    const useable = (c) => GP.isEvent(c) && ((myTurn() && k === me) || (myDiscard() && k === me));
    const hand = p.hand.map((c) => cardHTML(c, { cls: `${c === p.at ? 'here' : ''} ${useable(c) ? 'use' : ''}`, attrs: `data-a="card" data-v="${c}" data-k="${k}"` })).join('');
    return `<div class="pp ${cur ? 'cur' : ''} ${p.out || p.away ? 'out' : ''}">
      <div class="top"><span class="av" data-vid="${k}">${avatarHTML(p.userId, PEOPLE_AV[k % 4], '100%')}</span>
        <span class="nm">${esc(p.name)}${k === me && !local ? ' <span class="you">you</span>' : ''}${p.away ? ' <span class="away">away</span>' : ''}${mediaTags(p)}
          <small>📍 ${esc(GP.placeName(p.at))} · 🃏 ${p.hand.length}</small></span>
        <button class="rolechip" style="background:${r.color}" data-a="role" data-v="${p.role}">${r.ico} ${r.name}</button></div>
      <div class="hand">${hand || '<span class="soft" style="font-size:14px">No cards</span>'}</div></div>`;
  }).join('');
}
function actsHTML() { return `<span class="acts">${Array.from({ length: GP.ACTIONS }, (_, i) => `<i class="${i < S.actionsLeft ? '' : 'off'}">⚡</i>`).join('')}</span>`; }
function renderBar() {
  const bar = $('bar');
  if (!S) { bar.style.display = 'none'; return; }
  bar.style.display = '';
  const me = mySeat(), P = S.players[me];
  if (over()) { bar.innerHTML = `<div class="say">${S.phase === 'won' ? '🎉 The team won!' : '😱 The germs won this time.'}</div><button class="btn go" data-a="showEnd">📋 See how it went</button>`; return; }
  if (S.phase === 'discard') {
    const q = S.players[S.discardSeat];
    bar.innerHTML = myDiscard() ? `<div class="say">🗑️ You have ${q.hand.length} cards. Keep 7!</div><button class="btn warn" data-a="openDiscard">🗑️ Pick cards to throw away</button>`
      : `<div class="say">⏳ ${esc(q.name)} has too many cards and is throwing some away…</div>`;
    return;
  }
  if (!myTurn()) {
    const q = S.players[S.cur];
    bar.innerHTML = `<div class="say">${q.away ? `💤 ${esc(q.name)} isn’t here. Skipping their turn…` : watching() ? `👀 Watching · ${esc(q.name)}’s turn ${actsHTML()}` : `⏳ ${esc(q.name)}’s turn ${actsHTML()} <span class="soft" style="font-size:15px">· Help them plan in 💬!</span>`}</div>`;
    return;
  }
  if (pick) {
    const txt = pick.kind === 'heli' ? `🚁 Tap where ${pick.pawn === me ? 'you fly' : esc(S.players[pick.pawn].name) + ' flies'}` : '🏗️ Tap a place for the free lab';
    bar.innerHTML = `<div class="say">${txt}</div><button class="btn gray" data-a="cancelPick">↩️ Cancel</button>`;
    return;
  }
  const clean = GP.cleanColors(S, me), cure = GP.cureColors(S, me), share = GP.shareOptions(S, me), build = GP.canBuild(S, me);
  const driver = P.role === 'driver';
  const pawnPick = driver ? `<span class="pawnpick">🚌 Move: ${S.players.map((p, k) => `<button class="chip ${(pawnSel ?? me) === k ? 'on' : ''}" data-a="pawn" data-v="${k}">${ROLES[p.role].ico} ${esc(short(p.name))}</button>`).join('')}</span>` : '';
  const ab = (a, ico, label, on, cls = '') => `<button class="btn ab ${cls}" data-a="${a}" ${on ? '' : 'disabled'}><b>${ico}</b><span>${label}</span></button>`;
  bar.innerHTML = `<div class="say">👉 ${local ? `${esc(S.players[me].name)}’s turn!` : 'Your turn!'} ${actsHTML()}<br><span class="soft" style="font-size:15px">Tap a glowing place to move${driver && (pawnSel ?? me) !== me ? ' ' + esc(S.players[pawnSel].name) : ''}.</span></div>
    ${pawnPick}
    ${ab('clean', '🧽', 'Clean', clean.length)}
    ${ab('build', '🏥', 'Build lab', build)}
    ${ab('share', '🤝', 'Swap card', share.length)}
    ${ab('cure', '💊', 'Cure', cure.length, cure.length ? 'go' : '')}
    ${ab('end', '⏭️', 'End turn', true, 'gray')}`;
}
// The "what happened" box after each turn
function renderNews() {
  const el = $('news');
  if (!S || !S.news?.length || S.newsId === 0 || Date.now() > newsHideAt || over()) { el.classList.remove('show'); return; }
  const lines = [];
  for (const n of S.news) {
    if (n.kind === 'draw') lines.push(`🃏 <b>${esc(S.players[n.seat].name)}</b> drew ${n.cards.map((c) => (GP.isBurst(c) ? '<b style="color:#ff8787">💥 Germ Burst</b>' : esc(GP.cardName(c)))).join(' and ')}.`);
    if (n.kind === 'burst') lines.push(`💥 <b>Germ Burst!</b> ${esc(GP.placeName(n.place))} got 3 germs. Germs spread faster now.`);
    if (n.kind === 'pop') lines.push(`💥 <b>Pop!</b> ${esc(GP.placeName(n.place))} had too many germs. They spread next door.`);
    if (n.kind === 'cure') lines.push(`💊 <b>${esc(S.players[n.seat].name)}</b> found the cure for the ${esc(LANDS[n.col].germ)}!`);
    if (n.kind === 'sleepy') lines.push('😴 The germs slept. No spreading!');
    if (n.kind === 'spread') lines.push(`🦠 Germs spread to ${n.places.map((x) => `<b style="color:${landCol(x.col)}">${esc(GP.placeName(x.place))}</b>${x.why ? ' (🛡️ stopped)' : ''}`).join(', ')}.`);
  }
  const html = `<button class="x" data-a="hideNews" aria-label="Close">✖</button>${lines.map((l) => `<p>${l}</p>`).join('')}`;
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  el.classList.add('show');
}
setInterval(() => { if (S && $('news').classList.contains('show') && Date.now() > newsHideAt) renderNews(); }, 1000);

/* ───────── header, lobby, pop-ups ───────── */
function renderHeader() {
  let st = '';
  if (S) {
    if (over()) st = S.phase === 'won' ? '🎉 The team won!' : '😱 The germs won';
    else if (S.phase === 'discard') st = `🗑️ ${S.players[S.discardSeat].name} is throwing away cards`;
    else st = `${myTurn() && !local ? '👉 Your turn' : `${local ? '👉 ' : ''}${S.players[S.cur].name}’s turn`} · ⚡ ${S.actionsLeft} left · ${LEVEL_TXT[S.level]}`;
  } else if (NET.lobby) st = 'Waiting for the team…';
  $('status').textContent = st;
  $('roomTag').textContent = local ? '📱 One device' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
// The deck runs out after about (52 cards − the cards dealt) ÷ 2 turns; most games end (won or lost) about 70% of the way
// there, sooner when it's harder. A turn: 4 actions of about 15 seconds (less with a short timer), then drawing and spreading.
function lengthGuess(level, players, turnTime) {
  const n = Math.min(4, Math.max(2, players));
  const turns = ((52 - GP.DEAL[n] * n) / 2) * 0.7 * ({ easy: 1, medium: 0.93, hard: 0.85 }[level] || 1);
  const actionSec = turnTime ? Math.min(15, turnTime / 4) : 15;
  const turnMin = (GP.ACTIONS * actionSec + 12) / 60;
  return {
    minutes: turns * turnMin + 1, players,
    key: `level=${GP.LEVELS[level] ? level : 'easy'}|turn=${turnTime || 0}`,
    how: `About ${Math.round(turns)} turns of about ${Math.max(1, Math.round(turnMin))} min each with ${players} players. The game ends when all 4 cures are found or the germs win.`,
  };
}
function renderLobby() {
  const wrap = $('mapWrap');
  let box = $('lobbyBox');
  if (S || !NET.lobby) { box?.remove(); $('map').style.display = ''; return; }
  $('map').style.display = 'none';
  if (!box) { box = document.createElement('div'); box.id = 'lobbyBox'; wrap.append(box); }
  const L = NET.lobby, host = NET.mode === 'host';
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  const h = `${gameNameTag(GAME_LABEL)}<h2 style="margin:0">🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="shareRoom">📤 Share link</button></div>
    ${media}
    <p class="soft">${L.length} of 4 people here. ${L.length < 2 ? 'You need at least 2.' : ''}</p>
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('germ-patrol', lengthGuess(NET.level, Math.max(2, L.length), NET.turnTime))}
    ${turnTimeHTML(host)}
    ${host ? `<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>`
      : '<p class="soft">⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>'}`;
  if (box.dataset.html !== h) { box.innerHTML = h; box.dataset.html = h; }
}

function renderModal() {
  let h = '', wide = false;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && !over() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'continue', host: NET.mode === 'host' });
  else if (S && holding() && !NET.lost) h = waitHTML(S.players.map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (NET.lost && online()) {
    h = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn go" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  } else if (ui === 'menu') h = menuHTML();
  else if (ui === 'online') h = onlineHTML();
  else if (ui === 'local') h = localHTML();
  else if (ui === 'stats') { h = statsHTML(); wide = true; }
  else if (ui === 'help') { h = helpHTML(); wide = true; }
  else if (ui === 'confirmLeave' && local) h = `${gameNameTag(GAME_LABEL)}<h2>Leave the game?</h2><p>It’s saved on this device. Tap <b>📱 One device</b> on the menu to keep playing.</p><div class="row"><button class="btn gray" data-a="close">↩️ Stay</button><button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmLeave') h = `${gameNameTag(GAME_LABEL)}<h2>Leave the game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : 'You can come back with the same room code.'}</p>${S && !over() && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && !over() && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmEnd') h = `<h2>End your turn?</h2><p>You still have <b>${S?.actionsLeft}</b> action${S?.actionsLeft > 1 ? 's' : ''} left. Then you draw 2 cards and the germs spread.</p><div class="row"><button class="btn gray" data-a="close">↩️ Not yet</button><button class="btn go" data-a="endNow">⏭️ End turn</button></div>`;
  else if (ui === 'end' && over()) { h = endHTML(); wide = true; }
  else if (S && myDiscard() && pop?.kind !== 'event' && pop?.kind !== 'trash') h = discardHTML();
  else if (pop) h = popHTML();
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
const HOW = {
  walk: (o) => `🚶 Walk (${o.cost} action${o.cost > 1 ? 's' : ''})`,
  hop: () => '🏥 Hop from lab to lab (1 action)',
  fly: (o) => `✈️ Fly: throw away the ${GP.placeName(o.card)} card`,
  jump: (o) => `🚀 Jump: throw away the ${GP.placeName(o.card)} card (where you are)`,
  meet: () => '🚌 Drive to a teammate (1 action)',
  builderJump: () => '🔨 Zoom from a lab: throw away any place card (once a turn)',
};
function popHTML() {
  const me = mySeat();
  if (pop.kind === 'place') {
    const i = pop.place, [name, c] = PLACES[i];
    const germs = [0, 1, 2, 3].filter((x) => S.germs[i][x]).map((x) => `<span style="display:inline-flex;align-items:center;gap:2px;margin:0 4px">${Array.from({ length: S.germs[i][x] }, () => `<svg width="26" height="26" viewBox="-11 -11 22 22">${germ(0, 0, x, 1)}</svg>`).join('')}</span>`).join('') || '<span class="soft">No germs 🎉</span>';
    const here = S.players.map((p, k) => [p, k]).filter(([p]) => p.at === i).map(([p]) => `${ROLES[p.role].ico} ${esc(p.name)}`).join(', ');
    const pawn = pawnSel ?? me;
    const opts = myTurn() ? GP.moveOptions(S, me, pawn, i) : [];
    let btns = opts.map((o) => {
      if (o.how === 'builderJump') return `<button class="btn" data-a="builderJump" data-v="${i}">${esc(HOW[o.how](o))}</button>`;
      return `<button class="btn ${o.how === 'walk' ? 'go' : ''}" data-a="move" data-v="${i}:${o.how}">${esc(HOW[o.how](o))}</button>`;
    }).join('');
    const who = pawn === me ? '' : ` (moving ${esc(S.players[pawn].name)})`;
    return `<h2 style="color:${landCol(c)}">${S.labs.includes(i) ? '🏥 ' : ''}${esc(name)}</h2>
      <p class="soft">${esc(LANDS[c].name)}${S.labs.includes(i) ? ' · has a lab' : ''}</p>
      <p>${germs}</p>${here ? `<p>📍 ${here}</p>` : ''}
      ${btns ? `<h3>Go here${who}?</h3><div class="col">${btns}</div>` : myTurn() ? `<p class="soft">You can’t get here with the actions and cards you have now.</p>` : ''}
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'clean') {
    const P = S.players[me];
    return `<h2>🧽 Clean which germs?</h2><div class="col">${GP.cleanColors(S, me).map((c) => `<button class="btn" style="background:${LANDS[c].dark}" data-a="cleanCol" data-v="${c}">${S.germs[P.at][c]} × ${esc(LANDS[c].germ)} ${P.role === 'scrubber' || S.cured[c] ? '(cleans them all)' : '(cleans 1)'}</button>`).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'share') {
    const opts = GP.shareOptions(S, me);
    return `<h2>🤝 Swap a card</h2><p class="soft">You can swap with a teammate in the same place. Usually only that place’s card can be swapped (the 📬 Messenger can give any place card).</p>
      <div class="col">${opts.map((o, j) => `<button class="btn" style="background:${LANDS[GP.landOf(o.card)].dark}" data-a="shareDo" data-v="${j}">${o.from === me ? `Give <b>${esc(GP.placeName(o.card))}</b> to ${esc(S.players[o.to].name)}` : `Take <b>${esc(GP.placeName(o.card))}</b> from ${esc(S.players[o.from].name)}`}</button>`).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'cure') {
    const cols = GP.cureColors(S, me), need = GP.cureNeed(S, me);
    if (pop.col == null) {
      return `<h2>💊 Find a cure</h2><div class="col">${cols.map((c) => `<button class="btn" style="background:${LANDS[c].dark}" data-a="cureCol" data-v="${c}">💊 Cure the ${esc(LANDS[c].germ)}</button>`).join('')}</div><div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
    }
    const mine = S.players[me].hand.filter((x) => GP.isPlace(x) && GP.landOf(x) === pop.col);
    return `<h2>💊 Cure the ${esc(LANDS[pop.col].germ)}</h2><p>Pick <b>${need}</b> cards to use up (${chosen.length} picked).</p>
      <div class="hand" style="justify-content:center">${mine.map((c) => cardHTML(c, { cls: `big ${chosen.includes(c) ? 'sel' : ''}`, attrs: `data-a="choose" data-v="${c}" data-max="${need}"` })).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button><button class="btn go" data-a="cureNow" ${chosen.length === need ? '' : 'disabled'}>💊 Find the cure!</button></div>`;
  }
  if (pop.kind === 'build6') {
    return `<h2>🏥 6 labs already</h2><p>Pick a lab to move here:</p><div class="col">${S.labs.map((l) => `<button class="btn" data-a="${pop.free ? 'freeLabRemove' : 'buildRemove'}" data-v="${l}">🏥 ${esc(GP.placeName(l))}</button>`).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'builderJump') {
    const cards = S.players[me].hand.filter(GP.isPlace);
    return `<h2>🔨 Zoom to ${esc(GP.placeName(pop.to))}</h2><p>Throw away which card?</p>
      <div class="hand" style="justify-content:center">${cards.map((c) => cardHTML(c, { cls: 'big', attrs: `data-a="builderCard" data-v="${c}"` })).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'role') {
    const r = ROLES[pop.role];
    return `<h2>${r.ico} ${r.name}</h2><p>${esc(r.what)}</p><div class="row"><button class="btn go" data-a="closePop">👍 OK</button></div>`;
  }
  if (pop.kind === 'card') {
    const c = pop.card, k = pop.seat;
    if (GP.isEvent(c)) {
      const e = GP.eventOf(c), can = k === me && (myTurn() || myDiscard());
      return `<h2>${e.ico} ${esc(e.name)}</h2><p>${esc(e.what)}</p><p class="soft" style="font-size:15px">A special card doesn’t use an action. Only the player who has it can play it, on their turn.</p>
        <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button>${can ? `<button class="btn go" data-a="useEvent" data-v="${c}">✨ Play it</button>` : ''}</div>`;
    }
    const [name, col] = PLACES[c];
    return `<h2 style="color:${landCol(col)}">${esc(name)}</h2><p class="soft">${esc(LANDS[col].name)} card, in ${esc(S.players[k].name)}’s hand</p>
      <p style="font-size:16px">✈️ Throw it away to fly <b>to</b> ${esc(name)}, 🚀 or throw it away <b>in</b> ${esc(name)} to jump anywhere. Collect ${GP.cureNeed(S, k)} ${esc(LANDS[col].name)} cards to find a cure at a 🏥 lab.</p>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button><button class="btn" data-a="showPlace" data-v="${c}">📍 Show on map</button></div>`;
  }
  if (pop.kind === 'event') { // Helicopter: who flies?
    return `<h2>🚁 Helicopter</h2><p>Who flies?</p><div class="col">${S.players.map((p, k) => `<button class="btn" data-a="heliWho" data-v="${k}">${ROLES[p.role].ico} ${esc(p.name)} <span class="soft">(in ${esc(GP.placeName(p.at))})</span></button>`).join('')}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  if (pop.kind === 'trash') {
    return `<h2>🗑️ Germ Trash</h2><p>Pick a used germ card to throw away for good. That place can’t get germs from it again.</p>
      <div class="hand" style="justify-content:center">${S.germDiscard.map((c) => cardHTML(c, { cls: 'big', attrs: `data-a="trashDo" data-v="${c}"` })).join('') || '<p class="soft">No used germ cards right now.</p>'}</div>
      <div class="row"><button class="btn gray" data-a="closePop">↩️ Back</button></div>`;
  }
  return '';
}
function discardHTML() {
  const P = S.players[mySeat()], extra = P.hand.length - GP.HAND_LIMIT;
  return `<h2>🗑️ ${local ? `${esc(P.name)} has too many cards!` : 'Too many cards!'}</h2><p>${local ? 'Each player' : 'You'} can keep 7. Pick <b>${extra}</b> to throw away (${chosen.length} picked)${P.hand.some(GP.isEvent) ? ', or play a ✨ special card' : ''}.</p>
    <div class="hand" style="justify-content:center">${P.hand.map((c) => cardHTML(c, { cls: `big ${chosen.includes(c) ? 'sel' : ''}`, attrs: `data-a="choose" data-v="${c}" data-max="${extra}"` })).join('')}</div>
    ${P.hand.some(GP.isEvent) ? `<div class="row">${P.hand.filter(GP.isEvent).map((c) => `<button class="btn warn small" data-a="useEvent" data-v="${c}">✨ Play ${esc(GP.eventOf(c).name)}</button>`).join('')}</div>` : ''}
    <p class="soft" style="font-size:15px">${local ? 'Talk it over with your team.' : 'Your team can help you choose in 💬.'}</p>
    <div class="row"><button class="btn red" data-a="discardNow" ${chosen.length === extra ? '' : 'disabled'}>🗑️ Throw away</button></div>`;
}
function endHTML() {
  const won = S.phase === 'won', why = S.result?.why;
  const reason = won ? `All 4 cures found in ${S.turn} turns!` : { pops: 'There were 8 Germ Pops.', germs: `We ran out of ${LANDS[S.result.col]?.germ}.`, deck: 'The card deck ran out.' }[why] || '';
  const rows = S.players.map((p, k) => `<tr><td>${avatarHTML(p.userId, PEOPLE_AV[k % 4])} ${esc(p.name)} <span class="soft">${ROLES[p.role].ico} ${ROLES[p.role].name}</span></td><td>${p.stats.cures}</td><td>${p.stats.cleaned}</td><td>${p.stats.labs}</td><td>${p.stats.gave}</td></tr>`).join('');
  const btns = local ? '<div class="row"><button class="btn go" data-a="localAgain">🔁 Play again</button><button class="btn gray" data-a="closeEnd">🗺️ Look at the map</button><button class="btn gray" data-a="leave">🚪 Menu</button></div>'
    : again.html(esc) + (NET.mode === 'host' ? '<div class="row"><button class="btn gray" data-a="closeEnd">🗺️ Look at the map</button><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="closeEnd">🗺️ Look at the map</button><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  return `<div class="banner">${won ? '🎉 The Germ Patrol saved the world!' : '😱 The germs won this time'}</div>
    <p>${esc(reason)} ${won ? '' : `You found ${S.cured.filter(Boolean).length} of 4 cures. Try again!`}</p>
    <table class="res"><tr><th>Player</th><th>💊 Cures</th><th>🧽 Cleaned</th><th>🏥 Labs</th><th>🤝 Gave</th></tr>${rows}</table>
    ${watching() || local ? '' : reportNote() + friendButton(S.players)}${btns}`;
}
function menuHTML() {
  return `<div class="menu"><h2 class="title">🦠 Germ Patrol</h2><p class="soft">A team game: stop the germs and find 4 cures, together! Online with friends, or on one device.</p>
    ${accountHTML()}
    <div class="menugrid">
      <button class="big go" data-a="go" data-v="online">🌐 Play online<small>2–4 people, each on their own device</small></button>
      <button class="big go" data-a="go" data-v="local">📱 One device<small>${localSaved() ? '▶️ Your game is saved' : 'Play every role, or pass it around'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice game with a coach</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your games and everyone’s' : 'Everyone’s games'}</small></button>
      <a class="big" href="../" style="text-decoration:none;color:#fff;border-radius:14px;background:#4b6283;box-shadow:0 5px 0 #2d3e57">🏠 All games<small>Back to James Games</small></a>
    </div></div>`;
}
function onlineHTML() {
  return `<h2>🌐 Play online</h2>
    <p>2 to 4 people, each on their own device. Everyone is on the same team!</p>
    ${account.user ? `<div class="acct">${avatarHTML(account.user.id, '🙂')} Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>
         ${account.enabled ? '<p class="soft" style="font-size:14px">Playing as a guest. To keep stats, sign in from the menu first (optional).</p>' : ''}`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Optional. Same name and PIN in every James Games game. Guests can play too!</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
function helpHTML() {
  const g = (c) => `<svg width="24" height="24" viewBox="-11 -11 22 22" style="vertical-align:-6px">${germ(0, 0, c, 1)}</svg>`;
  return `<div class="help"><h2 style="text-align:center">❓ How to play Germ Patrol</h2>
    <h3>🤝 One team</h3>
    <p>Everybody plays <b>together</b> against the germs ${g(0)}${g(1)}${g(2)}${g(3)}. You all win, or you all lose. Talk it over in 💬 or with your mic: everyone’s cards are face up so you can plan. But only the player whose turn it is moves the pieces.</p>
    <h3>📱 One device</h3>
    <p>No one else online? Pick <b>📱 One device</b> and play 2 to 4 roles yourself, or pass the device around the room. Each turn, the game shows whose turn it is. It saves after every move.</p>
    <h3>🎯 How to win</h3>
    <p>Find all <b>4 cures</b>, one for each color of germ. To find a cure, go to a 🏥 lab with <b>5 cards of one color</b> (the 🧠 Brainiac needs only 4).</p>
    <h3>⚡ Your turn: 4 actions</h3>
    <div class="rl"><b>🚶</b><span><b>Walk</b> along a road to the next place (1 action per step). Tap a glowing place on the map.</span></div>
    <div class="rl"><b>✈️</b><span><b>Fly</b>: throw away a place card to fly <b>to</b> that place.</span></div>
    <div class="rl"><b>🚀</b><span><b>Jump</b>: throw away the card of the place you’re <b>in</b> to go anywhere.</span></div>
    <div class="rl"><b>🏥</b><span><b>Hop</b> from a lab to any other lab. <b>Build a lab</b>: throw away the card of the place you’re in (6 labs at most).</span></div>
    <div class="rl"><b>🧽</b><span><b>Clean</b> 1 germ where you are. After a cure is found, cleaning takes away all germs of that color there.</span></div>
    <div class="rl"><b>🤝</b><span><b>Swap a card</b>: give or take the card of the place you’re in, with a teammate who is there too.</span></div>
    <div class="rl"><b>💊</b><span><b>Cure</b>: at a lab, use up 5 cards of one color.</span></div>
    <h3>🃏 Then: draw 2 cards</h3>
    <p>You keep place cards and ✨ special cards (you can play special cards on your turn, for free). You can hold 7 cards at most.</p>
    <p>💥 <b>Germ Burst!</b> If you draw one, a new place gets 3 germs, and germs start spreading faster.</p>
    <h3>🦠 Then: germs spread</h3>
    <p>Germs land on a few places (the 🦠 number shows how many). A place can hold 3 germs of a color. A 4th makes it <b>POP</b> 💥: germs spill into every place next door, and that can pop more places!</p>
    <h3>😱 How you can lose</h3>
    <p>8 pops 💥, or a color of germs runs out (24 each), or the 🃏 deck runs out. So hurry, but plan well!</p>
    <h3>🦸 Roles</h3>
    ${GP.ROLE_IDS.map((r) => `<div class="rl"><b>${ROLES[r].ico}</b><span><b>${ROLES[r].name}</b>: ${esc(ROLES[r].what)}</span></div>`).join('')}
    <h3>✨ Special cards</h3>
    ${EVENTS.map((e) => `<div class="rl"><b>${e.ico}</b><span><b>${esc(e.name)}</b>: ${esc(e.what)}</span></div>`).join('')}
    <h3>💡 Tips</h3>
    <p>Clean places with 3 germs before they pop. Give cards to the teammate who is collecting a color. Build labs near where cards are. Use the chat to make a plan!</p>
    <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!S && !online() && !ui) ui = 'menu';
  if (S && !myTurn()) pawnSel = null;
  if (pawnSel != null && S && S.players[mySeat()]?.role !== 'driver') pawnSel = null;
  if (pick && !myTurn() && !myDiscard()) pick = null;
  if (over() && ui == null && !pop && !render.endShown?.[S.id]) { ui = 'end'; (render.endShown ||= {})[S.id] = true; }
  noticeChanges();
  renderHeader(); renderTrack(); renderLobby(); renderMap(); renderBar(); renderPeople(); renderNews(); renderModal(); renderChat();
  renderMedia(); renderHostTools();
  document.body.classList.toggle('jgw-pad', !!S && (watching() || watcherCount() > 0));   // 👀 make room for the watch pill
  document.body.classList.toggle('jgw-me', !!S && watching());
  if (practice) { coach.show(practiceTip()); practiceLeo(); $('roomTag').textContent = '🎓 Practice'; } else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', local ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not for a resumed ⏸️ game)
  if (NET.mode === 'host' && !practice && !local && over()) logGameLength('germ-patrol', S.id, lengthGuess(S.level, S.players.length, S.turnTime), S.startedAt, { skip: S.id === resumedId });
}

/* ───────── input ───────── */
async function act(a, v, el) {
  const n = +v, me = mySeat();
  if (a === 'learn') { startPractice(); return; }
  if (practice && !practiceAllows(a, v)) return;
  switch (a) {
    case 'place': {
      if (!S) return;
      if (pick && myTurn() || pick && myDiscard()) {
        if (pick.kind === 'heli') { if (S.players[pick.pawn].at === n) return; doAction({ t: 'event', card: 60, pawn: pick.pawn, to: n }); return; }
        if (pick.kind === 'freeLab') {
          if (S.labs.includes(n)) { toast('There’s already a lab there.'); return; }
          if (S.labs.length >= GP.MAX_LABS) { pop = { kind: 'build6', free: true, to: n }; pick = null; render(); return; }
          doAction({ t: 'event', card: 62, to: n }); return;
        }
      }
      // one way to get there by walking one step: just go
      const opts = myTurn() ? GP.moveOptions(S, me, pawnSel ?? me, n) : [];
      if (opts.length === 1 && opts[0].how === 'walk' && opts[0].cost === 1) { doAction({ t: 'move', pawn: pawnSel ?? me, to: n, how: 'walk' }); return; }
      pop = { kind: 'place', place: n }; render(); return;
    }
    case 'move': { const [to, how] = v.split(':'); doAction({ t: 'move', pawn: pawnSel ?? me, to: +to, how }); return; }
    case 'builderJump': pop = { kind: 'builderJump', to: n }; render(); return;
    case 'builderCard': doAction({ t: 'move', pawn: me, to: pop.to, how: 'builderJump', card: n }); return;
    case 'pawn': pawnSel = n === me ? null : n; render(); return;
    case 'clean': {
      const cols = GP.cleanColors(S, me);
      if (cols.length === 1) doAction({ t: 'clean', col: cols[0] }); else { pop = { kind: 'clean' }; render(); }
      return;
    }
    case 'cleanCol': doAction({ t: 'clean', col: n }); return;
    case 'build':
      if (S.labs.length >= GP.MAX_LABS) { pop = { kind: 'build6' }; render(); return; }
      doAction({ t: 'build' }); return;
    case 'buildRemove': doAction({ t: 'build', remove: n }); return;
    case 'freeLabRemove': doAction({ t: 'event', card: 62, to: pop.to, remove: n }); return;
    case 'share': pop = { kind: 'share' }; render(); return;
    case 'shareDo': { const o = GP.shareOptions(S, me)[n]; if (o) doAction({ t: 'share', ...o }); return; }
    case 'cure': {
      const cols = GP.cureColors(S, me);
      pop = { kind: 'cure', col: cols.length === 1 ? cols[0] : null }; chosen = [];
      if (pop.col != null) autoChoose();
      render(); return;
    }
    case 'cureCol': pop = { kind: 'cure', col: n }; chosen = []; autoChoose(); render(); return;
    case 'cureNow': doAction({ t: 'cure', col: pop.col, cards: chosen }); return;
    case 'choose': {
      const max = +el.dataset.max;
      if (chosen.includes(n)) chosen = chosen.filter((x) => x !== n);
      else if (chosen.length < max) chosen.push(n);
      else { chosen.shift(); chosen.push(n); }
      render(); return;
    }
    case 'end': if (S.actionsLeft > 0) { ui = 'confirmEnd'; render(); return; } return;
    case 'endNow': ui = null; doAction({ t: 'end' }); return;
    case 'openDiscard': chosen = []; render(); return;
    case 'discardNow': doAction({ t: 'discard', cards: chosen }); return;
    case 'card': {
      const k = +el.dataset.k;
      pop = { kind: 'card', card: n, seat: k }; render(); return;
    }
    case 'useEvent': {
      if (n === 61) { doAction({ t: 'event', card: 61 }); return; }
      if (n === 60) { pop = { kind: 'event' }; render(); return; }
      if (n === 62) { pop = null; pick = { kind: 'freeLab' }; render(); return; }
      if (n === 63) { pop = { kind: 'trash' }; render(); return; }
      return;
    }
    case 'heliWho': pop = null; pick = { kind: 'heli', pawn: n }; render(); return;
    case 'trashDo': doAction({ t: 'event', card: 63, target: n }); return;
    case 'cancelPick': pick = null; render(); return;
    case 'showPlace': pop = { kind: 'place', place: n }; render(); return;
    case 'role': pop = { kind: 'role', role: v }; render(); return;
    case 'closePop': pop = null; chosen = []; render(); return;
    case 'hideNews': newsHideAt = 0; renderNews(); return;
    case 'showEnd': ui = 'end'; render(); return;
    case 'closeEnd': ui = null; render(); return;
    case 'quick': say(v); return;
    case 'level': if (NET.mode !== 'host' || !GP.LEVELS[v]) return; NET.level = v; setup.level = v; saveSetup(); pump(); return;
    case 'turnTime': if (NET.mode !== 'host' || !okTurnTime(n)) return; NET.turnTime = n; setup.turnTime = n; saveSetup(); pump(); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ui === 'help' && ['menu', 'online'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v === 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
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
    case 'localN': if (!LOCAL_N.includes(n)) return; setup.localN = n; saveSetup(); render(); return;
    case 'localLevel': if (!GP.LEVELS[v]) return; NET.level = v; setup.level = v; saveSetup(); render(); return;
    case 'localStart': for (let k = 0; k < 4; k++) if ((form[`ln${k}`] || '').trim()) localStorage.setItem(`germPatrol.localName${k}`, form[`ln${k}`].trim()); startLocal(); return;
    case 'localKeep': { const x = localSaved(); if (x) startLocal(x); return; }
    case 'localAgain': endLocal('again'); return;
    case 'leave': if (local) { ui = null; endLocal(); return; } ui = null; clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'shareRoom': shareRoom(); return;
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
// The cure pop-up starts with the right number of cards picked.
function autoChoose() { const need = GP.cureNeed(S, mySeat()); chosen = S.players[mySeat()].hand.filter((x) => GP.isPlace(x) && GP.landOf(x) === pop.col).slice(0, need); }
function saveSetup() { try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* */ } }
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
async function shareRoom() {
  const link = shareLink();
  try {
    if (navigator.share) await navigator.share({ title: 'Germ Patrol', text: `Join my Germ Patrol team! Room code ${NET.code}`, url: link });
    else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
  } catch (e) { /* cancelled */ }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  act(el.dataset.a, el.dataset.v, el);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('sendForm').addEventListener('submit', (e) => { e.preventDefault(); const i = $('chatIn'); say(i.value); i.value = ''; });
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  pop = null; pick = null; ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());
addEventListener('resize', () => render());
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open a room after a reload, join a room from a link, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && !['won', 'lost'].includes(savedOnline.phase)) {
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
  ui = lastWay() === 'online' ? 'online' : lastWay() === 'solo' ? 'local' : 'menu';   // the way you played last
  render();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__gp = { get practice() { return practice; }, get S() { return S; }, set S(v) { S = v; }, pump, NET, act, GP };
