// Capture the Flag: screen, controls, computer turns, online play and stats. The rules live in engine.js (window.CTF).
// Ways to play: against the computer on this device, or online with a room code (the host's browser runs the
// game and the others connect over PeerJS, like Yaniv), 1 vs 1 or Team Battle for 4 on two boards.
// Sign-in, avatars and camera/microphone use the family-account code shared from Pinochle, like Yaniv and Casino.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// Camera and microphone: Pinochle's peer-to-peer Media class (each person calls every other person).
import { Media } from '../pinochle/js/media.js';
// Host tools: a turn time limit and the 👥 players panel (shared by the online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';
import { usageStart } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice battle (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, nobody's hidden pieces).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML, watcherCount } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
const NAME_TAG = gameNameTag('🚩 Capture the Flag');   // shown at the top of what ☰ opens and of the waiting room

const C = window.CTF;
const KEY = 'captureFlag.v1', NAME_KEY = 'captureFlag.name', OPTS_KEY = 'captureFlag.opts';
const DONE_KEY = 'captureFlag.reported', PENDING_KEY = 'captureFlag.pendingReports';
const $ = (id) => document.getElementById(id);
const BOTS = ['Robo', 'Bolt', 'Pixel', 'Gizmo'];
const TEAM = ['Red', 'Blue'], TEAM_DOT = ['🔴', '🔵'];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }

const opts = Object.assign({ players: 2, vs: 'bot', size: 'classic', level: 'smart', found: 'show' }, loadJSON(OPTS_KEY) || {});
if (opts.vs !== 'bot' && opts.vs !== 'online') opts.vs = 'bot';
delete opts.teamSize;
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };

// The game on this device.
//   role 'local': everything runs here (against computers, or people passing the iPad)
//   role 'host': runs here and is sent to the other devices; role 'client': the host's copy, with secrets hidden
let G = null;
let ui = 'menu';         // pop-up on top: 'menu' | 'online' | 'lobby' | 'help' | 'over' | 'confirmNew' | 'confirmQuit' | null
let uiBack = null;
const NET = { mode: 'off', peer: null, net: null, code: '', lobby: null, mySeat: 0, busy: false, msg: '', lost: false, set: null };

// ------------------------------------------------------------------ helpers about the current game
const st = () => (G && G.role !== 'client' ? G.st : null);
function view() {
  if (!G) return null;
  if (G.role === 'client') return G.view;
  return C.viewFor(G.st, G.me);
}
const nameOf = (v, s) => (v.seats[s] ? v.seats[s].name : '?');
const colorOf = (v, s) => (C.teamOf(v, s) === 0 ? 'red' : 'blue');
const teamName = (t) => TEAM_DOT[t] + ' ' + TEAM[t];

// ------------------------------------------------------------------ 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js)
const onlineNow = () => NET.mode !== 'off';
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && onlineNow() && !NET.lost,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.mySeat,
  nameOf: (k) => (G ? view()?.seats[k]?.name : NET.lobby?.seats[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
// Who's in the room: the host is the seat on the host's own device (its peer id is the room's).
const isHostSeat = (p, k) => (NET.mode === 'host' ? k === NET.mySeat : !!p.peerId && p.peerId === hostPeerId(NET.code));
const again = new Rematch({
  phase: () => watching() ? '' : (!onlineNow() ? '' : G ? (G.role !== 'local' && view()?.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.mySeat,
  people: () => {
    if (G) return (view()?.seats || []).map((p, k) => ({ seat: k, name: p.name, host: isHostSeat(p, k), bot: p.kind === 'bot' && !p.sub, gone: !!p.away || p.kind === 'open' }));
    return (NET.lobby?.seats || []).map((p, k) => ({ seat: k, name: p.name, host: isHostSeat(p, k), bot: p.kind === 'bot', gone: p.kind === 'open' })).filter((p) => !p.gone);
  },
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  // Same seats and settings; the computer plays the seats of people who aren't playing again (Team Battle needs all 4).
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    G.st.seats.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    backToLobby();
    NET.lobby.seats.forEach((p, k) => { if (p.kind === 'open') NET.lobby.seats[k] = { name: BOTS[k], kind: 'bot', level: NET.lobby.level }; });
    hostStart();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame({ ...roomSetup(), code });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t, 3500); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
});
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

// ------------------------------------------------------------------ ⭐ backup host (shared: pinochle/js/backup.js)
// If the host leaves in the middle of a game, another player's device takes over and the game goes on.
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t, 3500), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => G?.role === 'host' && G.st.phase !== 'over',
  state: () => ({ ...G.st, setTurnTime: G.turnTime || 0, setLevel: NET.lobby?.level || 'smart' }),
  done: () => { delete G.resumeId; },
  people: () => G.st.seats.map((p, k) => ({ seat: k, name: p.name, here: p.kind === 'human' && !p.away })).filter((p) => p.seat !== NET.mySeat),
  ready: () => {},
  host: (st, h) => takeOverGame(st, h),
  join: (code) => { endOnline(); opts.vs = 'online'; form.code = code; return joinGame(); },
  changed: () => { if (G) changed(); else render(); },
});
// The room's settings and computer players, so the next host can open the same room again.
function roomSetup() {
  const v = G ? view() : null, L = NET.lobby, set = (NET.mode === 'host' ? L : NET.set) || L || {};
  const seats = v ? v.seats : L?.seats || [];
  return {
    code: NET.code, seat: NET.mySeat,
    mode: v ? v.mode : L?.mode || 'duel', size: v ? v.size : L?.size || 'classic', memory: v ? !!v.memory : !!L?.memory,
    level: set.level || 'smart', turnTime: okTurnTime(set.turnTime) ? set.turnTime : TURN_DEFAULT,
    bots: seats.map((p, k) => (p.kind === 'bot' && !p.sub && k !== NET.mySeat ? { seat: k, name: String(p.name).replace(/ 🤖$/, ''), level: p.level || set.level || 'smart' } : null)).filter(Boolean),
  };
}
function E(r) { const P = C.PIECES[r]; return P ? P.e : '❔'; }
function PN(r) { const P = C.PIECES[r]; return P ? P.e + ' ' + P.n : 'piece'; }

const ONLINE_KEY = 'captureFlag.online';   // the online game this device hosts, so a reload picks it up again
function save() {
  if (!G) return;
  try {
    if (G.role === 'host') {
      if (G.st.phase === 'over' || G.pause?.saved) localStorage.removeItem(ONLINE_KEY);
      else localStorage.setItem(ONLINE_KEY, JSON.stringify({ code: NET.code, seat: NET.mySeat, st: { ...G.st, setTurnTime: G.turnTime || 0, setLevel: NET.lobby?.level || 'smart' } }));
      return;
    }
    if (G.role !== 'local') return;
    localStorage.setItem(KEY, JSON.stringify({ st: G.st, me: G.me, local: G.local, draft: G.draft }));
  } catch (e) { /* storage full or private mode */ }
}
function saved() { const s = loadJSON(KEY); return s && s.st && s.st.phase !== 'over' && !s.pass && C.SIZES[s.st.size] ? s : null; }

let toastT = 0;
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ starting games
function clearTimers() { if (G && G.timers) G.timers.forEach((t) => clearTimeout(t)); }

function newGame(seats, mode, size, extra = {}) {
  clearTimers();
  const s = C.newMatch({ mode, size, seats, memory: opts.found === 'hide' });
  G = Object.assign({ role: 'local', st: s, me: 0, local: [0], draft: {}, sel: null, pick: null, timers: [0, 0], shown: new Set() }, extra);
  for (const seat of G.local) G.draft[seat] = draftFrom(C.smartLayout(s.size));
  ui = null;
  usageStart(); // for the 📈 Usage page
  changed();
}

// This device's player: the signed-in account if there is one, so the game counts in their stats.
function meSeat() { return { name: account.user ? account.user.name : 'You', kind: 'human', userId: account.user?.id || null }; }

function startOffline() {
  localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
  const lvl = opts.level;
  if (opts.players === 4) {
    newGame([meSeat(), { name: BOTS[1], kind: 'bot', level: lvl }, { name: BOTS[2], kind: 'bot', level: lvl }, { name: BOTS[0] + ' (partner)', kind: 'bot', level: lvl }], 'team', opts.size);
  } else {
    newGame([meSeat(), { name: BOTS[0], kind: 'bot', level: lvl }], 'duel', opts.size);
  }
}

function resume(s) {
  clearTimers();
  G = { role: 'local', st: s.st, me: s.me, local: s.local, draft: s.draft || {}, sel: null, pick: null, timers: [0, 0], shown: new Set() };
  markShown();
  ui = null;
  changed();
}

// Don't replay old battle pop-ups after loading.
function markShown() { const v = view(); if (v) v.boards.forEach((B, b) => B.battle && G.shown.add(G.me + ':' + b + ':' + B.battle.n)); }

// Setup arrangement being edited: [{ id, r }] in layout order.
let draftN = 0;
function draftFrom(layout) { return layout.map((r) => ({ id: 'd' + (draftN++), r })); }

