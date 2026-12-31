// Two Truths and a Lie: screens, controls, online play and stats. The rules live in engine.js (window.TwoTruthsEngine).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS (like Mind Match).
// Sign-in, avatars and camera/mic use Pinochle's shared code, so one account works in every game.
//
// Nobody gets stuck: the host picks time limits (writing, guessing, moving on), can skip waiting at any step,
// add time or stop the clock, and can take a player out of the game (or let them back in) from 👥.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';

import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { twoTruthsChallenges, TTC_CSS } from './duel.js';   // 📬 take-turns challenges with a friend
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no guesses, nobody's sentences until the answer).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
const NAME_TAG = gameNameTag('🤥 Two Truths & a Lie');   // shown at the top of what ☰ opens and of the waiting room
const E = window.TwoTruthsEngine;
let challenges = null;   // 📬 set up at the bottom
const ONLINE_KEY = 'twoTruths.online.v1', CFG_KEY = 'twoTruths.setup', DRAFT_KEY = 'twoTruths.draft';
const DONE_KEY = 'twoTruths.reported', PENDING_KEY = 'twoTruths.pendingReports', NAME_KEY = 'twoTruths.name', TOKEN_KEY = 'twoTruths.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 16;
const WRITE_TIMES = [[180, '3 min'], [300, '5 min'], [600, '10 min'], [0, '∞ None']];
const GUESS_TIMES = [[60, '1 min'], [90, '90 s'], [120, '2 min'], [0, '∞ None']];
const NEXT_TIMES = [[0, '👆 Host taps'], [8, '8 s'], [15, '15 s'], [30, '30 s']];
// Rounds = times around: everyone writes one set of 2 truths + 1 lie per round, all at the start.
const SET_COUNTS = [[1, '1'], [2, '2'], [3, '3'], [4, '4']];
const IDEAS = ['I have been to ', 'I once ate ', 'I can ', 'My favorite food is ', 'I have a pet ', 'I was born in ', 'I am scared of ',
  'I once met ', 'I know how to ', 'I broke my ', 'I have never ', 'When I was little, I '];
const PLACEHOLDERS = ['Like: I have a pet fish', 'Like: I have been to Paris', 'Like: I can do a cartwheel'];

let S = null;            // the whole game (host only)
let V = null;            // what this device may see: the host's view for my seat
let ui = 'menu';         // screen on top: 'menu' | 'stats' | 'help' | 'people' | 'kick' | 'confirmLeave' | null
let uiBack = 'menu';
let statsView = null;
let kickSeat = -1;
const DEFAULTS = { mode: 'classic', write: 180, guess: 60, next: 15, sets: 1 };
const cfg = Object.assign({ ...DEFAULTS }, loadJSON(CFG_KEY) || {});
// A time saved from an older version that isn't offered anymore goes back to the default.
for (const [k, opts] of [['write', WRITE_TIMES], ['guess', GUESS_TIMES], ['next', NEXT_TIMES], ['sets', SET_COUNTS]]) if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = DEFAULTS[k];
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
// My sentences while I write them (kept on the device so a reload doesn't lose them): one draft per set,
// and cur = the set I'm working on.
const blankSet = () => ({ items: ['', '', ''], lie: -1 });
let draft = loadJSON(DRAFT_KEY);
if (!draft || !Array.isArray(draft.sets)) draft = { gid: '', sets: [blankSet()], cur: 0 };
const D = () => { const i = Math.max(0, draft.cur); return draft.sets[i] || (draft.sets[i] = blankSet()); };
let lastFocus = 0;

// mode: 'offline' (not in a room), 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() { if (practice) return;
  try { if (NET.mode === 'host' && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ }
}
function saveDraft() { if (practice) return; try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (e) { /* */ } }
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
foldPlayers('two-truths');   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
  phase: () => { const G = isHost() ? S : V; return watching() ? '' : !online() ? '' : G ? (G.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''; },
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => { const G = isHost() ? S : V; return G ? G.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: false, gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host })); },
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these (host first)
    lastReport = ''; backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const c = { ...NET.cfg };
    if (V) Object.assign(c, { mode: V.chose || V.mode, sets: V.sets || c.sets });
    if (V?.timers) Object.assign(c, { write: V.timers.write || 0, guess: V.timers.guess || 0, next: V.timers.next || 0 });
    return hostGame(null, { code, cfg: c });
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
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; V = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

/* ───────── who's who ───────── */
const mySeat = () => (V && V.players[NET.seat] ? NET.seat : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : V.players[k]?.name || '?');
const pAvatar = (p) => (p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
const inGame = (k) => V.players[k] && !V.players[k].out;

/* ───────── the game loop on the host ───────── */
let autoTimer = 0, timerKey = '';
function pump() {
  checkAllBack();
  if (isHost() && S) { armTimer(); V = viewFor(NET.seat); V.until = S.deadline; }
  save(); broadcast(); syncDraft(); render(); ding(); maybeReport();
  if (!isHost() || !S || holding()) return;
  clearTimeout(autoTimer);
  // Everyone here is done: go on (after a moment, so the last tap can be seen).
  const ready = () => S && ((S.phase === 'guess') || (S.phase === 'write' && E.playMode(S))) && E.waitingFor(S, awaySeats()).length === 0;
  if (ready()) autoTimer = setTimeout(() => { if (ready()) advance(); }, 1500);
}

// A new step starts its clock (the host's choice of time for writing, guessing, or showing the answer).
function armTimer() {
  const key = S.phase === 'over' ? '' : `${S.id}:${S.phase}:${S.round}:${S.rounds.length}`;
  if (key === timerKey) return;
  timerKey = key;
  const secs = { write: S.timers.write * (S.sets || 1), guess: S.timers.guess, reveal: S.timers.next }[S.phase] || 0;
  S.deadline = secs ? Date.now() + secs * 1000 : 0;
}

// The host moves the game on: start the rounds, show the answer, or go to the next round.
function advance() {
  if (!S) return 'The game hasn’t started.';
  let err = null;
  if (S.phase === 'write') { err = E.startPlay(S); if (practice && !err) practiceRounds(); }
  else if (S.phase === 'guess') err = E.reveal(S);
  else if (S.phase === 'reveal') err = E.nextRound(S);
  if (!err) pump();
  return err;
}

// Time's up (checked twice a second on the host).
function timeUp() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  if (!S || !S.deadline || Date.now() < S.deadline || S.phase === 'over') return;
  S.deadline = 0;
  if (S.phase === 'write' && !E.playMode(S)) { toast('Time’s up, but nobody has finished writing. Waiting…'); pump(); return; }
  advance();
}

