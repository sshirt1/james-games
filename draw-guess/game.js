// Draw & Guess: screens, controls, online play and stats. The rules live in engine.js (window.DrawGuessEngine),
// the words in words.js and the drawing canvas in pad.js.
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS (like Two Truths).
// Sign-in, avatars and camera/mic use Pinochle's shared code, so one account works in every game.
//
// Drawings travel separately from the game state: the drawer's device sends small "ops" (a stroke started,
// more points, undo, clear) to the host, which keeps the whole picture and passes each op on to the people
// allowed to see it (in Team Race, only the drawer's own team until the answer is shown). Each op is numbered,
// so a device that missed one (or just joined) asks the host for the whole picture again.
//
// Nobody gets stuck: the host picks time limits (picking, drawing, moving on), can go on without waiting,
// add time, give a new word, and take a player out of the game (or let them back in) from 👥.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { Pad, COLORS, SIZES, cleanOp, applyOp, isBlank } from './pad.js';
import { shapeRow, bucketBtn, swatches, shapesIcon } from '../pinochle/js/shapes.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';

import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, never the secret word).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { TakeTurns } from './duel.js';
const GAME_TAG = gameNameTag('🎨 Draw & Guess'); // shown at the top of what ☰ opens and of the waiting room
const E = window.DrawGuessEngine;
const WORDS = window.DrawGuessWords;
const ONLINE_KEY = 'drawGuess.online.v1', CFG_KEY = 'drawGuess.setup', TOOL_KEY = 'drawGuess.tool';
const DONE_KEY = 'drawGuess.reported', PENDING_KEY = 'drawGuess.pendingReports', NAME_KEY = 'drawGuess.name', TOKEN_KEY = 'drawGuess.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 16;
const MODES = [['classic', '⚡ First to Guess'], ['points', '⭐ Speed Points'], ['teams', '🏁 Team Race']];
const MODE_INFO = {
  classic: 'One person draws. The first one to guess it wins the point!',
  points: 'One person draws. Everyone can score: guess it fast for more points!',
  teams: 'Every team draws the same word. You only see your team’s drawing. First team to guess wins!',
};
const WHO = [['host', '⭐ Host picks'], ['vote', '🗳️ Players vote']];
const N_TEAMS = [[2, '2 teams'], [3, '3 teams'], [4, '4 teams']];
const TURNS = [[1, '1 time'], [2, '2 times'], [3, '3 times']];
const LEVELS = [['easy', '🙂 Easy'], ['medium', '😎 Medium'], ['hard', '🤯 Hard'], ['mix', '🎲 Mix']];
const PICK_TIMES = [[15, '15 s'], [30, '30 s'], [0, '∞ None']];
const DRAW_TIMES = [[60, '1 min'], [90, '90 s'], [120, '2 min'], [180, '3 min'], [0, '∞ None']];
const NEXT_TIMES = [[0, '👆 Host taps'], [8, '8 s'], [15, '15 s'], [30, '30 s']];
const LEN_TIMES = [[0, 'Right away'], [15, 'After 15 s'], [30, 'After 30 s'], [-1, 'Never']];
const LETTER_TIMES = [[-1, 'Off'], [20, 'After 20 s'], [40, 'After 40 s'], [60, 'After 1 min']];

let S = null;            // the whole game (host only)
let V = null;            // what this device may see: the host's view for my seat
let ui = 'menu';         // screen on top: 'menu' | 'stats' | 'help' | 'people' | 'kick' | 'confirmLeave' | 'gotWho' | null
let uiBack = 'menu';
let statsView = null;
let kickSeat = -1;
const DEFAULTS = { who: 'host', mode: 'classic', nTeams: 2, turns: 1, level: 'easy', pick: 15, draw: 90, next: 15, hintLen: 15, hintLet: 40 };
const cfg = Object.assign({ ...DEFAULTS }, loadJSON(CFG_KEY) || {});
// A setting saved from an older version that isn't offered anymore goes back to the default.
for (const [k, opts] of [['who', WHO], ['mode', MODES], ['nTeams', N_TEAMS], ['turns', TURNS], ['level', LEVELS], ['pick', PICK_TIMES], ['draw', DRAW_TIMES],
  ['next', NEXT_TIMES], ['hintLen', LEN_TIMES], ['hintLet', LETTER_TIMES]]) if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = DEFAULTS[k];
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
// My brush (kept between games).
const tool = Object.assign({ color: COLORS[0], size: SIZES[1], eraser: false }, loadJSON(TOOL_KEY) || {});
if (!COLORS.includes(tool.color)) tool.color = COLORS[0];
if (!SIZES.includes(tool.size)) tool.size = SIZES[1];
tool.shape = null; tool.bucket = false; tool.more = COLORS.indexOf(tool.color) >= 10;   // always start with the plain pen

// mode: 'offline' (not in a room), 'host' or 'client'.
// step: 'setup' (choosing), or 'teams' (the players voted for Team Race and now pick their teams).
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, step: 'setup', msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';
// 📬 Take turns with a friend (duel.js): draw one, they guess it within a minute and draw one back
const turns = new TakeTurns({ words: WORDS, tool, saveTool: () => { try { localStorage.setItem(TOOL_KEY, JSON.stringify(tool)); } catch (e) { /* */ } },
  signIn: () => { form.showSignIn = true; form.signName = form.signName || form.name; ui = 'menu'; render(); },
  inMenu: () => $('overlay').classList.contains('show') && !!$('modal').querySelector('[data-dgt]'), cheer: () => { burst('🎉'); chime([784, 988, 1319]); } });

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() { if (practice) return;
  try { if (NET.mode === 'host' && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ }
}
let saveTimer = 0;
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = 0; save(); }, 2000); };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const isHost = () => NET.mode === 'host';

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
// The host's whole game is S; every device (the host too) draws from its view V.
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !practice,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => ((isHost() ? S : V) ? (isHost() ? S : V).players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
foldPlayers('draw-guess');   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
  phase: () => { const G = isHost() ? S : V; return watching() ? '' : !online() ? '' : G ? (G.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''; },
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => { const G = isHost() ? S : V; return G ? G.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: false, gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host })); },
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  // Same settings, and the game mode that was just played (no new vote); Team Race keeps the teams, and if a
  // team ends up with fewer than 2 players the host stays in the waiting room to sort the teams out.
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these (host first)
    NET.cfg.mode = S.mode;
    lastReport = ''; backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const c = { ...NET.cfg };
    if (V) {
      Object.assign(c, { mode: V.mode, turns: V.turns || c.turns, level: V.level || c.level });
      if (V.mode === 'teams' && V.teams?.length) c.nTeams = V.teams.length;
      if (V.timers) Object.assign(c, { pick: V.timers.pick ?? c.pick, draw: V.timers.draw ?? c.draw, next: V.timers.next ?? c.next });
      if (V.hints) Object.assign(c, { hintLen: V.hints.length ?? c.hintLen, hintLet: V.hints.letters ?? c.hintLet });
    }
    return hostGame(null, { code, cfg: c });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
  min: () => { const G = isHost() ? S : V; return G?.mode === 'teams' && G.teams?.length ? G.teams.length * 2 : 2; }, // every team needs 2
});
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

/* ───────── ⭐ backup host (shared: pinochle/js/backup.js) ─────────
   If the host leaves in the middle of a game, another player's device takes over and the game goes on. */
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => !!S && !practice && S.phase !== 'over',
  // the drawings aren't sent again: every device already has them on its screen (PIC)
  state: () => ({ ...S, pics: undefined, picSeq: undefined }),
  done: () => { delete S.resumeId; },
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out && !(p.kind === 'bot') })).filter((p) => p.seat !== NET.seat),
  clocks: ['deadline', 'endsAt', 'goAt', 'drawStart', 'endedAt'],
  ready: (st, k) => {
    const have = PIC.ver === st.picVer ? PIC.seats : {};
    st.pics = {}; st.picSeq = {};
    if (st.phase === 'draw' || st.phase === 'reveal') for (const d of st.drawers || []) { st.pics[d] = JSON.parse(JSON.stringify(have[d]?.strokes || [])); st.picSeq[d] = have[d]?.n || 0; }
    Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; V = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});
const shuffle = (a) => E.shuffle(a, Math.random);

/* ───────── who's who ───────── */
const mySeat = () => (V && V.players[NET.seat] ? NET.seat : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : V.players[k]?.name || '?');
const pAvatar = (p) => (p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
const teamOf = (k) => (V.mode === 'teams' && V.players[k]?.team != null ? V.teams[V.players[k].team] : null);
const tStyle = (T) => (T ? `style="--tc:${T.color}"` : '');

/* ───────── the game loop on the host ───────── */
let autoTimer = 0, timerKey = '';
function pump() {
  checkAllBack();
  if (isHost() && S) { syncPics(); armTimer(); V = viewFor(NET.seat); V.until = S.deadline; }
  save(); broadcast(); afterView(); render(); ding(); maybeReport();
  if (!isHost() || !S || holding()) return;
  clearTimeout(autoTimer);
  const away = awaySeats();
  // A drawer who has gone away while picking: their turn is passed.
  if (S.phase === 'pick' && away.includes(S.drawers[0])) {
    autoTimer = setTimeout(() => { if (S?.phase === 'pick' && awaySeats().includes(S.drawers[0])) { E.passTurn(S); pump(); } }, 2500);
    return;
  }
  // Everyone here has guessed it: show the answer (after a moment, so the last guess can be seen).
  const ready = () => S && S.phase === 'draw' && S.mode === 'points' && S.got.length && E.waitingFor(S, awaySeats()).length === 0;
  if (ready()) autoTimer = setTimeout(() => { if (ready()) { E.endRound(S); pump(); } }, 1500);
}

// A new drawing starts a fresh, empty picture for each drawer (and the clock for the hints).
function syncPics() {
  if (S.phase !== 'draw') return;
  const key = `${S.round}|${S.word}`;
  if (S.picKey === key) {
    for (const d of S.drawers) if (!S.pics[d]) { S.pics[d] = []; S.picSeq[d] = 0; }
    return;
  }
  S.picKey = key;
  S.picVer = (S.picVer || 0) + 1;
  S.pics = {}; S.picSeq = {};
  for (const d of S.drawers) { S.pics[d] = []; S.picSeq[d] = 0; }
  S.drawStart = Date.now();
  S.elapsed = 0;
}

// A new step starts its clock (the host's choice of time for picking, drawing, or showing the answer).
function armTimer() {
  const key = S.phase === 'over' ? '' : `${S.id}:${S.phase}:${S.round}:${S.picVer}`;
  if (key === timerKey) return;
  timerKey = key;
  const secs = { pick: S.timers.pick, draw: S.timers.draw, reveal: S.timers.next }[S.phase] || 0;
  S.deadline = secs ? Date.now() + secs * 1000 : 0;
}

// Time's up (checked twice a second on the host). Also moves the hints along.
function hostTick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  if (!S) return;
  if (S.phase === 'draw' && S.drawStart) {
    const e = Math.floor((Date.now() - S.drawStart) / 1000);
    if (e !== S.elapsed) {
      const key = () => E.hintKey(S) + (S.mode === 'points' ? '|' + E.worth(S) : '');
      const before = key();
      S.elapsed = e;
      if (key() !== before) { pump(); return; }
    }
  }
  if (!S.deadline || Date.now() < S.deadline || S.phase === 'over') return;
  S.deadline = 0;
  if (S.phase === 'pick') E.pickWord(S, null, Math.floor(Math.random() * S.choices.length));
  else if (S.phase === 'draw') E.endRound(S);
  else if (S.phase === 'reveal') E.nextRound(S);
  pump();
}