// ------------------------------------------------------------------ doing things
function doAct(seat, a) {
  if (!G) return;
  if (G.role === 'client') { NET.net.send({ t: 'act', a }); return; }
  if (a.type === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  let err = null;
  if (a.type === 'setup') err = C.placeArmy(G.st, seat, a.layout);
  else if (a.type === 'resign') C.resign(G.st, seat);
  else err = C.act(G.st, seat, a);
  if (err) { if (G.local.includes(seat)) toast(err); return err; }
  changed();
  return null;
}

function changed() {
  if (!G) return;
  save();
  if (G.role === 'host') { checkAllBack(); G.hold = holding() ? holdPeople() : null; }
  updateClocks();
  if (G.role === 'host') broadcast();
  render();
  schedule();
}

// Computer players (on this device, or on the host for online games).
function schedule() {
  if (!G || G.role === 'client' || holding()) return;
  const s = G.st;
  if (s.phase === 'setup') {
    const k = s.seats.findIndex((p) => p.kind === 'bot' && !p.ready);
    if (k >= 0) setTimeout(() => { if (G && G.st === s && !s.seats[k].ready) doAct(k, { type: 'setup', layout: C.smartLayout(s.size) }); }, 50);
    return;
  }
  if (s.phase !== 'play') return;
  s.boards.forEach((B, b) => {
    const seat = C.seatAt(b, B.turn);
    const p = s.seats[seat];
    if (p.kind !== 'bot' || B.stuck || G.timers[b]) return;
    const otherBot = s.seats[C.seatAt(b, 1 - B.turn)].kind === 'bot';
    // A board with only computers keeps pace with the other board, so it doesn't race ahead.
    if (s.mode === 'team' && otherBot) {
      const O = s.boards[1 - b];
      if (!O.stuck && B.ply > O.ply + 2) return;
    }
    const mine = b === C.boardOf(s, G.me);
    let delay = mine ? 900 + Math.random() * 700 : 1700 + Math.random() * 900;
    if (mine && B.battle) delay += 1200;
    G.timers[b] = setTimeout(() => {
      G.timers[b] = 0;
      if (!G || G.st !== s || s.phase !== 'play' || s.boards[b].turn !== B.turn) { schedule(); return; }
      const a = practice ? practiceBotMove() : C.chooseAction(C.viewFor(s, seat, true), seat, p.level || 'smart');
      if (a) doAct(seat, a); else schedule();
    }, delay);
  });
}

// ------------------------------------------------------------------ drawing a board
function sizeBoard() {
  const main = $('main');
  const W = main.clientWidth - 20;
  let H = main.clientHeight - 20;
  const port = W < H * 1.1;
  if (!port && (watching() || watcherCount() > 0)) H -= 56;   // 👀 keep the board clear of the watch pill (bottom left)
  main.classList.toggle('port', port);
  let px = port ? Math.min(W, H * 0.7) : Math.min(H, W - 360);
  return Math.max(260, Math.floor(px));
}

// Shows board b of view v from `side`'s end (that side at the bottom).
function drawBoard(el, v, b, side, o = {}) {
  const S = C.SIZES[v.size], w = S.w, h = S.h, px = o.px, cs = px / w;
  el.style.width = el.style.height = px + 'px';
  el.style.setProperty('--cs', cs + 'px');
  if (el._key !== v.size + side) {
    el._key = v.size + side;
    el.innerHTML = `<div class="cells" style="grid-template-columns:repeat(${w},1fr);grid-template-rows:repeat(${h},1fr)"></div><div class="pieces"></div>`;
    el._pcs = new Map();
    const cells = el.firstChild;
    for (let d = 0; d < w * h; d++) {
      const i = side === 1 ? w * h - 1 - d : d;
      const c = document.createElement('div');
      c.dataset.i = i;
      cells.append(c);
    }
    if (o.onTap) cells.addEventListener('click', (e) => { const c = e.target.closest('.cell'); if (c) el._tap(Number(c.dataset.i)); });
  }
  el._tap = o.onTap || (() => {});
  const B = v.boards[b];
  const marks = o.marks || new Map();
  for (const c of el.firstChild.children) {
    const i = Number(c.dataset.i), r = Math.floor(i / w), cc = i % w;
    let cls = 'cell' + ((r + cc) % 2 ? ' dk' : '');
    if (C.isLake(v.size, i)) cls += ' lake';
    if (B.last && !o.noLast && (B.last.from === i)) cls += ' lastf';
    if (marks.has(i)) cls += ' ' + marks.get(i);
    c.className = cls;
  }
  // pieces
  const list = o.pieces || B.cells.map((p, i) => (p ? { key: p.id, p, i } : null)).filter(Boolean);
  const keep = new Set();
  const layer = el.lastChild;
  for (const { key, p, i } of list) {
    keep.add(key);
    let pe = el._pcs.get(key);
    const r = Math.floor(i / w), c = i % w;
    const dr = side === 1 ? h - 1 - r : r, dc = side === 1 ? w - 1 - c : c;
    const hid = p.r == null;
    const eye = !hid && p.seen; // a found piece: everyone knows what it is
    const sig = (hid ? 'h' : p.r) + '|' + colorOf(v, p.o) + '|' + (eye ? 'e' : '');
    if (!pe) {
      pe = document.createElement('div');
      if (o.pop !== false && el._pcs.size) pe.classList.add('pop');
      layer.append(pe); el._pcs.set(key, pe);
    }
    if (pe._sig !== sig) {
      pe._sig = sig;
      pe.innerHTML = hid ? '<span class="e">?</span>' : `<span class="e">${E(p.r)}</span>` + (typeof p.r === 'number' ? `<span class="n">${p.r}</span>` : '') + (eye ? '<span class="eye">👁</span>' : '');
    }
    pe.className = 'pc ' + colorOf(v, p.o) + (hid ? ' hid' : '') + (o.sel === key ? ' sel' : '') + (o.pick === key ? ' pick' : '') + (pe.classList.contains('pop') && !pe._done ? ' pop' : '');
    pe._done = true;
    pe.style.transform = `translate(${dc * cs}px,${dr * cs}px)`;
  }
  for (const [key, pe] of el._pcs) {
    if (keep.has(key)) continue;
    el._pcs.delete(key);
    pe.classList.add('gone');
    setTimeout(() => pe.remove(), 320);
  }
}

function pieceTile(r, color, extra = '') {
  const hid = r == null;
  return `<div class="pc ${color}${hid ? ' hid' : ''}" ${extra}>` + (hid ? '<span class="e">?</span>' : `<span class="e">${E(r)}</span>` + (typeof r === 'number' ? `<span class="n">${r}</span>` : '')) + '</div>';
}

// ------------------------------------------------------------------ main render
function render() {
  renderMain(); renderMedia(); renderHostTools();
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (NET.mode === 'host' && G?.role === 'host' && G.st.phase === 'over') logGameLength('capture-the-flag', G.st.id, lengthGuess(G.st.mode, G.st.size, G.st.memory, G.turnTime, G.st.seats), G.st.startedAt, { skip: !!G.resumed });
}
function renderMain() {
  if (practice && G) coach.show(practiceTip()); else coach.close();
  renderModal();
  const v = view();
  const board = $('board');
  if (!G || !v) { $('status').textContent = ''; $('side').innerHTML = ''; board.style.visibility = 'hidden'; return; }
  board.style.visibility = 'visible';
  $('roomTag').textContent = NET.code && G.role !== 'local' ? '🌐 ' + NET.code : '';
  // 👀 a watcher (no seat) sees board A from seat 1's end, with nothing to tap
  const W = watching();
  const me = W ? 0 : G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  const px = sizeBoard();
  const myReady = v.seats[me].ready;

  // status line
  const stt = $('status');
  let txt = '', mine = false;
  const res = v.reserves[me] || [];
  const turnOf = (bb) => { const BB = v.boards[bb], o = C.seatAt(bb, BB.turn); return BB.stuck ? 'stuck' : (v.seats[o].kind === 'bot' ? '🤖 ' : '') + nameOf(v, o) + "'s turn"; };
  if (W) txt = v.phase === 'setup' ? '👀 Hiding armies…' : v.phase === 'over' ? overText(v) : '👀 ' + turnOf(0);   // (the side panel shows board B's turn)
  else if (v.phase === 'setup') txt = myReady ? 'Waiting for the others to hide their armies…' : 'Hide your army! 🫣';
  else if (v.phase === 'over') txt = overText(v);
  else if (B.turn === side) {
    mine = true;
    const left = C.flagTurnsLeft(v, me);
    txt = left === 1 ? 'Put down your 🚩 flag now!' : left ? `Your turn! Put your 🚩 down within ${left} turns` : 'Your turn!';
  }
  else if (B.stuck) txt = "Nobody can move here. Wait for your partner!";
  else { const o = C.seatAt(b, B.turn); txt = (v.seats[o].kind === 'bot' ? '🤖 ' : '') + nameOf(v, o) + (v.seats[o].kind === 'bot' ? ' is thinking…' : "'s turn"); }
  stt.textContent = txt; stt.classList.toggle('mine', mine);

  // board
  const marks = new Map();
  let pieces = null, sel = null, pick = null;
  if (W) { /* 👀 nothing to pick or move */ }
  else if (v.phase === 'setup' && !myReady && G.draft[me]) {
    const S = C.SIZES[v.size];
    pieces = G.draft[me].map((d, k) => ({ key: d.id, p: { r: d.r, o: me }, i: C.cellFor(v.size, side, Math.floor(k / S.w), k % S.w) }));
    B.cells.forEach((p, i) => { if (p && p.o !== me) pieces.push({ key: p.id, p, i }); });
    for (const x of pieces) if (x.p.o === me) marks.set(x.i, 'zone');
    pick = G.pick != null ? G.draft[me][G.pick].id : null;
  } else if (v.phase === 'play' && B.turn === side) {
    if (G.sel && G.sel.cell != null) {
      const p = B.cells[G.sel.cell];
      if (p && p.o === me) { sel = p.id; for (const m of C.pieceMoves(v, b, G.sel.cell)) marks.set(m.to, m.atk ? 'hit' : 'dot'); }
    } else if (G.sel && G.sel.pid != null) {
      for (const i of C.dropSquares(v, me, groupOf(res, G.sel.pid) === 'F')) marks.set(i, 'drop');
    }
  }
  if (B.last && v.phase === 'play' && B.last.to != null) marks.set(B.last.to, (marks.get(B.last.to) || '') + ' lastf');
  drawBoard(board, v, b, side, { px, marks, pieces, sel, pick, viewer: me, onTap: tapCell });

  renderSide(v, px);
  showBattle(v);
  maybeReport(v);
}

function overText(v) {
  if (v.winner === -1) return "It's a draw!";
  if (watching()) return teamName(v.winner) + ' wins! 🎉';
  const myTeam = C.teamOf(v, G.me);
  return v.winner === myTeam ? 'You win! 🎉' : teamName(v.winner) + ' wins!';
}

function renderSide(v, px) {
  const W = watching();   // 👀 a watcher: seat 1's side of the table, but nothing is theirs
  const me = W ? 0 : G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  const enemy = C.seatAt(b, 1 - side);
  let h = '';
  if (W) h += `<div class="box"><h3>👀 Watching</h3><p class="tip">You can see the game, but not anybody's hidden pieces. They show at the end.</p></div>`;
  if (v.phase === 'setup' && !v.seats[me].ready && !W) {
    h += `<div class="box"><h3>🫣 Hide your army</h3>
      <p class="tip">Tap two of your pieces to swap them. Hide your 🚩 flag and guard it with 💣 bombs!</p>
      <div class="btns" style="margin-top:10px"><button class="btn small" id="mixBtn">🎲 Mix up</button><button class="btn small" id="smartBtn">🧠 Smart</button></div>
      <div class="btns" style="margin-top:10px"><button class="btn green" id="readyBtn">✅ Ready!</button></div></div>`;
    h += `<div class="box"><h3>${v.size === 'quick' ? '⚡ 8×8 army: fewer pieces (⬇️)' : '🏰 10×10 army'}</h3>${armyTable(v.size === 'quick' ? 'q' : 'c')}</div>`;
  } else if (v.phase === 'setup') {
    h += `<div class="box"><h3>Getting ready</h3>` + v.seats.map((p, s) => `<div class="plr"><span class="dot ${colorOf(v, s)}"></span>${esc(p.name)} <small>${p.ready ? '✅ ready' : '…hiding'}</small></div>`).join('') + '</div>';
  }
  if (v.mode === 'team') {
    const f = v.flags || [0, 0];
    h += `<div class="box"><div class="flags"><span class="t red">🔴 ${'🚩'.repeat(f[0]) || '—'}</span><span class="t blue">🔵 ${'🚩'.repeat(f[1]) || '—'}</span></div>
      <p class="tip" style="text-align:center">${W ? 'The first team to hold all 4 flags wins!' : `Get all 4 flags to win! You're on ${teamName(C.teamOf(v, me))} with ${esc(nameOf(v, C.partnerOf(me)))}.`}</p></div>`;
  }
  // players: my board first, then (Team Battle) my partner's board
  wantAvatars(v.seats.map((p) => p.userId));
  const plr = (s) => {
    const p = v.seats[s], bs = v.boards[C.boardOf(v, s)];
    return `<div class="plr ${colorOf(v, s)}${v.phase === 'play' && bs.turn === C.sideOf(s) ? ' turn' : ''}"><span class="pav" data-vid="${s}">${seatAv(p, s)}</span><span class="pn">${esc(nameOf(v, s))}${s === me && !W ? ' <small>(you)</small>' : ''}${p.away ? ' <small>📴 away</small>' : ''}${mediaTags(p)}</span></div>`;
  };
  if (v.mode === 'team') {
    const pt = C.partnerOf(me), pb = C.boardOf(v, pt);
    h += `<div class="box"><h3>${W ? 'Board A' : 'Your board'}</h3>${plr(enemy)}${plr(me)}<h3 style="margin-top:8px">${W ? 'Board B' : "Partner's board"}</h3>${plr(C.seatAt(pb, 1 - C.sideOf(pt)))}${plr(pt)}</div>`;
  } else h += '<div class="box">' + plr(enemy) + plr(me) + '</div>';
  if (W && v.mode === 'team' && v.phase !== 'setup') {
    // 👀 everybody's extra pieces are secret to a watcher: just how many each has
    h += '<div class="box"><h3>🎁 Extra pieces in hand</h3>' + v.seats.map((p, s) => `<div class="plr"><span class="dot ${colorOf(v, s)}"></span>${esc(p.name)} <small>${(v.reserves[s] || []).length ? `🤫 ${v.reserves[s].length} secret` : '—'}</small></div>`).join('') + '</div>';
    const pt = C.partnerOf(me), pb = C.boardOf(v, pt), PB = v.boards[pb], pside = C.sideOf(pt), pen = C.seatAt(pb, 1 - pside);
    h += `<div class="box"><div class="minihead"><span>Board B</span><span class="soft">${v.phase === 'play' ? (PB.stuck ? 'stuck' : esc(PB.turn === pside ? nameOf(v, pt) : nameOf(v, pen)) + "'s turn") : ''}</span></div>
      <div class="board mini" id="miniBoard"></div></div>`;
  } else if (v.mode === 'team' && v.phase !== 'setup') {
    const res = v.reserves[me] || [];
    const myTurn = v.phase === 'play' && B.turn === side;
    h += `<div class="box"><h3>🎁 Your extra pieces${res.length ? '' : ''}</h3>`;
    if (!res.length) h += '<p class="tip">When your partner knocks out an enemy, you get it here. Tap it, then tap a glowing square to drop it.</p>';
    else {
      const groups = groupRes(res);
      h += '<div class="tray">' + groups.map((g) => pieceTile(g.r, colorOf(v, me), `data-pid="${g.id}" style="${G.sel && G.sel.pid != null && groupOf(res, G.sel.pid) === g.r ? 'box-shadow:0 0 0 4px var(--gold),0 0 14px var(--gold)' : ''}"`).replace('</div>', (g.n > 1 ? `<span class="cnt">${g.n}</span>` : '') + '</div>')).join('') + '</div>';
      if (myTurn) h += '<p class="tip">Tap a piece, then a glowing square in your home rows. That is your turn. The other team won\'t know what you dropped!</p>';
      const left = C.flagTurnsLeft(v, me);
      if (res.some((p) => p.r === 'F')) h += `<p class="tip" style="color:var(--gold);font-weight:800">${left === 1 ? '🚩 You must put your flag down this turn!' : left ? `🚩 You have no flag on your board: put this one down within ${left} turns.` : '🚩 This spare flag is safe in your hand while your own flag is on the board.'}</p>`;
    }
    h += '</div>';
    // partner's board
    const pt = C.partnerOf(me), pb = C.boardOf(v, pt), PB = v.boards[pb], pside = C.sideOf(pt);
    const pen = C.seatAt(pb, 1 - pside);
    const who = PB.turn === pside ? nameOf(v, pt) : nameOf(v, pen);
    h += `<div class="box"><div class="minihead"><span>🤝 ${esc(nameOf(v, pt))} vs ${esc(nameOf(v, pen))}</span><span class="soft">${v.phase === 'play' ? (PB.stuck ? 'stuck' : esc(who) + "'s turn") : ''}</span></div>
      <div class="board mini" id="miniBoard"></div>`;
    const er = v.reserves[pt] || [], ee = v.reserves[pen] || [];
    if (er.length || ee.length) h += `<div style="display:flex;gap:10px;margin-top:8px;font-size:14px;flex-wrap:wrap"><div>${esc(nameOf(v, pt))}: <div class="tray small">${groupRes(er).map((g) => pieceTile(g.r, colorOf(v, pt))).join('')}</div></div><div>${esc(nameOf(v, pen))}: ${ee.length ? `🤫 ${ee.length} secret piece${ee.length > 1 ? 's' : ''}` : '—'}</div></div>`;
    h += '</div>';
  }
  // enemy pieces left
  if (v.phase !== 'setup') {
    // 👀 a watcher gets this box for both sides of board A
    for (const en of W ? [enemy, me] : [enemy]) {
      const cnt = (v.counts && v.counts[en]) || {};
      const army = C.SIZES[v.size].army;
      const secret = (v.surprise && v.surprise[en]) || 0, hand = (v.reserves[en] || []).length;
      h += `<div class="box"><h3>${TEAM_DOT[C.teamOf(v, en)]} ${W ? esc(nameOf(v, en)) + '’s pieces left' : 'Enemy pieces left'}</h3><div class="left">` +
        C.ORDER.filter((r) => army[r] || cnt[r]).map((r) => `<div class="${cnt[r] ? '' : 'zero'}"><span class="e">${E(r)}</span>${typeof r === 'number' ? r : ''}<span class="soft">×${cnt[r] || 0}</span></div>`).join('') + '</div>' +
        (v.mode === 'team' ? `<p class="tip">🤫 Secret dropped pieces on the board: <b>${secret}</b> · waiting in their hand: <b>${hand}</b></p>` : '') + '</div>';
    }
  }
  if (v.mode === 'team' && v.events.length) {
    h += '<div class="box"><h3>📣 What happened</h3><div class="log">' + v.events.slice(-8).reverse().map((e) => `<div>${evText(v, e)}</div>`).join('') + '</div></div>';
  }
  const sideEl = $('side');
  const scroll = sideEl.scrollTop;
  sideEl.innerHTML = h;
  sideEl.scrollTop = scroll;
  if ($('mixBtn')) {
    $('mixBtn').onclick = () => { G.draft[me] = draftFrom(C.randomLayout(v.size)); G.pick = null; save(); render(); };
    $('smartBtn').onclick = () => { G.draft[me] = draftFrom(C.smartLayout(v.size)); G.pick = null; save(); render(); };
    $('readyBtn').onclick = () => { const layout = G.draft[me].map((d) => d.r); G.pick = null; $('main').scrollTop = 0; doAct(me, { type: 'setup', layout }); };
  }
  for (const el of sideEl.querySelectorAll('.tray .pc[data-pid]')) el.onclick = () => tapReserve(Number(el.dataset.pid));
  const mini = $('miniBoard');
  if (mini) {
    const pt = C.partnerOf(me);
    const mpx = Math.min(sideEl.clientWidth - 24, 320);
    drawBoard(mini, v, C.boardOf(v, pt), C.sideOf(pt), { px: Math.max(160, mpx), viewer: me, pop: false });
  }
}

// Both armies side by side, with the pieces the 8×8 board has fewer of marked.
function armyTable(highlight) {
  const A = C.SIZES.classic.army, Q = C.SIZES.quick.army;
  const rows = C.ORDER.map((r) => {
    const fewer = Q[r] < A[r];
    return `<tr${fewer ? ' class="fewer"' : ''}><td><span class="e">${E(r)}</span> ${C.PIECES[r].n}${typeof r === 'number' ? ' ' + r : ''}</td><td>${A[r]}</td><td>${Q[r]}${fewer ? ' ⬇️' : ''}</td></tr>`;
  }).join('');
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return `<table class="army ${highlight || ''}"><tr><th>Piece</th><th>🏰 10×10</th><th>⚡ 8×8</th></tr>${rows}<tr><th>Total</th><th>${sum(A)}</th><th>${sum(Q)}</th></tr></table>`;
}

function groupRes(res) {
  const m = new Map();
  for (const p of res) { if (!m.has(p.r)) m.set(p.r, { r: p.r, id: p.id, n: 0 }); m.get(p.r).n++; }
  return C.ORDER.filter((r) => m.has(r)).map((r) => m.get(r));
}
function groupOf(res, pid) { const p = res.find((x) => x.id === pid); return p ? p.r : null; }

function evText(v, e) {
  const nm = (s) => `<b>${esc(nameOf(v, s))}</b>`;
  const own = (s) => (s === G.me ? '<b>Your</b>' : `<b>${esc(nameOf(v, s))}</b>'s`);
  if (e.k === 'drop') return `${nm(e.seat)} dropped ${e.r == null ? 'a secret piece 🤫' : e.r === 'F' ? 'the 🚩 flag' : PN(e.r)}`;
  if (e.k === 'pass') return `${nm(e.seat)} can't move`;
  if (e.k === 'battle') {
    let t;
    if (e.res === 'win') t = `${own(e.a.o)} ${E(e.a.r)} beat ${own(e.d.o).replace('<b>Your</b>', '<b>your</b>')} ${E(e.d.r)}`;
    else if (e.res === 'lose') t = `${own(e.d.o)} ${E(e.d.r)} stopped ${own(e.a.o).replace('<b>Your</b>', '<b>your</b>')} ${E(e.a.r)}`;
    else t = `${E(e.a.r)} and ${E(e.d.r)} knocked each other out`;
    const g = (e.give || []).filter((x) => x != null);
    if (g.length) t += ' → ' + g.map((s) => (s === G.me ? '<b>you</b>' : nm(s))).join(' & ') + ' 🎁';
    return t;
  }
  return '';
}

// ------------------------------------------------------------------ taps
function tapCell(i) {
  const v = view();
  if (!v || watching()) return;
  if (practice && !practiceTap(i)) return;
  const me = G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  if (v.phase === 'setup') {
    if (v.seats[me].ready || !G.draft[me]) return;
    const S = C.SIZES[v.size];
    let k = -1;
    for (let kk = 0; kk < S.rows * S.w; kk++) if (C.cellFor(v.size, side, Math.floor(kk / S.w), kk % S.w) === i) k = kk;
    if (k < 0) { G.pick = null; render(); return; }
    if (G.pick == null) G.pick = k;
    else if (G.pick === k) G.pick = null;
    else { const d = G.draft[me]; [d[G.pick], d[k]] = [d[k], d[G.pick]]; G.pick = null; save(); }
    render();
    return;
  }
  if (v.phase !== 'play') return;
  if (B.turn !== side) { const p = B.cells[i]; if (p && p.o === me) toast('Wait for your turn!', 1200); return; }
  const p = B.cells[i];
  const res = v.reserves[me] || [];
  const flag = res.find((x) => x.r === 'F');
  const must = C.flagTurnsLeft(v, me) === 1;
  if (G.sel && G.sel.pid != null) {
    if (C.dropSquares(v, me, groupOf(res, G.sel.pid) === 'F').includes(i)) { const pid = G.sel.pid; G.sel = null; doAct(me, { type: 'drop', pid, to: i }); return; }
  }
  if (G.sel && G.sel.cell != null) {
    const m = C.pieceMoves(v, b, G.sel.cell).find((x) => x.to === i);
    if (m) { const from = G.sel.cell; G.sel = null; doAct(me, { type: 'move', from, to: i }); return; }
  }
  if (must) { G.sel = { pid: flag.id }; toast('Time to put your 🚩 flag down! Tap a glowing square.'); render(); return; }
  if (p && p.o === me) {
    if (p.r === 'B' || p.r === 'F') { G.sel = null; toast(p.r === 'B' ? "💣 Bombs can't move." : "🚩 The flag can't move.", 1400); render(); return; }
    if (!C.pieceMoves(v, b, i).length) { G.sel = null; toast("That one is stuck.", 1200); render(); return; }
    G.sel = G.sel && G.sel.cell === i ? null : { cell: i };
  } else G.sel = null;
  render();
}

function tapReserve(pid) {
  const v = view();
  if (!v || v.phase !== 'play' || watching()) return;
  const B = v.boards[C.boardOf(v, G.me)];
  if (B.turn !== C.sideOf(G.me)) { toast('Wait for your turn!', 1200); return; }
  const res = v.reserves[G.me];
  const flag = res.find((x) => x.r === 'F');
  if (flag && pid !== flag.id && C.flagTurnsLeft(v, G.me) === 1) { pid = flag.id; toast('Time to put your 🚩 flag down!'); }
  if (!C.dropSquares(v, G.me, groupOf(res, pid) === 'F').length) { toast('Your home rows are full.'); return; }
  G.sel = G.sel && G.sel.pid === pid ? null : { pid };
  render();
}


// ------------------------------------------------------------------ 🎓 learn to play
// A short practice battle on the 8×8 board with a few pieces each, against Robo (whose moves are scripted). The coach
// (pinochle/js/coach.js) shows moving, attacking, the 🐭 Mouse's trick and the 🐇 Rabbit's long run to the enemy flag.
// Only the coached move can be made. Nothing is saved or counted, and a saved game on this device is left alone.
let practice = null;   // { intro, bot: Robo moves made }
const coach = new window.JGCoach({ name: '🚩 Capture the Flag', avoid: '#board', onExit: () => endPractice() });
// [from, to] for you, then Robo's reply. Board squares: row * 8 + column, row 0 at Robo's end.
const P_MOVES = [[43, 35], [35, 27], [44, 36], [36, 28], [56, 0]];
const P_BOT = [[19, 27], [20, 28], [13, 12], [12, 4]];
const P_INTRO = [
  { title: '🚩 Welcome to Capture the Flag!', body: '<p>Each army hides a 🚩 <b>flag</b>. Take the other army’s flag to win!</p><p>You can see your own pieces. Robo’s pieces are secret <b>❔</b> until they fight.</p>' },
  { title: '🔢 Bigger wins', body: '<p>Every animal has a number: 🐉 10 is the strongest, 🐭 1 the smallest.</p><p>Move onto an enemy to <b>attack</b>: both are shown and the bigger number wins. In a real game you hide your army first; this time it’s done for you.</p>' },
];
function startPractice() {
  clearTimers();
  const s = C.newMatch({ mode: 'duel', size: 'quick', seats: [{ name: 'You', kind: 'human' }, { name: 'Robo', kind: 'bot', level: 'easy' }] });
  const put = (i, r, o) => { s.boards[0].cells[i] = { id: s.nextId++, r, o, seen: false, mv: false }; };
  put(63, 'F', 0); put(62, 'B', 0); put(43, 8, 0); put(44, 1, 0); put(56, 2, 0);
  put(0, 'F', 1); put(1, 'B', 1); put(19, 6, 1); put(20, 10, 1); put(13, 7, 1);
  s.boards[0].cells[20].seen = true;   // Robo's Dragon has been found already, so it shows
  s.seats.forEach((p) => { p.ready = true; });
  s.phase = 'play';
  practice = { intro: 0, bot: 0 };
  G = { role: 'practice', st: s, me: 0, local: [0], draft: {}, sel: null, pick: null, timers: [0, 0], shown: new Set(), overSeen: true };   // (the coach shows the end, not the game-over box)
  ui = null;
  changed();
}
function endPractice(then) {
  if (!practice) return;
  clearTimers(); clearTimeout(battleT); $('battle').classList.remove('show');
  practice = null; coach.close();
  G = null; ui = 'menu';
  render();
  if (then === 'again') startPractice();
  if (then === 'play') { ui = 'menu'; render(); }
}
const pMove = () => P_MOVES[G.st.boards[0].ply / 2];
function practiceBotMove() {
  const m = P_BOT[practice.bot++];
  return m ? { type: 'move', from: m[0], to: m[1] } : null;
}
// Taps on the board: only the coached piece, then its coached square.
function practiceTap(i) {
  const v = view(), B = v.boards[0];
  if (practice.intro < P_INTRO.length) { toast('Tap Next ▶️ in the tip box first.'); return false; }
  if (v.phase !== 'play' || B.turn !== 0) return true;   // (the game ignores taps out of turn by itself)
  const m = pMove(); if (!m) return false;
  if (i === m[0] || (G.sel && G.sel.cell === m[0] && i === m[1])) return true;
  toast(G.sel && G.sel.cell === m[0] ? 'In practice, tap the square with the 👆.' : 'In practice, tap the piece with the 👆.', 1600);
  return false;
}
function practiceTip() {
  const i = practice.intro;
  if (i < P_INTRO.length) return { ...P_INTRO[i], step: `${i + 1}/${P_INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const v = view(), B = v.boards[0];
  if (v.phase === 'over') return { title: '🏆 You captured the flag!', where: 'top',
    body: '<p>The 🐇 Rabbit is weak, but it can <b>run</b> as far as it likes in a straight line.</p><p>In a real game, hide your 🚩 at the back and guard it with 💣 bombs: they can’t move, and they knock out anyone who attacks them (except the 🦡 Badger, who clears them).</p>',
    buttons: [['▶️ Play for real', () => endPractice('play')], ['🔁 Practice again', () => endPractice('again')]] };
  if (B.turn !== 0) return { title: '🤖 Robo’s turn', body: '<p>Robo is moving…</p>' };
  const m = pMove(); if (!m) return { title: '…', body: '' };
  const picked = G.sel && G.sel.cell === m[0];
  const ring = (k) => `#board .cell[data-i="${k}"]`;
  const step = B.ply / 2;
  const T = [
    ['🦁 Move forward', '<p>Tap your 🦁 <b>Lion</b> (8), then tap the dot in front of it. Animals move <b>one</b> square: up, down or sideways.</p>', 'Now tap the dot to move there.'],
    ['⚔️ Attack!', '<p>A secret ❔ piece came close. Your Lion is strong, so let’s attack! Tap the 🦁, then the red square.</p>', 'Tap the ❔ to attack it!'],
    ['🐉 Uh-oh, a Dragon!', '<p>Robo’s 🐉 Dragon (10) was found in an earlier battle, so everyone can see it. It beats everyone… except the 🐭 <b>Mouse</b>, if the Mouse attacks first! Move your 🐭 up next to it.</p>', 'Tap the dot to move the Mouse.'],
    ['🐭 Mouse attack!', '<p>Now the Mouse attacks the Dragon! Tap the 🐭, then the 🐉.</p>', 'Tap the 🐉!'],
    ['🐇 Run, Rabbit, run!', '<p>The 🐇 <b>Rabbit</b> can run any distance in a straight line. Robo’s ❔ in the corner hasn’t moved… maybe it’s the flag! Tap the 🐇.</p>', 'Tap the far corner to run all the way there!'],
  ][step];
  return { title: T[0], point: ring(picked ? m[1] : m[0]), body: picked ? `<p>${T[2]}</p>` : T[1] };
}

// ------------------------------------------------------------------ battle pop-up
let battleT = 0;
function showBattle(v) {
  const b = C.boardOf(v, watching() ? 0 : G.me), B = v.boards[b];   // 👀 a watcher follows board A
  const bt = B.battle;
  if (!bt) return;
  const key = G.me + ':' + b + ':' + bt.n;
  if (G.shown.has(key)) return;
  G.shown.add(key);
  const el = $('battle');
  const ca = colorOf(v, bt.a.o), cd = colorOf(v, bt.d.o);
  let msg, sub = '';
  const A = C.PIECES[bt.a.r], D = C.PIECES[bt.d.r];
  if (bt.d.r === 'F') msg = '🚩 Flag captured!';
  else if (bt.d.r === 'B' && bt.res === 'win') msg = `${A.e} ${A.n} clears the bomb!`;
  else if (bt.d.r === 'B') msg = `💥 Boom! Bye-bye ${A.n}!`;
  else if (bt.a.r === 1 && bt.d.r === 10) msg = '🐭 The Mouse beats the Dragon!';
  else if (bt.res === 'win') msg = `${A.e} ${A.n} wins!`;
  else if (bt.res === 'lose') msg = `${D.e} ${D.n} wins!`;
  else msg = 'Same number: both out!';
  const g = (bt.give || []).filter((x) => x != null);
  if (g.length) sub = '🎁 ' + g.map((s) => (s === G.me ? 'You get' : nameOf(v, s) + ' gets')).join(', ') + ' the knocked-out piece' + (g.length > 1 ? 's' : '') + '!';
  else if (bt.d.r === 'F' && v.mode === 'team') sub = 'The flag goes to the partner!';
  el.innerHTML = `<div class="card"><div class="vs">${pieceTile(bt.a.r, ca, bt.res !== 'win' ? 'data-l' : '')}<span class="x">⚔️</span>${pieceTile(bt.d.r, cd, bt.res !== 'lose' ? 'data-l' : '')}</div><div class="msg">${esc(msg)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
  for (const p of el.querySelectorAll('[data-l]')) p.classList.add('lost');
  el.classList.add('show');
  clearTimeout(battleT);
  battleT = setTimeout(() => el.classList.remove('show'), 2000);
}

// ------------------------------------------------------------------ pop-ups
function renderModal() {
  const ov = $('overlay'), m = $('modal');
  if (ui === 'over' && !(G && view() && view().phase === 'over')) ui = null;
  if (!ui && G && view() && view().phase === 'over' && !G.overSeen) { G.overSeen = true; ui = 'over'; }
  ov.classList.toggle('show', !!ui);
  ov.classList.toggle('solid', ui === 'menu' && !G);
  if (NET.lost && NET.mode === 'client') {   // 🔁 the host left: the next host is opening the room again
    ov.classList.add('show'); ov.classList.remove('solid'); m.style.maxWidth = '';
    m.innerHTML = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
    bindModal(); return;
  }
  const pm = pauseModal();
  if (pm) { ov.classList.add('show'); ov.classList.remove('solid'); m.innerHTML = pm; m.style.maxWidth = ''; bindModal(); return; }
  if (!ui) { m.innerHTML = ''; return; }
  const f = MODALS[ui];
  m.innerHTML = f ? f() : '';
  m.style.maxWidth = ui === 'help' || ui === 'stats' ? '860px' : '';
  bindModal();
}

// A seat's face: the account's cartoon avatar, a robot for computers, or a smiley.
const seatAv = (p, s) => avatarHTML(p.kind === 'bot' ? null : p.userId, p.kind === 'bot' ? '🤖' : p.kind === 'open' ? '🪑' : ['🙂', '😎', '🤠', '🥳'][s % 4], '100%');
// What each setting means, for the pop-up when someone taps it (on the main screen and in the waiting room).
const OPT_HELP = {
  players: '👤 1 vs 1: two players, one board.\n👥 Team Battle: four players on two boards, in two teams. Pieces you knock out go to your partner. The first team to hold all four flags wins.',
  vs: '🤖 Computer: play against the computer on this device.\n🌐 Online: everyone plays on their own device. One person hosts a game and the others join with the code.',
  size: '🏰 Classic 10×10: the big board, with 40 pieces each.\n⚡ Quick 8×8: a smaller board with 24 pieces each, so the game is shorter.',
  found: '👀 Stay shown: once a battle shows a piece, it stays face-up for everyone. Great for younger players!\n🧠 Memory: after a battle, pieces turn secret again, so you have to remember them.',
  level: 'How well the 🤖 computer players play. 🟢 Easy makes more mistakes. 🔴 Smart thinks harder.',
  turnTime: 'How long each player gets for a move. When the time runs out, the computer makes that one move for them, so nobody is left waiting. Hiding your army at the start gets 3 times as long. “∞ None” means there is no time limit.',
};
const chip = (key, val, label, cur) => `<button class="chip${cur === val ? ' on' : ''}" data-k="${key}" data-v="${val}">${label}</button>`;

const MODALS = {
  menu() {
    const sv = saved();
    const team = opts.players === 4;
    let h = `<h2 style="font-size:36px">🚩 Capture the Flag</h2><p class="soft">Hide your army, find the enemy flag!</p>` + accountHTML();
    if (G && G.role !== 'local' && view() && view().phase !== 'over') h += `<button class="big green" data-a="close">▶️ Back to the game</button>`;
    else if (sv) h += `<button class="big green" data-a="resume">▶️ Keep playing<small>${sv.st.mode === 'team' ? 'Team Battle' : 'vs Computer'}</small></button>`;
    h += `<div class="opt"><span class="ol">${tip('Players', OPT_HELP.players)}</span>${chip('players', 2, '👤 1 vs 1', opts.players)}${chip('players', 4, '👥 Team Battle (4)', opts.players)}</div>`;
    h += `<div class="opt"><span class="ol">${tip('Play with', OPT_HELP.vs)}</span>${chip('vs', 'bot', '🤖 Computer', opts.vs)}${chip('vs', 'online', '🌐 Online', opts.vs)}</div>`;
    h += `<div class="opt"><span class="ol">${tip('Board', OPT_HELP.size)}</span>${chip('size', 'classic', '🏰 Classic 10×10', opts.size)}${chip('size', 'quick', '⚡ Quick 8×8', opts.size)}</div>`;
    h += `<div class="opt"><span class="ol">${tip('Found pieces', OPT_HELP.found)}</span>${chip('found', 'show', '👀 Stay shown', opts.found)}${chip('found', 'hide', '🧠 Memory', opts.found)}</div>`;
    h += `<p class="tip" style="text-align:left;margin-top:0">${opts.found === 'hide' ? '🧠 Memory: after a battle, pieces turn secret again. Can you remember them?' : '👀 Stay shown: once a battle shows a piece, it stays face-up with a 👁 for everyone. Great for younger players!'}</p>`;
    h += `<div class="opt"><span class="ol">${tip('Computer', OPT_HELP.level)}</span>${chip('level', 'easy', '🟢 Easy', opts.level)}${chip('level', 'smart', '🔴 Smart', opts.level)}</div>`;
    if (opts.size === 'quick') h += `<details class="armybox" open><summary>⚡ 8×8 uses a smaller army (⬇️ = fewer)</summary>${armyTable('q')}</details>`;
    else h += `<details class="armybox"><summary>🏰 10×10 army: 40 pieces each (compare with 8×8)</summary>${armyTable('c')}</details>`;
    if (team) h += `<p class="tip" style="text-align:left">👥 Team Battle: two boards, two teams. What you knock out goes to your partner to drop on their board. Hold all 4 flags to win!${opts.vs === 'bot' ? ' You and a 🤖 partner vs two 🤖.' : ''}</p>`;
    if (opts.vs === 'online') {
      h += account.user ? '' : `<div class="opt"><span class="ol">Your name</span><input class="txt" id="nameIn" maxlength="14" placeholder="Name" value="${esc(form.name)}"></div>`;
      h += `
        <div class="menugrid"><div><button class="big go" data-a="host" style="width:100%">🏠 Host a game<small>Get a code to share</small></button>${pickCodeButton()}</div>
        <div style="display:flex;flex-direction:column;gap:8px"><input class="txt codein" id="codeIn" maxlength="5" placeholder="CODE" value="${esc(form.code)}"><div style="display:flex;gap:8px"><button class="btn" data-a="join" style="flex:1">🚪 Join</button><button class="btn gray" data-a="watch" style="flex:1">👀 Watch</button></div></div></div>
        <p class="soft" style="font-size:14px;margin:4px 0 0">👀 Watch: see the game without playing.</p>`;
      if (NET.msg) h += `<p style="color:#ffa8a8;font-weight:700">${esc(NET.msg)}</p>`;
      if (NET.busy) h += `<p>⏳ Connecting…</p>`;
    } else h += `<button class="big go" data-a="start" style="margin-top:12px">▶️ Start${sv ? ' a new game' : ''}</button>`;
    h += `<div class="row"><button class="btn small gray" data-a="stats">📊 Stats</button><button class="btn small gray" data-a="help">❓ How to play</button><a class="btn small gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>`;
    h += `<button class="big learn" data-a="learn" style="margin-top:10px">🎓 Learn to play<small>A short practice battle with a coach</small></button>`;
    return h;
  },
  stats() { return statsHTML(); },
  lobby() {
    const L = NET.lobby;
    if (!L) return '<p>⏳ Connecting…</p>';
    const host = NET.mode === 'host';
    wantAvatars(L.seats.map((p) => p.userId));
    let h = `${NAME_TAG}<h2>🌐 ${L.mode === 'team' ? 'Team Battle' : '1 vs 1'} online</h2><p>Room code:</p><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
      <p class="soft">Others open Capture the Flag, choose 🌐 Online and type this code.</p>`;
    const seatBox = (s) => {
      const p = L.seats[s], col = C.teamOf(L, s) === 0 ? 'red' : 'blue';
      let inner = `<div class="seatrow"><span class="pav" data-vid="${s}">${seatAv(p, s)}</span><b>${p.kind === 'open' ? '…open seat' : esc(p.name)}${s === NET.mySeat ? ' (you)' : ''}${mediaTags(p)}</b></div>`;
      if (L.mode === 'team') inner += `<small>Board ${s < 2 ? 'A' : 'B'} · ${TEAM[C.teamOf(L, s)]} team</small>`;
      const btns = [];
      if ((p.kind !== 'human' || s === NET.mySeat) && !watching()) {   // 👀 a watcher has no seat to move
        if (p.kind !== 'human') btns.push(`<button data-a="sit" data-s="${s}">🪑 Sit here</button>`);
        if (host && p.kind === 'open') btns.push(`<button data-a="bot" data-s="${s}">🤖 Computer</button>`);
        if (host && p.kind === 'bot') btns.push(`<button data-a="open" data-s="${s}">❌ Remove</button>`);
      }
      return `<div class="seatc ${col}">${inner}${btns.join('')}</div>`;
    };
    if (L.mode === 'team') h += `<p class="tip">Partners play on different boards: Red team = seats 1 &amp; 4, Blue team = seats 2 &amp; 3.</p>`;
    h += '<div class="seats">' + L.seats.map((_, s) => seatBox(s)).join('') + '</div>';
    h += settingsList([
      { label: '🎮 Players', value: L.mode === 'team' ? '👥 Team Battle' : '👤 1 vs 1', text: OPT_HELP.players },
      { label: '🗺️ Board', value: L.size === 'quick' ? '⚡ Quick 8×8' : '🏰 Classic 10×10', text: OPT_HELP.size },
      { label: '🔍 Found pieces', value: L.memory ? '🧠 Memory' : '👀 Stay shown', text: OPT_HELP.found },
      { label: '🤖 Computer', value: L.level === 'easy' ? '🟢 Easy' : '🔴 Smart', text: OPT_HELP.level },
      host ? null : { label: '⏱️ Each turn', value: turnLabel(), text: OPT_HELP.turnTime },
    ], host ? '⚙️ Game settings' : undefined);
    h += timeEstimate('capture-the-flag', lengthGuess(L.mode, L.size, L.memory, L.turnTime ?? TURN_DEFAULT, L.seats));
    h += turnTimeHTML(host);
    if (NET.media) h += `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>`;
    h += watchLobbyHTML();   // 👀 who's watching, Allow watchers, 🪑 give a watcher a seat
    const full = L.seats.every((p) => p.kind !== 'open');
    if (host) h += `<div class="row"><button class="btn go" data-a="go" ${full ? '' : 'disabled'}>▶️ Start</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>${full ? '' : '<p class="soft">Fill every seat with a person or a 🤖 computer.</p>'}`;
    else h += `<p>⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray" data-a="leave">🚪 ${watching() ? 'Stop watching' : 'Leave'}</button></div>`;
    h += lobbyHelpButton() + inviteButton(NET.code);
    return h;
  },
  over() {
    const v = view();
    const W = watching();   // 👀 a watcher is on no team and gets no stats or friend button
    const myTeam = W ? -9 : C.teamOf(v, G.me);
    const won = W || v.winner === myTeam;
    let why = '';
    if (v.why === 'flag') why = 'The 🚩 flag was captured!';
    else if (v.why === 'flags') why = 'They hold all four 🚩 flags!';
    else if (v.why === 'stuck') why = v.mode === 'team' ? 'Nobody could move any more.' : 'The other side had nothing left that could move.';
    else if (v.why === 'resign') why = 'The other side gave up.';
    let h = `<div class="banner">${v.winner === -1 ? '🤝' : won ? '🏆' : '😮'} ${esc(overText(v))}</div><p>${why}</p><p class="soft">All the hidden pieces are showing now.</p>` + (W ? '' : reportNote());
    if (!W) h += friendButton(v.seats);   // 👥 ask the other players to be friends
    if (W) h += `<p>⏳ The host can start a new game. You can ask to play in the waiting room.</p><div class="row"><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="leave">🚪 Stop watching</button></div>`;
    else if (G.role === 'client') h += again.html(esc) + `<div class="row"><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
    else if (G.role === 'host') h += again.html(esc) + `<div class="row"><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="leave">🚪 Leave</button><button class="btn gray" data-a="again">⚙️ Change settings</button></div>`;
    else h += `<div class="row"><button class="btn go" data-a="again">🔁 Play again</button><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="${G.role === 'host' ? 'leave' : 'menu'}">☰ Menu</button></div>`;
    return h;
  },
  confirmNew() {
    return `<h2>Leave this game?</h2><p>${G && G.role === 'local' ? 'It is saved, so you can keep playing later.' : 'You will leave the online game.'}</p>
      <div class="row"><button class="btn go" data-a="menuGo">☰ Go to menu</button><button class="btn gray" data-a="close">↩️ Back to the game</button></div>`;
  },
  confirmQuit() {
    return `<h2>Give up?</h2><p>The other ${G && view() && view().mode === 'team' ? 'team' : 'side'} wins this game.</p>
      <div class="row"><button class="btn red" data-a="resign">🏳️ Give up</button><button class="btn gray" data-a="close">↩️ Keep playing</button></div>`;
  },
  gameMenu() {
    const host = G && G.role === 'host';
    const playing = G && view() && view().phase !== 'over';
    let h = NAME_TAG + '<h2>☰ Menu</h2><div style="display:flex;flex-direction:column;gap:10px">';
    h += '<button class="btn" data-a="close">↩️ Back to the game</button>';
    if (again.phase() === 'over') h += '<button class="btn go" data-a="showOver">🔁 Play again?</button>';
    h += '<button class="btn gray" data-a="help">❓ How to play</button>';
    h += '<button class="btn gray" data-a="stats">📊 Stats</button>';
    if (host && G.st.seats.some((p) => p.away && !p.sub)) h += '<button class="btn gray" data-a="takeover">🤖 Computer plays for away players</button>';
    const W = watching();   // 👀 watchers can't pause or give up
    if (playing && G.role !== 'local' && !W) h += '<button class="btn go" data-a="pauseAsk">⏸️ Finish later<small style="display:block;font-size:13px;font-weight:600">Ask everyone, then save it for another time</small></button>';
    if (playing && !W) h += '<button class="btn red" data-a="quit">🏳️ Give up</button>';
    h += `<button class="btn go" data-a="${G && G.role !== 'local' ? 'leave' : 'menuAsk'}">${W ? '🚪 Stop watching' : G && G.role !== 'local' ? '🚪 Leave online game' : '☰ Main menu'}</button>`;
    { const note = host ? again.hostLeaveNote() || backup.note() : ''; if (note) h += `<p class="soft" style="margin:0">🔁 ${note}</p>`; }
    return h + '</div>';
  },
  help() {
    const army = (r) => `<div>${pieceTile(r, 'red')}<span>${C.PIECES[r].n}${typeof r === 'number' ? ' · ' + r : ''}</span></div>`;
    return `<div class="help"><h2>❓ How to play</h2>
      <p><b>Goal:</b> find and capture the other side's 🚩 flag!</p>
      <h3>1. Hide your army</h3><p>Your pieces start in your back rows. The other side can only see <b>?</b> on your pieces. Tap two of your pieces to swap them, or use 🎲 Mix up / 🧠 Smart. Tip: put 💣 bombs next to your flag.</p>
      <h3>2. Move</h3><p>On your turn, tap one of your animals, then a glowing dot. Animals move one square forwards, backwards or sideways, never diagonally and never into the 🌊 lakes. The 🐇 Rabbit can run as far as it likes in a straight line. 💣 Bombs and the 🚩 flag never move.</p>
      <h3>3. Battle!</h3><p>Move onto an enemy piece (yellow box) to attack. Both pieces are shown. <b>The bigger number wins.</b> The same number? Both are out.</p>
      <p>⭐ The 🐭 Mouse beats the 🐉 Dragon, but only when the Mouse attacks.<br>⭐ 💣 Bombs knock out any attacker, except the 🦡 Badger, who clears them.<br>⭐ A battle shows both pieces. 👀 Stay shown: found pieces stay face-up with a 👁. 🧠 Memory: they turn secret again, so remember them! 👁 on your pieces means the other side has seen them.</p>
      <h3>Pieces</h3><div class="ptable">${C.ORDER.map(army).join('')}</div>
      <h3>Board sizes</h3><p>🏰 Classic 10×10 gives each side 40 pieces. ⚡ Quick 8×8 has fewer of some pieces (⬇️):</p>${armyTable('q')}
      <h3>👥 Team Battle (4 players)</h3><p>Two boards side by side. Your partner plays on the other board, against the other team. Every enemy piece you knock out goes to your <b>partner</b> 🎁, and theirs come to you. On your turn you can move, <b>or</b> drop one of your extra pieces (even 💣 bombs) onto an empty square in your home rows. Dropped pieces are secret, just like your army at the start: the other team sees only <b>?</b></p>
      <p>A captured 🚩 flag goes to the partner too. If they still have their own flag on their board, they can keep it safe in their hand. If they don't, they get 3 turns: they can wait on the first two, but on the third turn it must go down. <b>The first team to hold all four flags wins!</b></p>
      <div class="row"><button class="btn go" data-a="helpBack">👍 Got it!</button></div></div>`;
  },
};

function bindModal() {
  const m = $('modal');
  for (const b of m.querySelectorAll('[data-k]')) b.onclick = () => {
    const k = b.dataset.k; let val = b.dataset.v;
    if (k === 'players') val = Number(val);
    opts[k] = val; NET.msg = '';
    localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
    render();
  };
  const ni = $('nameIn'); if (ni) ni.oninput = () => { form.name = ni.value; localStorage.setItem(NAME_KEY, ni.value); };
  const ci = $('codeIn'); if (ci) ci.oninput = () => { form.code = ci.value.toUpperCase(); };
  for (const inp of m.querySelectorAll('[data-f]')) inp.oninput = () => { form[inp.dataset.f] = inp.value; };
  for (const b of m.querySelectorAll('[data-a]')) b.onclick = () => { if (!b.disabled) action(b.dataset.a, b.dataset); };
}

function action(a, d) {
  switch (a) {
    case 'start': startOffline(); break;
    case 'learn': startPractice(); break;
    case 'resume': resume(saved()); break;
    case 'close': ui = null; render(); break;
    case 'help': uiBack = ui; ui = 'help'; render(); break;
    case 'helpBack': ui = uiBack && uiBack !== 'help' ? uiBack : null; uiBack = null; render(); break;
    case 'menu': ui = 'menu'; render(); break;
    case 'menuAsk': ui = G && view() && view().phase !== 'over' ? 'confirmNew' : 'menu'; render(); break;
    case 'menuGo': clearTimers(); save(); G = null; ui = 'menu'; render(); break;
    case 'quit': ui = 'confirmQuit'; render(); break;
    case 'resign': ui = null; G.overSeen = false; doAct(G.me, { type: 'resign' }); break;
    case 'again':
      if (G.role === 'host') { backToLobby(); break; }
      { const s = G.st; lastReport = ''; newGame(s.seats.map((p, k) => (G.local.includes(k) ? meSeat() : { name: p.name, kind: p.kind, level: p.level })), s.mode, s.size, { local: G.local, me: G.local[0] }); }
      break;
    case 'takeover': for (const p of G.st.seats) if (p.away && !p.sub) { p.kind = 'bot'; p.away = false; p.name += ' 🤖'; p.userId = null; p.peerId = null; } ui = null; changed(); break;
    case 'host': hostGame(); break;
    case 'turnTime': {
      const n = Number(d.v);
      if (NET.mode !== 'host' || !NET.lobby || !okTurnTime(n)) break;
      NET.lobby.turnTime = n; try { localStorage.setItem(TURN_KEY, String(n)); } catch (e) { /* */ }
      broadcast(); render(); break;
    }
    case 'join': joinGame(); break;
    case 'watch': joinGame(true); break;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); break;
    case 'showOver': ui = 'over'; render(); break;
    case 'sit': sit(Number(d.s)); break;
    case 'bot': case 'open': setSeatKind(Number(d.s), a); break;
    case 'go': hostStart(); break;
    case 'mic': toggleMedia('mic'); break;
    case 'cam': toggleMedia('cam'); break;
    case 'avatar': openAvatarBuilder().then((changed) => { if (changed) render(); }); break;
    case 'stats': openStats(account.user?.id || null); break;
    case 'statsOf': openStats(d.v); break;
    case 'statsBack': ui = statsBack; statsBack = null; render(); break;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); break;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); break;
    case 'signIn':
      NET.msg = d.v === '1' ? 'Making your account…' : 'Signing in…'; render();
      signIn(form.signName, form.pin, d.v === '1').then(() => {
        form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending();
      }, (e) => { NET.msg = e.message || String(e); }).then(render);
      break;
    case 'pauseAsk': case 'pauseYes': ui = null; { const e = doAct(G.me, { type: 'pause', ok: true }); if (e) toast(e, 3500); } render(); break;
    case 'pauseNo':
      if (G?.role === 'host' && G.pause?.failed) { G.pause = null; changed(); break; }
      doAct(G.me, { type: 'pause', ok: false }); break;
    case 'goNow': if (G?.role === 'host') { G.goNow = true; changed(); } break;
    case 'pauseLeave':
      if (G?.role === 'client') { doAct(G.me, { type: 'pause', leave: true }); setTimeout(leaveOnline, 300); } else backup.leave(() => leaveOnline());
      break;
    case 'pauseOk': pauseNoSeen = G?.pause?.at || 0; render(); break;
    case 'signOut': signOut().catch(() => {}).then(() => { NET.msg = ''; render(); }); break;
  }
}

$('helpBtn').onclick = () => { uiBack = ui; ui = 'help'; render(); };
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  ui = G ? 'gameMenu' : 'menu'; render(); };
window.addEventListener('resize', () => render());


// ------------------------------------------------------------------ host tools, so nobody gets stuck
// The host picks a turn time limit in the lobby (2 minutes to start). When a person's time runs out the
// computer makes that one move for them. Hiding the army gets 3 times as long; then the computer hides it.
// From 👥 the host can take a player out: the computer plays their seat until they come back with the code.
// A player whose connection drops is played by the computer the same way, so nobody waits for them.
const TURN_KEY = 'captureFlag.turnTime';
function savedTurnTime() { const v = localStorage.getItem(TURN_KEY); return v != null && okTurnTime(Number(v)) ? Number(v) : TURN_DEFAULT; }
const SETUP_TIMES = 3;
let clockEnds = { setup: 0, boards: [0, 0] };   // this device's clock times when things run out
const humanTurn = (s, b) => { const B = s.boards[b]; return B && !B.stuck && s.seats[C.seatAt(b, B.turn)].kind === 'human'; };
const boardClocks = [0, 1].map((b) => new TurnClock({
  key: () => { const s = st(); return G?.role === 'host' && G.turnTime && s.phase === 'play' && humanTurn(s, b) ? `${s.id}|${b}|${s.boards[b].ply}` : ''; },
  seconds: () => G?.turnTime || 0,
  onTimeUp: () => {
    const s = st(); if (!s || s.phase !== 'play' || !humanTurn(s, b)) return;
    const seat = C.seatAt(b, s.boards[b].turn);
    const a = C.chooseAction(C.viewFor(s, seat), seat, 'smart');
    if (a) { toast(`⏱️ Time’s up! The computer moved for ${s.seats[seat].name}.`); doAct(seat, a); }
  },
}));
const setupClock = new TurnClock({
  key: () => { const s = st(); return G?.role === 'host' && G.turnTime && s.phase === 'setup' && s.seats.some((q) => q.kind === 'human' && !q.ready) ? `${s.id}|setup` : ''; },
  seconds: () => (G?.turnTime || 0) * SETUP_TIMES,
  onTimeUp: () => {
    const s = st(); if (!s || s.phase !== 'setup') return;
    s.seats.forEach((q, k) => { if (q.kind === 'human' && !q.ready && G?.st === s) doAct(k, { type: 'setup', layout: k === G.me && G.draft[k] ? G.draft[k].map((d) => d.r) : C.smartLayout(s.size) }); });
    toast('⏱️ Time’s up! Armies are hidden. Let’s play!');
  },
});
function updateClocks() {
  if (G?.role !== 'host') return;
  if (holding()) { for (const c of [setupClock, ...boardClocks]) c.reset(); clockEnds = { setup: 0, boards: [0, 0] }; return; }
  clockEnds = { setup: setupClock.update(), boards: boardClocks.map((c) => c.update()) };
}
const left = (t) => (t ? Math.max(0, t - Date.now()) : 0);
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (G ? 'The computer plays for them until they come back with the code.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (G && G.role === 'host') {
    return G.st.seats.map((p, k) => [p, k]).filter(([p, k]) => k !== G.me && (p.kind === 'human' || p.sub)).map(([p, k]) => {
      const b = C.boardOf(G.st, k), B = G.st.boards[b];
      const turn = G.st.phase === 'play' && C.seatAt(b, B.turn) === k;
      return { seat: k, name: p.name, avatar: avatarHTML(p.userId, '🙂'), canKick: !p.sub,
        status: p.sub ? '🤖 the computer plays for them until they come back' : G.st.phase === 'setup' && !p.ready ? '🫣 hiding their army' : turn ? '👉 their turn' : '🙂 here' };
    });
  }
  if (NET.mode === 'host' && NET.lobby) {
    return NET.lobby.seats.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.mySeat && p.kind === 'human').map(([p, k]) => ({ seat: k, name: p.name, avatar: avatarHTML(p.userId, '🙂'), status: 'in the room', canKick: true }));
  }
  return [];
}
function kick(k) {
  if (NET.mode !== 'host') return;
  const bye = { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' };
  if (G && G.role === 'host') {
    const p = G.st.seats[k]; if (!p || k === G.me || p.kind !== 'human') return;
    NET.net.kick(k, bye);
    subIn(p);
    toast(`🤖 ${p.name} is out. The computer plays for them.`);
    changed(); return;
  }
  const L = NET.lobby; if (!L?.seats[k] || k === NET.mySeat || L.seats[k].kind !== 'human') return;
  NET.net.kick(k, bye);
  L.seats[k] = { name: '', kind: 'open' };
  broadcast(); render();
}
// The computer sits in for a person (they keep their name and get the seat back when they rejoin).
function subIn(p) { Object.assign(p, { kind: 'bot', sub: true, away: true, level: p.level || 'smart', peerId: null, cam: false, mic: false }); }
function renderHostTools() {
  const host = NET.mode === 'host';
  tools.show(host && (!!NET.lobby || !!G));
  tools.refresh();
  const v = G && NET.mode !== 'off' ? view() : null;
  if (!v || ui === 'lobby') { tools.clock(0); return; }
  if (watching()) {   // 👀 a watcher sees board A's clock
    if (v.phase === 'setup') tools.clock(clockEnds.setup, 'Hiding armies');
    else if (v.phase === 'play') tools.clock(clockEnds.boards[0], nameOf(v, C.seatAt(0, v.boards[0].turn)));
    else tools.clock(0);
    return;
  }
  if (v.phase === 'setup') { tools.clock(v.seats[G.me].ready ? 0 : clockEnds.setup, 'Hide your army'); return; }
  if (v.phase !== 'play') { tools.clock(0); return; }
  const b = C.boardOf(v, G.me), B = v.boards[b], who = C.seatAt(b, B.turn);
  tools.clock(clockEnds.boards[b], who === G.me ? 'Your turn' : nameOf(v, who));
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
// Hiding the armies (about 2 min, less with a short turn timer), then each board takes about 150 moves (8×8) or 250 (10×10),
// about 7 seconds for a person (less with a short turn timer) and 2 for a computer. Team Battle's two boards play at once but run longer.
function lengthGuess(mode, size, memory, turnTime, seats) {
  const team = mode === 'team', quick = size === 'quick';
  const isBot = (p) => p && p.kind === 'bot' && !p.sub;
  const bots = seats.filter(isBot).length;
  const people = seats.length - bots;
  const personSec = (turnTime ? Math.min(7, turnTime / 4) : 7) * (memory ? 1.15 : 1);
  const secOf = (p) => (isBot(p) ? 2 : personSec);
  const moves = (quick ? 150 : 250) * (team ? 1.4 : 1);
  // the slower board decides (in 1 vs 1 there is only board 0)
  const boardSec = (b) => (moves / 2) * (secOf(seats[b * 2]) + secOf(seats[b * 2 + 1]));
  const playMin = Math.max(...(team ? [0, 1] : [0]).map(boardSec)) / 60;
  const hideMin = people ? Math.min(quick ? 1.5 : 2.5, turnTime ? (turnTime * SETUP_TIMES * 0.7) / 60 : 9) : 0;
  const minutes = hideMin + playMin + 0.5;
  return {
    minutes, players: seats.length,
    key: `mode=${team ? 'team' : 'duel'}|size=${quick ? 'quick' : 'classic'}|mem=${memory ? 1 : 0}|turn=${turnTime || 0}|bots=${bots}`,
    how: `About ${Math.round(hideMin)} min to hide the armies, then about ${Math.round(moves)} moves${team ? ' on each board' : ''} taking about ${Math.max(1, Math.round(playMin))} min. ${bots ? `${bots} computer ${bots === 1 ? 'player moves' : 'players move'} faster than people.` : 'A smaller board means a shorter game.'}`,
  };
}
const turnLabel = () => (TURN_TIMES.find((o) => o[0] === (NET.lobby?.turnTime ?? TURN_DEFAULT)) || [, '?'])[1];
function turnTimeHTML(host) {
  const cur = NET.lobby?.turnTime ?? TURN_DEFAULT;
  if (!host) return '';
  return `<div class="opt"><span class="ol">${tip('⏱️ Each turn', OPT_HELP.turnTime)}</span>${TURN_TIMES.map(([v, t]) => `<button class="chip${cur === v ? ' on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the computer makes that move. 👥 lets you take out someone who’s stuck.</p>`;
}

// ------------------------------------------------------------------ online play
function myName() { return (account.user?.name || form.name || '').trim().slice(0, 14) || 'Player'; }

// re = roomSetup() of the old host's room: the host left, so this device opens the same room again (🔁 rematch.js),
// with the same code, settings, its own seat and the computer players.
// The address says ?host=CODE while this device hosts, so a reload of the waiting room opens it again (roomToOpen).
function hostURL(code) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('host', code); else u.searchParams.delete('host');
  history.replaceState(null, '', u);
}
async function hostGame(re, open) {   // open = { code, tries }: open this code (a game night's room, or our own after a reload)
  if (NET.busy) return;
  NET.busy = true; NET.msg = re || open ? `Opening room ${(re || open).code}…` : '';
  if (re) {
    const old = NET.net; NET.net = null; try { old?.close(); } catch (e) { /* */ }
    if (NET.media) { NET.media.stopAll(); NET.media = null; }
    Object.assign(NET, { mode: 'off', peer: null, lobby: null, lost: false, set: null });
    clearTimers(); G = null; opts.vs = 'online'; ui = 'menu';
  }
  render();
  try {
    const fixed = re || open;
    let code = fixed ? fixed.code : '', peer = null;
    for (let i = 0; i < (fixed ? fixed.tries || 15 : 4) && !peer; i++) {
      if (!fixed) code = randomCode();
      try { peer = await createPeer(hostPeerId(code)); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (fixed) await new Promise((r) => setTimeout(r, 3000)); // the old host's page may still hold the code for a moment
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    const me = re ? re.seat : 0;
    NET.mode = 'host'; NET.peer = peer; NET.code = code; NET.mySeat = me; NET.msg = '';
    const team = re ? re.mode === 'team' : opts.players === 4;
    NET.lobby = { mode: team ? 'team' : 'duel', size: re ? re.size : opts.size, level: re ? re.level : opts.level, memory: re ? re.memory : opts.found === 'hide', turnTime: re ? re.turnTime : savedTurnTime(), seats: Array.from({ length: team ? 4 : 2 }, (_, i) => (i === me ? { name: myName(), kind: 'human', userId: account.user?.id || null, peerId: peer.id } : { name: '', kind: 'open' })) };
    for (const b of re?.bots || []) if (NET.lobby.seats[b.seat]?.kind === 'open') NET.lobby.seats[b.seat] = { name: b.name, kind: 'bot', level: b.level };
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: watchSeatFree, onChange: () => { broadcast(); render(); } });
    setupMedia(peer);
    clearTimers(); G = null;
    ui = 'lobby'; hostURL(code);
  } catch (e) { NET.msg = e.message || String(e); if (re) { NET.mode = 'off'; NET.code = ''; ui = 'menu'; } }
  NET.busy = false; render();
}

function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').slice(0, 14);
  if (G && G.role === 'host' && G.st.phase !== 'over') {
    const uid = msg.userId || null;
    const k = G.st.seats.findIndex((p) => p.away && (uid ? p.userId === uid : p.name === name));
    if (k < 0) return { error: 'That game has already started.' };
    Object.assign(G.st.seats[k], { away: false, peerId: conn.peer, cam: false, mic: false });
    if (G.st.seats[k].sub) { G.st.seats[k].kind = 'human'; G.st.seats[k].sub = false; }
    setTimeout(() => { toast(name + ' is back!'); changed(); }, 50);
    return { seat: k };
  }
  const L = NET.lobby;
  const k = L.seats.findIndex((p) => p.kind === 'open');
  if (k < 0) return { error: 'That game is full.' };
  if (msg.userId && L.seats.some((p) => p.kind === 'human' && p.userId === msg.userId)) return { error: 'You are already in this game on another device.' };
  L.seats[k] = { name, kind: 'human', userId: msg.userId || null, peerId: conn.peer };
  setTimeout(() => { toast(name + ' joined!'); broadcast(); render(); }, 50);
  return { seat: k };
}
function hostOnMessage(seat, msg) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'act' && G && G.role === 'host') {
    const err = doAct(seat, msg.a);
    if (err && msg.a?.type === 'pause') NET.net.send(seat, { t: 'error', error: err });
  }
  else if (msg.t === 'media') {
    const p = G ? G.st.seats[seat] : NET.lobby && NET.lobby.seats[seat];
    if (p) { p.cam = !!msg.cam; p.mic = !!msg.mic; }
    if (G) changed(); else { broadcast(); render(); }
  }
  else if (msg.t === 'sit' && !G) {
    const L = NET.lobby, to = Number(msg.seat);
    if (!L.seats[to] || L.seats[to].kind === 'human') return;
    const conn = [...NET.net.conns].find(([, s]) => s === seat);
    L.seats[to] = L.seats[seat]; L.seats[seat] = { name: '', kind: 'open' };
    if (conn) NET.net.setSeat(conn[0], to);
    broadcast(); render();
  }
}
function hostOnLeave(seat) {
  if (G && G.role === 'host') {
    const p = G.st.seats[seat];
    if (p && p.kind === 'human') { subIn(p); toast(p.name + ' left. The computer plays for them until they come back.', 3500); changed(); }
  } else if (NET.lobby && NET.lobby.seats[seat]) {
    toast(NET.lobby.seats[seat].name + ' left.');
    NET.lobby.seats[seat] = { name: '', kind: 'open' };
    broadcast(); render();
  }
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (G) { const clocks = { setup: left(clockEnds.setup), boards: clockEnds.boards.map(left) }; const set = { level: NET.lobby?.level || 'smart', turnTime: G.turnTime || 0 }; NET.net.broadcast((seat) => ({ t: 'state', seat, v: C.viewFor(G.st, seat), code: NET.code, clocks, pause: G.pause || null, hold: G.hold || null, set })); }
  else NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: NET.lobby, code: NET.code }));
  NET.watch?.send();
  backup.send();
}
// 👀 What a watcher gets: C.viewFor(st, -1) belongs to no team, so every hidden piece and every dropped or
// waiting piece stays '?' (the same as the other team sees), until the game is over and everything shows.
function watchView() {
  if (G && G.role === 'host') {
    const clocks = { setup: left(clockEnds.setup), boards: clockEnds.boards.map(left) };
    return { t: 'state', seat: -1, v: C.viewFor(G.st, -1), code: NET.code, clocks, pause: G.pause || null, hold: G.hold || null };
  }
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: NET.lobby, code: NET.code };
  return null;
}
const watchSeatFree = () => !G && !!NET.lobby && NET.lobby.seats.some((p) => p.kind === 'open');
function sit(to) {
  if (NET.mode === 'client') { NET.net.send({ t: 'sit', seat: to }); return; }
  const L = NET.lobby;
  if (L.seats[to].kind === 'human') return;
  L.seats[to] = L.seats[NET.mySeat]; L.seats[NET.mySeat] = { name: '', kind: 'open' }; NET.mySeat = to;
  broadcast(); render();
}
function setSeatKind(s, kind) {
  const L = NET.lobby;
  L.seats[s] = kind === 'bot' ? { name: BOTS[s], kind: 'bot', level: L.level } : { name: '', kind: 'open' };
  broadcast(); render();
}
function hostStart() {
  const L = NET.lobby;
  if (!L.seats.every((p) => p.kind !== 'open')) return;
  clearTimers();
  const s = C.newMatch({ mode: L.mode, size: L.size, memory: !!L.memory, seats: L.seats.map((p) => ({ name: p.name, kind: p.kind, level: L.level, userId: p.userId || null, peerId: p.peerId || null, cam: !!p.cam, mic: !!p.mic })) });
  for (const c of [setupClock, ...boardClocks]) c.reset();
  usageStart();
  G = { role: 'host', turnTime: L.turnTime || 0, st: s, me: NET.mySeat, local: [NET.mySeat], draft: { [NET.mySeat]: draftFrom(C.smartLayout(s.size)) }, sel: null, pick: null, timers: [0, 0], shown: new Set() };
  ui = null;
  changed();
}
function backToLobby() {
  clearTimers();
  // Keep everyone in their seats; people who left become open seats.
  for (const c of [setupClock, ...boardClocks]) c.reset();
  clockEnds = { setup: 0, boards: [0, 0] };
  NET.lobby.seats = G.st.seats.map((p) => (p.away ? { name: '', kind: 'open' } : { name: p.name.replace(/ 🤖$/, ''), kind: p.kind, level: p.level, userId: p.userId || null, peerId: p.peerId || null, cam: !!p.cam, mic: !!p.mic }));
  lastReport = '';
  G = null; ui = 'lobby';
  broadcast(); render();
}