// A request from a player (or the host themselves). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  const host = seat === HS();
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'write': return E.submitSet(S, seat, Array.isArray(msg.items) ? msg.items.slice(0, 3).map(String) : [], msg.lie, msg.i == null ? null : msg.i | 0) || (pump(), null);
    case 'unwrite': return E.unsubmit(S, seat, msg.i | 0) || (pump(), null);
    case 'guess': return E.guess(S, seat, msg.i) || (pump(), null);
    case 'skip':
      if (!host) return 'Only the host can do that.';
      if (S.phase === 'write' && !E.playMode(S)) return 'Nobody has finished writing yet.';
      return advance();
    case 'more':
      if (!host) return 'Only the host can do that.';
      if (S.deadline) { S.deadline += (S.phase === 'write' ? 60 : 30) * 1000; pump(); }
      return null;
    case 'hold':
      if (!host) return 'Only the host can do that.';
      S.deadline = 0; pump(); return null;
  }
  return 'Unknown move.';
}
/* ───────── 🎓 practice round ─────────
   A short game on this device with pretend players (Leo and Ava), run by the same host code as a real room but
   with no network: you write your sentences, guess Leo's lie, then see if they spot yours. The coach
   (pinochle/js/coach.js) says what to do. Nothing is saved, counted or sent (and your real draft is kept). */