// A request from a player (or the host themselves). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  const host = seat === HS();
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'pick': return E.pickWord(S, seat, msg.i) || (pump(), null);
    case 'guess': {
      const text = String(msg.text || '').slice(0, 60);
      const r = E.guess(S, seat, text);
      if (r.err) return r.err;
      result(seat, { t: 'res', result: r.result, text: text.trim() });
      pump(); return null;
    }
    case 'got': return E.markGot(S, seat, msg.k) || (pump(), null);
    case 'op': if (msg.v === S.picVer) hostOp(seat, msg.op); return null;
    case 'pics': sendPics(seat, Array.isArray(msg.seats) ? msg.seats : []); return null;
    case 'skip':
      if (!host) return 'Only the host can do that.';
      return E.skip(S) || (pump(), null);
    case 'newword':
      if (!host) return 'Only the host can do that.';
      return E.newWord(S) || (pump(), null);
    case 'more':
      if (!host) return 'Only the host can do that.';
      if (S.deadline) { S.deadline += 30 * 1000; pump(); }
      return null;
    case 'hold':
      if (!host) return 'Only the host can do that.';
      S.deadline = 0; pump(); return null;
  }
  return 'Unknown move.';
}
/* ───────── 🎓 practice round ─────────
   Two rounds on this device with pretend players (Leo and Ava), run by the same host code as a real room but with
   no network: Leo draws a sun and you guess it, then you draw and they guess. The coach (pinochle/js/coach.js)
   says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {}, timers: [] }
const coach = new window.JGCoach({ name: '🎨 Draw & Guess', avoid: '#gform, #tools, .pad', onExit: () => endPractice() });
const PINTRO = [
  { title: '🎨 Welcome to Draw & Guess!', body: '<p>One player <b>draws</b> a secret word with their finger. Everyone else types <b>guesses</b>.</p><p>The first one to guess it gets <b>+1</b>, and so does the drawer!</p>' },
  { title: 'Let’s practice!', body: '<p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players.</p><p>First Leo draws and you guess. Then it’s your turn to draw!</p>' },
];
// Leo's sun: a circle, then rays.
function sunOps() {
  const circle = [];
  for (let a = 0; a <= 360; a += 10) circle.push(400 + Math.round(90 * Math.cos(a * Math.PI / 180)), 290 + Math.round(90 * Math.sin(a * Math.PI / 180)));
  const ops = [{ k: 's', c: '#fcc419', w: 12, p: circle.slice(0, 2) }];
  for (let i = 2; i < circle.length; i += 8) ops.push({ k: 'm', p: circle.slice(i, i + 8) });
  for (let a = 0; a < 360; a += 45) {
    const r = a * Math.PI / 180, x0 = 400 + Math.round(115 * Math.cos(r)), y0 = 290 + Math.round(115 * Math.sin(r));
    ops.push({ k: 's', c: '#f76707', w: 12, p: [x0, y0, 400 + Math.round(175 * Math.cos(r)), 290 + Math.round(175 * Math.sin(r))] });
  }
  ops.push({ k: 's', c: '#212529', w: 5, p: [370, 270, 372, 272] }, { k: 's', c: '#212529', w: 5, p: [430, 270, 432, 272] }, { k: 's', c: '#212529', w: 5, p: [360, 315, 380, 335, 400, 340, 420, 335, 440, 315] });
  return ops;
}
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false,
    net: { send() {}, broadcast() {}, conns: new Map(), close() {} } });   // no network: messages to Leo and Ava go nowhere
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], mode: 'classic', turns: 1, level: 'easy',
    timers: { pick: 0, draw: 0, next: 0 }, hints: { length: 0, letters: -1 } });   // the length shows, but no letters
  S.order = [1, 0]; S.nRounds = 2; S.hostSeat = 0;
  S.drawers = [1]; S.phase = 'pick';
  S.choices = ['sun']; E.pickWord(S, 1, 0);
  ui = null;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) { clearTimeout(t); clearInterval(t); } }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; V = null; ui = then;
  render();
}
function later(key, ms, f) { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); }
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length || S.phase !== 'draw') return;
  if (S.round === 0 && !practice.did.sun) {
    practice.did.sun = 1;
    sunOps().forEach((op, i) => practice.timers.push(setTimeout(() => { if (practice && S?.phase === 'draw' && S.round === 0) hostOp(1, op); }, 600 + i * 180)));
    later('avaWrong', 9000, () => { if (S.phase === 'draw' && S.round === 0) handle(2, { t: 'guess', text: 'orange' }); });
  }
  if (S.round === 1 && !practice.did.watch) {
    practice.did.watch = 1;
    // Once you've drawn something, give it a few seconds, then they guess.
    const iv = setInterval(() => {
      if (!practice || !S || S.phase !== 'draw' || S.round !== 1) { clearInterval(iv); return; }
      if ((S.pics?.[0] || []).filter((s) => s.p).length) {
        clearInterval(iv);
        later('g1', 4000, () => { if (S.phase === 'draw') handle(1, { t: 'guess', text: 'a blob' }); });
        later('g2', 8000, () => { if (S.phase === 'draw') handle(2, { t: 'guess', text: S.word }); });
      }
    }, 500);
    practice.timers.push(iv);
  }
}
function practiceHandle(seat, msg) {
  if (seat !== 0) return undefined;
  if (msg.t === 'skip' && S.phase === 'reveal') {
    E.nextRound(S);
    if (S.phase === 'pick') S.choices = ['fish', 'tree', 'house'];
    pump(); return null;
  }
  if (['skip', 'newword', 'more', 'hold', 'pause'].includes(msg.t)) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (!V) return { title: '…', body: '' };
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (V.phase === 'draw' && V.round === 0) {
    const typed = ($('gin')?.value || '').trim();
    return typed
      ? { title: '➤ Send your guess', point: '#gform button', body: `<p>Tap <b>➤</b> (or Enter) to send “${esc(typed)}”.</p><p>Wrong guesses show for everyone. If you’re one letter off, you’ll see 🔥 So close!</p>` }
      : { title: '🤔 What is Leo drawing?', point: '#gin', body: '<p>Watch the picture appear. When you know what it is, <b>type your guess</b> in the box.</p><p>The dashes show how many letters the word has.</p>' };
  }
  if (V.phase === 'reveal' && V.round === 0) {
    const got = (V.last?.got || V.got || []).includes(0);
    return { title: got ? '🎉 You got it!' : '☀️ It was a sun!', point: '[data-a="skip"]', body: `<p>${got ? 'You guessed first, so you got <b>+1</b>, and Leo got <b>+1</b> for a good drawing.' : 'Someone else guessed it first.'}</p><p>Now it’s <b>your</b> turn to draw. Tap <b>▶️ Next round</b>.</p>` };
  }
  if (V.phase === 'pick') return { title: '✏️ Pick a word to draw', point: '.choices', body: '<p>Only <b>you</b> can see these words. Pick the one you want to draw!</p>' };
  if (V.phase === 'draw') {
    const drew = (S.pics?.[0] || []).some((s) => s.p);
    return drew
      ? { title: '🖍️ Keep drawing!', body: '<p>Leo and Ava are guessing. No letters or numbers, just pictures! Use the colors and ↩️ Undo if you need to.</p>' }
      : { title: `🖍️ Draw a ${esc(V.word || 'picture')}!`, point: '.pad.mine', body: '<p>Use your <b>finger</b> to draw on the white board. Pick colors and brush sizes from the tools.</p>' };
  }
  return {
    title: '🎉 That’s Draw & Guess!', where: 'top',
    body: '<p>Ava guessed your drawing, so you both got <b>+1</b>!</p><p>In a real game everyone takes turns drawing. The host can also pick ⭐ <b>Speed Points</b> or 🏁 <b>Team Race</b>.</p><p>To play for real, tap <b>🏠 Start a room</b> and share the code.</p>',
    buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
  };
}
document.addEventListener('input', (e) => { if (practice && e.target.id === 'gin') coach.show(practiceTip()); });

/* ───────── ⏸️ finish later (online) ───────── */
// Anyone can ask to stop and finish later (☰ → ⏸️ Finish later). When everyone here says OK, the host saves the game
// in Supabase and it shows in ⏸️ Paused games at the top of the home page. If someone says no, the one who asked can
// keep playing or leave (then the game goes on without them). Whoever taps ▶️ Resume becomes the host (HS()), and the
// game waits, with its clock stopped, until everyone is back or the host taps ▶️ Play now.
const HS = () => { const x = typeof V !== 'undefined' && V && !isHost() ? V : S; return x?.online?.hostSeat ?? x?.hostSeat ?? 0; };
const PV = () => (isHost() ? S : V);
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
    await savePaused({ game: 'draw-guess', label: '🎨 Draw & Guess', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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
  if (watching()) { clearTimeout(retryTimer); leaveOnline(); NET.msg = '⏸️ The players saved this game to finish later.'; render(); return; }   // 👀
  pausedGuests = !!PV().pause.guests;
  if (isHost()) localStorage.removeItem(ONLINE_KEY);
  clearTimeout(retryTimer);
  leaveOnline(true);
  setURL({});
  S = null; V = null; ui = 'paused';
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
  st.resumed = true;   // ⏱ its clock includes the pause, so its length isn't sent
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
  const err = handle(NET.seat, msg);
  if (err) toast(err);
}
// A message from the host to one seat (the host's own messages are handled right here).
function result(seat, msg) {
  if (seat === NET.seat && isHost()) clientOnMessage(msg);
  else NET.net.send(seat, msg);
}

/* ───────── drawings (host side) ───────── */
// Which drawers' pictures a seat may see right now.
function picsFor(seat) {
  if (!S) return [];
  if (S.phase === 'draw') {
    if (E.isDrawer(S, seat)) return [seat];
    const d = E.canvasFor(S, seat);
    return d == null ? [] : [d];
  }
  if ((S.phase === 'reveal' || S.phase === 'over') && S.last) return S.last.drawers.filter((d) => S.pics?.[d]);
  return [];
}
function hostOp(seat, raw) {
  if (S.phase !== 'draw' || !E.isDrawer(S, seat) || !S.pics?.[seat]) return;
  const op = cleanOp(raw);
  if (!op) return;
  applyOp(S.pics[seat], op);
  S.picSeq[seat] += 1;
  const msg = { t: 'op', v: S.picVer, d: seat, n: S.picSeq[seat], op };
  S.players.forEach((p, k) => {
    if (k === seat || p.out || p.away || E.canvasFor(S, k) !== seat) return;
    result(k, msg);
  });
  if (watchPicSeats().includes(seat)) toWatchers(msg);   // 👀 watchers see the same picture as a guesser
  saveSoon();
}
function sendPics(seat, want) {
  const ok = picsFor(seat);
  const data = {};
  for (const d of want.map(Number)) if (ok.includes(d)) data[d] = { strokes: S.pics[d], n: S.picSeq[d] };
  result(seat, { t: 'pics', v: S.picVer, data: JSON.parse(JSON.stringify(data)) });
}

// 👀 Watchers: which pictures they may see (while drawing: the first drawer's, like a guesser; then all of them).
function watchPicSeats() {
  if (!S) return [];
  if (S.phase === 'draw') return S.drawers.length && S.pics?.[S.drawers[0]] ? [S.drawers[0]] : [];
  return picsFor(-1);
}
function toWatchers(msg) { NET.watch?.toWatchers(msg); }
// Watchers ask for pictures the same way players do; pinochle/js/watch.js ignores that message, so it's answered here.
function watchDrawings() {
  const onWatch = NET.net.h.onWatch;
  NET.net.h.onWatch = (conn, msg) => {
    onWatch(conn, msg);
    if (!NET.watch?.w.has(conn)) return;
    conn.on('data', (m) => {
      if (!m || m.t !== 'pics' || !S || !NET.watch?.w.has(conn) || !Array.isArray(m.seats)) return;
      const ok = watchPicSeats(), data = {};
      for (const d of m.seats.map(Number)) if (ok.includes(d)) data[d] = { strokes: S.pics[d], n: S.picSeq[d] };
      if (conn.open) conn.send({ t: 'pics', v: S.picVer, data: JSON.parse(JSON.stringify(data)) });
    });
  };
}

/* ───────── drawings (every device) ───────── */
// My copy of the pictures I can see: { ver, seats: { drawer: { strokes, n } } }.
let PIC = { ver: -1, seats: {} };
const pads = new Map();   // drawer seat -> Pad on the page
let askTimer = 0, asked = '';
function askPics(seats) {
  const key = `${PIC.ver}:${seats.join(',')}`;
  if (asked === key) return;           // already asked; a state update lets us ask again
  asked = key;
  clearTimeout(askTimer);
  askTimer = setTimeout(() => { asked = ''; }, 3000);
  send({ t: 'pics', seats });
}
// After each new view: start a fresh copy for a new drawing, and ask for any picture I'm behind on.
function afterView() {
  if (!V) return;
  if (PIC.ver !== V.picVer) { PIC = { ver: V.picVer, seats: {} }; asked = ''; }
  const me = mySeat();
  const behind = [];
  for (const [d, n] of Object.entries(V.picSeq || {})) {
    const have = PIC.seats[d];
    if (!have && +d === me && V.phase === 'draw' && n === 0) PIC.seats[d] = { strokes: [], n: 0 };
    else if (!have || have.n < n) behind.push(+d);   // missed something (or just joined, or reloaded)
  }
  if (behind.length) askPics(behind);
}
function gotOp(m) {
  if (m.v !== PIC.ver) return;
  const have = PIC.seats[m.d];
  if (!have || m.n !== have.n + 1) { askPics([m.d]); return; }
  have.n = m.n;
  const pad = pads.get(m.d);
  if (pad && pad.strokes === have.strokes) { pad.apply(m.op); refreshBlank(m.d); } else applyOp(have.strokes, m.op);
}
function gotPics(m) {
  if (m.v !== PIC.ver) { if (V && m.v === V.picVer) { PIC = { ver: m.v, seats: {} }; } else return; }
  for (const [d, x] of Object.entries(m.data || {})) {
    PIC.seats[d] = { strokes: x.strokes || [], n: x.n || 0 };
    const pad = pads.get(+d);
    if (pad) { pad.set(PIC.seats[d].strokes); refreshBlank(+d); }
  }
  asked = '';
}
// Put a Pad on every canvas on the page (data-pic="<drawer seat>").
function mountPads() {
  const live = new Set();
  document.querySelectorAll('canvas[data-pic]').forEach((cv) => {
    const d = +cv.dataset.pic;
    live.add(d);
    const mine = cv.dataset.mine === '1';
    let pad = pads.get(d);
    if (pad && pad.cv !== cv) { pad.destroy(); pad = null; }
    if (!pad) {
      if (mine && !PIC.seats[d]) PIC.seats[d] = { strokes: [], n: 0 };
      pad = new Pad(cv, { mine, onOp: mine ? myOp(d) : null });
      Object.assign(pad, { color: tool.color, size: tool.size, eraser: tool.eraser, shape: tool.shape, bucket: !!tool.bucket });
      pads.set(d, pad);
    }
    const have = PIC.seats[d];
    if (have && pad.strokes !== have.strokes) pad.set(have.strokes);
    refreshBlank(d);
  });
  for (const [d, pad] of pads) if (!live.has(d)) { pad.destroy(); pads.delete(d); }
}
function myOp(d) {
  return (op) => {
    const have = PIC.seats[d];
    if (have) have.n += 1;
    send({ t: 'op', v: PIC.ver, op });
    refreshBlank(d);
  };
}
// "Nothing drawn yet" over an empty picture.
function refreshBlank(d) {
  const el = document.querySelector(`[data-blank="${d}"]`);
  if (!el) return;
  const s = PIC.seats[d]?.strokes;
  el.hidden = !!(s && !isBlank(s));
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, team: 0, vote: null, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }
// The team with the fewest people (for someone new in the lobby).
function smallTeam(L, n, skip = -1) {
  const cnt = Array.from({ length: n }, (_, t) => L.filter((x, i) => i !== skip && x.team === t).length);
  return cnt.indexOf(Math.min(...cnt));
}
function rebalance(n) { NET.lobby.forEach((x, i) => { x.team = i % n; }); }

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
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, seat: 0 });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    watchDrawings();
    setupMedia(peer);
    timerKey = '';
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; V = null; NET.cfg = { ...(takeOver?.cfg || cfg) }; NET.step = 'setup';
      if (takeOver) PIC = { ver: -1, seats: {} };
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
      L.push(lobbySeat({ team: smallTeam(L, NET.cfg.nTeams) })); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer, team: L[i].team, vote: L[i].vote });
    return { seat: i };
  }
  // Coming back (or back in after the host took them out).
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.kind !== 'bot' && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
  if (k >= 0) {
    if (S.players[k].out && E.bringBack(S, k)) return { error: 'This game just ended. Ask the host to start a new one.' };
    Object.assign(S.players[k], { name, userId: userId || S.players[k].userId, away: false, peerId: conn.peer, cam: false, mic: false });
    return { seat: k };
  }
  // Someone new: they jump in and guess (in Team Race they join the smallest team).
  if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
  if (E.active(S).length >= MAX_PLAYERS) return { error: `This game is full (${MAX_PLAYERS} players).` };
  const seat = E.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
  const T = S.mode === 'teams' ? S.teams[S.players[seat].team] : null;
  setTimeout(() => toast(`👋 ${name} joined${T ? ` the ${T.name} team` : ''}!`), 0);
  return { seat };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
    return;
  }
  if (!S) { if (NET.lobby) lobbyMsg(seat, msg); return; }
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

