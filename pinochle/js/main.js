// App controller: screens, rendering, solo / host / client wiring.
import { SUIT_SYMBOLS, SUIT_NAMES, RANKS, suitOf, rankOf, isRed, teamOf, partnerOf, cardName } from './cards.js';
import { calcMeld } from './meld.js';
import { suggestBid, evaluateHand, bidPosition } from './advisor.js';
import { GameHost, SEAT_DIRS } from './game.js';
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from './backup.js';
import { Media } from './media.js';
import { coach, mulberry32, TUTORIAL_SEED, TUTORIAL_DEALER } from './tutorial.js';
import { account, signIn, signOut, verify, reportGame, renderStats } from './account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from './avatar.js';
import { usageGame } from './usage.js';
import { timeEstimate, logGameLength } from './gametime.js';
// Host tools: a turn time limit and the 👥 players panel (shared with the other online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from './hosttools.js';
import { changeCodeButton, peerRoomCode } from './roomcode.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from './lobbyhelp.js';
import './gamename.js'; // styles for the small game-name tag in the ☰ menu and the waiting room
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from './pause.js';
// 😀 quick reactions and 🔁 play again (shared with the other online games)
import { Reactions } from './reactions.js';
import { Rematch } from './rematch.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k, d) { try { const v = localStorage.getItem('pinochle.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pinochle.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
};
if (!store.get('token')) store.set('token', Math.random().toString(36).slice(2) + Date.now().toString(36));

const app = {
  mode: null,           // 'solo' | 'host' | 'client'
  seat: 0,
  view: null,
  host: null,           // GameHost (solo/host)
  net: null,            // NetHost | NetClient
  peer: null,
  code: null,
  roster: [null, null, null, null], // per seat {peerId, cam, mic}
  watchers: [],         // spectators {id, name, peerId, cam, mic, token, userId}; ids start at 4
  nextWatch: 4,
  chat: [],
  prefs: { suggest: store.get('suggest', true), meld: store.get('meld', true) },
  selected: null,
  media: null,
  lastBubbleKey: '',
};

// ====================================================================== screens
const isWatching = () => app.seat >= 4;
// The seat the table is drawn from: your own, or South when you're watching.
const pov = () => (app.seat >= 0 && app.seat < 4 ? app.seat : 0);
const online = () => app.mode === 'host' || app.mode === 'client';
// The host's seat (the host sends it with every state; it's 0 unless the host moved or took over the room).
const hostSeat = () => (app.mode === 'host' ? app.seat : app.hostSeat ?? 0);

// ====================================================================== 😀 reactions and 🔁 play again
const reacts = new Reactions({
  room: () => app.code,
  active: () => online() && !app.lost && !!app.view,
  isHost: () => app.mode === 'host',
  mySeat: () => app.seat,
  nameOf: (k) => (k >= 4 ? app.watchers.find((w) => w.id === k)?.name : app.view?.seats[k]?.name),
  toHost: (m) => app.net?.send(m),
  toAll: (m) => app.net?.broadcast(m),
});
// The end of a match (two games) is the online end screen. People watching aren't asked.
const again = new Rematch({
  phase: () => {
    const v = app.view;
    if (!online() || !v || isWatching()) return '';
    if (v.phase === 'lobby') return 'lobby';
    return v.phase === 'gameOver' && v.series?.outcome ? 'over' : '';
  },
  isHost: () => app.mode === 'host',
  mySeat: () => app.seat,
  // bot: a computer player; a person the computer is covering for (disconnected or taken out) is "gone"
  people: () => (app.view?.seats || []).map((x, i) => ({ seat: i, name: x.name || SEAT_DIRS[i], host: i === hostSeat(), bot: x.type === 'bot', gone: x.type === 'human' && !x.connected, open: x.type === 'open' }))
    .filter((p) => !p.open),
  toHost: (m) => app.net?.send(m),
  toAll: (m) => app.net?.broadcast(m),
  changed: () => render(),
  // Host: a new match with the same seats and settings. Seats of people who aren't in get a computer player.
  start: (keep, drop) => {
    const g = app.host;
    for (const k of drop) app.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    g.s.seats.forEach((x, i) => {
      if (keep.includes(i) || x.type !== 'human') return;
      sysChat(`🤖 ${x.name} isn’t playing this time. The computer takes their seat.`);
      app.roster[i] = null;
      g.addBot(i, false);
    });
    resetClocks();
    g.start();
  },
  // The host left: this device opens the same room, with the same settings and computer players.
  takeOver: (code = app.code) => {
    clearTimeout(retryTimer); retries = 99; app.lost = false;
    const v = app.view;
    const me = app.seat >= 0 && app.seat < 4 ? app.seat : 0, seats = v?.seats || [];
    return startHost({ code, seat: me, settings: { ...(v?.settings || {}) },
      bots: seats.map((x, i) => (x.type === 'bot' ? i : -1)).filter((i) => i >= 0),
      // the other players get their own seats back when they come in (so partners stay partners)
      seats: seats.map((x, i) => ({ seat: i, name: x.name, userId: x.userId || null })).filter((x, i) => seats[i].type === 'human' && i !== me && i !== hostSeat()) });
  },
  quit: (t) => goHome(t),
  hangUp: () => app.net?.conn?.close(),
  lost: () => !!app.lost,
  busy: () => !!app.busy,
});
peerRoomCode({ net: app, createPeer, hostPeerId, inLobby: () => app.host?.s?.phase === 'lobby', reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

// ⭐ If the host leaves in the middle of a match, another player's device takes over and the game goes on (backup.js).
const backup = new BackupHost({
  net: app, probe: probeRoom, toast: (t) => toast(t, 5000), name: () => myName(),
  isHost: () => app.mode === 'host', isPlayer: () => app.mode === 'client' && !isWatching(),
  playing: () => !!app.host && app.host.s.phase !== 'lobby' && !(app.host.s.phase === 'gameOver' && app.host.s.series?.outcome),
  state: () => app.host.s,
  done: () => { app.resumeId = null; },
  people: () => app.host.s.seats.map((x, i) => ({ seat: i, name: x.name, here: x.type === 'human' && x.connected })).filter((x) => x.seat !== app.seat),
  ready: () => {},
  host: (st, h) => takeOverGame(st, h),
  join: (code) => { goHome(''); return startClient(code); },
  changed: () => app.host?.changed(),
});

function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('hidden', s.id !== id));
}
function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

// ====================================================================== home
function myName() {
  const n = $('#nameInput').value.trim().slice(0, 16);
  if (n) store.set('name', n);
  return n || 'Player';
}

function initHome() {
  $('#nameInput').value = store.get('name', '');
  const q = new URLSearchParams(location.search);
  // Codes are typed on the home page: Join and Watch only show here for someone who came with a room's link or invite.
  const code = q.get('room') || q.get('join') || q.get('watch');
  if (code) { $('#codeInput').value = code.toUpperCase(); $('#joinRow').classList.remove('hidden'); $('#codeLink').style.display = 'none'; }
  $('#soloBtn').onclick = startSolo;
  $('#keepBtn').onclick = resumeSolo;
  $('#keepBtn').classList.toggle('hidden', !soloSave());
  if (soloSave()) $('#soloBtn').firstChild.textContent = 'New solo game';
  $('#tutorialBtn').onclick = startTutorial;
  $('#hostBtn').onclick = () => startHost();   // not startHost itself: the click event isn't a takeOver
  $('#joinBtn').onclick = () => startClient($('#codeInput').value.trim().toUpperCase());
  $('#watchBtn').onclick = () => startClient($('#codeInput').value.trim().toUpperCase(), { watch: true });
  $('#codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#joinBtn').click(); });
}

// ====================================================================== solo
function startSolo() {
  store.set('solo', null);
  app.mode = 'solo';
  app.seat = 0;
  document.body.classList.add('is-host');
  app.host = new GameHost({ onChange: () => hostChanged() });
  app.host.setSeat(0, { type: 'human', name: myName(), token: store.get('token'), connected: true, userId: account.user?.id || null });
  app.host.fillBots();
  app.host.start();
  show('game');
}

// A solo game is saved on this device as you play (pinochle.solo), so ▶️ Keep playing picks it up after a reload,
// or from the ▶️ Keep playing list on the site's home page.
function saveSolo(s) {
  if (s.phase === 'lobby' || (s.phase === 'gameOver' && s.series?.outcome)) { store.set('solo', null); return; }
  store.set('solo', s);
}
const soloSave = () => { const s = store.get('solo', null); return s && s.phase && s.phase !== 'lobby' && Array.isArray(s.seats) ? s : null; };
function resumeSolo() {
  const s = soloSave(); if (!s) { startSolo(); return; }
  app.mode = 'solo';
  app.seat = 0;
  document.body.classList.add('is-host');
  app.host = new GameHost({ onChange: () => hostChanged() });
  Object.assign(s.seats[0], { token: store.get('token'), connected: true });
  app.host.s = s;
  app.host.changed();
  show('game');
}

// ====================================================================== tutorial
function startTutorial() {
  app.mode = 'solo';
  app.seat = 0;
  app.tutorial = { page: 0, seat: 0 };
  app.prefs = { suggest: true, meld: true }; // not saved: your own settings come back after the tutorial
  document.body.classList.add('is-host', 'is-tutorial');
  app.host = new GameHost({ onChange: () => hostChanged(), botsPass: true, delays: { bot: 1500, trick: 2800 } });
  app.host.setSeat(0, { type: 'human', name: myName(), token: store.get('token'), connected: true, userId: null });
  app.host.fillBots();
  app.host.s.dealer = TUTORIAL_DEALER;
  app.host.rng = mulberry32(TUTORIAL_SEED);
  app.host.start();
  app.host.rng = Math.random;
  show('game');
}

function coachBoxHTML(info, floating) {
  return `<div class="coach-head"><span class="coach-badge">Tutorial${info.step ? ` · ${info.step}` : ''}</span><b>${info.title}</b>${floating ? `<button class="coach-min" data-coach-min title="Show or hide the tips">${app.tutorial.min ? '▾ Show' : '▴ Hide'}</button>` : ''}</div>
    <div class="coach-body">${info.body}</div>
    ${floating ? `<div class="coach-actions"><button class="btn small" data-coach-skip>Exit tutorial</button>${info.next ? `${app.tutorial.page > 0 ? '<button class="btn small" data-coach-back>Back</button>' : ''}<button class="btn small primary" data-coach-next>Next</button>` : ''}</div>` : ''}`;
}