let practice = null;   // { intro, did: {}, timers: [], draftWas }
const coach = new window.JGCoach({ name: '🤥 Two Truths & a Lie', avoid: '#stage .row, #stage .stmts, #bar', onExit: () => endPractice() });
const PSETS = {
  1: { items: ['I can whistle with my fingers 😗', 'I have a pet snake named Noodle 🐍', 'I once ate 5 pancakes for breakfast 🥞'], lie: 1 },
  2: { items: ['I have been on a boat 🚤', 'I can do a cartwheel 🤸', 'I have never seen snow ❄️'], lie: 2 },
};
const PINTRO = [
  { title: '🤥 Welcome to Two Truths & a Lie!', body: '<p>Everyone secretly writes <b>2 true things</b> and <b>1 lie</b> about themselves.</p><p>Then each person’s 3 sentences are shown, and everyone else tries to spot the <b>lie</b>.</p>' },
  { title: '⭐ How to score', body: '<p>🕵️ <b>+1</b> when you find someone’s lie.</p><p>😎 <b>+1</b> for each person who <b>can’t</b> find yours.</p><p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players. First, write yours!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [], draftWas: practice?.draftWas || draft };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], mode: 'classic', sets: 1, timers: { write: 0, guess: 0, next: 0 } });
  S.hostSeat = 0;
  for (const k of [1, 2]) E.submitSet(S, k, PSETS[k].items, PSETS[k].lie, 0);
  draft = { gid: S.id, sets: [blankSet()], cur: 0 };
  ui = null;
  pump();
}
// Leo's round first, then yours (Ava's sentences sit this practice out).
function practiceRounds() {
  const by = (k) => S.rounds.find((R) => R.owner === k);
  S.rounds = [by(1), by(0)].filter(Boolean);
  S.laps = 1; S.round = 0;
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers();
  draft = practice.draftWas; practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; V = null; ui = then;
  render();
}
function later(key, ms, f) { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); }
// Leo and Ava guess a little after each round shows: Ava falls for Leo's; for yours, Leo finds it and Ava doesn't.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length || S.phase !== 'guess') return;
  const R = E.current(S), lie = R.items.findIndex((x) => x.lie), wrong = (lie + 1) % 3;
  if (R.owner === 1) later(`g${S.round}.2`, 2500, () => handle(2, { t: 'guess', i: wrong }));
  if (R.owner === 0) { later(`g${S.round}.1`, 2500, () => handle(1, { t: 'guess', i: lie })); later(`g${S.round}.2`, 4500, () => handle(2, { t: 'guess', i: wrong })); }
}
function practiceHandle(seat, msg) {
  if (seat !== 0) return undefined;
  if (msg.t === 'skip' && S.phase === 'reveal') return undefined;
  if (['skip', 'more', 'hold', 'pause'].includes(msg.t)) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (!V) return { title: '…', body: '' };
  const L = V.last;
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (V.phase === 'write') {
    if (V.players[0].hasSet) return { title: '⏳ Get ready…', body: '<p>Leo and Ava are done too. Let’s guess!</p>' };
    const d = D(), empty = [0, 1, 2].find((k) => !(d.items[k] || '').trim());
    if (empty != null) return { title: `✏️ Sentence ${empty + 1} of 3`, point: `[data-f="s${empty}"]`, avoid: '.ideas',
      body: `<p>Write 3 short things about <b>you</b>: 2 that are <b>true</b> and 1 that is <b>made up</b>.</p><p>${empty === 0 ? 'Like “I have a cat” or “I can touch my nose with my tongue”. 💡 Or tap an idea below.' : 'Keep going! Make the lie sound like it <i>could</i> be true. 😉'}</p>` };
    if (!(d.lie >= 0)) return { title: '🤥 Which one is the lie?', point: '.liebtn', body: '<p>Tap <b>🤥</b> next to the sentence that is <b>made up</b>. Only you can see this!</p>' };
    return { title: '✅ All set!', point: '[data-a="submit"]', body: '<p>Tap <b>✅ Done</b>.</p>' };
  }
  if (V.phase === 'guess') {
    const mineRound = V.cur.owner === 0;
    if (mineRound) return { title: '😐 Keep a straight face!', body: '<p>These are <b>your</b> sentences. Leo and Ava are trying to find your lie. Don’t give it away!</p>' };
    return V.guesses[0] == null
      ? { title: '🕵️ Find Leo’s lie', point: '#stage .stmts', body: '<p>Leo wrote these. Two are true and <b>one is a lie</b>.</p><p>👆 Tap the one you think is the <b>lie</b>. (🔊 reads it out loud.)</p>' }
      : { title: '⏳ Waiting for Ava', body: '<p>Good guess? Let’s see! You can still change your mind.</p>' };
  }
  if (V.phase === 'reveal') {
    const got = L.gains[0] || 0;
    return { title: got ? '🎉 You found it!' : '😮 Leo fooled you!', point: '[data-a="skip"]',
      body: `<p>${got ? 'You got <b>+1</b> for finding the lie.' : 'The lie was the snake! Leo gets <b>+1</b> for each person fooled.'}</p><p>Now it’s <b>your</b> sentences’ turn. Tap <b>▶️ Next round</b>.</p>` };
  }
  return {
    title: '🎉 That’s Two Truths & a Lie!', where: 'bottom',
    body: `<p>Leo found your lie, but Ava didn’t, so you got <b>+${L?.gains[0] || 0}</b>!</p><p>In a real game, everyone gets a turn, and the most points wins. The host can also pick 🔀 <b>Mixed Up</b>, where truths and lies from different people get mixed together.</p><p>To play for real, tap <b>🏠 Start a room</b> and share the code.</p>`,
    buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
  };
}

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
    await savePaused({ game: 'two-truths', label: '🤥 Two Truths & a Lie', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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
  const err = handle(NET.seat, msg);
  if (err) toast(err);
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
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false, seat: 0 });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    timerKey = '';
    if (resume) {
      S = E.upgrade(resume); NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; V = null; NET.cfg = { ...(takeOver?.cfg || cfg) };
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
  // Someone new: they join in (and can write if it's still writing time).
  if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
  if (E.active(S).length >= MAX_PLAYERS) return { error: `This game is full (${MAX_PLAYERS} players).` };
  const seat = E.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
  setTimeout(() => toast(`👋 ${name} joined!`), 0);
  return { seat };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
    return;
  }
  if (!S) return;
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

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  try {
    S = E.newGame({
      players: L.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false })),
      mode: c.mode, sets: c.sets || 1, timers: { write: c.write, guess: c.guess, next: c.next },
    });
  } catch (e) { toast(e.message); return; }
  S.online = { code: NET.code };
  localStorage.setItem(CFG_KEY, JSON.stringify(c));
  Object.assign(cfg, c);
  NET.lobby = null; timerKey = '';
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => !S.players[k].out && (k === HS() || !S.players[k].away)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; V = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, nobody else's sentences, only this round's sentences (without
// saying which is the lie until the answer), and only their own guess.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p, k) => {
    delete p.token;
    p.nDone = E.filled(p).length; p.hasSet = E.allWritten(p);
    if (k !== seat) delete p.sets;
  });
  const R = E.current(S);
  v.lap = R ? R.lap || 0 : 0;
  v.nRounds = S.rounds.length;
  delete v.rounds;
  v.cur = R && S.phase === 'guess' ? { owner: R.owner, items: R.items.map((x) => ({ text: x.text, author: x.author })) } : null;
  v.sitting = S.phase === 'guess' ? E.sittingOut(S) : [];
  v.guessers = S.phase === 'guess' ? E.guessers(S) : [];
  v.guessed = Object.keys(S.guesses).map(Number);
  v.guesses = seat in S.guesses ? { [seat]: S.guesses[seat] } : {};
  v.waiting = E.waitingFor(S, awaySeats());
  v.canPlay = S.phase === 'write' ? E.playMode(S) : null;
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : null;
  delete v.deadline;
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: seat -1 is nobody's, so viewFor(-1) has nobody's sentences, no guesses, and which one is
// the lie only once the answer is shown (S.last), the same as everyone else.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: NET.cfg, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: NET.cfg, code: NET.code }));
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
      if (!watching()) syncDraft();
      render(); ding(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; V = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; render(); }
      break;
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
  S = null; V = null; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Mind Match and Yaniv) ───────── */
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
  watchMedia(m);   // 👀 watchers' sound and pictures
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

/* ───────── my sentences ───────── */
// A new game starts a fresh draft; once sent, the draft follows what the host has.
function syncDraft() {
  if (!V) return;
  const n = V.sets || 1;
  if (draft.gid !== V.id) { draft = { gid: V.id, sets: [], cur: 0 }; }
  while (draft.sets.length < n) draft.sets.push(blankSet());
  const p = mySeat() != null ? V.players[mySeat()] : null;
  (p?.sets || []).forEach((x, i) => { if (x) draft.sets[i] = { items: x.items.slice(), lie: x.lie }; });
  if (draft.cur >= n) draft.cur = 0;
  saveDraft();
}
function readDraft() {
  document.querySelectorAll('[data-f^="s"]').forEach((el) => { D().items[+el.dataset.f.slice(1)] = el.value; });
  saveDraft();
}
function insertIdea(text) {
  readDraft();
  const boxes = [...document.querySelectorAll('[data-f^="s"]')];
  if (!boxes.length) return;
  let i = D().items.findIndex((x) => !x.trim());
  if (i < 0) i = lastFocus;
  const el = boxes[i];
  el.value = text; D().items[i] = text; saveDraft(); if (practice) coach.show(practiceTip());
  el.focus();
  try { el.setSelectionRange(text.length, text.length); } catch (e) { /* */ }
}