// The host takes someone out: the game stops waiting for them. They can come back with the code.
function kick(k) {
  if (!isHost() || k <= 0) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const L = NET.lobby; if (!L[k]) return;
    NET.net.kick(k, bye('room'));
    L.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const err = E.removePlayer(S, k);
  if (err) { toast(err); return; }
  NET.net.kick(k, bye('game'));
  Object.assign(S.players[k], { peerId: null, away: false, cam: false, mic: false });
  toast(`${S.players[k].name} is out of the game.`);
  pump();
}
function letBack(k) {
  if (!isHost() || !S) return;
  const err = E.bringBack(S, k);
  if (err) toast(err);
  else { S.players[k].away = !S.players[k].peerId; pump(); }
}

/* ───────── the lobby: voting for the game, and picking teams ───────── */
const voting = () => NET.cfg.who === 'vote' && NET.step !== 'teams';
const teamPicking = () => NET.cfg.mode === 'teams' && !voting();
// A vote or a team choice from someone in the lobby (the host's own come here too).
function lobbyMsg(seat, msg) {
  const x = NET.lobby?.[seat]; if (!x) return;
  if (msg.t === 'vote' && voting() && MODES.some((m) => m[0] === msg.mode)) { x.vote = x.vote === msg.mode ? null : msg.mode; pump(); }
  else if (msg.t === 'team' && teamPicking() && Number.isInteger(msg.team) && msg.team >= 0 && msg.team < NET.cfg.nTeams) { x.team = msg.team; pump(); }
}
function lobbySend(msg) {
  if (NET.mode === 'client') NET.net.send(msg);
  else if (isHost()) lobbyMsg(NET.seat, msg);
}
// Tell everyone something (a toast on every screen).
function notify(text) { toast(text); NET.net?.broadcast({ t: 'note', text }); }
// The host counts the votes: most votes wins (a tie is picked at random; no votes = the host's choice).
function countVotes() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  const tally = Object.fromEntries(MODES.map(([m]) => [m, L.filter((x) => x.vote === m).length]));
  const top = Math.max(...Object.values(tally));
  const best = MODES.map((m) => m[0]).filter((m) => tally[m] === top);
  const win = top ? best[Math.floor(Math.random() * best.length)] : c.mode;
  c.mode = win;
  notify(top ? `${best.length > 1 ? '🎲 It was a tie, so… ' : ''}${labelOf(MODES, win)} wins the vote!` : `Nobody voted, so it’s ${labelOf(MODES, win)}!`);
  if (win === 'teams') {
    NET.step = 'teams';
    L.forEach((x, i) => { if (!(x.team >= 0 && x.team < c.nTeams)) x.team = smallTeam(L, c.nTeams, i); });
    pump();
  } else startOnline();
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  let teams = null;
  if (c.mode === 'teams') {
    teams = Array.from({ length: c.nTeams }, (_, t) => L.map((x, i) => (x.team === t ? i : -1)).filter((i) => i >= 0));
    if (teams.some((m) => m.length < 2)) { toast('Every team needs at least 2 players.'); return; }
  }
  try {
    S = E.newGame({
      players: L.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false })),
      mode: c.mode, teams, turns: c.turns, level: c.level, words: WORDS,
      timers: { pick: c.pick, draw: c.draw, next: c.next }, hints: { length: c.hintLen, letters: c.hintLet },
    });
  } catch (e) { toast(e.message); return; }
  S.online = { code: NET.code };
  S.startPlayers = S.players.length;   // ⏱ for the game-length guess (people can join later)
  localStorage.setItem(CFG_KEY, JSON.stringify(c));
  Object.assign(cfg, c);
  NET.lobby = null; timerKey = '';
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => !S.players[k].out && (k === HS() || !S.players[k].away)).sort((a, b) => (b === HS()) - (a === HS()));
  const n = NET.cfg.nTeams;
  NET.lobby = keep.map((k) => {
    const p = S.players[k];
    return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic, team: p.team != null && p.team < n ? p.team : 0 });
  });
  if (S.mode !== 'teams') rebalance(n);
  NET.step = 'setup';
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; V = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, no word list, the word only for its drawers (until the answer),
// the hint, and only its own "so close" guess.
function viewFor(seat) {
  const { bank, used, reveal, seed, pics, picKey, close, word, choices, ...rest } = S;
  const v = JSON.parse(JSON.stringify(rest));
  v.players.forEach((p) => { delete p.token; });
  const drawing = S.phase === 'draw' && E.isDrawer(S, seat);
  v.word = drawing ? word : null;
  v.choices = S.phase === 'pick' && S.drawers[0] === seat ? choices.slice() : null;
  v.hint = E.hint(S);
  v.letters = v.hint ? E.norm(word).length : 0;
  v.canvas = S.phase === 'draw' ? (drawing ? seat : E.canvasFor(S, seat)) : null;
  v.guessers = E.guessers(S);
  v.picSeq = {};
  for (const d of picsFor(seat)) v.picSeq[d] = S.picSeq?.[d] ?? 0;
  v.waiting = E.waitingFor(S, awaySeats());
  v.worth = S.mode === 'points' && S.phase === 'draw' ? E.worth(S) : null;
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : null;
  delete v.deadline; delete v.drawStart;
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyList = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic, team, vote }) => ({ name, host, userId, peerId, cam, mic, team, vote }));
// 👀 What a watcher gets: a guesser's view (never the word or the word choices, never anyone's "so close"),
// with the first drawer's picture (in 🏁 Team Race too).
function watchView() {
  if (S) {
    const v = viewFor(-1);
    v.word = null; v.choices = null;
    v.canvas = S.phase === 'draw' ? (S.drawers[0] ?? null) : null;
    v.picSeq = {};
    for (const d of watchPicSeats()) v.picSeq[d] = S.picSeq?.[d] ?? 0;
    return { t: 'state', seat: -1, S: v, code: NET.code };
  }
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyList(), cfg: NET.cfg, step: NET.step, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) {
    const l = lobbyList();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: NET.cfg, step: NET.step, code: NET.code }));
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
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      V = msg.S; if (V.pause?.saved) setTimeout(closePaused, 1200); V.until = V.timeLeft == null ? 0 : Date.now() + V.timeLeft;
      afterView(); render(); ding(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; NET.step = msg.step || 'setup'; V = null; render(); break;
    case 'note': toast(msg.text); break;
    case 'op': gotOp(msg); break;
    case 'pics': gotPics(msg); break;
    case 'res': onResult(msg); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; render(); }
      break;
  }
}