function renderCoach(v) {
  const el = $('#coach');
  const info = app.tutorial ? coach(v, app.tutorial, app.host.s) : null;
  app.coachInfo = info;
  const floating = info && !info.inline;
  el.classList.toggle('hidden', !floating);
  el.classList.toggle('min', !!app.tutorial?.min);
  $('#actionBar').classList.toggle('coach-wait', !!info?.next);
  if (floating) {
    const html = coachBoxHTML(info, true);
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
}

// ====================================================================== host online
// takeOver = { code, seat, settings, bots }: the host left the end screen or the waiting room, so this device
// opens the same room again as the new host (🔁 rematch.js), in its own seat, with the computer players kept.
// open = { code, tries }: open this code from the start (a game night's room, or our own waiting room after a reload).
async function startHost(takeOver, open) {
  const btn = $('#hostBtn');
  btn.disabled = true;
  $('#homeMsg').textContent = '';
  if (takeOver) app.busy = true;
  try {
    let peer, code = (takeOver || open)?.code;
    for (let i = 0; i < (open?.tries || (takeOver || open ? 15 : 4)) && !peer; i++) {
      if (!takeOver && !open) code = randomCode();
      try { peer = await createPeer(hostPeerId(code)); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (takeOver || open) await new Promise((r) => setTimeout(r, 3000)); // the old host's page may still hold the code
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    if (takeOver) {
      // stop being a player in the old room
      const old = app.net; app.net = null;
      try { app.media?.stopAll(); } catch { /* */ }
      app.media = null;
      try { old?.close(); } catch { /* */ }
      Object.assign(app, { roster: [null, null, null, null], watchers: [], nextWatch: 4, view: null, pause: null, hold: null, lost: false });
      $('#overlay').dataset.html = '';
      const url = new URL(location.href); url.searchParams.set('room', code); history.replaceState(null, '', url);
    }
    // the address says ?host=CODE while this device hosts, so a reload of the waiting room opens it again (roomToOpen)
    { const url = new URL(location.href); for (const k of ['room', 'join']) url.searchParams.delete(k); url.searchParams.set('host', code); history.replaceState(null, '', url); }
    const seat = takeOver ? takeOver.seat : 0;
    app.mode = 'host'; app.seat = seat; app.peer = peer; app.code = code;
    document.body.classList.add('is-host');
    app.host = new GameHost({ onChange: () => hostChanged() });
    { const t = takeOver && okTurnTime(takeOver.settings?.turnTime) ? takeOver.settings.turnTime : store.get('turnTime', TURN_DEFAULT); app.host.s.settings.turnTime = okTurnTime(t) ? t : TURN_DEFAULT; }
    if (takeOver?.settings?.target) app.host.s.settings.target = takeOver.settings.target;
    resetClocks();
    app.host.setSeat(seat, { type: 'human', name: myName(), token: store.get('token'), connected: true, userId: account.user?.id || null });
    app.roster[seat] = { peerId: peer.id, cam: false, mic: false };
    for (const i of takeOver?.bots || []) if (i !== seat) app.host.addBot(i, false);
    app.oldSeats = takeOver?.seats || [];
    app.net = new NetHost(peer, code, {
      onJoin: hostOnJoin,
      onJoined: () => hostChanged(),
      onMessage: hostOnMessage,
      onLeave: hostOnLeave,
      onTaken: () => backup.replaced(),
    });
    setupMedia(peer);
    hostChanged();
  } catch (e) {
    if (takeOver) goHome(e.message || String(e));
    else $('#homeMsg').textContent = e.message || String(e);
  } finally { btn.disabled = false; app.busy = false; }
}

function hostOnJoin(conn, msg) {
  const g = app.host;
  const name = String(msg.name || 'Player').slice(0, 16);
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  let seat = g.seatOfToken(msg.token);
  // Coming back on another device (or to a resumed ⏸️ game): the same account, or the same guest name.
  if (seat < 0 && g.s.phase !== 'lobby' && !msg.watch) seat = g.s.seats.findIndex((x) => x.type === 'human' && !x.connected && (userId ? x.userId === userId : !x.userId && x.name === name));
  // 🔁 after a host handoff, a player from the last game gets their old seat back if it's free
  const old = g.s.phase === 'lobby' && !msg.watch ? (app.oldSeats || []).find((x) => (userId ? x.userId === userId : !x.userId && x.name === name)) : null;
  const free = g.s.phase === 'lobby'
    ? [old && g.s.seats[old.seat]?.type === 'open' ? old.seat : -1, g.s.seats.findIndex((x) => x.type === 'open'), g.s.seats.findIndex((x) => x.type === 'bot')].find((i) => i >= 0)
    : g.s.seats.findIndex((x) => x.type === 'bot');
  if (seat < 0 && (msg.watch || free === undefined || free < 0)) {
    // Spectator: sees the table (never anyone's cards) and can talk on camera/mic.
    const id = app.nextWatch++;
    app.watchers.push({ id, name, peerId: conn.peer, cam: false, mic: false, token: msg.token, userId });
    sysChat(`${name} is watching.`);
    setTimeout(() => app.media?.recall(conn.peer), 800);
    return { seat: id };
  }
  if (seat >= 0) {
    g.setSeat(seat, { connected: true, name, token: msg.token, userId: userId || g.s.seats[seat].userId || null });
  } else {
    seat = free; // an open seat in the lobby, or take over a computer player
    g.setSeat(seat, { type: 'human', name, token: msg.token, connected: true, userId });
  }
  app.roster[seat] = { peerId: conn.peer, cam: false, mic: false };
  sysChat(`${name} joined.`);
  setTimeout(() => app.media?.recall(conn.peer), 800);
  return { seat };
}

function watcherOf(id) { return app.watchers.find((w) => w.id === id); }

// A spectator takes a seat: any open seat in the lobby, or a computer player's seat at any time.
function watcherSit(w, to, conn) {
  const g = app.host;
  const x = g.s.seats[to];
  if (!x || !(x.type === 'bot' || (x.type === 'open' && g.s.phase === 'lobby'))) return false;
  g.s.seats[to] = { type: 'human', name: w.name, token: w.token, connected: true, userId: w.userId };
  app.roster[to] = { peerId: w.peerId, cam: w.cam, mic: w.mic };
  app.watchers = app.watchers.filter((y) => y !== w);
  if (conn) app.net.setSeat(conn, to);
  sysChat(`${w.name} sat down as ${SEAT_DIRS[to]}.`);
  hostChanged();
  return true;
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  const g = app.host;
  if (seat >= 4) {
    const w = watcherOf(seat);
    if (!w) return;
    if (msg.t === 'sit') { if (!watcherSit(w, Number(msg.seat), conn)) app.net.sendConn(conn, { t: 'error', error: 'That seat is not free.' }); }
    else if (msg.t === 'media') { w.cam = !!msg.cam; w.mic = !!msg.mic; hostChanged(); }
    else if (msg.t === 'chat') addChat({ seat, name: `${w.name} (watching)`, text: String(msg.text || '').slice(0, 200) });
    else if (msg.t === 'action') app.net.sendConn(conn, { t: 'error', error: 'You are watching. Take a free seat to play.' });
    return;
  }
  switch (msg.t) {
    case 'action': {
      const r = g.act(seat, msg.action || {});
      if (!r.ok) app.net.sendConn(conn, { t: 'error', error: r.error });
      break;
    }
    case 'sit': {
      const to = Number(msg.seat);
      if (g.s.phase !== 'lobby' || !(to >= 0 && to < 4) || g.s.seats[to].type === 'human') return;
      const from = g.s.seats[seat];
      g.s.seats[to] = { ...from };
      g.s.seats[seat] = { type: 'open', name: '', token: null, connected: false };
      app.roster[to] = app.roster[seat]; app.roster[seat] = null;
      app.net.setSeat(conn, to);
      hostChanged();
      break;
    }
    case 'media':
      if (app.roster[seat]) { app.roster[seat].cam = !!msg.cam; app.roster[seat].mic = !!msg.mic; }
      hostChanged();
      break;
    case 'chat':
      addChat({ seat, name: g.s.seats[seat].name, text: String(msg.text || '').slice(0, 200) });
      break;
    case 'pause': {
      const err = pauseAction(seat, !!msg.ok, !!msg.leave);
      if (err) app.net.sendConn(conn, { t: 'error', error: err });
      break;
    }
    default:
  }
}

function hostOnLeave(seat) {
  const g = app.host;
  if (seat >= 4) {
    const w = watcherOf(seat);
    app.watchers = app.watchers.filter((y) => y.id !== seat);
    if (w) sysChat(`${w.name} stopped watching.`);
    hostChanged();
    return;
  }
  const name = g.s.seats[seat].name;
  if (g.s.phase === 'lobby') g.setSeat(seat, { type: 'open', name: '', token: null, connected: false });
  else g.setSeat(seat, { connected: false });
  app.roster[seat] = null;
  sysChat(`${name} left${g.s.phase === 'lobby' ? '' : ' — the computer plays for them until they come back'}.`);
}


// ====================================================================== host tools, so nobody gets stuck
// The host picks a turn time limit in the lobby (2 minutes to start; it lives in the game's settings so
// everyone sees it). When a person's time runs out the computer makes that one bid or play for them, and
// on the meld and hand-result screens everyone still looking is moved on. From 👥 the host can take a
// player out: the computer plays their seat until they come back with the code (their seat is kept).
const autoState = (s) => JSON.stringify([s.gameId, s.round, s.phase, s.turn, s.bids?.length, s.played?.length, s.trick?.length]);
const humanWaiting = (g, seat) => seat !== null && seat !== undefined && !g.isAuto(seat);
const moveClock = new TurnClock({
  key: () => {
    const g = app.host; if (app.mode !== 'host' || !g?.s.settings.turnTime) return '';
    const s = g.s;
    if (!['bidding', 'trump', 'play'].includes(s.phase) || (s.phase === 'play' && s.trick.length === 4) || !humanWaiting(g, s.turn)) return '';
    return autoState(s);
  },
  seconds: () => app.host?.s.settings.turnTime || 0,
  onTimeUp: () => {
    const g = app.host, s = g?.s; if (!s || !humanWaiting(g, s.turn)) return;
    const seat = s.turn;
    sysChat(`⏱️ Time's up! The computer played for ${s.seats[seat].name}.`);
    g.autoMove(seat);
  },
});
const readyClock = new TurnClock({
  key: () => {
    const g = app.host; if (app.mode !== 'host' || !g?.s.settings.turnTime) return '';
    const s = g.s;
    return ['meld', 'roundEnd'].includes(s.phase) && [0, 1, 2, 3].some((i) => !s.ready.includes(i)) ? autoState(s) : '';
  },
  seconds: () => app.host?.s.settings.turnTime || 0,
  onTimeUp: () => {
    const g = app.host, s = g?.s; if (!s || !['meld', 'roundEnd'].includes(s.phase)) return;
    for (let i = 0; i < 4; i++) if (!s.ready.includes(i)) s.ready.push(i);
    sysChat("⏱️ Time's up! On to the next part.");
    g.maybeAdvanceReady(); g.changed();
  },
});
let clockEnds = { move: 0, ready: 0 };   // this device's clock times when things run out
const leftOf = (t) => (t ? Math.max(0, t - Date.now()) : 0);
function updateClocks() {
  if (app.mode !== 'host') return;
  if (holding()) { resetClocks(); return; }
  clockEnds = { move: moveClock.update(), ready: readyClock.update() };
}
function resetClocks() { moveClock.reset(); readyClock.reset(); clockEnds = { move: 0, ready: 0 }; }
const tools = new HostTools({
  before: $('#helperToggle'),
  code: () => app.code,
  rows: toolRows,
  kickText: () => (app.host?.s.phase === 'lobby' ? 'They leave the room.' : 'The computer plays for them until they come back with the code.'),
  onKick: kick,
});
function toolRows() {
  const g = app.host; if (app.mode !== 'host' || !g) return [];
  const s = g.s, lobby = s.phase === 'lobby';
  return s.seats.map((x, i) => [x, i]).filter(([x, i]) => i !== app.seat && x.type === 'human').map(([x, i]) => ({
    seat: i, name: x.name, avatar: avatarHTML(x.userId, esc(x.name.slice(0, 2).toUpperCase())), canKick: lobby || x.connected,
    status: lobby ? 'in the room' : !x.connected ? '🤖 the computer plays for them until they come back'
      : s.turn === i && ['bidding', 'trump', 'play'].includes(s.phase) ? '👉 their turn'
      : ['meld', 'roundEnd'].includes(s.phase) && !s.ready.includes(i) ? '👀 still looking' : '🙂 here',
  }));
}
function kick(i) {
  const g = app.host; if (app.mode !== 'host' || !g || i === app.seat || g.s.seats[i]?.type !== 'human') return;
  const name = g.s.seats[i].name;
  app.net.kick(i, { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' });
  app.roster[i] = null;
  if (g.s.phase === 'lobby') { g.setSeat(i, { type: 'open', name: '', token: null, connected: false }); sysChat(`${name} was taken out.`); return; }
  sysChat(`🤖 ${name} is out. The computer plays for them until they come back.`);
  g.setSeat(i, { connected: false });
}
function renderHostTools() {
  const v = app.view;
  tools.show(app.mode === 'host' && !!v && v.phase !== 'lobby');
  tools.refresh();
  if (!v || app.mode === 'solo' || isWatching()) { tools.clock(0); return; }
  if (['bidding', 'trump', 'play'].includes(v.phase) && v.turn !== null && clockEnds.move) tools.clock(clockEnds.move, v.turn === app.seat ? 'Your turn' : seatName(v, v.turn));
  else if (['meld', 'roundEnd'].includes(v.phase) && !v.ready.includes(app.seat)) tools.clock(clockEnds.ready, v.phase === 'meld' ? 'Play cards in' : 'Next hand in');
  else tools.clock(0);
}
// What the turn time limit means, for the pop-up when someone taps it in the waiting room.
const TURN_TIME_HELP = 'How long each player gets for a turn. When the time runs out, the computer makes that one move for them (a bid, picking trump or playing a card). On the meld and score screens, everyone still looking is moved on. So nobody is left waiting. “∞ None” means there is no time limit.';
function renderTurnTime(v) {
  const el = $('#turnTimeRow'); if (!el) return;
  const cur = v.settings.turnTime ?? 0;
  const label = (TURN_TIMES.find((o) => o[0] === cur) || [, '?'])[1];
  el.innerHTML = app.mode === 'host'
    ? `<span class="muted">${tip('⏱️ Time for each turn:', TURN_TIME_HELP, '⏱️ Time for each turn')}</span>${TURN_TIMES.map(([t, l]) => `<button class="btn small ${cur === t ? 'primary' : ''}" data-turntime="${t}">${l}</button>`).join('')}<button class="btn small" data-people>👥 Players</button>
       <span class="muted" style="flex-basis:100%">When time runs out, the computer plays that turn. 👥 lets you take out someone who's stuck.</span>`
    : settingsList([{ label: '⏱️ Time for each turn', value: label, text: TURN_TIME_HELP }], '');
}

function addChat(entry) {
  app.chat.push(entry);
  if (app.chat.length > 100) app.chat.shift();
  if (app.mode === 'host' && app.net) app.net.broadcast({ t: 'chat', entry });
  renderChat();
  if (entry.seat !== undefined && entry.seat !== app.seat && !$('#side').classList.contains('open') && $('.tab.active')?.dataset.tab !== 'chat') toast(`${entry.name}: ${entry.text}`);
}
function sysChat(text) { addChat({ sys: true, text }); }

function hostChanged() {
  const g = app.host;
  if (app.mode === 'host') { checkAllBack(); app.hold = holding() ? holdPeople() : null; }
  if (app.mode === 'solo' && !app.tutorial) saveSolo(g.s);
  updateClocks();
  if (app.mode === 'host' && app.net) {
    const watchers = app.watchers.map(({ id, name, peerId, cam, mic }) => ({ id, name, peerId, cam, mic }));
    const clocks = { move: leftOf(clockEnds.move), ready: leftOf(clockEnds.ready) };
    app.net.broadcast((seat) => ({ t: 'state', seat, view: g.view(seat), roster: app.roster, watchers, code: app.code, clocks, pause: app.pause || null, hold: app.hold || null, hostSeat: app.seat }));
    backup.send();
  }
  app.view = g.view(app.seat);
  usageGame(app.view?.gameId, 'start'); // counts each game once for the 📈 Usage page
  render();
}

// ====================================================================== client
async function startClient(code, { watch = false } = {}) {
  $('#homeMsg').textContent = '';
  if (!/^[A-Z0-9]{5}$/.test(code)) { $('#homeMsg').textContent = 'Enter the 5-letter game code.'; return; }
  const btn = $('#joinBtn');
  btn.disabled = true;
  try {
    const peer = await createPeer();
    app.peer = peer; app.code = code; app.mode = 'client';
    document.body.classList.remove('is-host');
    const net = new NetClient(peer, code, {
      name: myName(), token: store.get('token'), userId: account.user?.id || null, watch,
      onMessage: clientOnMessage,
      onClose: () => clientClosed(net),
    });
    app.net = net;
    await net.connect();
    setupMedia(peer);
    const url = new URL(location.href); url.searchParams.set('room', code); url.searchParams.delete('host'); history.replaceState(null, '', url);
  } catch (e) {
    $('#homeMsg').textContent = e.message || String(e);
    app.mode = null;
  } finally { btn.disabled = false; }
}

// The link to the host closed.
function clientClosed(net) {
  if (app.pause?.saved) { closePaused(); return; }
  if (app.mode !== 'client' || app.net !== net) return;
  if (again.hostGone()) return;  // 🔁 the host left the end screen or the waiting room, and this device opens the room
  // someone else is opening the room (🔁 ⭐), or this device lost the internet: keep trying to get back in
  app.lost = true; retries = 0; autoReconnect(); render();
}
// 🔁 While the next host opens the room again, keep trying to join it (with this device's same name and token).
let retryTimer = 0, retries = 0;
function autoReconnect() {
  clearTimeout(retryTimer);
  if (!app.lost || retries >= 40) return;
  retryTimer = setTimeout(async () => {
    if (!app.lost) return;
    retries++;
    if (await backup.takeOver()) return;   // ⭐ the host is gone and I'm the backup
    await rejoin();
    if (app.lost) autoReconnect(); else retries = 0;
  }, backup.wait());
}
async function rejoin() {
  if (app.busy || app.mode !== 'client') return;
  app.busy = true;
  let peer = null;
  try {
    peer = await createPeer();
    const net = new NetClient(peer, app.code, {
      name: myName(), token: store.get('token'), userId: account.user?.id || null,
      onMessage: clientOnMessage, onClose: () => clientClosed(net),
    });
    await net.connect();
    if (app.mode !== 'client' || !app.lost) { net.close(); return; }
    const old = app.net;
    app.net = net; app.peer = peer; app.lost = false;
    try { app.media?.stopAll(); } catch { /* */ }
    try { old?.close(); } catch { /* */ }
    setupMedia(peer);
    showLobbyMsg('');
  } catch (e) {
    try { peer?.destroy(); } catch { /* */ }
  } finally { app.busy = false; }
}
// Leave the room and go to the start screen (without reloading), with a note.
function goHome(t) {
  clearTimeout(retryTimer); retries = 99; app.lost = false;
  try { app.media?.stopAll(); } catch { /* */ }
  app.media = null;
  const net = app.net; app.net = null;
  app.mode = null; app.view = null; app.seat = 0;
  try { net?.close(); } catch { /* */ }
  document.body.classList.remove('is-host');
  $('#overlay').dataset.html = '';
  const url = new URL(location.href); url.searchParams.delete('host'); url.searchParams.delete('room'); url.searchParams.delete('join'); history.replaceState(null, '', url);
  show('home');
  $('#homeMsg').textContent = t || '';
}

function clientOnMessage(msg) {
  if (backup.fromHost(msg)) return;
  if (reacts.fromHost(msg) || again.fromHost(msg)) return;
  switch (msg.t) {
    case 'welcome':
      if (msg.seat >= 4 && app.seat === 0 && !app.toldWatching) { app.toldWatching = true; toast('You are watching. You can talk on camera and mic, and take a seat if one opens up.', 6000); }
      app.seat = msg.seat; break;
    case 'state':
      app.seat = msg.seat; app.view = msg.view; app.roster = msg.roster; app.watchers = msg.watchers || []; app.code = msg.code; app.hostSeat = msg.hostSeat ?? 0;
      usageGame(app.view?.gameId, 'join');
      { const c = msg.clocks || {}, at = (ms) => (ms ? Date.now() + ms : 0); clockEnds = { move: at(c.move), ready: at(c.ready) }; }
      app.pause = msg.pause || null; app.hold = msg.hold || null;
      if (app.pause?.saved) setTimeout(closePaused, 1200);
      render();
      break;
    case 'error':
      toast(msg.error, 5000);
      if (msg.fatal) { clearTimeout(retryTimer); app.lost = false; $('#homeMsg').textContent = msg.error; show('home'); app.mode = null; }
      break;
    case 'chat': app.chat.push(msg.entry); renderChat();
      if (msg.entry.seat !== undefined && msg.entry.seat !== app.seat && $('.tab.active')?.dataset.tab !== 'chat') toast(`${msg.entry.name}: ${msg.entry.text}`);
      break;
    default:
  }
}

// ====================================================================== actions
function send(action) {
  if (isWatching()) { toast('You are watching. Take a free seat to play.'); return; }
  if (app.mode === 'client') { app.net.send({ t: 'action', action }); return; }
  const r = app.host.act(app.seat, action);
  if (!r.ok) toast(r.error, 4500);
}

// ====================================================================== media
function setupMedia(peer) {
  app.media = new Media(() => { renderVideos(); renderMediaButtons(); });
  app.media.attach(peer);
}
async function toggleMedia(kind) {
  if (!app.media) { toast('Camera and mic are for online games.'); return; }
  const want = { cam: app.media.cam, mic: app.media.mic };
  want[kind] = !want[kind];
  try { await app.media.set(want); } catch (e) { toast(e.message, 6000); }
  if (app.mode === 'client') app.net.send({ t: 'media', cam: app.media.cam, mic: app.media.mic });
  else if (app.mode === 'host') { app.roster[app.seat] = { ...app.roster[app.seat], cam: app.media.cam, mic: app.media.mic }; hostChanged(); }
  renderMediaButtons();
  renderVideos();
}
function renderMediaButtons() {
  const online = app.mode === 'host' || app.mode === 'client';
  $$('[data-media]').forEach((b) => {
    b.classList.toggle('hidden', !online);
    const on = app.media?.[b.dataset.media];
    b.classList.toggle('on', !!on);
    b.classList.toggle('off', !on);
    if (b.classList.contains('btn')) b.textContent = b.dataset.media === 'cam' ? (on ? '📷 Camera is on' : '📷 Turn on camera') : (on ? '🎤 Mic is on' : '🔇 Turn on mic');
    else b.textContent = b.dataset.media === 'cam' ? (on ? '📷' : '🚫') : (on ? '🎤' : '🔇');
  });
}
const videoEls = new Map(); // seat -> <video>
function renderVideos() {
  if (!app.view) return;
  const lobby = app.view.phase === 'lobby';
  for (let seat = 0; seat < 4; seat++) {
    const rel = (seat - pov() + 4) % 4;
    const av = lobby ? $(`.lseat[data-seat="${seat}"] .avatar`) : $(`.plate[data-rel="${rel}"] .avatar`);
    if (!av) { const v = videoEls.get(seat); if (v && lobby) { v.remove(); } continue; }
    let stream = null; const r = app.roster?.[seat];
    if (seat === app.seat) stream = app.media?.cam ? app.media.local : null;
    else if (r && r.peerId && app.media) stream = app.media.remote.get(r.peerId) || null;
    const hasVideo = !!(stream && stream.getVideoTracks().length && (seat === app.seat || r?.cam));
    let v = videoEls.get(seat);
    if (stream) {
      if (!v) {
        v = document.createElement('video');
        v.autoplay = true; v.playsInline = true; v.setAttribute('playsinline', '');
        videoEls.set(seat, v);
      }
      v.muted = seat === app.seat; // never play your own audio back
      v.classList.toggle('mirror', seat === app.seat);
      if (v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
      if (v.parentElement !== av) { av.appendChild(v); v.play().catch(() => {}); }
      v.style.display = hasVideo ? '' : 'none';
    } else if (v) { v.srcObject = null; v.remove(); videoEls.delete(seat); }
    av.classList.toggle('has-video', hasVideo);
    let dot = av.querySelector('.mic-dot');
    const micOn = seat === app.seat ? app.media?.mic : r?.mic;
    if (micOn && !dot) { dot = document.createElement('span'); dot.className = 'mic-dot'; dot.textContent = '🎤'; av.appendChild(dot); }
    if (!micOn && dot) dot.remove();
  }
  renderWatchers();
  if (app.media && app.roster) app.media.setTargets([...app.roster.map((r) => r?.peerId), ...app.watchers.map((w) => w.peerId)]);
}

// Spectators: small tiles with their camera (or initials) along the side of the table.
const watchVideoEls = new Map(); // watcher id -> <video>
function renderWatchers() {
  const v = app.view;
  const lobby = v?.phase === 'lobby';
  const box = lobby ? $('#lobbyWatchers') : $('#gameWatchers');
  const other = lobby ? $('#gameWatchers') : $('#lobbyWatchers');
  other.innerHTML = ''; other.classList.add('hidden');
  const list = app.watchers || [];
  box.classList.toggle('hidden', !list.length);
  const ids = new Set(list.map((w) => w.id));
  for (const [id, el] of watchVideoEls) if (!ids.has(id)) { el.srcObject = null; el.remove(); watchVideoEls.delete(id); }
  // build / reuse tiles
  const tiles = new Map([...box.querySelectorAll('.wtile')].map((t) => [Number(t.dataset.id), t]));
  for (const [id, t] of tiles) if (!ids.has(id)) t.remove();
  if (list.length && !box.querySelector('.wlabel')) box.insertAdjacentHTML('afterbegin', '<div class="wlabel">👁 Watching</div>');
  for (const w of list) {
    let t = tiles.get(w.id);
    if (!t) {
      t = document.createElement('div'); t.className = 'wtile'; t.dataset.id = w.id;
      t.innerHTML = '<div class="avatar wav"><span class="initials"></span></div><div class="wname"></div>';
      box.appendChild(t);
    }
    const me = w.id === app.seat;
    $('.initials', t).textContent = w.name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map((x) => x[0]).join('').slice(0, 2).toUpperCase() || '?';
    $('.wname', t).textContent = w.name + (me ? ' (you)' : '') + (w.mic || (me && app.media?.mic) ? ' 🎤' : '');
    const stream = me ? (app.media?.cam ? app.media.local : null) : app.media?.remote.get(w.peerId) || null;
    const av = $('.avatar', t);
    const hasVideo = !!(stream && stream.getVideoTracks().length && (me || w.cam));
    let el = watchVideoEls.get(w.id);
    if (stream) {
      if (!el) { el = document.createElement('video'); el.autoplay = true; el.playsInline = true; el.setAttribute('playsinline', ''); watchVideoEls.set(w.id, el); }
      el.muted = me;
      el.classList.toggle('mirror', me);
      if (el.srcObject !== stream) { el.srcObject = stream; el.play().catch(() => {}); }
      if (el.parentElement !== av) { av.appendChild(el); el.play().catch(() => {}); }
      el.style.display = hasVideo ? '' : 'none';
    } else if (el) { el.srcObject = null; el.remove(); watchVideoEls.delete(w.id); }
    av.classList.toggle('has-video', hasVideo);
  }
}

// ====================================================================== render
function render() {
  const v = app.view;
  if (!v) return;
  renderMediaButtons();
  renderHostTools();
  if (v.phase === 'lobby') { renderLobby(v); show('lobby'); renderVideos(); return; }
  show('game');
  if (app.showLast && v.trick && v.trick.length && app.prevTrickLen !== v.trick.length) app.showLast = false;
  app.prevTrickLen = v.trick ? v.trick.length : 0;
  if (v.phase === 'gameOver' && account.user && !app.reported?.has(v.gameId)) {
    (app.reported ||= new Set()).add(v.gameId);
    reportGame(v, app.mode === 'solo' ? 'solo' : 'online').then((ok) => { if (ok) toast('Game saved to your stats.'); });
  }
  // ⏱ the host sends how long the online game took (one game to the target), so the waiting room's time guess learns.
  // A resumed ⏸️ game's clock includes the time it was paused, so that one isn't sent.
  if (app.mode === 'host' && v.phase === 'gameOver' && v.gameId) {
    logGameLength('pinochle', v.gameId, lengthGuess(v.settings, v.seats.filter((x) => x.type === 'human').length), v.startedAt, { skip: v.gameId === app.resumedGame });
  }
  renderTop(v);
  renderPlates(v);
  renderTrick(v);
  renderAction(v);
  renderHand(v);
  renderHelper(v);
  renderScores(v);
  renderCoach(v);
  renderOverlay(v);
  renderVideos();
  renderPause();
}

function seatName(v, seat) { return v.seats[seat]?.name || SEAT_DIRS[seat]; }
function teamLabel(v, t) { return `${seatName(v, t)} & ${seatName(v, t + 2)}`; }
function shareUrl() {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('room', app.code);
  const q = new URLSearchParams(location.search);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) if (q.get(k)) u.searchParams.set(k, q.get(k));
  return u.toString();
}

// ⏱ How long one game (to the target score) takes (pinochle/js/gametime.js learns from real games and fixes this guess).
// A hand: bidding, meld, 12 tricks (each person plays 12 cards at about 7 seconds, less with a short turn timer;
// computers about 1 second), plus the meld and score screens. A game to 100 takes about 6 hands (a team gets about 20 a hand).
function lengthGuess(settings, people) {
  const turn = settings?.turnTime || 0, target = settings?.target || 100;
  const playSec = turn ? Math.min(7, turn / 4) : 7;
  const handSec = people * (12 + 2) * playSec + (4 - people) * (12 + 2) * 1 + 12 * 1.6 + 40;
  const hands = Math.max(2, target / 17);
  const handMin = handSec / 60;
  return {
    minutes: hands * handMin, players: 4,
    key: `people=${people}|target=${target}|turn=${turn}`,
    how: `One game to ${target} is about ${Math.round(hands)} hands of about ${Math.max(1, Math.round(handMin))} min each with ${people} ${people === 1 ? 'person' : 'people'} and ${4 - people} ${4 - people === 1 ? 'computer' : 'computers'}. A match is two games, so a whole match takes about twice as long.`,
  };
}

function renderLobby(v) {
  $('#roomCode').textContent = app.code || '';
  $('#shareLink').value = shareUrl();
  const isHost = app.mode === 'host';
  $$('.lseat').forEach((el) => {
    const seat = Number(el.dataset.seat);
    const x = v.seats[seat];
    el.className = `lseat team${teamOf(seat)}${seat === app.seat ? ' me' : ''}`;
    let body = `<div class="dir">${SEAT_DIRS[seat]} · Team ${teamOf(seat) + 1}</div>`;
    if (x.type === 'open') {
      body += '<div class="who muted">Open seat</div><div class="row">';
      body += `<button class="btn small" data-sit="${seat}">Sit here</button>`;
      if (isHost) body += `<button class="btn small" data-bot="${seat}">+ Computer</button>`;
      body += '</div>';
    } else if (x.type === 'bot') {
      body += `<div class="who">${esc(x.name)}</div><div class="row">`;
      body += `<button class="btn small" data-sit="${seat}">Sit here</button>`;
      if (isHost) body += `<button class="btn small" data-unbot="${seat}">Remove</button>`;
      body += '</div>';
    } else {
      const r = app.roster?.[seat];
      wantAvatars([x.userId]);
      body += `<div class="avatar"><span class="initials">${avatarHTML(x.userId, esc(x.name.slice(0, 2).toUpperCase()), '100%')}</span></div><div class="who">${esc(x.name)}${seat === app.seat ? ' (you)' : ''}</div>${x.userId ? '<div class="acctbadge">✓ stats tracked</div>' : ''}<div class="muted">${seat === hostSeat() && app.mode !== 'solo' ? 'Host' : 'Player'} ${r?.cam ? '📷' : ''}${r?.mic ? '🎤' : ''}</div>`;
    }
    el.innerHTML = body;
  });
  const help = $('#lobbyHelp');
  if (help && help.dataset.code !== app.code) { help.innerHTML = lobbyHelpButton() + inviteButton(app.code); help.dataset.code = app.code; }
  { const el = $('#changeCode'), html = changeCodeButton(); if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } }
  // open seats are counted as people (the host is waiting for friends); computer seats play fast
  const tm = $('#lobbyTime');
  if (tm) tm.innerHTML = timeEstimate('pinochle', lengthGuess(v.settings, v.seats.filter((x) => x.type !== 'bot').length));
  renderTurnTime(v);
  // 🔁 the host left the waiting room: the next player is opening it again
  const lost = app.lost && online() ? again.lostHTML(esc) || backup.lostHTML() || '<h2>📡 Lost the connection</h2><p>Trying to get back in…</p><div class="actions"><button class="btn" data-again="quit">🚪 Leave</button></div>' : '';
  const box = $('#lobbyLost');
  if (box && box.dataset.html !== lost) { box.innerHTML = lost; box.dataset.html = lost; box.classList.toggle('hidden', !lost); }
  const full = v.seats.every((x) => x.type !== 'open');
  $('#startGame').disabled = !full;
  $('#startGame').title = full ? '' : 'Fill all four seats (invite friends or add computers)';
}

function showLobbyMsg(m) { $('#lobbyMsg').textContent = m; }

// "Game 1 of 2", or "Game 2 of 2 · Alice & Bob won game 1"
function seriesLabel(v, long = false) {
  const sr = v.series;
  if (!sr) return '';
  let txt = `<span class="serieschip">Game ${sr.game} of 2</span>`;
  const g1 = sr.results[0];
  if (sr.game === 2 && g1) txt += ` ${long ? '' : '· '}<span class="t${g1.winner}">${esc(teamLabel(v, g1.winner))}</span> won game 1${long ? ` (${g1.scores[g1.winner]}–${g1.scores[1 - g1.winner]}${g1.scores[g1.winner] < g1.scores[1 - g1.winner] ? ', bidders out' : ''})` : ''}`;
  return txt;
}

function renderTop(v) {
  $('#scoreBox').innerHTML = [0, 1].map((t) => `<div class="sc" style="border-color:var(--t${t})" title="${esc(teamLabel(v, t))}">${isWatching() ? `Team ${t + 1}` : t === teamOf(app.seat) ? 'Us' : 'Them'}<b>${v.scores[t]}</b></div>`).join('');
  let info = `${seriesLabel(v)} · Hand ${v.round} · Dealer: <b>${esc(seatName(v, v.dealer))}</b>`;
  if (v.highBid && v.phase !== 'bidding') info += ` · Bid <b>${v.highBid}</b> by ${esc(seatName(v, v.highSeat))}`;
  if (v.trump !== null && v.trump !== undefined) info += ` · Trump <span class="trumpbig ${isRed(v.trump) ? 'red' : ''}" style="${isRed(v.trump) ? 'color:#ff8a80' : ''}">${SUIT_SYMBOLS[v.trump]}</span>`;
  $('#roundInfo').innerHTML = info;
}

function lastBidOf(v, seat) {
  if (!v.bids) return null;
  const b = v.bids.filter((x) => x.seat === seat);
  return b.length ? b[b.length - 1] : null;
}

function renderPlates(v) {
  wantAvatars(v.seats.map((x) => x.userId));
  for (let seat = 0; seat < 4; seat++) {
    const rel = (seat - pov() + 4) % 4;
    const el = $(`.plate[data-rel="${rel}"]`);
    if (!el.dataset.built) {
      el.innerHTML = '<div class="avatar"><span class="initials"></span></div><div class="pinfo"><div class="pname"></div><div class="pstat"></div></div><div class="bubble hidden"></div>';
      el.dataset.built = '1';
    }
    const x = v.seats[seat];
    el.className = `plate team${teamOf(seat)}${v.turn === seat && ['bidding', 'trump', 'play'].includes(v.phase) ? ' turn' : ''}`;
    el.dataset.seat = seat;
    const ini = (x.name || SEAT_DIRS[seat]).replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
    $('.initials', el).innerHTML = avatarHTML(x.userId, esc(ini), '100%');
    let nm = esc(x.name || SEAT_DIRS[seat]);
    if (seat === app.seat) nm += ' (you)';
    if (seat === v.dealer) nm += ' <span class="chip" title="Dealer">D</span>';
    if (x.type === 'human' && !x.connected) nm += ' <span class="chip dim" title="Disconnected — computer is playing">away</span>';
    $('.pname', el).innerHTML = nm;
    const stat = [];
    if (v.phase === 'bidding') {
      const b = lastBidOf(v, seat);
      stat.push(b ? (b.amount ? `Bid ${b.amount}` : 'Pass') : (v.turn === seat ? 'Thinking…' : '—'));
    } else {
      if (seat === v.highSeat) stat.push(`<span class="chip">Bid ${v.highBid}</span>`);
      if (v.melds) stat.push(`Meld ${v.melds[seat].total}`);
      if (v.tricksWon && v.phase !== 'trump') stat.push(`${v.tricksWon[seat]} tr`);
      if (v.phase === 'trump' && seat !== v.highSeat) { const b = lastBidOf(v, seat); stat.push(b && b.amount ? `Bid ${b.amount}` : 'Pass'); }
    }
    $('.pstat', el).innerHTML = stat.join(' · ');
    // speech bubble for the latest bid
    const bub = $('.bubble', el);
    const lb = v.phase === 'bidding' && v.bids?.length && v.bids[v.bids.length - 1].seat === seat ? v.bids[v.bids.length - 1] : null;
    if (lb) { bub.textContent = lb.amount ? lb.amount : 'Pass'; bub.classList.remove('hidden'); } else bub.classList.add('hidden');
  }
}

function cardHTML(c, cls = '') {
  const s = suitOf(c);
  const r = RANKS[rankOf(c)];
  return `<div class="card ${isRed(s) ? 'red' : ''} ${cls}" data-card="${c}" title="${cardName(c)}"><span class="tl">${r}<br>${SUIT_SYMBOLS[s]}</span><span class="mid">${SUIT_SYMBOLS[s]}</span><span class="br">${r}<br>${SUIT_SYMBOLS[s]}</span></div>`;
}

function renderTrick(v) {
  $$('.tslot').forEach((t) => { t.innerHTML = ''; t.classList.remove('win'); });
  let msg = '';
  let trick = v.trick || [];
  let winner = null;
  const lt = v.lastTrick;
  const canShowLast = v.phase === 'play' && lt && lt.cards && v.trick.length < 4;
  if (!canShowLast) app.showLast = false;
  $('#lastTrickToggle').classList.toggle('hidden', v.phase !== 'play');
  $('#lastTrickToggle').disabled = !canShowLast;
  $('#lastTrickToggle').title = canShowLast ? 'Show the cards of the last trick' : 'No trick has been taken yet';
  $('#lastTrickToggle').classList.toggle('on', !!app.showLast);
  $('#lastTrickToggle').textContent = app.showLast ? '✕ Back to this trick' : '↺ Last trick';
  $('#trick').classList.toggle('showing-last', !!app.showLast);
  $('#lastTrickTag').classList.toggle('hidden', !app.showLast);
  if (app.showLast) {
    trick = lt.cards;
    winner = lt.winner;
    $('#lastTrickTag').textContent = `Last trick: ${seatName(v, lt.winner)} took it`;
  }
  if (trick.length === 4 && !app.showLast) {
    // find winner for highlight
    const w = winnerOf(trick, v.trump);
    winner = trick[w].seat;
    msg = '';
  }
  for (const t of trick) {
    const rel = (t.seat - pov() + 4) % 4;
    const slot = $(`.tslot[data-rel="${rel}"]`);
    slot.innerHTML = cardHTML(t.card, suitOf(t.card) === v.trump ? 'trumpc' : '');
    if (t.seat === winner) slot.classList.add('win');
  }
  if (v.phase === 'bidding') {
    msg = v.turn === app.seat ? 'Your bid' : `${esc(seatName(v, v.turn))} is bidding…`;
    if (v.highBid) msg += `<br><span style="font-size:1.6em">${v.highBid}</span><br><small>high bid · ${esc(seatName(v, v.highSeat))}</small>`;
  } else if (v.phase === 'trump') {
    msg = v.turn === app.seat ? `You won the bid at ${v.highBid}!<br>Name trump.` : `${esc(seatName(v, v.highSeat))} won at ${v.highBid}<br>and is naming trump…`;
  } else if (v.phase === 'play' && trick.length === 0) {
    msg = v.turn === app.seat ? 'Your lead' : '';
  }
  $('#centerMsg').innerHTML = trick.length || !msg || app.showLast ? '' : `<div>${msg}</div>`;
}

function winnerOf(trick, trump) {
  let w = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[w].card, b = trick[i].card;
    if (suitOf(b) === suitOf(a) && rankOf(b) > rankOf(a)) w = i;
    else if (suitOf(b) === trump && suitOf(a) !== trump) w = i;
  }
  return w;
}

function myMeldNow(v) {
  if (!v.hand) return null;
  if (v.melds && v.melds[app.seat]) return v.melds[app.seat];
  return calcMeld(v.hand, v.trump ?? null);
}

function renderHand(v) {
  const el = $('#hand');
  const hand = v.hand || [];
  const playing = v.phase === 'play' && v.turn === app.seat && v.legal;
  el.classList.toggle('playing', !!playing);
  const meldSet = new Set(app.prefs.meld && v.phase !== 'play' ? (myMeldNow(v)?.melds || []).flatMap((m) => m.cards) : []);
  if (!playing) app.selected = null;
  let html = '';
  let prevSuit = null;
  for (const c of hand) {
    if (prevSuit !== null && suitOf(c) !== prevSuit) html += '<span class="gap"></span>';
    prevSuit = suitOf(c);
    const cls = [];
    if (playing && v.legal.includes(c)) cls.push('legal');
    if (meldSet.has(c)) cls.push('meldhl');
    if (suitOf(c) === v.trump) cls.push('trumpc');
    if (app.selected === c) cls.push('sel');
    html += cardHTML(c, cls.join(' '));
  }
  el.innerHTML = html;
}

function onHandClick(e) {
  const cardEl = e.target.closest('.card');
  if (!cardEl) return;
  const v = app.view;
  const c = Number(cardEl.dataset.card);
  if (!(v.phase === 'play' && v.turn === app.seat && v.legal)) return;
  if (!v.legal.includes(c)) {
    toast(illegalReason(v, c));
    return;
  }
  const touch = e.pointerType === 'touch' || (e.pointerType === undefined && matchMedia('(hover: none)').matches);
  if (touch && app.selected !== c) { app.selected = c; renderHand(v); return; }
  app.selected = null;
  send({ type: 'play', card: c });
}

function illegalReason(v, c) {
  const led = v.trick.length ? suitOf(v.trick[0].card) : null;
  if (led === null) return 'You can lead any card.';
  const hasLed = v.hand.some((x) => suitOf(x) === led);
  if (hasLed && suitOf(c) !== led) return `You must follow suit (${SUIT_NAMES[led]}).`;
  if (hasLed) return 'You must play a card that wins the trick if you can.';
  if (suitOf(c) !== v.trump) return `You're out of ${SUIT_NAMES[led]} — you must trump.`;
  return 'You must over-trump if you can.';
}

function renderAction(v) {
  const bar = $('#actionBar');
  let html = '';
  if (isWatching()) {
    html += '<span class="prompt">👁 You are watching</span>';
    v.seats.forEach((x, i) => { if (x.type === 'bot') html += `<button class="btn small" data-takeseat="${i}">Play ${esc(SEAT_DIRS[i])}'s seat</button>`; });
  } else if (v.phase === 'bidding' && v.turn === app.seat) {
    const min = v.minBid;
    const sug = app.prefs.suggest ? suggestBid(v.hand, app.seat, v.dealer, v.bids, { scores: v.scores, target: v.settings.target }) : null;
    const amounts = [];
    for (let a = min; a <= min + 90 && amounts.length < 8; a += 10) amounts.push(a);
    if (sug?.amount && !amounts.includes(sug.amount)) amounts.push(sug.amount);
    if (!amounts.includes(350) && min <= 350) amounts.push(350);
    amounts.sort((a, b) => a - b);
    html += '<span class="prompt">Your bid:</span>';
    html += `<button class="btn" data-pass ${v.canPass ? '' : 'disabled title="Everyone passed — dealer must take it"'}>Pass${sug && sug.action === 'pass' ? ' ★' : ''}</button>`;
    html += '<div class="bidchips">' + amounts.map((a) => `<button class="btn bidchip ${sug?.amount === a ? 'suggested' : ''}" data-bid="${a}">${a}${sug?.amount === a ? ' ★' : ''}</button>`).join('') + '</div>';
    html += `<div class="bid-custom"><input type="number" id="customBid" min="${min}" step="10" value="${Math.max(min, sug?.amount || min)}"><button class="btn" data-custom>Bid</button></div>`;
  } else if (v.phase === 'trump' && v.turn === app.seat) {
    const ev = evaluateHand(v.hand);
    html += '<span class="prompt">Name trump:</span>';
    for (let s = 0; s < 4; s++) {
      const e = ev.suits[s];
      const best = app.prefs.suggest && ev.best.suit === s;
      html += `<button class="btn suitbtn ${isRed(s) ? 'red' : ''} ${best ? 'bidchip suggested' : ''}" data-trump="${s}">${SUIT_SYMBOLS[s]}<small>${e.len} cards${app.prefs.meld ? ` · meld ${e.meld}` : ''}</small></button>`;
    }
  } else if (v.phase === 'play' && v.turn === app.seat && v.legal) {
    html += `<span class="prompt">${v.trick.length ? 'Your play' : 'Your lead'} — ${matchMedia('(hover: none)').matches ? 'tap a card, tap again to play' : 'click a card'}</span>`;
  } else if (v.phase === 'play' && v.trick.length === 4) {
    const w = v.trick[winnerOf(v.trick, v.trump)].seat;
    html += `<span class="prompt">${esc(seatName(v, w))} takes it</span>`;
  }
  bar.innerHTML = html;
}

function meldListHTML(m, trump) {
  if (!m.melds.length) return '<div class="muted">No meld.</div>';
  return m.melds.map((x) => `<div class="meldline"><div><div>${esc(x.name)}</div><div class="mcards">${x.cards.map((c) => cardHTML(c, 'mini')).join('')}</div></div><div class="pts">${x.points}</div></div>`).join('');
}

function renderHelper(v) {
  const body = $('#helperBody');
  let html = '';
  if (isWatching()) {
    body.innerHTML = '<div class="hbox"><h4>You are watching</h4><div class="muted">You can see the table, the meld and the score, but nobody\'s cards. Use the 📷 and 🎤 buttons to talk with the players, and Table talk to chat. If a computer player\'s seat is free, you can take it from the bar under the table.</div></div>';
    return;
  }
  const hand = v.hand || [];
  const pos = bidPosition(app.seat, v.dealer);
  const posNames = ['1st to bid (left of dealer) — your bid signals your partner', '2nd to bid (dealer\'s partner) — your bid signals the dealer', '3rd to bid (right of dealer) — bid to win, using partner\'s signal', 'Dealer — you bid last'];

  if (app.prefs.suggest && v.phase === 'bidding') {
    const s = suggestBid(hand, app.seat, v.dealer, v.bids, { scores: v.scores, target: v.settings.target });
    const mine = v.turn === app.seat;
    const already = v.bids.some((b) => b.seat === app.seat);
    html += `<div class="hbox suggest"><h4><span>${already ? 'Your bid is in' : mine ? 'Suggested bid' : 'Suggestion so far'}</span></h4>`;
    html += `<div class="muted">You are ${posNames[pos]}.</div>`;
    if (!already) {
      html += `<div class="big">${s.action === 'pass' ? 'Pass' : esc(s.title)}</div>`;
      html += `<ul>${s.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
      if (!mine) html += '<div class="muted" style="margin-top:6px">This may change as others bid before you.</div>';
    }
    html += '</div>';
  }
  if (app.prefs.suggest && v.phase === 'trump' && v.turn === app.seat) {
    const ev = evaluateHand(hand);
    html += `<div class="hbox suggest"><h4>Suggested trump</h4><div class="big">${SUIT_SYMBOLS[ev.best.suit]} ${SUIT_NAMES[ev.best.suit]}</div><ul><li>${ev.best.len} cards in the suit, ${ev.best.trumpAces} ace(s).</li><li>Meld with this trump: ${ev.best.meld}.</li><li>Estimated total (meld + cards): ~${ev.best.total} vs your bid of ${v.highBid}.</li></ul></div>`;
  }
  if (app.prefs.meld && hand.length && ['bidding', 'trump'].includes(v.phase)) {
    const ev = evaluateHand(hand);
    const m0 = calcMeld(hand, null);
    html += `<div class="hbox"><h4><span>Your meld (before trump)</span><span class="tot">${m0.total}</span></h4>${meldListHTML(m0)}`;
    html += `<div style="margin-top:8px"><b>Contributable points:</b> ${ev.contrib.meld} meld + ${ev.contrib.aces} ace${ev.contrib.aces === 1 ? '' : 's'} × 20 = <b>${ev.contrib.value}</b>${ev.contrib.value < 80 ? ' <span class="muted">(under 80 — no partner signal)</span>' : ''}</div></div>`;
    html += '<div class="hbox"><h4>If you name trump…</h4><table class="suittable"><tr><th>Suit</th><th>Cards</th><th>Aces</th><th>Meld</th><th>Est. total</th></tr>';
    for (const e of ev.suits) {
      html += `<tr class="${e.suit === ev.best.suit ? 'best' : ''}"><td class="${isRed(e.suit) ? 'red' : ''}" style="font-size:1.2em">${SUIT_SYMBOLS[e.suit]}</td><td>${e.len}</td><td>${e.trumpAces}</td><td>${e.meld}</td><td>${e.total}</td></tr>`;
    }
    html += '</table><div class="muted" style="margin-top:4px">Est. total = meld with that trump + a rough estimate of card points your hand wins (trump length, aces, tens, voids).</div></div>';
  }
  if (v.melds && ['meld', 'play'].includes(v.phase)) {
    if (app.prefs.meld) {
      html += `<div class="hbox"><h4><span>Your meld</span><span class="tot">${v.melds[app.seat].total}</span></h4>${meldListHTML(v.melds[app.seat])}</div>`;
    }
    if (v.phase === 'play') {
      html += '<div class="hbox"><h4>Everyone\'s meld (remember it!)</h4>';
      for (let i = 1; i < 4; i++) {
        const seat = (pov() + i) % 4;
        html += `<details><summary><b class="t${teamOf(seat)}">${esc(seatName(v, seat))}</b> — ${v.melds[seat].total}</summary>${meldListHTML(v.melds[seat])}</details>`;
      }
      html += '</div>';
    }
    if (app.prefs.suggest && v.phase === 'play' && v.cardPts) {
      const bt = v.bidTeam;
      const need = Math.max(0, v.highBid - v.meldTeam[bt]);
      const got = v.cardPts[bt];
      const us = bt === teamOf(app.seat);
      html += `<div class="hbox"><h4>Contract</h4>${us ? 'Your team' : 'Opponents'} bid <b>${v.highBid}</b> with <b>${v.meldTeam[bt]}</b> meld → need <b>${need}</b> in cards.<br>Taken so far: <b>${got}</b>${got >= need ? ' <span class="made">— made!</span>' : ` (need ${need - got} more)`}.<div class="muted">Defenders have taken ${v.cardPts[1 - bt]}.</div></div>`;
    }
  }
  if (!html) html = `<div class="muted">${!app.prefs.suggest && !app.prefs.meld ? 'Turn on a helper above.' : 'Helpers appear here during bidding and play.'}</div>`;
  body.innerHTML = html;
}

function renderScores(v) {
  let html = v.series ? `<p class="seriesline">${seriesLabel(v, true)}</p>` : '';
  html += `<table class="scoretable"><tr><th>#</th><th>Bid</th><th class="t0">${esc(teamLabel(v, 0))}</th><th class="t1">${esc(teamLabel(v, 1))}</th></tr>`;
  v.history.forEach((r, i) => {
    html += `<tr><td>${i + 1}</td><td>${r.bid} ${SUIT_SYMBOLS[r.trump]} <span class="${r.made ? 'made' : 'bait'}">${r.made ? '✓' : 'bait'}</span><br><small>${esc(seatName(v, r.bidder))}</small></td><td>+${r.gained[0]}<br><b>${r.scores[0]}</b></td><td>+${r.gained[1]}<br><b>${r.scores[1]}</b></td></tr>`;
  });
  html += '</table>';
  html += `<p class="muted">Scores are in tens (each hand rounded to the nearest ten). Each game is to ${v.settings.target}, and a match is two games: money only changes hands if one team wins both. Bidding team counts first. This game so far — bonuses: ${v.money.bonus.map((b, t) => `Team ${t + 1} $${b.toFixed(2)}`).join(', ')}; baits set: ${v.money.baits.map((b, t) => `Team ${t + 1} ×${b}`).join(', ')}.</p>`;
  html += `<h4>Log</h4><div class="muted">${v.log.slice().reverse().map(esc).join('<br>')}</div>`;
  $('#scoresBody').innerHTML = html;
}

function renderChat() {
  $('#chatLog').innerHTML = app.chat.map((e) => (e.sys ? `<div class="sys">${esc(e.text)}</div>` : `<div><b>${esc(e.name)}:</b> ${esc(e.text)}</div>`)).join('') || '<div class="sys">Chat with the table here.</div>';
  $('#chatLog').scrollTop = 1e9;
}

// Hand summary. Scores are shown in tens; the exact count is only shown where it decides
// whether the bid was made (rounding up never makes a bid).
function roundSummaryHTML(v, r) {
  const mc = r.meldCounted || r.meld;
  const exact = mc[r.bidTeam] + r.cardPts[r.bidTeam];
  let html = `<p>${esc(seatName(v, r.bidder))} bid <b>${r.bid}</b> in ${SUIT_SYMBOLS[r.trump]} and had <b>${exact}</b> (meld ${mc[r.bidTeam]} + cards ${r.cardPts[r.bidTeam]}) — <span class="${r.made ? 'made' : 'bait'}">${r.made ? 'MADE IT' : 'WENT BAIT'}</span></p>`;
  html += '<table class="summary"><tr><th></th>' + [0, 1].map((t) => `<th class="t${t}">${esc(teamLabel(v, t))}${t === r.bidTeam ? ' (bid)' : ''}</th>`).join('') + '</tr>';
  const bait = (t) => t === r.bidTeam && !r.made;
  const meldTens = (t) => (mc[t] !== r.meld[t] ? `<s>${r.meld[t] / 10}</s> 0 <small class="bait">no tricks</small>` : bait(t) ? `<s>${mc[t] / 10}</s>` : mc[t] / 10);
  // card share in tens, so that meld + cards always adds up to what was scored
  const cardTens = (t) => (bait(t) ? `<s>${Math.round(r.cardPts[t] / 10)}</s>` : r.gained[t] - mc[t] / 10);
  html += `<tr><td>Meld</td><td>${meldTens(0)}</td><td>${meldTens(1)}</td></tr>`;
  html += `<tr><td>Cards <small class="muted">(incl. shtuch)</small></td><td>${cardTens(0)}</td><td>${cardTens(1)}</td></tr>`;
  html += `<tr><td>Scored this hand</td><td><b>+${r.gained[0]}</b></td><td><b>+${r.gained[1]}</b></td></tr>`;
  html += `<tr><td>Total</td><td><b>${r.scores[0]}</b></td><td><b>${r.scores[1]}</b></td></tr></table>`;
  html += '<p class="muted small">Scores are in tens, rounded to the nearest ten.</p>';
  return html;
}

const usd = (x) => `$${x.toFixed(2)}`;
function moneyBreakdown(g) {
  return `$1.50 base${g.bonus ? ` + ${usd(g.bonus)} big-bid bonus` : ''}${g.baits ? ` + ${usd(g.baits)} for setting them bait ${g.baits}×` : ''}`;
}

function gameOverHTML(v) {
  const g = v.gameOver;
  const sr = v.series || { game: 1, results: [{ winner: g.winner, perPlayer: g.perPlayer, scores: v.scores }], outcome: null };
  const mine = isWatching() ? null : teamOf(app.seat);
  const team = (t) => `<span class="t${t}">${esc(teamLabel(v, t))}</span>`;
  const host = app.mode !== 'client';
  const statsBtn = account.enabled ? `<button class="btn" data-stats>${account.user ? 'View stats' : 'Stats'}</button>` : '';
  let html = '';
  if (!sr.outcome) {
    // game 1 finished
    html += `<h3>${mine === null ? '' : mine === g.winner ? '🎉 You win game 1! ' : 'You lose game 1. '}${team(g.winner)} reach ${v.settings.target}${g.bidderOut ? ' (bidders out!)' : ''}.</h3>`;
    html += `<p>On to game 2, starting again from 0–0. If ${team(g.winner)} win game 2 too, they collect for both games (this one is worth ${usd(g.perPlayer)} each: ${moneyBreakdown(g)}). If ${team(1 - g.winner)} win game 2, the match is a wash and no money changes hands.</p>`;
    html += `<div class="actions">${statsBtn}${host ? '<button class="btn primary" data-nextgame>Start game 2</button>' : '<span class="muted">Waiting for the host to start game 2…</span>'}</div>`;
  } else {
    const o = sr.outcome;
    if (o.sweep) {
      html += `<h3>${mine === null ? '' : mine === o.winner ? '🎉 You win the match! ' : 'You lose the match. '}${team(o.winner)} won both games.</h3>`;
      html += `<p>Each winner collects <b>${usd(o.perPlayer)}</b> from an opponent:</p><ul>${sr.results.map((x, i) => `<li>Game ${i + 1}: ${usd(x.perPlayer)}</li>`).join('')}</ul>`;
      html += `<p class="muted">Game 2 breakdown: ${moneyBreakdown(g)}.</p>`;
    } else {
      html += `<h3>${team(g.winner)} win game 2. The match is tied 1–1: it's a wash.</h3>`;
      html += '<p>Each team won a game, so no money changes hands.</p>';
    }
    // 🔁 online: everyone says if they're in, and the host starts a new match with them (rematch.js)
    if (online() && !isWatching()) html += again.html(esc) + `<div class="actions">${statsBtn}<button class="btn" data-leave>🚪 Leave</button></div>`;
    else html += `<div class="actions">${statsBtn}${host ? '<button class="btn primary" data-newgame>New match</button>' : '<span class="muted">Waiting for the host to start a new match…</span>'}</div>`;
  }
  html += friendButton(v.seats);   // 👥 ask the other players to be friends
  if (account.enabled && !account.user) html += '<p class="muted">Sign in from the home screen to have your games recorded.</p>';
  return html;
}

function readyBtn(ready, label) {
  return isWatching() ? '' : `<button class="btn primary" data-ready ${ready ? 'disabled' : ''}>${label}</button>`;
}

function renderOverlay(v) {
  const o = $('#overlay');
  let html = '';
  const lost = app.lost && online() ? again.lostHTML(esc) || backup.lostHTML() || '<h2>📡 Lost the connection</h2><p>Trying to get back in…</p><div class="actions"><button class="btn" data-again="quit">🚪 Leave</button></div>' : '';
  const coachInline = app.coachInfo?.inline ? `<div class="coach inline">${coachBoxHTML(app.coachInfo, false)}</div>` : '';
  if (lost) {
    html += `<div class="ocard">${lost}</div>`;
  } else if (v.phase === 'meld') {
    html += `<div class="ocard">${coachInline}<h2>Meld — trump is <span class="${isRed(v.trump) ? 'red' : ''}">${SUIT_SYMBOLS[v.trump]} ${SUIT_NAMES[v.trump]}</span></h2>`;
    html += `<p class="muted">${esc(seatName(v, v.highSeat))} bid ${v.highBid}. Bidding team meld: <b>${v.meldTeam[v.bidTeam]}</b> → needs <b>${Math.max(0, v.highBid - v.meldTeam[v.bidTeam])}</b> of the 250 card points.</p><div class="meldgrid">`;
    for (let i = 0; i < 4; i++) {
      const seat = (pov() + i) % 4;
      html += `<div class="hbox team${teamOf(seat)}"><h4><span>${esc(seatName(v, seat))}${seat === app.seat ? ' (you)' : ''}</span><span class="tot">${v.melds[seat].total}</span></h4>${meldListHTML(v.melds[seat])}</div>`;
    }
    html += `</div><p>Team meld — <b class="t0">${esc(teamLabel(v, 0))}: ${v.meldTeam[0]}</b> · <b class="t1">${esc(teamLabel(v, 1))}: ${v.meldTeam[1]}</b></p>`;
    const ready = v.ready.includes(app.seat);
    html += `<div class="actions"><span class="muted">${ready ? `Waiting for ${4 - v.ready.length} player(s)…` : ''}</span>${readyBtn(ready, 'Play cards')}</div></div>`;
  } else if (v.phase === 'roundEnd' || v.phase === 'gameOver') {
    const r = v.result;
    html += `<div class="ocard">${coachInline}<h2>${v.phase === 'gameOver' ? `Game ${v.gameOver.game || 1} of 2 is over` : `Hand ${v.round} result`}</h2>`;
    if (v.series) html += `<p class="seriesline">${seriesLabel(v, true)}</p>`;
    if (r) html += roundSummaryHTML(v, r);
    if (app.tutorial) {
      html += '<div class="actions"><button class="btn" data-tut-home>Home</button><button class="btn" data-tut-again>Replay tutorial</button><button class="btn primary" data-tut-real>Play a real game</button></div>';
    } else if (v.phase === 'gameOver') {
      html += gameOverHTML(v);
    } else {
      const ready = v.ready.includes(app.seat);
      html += `<div class="actions"><span class="muted">${ready ? `Waiting for ${4 - v.ready.length} player(s)…` : ''}</span>${readyBtn(ready, 'Next hand')}</div>`;
    }
    html += '</div>';
  }
  o.classList.toggle('hidden', !html);
  if (html !== o.dataset.html) { o.innerHTML = html; o.dataset.html = html; }
}

// ====================================================================== events
function initEvents() {
  $('#hand').addEventListener('click', onHandClick);
  $('#actionBar').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-pass')) send({ type: 'pass' });
    else if (b.dataset.bid) send({ type: 'bid', amount: Number(b.dataset.bid) });
    else if (b.hasAttribute('data-custom')) send({ type: 'bid', amount: Number($('#customBid').value) });
    else if (b.dataset.trump) send({ type: 'trump', suit: Number(b.dataset.trump) });
    else if (b.dataset.takeseat) app.net?.send({ t: 'sit', seat: Number(b.dataset.takeseat) });
  });
  $('#overlay').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-ready')) send({ type: 'ready' });
    if (b.hasAttribute('data-newgame')) { app.host.start(); }
    if (b.hasAttribute('data-nextgame')) { app.host.nextGame(); }
    if (b.hasAttribute('data-stats')) openStats();
    if (b.hasAttribute('data-leave')) leaveTap(b);
    if (b.hasAttribute('data-tut-home')) leave();
    if (b.hasAttribute('data-tut-again')) { endTutorial(); startTutorial(); }
    if (b.hasAttribute('data-tut-real')) { endTutorial(); startSolo(); }
  });
  $('#coach').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !app.tutorial) return;
    if (b.hasAttribute('data-coach-min')) app.tutorial.min = !app.tutorial.min;
    if (b.hasAttribute('data-coach-next')) app.tutorial.page++;
    if (b.hasAttribute('data-coach-back')) app.tutorial.page = Math.max(0, app.tutorial.page - 1);
    if (b.hasAttribute('data-coach-skip')) { leave(); return; }
    render();
  });
  $('#lobby').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sit !== undefined) {
      const to = Number(b.dataset.sit);
      if (app.mode === 'host') hostSit(to);
      else app.net.send({ t: 'sit', seat: to });
    }
    if (b.dataset.bot !== undefined) app.host.addBot(Number(b.dataset.bot));
    if (b.dataset.unbot !== undefined) app.host.setSeat(Number(b.dataset.unbot), { type: 'open', name: '', token: null, connected: false });
    if (b.dataset.turntime !== undefined && app.mode === 'host') {
      const t = Number(b.dataset.turntime);
      if (okTurnTime(t)) { app.host.s.settings.turnTime = t; store.set('turnTime', t); hostChanged(); }
    }
    if (b.hasAttribute('data-people')) tools.open();
    if (b.dataset.a === 'help') $('#rulesDlg').showModal(); // the waiting room's ❓ How to play button
  });
  $('#fillBots').onclick = () => app.host.fillBots();
  $('#startGame').onclick = () => { const r = app.host.start(); if (!r.ok) showLobbyMsg(r.error); };
  $('#leaveLobby').onclick = () => { const note = app.mode === 'host' ? again.hostLeaveNote() || backup.note() : ''; if (note) toast(`👑 ${note}`, 4000); again.leave(() => backup.leave(leave)); };
  $('#copyLink').onclick = async () => {
    try { await navigator.clipboard.writeText($('#shareLink').value); toast('Invite link copied!'); } catch { $('#shareLink').select(); }
  };
  $$('[data-media]').forEach((b) => (b.onclick = () => toggleMedia(b.dataset.media)));
  $$('[data-open]').forEach((b) => (b.onclick = () => { $('#menuDlg').close(); $('#' + b.dataset.open).showModal(); }));
  $('#menuBtn').onclick = () => $('#menuDlg').showModal();
  $('#pauseBtn').onclick = () => { $('#menuDlg').close?.(); pauseSend({ ok: true }); };
  $('#pauseBox').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) pauseClick(b.dataset.a); });
  $('#quitBtn').onclick = (e) => leaveTap(e.currentTarget);
  $('#allGamesBtn').onclick = (e) => confirmTap(e.currentTarget, 'Tap again to leave this game', () => {
    releaseResumed().then(() => again.leave(() => backup.leave(() => {
      try { app.host?.stop(); app.media?.stopAll(); app.net?.close(); } catch { /* */ }
      location.href = '../';
    })));
  });
  $('#newGameBtn').onclick = (e) => confirmTap(e.currentTarget, 'Tap again to restart', () => { app.host.start(); $('#menuDlg').close(); });
  const toggleLast = (force) => {
    const v = app.view;
    if (!v?.lastTrick || v.phase !== 'play') return;
    app.showLast = force ?? !app.showLast;
    clearTimeout(app.lastTimer);
    if (app.showLast) app.lastTimer = setTimeout(() => { app.showLast = false; if (app.view) renderTrick(app.view); }, 6000);
    renderTrick(v);
  };
  $('#lastTrickToggle').onclick = () => toggleLast();
  $('#helperToggle').onclick = () => $('#side').classList.toggle('open');
  $('#sideClose').onclick = () => $('#side').classList.remove('open');
  $$('.tab').forEach((t) => (t.onclick = () => {
    $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $$('.tabpane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t.dataset.tab));
  }));
  $('#prefSuggest').checked = app.prefs.suggest;
  $('#prefMeld').checked = app.prefs.meld;
  $('#prefSuggest').onchange = (e) => { app.prefs.suggest = e.target.checked; store.set('suggest', app.prefs.suggest); render(); };
  $('#prefMeld').onchange = (e) => { app.prefs.meld = e.target.checked; store.set('meld', app.prefs.meld); render(); };
  $('#chatForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('#chatInput').value.trim();
    if (!text) return;
    $('#chatInput').value = '';
    if (app.mode === 'client') app.net.send({ t: 'chat', text });
    else if (app.mode === 'host') addChat({ seat: app.seat, name: app.host.s.seats[app.seat].name, text });
    else addChat({ seat: app.seat, name: 'You', text });
  };
  if (matchMedia('(min-width: 1001px)').matches) $('#side').classList.add('open');
}

