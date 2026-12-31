// The Family Game: screens, controls and online play. The rules live in engine.js (window.FamilyGameEngine),
// the built-in questions in questions.js (window.FG_QUESTIONS).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS with a room code
// (like Letter Lists and Mind Match). Sign-in (optional) uses the same accounts as Pinochle, for avatars and
// stats (family-game/supabase/family_game.sql; the Leaderboard page reads family_game_leaderboard()).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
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
// 👀 Watch mode: people who join only to watch (no seat, no answers until everyone sees them).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
const GAME_TAG = gameNameTag('👨‍👩‍👧‍👦 The Family Game'); // shown at the top of what ☰ opens and of the waiting room
const E = window.FamilyGameEngine;
const ONLINE_KEY = 'familyGame.online.v1', CFG_KEY = 'familyGame.setup', NAME_KEY = 'familyGame.name', TOKEN_KEY = 'familyGame.token';
const DONE_KEY = 'familyGame.reported', PENDING_KEY = 'familyGame.pendingReports';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 10;
const MAX_SENT = 40; // questions sent in before a game

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const DEFAULT_CFG = { pickTime: 45, writeTime: 90, voteTime: 60, laps: 1 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false, newQ: '', own: '', showOwn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player
// (no answers from others while writing, no names on answers while voting).
let S = null;
let draft = '', draftKey = '', editing = false; // my answer as I type it
let ui = 'menu';   // screen on top: 'menu' | 'help' | 'stats' | 'report' | 'people' | 'kick' | 'confirmLeave' | null
let statsView = null;
let uiBack = null;
let kickSeat = -1;

// mode: 'offline' (the menu), 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, sent: [], cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
const online = () => NET.mode !== 'offline';
const isHost = () => NET.mode === 'host';

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !practice,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
foldPlayers('family-game');   // 👥 the players strip folds into one button on small screens
// 👥 This game needs at least 3 people (no computer players): with 2 every round is a tie.
const MIN_PEOPLE = 3;
const again = new Rematch({
  min: MIN_PEOPLE,
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    NET.cfg = { ...NET.cfg, ...S.cfg };                                     // the same settings as this game
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, cfg: { ...NET.cfg, ...(S?.cfg || {}) } });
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
// "___" in a question shows as a blank line.
const qHTML = (t) => esc(t).replace(/_{2,}/g, '<span class="blank"></span>');

/* ───────── who's who ───────── */
const G = () => (isHost() && S ? viewFor(NET.seat) : S); // what this device shows
const mySeat = () => (S && S.players[NET.seat] ? NET.seat : null);
// Not connected, or taken out by the host: the game doesn't wait for them, and they lose no points.
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (g, k) => (k === mySeat() ? 'You' : g.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));

/* ───────── clocks ───────── */
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => endsAt() - Date.now();
const timed = () => !!(S && ['pick', 'write', 'vote'].includes(S.phase) && S.endsAt > 0); // 0: no limit
const phaseTime = (g) => (g.phase === 'pick' ? g.cfg.pickTime : g.phase === 'write' ? g.cfg.writeTime : g.cfg.voteTime) * 1000;
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/* ───────── saving (the host's game, so a reload can re-open the room) ───────── */
function save() { if (practice) return;
  try { if (isHost() && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ }
}

/* ───────── the game loop (on the host) ───────── */
function pump() {
  checkAllBack(); save(); broadcast(); render(); sounds(); maybeReport(); }

let endTimer = 0;
function tick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  if (!S || !isHost()) return;
  const now = Date.now(), away = awaySeats(), grace = 1500; // let the last answers from other devices arrive
  if (S.phase === 'pick') {
    if ((S.endsAt && now >= S.endsAt) || away.includes(S.picker)) { E.autoPick(S, now); pump(); }
  } else if (S.phase === 'write') {
    if (S.endsAt && now >= S.endsAt + grace) { E.startVote(S, now); pump(); }
    else if (E.allAnswered(S, away) && !endTimer) endSoon(() => S.phase === 'write' && E.allAnswered(S, awaySeats()), () => E.startVote(S, Date.now()));
  } else if (S.phase === 'vote') {
    if (S.endsAt && now >= S.endsAt + grace) { E.finishVote(S, away); pump(); }
    else if (E.votesDone(S, away) && !endTimer) endSoon(() => S.phase === 'vote' && E.votesDone(S, awaySeats()), () => E.finishVote(S, awaySeats()));
  }
}
// Everyone is done: move on after a moment (in case someone changes their mind).
function endSoon(still, go) {
  endTimer = setTimeout(() => { endTimer = 0; if (S && still()) { go(); pump(); } }, 1200);
}
setInterval(tick, 250);

// A request from a player (or the host's own). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  const now = Date.now();
  let err = null;
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'pick': {
      const c = msg.c || {};
      const choice = c.kind === 'own' ? { kind: 'own', text: String(c.text || '') } : { kind: c.kind, i: c.i | 0 };
      err = E.pick(S, seat, choice, now); break;
    }
    case 'more': err = E.moreChoices(S, seat); break;
    case 'ans': if (S.phase !== 'write') return null; err = E.answer(S, seat, String(msg.text || '')); break;
    case 'vote': {
      if (S.phase !== 'vote') return null;
      const author = S.shown[msg.card | 0];
      if (author == null) return 'That answer isn’t in this round.';
      err = E.vote(S, seat, author); break;
    }
    case 'skip':
      if (seat !== HS()) return 'Only the host can skip ahead.';
      if (S.phase === 'pick') E.autoPick(S, now);
      else if (S.phase === 'write') E.startVote(S, now);
      else if (S.phase === 'vote') E.finishVote(S, awaySeats());
      break;
    case 'addTime': if (seat !== HS()) return 'Only the host can add time.'; err = E.addTime(S, 30000, now); break;
    case 'next': if (seat !== HS()) return 'Only the host can go on.'; err = E.next(S, now, awaySeats()); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}