// watch: join only to watch (👀). rejoin: the host left the end screen (or the waiting room) and the next host is
// opening the same room (🔁 rematch.js): keep trying to get into it, and keep the old screen until then.
async function joinGame(watch = false, rejoin = false) {
  if (NET.busy || (rejoin && !NET.lost)) return;
  const code = rejoin ? NET.code : (form.code || '').trim().toUpperCase();
  if (code.length < 4) { NET.msg = 'Type the room code first.'; render(); return; }
  NET.busy = true; if (!rejoin) NET.msg = ''; render();
  // 👀 a watcher taking a seat joins again as a player: the old (watching) connection closes once the new one is in
  const old = !rejoin && NET.mode === 'client' ? NET.net : null;
  let peer = null;
  try {
    peer = await createPeer();
    const client = new NetClient(peer, code, { name: myName(), token: '', userId: account.user?.id || null, watch,
      onMessage: (m) => { if (NET.net === client || rejoin) clientOnMessage(m); },
      onClose: () => {
        if (NET.mode !== 'client' || NET.net !== client) return;
        if (again.hostGone()) return;
        if (G?.pause?.saved) { closePaused(); return; }
        // the next host will open the room again, or this device lost the internet: keep trying to get back in
        if (again.handingOff() || G || NET.lobby) { NET.lost = true; retries = 0; autoReconnect(); render(); return; }
        toast('The host closed the game.', 3500); endOnline();
      } });
    // 👀 the watcher list, and the host giving a watcher a seat (they join again as a player)
    watchClient(client, { onChange: render, onSeat: () => { form.code = code; joinGame(false); } });
    if (!rejoin) { NET.mode = 'client'; NET.peer = peer; NET.net = client; NET.code = code; NET.watching = watch; }
    await client.connect();
    if (rejoin) {
      if (!NET.lost || NET.mode !== 'client') { client.close(); return; }
      const prev = NET.net; NET.net = client; try { prev?.close(); } catch (e) { /* */ }
      Object.assign(NET, { peer, lost: false });
    }
    if (old) try { old.close(); } catch (x) { /* */ }
    setupMedia(peer);
    clearTimers(); G = null; NET.lobby = null; ui = 'lobby';
  } catch (e) {
    if (rejoin) { try { peer?.destroy(); } catch (x) { /* */ } }
    else {
      NET.msg = e.message || String(e); NET.mode = 'off'; NET.watching = false;
      try { NET.peer && NET.peer.destroy(); } catch (x) { /* */ }
      if (old) try { old.close(); } catch (x) { /* */ }
    }
  } finally { NET.busy = false; render(); }
}
let retryTimer = 0, retries = 0;
function autoReconnect() {
  clearTimeout(retryTimer);
  if (!NET.lost) return;
  if (retries >= 20) { leaveOnline(); NET.msg = 'The room didn’t open again. Ask for the code and join it.'; render(); return; }
  retryTimer = setTimeout(async () => {
    if (!NET.lost) return;
    retries++;
    if (await backup.takeOver()) return;   // ⭐ the host is gone and I'm the backup
    await joinGame(NET.watching, true);
    if (NET.lost) autoReconnect(); else retries = 0;
  }, backup.wait());
}
function clientOnMessage(msg) {
  if (backup.fromHost(msg)) return;
  if (reacts.fromHost(msg) || again.fromHost(msg)) return;
  if (msg.t === 'error') { if (msg.fatal) { NET.msg = msg.error; endOnline(); } else toast(msg.error); return; }
  if (msg.t === 'welcome') { NET.mySeat = msg.seat; return; }
  if (msg.t === 'lobby') { NET.mySeat = msg.seat; NET.lobby = msg.lobby; if (G) { G = null; } if (ui === 'help') uiBack = 'lobby'; else ui = 'lobby'; render(); return; }
  if (msg.t === 'state') {
    NET.mySeat = msg.seat; if (msg.set) NET.set = msg.set;
    { const c = msg.clocks || {}, at = (ms) => (ms ? Date.now() + ms : 0); clockEnds = { setup: at(c.setup), boards: (c.boards || [0, 0]).map(at) }; }
    const W = msg.seat < 0;   // 👀 a watcher: not counted, no army to hide
    if (!G || G.role !== 'client' || G.view.boards.length !== msg.v.boards.length) {
      if (!W) usageStart('join');
      G = { role: 'client', view: msg.v, me: msg.seat, local: W ? [] : [msg.seat], draft: W ? {} : { [msg.seat]: draftFrom(C.smartLayout(msg.v.size)) }, sel: null, pick: null, timers: [0, 0], shown: new Set() };
      if (msg.v.phase === 'play') markShown();
      if (ui === 'lobby') ui = null;
      if (uiBack === 'lobby') uiBack = null;   // the game started while they read How to play: Got it goes to the game
    } else {
      if (G.view.phase === 'over' && msg.v.phase !== 'over') { G.overSeen = false; lastReport = ''; if (!W) { usageStart('join'); G.draft[msg.seat] = draftFrom(C.smartLayout(msg.v.size)); } }
      G.view = msg.v; G.me = msg.seat;
    }
    G.pause = msg.pause || null; G.hold = msg.hold || null;
    if (G.pause?.saved) setTimeout(closePaused, 1200);
    if (ui === 'lobby') ui = null;
    render();
  }
}
function leaveOnline() {
  // Leaving a resumed game before it's finished puts it back on everyone's ⏸️ list, as it is now.
  if (NET.mode === 'host' && G?.resumeId && !G.pause?.saved && G.st.phase !== 'over') releasePaused(G.resumeId, pauseState(), pauseSummary());
  if (NET.mode === 'client') NET.net.close();
  else if (NET.mode === 'host') NET.net.close();
  endOnline();
}
function endOnline() {
  if (NET.mode === 'host') localStorage.removeItem(ONLINE_KEY);
  hostURL('');
  clearTimers();
  if (NET.media) { NET.media.stopAll(); NET.media = null; }
  NET.mode = 'off'; NET.net = null; NET.peer = null; NET.code = ''; NET.lobby = null; NET.lost = false; NET.set = null; NET.watch = null; NET.watching = false;
  clearTimeout(retryTimer);
  for (const c of [setupClock, ...boardClocks]) c.reset();
  clockEnds = { setup: 0, boards: [0, 0] };
  G = null; ui = 'menu'; render();
}