/* ───────── reading aloud (for younger readers) ───────── */
function speak(t) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch (e) { toast('This device can’t read aloud.'); }
}

/* ───────── sounds ───────── */
let lastDing = '';
function ding() {
  const key = V ? `${V.id}.${V.phase}.${V.round}` : '';
  if (!key || key === lastDing) { if (!key) lastDing = ''; return; }
  const first = !lastDing; lastDing = key;
  if (first) return;
  try {
    const ac = ding.ac || (ding.ac = new (window.AudioContext || window.webkitAudioContext)());
    const notes = V.phase === 'guess' ? [660] : V.phase === 'write' ? [523] : [523, 659, 784];
    notes.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.12;
      o.frequency.value = f; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.32);
    });
  } catch (e) { /* no sound */ }
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (!V || V.phase !== 'over' || !V.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || V.players[me].out || V.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(V.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: V.id, mode: V.mode, rounds: V.nRounds, startedAt: V.startedAt,
    players: V.players.filter((p) => !p.out).map((p) => ({ userId: p.userId || null, name: p.name, score: p.score, right: p.stats.right, guessed: p.stats.guessed, fooled: p.stats.fooled })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run two-truths/supabase/two_truths.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('two_truths_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('two_truths_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || V.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('two_truths_stats', { p: userId }) : null, rpc('two_truths_leaderboard')]);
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
        <div class="stat"><b>${s.right} / ${s.guessed}</b><span>🕵️ lies found (${pct(s.rightPct)})</span></div>
        <div class="stat"><b>${s.fooled}</b><span>🤥 people fooled</span></div>
        <div class="stat"><b>${s.bestScore}</b><span>⭐ best score</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'mixed' ? '🔀' : '🎯'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Lies found</th><th>Fooled</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.rightPct)}</td><td>${p.fooled}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
// Only touch the page when something changed (so typing, scrolling and camera pictures aren't disturbed).
function paint(el, html, key = html) { if (el._key === key) return; el._key = key; el.innerHTML = html; }