/* ───────── 🎓 practice round ─────────
   One question on this device with pretend players (Leo and Ava), run by the same host code as a real room but with
   no network: you pick the question, everyone writes an answer, then everyone votes. The coach
   (pinochle/js/coach.js) says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {}, timers: [] }
const coach = new window.JGCoach({ name: '👨‍👩‍👧‍👦 The Family Game', avoid: '#stage .picks, #stage .write, #stage .row, #bar', onExit: () => endPractice() });
// The three questions on offer, with Leo's and Ava's answers to each.
const PQ = [
  ['If gravity turned off for an hour, the first thing I would do is ___.', 'float up and eat cereal on the ceiling 🥣', 'tie the dog to the couch so it doesn’t drift away 🐶'],
  ['If dogs could text, the first message they would send is ___.', 'WHERE R U. I MISS U. BRING SNACKS 🦴', '“the mailman is back. again.” 📬'],
  ['If the moon had a gift shop, the best seller would be ___.', 'glow-in-the-dark moon cheese 🧀', 'a postcard that says “Wish you were here (there’s no air)” 🌙'],
];
const pqIndex = (t) => Math.max(0, E.BANK.indexOf(t));
const PINTRO = [
  { title: '👨‍👩‍👧‍👦 Welcome to the Family Game!', body: '<p>Each round has a funny <b>fill-in-the-blank</b> question. Everyone writes an answer, then everyone votes for the <b>best one</b>.</p><p>Names are hidden while you vote, so nobody knows whose answer is whose!</p>' },
  { title: '⭐ How to score', body: '<p>🗳️ <b>+1</b> for every vote your answer gets.</p><p>➖ You lose 1 if you don’t answer, and 1 if you don’t vote.</p><p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players. You get to pick the question!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], cfg: { pickTime: 0, writeTime: 0, voteTime: 0, laps: 1 } });
  S.total = 1; S.hostSeat = 0;
  Object.assign(S, { turn: 0, picker: 0, phase: 'pick', offer: PQ.map((q) => pqIndex(q[0])), q: null, answers: {}, shown: [], votes: {}, last: null, endsAt: 0 });
  draft = ''; editing = false; form.showOwn = false;
  ui = null;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; draft = ''; ui = then;
  render();
}
function later(key, ms, f) { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); }
// Leo and Ava answer and vote a little after it's time.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length) return;
  if (S.phase === 'write') {
    const q = PQ.find((x) => x[0] === S.q.text) || [0, 'a really, really big pancake 🥞', 'dance until the cows come home 🐄'];
    later('a1', 3000, () => handle(1, { t: 'ans', text: q[1] }));
    later('a2', 5000, () => handle(2, { t: 'ans', text: q[2] }));
  }
  if (S.phase === 'vote') {
    later('v1', 2500, () => handle(1, { t: 'vote', card: S.shown.indexOf(0) }));   // Leo likes your answer
    later('v2', 4000, () => handle(2, { t: 'vote', card: S.shown.indexOf(1) }));   // Ava likes Leo's
  }
}
function practiceHandle(seat, msg) {
  if (['skip', 'addTime', 'pause', 'next'].includes(msg.t) && seat === 0) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const g = G(), L = g.last;
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (g.phase === 'pick') return { title: '🤔 Pick a question', point: '#stage .qpick', body: '<p>It’s <b>your turn</b> to choose the question for everyone.</p><p>👆 Tap the one you like best. (In a real game you can also 🔀 see others or ✏️ write your own.)</p>' };
  if (g.phase === 'write') {
    if (g.answers[0] == null || editing) {
      return draft.trim()
        ? { title: '✅ Send it', point: '[data-a="sendAns"]', body: '<p>Funny! Tap <b>✅ Send</b>. You can still change it until everyone is done.</p>' }
        : { title: '✍️ Write your answer', point: '#ansBox', body: '<p>Fill in the blank with something <b>funny or clever</b>. There’s no wrong answer!</p><p>👆 Type it in the box.</p>' };
    }
    return { title: '⏳ Waiting for Leo and Ava', body: '<p>They’re still writing. When everyone is done, it’s time to vote.</p>' };
  }
  if (g.phase === 'vote') {
    return !(g.myVote >= 0)
      ? { title: '🗳️ Vote for the best one', point: '#stage button.acard', body: '<p>Here are everyone’s answers, mixed up with no names.</p><p>Tap the one you like best. Your own answer doesn’t count, so you can’t vote for it!</p>' }
      : { title: '⏳ Waiting for the votes', body: '<p>You can still change your vote until everyone is done.</p>' };
  }
  return {
    title: '🎉 That’s the Family Game!', where: 'bottom',
    body: `<p>You got <b>${L.got[0]}</b> vote${L.got[0] === 1 ? '' : 's'}, so <b>+${L.pts[0]}</b>! The names show now.</p><p>In a real game everyone takes a turn picking the question, and the most votes at the end wins. The family can also send in their own questions from the waiting room.</p><p>To play for real, tap <b>🌐 Start a room</b> and share the code.</p>`,
    buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
  };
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
    await savePaused({ game: 'family-game', label: '👨‍👩‍👧‍👦 The Family Game', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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
const roundKey = () => (S ? `${S.id}.${S.turn}` : '');
function syncDraft() {
  if (!S || draftKey === roundKey()) return;
  draftKey = roundKey(); editing = false;
  const g = G(), me = mySeat();
  draft = (me != null && g.answers?.[me]) || '';
}
function sendAnswer() {
  const t = E.clean(draft, E.MAX_A);
  if (!t) { toast('Type an answer first! ✏️'); return false; }
  editing = false;
  send({ t: 'ans', text: t });
  document.activeElement?.blur?.();
  render();
  return true;
}
// My clock ran out: send what I typed, so it still counts.
function timeUp() {
  if (!S || S.phase !== 'write' || mySeat() == null) return;
  const t = E.clean(draft, E.MAX_A), g = G(), mine = g.answers?.[mySeat()];
  if (t && t !== mine) send({ t: 'ans', text: t });
  editing = false;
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
      NET.cfg = { ...cfg, ...(takeOver?.cfg || {}) }; NET.sent = [];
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
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    return { seat: i };
  }
  // Coming back (also after the host took them out: joining again lets them back in).
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.kind !== 'bot' && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
  if (k < 0) {
    // 👋 Someone new joins a game that has started: a seat at the end of the table, playing from the next question.
    if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
    if (S.players.length >= MAX_PLAYERS) return { error: `This game is full (${MAX_PLAYERS} players).` };
    k = E.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
    if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
    const now = S.phase === 'pick';
    setTimeout(() => toast(`👋 ${name} joined! ${now ? 'They’re in from this question.' : 'They’ll play from the next question.'}`), 0);
    return { seat: k };
  }
  if (S.players[k].out && S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
  if (S.players[k].out) setTimeout(() => toast(`👋 ${name} is back in the game.`), 0);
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
  if (!S) {
    const err = lobbyMsg(seat, msg);
    if (err) NET.net.sendConn(conn, { t: 'error', error: err });
    return;
  }
  const err = handle(seat, msg);
  if (err) NET.net.sendConn(conn, { t: 'error', error: err });
}
// In the lobby, anyone can send in questions for this game; you can take back your own, and the host any.
function lobbyMsg(seat, msg) {
  const who = NET.lobby?.[seat]; if (!who) return null;
  if (msg.t === 'addQ') {
    const text = E.clean(msg.text, E.MAX_Q);
    if (text.length < 3) return 'Type a question first.';
    if (NET.sent.length >= MAX_SENT) return 'That’s lots of questions! Take some out first.';
    if (NET.sent.some((x) => E.same(x.text, text))) return 'Someone already sent that one.';
    NET.sent.push({ id: Math.random().toString(36).slice(2, 9), text, token: who.token, name: who.name });
    pump(); return null;
  }
  if (msg.t === 'delQ') {
    const i = NET.sent.findIndex((x) => x.id === msg.id);
    if (i < 0) return null;
    if (seat !== HS() && NET.sent[i].token !== who.token) return 'You can only take out your own questions.';
    NET.sent.splice(i, 1); pump(); return null;
  }
  return null;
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

// The host takes someone out: the game stops waiting for them. They can come back with the code,
// or the host can let them back in from 👥.
function kick(k) {
  if (!isHost() || k <= 0) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const L = NET.lobby; if (!L[k]) return;
    NET.net.kick(k, bye('room'));
    L.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('game'));
  Object.assign(p, { out: true, peerId: null, away: false, cam: false, mic: false });
  toast(`${p.name} is out of the game.`);
  pump();
}
function letBack(k) {
  if (!isHost() || !S || !S.players[k]?.out || S.phase === 'over') return;
  S.players[k].out = false;
  S.players[k].away = !S.players[k].peerId;
  toast(`${S.players[k].name} is back in. They can join with the code.`);
  pump();
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < MIN_PEOPLE) { toast(`This game needs at least ${MIN_PEOPLE} people.`); return; }
  const sent = NET.sent.map((x) => ({ text: x.text, by: Math.max(0, L.findIndex((p) => p.token === x.token)), name: x.name }));
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name })), cfg: c, sent }); } catch (e) { toast(e.message); return; }
  // A question sent by someone who has since left: keep it, without a name.
  S.sent.forEach((x, i) => { if (!L.some((p) => p.token === NET.sent[i]?.token)) x.by = null; });
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code };
  E.startTurn(S, Date.now());
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null;
  pump();
}
// Play again: back to the lobby with the same people. Questions sent in were for that game only.
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  NET.sent = [];
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens; nobody else's answer while writing; no names on answers while voting.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'write') {
    v.answeredList = Object.keys(S.answers).map(Number);
    v.answers = S.answers[seat] != null ? { [seat]: S.answers[seat] } : {};
  } else if (v.phase === 'vote') {
    v.cards = S.shown.map((k) => ({ text: S.answers[k] }));
    v.myCard = S.shown.indexOf(seat);
    v.myVote = S.votes[seat] != null ? S.shown.indexOf(S.votes[seat]) : -1;
    v.votedList = Object.keys(S.votes).map(Number);
    v.answeredList = S.shown.slice().sort((a, b) => a - b);
    v.canVote = E.canVote(S, seat);
    v.answers = S.answers[seat] != null ? { [seat]: S.answers[seat] } : {};
    delete v.shown; delete v.votes;
  }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyList = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: the view of someone with no answer of their own (nobody's answer while writing, no names
// on answers while voting, everything once the results are shown). They can't vote.
function watchView() {
  const now = Date.now();
  if (S) {
    const v = viewFor(-1);
    if (v.phase === 'write' || v.phase === 'vote') v.answers = {};
    if (v.phase === 'vote') { v.canVote = false; v.myCard = -1; v.myVote = -1; }
    return { t: 'state', seat: -1, S: v, code: NET.code, now };
  }
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyList(), cfg: NET.cfg, code: NET.code, sent: NET.sent.map((x) => ({ id: x.id, text: x.text, name: x.name, mine: false })) };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = lobbyList();
    NET.net.broadcast((seat) => ({
      t: 'lobby', seat, lobby: l, cfg: NET.cfg, code: NET.code,
      sent: NET.sent.map((x) => ({ id: x.id, text: x.text, name: x.name, mine: x.token === NET.lobby[seat]?.token })),
    }));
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
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S; if (S.pause?.saved) setTimeout(closePaused, 1200);
      if (msg.now) NET.skew = Date.now() - msg.now;
      render(); sounds(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; NET.sent = msg.sent || []; S = null; render(); break;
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
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, sent: [], lost: false, skew: 0, watch: null, watching: quiet ? NET.watching : false });
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; draft = ''; draftKey = ''; ui = 'menu';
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
  if (S) return S.players.map((p, k) => ({ k, peerId: !p.away && !p.out ? p.peerId : null, cam: p.cam, mic: p.mic }));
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
  $('peopleBtn').style.display = isHost() && (S || NET.lobby) ? '' : 'none';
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

/* ───────── stats (accounts in Supabase) ───────── */
// Each signed-in player's own device reports the finished game (the first report counts; the rest are ignored).
let lastReport = '';
function playerTotals(g, k) {
  let votes = 0, answers = 0, best = 0, penalties = 0;
  for (const t of g.history) {
    votes += t.got[k]; penalties += t.pen[k].length;
    const a = t.answers.find((x) => x.seat === k);
    if (a) {
      answers++;
      const top = Math.max(...t.answers.map((x) => x.voters.length));
      if (top > 0 && a.voters.length === top) best++;
    }
  }
  return { votes, answers, best, penalties };
}
function maybeReport() {
  if (watching() || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].out || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, questions: S.history.length, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ p, k })).filter(({ p }) => !p.out)
      .map(({ p, k }) => ({ userId: p.userId || null, name: p.name, score: S.scores[k], ...playerTotals(S, k) })),
  };
  if (g.players.length < 2 || !g.questions) return;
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run family-game/supabase/family_game.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; stageKey = ''; render();
  try { await rpc('family_game_report_game', { g }); lastReport = 'sent'; }
  catch (e) {
    const msg = statsError(e);
    if (!permanent(msg)) {
      const pend = (loadJSON(PENDING_KEY) || []).filter((x) => x.id !== g.id);
      try { localStorage.setItem(PENDING_KEY, JSON.stringify([...pend, g].slice(-20))); } catch (x) { /* */ }
    }
    lastReport = 'later';
  }
  stageKey = ''; render();
}
async function flushPending() {
  if (!account.user || !sb) return;
  const pend = loadJSON(PENDING_KEY) || [];
  if (!pend.length) return;
  const keep = [];
  for (const g of pend) {
    if (!g.players.some((p) => p.userId === account.user.id)) { keep.push(g); continue; }
    try { await rpc('family_game_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (watching()) return '';
  if (!account.user) return account.enabled ? '<p class="soft center" style="font-size:14px">🔑 Sign in from the start screen to keep stats for your games.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft center" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft center" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft center" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('family_game_stats', { p: userId }) : null, rpc('family_game_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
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
        <div class="stat"><b>${s.votes}</b><span>👍 votes for your answers</span></div>
        <div class="stat"><b>${s.best}</b><span>👑 best answer of the round</span></div>
        <div class="stat"><b>${s.votesPerAnswer ?? '—'}</b><span>⭐ votes per answer</span></div>
        <div class="stat"><b>${s.bestScore ?? '—'}</b><span>🚀 best score</span></div>
        <div class="stat"><b>${s.penalties}</b><span>😬 points lost</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>👍 Votes</th><th>👑 Best</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${p.votes}</td><td>${p.best}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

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
  const key = S ? `${S.turn}.${S.phase}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key; lastTick = -1;
  if (first || !S) return;
  if (S.phase === 'pick' && S.picker === mySeat()) beep([523, 659], 0.25);
  else if (S.phase === 'write') beep([523, 784], 0.3);
  else if (S.phase === 'vote') beep([392, 330], 0.3);
  else if (S.phase === 'reveal' || S.phase === 'over') beep([523, 659, 784]);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('family-game', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.wasPaused });
  syncDraft();
  const g = G();
  renderTop(g);
  renderBar(g);
  renderPlayers(g);
  renderStage(g);
  renderModal(g);
  renderMedia();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

const qNum = (g) => `Question ${g.turn + 1} of ${g.total}`;
function renderTop(g) {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (g) {
    const me = mySeat();
    if (g.phase === 'pick') t = g.picker === me ? '🎯 Your turn to pick a question!' : `🎯 ${esc(g.players[g.picker].name)} is picking a question…`;
    else if (g.phase === 'write') t = me == null ? '✍️ Everyone is writing…' : g.answers[me] != null && !editing ? '✅ Sent! Waiting for the others…' : '✍️ Write your answer!';
    else if (g.phase === 'vote') t = me == null ? '🗳️ Everyone is voting…' : '🗳️ Vote for the best answer!';
    else if (g.phase === 'reveal') t = `⭐ ${qNum(g)}: the results`;
    else t = `🏆 ${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== me ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// The question and the clock.
function renderBar(g) {
  if (!g || g.phase === 'over') { $('bar').innerHTML = ''; barKey = ''; return; }
  const key = `${g.id}.${g.turn}.${g.phase}`;
  if (key !== barKey) {
    barKey = key;
    const q = g.phase === 'pick' ? `<div class="qcard pickwait">🎯 ${g.picker === mySeat() ? 'Pick a question for everyone!' : `${esc(g.players[g.picker].name)} is picking…`}</div>`
      : `<div class="qcard"><div class="qtop">${qNum(g)} · ${whoPicked(g, g.q, g.picker)}</div><div class="qtext">${qHTML(g.q.text)}</div></div>`;
    $('bar').innerHTML = g.phase === 'reveal' ? q : `${q}<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${phaseLabel(g)}</small></div><div class="tbar"><i id="tbar"></i></div></div>`;
  }
  updateClock();
}
let barKey = '';
const phaseLabel = (g) => ({ pick: '🎯 Picking', write: '✍️ Writing', vote: '🗳️ Voting', reveal: '⭐ Results' }[g.phase] || '') + (g.endsAt ? '' : ' · no time limit');
function whoPicked(g, q, picker, plain) {
  const nm = (k) => (plain ? g.players[k]?.name : esc(nameOf(g, k))) || 'someone';
  const by = q.from === 'auto' ? 'picked by the game ⏰' : `picked by ${nm(picker)}`;
  if (q.from === 'sent' || (q.from === 'auto' && q.by != null)) return `${by} · ✏️ sent in by ${q.by != null ? nm(q.by) : 'someone'}`;
  if (q.from === 'own') return `${by} · ✏️ their own question`;
  return by;
}
// Every quarter second: the clock, and ticks near the end.
function updateClock() {
  const el = $('tleft'); if (!el || !S) return;
  const g = S;
  if (!timed()) { el.textContent = S.endsAt || g.phase === 'reveal' ? '⏰' : '∞'; $('tbar').style.width = '0%'; $('clock').classList.remove('hurry'); return; }
  const left = timeLeft(), total = phaseTime(g);
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000);
  if (sec !== lastTick) {
    const mustAct = mySeat() != null && !E.sitting(g, mySeat()) && ((g.phase === 'write' && G().answers[mySeat()] == null) || (g.phase === 'vote' && G().canVote && G().myVote < 0) || (g.phase === 'pick' && g.picker === mySeat()));
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && mustAct) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { if (mustAct) beep([220, 196], 0.35, 0.1, 0.2); if (g.phase === 'write') timeUp(); }
    lastTick = sec;
  }
}

function renderPlayers(g) {
  if (!g) { $('players').innerHTML = ''; return; }
  wantAvatars(g.players.map((p) => p.userId));
  const me = mySeat();
  $('players').innerHTML = g.players.map((p, k) => {
    let st = '';
    if (p.out) st = 'out';
    else if (p.away) st = '💤';
    else if (E.sitting(g, k)) st = '⏳';
    else if (g.phase === 'pick') st = k === g.picker ? '🎯' : '';
    else if (g.phase === 'write') st = (g.answeredList || []).includes(k) ? '✅' : '✏️';
    else if (g.phase === 'vote') st = !(g.answeredList || []).includes(k) && !(g.votedList || []).includes(k) ? '' : (g.votedList || []).includes(k) ? '✅' : '🗳️';
    else if (g.phase === 'reveal') { const pts = g.last.pts[k]; st = `${pts > 0 ? '+' : ''}${pts}`; }
    return `<div class="pl ${k === me ? 'me' : ''} ${g.phase === 'pick' && k === g.picker ? 'picker turn' : ''} ${p.out ? 'out' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${g.scores[k]}</span></div>`;
  }).join('');
}

// The middle of the screen: picking, writing, voting, results. Only redrawn when something in it changes,
// so typing isn't interrupted.
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; return; }
  const me = mySeat();
  let key = `${g.id}.${g.turn}.${g.phase}`, h = '';
  if (g.phase === 'pick') {
    const mine = g.picker === me;
    key += `|${mine}|${g.offer.join(',')}|${g.sent.map((x) => +x.used).join('')}|${form.showOwn}`;
    if (key === stageKey) return;
    if (!mine) h = `<div class="wait">⏳ <b>${esc(g.players[g.picker].name)}</b> is choosing the question.<br><span class="soft">Get your thinking cap on! 🧢</span></div>`;
    else {
      const sentFree = g.sent.map((x, i) => ({ ...x, i })).filter((x) => !x.used);
      h = '<div class="picks">';
      if (sentFree.length) h += `<h3>✏️ Sent in by the family</h3>${sentFree.map((x) => `<button class="qpick sent" data-a="pick" data-v="sent|${x.i}">${qHTML(x.text)}<small>${x.by != null ? `from ${esc(nameOf(g, x.by))}` : ''}</small></button>`).join('')}`;
      h += `<h3>💡 The game’s questions</h3>${g.offer.map((i) => `<button class="qpick" data-a="pick" data-v="bank|${i}">${qHTML(E.BANK[i])}</button>`).join('')}`;
      h += '<div class="row"><button class="btn gray" data-a="more">🔀 Show others</button><button class="btn" data-a="showOwn">✏️ Write my own</button></div>';
      if (form.showOwn) h += `<div class="prow" style="margin-top:12px"><input data-f="own" value="${esc(form.own)}" maxlength="${E.MAX_Q}" placeholder="The best thing about ___ is…" autocomplete="off" enterkeyhint="go"><button class="btn go" data-a="pickOwn">✅ Use it</button></div>`;
      h += '</div>';
    }
    if (isHost() && !mine) h += hostTools(g, '⏭️ Pick one for them');
  } else if (g.phase === 'write') {
    const sent = g.answers[me], live = editing || sent == null;
    key += `|${sent ?? ''}|${live}`;
    if (key === stageKey) return;
    if (me != null && E.sitting(g, me)) h = `<div class="wait">👋 Welcome to the game!<br><span class="soft">Everyone is writing an answer to this question. You’ll play from the <b>next</b> one.</span></div>`;
    else if (me == null) h = `<div class="wait">✍️ Everyone is writing…${watching() ? '<br><span class="soft">👀 You’ll see the answers when it’s time to vote.</span>' : ''}</div>`;
    else if (live) {
      h = `<div class="write"><textarea id="ansBox" maxlength="${E.MAX_A}" rows="3" placeholder="Type your answer…" autocomplete="off" enterkeyhint="send">${esc(draft)}</textarea>
        <div class="row">${sent != null ? '<button class="btn gray" data-a="cancelEdit">↩️ Keep my first one</button>' : ''}<button class="btn go big2" data-a="sendAns">✅ Send</button></div>
        <p class="soft">Be funny, be clever, be you! Everyone votes on the best one. No answer = −1 point.</p></div>`;
    } else {
      h = `<div class="write"><div class="mycard">“${esc(sent)}”</div><p>✅ Sent! You can change it until time’s up.</p>
        <div class="row"><button class="btn gray" data-a="edit">✏️ Change it</button></div></div>`;
    }
    if (isHost()) h += hostTools(g, '⏭️ Stop writing now');
  } else if (g.phase === 'vote') {
    key += `|${g.myVote}`;
    if (key === stageKey) return;
    const sitOut = me != null && E.sitting(g, me);
    h = `<p class="lead">${sitOut ? '👀 Read the answers! You’ll play from the next question.' : g.canVote ? (g.myVote < 0 ? '👆 Tap the answer you like best! (Not voting = −1 point.)' : '✅ Voted! You can change your vote until time’s up.') : '👀 Read the answers!'}</p><div class="cards">`;
    h += g.cards.map((c, i) => {
      if (i === g.myCard) return `<div class="acard yours">${esc(c.text)}<small>✋ Yours</small></div>`;
      return `<button class="acard ${g.myVote === i ? 'on' : ''}" data-a="vote" data-v="${i}" ${me != null && !sitOut ? '' : 'disabled'}>${esc(c.text)}${g.myVote === i ? '<small>⭐ Your vote</small>' : ''}</button>`;
    }).join('');
    h += '</div>';
    if (isHost()) h += hostTools(g, '⏭️ Stop voting now');
  } else if (g.phase === 'reveal') {
    if (key === stageKey) return;
    h = revealHTML(g);
  } else {
    h = overHTML(g);
    key += `|${ui}|${lastReport}|${h}`;   // the 🔁 Play again box changes as people tap I'm in
    if (key === stageKey) return;
  }
  stageKey = key;
  box.innerHTML = h;
  if (g.phase === 'write' && $('ansBox') && (editing || draft === '')) setTimeout(() => { const b = $('ansBox'); if (b && document.activeElement !== b && !$('overlay').classList.contains('show')) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 50);
}

// The host's buttons while everyone waits: go on now, more time, and the players panel.
function hostTools(g, skipLabel) {
  return `<div class="row"><button class="btn gray small" data-a="skip">${skipLabel}</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}
function penTxt(p) { return p.map((x) => (x === 'noAnswer' ? 'no answer' : 'didn’t vote')).join(', '); }
function revealHTML(g) {
  const L = g.last;
  const order = L.answers.slice().sort((a, b) => b.voters.length - a.voters.length);
  const top = order.length ? order[0].voters.length : 0;
  let h = '<div class="cards reveal">';
  h += order.map((a) => `<div class="acard shown ${top > 0 && a.voters.length === top ? 'best' : ''}">
      <div class="atext">${top > 0 && a.voters.length === top ? '👑 ' : ''}${esc(a.text)}</div>
      <div class="aby"><span class="av">${pAvatar(g.players[a.seat])}</span><b>${esc(nameOf(g, a.seat))}</b><span class="pts">+${a.voters.length}</span></div>
      <div class="voters">${a.voters.length ? `👍 ${a.voters.map((v) => esc(nameOf(g, v))).join(', ')}` : '<span class="soft">No votes</span>'}</div></div>`).join('');
  h += '</div>';
  if (!order.length) h += '<p class="lead">Nobody wrote an answer! 😮</p>';
  const pens = g.players.map((p, k) => k).filter((k) => L.pen[k].length);
  if (pens.length) h += `<div class="pens">${pens.map((k) => `<span>😬 <b>${esc(nameOf(g, k))}</b> −${L.pen[k].length} (${penTxt(L.pen[k])})</span>`).join('')}</div>`;
  h += standingsHTML(g, false);
  const last = g.turn + 1 >= g.total;
  h += isHost() ? `<div class="row"><button class="btn go big2" data-a="next">${last ? '🏆 See who won' : '▶️ Next question'}</button></div>`
    : `<p class="soft">⏳ Waiting for the host${last ? ' to show who won' : ' to go on'}…</p>`;
  return h;
}
function standingsHTML(g, final) {
  const pl = E.places(g), order = g.players.map((_, k) => k).sort((a, b) => g.scores[b] - g.scores[a]);
  const L = g.last;
  return `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3><div class="ranks">` + order.map((k) => `<div class="rank ${final && pl[k] === 1 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(g.players[k])}</span> ${esc(nameOf(g, k))}${!final && L ? ` <small>${L.pts[k] > 0 ? '+' : ''}${L.pts[k]} this time</small>` : ''}</span><b>${g.scores[k]}</b></div>`).join('') + '</div>';
}
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
function overHTML(g) {
  let h = `<div class="trophy">🏆</div><h2 class="center">${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== mySeat() ? 's' : ''}!</h2>`;
  h += standingsHTML(g, true);
  h += reportNote();
  h += '<div class="row"><button class="btn gold big2" data-a="report">📄 See the report</button><button class="btn" data-a="pdf">🖨️ Save as PDF</button></div>';
  if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
  h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  return h;
}

/* ───────── the report (on screen, and printed or saved as a PDF) ───────── */
function reportHTML(g) {
  const P = (k) => esc(g.players[k]?.name || '?');
  const when = new Date(g.endedAt || Date.now()).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
  const pl = E.places(g), order = g.players.map((_, k) => k).sort((a, b) => g.scores[b] - g.scores[a]);
  const votesGot = g.players.map((_, k) => g.history.reduce((s, h) => s + h.got[k], 0));
  const pens = g.players.map((_, k) => g.history.reduce((s, h) => s + h.pen[k].length, 0));
  let h = `<div class="rep"><h1>👨‍👩‍👧‍👦 The Family Game</h1>
    <p class="rmeta">${esc(when)} · ${g.players.length} players · ${g.history.length} question${g.history.length === 1 ? '' : 's'}${g.online?.code ? ` · room ${esc(g.online.code)}` : ''}</p>
    <p class="rwin">🏆 Winner${g.winners.length > 1 ? 's' : ''}: <b>${g.winners.map(P).join(' & ')}</b></p>
    <table class="rt"><thead><tr><th>Place</th><th>Player</th><th>Score</th><th>Votes won</th><th>Penalties</th></tr></thead><tbody>
    ${order.map((k) => `<tr><td>${placeTxt(pl[k])}</td><td>${P(k)}</td><td><b>${g.scores[k]}</b></td><td>${votesGot[k]}</td><td>${pens[k] ? `−${pens[k]}` : '0'}</td></tr>`).join('')}</tbody></table>`;
  g.history.forEach((t, i) => {
    h += `<div class="rq"><h2>Question ${i + 1}</h2><p class="rqt">${qHTML(t.q.text)}</p><p class="rmeta">${esc(whoPicked(g, t.q, t.picker, true))}</p>
      <table class="rt"><thead><tr><th>Player</th><th>Answer</th><th>Votes from</th><th>Voted for</th><th>Points</th></tr></thead><tbody>`;
    g.players.forEach((p, k) => {
      const a = t.answers.find((x) => x.seat === k);
      const vf = t.votes[k] != null ? P(t.votes[k]) : '—';
      const pts = `${t.pts[k] > 0 ? '+' : ''}${t.pts[k]}${t.pen[k].length ? ` <small>(${penTxt(t.pen[k])})</small>` : ''}`;
      const awayNote = t.away?.includes(k) && !a ? '<i>(not playing)</i>' : '<i>(no answer)</i>';
      h += `<tr${a && t.answers.length && a.voters.length === Math.max(...t.answers.map((x) => x.voters.length)) && a.voters.length ? ' class="rbest"' : ''}><td>${P(k)}</td><td>${a ? `“${esc(a.text)}”` : awayNote}</td><td>${a ? (a.voters.length ? a.voters.map(P).join(', ') : '—') : ''}</td><td>${vf}</td><td>${pts}</td></tr>`;
    });
    h += '</tbody></table></div>';
  });
  if (!g.history.length) h += '<p>No questions were finished.</p>';
  h += '<p class="rmeta">Scoring: +1 for each vote your answer got · −1 for no answer · −1 for not voting.</p></div>';
  return h;
}
function printReport() {
  const g = G(); if (!g || !g.history) return;
  $('print').innerHTML = reportHTML(g);
  const old = document.title;
  document.title = `Family Game ${new Date(g.endedAt || Date.now()).toISOString().slice(0, 10)}`;
  setTimeout(() => { try { window.print(); } catch (e) { toast('Printing isn’t available here.'); } document.title = old; }, 50);
}

/* ───────── overlay screens ───────── */
function renderModal(g) {
  let h = '', wide = false;
  const PS = PV(), hold = isHost() ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'report' && g) { h = `${reportHTML(g)}<div class="row sticky"><button class="btn" data-a="pdf">🖨️ Save as PDF</button><button class="btn gray" data-a="close">↩️ Back</button></div>`; wide = true; }
  else if (ui === 'people' && isHost() && (S || NET.lobby)) h = peopleHTML();
  else if (ui === 'kick' && isHost()) h = kickHTML();
  else if (ui === 'confirmLeave') h = `${GAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (!S && NET.lobby) h = lobbyHTML();
  const m = $('modal');
  const scr = `${ui || ''}${!S && NET.lobby ? 'lobby' : ''}`;
  const keepScroll = m.dataset.screen === scr ? m.scrollTop : 0;
  // Don't redraw a screen with a text box someone is typing in.
  const focused = document.activeElement;
  if (focused && m.contains(focused) && focused.dataset.f && m.dataset.screen === scr) {
    const f = focused.dataset.f;
    m.innerHTML = h;
    const field = m.querySelector(`[data-f="${f}"]`);
    if (field) { field.focus(); try { field.setSelectionRange(field.value.length, field.value.length); } catch (e) { /* */ } }
  } else m.innerHTML = h;
  m.dataset.screen = scr;
  m.scrollTop = keepScroll;
  m.classList.toggle('wide', wide);
  $('overlay').classList.toggle('show', !!h);
}

// 👥 The host's players panel: take someone out (the game stops waiting for them), or let them back in.
function peopleHTML() {
  const list = S ? S.players : NET.lobby;
  const status = (p) => (p.out ? '🚫 taken out' : p.away ? '💤 not connected' : '🟢 here');
  const rows = list.map((p, k) => `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${S ? pAvatar(p) : avatarHTML(p.userId, '🙂')}</span>
    <span class="nm2">${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${S ? status(p) : ''}</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b></p>
    <p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them. They lose no points while they’re out, and they can come back with the code.</p>
    ${rows}<div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">👨‍👩‍👧‍👦 The Family Game</h2><p class="soft">Answer funny questions. Vote for the best. Laugh a lot!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>${MIN_PEOPLE} to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="stats">📊 Stats</button><button class="btn gray" data-a="help">❓ How to play</button><a class="btn gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>
    <button class="big learn" data-a="practice" style="margin-top:12px">🎓 Learn to play<small>A practice round with pretend players</small></button>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game. You can also just type a name.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;
const secs = (s) => (!s ? 'no limit' : s < 60 ? `${s} sec` : s % 60 ? `${Math.floor(s / 60)}½ min` : `${s / 60} min`);

// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  pickTime: 'How long the picker has to choose the question for everyone. When time runs out, a question is picked for them. “No limit” means the game waits.',
  writeTime: 'How long everyone has to write an answer. When time runs out, whatever you typed is sent. No answer at all costs you 1 point. “No limit” means the host goes on when ready.',
  voteTime: 'How long everyone has to vote for the best answer. If you sent an answer but don’t vote in time, you lose 1 point. “No limit” means the host goes on when ready.',
  laps: 'How many times everyone gets a turn to pick the question. More times around means more questions and a longer game.',
};
// The host's choices in the lobby (everyone else sees them).
function settingsHTML(c, edit, people) {
  const qs = people * c.laps;
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🎯 Time to pick a question', value: secs(c.pickTime), text: CFG_HELP.pickTime },
      { label: '✍️ Time to write', value: secs(c.writeTime), text: CFG_HELP.writeTime },
      { label: '🗳️ Time to vote', value: secs(c.voteTime), text: CFG_HELP.voteTime },
      { label: '🔁 Times around', value: `${c.laps} (${qs} questions)`, text: CFG_HELP.laps },
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('🎯 Time to pick a question', CFG_HELP.pickTime)}</span>${seg([30, 45, 60, 90, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.pickTime, 'cfgPick')}</div>
    <div class="step"><span>${tip('✍️ Time to write', CFG_HELP.writeTime)}</span>${seg([60, 90, 120, 180, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.writeTime, 'cfgWrite')}</div>
    <div class="step"><span>${tip('🗳️ Time to vote', CFG_HELP.voteTime)}</span>${seg([30, 45, 60, 90, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.voteTime, 'cfgVote')}</div>
    <p class="soft" style="font-size:14px">During the game you can always ⏭️ go on without waiting, ➕ add time, or take someone out from 👥.</p>
    <div class="step"><span>${tip('🔁 Times around', CFG_HELP.laps)}</span>${seg([[1, '1'], [2, '2'], [3, '3']], c.laps, 'cfgLaps')}<span class="soft">= ${qs} questions</span></div>
  </div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// One question per person each time around. A question: picking it (about 20 s), writing (about 70% of the time,
// up to 1.5 min), voting (reading everyone's answers, less with a short vote time) and the results (about 25 s until the host taps).
function lengthGuess(c, players) {
  const n = Math.max(2, players), laps = c.laps || 1;
  const pickSec = c.pickTime ? Math.min(20, c.pickTime * 0.7) : 20;
  const writeSec = c.writeTime ? Math.min(90, c.writeTime * 0.7) : 75;
  const voteSec = c.voteTime ? Math.min(10 + 3 * n, c.voteTime * 0.7) : 10 + 3 * n;
  const turnMin = (pickSec + writeSec + voteSec + 2.4 + 25) / 60;
  const turns = n * laps;
  return {
    minutes: turns * turnMin, players: n,
    key: `laps=${laps}|pick=${c.pickTime || 0}|write=${c.writeTime || 0}|vote=${c.voteTime || 0}`,
    how: `${turns} questions (one for each player${laps > 1 ? ` each time around, ${laps} times` : ''}) of about ${Math.max(1, Math.round(turnMin * 2) / 2)} min each with ${n} players.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`).join('');
  const sent = NET.sent.map((x) => {
    const mine = host ? x.token === myToken : x.mine;
    return `<div class="sentq"><span>${qHTML(x.text)} <small class="soft">— ${esc(mine ? 'you' : x.name)}</small></span>${mine || host ? `<button data-a="delQ" data-v="${esc(x.id)}" aria-label="Take it out">❌</button>` : ''}</div>`;
  }).join('');
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    <div class="settings">${watching() ? '<h3 style="margin-top:4px">💡 Questions sent in</h3>' : `<h3 style="margin-top:4px">💡 Send in your own questions</h3>
      <p class="soft" style="font-size:15px">They’re mixed in with the game’s questions, just for this game. When it’s your turn, you pick one!</p>
      <div class="prow"><input data-f="newQ" value="${esc(form.newQ)}" maxlength="${E.MAX_Q}" placeholder="The best thing about Grandpa is ___." autocomplete="off" enterkeyhint="send"><button class="btn go" data-a="addQ">➕ Add</button></div>`}
      <div class="sentlist">${sent || '<p class="soft" style="font-size:15px">None yet.</p>'}</div></div>
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('family-game', lengthGuess(c, Math.max(MIN_PEOPLE, L.length)))}
    ${settingsHTML(c, host, L.length)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= MIN_PEOPLE ? '' : 'disabled'}>▶️ Start!</button></div>${needMore(L.length)}` : `${needMore(L.length)}<p class="soft">⏳ Waiting for the host to start…</p>`}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

// Why Start is grey: how many more people the room needs, and why.
function needMore(n) {
  if (n >= MIN_PEOPLE) return '';
  const more = MIN_PEOPLE - n;
  return `<p class="soft">⏳ Waiting for ${more} more ${more === 1 ? 'person' : 'people'}. This game needs at least ${MIN_PEOPLE}. With 2, each vote can only go to the other answer, so it’s always a tie.</p>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🎯 Take turns <b>picking a question</b> for everyone. Pick one of the game’s, one the family sent in, or write your own.</p>
  <div class="ex">“The thing the world needs most this holiday season is <span class="blank"></span>.”</div>
  <p>✍️ Everyone <b>writes an answer</b> before the time runs out. Be funny! Be clever!</p>
  <p>🗳️ Then everyone sees all the answers (no names!) and <b>votes for the best one</b>. You can’t vote for your own.</p>
  <h3>⭐ Points</h3>
  <p>👍 <b>+1</b> for every vote your answer gets.</p>
  <p>😬 <b>−1</b> if you don’t send an answer.</p>
  <p>😬 <b>−1</b> if you send an answer but don’t vote.</p>
  <h3>🏆 The end</h3>
  <p>When everyone has picked (once, twice or three times: the host chooses), the most points wins!</p>
  <h3>👋 Joining late</h3>
  <p>Someone can join a game that has already started with the room code. They start with 0 points, play from the next question, and get their turn to pick too.</p>
  <h3>🧑‍✈️ For the host</h3>
  <p>Pick time limits (or no limit) in the lobby. During the game you can always ⏭️ go on without waiting, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <p>📄 At the end, see the <b>report</b> with every question, every answer and who voted for what. Save it as a PDF to keep.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'pick': { const [kind, i] = v.split('|'); send({ t: 'pick', c: { kind, i: +i } }); return; }
    case 'more': send({ t: 'more' }); return;
    case 'showOwn': form.showOwn = !form.showOwn; render(); setTimeout(() => document.querySelector('[data-f="own"]')?.focus(), 30); return;
    case 'pickOwn': {
      const t = E.clean(form.own, E.MAX_Q);
      if (t.length < 3) { toast('Type a question first! ✏️'); return; }
      send({ t: 'pick', c: { kind: 'own', text: t } }); form.own = ''; form.showOwn = false; return;
    }
    case 'sendAns': sendAnswer(); return;
    case 'edit': editing = true; draft = G()?.answers?.[mySeat()] || draft; render(); return;
    case 'cancelEdit': editing = false; draft = G()?.answers?.[mySeat()] || ''; render(); return;
    case 'vote': send({ t: 'vote', card: n }); return;
    case 'skip': send({ t: 'skip' }); return;
    case 'addTime': send({ t: 'addTime' }); return;
    case 'people': if (isHost()) { uiBack = null; ui = 'people'; render(); } return;
    case 'askKick': kickSeat = n; uiBack = ui; ui = 'kick'; render(); return;
    case 'kickNo': ui = uiBack === 'people' ? 'people' : null; uiBack = null; render(); return;
    case 'kick': kick(kickSeat); ui = S ? 'people' : null; uiBack = null; render(); return;
    case 'letBack': letBack(n); render(); return;
    case 'next': send({ t: 'next' }); return;
    case 'report': uiBack = ui; ui = 'report'; render(); return;
    case 'pdf': printReport(); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'back': ui = uiBack || ((S || NET.lobby) ? null : 'menu'); uiBack = null; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close':
      ui = uiBack && !['help', 'report', 'people', 'kick'].includes(uiBack) ? uiBack : null; uiBack = null;
      if (ui === 'menu' && (S || NET.lobby)) ui = null;
      render(); return;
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
        if (navigator.share) await navigator.share({ title: 'The Family Game', text: `Join my Family Game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'addQ': {
      const t = E.clean(form.newQ, E.MAX_Q);
      if (t.length < 3) { toast('Type a question first, like “The best thing about Grandpa is ___.”'); return; }
      form.newQ = '';
      if (isHost()) { const err = lobbyMsg(0, { t: 'addQ', text: t }); if (err) { toast(err); form.newQ = t; } } else NET.net?.send({ t: 'addQ', text: t });
      render(); setTimeout(() => document.querySelector('[data-f="newQ"]')?.focus(), 30);
      return;
    }
    case 'delQ': if (isHost()) { const err = lobbyMsg(0, { t: 'delQ', id: v }); if (err) toast(err); } else NET.net?.send({ t: 'delQ', id: v }); return;
    case 'cfgPick': case 'cfgWrite': case 'cfgVote': case 'cfgLaps': {
      if (!isHost()) return;
      const c = NET.cfg;
      c[{ cfgPick: 'pickTime', cfgWrite: 'writeTime', cfgVote: 'voteTime', cfgLaps: 'laps' }[a]] = n;
      saveCfg(c); pump(); return;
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
  const t = e.target;
  if (t.id === 'ansBox') { draft = t.value.slice(0, E.MAX_A); if (practice) coach.show(practiceTip()); return; }
  const f = t.dataset.f;
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'ansBox') { e.preventDefault(); sendAnswer(); return; }
  const f = t.dataset?.f;
  if (f === 'newQ') act('addQ');
  else if (f === 'own') act('pickOwn');
});
$('helpBtn').onclick = () => act('help');
$('peopleBtn').onclick = () => act('people');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  NET.msg = '';
  if (online()) { ui = 'confirmLeave'; render(); return; }
  ui = 'menu'; render();
};
onAvatars(() => { stageKey = ''; render(); });
addEventListener('resize', () => { render(); });
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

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
} else render();
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__fg = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), playerTotals, get practice() { return practice; } };