// ------------------------------------------------------------------ ⏸️ finish later (online)
// Anyone can ask to stop and finish later. When everyone in the room says OK, the host saves the game in Supabase and
// it shows in ⏸️ Paused games at the top of the home page. If someone says no, the one who asked can keep playing or
// leave; then the computer plays their army until they come back with the code. The vote lives in G.pause on the host
// and goes to the others with each state message (C.viewFor only sends the board).
let pausedGuests = false, pauseNoSeen = 0;
const pauseVoters = () => G.st.seats.map((p, k) => k).filter((k) => G.st.seats[k].kind === 'human' && !G.st.seats[k].away);
function pauseAction(seat, ok, leave) {
  if (G.role !== 'host') return 'Only online games can be paused.';
  if (G.st.phase === 'over') return 'The game is over.';
  if (G.pause?.agreed && !G.pause.failed) return null;
  if (leave) { if (seat !== G.me) { kick(seat); if (G.pause?.by === seat) G.pause = null; changed(); } return null; }
  if (ok && !G.pause && !canPause()) return 'To finish later, the host needs to sign in with an account.';
  if (G.pause?.failed) G.pause = null;
  const r = pauseVote(G, seat, ok, pauseVoters());
  if (r === 'no') { const g = G; setTimeout(() => { if (G === g && G.pause?.no != null) { G.pause = null; changed(); } }, 20000); }
  if (r === 'agreed') savePause();
  changed();
  return null;
}
function pauseState() {
  const st = JSON.parse(JSON.stringify(G.st));
  return { st, turnTime: G.turnTime || 0, level: NET.lobby?.level || 'smart' };
}
function pauseSummary() {
  const s = G.st;
  return `${s.mode === 'team' ? '👥 Team Battle' : '👤 1 vs 1'} · ${s.size === 'quick' ? '8×8' : '10×10'}${s.phase === 'setup' ? ' · hiding armies' : ''}`;
}
async function savePause() {
  const g = G;
  const people = g.st.seats.map((p) => ({ userId: p.kind === 'bot' && !p.sub ? null : p.userId || null, name: p.name }));
  try {
    await savePaused({ game: 'capture-the-flag', label: '🚩 Capture the Flag', state: pauseState(), players: people, summary: pauseSummary() });
    if (g.resumeId) donePaused(g.resumeId);   // it was already a resumed game: the new save takes its place
    g.pause = { ...g.pause, saved: true, guests: g.st.seats.some((p) => (p.kind === 'human' || p.sub) && !p.userId) };
    if (G === g) changed();
    setTimeout(closePaused, 1500);   // let the others see "Paused!" before the room closes
  } catch (e) {
    g.pause = { ...g.pause, agreed: false, failed: e.message };
    if (G === g) changed();
  }
}
// The game is saved: close the room on this device and show where to find it.
function closePaused() {
  if (!G?.pause?.saved) return;
  pausedGuests = !!G.pause.guests;
  leaveOnline();
  ui = 'paused'; render();
}
function pauseModal() {
  if (ui === 'paused') return pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  if (!G || G.role === 'local') return '';
  const v = view();
  if (v && v.phase === 'over') return '';
  const P = G.pause;
  if (P && (!watching() || P.saved) && !(P.no != null && pauseNoSeen === P.at)) return pauseHTML(P, G.me, (k) => (v ? nameOf(v, k) : ''), esc, { leave: 'bot', host: G.role === 'host' });
  if (G.hold) return waitHTML(G.hold, NET.code, G.role === 'host', esc);
  return '';
}
// Open a paused game from the home page's ⏸️ list (?resume=<id>): this device becomes the host with a new code.
// This device hosts a game that's already going (a resumed ⏸️ one, or as the ⭐ backup host), playing seat k.
function openAsHost(peer, code, s, k, o) {
  NET.mode = 'host'; NET.peer = peer; NET.code = code; NET.mySeat = k;
  NET.lobby = { mode: s.mode, size: s.size, level: o.level || 'smart', memory: !!s.memory, turnTime: o.turnTime || 0, seats: [] };
  NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
  NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: watchSeatFree, onChange: () => { broadcast(); render(); } });
  setupMedia(peer);
  // Everyone else who is a person is away until they rejoin; the computer holds their seat (but waits, see holding()).
  s.seats.forEach((p, i) => {
    if (i === k) Object.assign(p, { kind: 'human', sub: false, away: false, peerId: peer.id, cam: false, mic: false });
    else if (p.kind === 'human' || p.sub) subIn(p);
  });
  clearTimers();
  for (const c of [setupClock, ...boardClocks]) c.reset();
  G = { role: 'host', turnTime: o.turnTime || 0, st: s, me: k, local: [k], draft: { [k]: draftFrom(C.smartLayout(s.size)) }, sel: null, pick: null, timers: [0, 0], shown: new Set(), ...(o.resumeId ? { resumeId: o.resumeId, resumed: true } : {}) };
  markShown();
  lastReport = '';
  ui = null;
  usageStart();
}
// ⭐ The host is gone and this device has a copy of the game: open the room here.
async function takeOverGame(st, h) {
  const { setTurnTime, setLevel, ...s } = st, k = NET.mySeat, code = NET.code;
  let peer = null;
  NET.busy = true;
  try {
    for (let i = 0; i < h.tries && !peer; i++) {
      try { peer = await createPeer(hostPeerId(code), h); } catch (e) { if (e.type !== 'unavailable-id') throw e; }
    }
    if (!peer) return false;
    const old = NET.net; NET.net = null; try { old?.close(); } catch (e) { /* */ }
    if (NET.media) { NET.media.stopAll(); NET.media = null; }
    clearTimeout(retryTimer); NET.lost = false; NET.watching = false; NET.msg = '';
    openAsHost(peer, code, s, k, { level: setLevel, turnTime: setTurnTime });
    hostURL(code);
    return true;
  } catch (e) { return false; } finally { NET.busy = false; if (G) changed(); else render(); }
}
async function resumeFromList(id) {
  opts.vs = 'online'; ui = 'menu';
  await verify().catch(() => {});
  if (!account.user) { NET.msg = 'Sign in with your account to finish a paused game.'; render(); return; }
  NET.busy = true; NET.msg = 'Opening your paused game…'; render();
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { NET.busy = false; NET.msg = e.message || String(e); render(); return; }
  NET.busy = false; NET.msg = '';
  if (!row.state) { form.code = row.code; NET.msg = `${row.hostName || 'Someone'} already opened it. Joining…`; render(); joinGame(); return; }
  const saved = row.state, s = saved.st, k = s.seats.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  NET.busy = true; render();
  try {
    const peer = await createPeer(hostPeerId(code));
    openAsHost(peer, code, s, k, { level: saved.level, turnTime: saved.turnTime, resumeId: id });
  } catch (e) { NET.msg = e.message || String(e); NET.mode = 'off'; G = null; }
  NET.busy = false;
  if (G) changed(); else render();
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => (p.kind === 'human' || p.sub) && p.away;
const holding = () => backup.holding() || G?.role === 'host' && !!G.resumeId && !G.goNow && G.st.phase !== 'over' && G.st.seats.some(awayPerson);
const holdPeople = () => G.st.seats.filter((p) => p.kind === 'human' || p.sub).map((p) => ({ name: p.name, back: !p.away }));
// When everyone is back, the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (!G?.resumeId) return;
  if (!G.st.seats.some(awayPerson) || G.st.phase === 'over') { donePaused(G.resumeId); delete G.resumeId; delete G.goNow; }
}