// Two-tap confirmation (window.confirm is blocked in some embedded viewers).
function confirmTap(btn, prompt, fn) {
  if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return; }
  btn.dataset.label = btn.textContent; btn.dataset.armed = '1'; btn.textContent = prompt;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 3000);
}

// 🚪 Leave (two taps). On the end screen or in the waiting room, a host who leaves hands the room to the next player.
function leaveTap(btn) {
  const note = app.mode === 'host' ? again.hostLeaveNote() || backup.note() : '';
  if (note && !btn.dataset.armed) toast(`👑 ${note}`, 4000);
  confirmTap(btn, 'Tap again to leave', () => again.leave(() => backup.leave(leave)));
}

function hostSit(to) {
  const g = app.host;
  if (g.s.seats[to].type === 'human') return;
  const from = app.seat;
  g.s.seats[to] = { ...g.s.seats[from] };
  g.s.seats[from] = { type: 'open', name: '', token: null, connected: false };
  app.roster[to] = app.roster[from]; app.roster[from] = null;
  app.seat = to;
  hostChanged();
}

function endTutorial() {
  app.host?.stop();
  app.tutorial = null;
  app.prefs = { suggest: store.get('suggest', true), meld: store.get('meld', true) };
  document.body.classList.remove('is-tutorial');
  $('#overlay').dataset.html = '';
}