function render() {
  if (!watching() && !practice) usageGame(V?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('two-truths', S.id, lengthGuess({ sets: S.sets, ...S.timers }, S.players.filter((p) => !p.out).length), S.startedAt, { skip: !!S.wasPaused });
  if (V) wantAvatars(V.players.map((p) => p.userId));
  renderTop();
  renderPlayers();
  renderStage();
  renderModal();
  renderMedia();
  tick();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

function renderTop() {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('peopleBtn').style.display = isHost() && S ? '' : 'none';
  let t = '';
  if (V) {
    const me = mySeat();
    const wait = V.waiting.filter((k) => k !== me);
    const where = V.laps > 1 ? `Round ${V.lap + 1} of ${V.laps} · ${V.round + 1}/${V.nRounds}` : `${V.round + 1} of ${V.nRounds}`;
    if (V.phase === 'write') t = V.players[me]?.hasSet ? (wait.length ? `⏳ Waiting for ${wait.length} more` : '🎉 Everyone’s done!') : (V.sets > 1 ? `✏️ Write ${V.sets} sets of 2 truths and a lie` : '✏️ Write 2 truths and a lie');
    else if (V.phase === 'guess') t = `🤔 Find the lie! · ${where}`;
    else if (V.phase === 'reveal') t = `🎉 The answer · ${where}`;
    else t = `🏆 ${esc(winnersText())}`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}
function winnersText() {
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
  if (isHost()) timeUp();
}
setInterval(tick, 500);

function renderPlayers() {
  if (!V) { paint($('players'), ''); return; }
  const me = mySeat();
  const owner = V.cur?.owner ?? (V.phase === 'reveal' ? V.last?.owner : null);
  const st = (k) => {
    const p = V.players[k];
    if (p.away) return '💤';
    if (V.phase === 'write') return p.hasSet ? '✅' : V.sets > 1 ? `✏️ ${p.nDone}/${V.sets}` : '✏️';
    if (V.phase === 'guess') {
      if (V.sitting.includes(k)) return V.cur?.owner != null ? '🗣️' : '✍️';
      return V.guessed.includes(k) ? '✅' : '🤔';
    }
    if (V.phase === 'reveal' && V.last?.gains[k]) return `+${V.last.gains[k]}`;
    return '';
  };
  const html = V.players.map((p, k) => (p.out ? '' : `<div class="pl ${k === me ? 'me' : ''} ${owner === k && owner != null ? 'turn' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span>${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st(k)}</span><span class="sc">${p.score}</span></div>`)).join('');
  paint($('players'), html);
}

function hostBar(buttons) {
  if (!isHost() || !buttons.length) return '';
  return `<div class="hostbar"><div class="lbl">⭐ Host</div>${buttons.join('')}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}
const waitingLine = () => {
  const w = V.waiting.filter((k) => k !== mySeat());
  return w.length ? `<p class="soft">⏳ Waiting for ${w.map((k) => esc(V.players[k].name)).join(', ')}</p>` : '';
};

let wantTop = false;   // scroll back up (a new set to write, so its title and tabs show)
function renderStage() {
  if (!V) { paint($('stage'), ''); paint($('status'), ''); return; }
  let stage = { html: '' }, status = '';
  if (V.phase === 'write') [stage, status] = writeStage();
  else if (V.phase === 'guess') [stage, status] = guessStage();
  else if (V.phase === 'reveal') [stage, status] = revealStage();
  else [stage, status] = overStage();
  paint($('stage'), stage.html, stage.key ?? stage.html);
  paint($('status'), status);
  if (wantTop) { wantTop = false; $('mainWrap').scrollTop = 0; }
}

function writeStage() {
  const me = mySeat(), p = me != null ? V.players[me] : null;
  const timed = V.until > 0;
  const hb = hostBar([
    `<button class="btn gold small" data-a="skip" ${V.canPlay ? '' : 'disabled'}>⏭️ Start now${V.waiting.length ? ' without them' : ''}</button>`,
    timed ? '<button class="btn gray small" data-a="more">➕ 1 min</button>' : '',
  ].filter(Boolean));
  if (!p || p.out) return [{ html: `<p class="bigq">✏️ Everyone is writing…</p><p class="sub">${watching() ? '👀 You’re watching. The guessing starts when they’re done.' : 'You’ll get to guess when it starts.'}</p>` }, waitingLine() + hb];
  const n = V.sets || 1, sets = p.sets || [null];
  // The set on screen: the one picked, or else the first one not written yet.
  if (!(draft.cur >= 0 && draft.cur < n)) { draft.cur = Math.max(0, sets.findIndex((x) => !x)); }
  const cur = draft.cur;
  const mineHTML = (x) => `<div class="mine">${x.items.map((t, i) => `<div>${i === x.lie ? '🤥' : '✅'} ${esc(t)}</div>`).join('')}</div>`;
  // Several sets: a tab for each (✅ when it's in), so you can write them in any order and go back to change one.
  const tabs = n > 1 ? `<div class="settabs">${sets.map((x, i) => `<button class="settab ${i === cur ? 'on' : ''} ${x ? 'done' : ''}" data-a="setTab" data-v="${i}">${x ? '✅' : '✏️'} Set ${i + 1}</button>`).join('')}</div>` : '';
  if (sets.every(Boolean)) {
    const list = n === 1 ? mineHTML(sets[0])
      : sets.map((x, i) => `<h4 class="sethead">Set ${i + 1} <button class="btn gray small" data-a="change" data-v="${i}">✏️ Change</button></h4>${mineHTML(x)}`).join('');
    return [{ html: `<p class="bigq">✅ Done!</p><p class="sub">Shh! Only you can see ${n === 1 ? 'this' : 'these'}.${n > 1 ? (V.chose === 'mixed' ? ' In 🔀 Mixed Up, your lies and truths get mixed with other people’s.' : ' Each set is shown together in its own round.') : ''}</p>${list}${n === 1 ? '<div class="row"><button class="btn gray small" data-a="change" data-v="0">✏️ Change</button></div>' : ''}` }, waitingLine() + hb];
  }
  if (sets[cur]) {
    return [{ html: `${tabs}<p class="bigq">✅ Set ${cur + 1} is in!</p><p class="sub">Shh! Only you can see this.</p>${mineHTML(sets[cur])}<div class="row"><button class="btn gray small" data-a="change" data-v="${cur}">✏️ Change</button>${sets.some((x) => !x) ? '<button class="btn go" data-a="nextSet">✏️ Next set</button>' : ''}</div>`, key: `write-done:${V.id}:${cur}:${sets.map(Boolean).join()}` }, waitingLine() + hb];
  }
  const d = draft.sets[cur] || blankSet();
  const rows = [0, 1, 2].map((i) => `<div class="wrow ${d.lie === i ? 'islie' : ''}" data-row="${i}"><span class="wnum">${i + 1}</span>
    <textarea data-f="s${i}" maxlength="${E.MAX_LEN}" rows="2" placeholder="${esc(PLACEHOLDERS[i])}" autocomplete="off" enterkeyhint="next">${esc(d.items[i] || '')}</textarea>
    <button class="liebtn" data-a="lie" data-v="${i}" aria-label="This one is the lie"><span class="l1">🤥<small>Lie?</small></span><span class="l2">🤥<small>LIE!</small></span></button></div>`).join('');
  const head = n > 1
    ? `<p class="bigq">✏️ Set ${cur + 1} of ${n}: about YOU!</p><p class="sub">${n} rounds, so write ${n} sets. ${V.chose === 'mixed' ? '2 <b>true</b> and 1 <b>lie</b>.' : 'These 3 are shown <b>together</b> in one round: 2 <b>true</b> and 1 <b>lie</b>.'} Tap 🤥 next to the lie.</p>`
    : '<p class="bigq">✏️ Write about YOU!</p><p class="sub">2 things that are <b>true</b> and 1 that is a <b>lie</b>. Then tap 🤥 next to the lie.</p>';
  const html = `${tabs}${head}
    ${rows}
    <div class="row"><button class="btn go" data-a="submit">✅ ${n > 1 ? `Set ${cur + 1} done` : 'Done'}</button></div>
    <p class="sub" style="margin-top:12px">💡 Need an idea? Tap one:</p><div class="ideas">${IDEAS.map((x) => `<button class="chip" data-a="idea" data-v="${esc(x)}">${esc(x.trim())}…</button>`).join('')}</div>`;
  return [{ html, key: `write-form:${V.id}:${cur}` }, waitingLine() + hb];
}

function sayBtn(text) { return `<span class="say" data-a="say" data-v="${esc(text)}" role="button" aria-label="Read it to me">🔊</span>`; }
function byHTML(k) { return `<span class="by"><span class="av">${pAvatar(V.players[k] || {})}</span>${esc(nameOf(k))}</span>`; }
function roundHead(owner, what) {
  if (owner != null) {
    const p = V.players[owner] || {};
    const mine = owner === mySeat();
    return `<div class="who"><span class="av" data-vidbig="${owner}">${pAvatar(p)}</span><div><div class="bigq">${mine ? 'Your turn!' : `${esc(p.name)}’s turn!`}</div><p class="sub">${what}</p></div></div>`;
  }
  return `<p class="bigq">🔀 ${what}</p><p class="sub">One person’s lie and two other people’s truths.</p>`;
}

function guessStage() {
  const me = mySeat(), C = V.cur;
  const can = me != null && V.guessers.includes(me);
  const pick = V.guesses[me];
  const mixed = C.owner == null;
  let html = roundHead(C.owner, 'Which one is the lie?');
  if (V.fellBack && V.round === 0) html += '<p class="sub note">Not enough people wrote for 🔀 Mixed Up, so this game is 🎯 Classic.</p>';
  html += '<div class="stmts">' + C.items.map((x, i) => {
    const inner = `<span class="num">${i + 1}</span><span class="txt">${esc(x.text)}</span>${mixed ? byHTML(x.author) : ''}${sayBtn(x.text)}${pick === i ? '<span class="tag">🤥 My pick</span>' : ''}`;
    return can ? `<button class="stmt ${pick === i ? 'picked' : ''}" data-a="guess" data-v="${i}">${inner}</button>` : `<div class="stmt">${inner}</div>`;
  }).join('') + '</div>';
  let status = '';
  if (me == null || V.players[me].out) status = '<div class="sitout">👀 You’re watching this one.</div>';
  else if (!can) status = `<div class="sitout">${!mixed ? '🤫 These are YOUR sentences. Keep a straight face! 😐' : '✍️ You wrote one of these, so you sit this one out. 🤫 Don’t tell!'}</div>`;
  else if (pick == null) status = '<div class="sitout">👆 Tap the one you think is the <b>LIE</b>.</div>';
  else status = '<div class="sitout">✅ Got it! You can still change your mind.</div>';
  status += waitingLine();
  status += hostBar([
    `<button class="btn gold small" data-a="skip">⏭️ Show the answer${V.waiting.length ? ' now' : ''}</button>`,
    V.until > 0 ? '<button class="btn gray small" data-a="more">➕ 30 s</button>' : '',
  ].filter(Boolean));
  return [{ html }, status];
}

function answerHTML(L) {
  const mixed = L.owner == null;
  const who = (k) => `<span><span class="av">${pAvatar(V.players[k] || {})}</span>${esc(nameOf(k))}</span>`;
  let h = roundHead(L.owner, mixed ? 'The lie was…' : 'Here’s the lie!');
  h += '<div class="stmts">' + L.items.map((x, i) => {
    const pickers = Object.entries(L.picks).filter(([, g]) => g === i).map(([k]) => +k);
    return `<div class="stmt ${x.lie ? 'isLie' : 'isTruth'}"><span class="num">${i + 1}</span><span class="txt">${esc(x.text)}</span>${mixed ? byHTML(x.author) : ''}<span class="verdict">${x.lie ? '🤥 LIE!' : '✅ TRUE'}</span></div>`
      + (pickers.length ? `<div class="pickers">${x.lie ? '🕵️' : '😮'} ${pickers.map(who).join('')}</div>` : '');
  }).join('') + '</div>';
  const gains = Object.entries(L.gains).map(([k, n]) => [+k, n]).sort((a, b) => b[1] - a[1]);
  h += gains.length ? `<div class="gains">${gains.map(([k, n]) => `<span class="gain"><span class="av">${pAvatar(V.players[k] || {})}</span>${esc(nameOf(k))} +${n}</span>`).join('')}</div>` : '<p class="sub">Nobody guessed this time.</p>';
  return h;
}

function revealStage() {
  const html = answerHTML(V.last);
  let status = isHost() ? '' : `<p class="soft">${V.until > 0 ? '⏳ Next round soon…' : '⏳ Waiting for the host to go on…'}</p>`;
  status += hostBar([
    '<button class="btn go small" data-a="skip">▶️ Next round</button>',
    V.until > 0 ? '<button class="btn gray small" data-a="hold">⏸️ Wait</button>' : '',
  ].filter(Boolean));
  return [{ html }, status];
}

function overStage() {
  const pl = V.players.map((p) => p.out ? null : 1 + V.players.filter((q) => !q.out && q.score > p.score).length);
  const order = V.players.map((_, k) => k).filter((k) => !V.players[k].out).sort((a, b) => V.players[b].score - V.players[a].score);
  let h = `<p class="bigq">🏆 ${esc(winnersText())}</p><div style="max-width:640px;margin:0 auto">`;
  h += order.map((k) => {
    const p = V.players[k], s = p.stats;
    return `<div class="rank ${pl[k] === 1 ? 'win' : ''}"><span class="l">${placeTxt(pl[k])} <span class="av">${pAvatar(p)}</span> ${esc(nameOf(k))} <small>🕵️ ${s.right}/${s.guessed} found · 🤥 fooled ${s.fooled}</small></span><b>${p.score}</b></div>`;
  }).join('') + '</div>';
  if (!watching()) h += reportNote();
  if (!watching()) h += friendButton(V.players);   // 👥 ask the other players to be friends
  h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  if (V.last) h += `<h3 style="text-align:center;margin-top:24px" class="soft">Last round</h3>${answerHTML(V.last)}`;
  return [{ html: h }, ''];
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
  else if (ui === 'people' && isHost()) h = peopleHTML();
  else if (ui === 'kick' && isHost()) h = kickHTML();
  else if (ui === 'confirmLeave') h = `${NAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!V && !NET.lobby)) h = menuHTML();
  else if (!V && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  paint($('modal'), h);
  $('overlay').classList.toggle('show', !!h);
}

function statusOf(k) {
  const p = S.players[k];
  if (p.out) return '🚫 taken out';
  if (p.away) return '💤 away';
  if (S.phase === 'write') return E.allWritten(p) ? '✅ done writing' : S.sets > 1 ? `✏️ still writing (${E.filled(p).length} of ${S.sets} sets)` : '✏️ still writing';
  if (S.phase === 'guess') {
    if (E.sittingOut(S).includes(k)) return '✍️ sitting out';
    return k in S.guesses ? '✅ guessed' : '🤔 still guessing';
  }
  return '';
}
function peopleHTML() {
  const rows = S.players.map((p, k) => `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${pAvatar(p)}</span>
    <span class="nm2">${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${statusOf(k)} · ${p.score} pts</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b><br><span class="soft" style="font-size:15px">New people can join with it any time.</span></p><p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them. Their points are kept, and they can come back with the code.</p>
    <div style="margin:10px 0">${rows}</div><div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '<h2>They already left.</h2><div class="row"><button class="btn" data-a="close">👍 OK</button></div>';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function helpHTML() {
  const ex = (items, lie, pick) => `<div class="stmts">${items.map((t, i) => `<div class="stmt ${lie === i ? 'isLie' : lie != null ? 'isTruth' : pick === i ? 'picked' : ''}"><span class="num">${i + 1}</span><span class="txt">${t}</span>${lie != null ? `<span class="verdict">${lie === i ? '🤥 LIE!' : '✅ TRUE'}</span>` : ''}</div>`).join('')}</div>`;
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <h3>✏️ 1. Write</h3>
  <p>Everyone secretly writes <b>3 things about themselves</b>: 2 that are <b>true</b> and 1 <b>lie</b>. Tap 🤥 next to the lie, then ✅ Done.</p>
  <h3>🤔 2. Guess</h3>
  <p>Each round shows 3 sentences. Tap the one you think is the <b>lie</b>. Tap 🔊 to hear it read out loud.</p>
  ${ex(['I have a pet snake', 'I have been on a plane', 'I can juggle'], null, 0)}
  <h3>🎉 3. The answer</h3>
  ${ex(['I have a pet snake', 'I have been on a plane', 'I can juggle'], 2)}
  <p>⭐ Found the lie? <b>+1 point</b> for you.<br>🤥 Fooled someone? <b>+1 point</b> for the writer, for every person fooled!</p>
  <h3>🎯 Classic</h3>
  <p>Each round is one person’s 3 sentences. That person just watches (and keeps a straight face!).</p>
  <h3>🔀 Mixed Up</h3>
  <p>Each round mixes <b>one person’s lie</b> with <b>two other people’s truths</b>, and shows who wrote each one. Who is most likely to be fibbing? The 3 writers sit that round out. If someone picks your <b>truth</b> as the lie, you fooled them too: +1! (Needs 4 or more players.)</p>
  <h3>🔁 More rounds</h3>
  <p>The host can pick 2, 3 or 4 rounds. Then everyone writes that many <b>sets</b> at the start (3 rounds = 6 truths and 3 lies), and the game goes around once for each set. In 🎯 Classic, each set of 3 is shown together, so you choose which ones go together.</p>
  <h3>🏁 The end</h3>
  <p>When every sentence has been played, the most points wins!</p>
  <h3>⭐ For the host</h3>
  <p>Pick time limits so nobody gets stuck. You can always ⏭️ go on without waiting, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

function menuHTML() {
  return `<h2 class="title">🤥 Two Truths &amp; a Lie</h2><p class="soft">Write 2 true things and 1 fib. Can they find your lie?</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room<small>Then share the code. 2 to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="ttslot">${challenges?.card() || ''}</div>
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With examples</small></button>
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

// What each waiting-room setting means, for the pop-up when someone taps it.
const CFG_HELP = {
  mode: 'How each round is made.\n🎯 Classic: each round shows one person’s 2 truths and a lie. That person just watches.\n🔀 Mixed Up: each round mixes one person’s lie with two other people’s truths, and shows who wrote each one. It needs 4 or more players.',
  sets: 'How many times the game goes around. Everyone writes that many sets of 2 truths and a lie at the start, so 3 rounds means 6 truths and 3 lies.',
  write: 'How long everyone has to write their sentences. With more rounds, this time is for each set, so you get more time in all. When the time runs out, the guessing starts with the sentences that are finished. “∞ None” means no time limit.',
  guess: 'How long everyone has to pick the lie in each round. When the time runs out, the answer is shown. “∞ None” means no time limit.',
  next: 'How long the answer stays on the screen before the next round starts by itself. “👆 Host taps” means the next round only starts when the host taps ▶️ Next round.',
};

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Writing: about 3 min a set (or 70% of the writing time, if that's less). Then one round for each person's set:
// picking the lie (about 30 s, less with a short guessing time) and the answer on show (next-round time, or about 12 s).
function lengthGuess(c, players) {
  const n = Math.max(2, players), sets = c.sets || 1;
  const writeSec = sets * (c.write ? Math.min(180, c.write * 0.7) : 180) + 1.5;
  const roundSec = (c.guess ? Math.min(30, c.guess * 0.7) : 30) + 1.5 + (c.next || 12);
  const rounds = n * sets;
  return {
    minutes: (writeSec + rounds * roundSec) / 60, players: n,
    key: `sets=${sets}|write=${c.write || 0}|guess=${c.guess || 0}|next=${c.next || 0}`,
    how: `About ${Math.max(1, Math.round(writeSec / 60))} min to write, then ${rounds} rounds (one for each set of sentences) of about ${Math.round(roundSec / 5) * 5} seconds each with ${n} players.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const person = (x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>`
    + (host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : '') + '</div>';
  const mixedNote = c.mode === 'mixed' && L.length < 4 ? '<p class="note">🔀 Mixed Up needs 4 or more players. With fewer, it plays 🎯 Classic.</p>' : '';
  const settings = host ? `
    <div class="step"><span>${tip('🎮 Game', CFG_HELP.mode)}</span>${seg([['classic', '🎯 Classic'], ['mixed', '🔀 Mixed Up']], c.mode, 'cfgMode')}</div>
    <p class="soft" style="font-size:15px;margin-top:0">${c.mode === 'mixed' ? '🔀 Each round: one person’s lie + two other people’s truths.' : '🎯 Each round: one person’s 2 truths and a lie.'}</p>
    ${mixedNote}
    <div class="step"><span>${tip('🔁 Rounds', CFG_HELP.sets)}</span>${seg(SET_COUNTS, c.sets || 1, 'cfgSets')}</div>
    <p class="soft" style="font-size:15px;margin-top:0">${(c.sets || 1) > 1 ? `🔁 Everyone writes ${c.sets} sets at the start (${c.sets * 2} truths + ${c.sets} lies), then the game goes around ${c.sets} times.` : '🔁 Everyone writes 1 set, and the game goes around once.'}</p>
    <h4>⏱️ Time limits (so nobody gets stuck)</h4>
    <div class="step"><span>${tip(`✏️ Writing${(c.sets || 1) > 1 ? ' (each set)' : ''}`, CFG_HELP.write, '✏️ Writing')}</span>${seg(WRITE_TIMES, c.write, 'cfgWrite')}</div>
    ${(c.sets || 1) > 1 && c.write ? `<p class="soft" style="font-size:14px;margin-top:0">✏️ ${c.sets} sets × ${labelOf(WRITE_TIMES, c.write)} = ${c.sets * c.write / 60} minutes to write.</p>` : ''}
    <div class="step"><span>${tip('🤔 Guessing', CFG_HELP.guess)}</span>${seg(GUESS_TIMES, c.guess, 'cfgGuess')}</div>
    <div class="step"><span>${tip('⏭️ Next round', CFG_HELP.next)}</span>${seg(NEXT_TIMES, c.next, 'cfgNext')}</div>
    <p class="soft" style="font-size:14px">You can always skip waiting, add time, or take someone out during the game.</p>`
    : settingsList([
      { label: '🎮 Game', value: c.mode === 'mixed' ? '🔀 Mixed Up' : '🎯 Classic', text: CFG_HELP.mode },
      { label: '🔁 Rounds', value: `${c.sets || 1}`, text: CFG_HELP.sets },
      { label: `✏️ Writing${(c.sets || 1) > 1 ? ' (all sets)' : ''}`, value: (c.sets || 1) > 1 && c.write ? `${c.sets * c.write / 60} min` : labelOf(WRITE_TIMES, c.write), text: CFG_HELP.write },
      { label: '🤔 Guessing', value: labelOf(GUESS_TIMES, c.guess), text: CFG_HELP.guess },
      { label: '⏭️ Next round', value: labelOf(NEXT_TIMES, c.next), text: CFG_HELP.next },
    ]) + mixedNote;
  return `${NAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${L.map(person).join('')}</div>
    <p class="soft" style="font-size:14px">${L.length} of up to ${MAX_PLAYERS} players. People can also join after the game starts.</p>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('two-truths', lengthGuess(c, Math.max(2, L.length)))}
    ${settings}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'lie':
      readDraft(); D().lie = D().lie === n ? -1 : n; saveDraft();
      document.querySelectorAll('.wrow').forEach((r) => r.classList.toggle('islie', +r.dataset.row === D().lie));
      if (practice) coach.show(practiceTip());
      return;
    case 'idea': insertIdea(v); return;
    case 'submit': {
      readDraft();
      const d = D(), err = E.checkSet(d.items, d.lie);
      if (err) { toast(err); return; }
      const i = draft.cur;
      send({ t: 'write', items: d.items.map((x) => x.trim()), lie: d.lie, i });
      // Go on to the next set still to write (or the summary when they're all in).
      const mine = V?.players[mySeat()]?.sets || [];
      const next = mine.findIndex((x, j) => !x && j !== i);
      draft.cur = next >= 0 ? next : -1; saveDraft(); wantTop = true;
      return;
    }
    case 'change': draft.cur = n || 0; saveDraft(); wantTop = true; send({ t: 'unwrite', i: n || 0 }); return;
    case 'setTab': readDraft(); draft.cur = n; saveDraft(); wantTop = true; render(); return;
    case 'nextSet': { const j = (V?.players[mySeat()]?.sets || []).findIndex((x) => !x); if (j >= 0) { draft.cur = j; saveDraft(); wantTop = true; render(); } return; }
    case 'guess': send({ t: 'guess', i: n }); return;
    case 'say': speak(v); return;
    case 'skip': send({ t: 'skip' }); return;
    case 'more': send({ t: 'more' }); return;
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
        if (navigator.share) await navigator.share({ title: 'Two Truths and a Lie', text: `Join my Two Truths and a Lie game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // lobby settings (host)
    case 'cfgMode': if (isHost()) { NET.cfg.mode = v; pump(); } return;
    case 'cfgSets': if (isHost() && SET_COUNTS.some((o) => o[0] === n)) { NET.cfg.sets = n; pump(); } return;
    case 'cfgWrite': if (isHost()) { NET.cfg.write = n; pump(); } return;
    case 'cfgGuess': if (isHost()) { NET.cfg.guess = n; pump(); } return;
    case 'cfgNext': if (isHost()) { NET.cfg.next = n; pump(); } return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); challenges?.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; if (challenges) challenges.games = null; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  if (/^s[012]$/.test(f)) { D().items[+f.slice(1)] = e.target.value; saveDraft(); if (practice) coach.show(practiceTip()); return; }
  form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('focusin', (e) => {
  const f = e.target.dataset?.f;
  if (f && /^s[012]$/.test(f)) lastFocus = +f.slice(1);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const f = e.target.dataset?.f;
  if (f && /^s[012]$/.test(f)) {   // one line each: Enter goes to the next box
    e.preventDefault();
    const next = document.querySelector(`[data-f="s${+f.slice(1) + 1}"]`);
    if (next) next.focus(); else e.target.blur();
  }
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('peopleBtn').onclick = () => act('people');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// 📬 take-turns challenges (duel.js, pinochle/js/turns.js): opens ?g=<id> and ?challenge=<friend> links by itself once signed in
{ const st = document.createElement('style'); st.textContent = TTC_CSS + '.ttslot{margin:12px 0}.ttslot .tt-box{background:rgba(0,0,0,.18);border-radius:16px;padding:12px}'; document.head.append(st); }
challenges = twoTruthsChallenges({ E, changed: () => { if (!V && !NET.lobby && !practice) render(); } });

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
} else if (q.get('watch')) {   // 👀 a watch link
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else render();
verify().then(() => { render(); flushPending(); challenges.start(); }).catch(() => {});
window.__tt = { get S() { return S; }, get V() { return V; }, NET, E, act, get practice() { return practice; } };