// ------------------------------------------------------------------ accounts and stats
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input class="txt" data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input class="txt" data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}

let lastReport = '';
// When a game ends, a signed-in player on this device sends it to the family stats (the first report counts).
function maybeReport(v) {
  if (practice || !v || v.phase !== 'over' || !v.id || !account.user || !sb || watching()) return;   // 👀 watchers don't count
  const me = G.me, p = v.seats[me];
  if (G.role === 'local' && !p.userId && p.kind === 'human') { G.st.seats[me].userId = account.user.id; p.userId = account.user.id; save(); }
  if (p.userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(v.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: v.id, size: v.size, online: G.role !== 'local', how: v.why, winner: v.winner === 0 || v.winner === 1 ? v.winner : null,
    moves: v.boards.reduce((n, B) => n + B.ply, 0), startedAt: v.startedAt,
    players: v.seats.map((q, k) => {
      const t = (v.stats && v.stats[k]) || {};
      return { userId: q.kind === 'bot' ? null : q.userId || null, name: q.name, isBot: q.kind === 'bot', level: q.kind === 'bot' ? q.level : null, knockouts: t.ko || 0, lost: t.lost || 0, flags: t.flags || 0, drops: t.drops || 0 };
    }),
  };
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...done, v.id].slice(-50))); } catch (e) { /* */ }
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run capture-the-flag/supabase/capture_the_flag.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player|Nobody/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('capture_the_flag_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('capture_the_flag_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}