function leave() {
  if (app.resumeId && !app.leaving) { app.leaving = true; releaseResumed().then(leave); return; }
  try { app.host?.stop(); } catch { /* */ }
  try { app.media?.stopAll(); } catch { /* */ }
  try { app.net?.close(); } catch { /* */ }
  const url = new URL(location.href); url.searchParams.delete('host'); url.searchParams.delete('room'); url.searchParams.delete('join'); url.searchParams.delete('resume'); history.replaceState(null, '', url);
  location.reload();
}

// ====================================================================== ⏸️ finish later (online)
// Anyone at the table can ask to stop and finish later (☰ Menu → ⏸️ Finish later). When everyone at the table says OK,
// the host saves the game in Supabase and it shows in ⏸️ Paused games at the top of the site's home page. If someone
// says no, the one who asked can keep playing or leave; then the computer plays their seat until they come back.
// After ▶️ Resume the game waits for everyone (no computer moves, no turn timer) unless the host taps ▶️ Play now.
const pauseVoters = () => app.host.s.seats.map((x, i) => i).filter((i) => app.host.s.seats[i].type === 'human' && app.host.s.seats[i].connected);
const pausable = (phase) => phase && !['lobby', 'gameOver'].includes(phase);
function pauseAction(seat, ok, leave) {
  const g = app.host;
  if (app.mode !== 'host' || !g) return 'Only online games can be paused.';
  if (!pausable(g.s.phase)) return 'There is no game to pause right now.';
  if (app.pause?.agreed && !app.pause.failed) return null;
  if (leave) { if (seat !== app.seat) { kick(seat); if (app.pause?.by === seat) app.pause = null; hostChanged(); } return null; }
  if (ok && !app.pause && !canPause()) return 'To finish later, the host needs to sign in with an account.';
  if (app.pause?.failed) app.pause = null;
  const r = pauseVote(app, seat, ok, pauseVoters());
  if (r === 'no') { const at = app.pause?.at; setTimeout(() => { if (app.pause?.no != null && app.pause.at === at) { app.pause = null; hostChanged(); } }, 20000); }
  if (r === 'agreed') savePause();
  hostChanged();
  return null;
}
function pauseState() {
  const st = JSON.parse(JSON.stringify(app.host.s));
  st.seats.forEach((x) => { x.token = null; x.connected = x.type === 'bot'; });
  return st;
}
function pauseSummary() {
  const s = app.host.s;
  return `${s.series ? `Game ${s.series.game} of 2 · ` : ''}Hand ${s.round} · ${s.scores[0]} to ${s.scores[1]}`;
}
async function savePause() {
  const g = app.host;
  const people = g.s.seats.map((x) => ({ userId: x.type === 'human' ? x.userId || null : null, name: x.name }));
  try {
    await savePaused({ game: 'pinochle', label: '♠️ Pinochle', state: pauseState(), players: people, summary: pauseSummary() });
    if (app.resumeId) { donePaused(app.resumeId); app.resumeId = null; }   // it was already a resumed game: the new save takes its place
    app.pause = { ...app.pause, saved: true, guests: g.s.seats.some((x) => x.type === 'human' && !x.userId) };
    hostChanged();
    setTimeout(closePaused, 1500);   // let the others see "Paused!" before the room closes
  } catch (e) {
    app.pause = { ...app.pause, agreed: false, failed: e.message };
    hostChanged();
  }
}
// The game is saved: close the room on this device and show where to find it.
function closePaused() {
  if (!app.pause?.saved || app.pausedDone) return;
  app.pausedDone = true; app.pausedGuests = !!app.pause.guests;
  const wasClient = app.mode === 'client';
  app.mode = null;
  try { app.host?.stop(); app.media?.stopAll(); app.net?.close(); } catch { /* */ }
  if (wasClient) { /* the host closes the room */ }
  renderPause();
}
function pauseSend(m) {
  if (app.mode === 'client') { app.net.send({ t: 'pause', ...m }); return; }
  const e = pauseAction(app.seat, !!m.ok, !!m.leave);
  if (e) toast(e, 4500);
}
function pauseClick(a) {
  switch (a) {
    case 'pauseYes': pauseSend({ ok: true }); break;
    case 'pauseNo':
      if (app.mode === 'host' && app.pause?.failed) { app.pause = null; hostChanged(); break; }
      pauseSend({ ok: false }); break;
    case 'goNow': if (app.mode === 'host') { app.goNow = true; app.host.changed(); } break;
    case 'pauseLeave':
      if (app.mode === 'client') { pauseSend({ leave: true }); setTimeout(leave, 300); } else backup.leave(() => leave());
      break;
    case 'pauseOk': app.pauseNoSeen = app.pause?.at || 0; render(); break;
  }
}
function renderPause() {
  const box = $('#pauseBox'), v = app.view;
  let h = '';
  if (app.pausedDone) h = pauseHTML({ saved: true, guests: app.pausedGuests }, null, () => '', esc);
  else if (v && (app.mode === 'host' || app.mode === 'client') && !isWatching() && pausable(v.phase)) {
    const P = app.pause;
    if (P && !(P.no != null && app.pauseNoSeen === P.at)) h = pauseHTML(P, app.seat, (k) => seatName(v, k), esc, { leave: 'bot', host: app.mode === 'host' });
    else if (app.hold) h = waitHTML(app.hold, app.code, app.mode === 'host', esc);
  }
  if (h) h = `<div class="ocard pausecard">${h.replace(/class="row"/g, 'class="actions"').replace(/btn go/g, 'btn primary').replace(/btn gray/g, 'btn')}</div>`;
  box.classList.toggle('hidden', !h);
  if (box.dataset.html !== h) { box.innerHTML = h; box.dataset.html = h; }
  $('#pauseBtn').classList.toggle('hidden', !(v && (app.mode === 'host' || app.mode === 'client') && !isWatching() && pausable(v.phase)));
}
// This device hosts a match that's already going (a resumed ⏸️ one, or as the ⭐ backup host), in seat k.
function openAsHost(peer, s, k) {
  document.body.classList.add('is-host');
  app.host = new GameHost({ onChange: () => hostChanged() });
  app.host.hold = holding;
  s.seats.forEach((x, i) => { if (x.type === 'human') Object.assign(x, i === k ? { connected: true, token: store.get('token') } : { connected: false }); });
  app.host.s = s;
  resetClocks();
  app.roster = [null, null, null, null];
  app.roster[k] = { peerId: peer.id, cam: false, mic: false };
  app.net = new NetHost(peer, app.code, { onJoin: hostOnJoin, onJoined: () => hostChanged(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
  setupMedia(peer);
}
// ⭐ The host is gone and this device has a copy of the match: open the room here.
async function takeOverGame(st, h) {
  const k = app.seat, code = app.code;
  let peer = null;
  app.busy = true;
  try {
    for (let i = 0; i < h.tries && !peer; i++) {
      try { peer = await createPeer(hostPeerId(code), h); } catch (e) { if (e.type !== 'unavailable-id') throw e; }
    }
    if (!peer) return false;
    clearTimeout(retryTimer);
    const old = app.net; app.net = null;
    try { app.media?.stopAll(); } catch { /* */ }
    app.media = null;
    try { old?.close(); } catch { /* */ }
    Object.assign(app, { mode: 'host', seat: k, peer, code, watchers: [], nextWatch: 4, pause: null, hold: null, lost: false, resumeId: null, goNow: false });
    $('#overlay').dataset.html = '';
    { const url = new URL(location.href); for (const q of ['room', 'join']) url.searchParams.delete(q); url.searchParams.set('host', code); history.replaceState(null, '', url); }
    openAsHost(peer, st, k);
    app.host.changed();
    return true;
  } catch (e) { return false; } finally { app.busy = false; }
}
// Open a paused game from the home page's ⏸️ list (?resume=<id>): this device becomes the host with a new code.
async function resumeFromList(id) {
  const say = (t) => { $('#homeMsg').textContent = t; };
  await verify().catch(() => {});
  if (!account.user) { say('Sign in with your account to finish a paused game.'); return; }
  say('Opening your paused game…');
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { say(e.message || String(e)); return; }
  if (!row.state) { say(`${row.hostName || 'Someone'} already opened it. Joining…`); $('#codeInput').value = row.code; startClient(row.code); return; }
  const s = row.state, k = s.seats.findIndex((x) => x.type === 'human' && x.userId === account.user.id);
  if (k < 0) { say('You aren’t in that game.'); releasePaused(id); return; }
  let peer;
  try { peer = await createPeer(hostPeerId(code)); } catch (e) { say(e.message || String(e)); releasePaused(id); return; }
  say('');
  app.mode = 'host'; app.seat = k; app.peer = peer; app.code = code; app.resumeId = id;
  app.resumedGame = s.gameId;   // ⏱ this game's clock includes the pause, so its length isn't sent
  openAsHost(peer, s, k);
  sysChat(`⏸️ The paused game is open again (code ${code}). It goes on when everyone is back.`);
  app.host.changed();
}
// Leaving a resumed game before everyone is back puts it back on everyone's ⏸️ list, as it is now.
function releaseResumed() {
  if (app.mode !== 'host' || !app.resumeId || app.pause?.saved || !pausable(app.host?.s.phase)) return Promise.resolve();
  const id = app.resumeId; app.resumeId = null;
  return Promise.race([releasePaused(id, pauseState(), pauseSummary()), new Promise((r) => setTimeout(r, 3000))]);
}
const awayPerson = (x) => x.type === 'human' && !x.connected;
function holding() { return backup.holding() || app.mode === 'host' && !!app.resumeId && !app.goNow && pausable(app.host?.s.phase) && app.host.s.seats.some(awayPerson); }
const holdPeople = () => app.host.s.seats.filter((x) => x.type === 'human').map((x) => ({ name: x.name, back: x.connected }));
// When everyone is back (or the game is over), the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (!app.resumeId || !app.host) return;
  if (!app.host.s.seats.some(awayPerson) || app.host.s.phase === 'gameOver') { donePaused(app.resumeId); app.resumeId = null; app.goNow = false; }
}

// ====================================================================== updates
// An open page keeps running the version it loaded. Check now and then for a newer one and
// offer a reload (never forced: reloading mid-game would drop you from an online table).
const APP_VERSION = document.querySelector('meta[name="app-version"]')?.content || '';
async function checkForUpdate() {
  if (!APP_VERSION || app.updateDismissed) return;
  try {
    const html = await (await fetch(`index.html?check=${Date.now()}`, { cache: 'no-store' })).text();
    const live = html.match(/name="app-version" content="([^"]+)"/)?.[1];
    if (live && live !== APP_VERSION) $('#updateBar').classList.remove('hidden');
  } catch { /* offline: try again later */ }
}
function initUpdates() {
  $$('.appver').forEach((el) => (el.textContent = APP_VERSION));
  $('#checkUpdate').onclick = async () => {
    app.updateDismissed = false;
    await checkForUpdate();
    if ($('#updateBar').classList.contains('hidden')) toast(`You have the latest version (${APP_VERSION}).`);
  };
  $('#updateReload').onclick = () => {
    const inOnline = app.mode === 'host' || app.mode === 'client';
    if (inOnline && app.view?.phase !== 'lobby' && !$('#updateReload').dataset.armed) {
      $('#updateReload').dataset.armed = '1';
      $('#updateReload').textContent = app.mode === 'host' ? 'Tap again (another player will host)' : 'Tap again (rejoin with the same code)';
      return;
    }
    location.reload();
  };
  $('#updateLater').onclick = () => { app.updateDismissed = true; $('#updateBar').classList.add('hidden'); };
  setTimeout(checkForUpdate, 30 * 1000);
  setInterval(checkForUpdate, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
}

// ====================================================================== accounts
function renderAccount() {
  const box = $('#acctBox');
  if (!account.enabled) { box.classList.add('hidden'); return; }
  if (account.user) {
    box.innerHTML = `<button class="avbtn" id="avBtn" aria-label="Change my avatar" title="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn small" id="avBtn2">🎨 Avatar</button> <button class="btn small" id="myStats">My stats</button> <button class="btn small" id="signOutBtn">Sign out</button>`;
    $('#avBtn').onclick = $('#avBtn2').onclick = async () => { if (await openAvatarBuilder()) { renderAccount(); if (app.view) render(); } };
    $('#myStats').onclick = openStats;
    $('#signOutBtn').onclick = async () => { await signOut(); renderAccount(); };
    if (!$('#nameInput').value) $('#nameInput').value = account.user.name.slice(0, 16);
  } else {
    box.innerHTML = '<span class="muted">Playing as a guest — games aren\'t recorded.</span> <button class="btn small primary" id="signOpen">Sign in / create account</button> <button class="btn small" id="allStats">Stats</button>';
    $('#signOpen').onclick = () => { $('#signMsg').textContent = ''; $('#signName').value = $('#nameInput').value; $('#signDlg').showModal(); };
    $('#allStats').onclick = openStats;
  }
}
function openStats() {
  $('#menuDlg').close();
  $('#statsDlg').showModal();
  renderStats($('#statsBody'), account.user?.id || null);
}
async function doSign(create) {
  $('#signMsg').textContent = '';
  try {
    const u = await signIn($('#signName').value, $('#signPin').value, create);
    $('#signDlg').close();
    $('#signPin').value = '';
    $('#nameInput').value = u.name.slice(0, 16);
    store.set('name', u.name.slice(0, 16));
    toast(create ? `Welcome, ${u.name}! Your games will be recorded.` : `Signed in as ${u.name}.`);
    renderAccount();
  } catch (e) { $('#signMsg').textContent = e.message; }
}
function initAccount() {
  $('#signForm').onsubmit = (e) => { e.preventDefault(); doSign(false); };
  $('#signCreate').onclick = () => doSign(true);
  $$('#signDlg [data-close]').forEach((b) => (b.onclick = () => $('#signDlg').close()));
  $('#statsBtnMenu').onclick = openStats;
  $('#statsBtnMenu').classList.toggle('hidden', !account.enabled);
  renderAccount();
  verify().then(renderAccount);
  onAvatars(() => { renderAccount(); if (app.view) render(); });
}

// expose for debugging / automated tests
window.__pinochle = app;

initHome();
initEvents();
initAccount();
initUpdates();
renderMediaButtons();
{
  const q = new URLSearchParams(location.search);
  const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
  if (q.get('resume')) resumeFromList(q.get('resume'));
  else if (toOpen) openRoom(toOpen, { net: app, host: (t) => startHost(null, t), join: startClient });
  // From the home page's ⏸️ Paused games: someone already opened it, so join their room straight away.
  else if (q.get('watch')) { if ($('#nameInput').value.trim()) startClient(q.get('watch').toUpperCase(), { watch: true }); else $('#homeMsg').textContent = 'Type your name, then tap Watch.'; }
  else if (q.get('join')) verify().catch(() => {}).then(() => { if (!$('#nameInput').value && account.user) $('#nameInput').value = account.user.name.slice(0, 16);
    // joinFromLink keeps its note in msg, which here is the line on the home screen
    joinFromLink(q.get('join').toUpperCase(), { net: { get mode() { return app.mode; }, get msg() { return $('#homeMsg').textContent; }, set msg(t) { $('#homeMsg').textContent = t; } }, join: startClient, render: () => {} }); });
}
// Auto-join if opened with an invite link and a saved name.
if (new URLSearchParams(location.search).get('room') && store.get('name', '')) {
  $('#homeMsg').style.color = '#1e7a4f';
  $('#homeMsg').textContent = 'Invite link detected — press Join game.';
}