// What happened to my guess.
let myClose = { ver: -1, list: [] };
function onResult(m) {
  if (m.result === 'right') { burst('🎉'); chime([784, 988, 1319]); }
  else if (m.result === 'close') {
    toast('🔥 So close! Check the spelling.');
    if (myClose.ver !== PIC.ver) myClose = { ver: PIC.ver, list: [] };
    myClose.list.push(m.text);
    render();
  }
}

function leaveOnline(quiet) {
  clearTimeout(autoTimer);
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, watch: null, watching: quiet ? NET.watching : false });
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; V = null; ui = 'menu'; PIC = { ver: -1, seats: {} };
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Two Truths and Yaniv) ───────── */
let mediaWant = null;
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
function mediaPeople() {
  if (V) return V.players.map((p, k) => ({ k, peerId: !p.away && !p.out ? p.peerId : null, cam: p.cam, mic: p.mic }));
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
// Puts each person's camera picture where their avatar is (data-vid="<seat>"; a big spot, data-vidbig, wins)
// and plays everyone's sound.
const vids = new Map();
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = NET.seat;
  for (const x of people) {
    const isMe = x.k === me;
    const stream = isMe ? (m.cam ? m.local : null) : (x.cam && x.peerId ? m.remote.get(x.peerId) : null);
    const spot = stream && stream.getVideoTracks().length ? (document.querySelector(`[data-vidbig="${x.k}"]`) || document.querySelector(`[data-vid="${x.k}"]`)) : null;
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
  watchMedia(m);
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

/* ───────── sounds and fun ───────── */
function chime(notes, vol = 0.08) {
  try {
    const ac = chime.ac || (chime.ac = new (window.AudioContext || window.webkitAudioContext)());
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.12;
      o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.32);
    });
  } catch (e) { /* no sound */ }
}
let lastDing = '', lastGot = 0;
function ding() {
  const key = V ? `${V.id}.${V.phase}.${V.round}` : '';
  const got = V ? V.feed.filter((x) => x.got).length : 0;
  if (key && key === lastDing && got > lastGot) chime([988, 1319], 0.06);
  lastGot = got;
  if (!key || key === lastDing) { if (!key) lastDing = ''; return; }
  const first = !lastDing; lastDing = key;
  if (first) return;
  chime(V.phase === 'draw' ? [660] : V.phase === 'pick' ? [523] : [523, 659, 784]);
}
let burstTimer = 0;
function burst(t) {
  const el = $('burst'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(burstTimer); burstTimer = setTimeout(() => el.classList.remove('show'), 1000);
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (watching() || !V || V.phase !== 'over' || !V.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || V.players[me].out || V.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(V.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: V.id, mode: V.mode, rounds: V.nRounds, startedAt: V.startedAt,
    players: V.players.filter((p) => !p.out).map((p) => ({
      userId: p.userId || null, name: p.name, team: V.mode === 'teams' ? p.team : null,
      score: V.mode === 'teams' ? (V.teams[p.team]?.score ?? 0) : p.score,
      got: p.stats.got, drew: p.stats.drew, drawGot: p.stats.drawGot,
    })),
  };
  if (g.players.length < 2) return;
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...done, V.id].slice(-50))); } catch (e) { /* */ }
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run draw-guess/supabase/draw_guess.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('draw_guess_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('draw_guess_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (watching()) return '';
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px;text-align:center">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || V.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px;text-align:center">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px;text-align:center">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px;text-align:center">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('draw_guess_stats', { p: userId }) : null, rpc('draw_guess_leaderboard')]);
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
        <div class="stat"><b>${s.got}</b><span>🕵️ words guessed</span></div>
        <div class="stat"><b>${s.drawGot}</b><span>🎨 times my drawing was guessed</span></div>
        <div class="stat"><b>${s.drew}</b><span>✏️ turns drawing</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${{ teams: '🏁', points: '⭐' }[r.mode] || '⚡'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Guessed</th><th>Drawings guessed</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${p.got}</td><td>${p.drawGot}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing the screen ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
// Only touch the page when something changed (so typing, drawing and camera pictures aren't disturbed).
function paint(el, html, key = html) { if (!el || el._key === key) return; el._key = key; el.innerHTML = html; }

function render() {
  if (!watching() && !practice) usageGame(V?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') {
    logGameLength('draw-guess', S.id, lengthGuess({ mode: S.mode, turns: S.turns, nTeams: S.teams.length, ...S.timers }, S.startPlayers || S.players.length, S.nRounds), S.startedAt, { skip: !!S.resumed });
  }
  if (V) wantAvatars(V.players.map((p) => p.userId));
  renderTop();
  renderPlayers();
  renderStage();
  renderModal();
  mountPads();
  renderMedia();
  tick();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

function renderTop() {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('peopleBtn').style.display = isHost() && S ? '' : 'none';
  let t = '';
  if (V) {
    const of = `${V.round + 1} of ${V.nRounds}`;
    if (V.phase === 'pick') t = V.drawers[0] === mySeat() ? `✏️ Pick a word · ${of}` : `✏️ ${esc(nameOf(V.drawers[0]))} is picking · ${of}`;
    else if (V.phase === 'draw') t = `${V.mode === 'teams' ? '🏁' : '🎨'} Round ${of}`;
    else if (V.phase === 'reveal') t = `🎉 The answer · ${of}`;
    else t = `🏆 ${esc(winnersText())}`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}
function winnersText() {
  if (V.mode === 'teams') {
    const w = V.winTeams || [];
    if (!w.length) return 'Game over';
    if (w.length > 1) return 'It’s a tie!';
    return `${V.teams[w[0]].emoji} ${V.teams[w[0]].name} team wins!`;
  }
  const w = V.winners || [];
  if (!w.length) return 'Game over';
  const names = w.map(nameOf).join(' & ');
  return `${names} win${w.length === 1 && w[0] !== mySeat() ? 's' : ''}!`;
}

// Timer in the top bar (every device), and the host's "time's up" check.
function tick() {
  const el = $('timer');
  const left = V && V.until && V.phase !== 'over' ? Math.max(0, Math.ceil((V.until - Date.now()) / 1000)) : null;
  const txt = left == null ? '' : `⏱️ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  if (el.textContent !== txt) el.textContent = txt;
  el.classList.toggle('low', left != null && left <= 10);
}
setInterval(() => { tick(); if (isHost()) hostTick(); }, 500);

function chip(k) {
  const p = V.players[k], me = mySeat();
  const drawing = (V.phase === 'pick' || V.phase === 'draw') && V.drawers.includes(k);
  const got = V.mode === 'points' && V.phase === 'draw' && V.got.includes(k);
  let st = '';
  if (p.away) st = '💤';
  else if (drawing) st = '✏️';
  else if (got) st = '✅';
  const sc = V.mode === 'teams' ? '' : `<span class="sc">${p.score}</span>`;
  return `<div class="pl ${k === me ? 'me' : ''} ${drawing ? 'turn' : ''} ${got ? 'got' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span>${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span>${sc}</div>`;
}
function renderPlayers() {
  if (!V) { paint($('players'), ''); return; }
  let html;
  if (V.mode === 'teams') {
    html = V.teams.map((T, t) => {
      const m = T.members.filter((k) => !V.players[k].out);
      return `<div class="tm" ${tStyle(T)}><span class="tn">${T.emoji} ${T.score}</span>${m.map(chip).join('')}</div>`;
    }).join('');
  } else html = V.players.map((p, k) => (p.out ? '' : chip(k))).join('');
  paint($('players'), html);
}

function hostBar(buttons) {
  if (!isHost() || !buttons.length) return '';
  return `<div class="hostbar"><div class="lbl">⭐ Host</div>${buttons.join('')}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}

function renderStage() {
  if (!V) { paint($('stage'), ''); paint($('status'), ''); return; }
  if (V.phase === 'pick') pickStage();
  else if (V.phase === 'draw') drawStage();
  else if (V.phase === 'reveal') revealStage();
  else overStage();
}

function pickStage() {
  const me = mySeat(), d = V.drawers[0], p = V.players[d] || {};
  let html;
  if (V.choices) {
    html = `<p class="bigq">✏️ Your turn to draw!</p><p class="sub">Pick a word. Shh, only you can see these!</p>
      <div class="choices">${V.choices.map((w, i) => `<button class="choice" data-a="pick" data-v="${i}">${esc(w)}<small>${E.norm(w).length} letters</small></button>`).join('')}</div>`;
  } else {
    html = `<div class="who" style="margin-top:30px"><span class="av" data-vidbig="${d}">${pAvatar(p)}</span><div><div class="bigq">${esc(p.name)} is picking a word…</div><p class="sub">Get ready to guess! ⌨️</p></div></div>`;
  }
  paint($('stage'), html);
  paint($('status'), hostBar(['<button class="btn gold small" data-a="skip">⏭️ Pick for them</button>', '<button class="btn gray small" data-a="newword">🔄 Other words</button>']));
}

// The drawing screen. The page around the canvas and the guess box is only built once per drawing, so typing
// and drawing are never disturbed; the parts that change are painted into their own boxes.
function drawStage() {
  const me = mySeat();
  const drawer = me != null && V.drawers.includes(me);
  const can = me != null && V.guessers.includes(me);
  const d = V.canvas;
  const role = drawer ? 'draw' : can ? 'guess' : 'watch';
  const T = me != null ? teamOf(me) : null;
  const WT = watching() && d != null ? teamOf(d) : null;   // 👀 a watcher sees the first team's drawing in Team Race
  const skelKey = `draw:${V.id}:${V.round}:${V.picVer}:${role}:${d}`;
  const padHTML = d == null
    ? `<div class="pad"><div class="nopic">${V.mode === 'teams' ? '🙈 Your team sits this one out.<br>Read the guesses!' : '👀 Watching'}</div></div>`
    : `<div class="pad ${drawer ? 'mine' : ''}"><canvas data-pic="${d}" data-mine="${drawer ? 1 : 0}"></canvas><div class="nopic" data-blank="${d}">${drawer ? '✏️ Draw here!' : `⏳ ${esc(V.players[d]?.name || '')} is drawing…`}</div></div>`;
  const side = drawer
    ? '<div class="tools" id="tools"></div><div id="actBox"></div>'
    : `<form class="gbox" id="gform" ${can ? '' : 'hidden'}><input id="gin" maxlength="${E.MAX_GUESS}" placeholder="Type your guess" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"><button class="btn pink" type="submit" aria-label="Guess">➤</button></form><div id="actBox"></div>`;
  paint($('stage'), `<div class="play"><div class="left"><div class="wordline" id="wordLine"></div>${padHTML}</div>
    <div class="side">${T ? `<div class="card" style="background:color-mix(in srgb,${T.color} 45%,transparent)">${T.emoji} You’re on the ${esc(T.name)} team</div>` : ''}${WT ? `<div class="card" style="background:color-mix(in srgb,${WT.color} 45%,transparent)">👀 ${WT.emoji} ${esc(WT.name)} team’s drawing</div>` : ''}${side}<div class="feed" id="feed"></div></div></div>`, skelKey);
  // The word (drawer) or the hint.
  let wl;
  if (drawer) wl = `<span>✏️ Draw:</span><span class="secret">${esc(V.word || '')}</span>`;
  else if (V.hint) {
    wl = `<div class="blanks">${V.hint.map((c) => (c == null ? '<span></span>' : /[a-z0-9]/i.test(c) ? `<span>${esc(c)}</span>` : '<span class="gap"></span>')).join('')}<span class="cnt">${V.letters} letters</span></div>`;
  } else wl = '<span class="bigq" style="font-size:24px;margin:0">🤔 What is it?</span>';
  paint($('wordLine'), wl);
  // Brushes (drawer only).
  if (drawer) paint($('tools'), toolsHTML());
  // The guess box, or the drawer's "They got it!" button.
  const gform = $('gform');
  if (gform) gform.hidden = !can;
  let act = '';
  if (drawer) {
    const n = V.mode === 'teams' ? (T ? T.members.filter((k) => k !== me && !V.players[k].out).length : 0) : V.guessers.length;
    act = `${V.mode === 'points' ? `<div class="card">✅ ${V.got.length} of ${V.got.length + V.guessers.length} got it</div>` : ''}<div class="card">🤫 Don’t say or write the word!</div>
      <button class="btn go" data-a="gotWho" ${n ? '' : 'disabled'} style="width:100%">✅ ${V.mode === 'teams' ? 'My team said it!' : 'Someone said it!'}</button>
      <p class="soft" style="font-size:14px;margin:0;text-align:center">Only if they said it out loud. Typed guesses are checked for you.</p>`;
  } else if (me != null && V.mode === 'points' && V.got.includes(me)) act = `<div class="card good">🎉 You got it! +${V.gains?.[me] ?? ''} ⭐ Watch the others…</div>`;
  else if (can && V.mode === 'points') act = `<div class="card">⭐ Guess now for <b style="font-size:24px;color:#ffe066">${V.worth}</b> points!<br><small class="soft">It goes down as time passes and letters show.</small></div>`;
  else if (role === 'watch') act = `<div class="card">${watching() ? '👀 You’re watching. Guesses show below.' : V.mode === 'teams' ? '🙈 Your team isn’t playing this round.' : '👀 You’re watching this one.'}</div>`;
  paint($('actBox'), act);
  // Everyone's guesses.
  const fe = $('feed'), was = fe?._key;
  paint(fe, feedHTML(), JSON.stringify(V.feed) + (myClose.ver === PIC.ver ? myClose.list.join('|') : ''));
  if (fe && fe._key !== was) fe.scrollTop = fe.scrollHeight;   // newest guess in view
  paint($('status'), hostBar([
    `<button class="btn gold small" data-a="skip">⏭️ ${V.mode === 'points' && V.waiting.length ? 'Show the answer now' : 'End drawing'}</button>`,
    V.until > 0 ? '<button class="btn gray small" data-a="addTime">➕ 30 s</button>' : '',
    V.got.length ? '' : '<button class="btn gray small" data-a="newword">🔄 New word</button>',
  ].filter(Boolean)));
}

function toolsHTML() {
  const sz = SIZES.map((s, i) => `<button class="tool ${!tool.eraser && !tool.bucket && tool.size === s ? 'on' : ''}" data-a="size" data-v="${s}" aria-label="Brush size"><span class="dot" style="width:${[8, 16, 26][i]}px;height:${[8, 16, 26][i]}px"></span></button>`).join('');
  return `${shapeRow(tool)}${swatches(COLORS, tool)}<button class="tool ${!tool.shape && !tool.eraser && !tool.bucket ? 'on' : ''}" data-a="pen" aria-label="Pencil">✏️</button>${sz}<button class="tool ${tool.shape && !tool.eraser && !tool.bucket ? 'on' : ''}" data-a="shapes" aria-label="Shapes">${shapesIcon}</button>${bucketBtn(tool)}<button class="tool ${tool.eraser ? 'on' : ''}" data-a="eraser" aria-label="Eraser">🧽</button><button class="tool" data-a="undo" aria-label="Undo">↩️</button><button class="tool" data-a="clear" aria-label="Clear">🗑️</button>`;
}

function feedHTML() {
  const rows = V.feed.map((x) => {
    const p = V.players[x.seat] || {}, T = teamOf(x.seat);
    const dot = T ? `<span class="tdot" ${tStyle(T)}></span>` : '';
    if (x.got) return `<div class="g ok">${dot}<span class="av">${pAvatar(p)}</span><b>${esc(nameOf(x.seat))}</b> got it! 🎉${V.mode === 'points' && x.n ? ` +${x.n}` : ''}</div>`;
    return `<div class="g">${dot}<b>${esc(nameOf(x.seat))}:</b> ${esc(x.text)}</div>`;
  });
  if (myClose.ver === PIC.ver) rows.push(...myClose.list.map((t) => `<div class="g close">🔥 <b>So close:</b> ${esc(t)}</div>`));
  return rows.length ? rows.join('') : `<div class="empty">${V.mode === 'teams' ? 'Everyone’s guesses show here, from every team!' : 'Guesses show here.'}</div>`;
}

function picHTML(d, cap, cls = '', T = null) {
  return `<div class="pic ${cls}" ${tStyle(T)}><div class="cap">${cap}</div><div class="pad"><canvas data-pic="${d}" data-mine="0"></canvas><div class="nopic" data-blank="${d}">Nothing drawn</div></div></div>`;
}
function lastPics(L) {
  if (V.mode === 'teams') {
    return `<div class="pics ${L.drawers.length === 1 ? 'one' : ''}">${L.drawers.map((d) => {
      const T = V.teams[V.players[d].team];
      const won = L.team === V.players[d].team;
      return picHTML(d, `${T.emoji} ${esc(T.name)} · <span class="av">${pAvatar(V.players[d])}</span> ${esc(nameOf(d))}${won ? ' · 🏆 Got it first!' : ''}`, won ? 'win' : '', T);
    }).join('')}</div>`;
  }
  const d = L.drawers[0];
  return `<div class="pics one">${picHTML(d, `<span class="av">${pAvatar(V.players[d] || {})}</span> ${esc(nameOf(d))} drew it`)}</div>`;
}
function answerHTML(L) {
  let h = `<p class="bigq">The word was <span class="secret">${esc(L.word)}</span></p>`;
  if (V.mode === 'teams') {
    if (L.team != null) {
      const T = V.teams[L.team], g = L.got[0];
      h += `<p class="sub" style="font-size:20px;color:#fff;font-weight:800">${T.emoji} ${esc(T.name)} team got it first! <span class="av">${pAvatar(V.players[g.seat] || {})}</span> ${esc(nameOf(g.seat))} guessed it. +1 ⭐</p>`;
    } else h += '<p class="sub">Nobody got it this time.</p>';
  } else {
    const d = L.drawers[0], g = L.gains || {};
    const gain = (k, n, pre = '') => `<span class="gain">${pre}<span class="av">${pAvatar(V.players[k] || {})}</span>${esc(nameOf(k))} +${n}</span>`;
    if (!L.got.length) h += '<p class="sub">Nobody got it this time.</p>';
    else {
      if (V.mode === 'classic') h += `<p class="sub" style="font-size:20px;color:#fff;font-weight:800">⚡ ${esc(nameOf(L.got[0]))} got it first!</p>`;
      h += `<div class="gains">${L.got.map((k) => gain(k, g[k] ?? 1)).join('')}${g[d] ? gain(d, g[d], '✏️ ') : ''}</div>`;
    }
  }
  return h + lastPics(L);
}

function revealStage() {
  const html = answerHTML(V.last);
  paint($('stage'), html, `reveal:${V.id}:${V.round}:${html}`);
  let status = isHost() ? '' : `<p class="soft">${V.until > 0 ? '⏳ Next round soon…' : '⏳ Waiting for the host to go on…'}</p>`;
  status += hostBar([
    '<button class="btn go small" data-a="skip">▶️ Next round</button>',
    V.until > 0 ? '<button class="btn gray small" data-a="hold">⏸️ Wait</button>' : '',
  ].filter(Boolean));
  paint($('status'), status);
}

function overStage() {
  let h = `<p class="bigq">🏆 ${esc(winnersText())}</p><div style="max-width:640px;margin:0 auto">`;
  if (V.mode === 'teams') {
    const order = V.teams.map((_, t) => t).sort((a, b) => V.teams[b].score - V.teams[a].score);
    h += order.map((t) => {
      const T = V.teams[t], place = 1 + V.teams.filter((x) => x.score > T.score).length;
      const m = T.members.filter((k) => !V.players[k].out);
      return `<div class="rank ${place === 1 ? 'win' : ''}"><span class="l">${placeTxt(place)} ${T.emoji} ${esc(T.name)} <small>${m.map((k) => `<span class="av" style="font-size:20px">${pAvatar(V.players[k])}</span> ${esc(nameOf(k))}`).join(', ')}</small></span><b>${T.score}</b></div>`;
    }).join('');
  } else {
    const pl = V.players.map((p) => (p.out ? null : 1 + V.players.filter((q) => !q.out && q.score > p.score).length));
    const order = V.players.map((_, k) => k).filter((k) => !V.players[k].out).sort((a, b) => V.players[b].score - V.players[a].score);
    h += order.map((k) => {
      const p = V.players[k], s = p.stats;
      return `<div class="rank ${pl[k] === 1 ? 'win' : ''}"><span class="l">${placeTxt(pl[k])} <span class="av">${pAvatar(p)}</span> ${esc(nameOf(k))} <small>🕵️ guessed ${s.got} · 🎨 drawings guessed ${s.drawGot}</small></span><b>${p.score}</b></div>`;
    }).join('');
  }
  h += '</div>' + reportNote();
  if (!watching()) h += friendButton(V.players);   // 👥 ask the other players to be friends
  h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  if (V.last) h += `<h3 style="text-align:center;margin-top:24px" class="soft">Last round</h3>${answerHTML(V.last)}`;
  paint($('stage'), h, `over:${V.id}:${h}`);
  paint($('status'), '');
}

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '';
  const PS = PV(), hold = isHost() ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'people' && isHost() && S) h = peopleHTML();
  else if (ui === 'kick' && isHost()) h = kickHTML();
  else if (ui === 'gotWho' && V?.phase === 'draw') h = gotWhoHTML();
  else if (ui === 'confirmLeave') h = `${GAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!V && !NET.lobby)) h = menuHTML();
  else if (!V && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  if (ui === 'gotWho' && !(V?.phase === 'draw')) ui = null;
  paint($('modal'), h);
  $('overlay').classList.toggle('show', !!h);
}

// The drawer heard the word out loud: who said it?
function gotWhoHTML() {
  const me = mySeat();
  const list = V.mode === 'teams'
    ? (teamOf(me)?.members || []).filter((k) => k !== me && !V.players[k].out)
    : V.guessers;
  return `<h2>✅ Who said it?</h2><p class="soft">Tap the person who said the word.</p>
    <div class="choices">${list.map((k) => `<button class="btn" data-a="markGot" data-v="${k}" style="min-height:64px"><span class="av">${pAvatar(V.players[k])}</span> ${esc(V.players[k].name)}</button>`).join('')}</div>
    <div class="row"><button class="btn gray" data-a="close">↩️ Nobody yet</button></div>`;
}

function statusOf(k) {
  const p = S.players[k];
  if (p.out) return '🚫 taken out';
  if (p.away) return '💤 away';
  if ((S.phase === 'pick' || S.phase === 'draw') && E.isDrawer(S, k)) return S.phase === 'pick' ? '✏️ picking a word' : '✏️ drawing';
  if (S.phase === 'draw') {
    if (S.mode !== 'teams') return S.got.includes(k) ? '✅ got it' : '🤔 guessing';
    return E.guessers(S).includes(k) ? '🤔 guessing' : '🙈 sitting out';
  }
  return '';
}
function peopleHTML() {
  const rows = S.players.map((p, k) => {
    const T = S.mode === 'teams' && p.team != null ? S.teams[p.team] : null;
    const sc = S.mode === 'teams' ? '' : ` · ${p.score} pts`;
    return `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${pAvatar(p)}</span>
    <span class="nm2">${T ? T.emoji + ' ' : ''}${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${statusOf(k)}${sc}</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`;
  }).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b><br><span class="soft" style="font-size:15px">New people can join with it any time.</span></p><p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them. Their points are kept, and they can come back with the code.</p>
    <div style="margin:10px 0">${rows}</div><div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '<h2>They already left.</h2><div class="row"><button class="btn" data-a="close">👍 OK</button></div>';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore. If they are drawing, their drawing stops.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <h3>✏️ Draw</h3>
  <p>When it’s your turn, you see the secret word. Draw it with your finger! Pick colors 🎨 (tap the rainbow <b>+</b> for more), brush sizes, the ✏️ pencil (back to drawing lines after shapes), the 🧽 eraser, ↩️ undo or 🗑️ start over. <b>No letters or numbers in your drawing!</b></p>
  <h3>⌨️ Guess</h3>
  <p>Type what you think it is and tap ➤. You have to <b>spell it right</b> (big or small letters don’t matter). One letter off? It says <b>🔥 So close!</b>, and only you see that.</p>
  <h3>💡 Hints</h3>
  <p>After a while, blanks show <b>how many letters</b> the word has: <span class="blanks" style="display:inline-flex"><span></span><span></span><span></span></span>. Later, letters start to appear one at a time. The host picks when (or turns them off).</p>
  <h3>⚡ First to Guess</h3>
  <p>One person draws and picks 1 of 3 words. Everyone else guesses. The <b>first one</b> to guess it gets <b>+1</b>, the drawer gets <b>+1</b>, and the round is over. Everyone takes turns drawing.</p>
  <h3>⭐ Speed Points</h3>
  <p>Like First to Guess, but <b>everyone</b> can score! Guess right away for <b>10 points</b>. It goes down as time passes, and by 1 more for every letter the hint shows (but you always get at least 1). If time runs out, no points. The drawer gets the <b>average</b> of everyone’s points, so the more people get it, and the faster, the more the drawer gets!</p>
  <h3>🏁 Team Race</h3>
  <p>Split into teams. Each round, <b>one person on every team draws the same word</b>, and you only see <b>your own team’s</b> drawing. Everyone sees everyone’s guesses, so watch the other teams’ guesses too! The first team to guess it gets <b>+1 ⭐</b>. Take turns drawing on your team.</p>
  <h3>🗣️ Said it out loud?</h3>
  <p>With 🎤 on, the drawer can tap <b>✅ Someone said it!</b> and pick who.</p>
  <h3>🗳️ Voting</h3>
  <p>The host can let everyone <b>vote</b> for the game in the room. Most votes wins! If Team Race wins, everyone taps <b>Join</b> on the team they want.</p>
  <h3>📬 Take turns with a friend</h3>
  <p>No need to be online at the same time! Tap <b>📬 New challenge</b>, pick a friend and draw a word. When they open it they get <b>1 minute</b> to guess it, then they draw one back for you. You play as a <b>team</b>: fast guesses earn more ⭐ points, and 🔥 counts how many you’ve guessed in a row.</p>
  <h3>⭐ For the host</h3>
  <p>Pick time limits so nobody gets stuck. You can always ⏭️ go on without waiting, ➕ add time, 🔄 get a new word, and take out (or let back in) a player from 👥.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

function menuHTML() {
  return `<h2 class="title">🎨 Draw &amp; Guess</h2><p class="soft">Draw a secret word. Can everyone guess it?</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room<small>Then share the code. 2 to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="dgbox" data-dgt>${turns.card()}</div>
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>All the ways to play</small></button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round with pretend players</small></button>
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
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;
const labelOf = (opts, v) => (opts.find((o) => o[0] === v) || [, '?'])[1];
// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  who: 'Who chooses which game you play. “Host picks” means the host chooses. “Players vote” means everyone in the room votes, and the game with the most votes wins.',
  mode: 'Which way to play.\n⚡ First to Guess: one person draws, and the first one to guess it gets a point.\n⭐ Speed Points: everyone can score, and fast guesses get more points.\n🏁 Team Race: every team draws the same word, and the first team to guess it wins the point.',
  teams: 'How many teams to split into for Team Race. Every team needs at least 2 players.',
  turns: 'How many times each person gets to draw. More turns means a longer game.',
  turnsTeams: 'How many times the drawing goes all the way around each team. More times means a longer game.',
  level: 'How hard the secret words are. Easy words are simple things to draw. Hard words are tricky. Mix gives you some of each.',
  hintLen: 'When the blanks show up that tell you how many letters the word has. “Never” means you don’t get told.',
  hintLet: 'When letters of the word start to show up in the blanks, one at a time. Never more than half the word is shown. “Off” means no letters are given away.',
  pick: 'How long the drawer has to choose 1 of the 3 words. When time runs out, a word is picked for them. “∞ None” means no time limit.',
  draw: 'How long everyone has to draw and guess. When time runs out, the round ends and everyone sees the word. “∞ None” means no time limit.',
  next: 'How long everyone sees the answer before the next round starts by itself. “Host taps” means the next round starts when the host taps.',
};

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Each round: picking a word (about 8 s), drawing until it's guessed (First to Guess and Team Race end at the first right
// guess, about 45 s; Speed Points waits for everyone, about 70% of the drawing time), then the answer screen.
function lengthGuess(o, players, rounds) {
  const teams = o.mode === 'teams';
  const pick = teams ? 3 : o.pick ? Math.min(8, o.pick) : 8;
  const draw = o.mode === 'points' ? (o.draw ? o.draw * 0.7 : 90) : (o.draw ? Math.min(45, o.draw * 0.8) : 45);
  const next = o.next || 10;   // 👆 host taps: about 10 s
  const roundSec = pick + draw + next + 2;
  rounds = Math.max(1, rounds || players * (o.turns || 1));
  return {
    minutes: (rounds * roundSec + 30) / 60, players,
    key: `mode=${o.mode}|turns=${o.turns}${teams ? `|teams=${o.nTeams}` : ''}|pick=${teams ? 0 : o.pick}|draw=${o.draw}|next=${o.next}`,
    how: `About ${rounds} ${rounds === 1 ? 'round' : 'rounds'} of about ${Math.round(roundSec)} seconds each with ${players} players. More players or more turns to draw means more rounds.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg, me = NET.seat;
  const vote = voting(), teams = teamPicking();
  wantAvatars(L.map((x) => x.userId));
  const person = (x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === me ? ' <span class="you">you</span>' : ''}${mediaTags(x)}${vote && x.vote ? ` <span title="voted">${labelOf(MODES, x.vote).split(' ')[0]}</span>` : ''}</span>`
    + (host && teams ? `<button class="tbtn" data-a="teamOf" data-v="${i}" aria-label="Move to the next team">🔁</button>` : '')
    + (host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : '') + '</div>';
  let people, warn = '', top = '';
  if (teams) {
    const cols = Array.from({ length: c.nTeams }, (_, t) => L.map((x, i) => [x, i]).filter(([x]) => x.team === t));
    if (c.who === 'vote') top = `<p class="bigq" style="font-size:24px">🏁 Team Race won! Pick your team.</p>`;
    people = `${watching() ? '' : '<p class="soft" style="margin:10px 0 0">👆 Tap <b>Join</b> on the team you want to be on.</p>'}<div class="teams">${cols.map((m, t) => {
      const T = E.TEAMS[t], mine = L[me]?.team === t;
      return `<div class="teamcol ${m.length < 2 ? 'short' : ''}" ${tStyle(T)}><h3>${T.emoji} ${T.name}</h3>${m.map(([x, i]) => person(x, i)).join('') || '<p class="soft" style="font-size:15px">Nobody yet</p>'}
        ${watching() ? '' : mine ? '<p class="soft" style="font-size:15px;margin:6px 0">⭐ Your team</p>' : `<button class="btn small" data-a="joinTeam" data-v="${t}" style="width:100%;margin-top:6px;background:${T.color}">➕ Join ${T.name}</button>`}</div>`;
    }).join('')}</div>`;
    if (cols.some((m) => m.length < 2)) warn = `<p class="note">⚠️ Every team needs at least 2 players.${L.length < c.nTeams * 2 ? ` ${c.nTeams} teams need ${c.nTeams * 2} people.` : ''}</p>`;
    if (host) people += `<div class="row" style="margin-top:0"><button class="btn gray small" data-a="mixTeams">🔀 Mix up teams</button>${c.who === 'vote' ? '<button class="btn gray small" data-a="voteAgain">🗳️ Vote again</button>' : ''}</div><p class="soft" style="font-size:14px">⭐ Host: tap 🔁 to move someone to the next team.</p>`;
  } else people = `<div style="margin:14px 0">${L.map(person).join('')}</div>`;
  if (vote) {
    const mine = L[me]?.vote;
    top = `<h3 style="margin-top:14px">🗳️ Vote for the game!</h3><div class="votes">${MODES.map(([m, label]) => {
      const who = L.map((x, i) => [x, i]).filter(([x]) => x.vote === m);
      return `<button class="vote ${mine === m ? 'on' : ''}" data-a="vote" data-v="${m}" ${watching() ? 'disabled' : ''}><b>${label}</b><small>${MODE_INFO[m]}</small>
        <span class="tally">${who.map(([x]) => `<span class="av" style="font-size:22px">${avatarHTML(x.userId, '🙂')}</span>`).join('')}<b>${who.length} vote${who.length === 1 ? '' : 's'}</b></span></button>`;
    }).join('')}</div><p class="soft" style="font-size:14px;margin:4px 0">${watching() ? '👀 The players are voting.' : mine ? 'Tap again to take your vote back.' : 'Tap the one you want to play!'}</p>`;
  }
  const maxTeam = teams ? Math.max(1, ...Array.from({ length: c.nTeams }, (_, t) => L.filter((x) => x.team === t).length)) : 0;
  const rounds = teams ? maxTeam * c.turns : L.length * c.turns;
  const showTeams = teams || vote, showPick = !teams;
  const settings = host ? `
    <h4>⭐ Host settings</h4>
    <div class="step"><span>${tip('🎮 Who picks the game', CFG_HELP.who)}</span>${seg(WHO, c.who, 'cfgWho')}</div>
    ${c.who === 'host' ? `<div class="step"><span>${tip('🎮 Game', CFG_HELP.mode)}</span>${seg(MODES, c.mode, 'cfgMode')}</div><p class="soft" style="font-size:15px;margin-top:0">${MODE_INFO[c.mode]}</p>`
      : '<p class="soft" style="font-size:15px;margin-top:0">🗳️ Everyone votes. Most votes wins (a tie is picked at random). If Team Race wins, everyone picks a team next.</p>'}
    ${showTeams ? `<div class="step"><span>${tip(`👥 ${vote ? 'Teams (if Team Race wins)' : 'Teams'}`, CFG_HELP.teams)}</span>${seg(N_TEAMS, c.nTeams, 'cfgTeams')}</div>` : ''}
    <div class="step"><span>${tip(`✏️ ${teams ? 'Times around each team' : 'Turns to draw each'}`, teams ? CFG_HELP.turnsTeams : CFG_HELP.turns)}</span>${seg(TURNS, c.turns, 'cfgTurns')}</div>
    ${vote ? '' : `<p class="soft" style="font-size:14px;margin-top:0">That’s ${rounds} round${rounds === 1 ? '' : 's'}.</p>`}
    <div class="step"><span>${tip('📚 Words', CFG_HELP.level)}</span>${seg(LEVELS, c.level, 'cfgLevel')}</div>
    <h4>💡 Hints</h4>
    <div class="step"><span>${tip('📏 How many letters', CFG_HELP.hintLen)}</span>${seg(LEN_TIMES, c.hintLen, 'cfgLen')}</div>
    <div class="step"><span>${tip('🔤 Show letters', CFG_HELP.hintLet)}</span>${seg(LETTER_TIMES, c.hintLet, 'cfgLet')}</div>
    <p class="soft" style="font-size:14px;margin-top:0">${c.hintLet >= 0 ? `Then one more letter every ${E.LETTER_EVERY} seconds (never more than half the word).` : 'No letters are given away.'}</p>
    <h4>⏱️ Time limits (so nobody gets stuck)</h4>
    ${showPick ? `<div class="step"><span>${tip('🤔 Picking a word', CFG_HELP.pick)}</span>${seg(PICK_TIMES, c.pick, 'cfgPick')}</div>` : ''}
    <div class="step"><span>${tip('🎨 Drawing', CFG_HELP.draw)}</span>${seg(DRAW_TIMES, c.draw, 'cfgDraw')}</div>
    <div class="step"><span>${tip('⏭️ Next round', CFG_HELP.next)}</span>${seg(NEXT_TIMES, c.next, 'cfgNext')}</div>
    <p class="soft" style="font-size:14px">You can always skip waiting, add time, get a new word, or take someone out during the game.</p>`
    : settingsList([
      { label: '🎮 Who picks the game', value: labelOf(WHO, c.who), text: CFG_HELP.who },
      c.who === 'host' && { label: '🎮 Game', value: labelOf(MODES, c.mode), text: CFG_HELP.mode },
      showTeams && { label: vote ? '👥 Teams (if Team Race wins)' : '👥 Teams', value: labelOf(N_TEAMS, c.nTeams), text: CFG_HELP.teams },
      { label: teams ? '✏️ Times around each team' : '✏️ Turns to draw each', value: labelOf(TURNS, c.turns) + (vote ? '' : ` (${rounds} round${rounds === 1 ? '' : 's'})`), text: teams ? CFG_HELP.turnsTeams : CFG_HELP.turns },
      { label: '📚 Words', value: labelOf(LEVELS, c.level), text: CFG_HELP.level },
      { label: '📏 How many letters', value: labelOf(LEN_TIMES, c.hintLen), text: CFG_HELP.hintLen },
      { label: '🔤 Show letters', value: labelOf(LETTER_TIMES, c.hintLet), text: CFG_HELP.hintLet },
      showPick && { label: '🤔 Picking a word', value: labelOf(PICK_TIMES, c.pick), text: CFG_HELP.pick },
      { label: '🎨 Drawing', value: labelOf(DRAW_TIMES, c.draw), text: CFG_HELP.draw },
      { label: '⏭️ Next round', value: labelOf(NEXT_TIMES, c.next), text: CFG_HELP.next },
    ]);
  const canStart = L.length >= 2 && !(teams && warn);
  const go = vote
    ? `<div class="row"><button class="btn go" data-a="countVotes" ${L.length >= 2 ? '' : 'disabled'}>🗳️ Count the votes!</button></div>`
    : `<div class="row"><button class="btn go" data-a="startOnline" ${canStart ? '' : 'disabled'}>▶️ Start!</button></div>`;
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    ${top}
    ${people}
    <p class="soft" style="font-size:14px">${L.length} of up to ${MAX_PLAYERS} players. People can also join after the game starts.</p>
    ${warn}
    ${timeEstimate('draw-guess', lengthGuess(c, Math.max(2, L.length), rounds))}
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${host ? go + (L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : '') : `<p class="soft">⏳ Waiting for the host to ${vote ? 'count the votes' : 'start'}…</p>`}
    ${lobbyHelpButton('help', '', 'All 3 ways to play')}${inviteButton(NET.code)}
    ${settings}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── input ───────── */
function setTool(change) {
  Object.assign(tool, change);
  try { localStorage.setItem(TOOL_KEY, JSON.stringify(tool)); } catch (e) { /* */ }
  const pad = pads.get(mySeat());
  if (pad) Object.assign(pad, { color: tool.color, size: tool.size, eraser: tool.eraser, shape: tool.shape, bucket: !!tool.bucket });
  render();
}
function myPad() { const pad = pads.get(mySeat()); return pad && pad.mine ? pad : null; }

async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'pick': send({ t: 'pick', i: n }); return;
    case 'color': setTool({ color: v, eraser: false }); return;
    case 'size': setTool({ size: n, eraser: false, bucket: false }); return;
    case 'shapes': setTool({ shape: tool.shape && !tool.eraser && !tool.bucket ? null : tool.shape || 'oval', eraser: false, bucket: false }); return;
    case 'shape': setTool({ shape: v, eraser: false, bucket: false }); return;
    case 'pen': setTool({ shape: null, eraser: false, bucket: false }); return;   // ✏️ back to drawing lines
    case 'bucket': setTool({ bucket: !tool.bucket || tool.eraser, eraser: false }); return;
    case 'more': setTool({ more: !tool.more }); return;
    case 'eraser': setTool({ eraser: !tool.eraser }); return;
    case 'undo': myPad()?.emit({ k: 'u' }); return;
    case 'clear': myPad()?.emit({ k: 'x' }); return;
    case 'gotWho': {
      if (V?.mode === 'teams') {
        const mates = (teamOf(mySeat())?.members || []).filter((k) => k !== mySeat() && !V.players[k].out);
        if (mates.length === 1) { send({ t: 'got', k: mates[0] }); return; }
      }
      uiBack = null; ui = 'gotWho'; render(); return;
    }
    case 'markGot': ui = null; send({ t: 'got', k: n }); render(); return;
    case 'skip': send({ t: 'skip' }); return;
    case 'newword': send({ t: 'newword' }); return;
    case 'addTime': send({ t: 'more' }); return;   // (not 'more': that's the ➕ colors button)
    case 'hold': send({ t: 'hold' }); return;
    case 'people': ui = 'people'; render(); return;
    case 'askKick': kickSeat = n; uiBack = ui; ui = 'kick'; render(); return;
    case 'kickNo': ui = uiBack === 'people' ? 'people' : null; render(); return;
    case 'kick': kick(kickSeat); ui = S ? 'people' : null; render(); return;
    case 'letBack': letBack(n); render(); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = uiBack === 'menu' && (V || NET.lobby) ? null : (uiBack === 'people' || uiBack === 'kick' ? null : uiBack); uiBack = null; render(); return;
    case 'back': ui = uiBack || ((V || NET.lobby) ? null : 'menu'); uiBack = null; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'host': rememberName(); hostGame(); return;
    case 'practice': rememberName(); startPractice(); return;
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
        if (navigator.share) await navigator.share({ title: 'Draw & Guess', text: `Join my Draw & Guess game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // lobby settings (host)
    case 'cfgMode': if (isHost()) { NET.cfg.mode = v; if (v === 'teams') rebalance(NET.cfg.nTeams); pump(); } return;
    case 'cfgWho': if (isHost()) { NET.cfg.who = v; NET.step = 'setup'; if (v === 'host' && NET.cfg.mode === 'teams') rebalance(NET.cfg.nTeams); pump(); } return;
    case 'vote': lobbySend({ t: 'vote', mode: v }); return;
    case 'joinTeam': lobbySend({ t: 'team', team: n }); return;
    case 'countVotes': if (isHost()) countVotes(); return;
    case 'voteAgain': if (isHost()) { NET.step = 'setup'; NET.lobby.forEach((x) => { x.vote = null; }); pump(); } return;
    case 'cfgTeams': if (isHost()) { NET.cfg.nTeams = n; rebalance(n); pump(); } return;
    case 'mixTeams': if (isHost()) { const order = shuffle(NET.lobby.map((_, i) => i)); order.forEach((i, j) => { NET.lobby[i].team = j % NET.cfg.nTeams; }); pump(); } return;
    case 'teamOf': if (isHost() && NET.lobby[n]) { NET.lobby[n].team = (NET.lobby[n].team + 1) % NET.cfg.nTeams; pump(); } return;
    case 'cfgTurns': if (isHost()) { NET.cfg.turns = n; pump(); } return;
    case 'cfgLevel': if (isHost()) { NET.cfg.level = v; pump(); } return;
    case 'cfgLen': if (isHost()) { NET.cfg.hintLen = n; pump(); } return;
    case 'cfgLet': if (isHost()) { NET.cfg.hintLet = n; pump(); } return;
    case 'cfgPick': if (isHost()) { NET.cfg.pick = n; pump(); } return;
    case 'cfgDraw': if (isHost()) { NET.cfg.draw = n; pump(); } return;
    case 'cfgNext': if (isHost()) { NET.cfg.next = n; pump(); } return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); turns.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; turns.reset(); render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'gform') return;
  e.preventDefault();
  const inp = $('gin'), text = inp.value.trim();
  if (!text) return;
  inp.value = '';
  send({ t: 'guess', text });
  inp.focus();
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('peopleBtn').onclick = () => act('people');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } save(); });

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
} else if (q.get('watch')) { // 👀 a watch link
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else if (q.get('g')) { // 📬 a take-turns game (from the 🔔 Your move list or a notification)
  render(); turns.open(q.get('g'));
} else render();
verify().then(() => { render(); flushPending(); turns.start(); }).catch(() => { turns.start(); });
window.__dg = { get S() { return S; }, get V() { return V; }, NET, E, act, turns, get PIC() { return PIC; }, pads, get practice() { return practice; } };