let statsView = null, statsBack = null;
async function openStats(userId) {
  if (ui !== 'stats') statsBack = ui;
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('capture_the_flag_stats', { p: userId }) : null, rpc('capture_the_flag_leaderboard')]);
    statsView = { d, lb: lb || [] };
    wantAvatars([...(lb || []).map((p) => p.id), d?.user?.id]);
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
function statsHTML() {
  const v = statsView || {};
  const back = '<button class="btn gray" data-a="statsBack">↩️ Back</button>';
  let h = '<h2>📊 Stats</h2>';
  if (v.loading) return h + `<p class="soft">Loading…</p><div class="row">${back}</div>`;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p><div class="row">${back}</div>`;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${avatarHTML(d.user.id, '🙂', '1.4em')} ${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>🙂 won against people</span></div>
        <div class="stat"><b>${s.teamWins} / ${s.teamGames}</b><span>👥 Team Battles won</span></div>
        <div class="stat"><b>${s.flags}</b><span>🚩 flags captured</span></div>
        <div class="stat"><b>${s.knockouts}</b><span>⚔️ enemy pieces knocked out</span></div>
        <div class="stat"><b>${s.drops}</b><span>🎁 pieces dropped</span></div>
      </div>`;
      const vs = (rows, label, a, b) => `<h4>${label}</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>${a}</th>${b ? `<th>${b}</th>` : ''}</tr>`
        + rows.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.won}</td>${b ? `<td>${o.lost}</td>` : ''}</tr>`).join('') + '</table>';
      if (d.opponents.length) h += vs(d.opponents, 'Against people', 'Won', 'Lost');
      if (d.partners.length) h += vs(d.partners, 'Team Battle partners', 'Won together');
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Result</th><th>⚔️</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'team' ? '👥' : '👤'}${r.size === 'quick' ? '⚡' : ''}</td><td>${r.won ? '🏆 won' : r.table.some((q) => q.won) ? 'lost' : 'draw'}</td><td>${r.knockouts}${r.flags ? ' · 🚩' + r.flags : ''}</td><td style="text-align:left">${r.table.map((q) => `${q.team === 0 ? '🔴' : '🔵'}${esc(q.name)}`).join(' ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>🚩</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${avatarHTML(p.id, '', '1.3em')} ${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.flags}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${back}</div>`;
  return h;
}
onAvatars(() => render());

// ------------------------------------------------------------------ camera and microphone (online only)
function setupMedia(peer) {
  if (NET.media) NET.media.stopAll();
  NET.media = new Media(() => render());
  NET.media.attach(peer);
}
// The people (not computers) playing, with the PeerJS id to call them on.
function mediaPeople() {
  const seats = G ? view().seats : NET.lobby ? NET.lobby.seats : [];
  return seats.map((p, k) => ({ k, peerId: p.kind === 'human' && !p.away ? p.peerId : null, cam: p.cam, mic: p.mic }));
}
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (NET.mode === 'host') {
    const p = G ? G.st.seats[G.me] : NET.lobby?.seats[NET.mySeat];
    if (p) { p.cam = cam; p.mic = mic; }
    if (G) changed(); else broadcast();
  }
  render();
}
// Taps are done one after another, so tapping 🎤 and 📷 quickly can't undo each other.
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message || String(e), 3500); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
// Puts each person's camera picture where their avatar is (any element with data-vid="<seat>"),
// and plays everyone's sound through hidden <audio> elements.
const vids = new Map(); // seat -> <video>
function renderMedia() {
  const m = NET.media, online = NET.mode !== 'off' && !!m;
  const people = online ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = G ? G.me : NET.mySeat;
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
  const want = new Map(m && online ? [...m.remote].filter(([id, stream]) => stream.getAudioTracks().length && people.some((x) => x.peerId === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  // header buttons
  $('micBtn').style.display = online ? '' : 'none';
  $('camBtn').style.display = online ? '' : 'none';
  $('micBtn').textContent = m?.mic ? '🎤' : '🔇';
  $('camBtn').textContent = m?.cam ? '📷' : '🚫';
  $('micBtn').classList.toggle('on', !!m?.mic);
  $('camBtn').classList.toggle('on', !!m?.cam);
  watchMedia(m);   // 👀 watchers' sound and pictures
}
const mediaTags = (p) => (p?.mic ? ' 🎤' : '') + (p?.cam ? ' 📷' : '');
$('micBtn').onclick = () => toggleMedia('mic');
$('camBtn').onclick = () => toggleMedia('cam');
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// ------------------------------------------------------------------ go
{
  const q = new URLSearchParams(location.search);
  const sv = saved(), toOpen = roomToOpen();   // toOpen: a game night's room, or the waiting room this tab was hosting
  const on = loadJSON(ONLINE_KEY), mine = on && on.code === q.get('host') && C.SIZES[on.st?.size] ? on : null;
  // keep only the test PeerJS server settings (peerHost…) in the address, so a link's join reaches the same server
  const bare = () => { const k = new URLSearchParams(); for (const [x, y] of q) if (/^peer/.test(x)) k.set(x, y); return location.pathname + (k.toString() ? '?' + k : ''); };
  if (q.get('resume')) { history.replaceState(null, '', location.pathname); render(); resumeFromList(q.get('resume')); }
  else if (mine) {   // the page reloaded in the middle of a game this device hosts
    opts.vs = 'online'; ui = 'menu'; NET.code = mine.code; NET.mySeat = mine.seat; render();
    backup.reopen(mine.code, (h) => takeOverGame(mine.st, h));
  } else if (toOpen) { history.replaceState(null, '', bare()); opts.vs = 'online'; ui = 'menu'; render(); openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: (c) => { form.code = c; return joinGame(); } }); }
  else if (q.get('join')) { history.replaceState(null, '', bare()); opts.vs = 'online'; form.code = q.get('join').toUpperCase().slice(0, 5); ui = 'menu'; render(); joinFromLink(form.code, { net: NET, join: () => joinGame(), render }); }
  else if (q.get('watch')) { history.replaceState(null, '', bare()); opts.vs = 'online'; form.code = q.get('watch').toUpperCase().slice(0, 5); ui = 'menu'; render(); joinGame(true); }   // 👀 a watch link
  else if (sv) resume(sv);
  else render();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__ctf = { get G() { return G; }, NET };   // for tests
