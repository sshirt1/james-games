// Fill the Blank: screens, controls and online play. The rules live in engine.js (window.FillBlankEngine),
// the built-in cues in cues.js (window.FTB_CUES).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS with a room code
// (like If You Were… and Mind Meter). Sign-in (optional) uses the same accounts as Pinochle, for avatars and
// stats (fill-the-blank/supabase/fill_the_blank.sql; the Leaderboard page reads fill_the_blank_leaderboard()).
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
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no word, and they never see anyone's word until it's turned over).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
const GAME_TAG = gameNameTag('🖍️ Fill the Blank'); // shown at the top of what ☰ opens and of the waiting room

const E = window.FillBlankEngine;
const ONLINE_KEY = 'fillTheBlank.online.v1', CFG_KEY = 'fillTheBlank.setup', NAME_KEY = 'fillTheBlank.name', TOKEN_KEY = 'fillTheBlank.token';
const DONE_KEY = 'fillTheBlank.reported', PENDING_KEY = 'fillTheBlank.pendingReports';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = E.MAX_PLAYERS, MIN_PLAYERS = E.MIN_PLAYERS;

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const cfg = E.fixCfg(loadJSON(CFG_KEY));
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player
// (while writing, only your own word: nobody sees anyone else's until it's turned over).
let S = null;
let ui = 'menu';   // screen on top: 'menu' | 'help' | 'stats' | 'report' | 'people' | 'kick' | 'confirmLeave' | null
let statsView = null;
let uiBack = null;
let kickSeat = -1;
let draft = '', draftKey = '';   // the word I'm typing, and the round it's for
let sel = [];                    // the host's tapped words (group's first word number), to join or split

const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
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
foldPlayers('fill-the-blank');   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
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
  min: () => MIN_PLAYERS,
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

/* ───────── who's who ───────── */
const G = () => (isHost() && S ? viewFor(NET.seat) : S); // what this device shows
const mySeat = () => (S && S.players[NET.seat] ? NET.seat : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (g, k) => (k === mySeat() ? 'You' : g.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
// "snow _" as the cue on the board, with a word (or a line) in the blank.
const cueHTML = (cue, fill) => { const [a, b] = cue.split('_'); return `${esc(a.toUpperCase())}<span class="blank ${fill ? 'full' : ''}">${fill ? esc(fill) : '&nbsp;'}</span>${esc(b.toUpperCase())}`; };
const cueText = (cue) => cue.toUpperCase().replace('_', '____');

/* ───────── clocks ───────── */
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => endsAt() - Date.now();
const timed = () => !!(S && (S.phase === 'write' || S.vote) && S.endsAt > 0);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function save() { try { if (isHost() && S && !practice) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ } }

/* ───────── the game loop (on the host) ───────── */
function pump() {
  checkAllBack(); save(); broadcast(); render(); sounds(); maybeReport(); }

let endTimer = 0, flipAt = 0, flipKey = '';
function tick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  if (!S || !isHost()) return;
  const now = Date.now(), away = awaySeats(), grace = 1500; // let the last words arrive
  if (S.phase === 'write') {
    if (S.endsAt && now >= S.endsAt + grace) { E.reveal(S); pump(); }
    else if (E.allAnswered(S, away) && !endTimer) endSoon(() => S.phase === 'write' && E.allAnswered(S, awaySeats()), () => E.reveal(S));
  } else if (S.phase === 'reveal' && !E.allShown(S)) {
    // 🥁 one group of slates at a time, a little slower before a match
    const k = `${S.id}.${S.turn}.${S.shown}`;
    if (k !== flipKey) { flipKey = k; flipAt = now + (E.seatsOf(S, S.groups[S.shown]).length > 1 ? 1900 : 1100); }
    else if (now >= flipAt) { E.showNext(S); pump(); }
  } else if (S.vote) {
    if (now >= S.endsAt + 500) { E.endVote(S); pump(); }
    else if (E.allVoted(S, away) && !endTimer) endSoon(() => !!S.vote && E.allVoted(S, awaySeats()), () => E.endVote(S));
  }
}
function endSoon(still, go) {
  endTimer = setTimeout(() => { endTimer = 0; if (S && !holding() && still()) { go(); pump(); } }, 1200);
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
    case 'ans': if (S.phase !== 'write') return null; err = E.answer(S, seat, msg.w == null ? null : String(msg.w).slice(0, 60)); break;
    case 'vote': if (!S.vote) return null; err = E.castVote(S, seat, !!msg.same); break;
    case 'newCue': if (seat !== HS()) return 'Only the host can change the cue.'; err = E.newCue(S, now); break;
    case 'skip':
      if (seat !== HS()) return 'Only the host can skip ahead.';
      if (S.phase === 'write') E.reveal(S); else E.showNext(S, true);
      break;
    case 'decide': if (seat !== HS()) return 'Only the host can do that.'; err = E.decide(S, seat, msg.kind === 'split' ? 'split' : 'join', +msg.a, +msg.b, !!msg.yes); break;
    case 'askVote': if (seat !== HS()) return 'Only the host can do that.'; err = E.askVote(S, msg.kind === 'split' ? 'split' : 'join', +msg.a, +msg.b, awaySeats(), now); break;
    case 'addTime': if (seat !== HS()) return 'Only the host can add time.'; err = E.addTime(S, 30000, now); break;
    case 'next': if (seat !== HS()) return 'Only the host can go on.'; err = E.next(S, HS(), awaySeats(), now); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}

/* ───────── 🎓 practice round ─────────
   Two rounds on this device with pretend players (Leo, Ava and Max), run by the same host code as a real room but with
   no network: first a perfect match, then a misspelled word to sort out. The coach (pinochle/js/coach.js) says what
   to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {}, timers: [] }
const coach = new window.JGCoach({ name: '🖍️ Fill the Blank', avoid: '#stage .write, #stage .near, #stage .row, #bar', onExit: () => endPractice() });
const LESSON = [
  { cue: 'snow _', mine: 'MAN', words: { 1: 'man', 2: 'ball', 3: 'flake' } },
  { cue: 'ice _', mine: 'CREAM', words: { 1: 'cube', 2: 'cueb', 3: 'cream' } },
];
const PINTRO = [
  { title: '🖍️ Welcome to Fill the Blank!', body: '<p>Everyone sees the same clue, like <b>SNOW ____</b>, and secretly writes <b>one word</b> to finish it.</p><p>Try to write the same word as someone else!</p>' },
  { title: '⭐ How to score', body: '<p>👯 Match <b>exactly one</b> other player: <b>3 points</b> each.</p><p>🎉 Match <b>two or more</b>: <b>1 point</b> each.</p><p>🙈 Nobody else wrote it: 0 points.</p><p>You’re playing with <b>Leo</b> 🦁, <b>Ava</b> 🦋 and <b>Max</b> 🐸, three pretend players. Let’s go!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }, { name: 'Max', emoji: '🐸' }], cfg: { writeTime: 0, scoring: 'classic', end: 'rounds', slow: true } });
  S.hostSeat = 0;
  ui = null;
  practiceRound(0);
}
function practiceRound(i) {
  S.turn = i - 1;
  E.startTurn(S);
  S.cue = LESSON[i].cue;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; ui = then;
  render();
}
// The pretend players write their words, each once, a little after the cue shows.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length || S.phase !== 'write') return;
  let ms = 2000;
  for (const [k, w] of Object.entries(LESSON[S.turn].words)) {
    const key = `${S.turn}.${k}`;
    if (!practice.did[key]) { practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S?.phase === 'write') handle(+k, { t: 'ans', w }); }, ms)); }
    ms += 1300;
  }
}
function practiceHandle(seat, msg) {
  if (seat !== 0) return undefined;
  const no = (t) => { toast(t); return null; };
  if (msg.t === 'ans' && msg.w != null && E.clean(msg.w) !== LESSON[S.turn].mine) return no(`For practice, type ${LESSON[S.turn].mine}.`);
  if (msg.t === 'decide') return msg.kind === 'join' && msg.yes && practiceNear() ? undefined : no('In practice, tap ✅ Same word.');
  if (msg.t === 'next') { if (S.turn > 0 || !E.allShown(S)) return no('In practice, follow the 👆.'); S.scores = S.scores.slice(); practiceRound(1); return null; }
  if (['skip', 'addTime', 'pause', 'newCue', 'askVote'].includes(msg.t)) return no('In practice, follow the 👆.');
  return undefined;
}
const practiceNear = () => S.phase === 'reveal' && E.nearMatches(S, 0).length > 0;
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const g = G(), L = LESSON[g.turn];
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap 👍 Done to go back.</p>' };
  if (g.phase === 'write') {
    if (g.answers[0] != null) return { title: '⏳ Waiting for everyone', body: '<p>Your word is a secret until everyone has written one.</p>' };
    return { title: g.turn ? '🧊 One more!' : '⛄ SNOW what?', point: '#ansBox', body: `<p>What word would someone else pick? Let’s try <b>${L.mine}</b>.</p><p>👆 Type <b>${L.mine}</b>, then tap <b>✅ Done</b>.</p>` };
  }
  if (!E.allShown(S)) return { title: '🥁 Turning over the slates…', body: '<p>First the words only one player wrote. The matches come last!</p>' };
  if (g.turn === 0) return { title: '👯 You matched Leo!', point: '[data-a="next"]', body: '<p>Only you and Leo wrote <b>MAN</b>, so you <b>both get 3 points</b>. If Ava had written it too, all three of you would get just 1.</p><p>Tap <b>▶️ Next round</b>.</p>' };
  if (practiceNear()) return { title: '🔍 Oops, a spelling slip!', point: '.near [data-a="decide"]', body: '<p>Leo wrote <b>CUBE</b> and Ava wrote <b>CUEB</b>. The host decides if they’re the same word.</p><p>👆 Tap <b>✅ Same word</b>.</p>' };
  return {
    title: '🎉 That’s Fill the Blank!', where: 'bottom',
    body: '<p>Not sure about a word? The host can <b>🗳️ ask the players</b>. If it’s <b>your own</b> word, you can’t vote on it, and that goes for the host too!</p><p>To play for real, tap <b>🌐 Start a room</b> and share the code.</p>',
    buttons: [['▶️ Play for real', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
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
    await savePaused({ game: 'fill-the-blank', label: '🖍️ Fill the Blank', state, players: people, summary: S.turn >= 0 ? rNum(S) : null });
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
  const err = handle(mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── my word ───────── */
function syncDraft(g) {
  const k = g && g.phase === 'write' ? `${g.id}.${g.turn}.${g.cue}` : '';
  if (!k || k === draftKey) return;
  draftKey = k; draft = g.answers?.[mySeat()] || '';
}
function sendAnswer() {
  if (!E.keyOf(E.clean(draft))) { toast('Type a word first! ✏️'); return; }
  draft = E.clean(draft);
  document.activeElement?.blur?.();
  send({ t: 'ans', w: draft });
}
// My clock ran out: send what I typed, so it still counts.
function timeUp(g) {
  const me = mySeat();
  if (me != null && !watching() && g.answers[me] == null && E.keyOf(E.clean(draft))) send({ t: 'ans', w: E.clean(draft) });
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
      NET.cfg = E.fixCfg({ ...cfg, ...(takeOver?.cfg || {}) });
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
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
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

// The host takes someone out: the game stops waiting for them. They can come back with the code,
// or the host can let them back in from 👥.
function kick(k) {
  if (!isHost() || k === HS() || k < 0) return;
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
  if (L.length < MIN_PLAYERS) { toast(`You need at least ${MIN_PLAYERS} players.`); return; }
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name })), cfg: c }); } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code };
  E.startTurn(S, Date.now());
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null;
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, and nobody else's word until it's turned over (E.hide).
function viewFor(seat) {
  const v = E.hide(S, seat);
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'reveal') {
    const away = awaySeats();
    v.near = E.nearMatches(S, HS(), away);
    if (v.vote) v.vote.voters = E.voters(S, [S.vote.a, S.vote.b], away);
  }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: viewFor(-1), so nobody's word until it's turned over.
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: NET.cfg, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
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
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S; if (S.pause?.saved) setTimeout(closePaused, 1200);
      if (msg.now) NET.skew = Date.now() - msg.now;
      render(); sounds(); maybeReport();
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null; render(); break;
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
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, skew: 0, watch: null, watching: quiet ? NET.watching : false });
  if (quiet) return;
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Yaniv and the Family Game) ───────── */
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
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  // keep a test PeerJS server's settings (as Yaniv does), so rejoining and 👀 taking a seat use it too
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

/* ───────── stats (accounts in Supabase) ───────── */
// Each signed-in player's own device reports the finished game (the first report counts; the rest are ignored).
let lastReport = '';
function maybeReport() {
  if (watching()) return;   // 👀 a watcher's device keeps no stats
  if (!S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].out || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, rounds: S.history.length, scoring: S.cfg.scoring, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ p, k })).filter(({ p }) => !p.out)
      .map(({ p, k }) => ({ userId: p.userId || null, name: p.name, score: S.scores[k], ...E.totals(S, k) })),
  };
  if (g.players.length < 2 || !S.history.length) return;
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run fill-the-blank/supabase/fill_the_blank.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; stageKey = ''; render();
  try { await rpc('fill_the_blank_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('fill_the_blank_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('fill_the_blank_stats', { p: userId }) : null, rpc('fill_the_blank_leaderboard')]);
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
        <div class="stat"><b>${s.twins}</b><span>👯 matched exactly one player</span></div>
        <div class="stat"><b>${s.crowd}</b><span>🎉 matched two or more</span></div>
        <div class="stat"><b>${pct(s.matchPct)}</b><span>🎯 of your words matched</span></div>
        <div class="stat"><b>${s.answers}</b><span>✏️ words written</span></div>
        <div class="stat"><b>${s.bestScore ?? '—'}</b><span>⭐ best score</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>👯 Twins</th><th>🎉 Crowds</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${p.twins}</td><td>${p.crowd}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── sounds ───────── */
let lastPhase = '', lastTick = -1;
function beep(freqs, len = 0.25, vol = 0.08, gap = 0.12) {
  try {
    const ac = beep.ac || (beep.ac = new (window.AudioContext || window.webkitAudioContext)());
    freqs.forEach((fq, i) => {
      const o = ac.createOscillator(), gn = ac.createGain(), t = ac.currentTime + i * gap;
      o.frequency.value = fq; gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(gn).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
    });
  } catch (e) { /* no sound */ }
}
function sounds() {
  const key = S ? `${S.turn}.${S.phase}.${S.cue}.${S.shown}.${S.vote ? 1 : 0}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key; lastTick = -1;
  if (first || !S) return;
  if (S.phase === 'write') beep([523, 784], 0.3);
  else if (S.phase === 'reveal') {
    const g = S.groups[S.shown - 1], n = g ? E.seatsOf(S, g).length : 0;
    if (S.vote) beep([660, 880], 0.2);
    else if (S.shown) beep(n > 1 ? [523, 659, 784, 1047] : [392], 0.2);
  } else if (S.phase === 'over') beep([523, 659, 784, 1047], 0.3);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('fill-the-blank', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.resumed });
  const g = G();
  syncDraft(g);
  renderTop(g);
  renderBar(g);
  renderPlayers(g);
  renderStage(g);
  renderModal(g);
  renderMedia();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

const rNum = (g) => (g.cfg.end === 'rounds' ? `Round ${g.turn + 1} of ${g.cfg.rounds}` : `Round ${g.turn + 1} · first to ${g.cfg.target}`);
const shownAll = (g) => g.phase === 'reveal' && g.shown >= g.groups.length;
const winText = (g) => `${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== mySeat() ? 's' : ''}!`;
function renderTop(g) {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (g) {
    const me = mySeat();
    if (g.phase === 'write') t = me == null ? '👀 Everyone is writing…' : g.answers[me] != null ? '✅ Done! Waiting for the others…' : '✏️ Write one word!';
    else if (g.phase === 'reveal') t = g.vote ? '🗳️ Same word, or not?' : shownAll(g) ? '⭐ Who matched?' : '🥁 Here come the words…';
    else t = `🏆 ${winText(g)}`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// The cue on the board (my word shows in the blank as I type) and the clock.
let barKey = '';
function renderBar(g) {
  if (!g || g.phase === 'over') { $('bar').innerHTML = ''; barKey = ''; return; }
  const clock = g.phase === 'write' || g.vote, mine = g.phase === 'write' ? g.answers[mySeat()] || E.clean(draft) : '';
  const key = `${g.id}.${g.turn}.${g.phase}.${g.cue}.${g.vote ? 1 : 0}.${g.endsAt ? 1 : 0}.${g.answers[mySeat()] || ''}`;
  if (key !== barKey) {
    barKey = key;
    $('bar').innerHTML = `<div class="qcard"><div class="qtop">${rNum(g)}</div><div class="qtext" id="cueBlank">${cueHTML(g.cue, mine)}</div></div>`
      + (clock ? `<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${g.vote ? '🗳️ Voting' : '✏️ Writing'}${g.endsAt ? '' : ' · no time limit'}</small></div><div class="tbar" ${g.endsAt ? '' : 'hidden'}><i id="tbar"></i></div></div>` : '');
  }
  updateClock();
}
let upKey = '';
function updateClock() {
  const el = $('tleft'); if (!el || !S) return;
  if (!timed()) { el.textContent = '∞'; $('tbar').style.width = '0%'; $('clock').classList.remove('hurry'); return; }
  const left = timeLeft(), total = (S.vote ? E.VOTE_SECS : S.cfg.writeTime) * 1000;
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000), g = G(), me = mySeat();
  if (sec !== lastTick) {
    const waiting = me != null && g.phase === 'write' && g.answers[me] == null;
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && waiting) beep([880], 0.08, 0.05);
    lastTick = sec;
  }
  if (left <= 0 && g.phase === 'write' && upKey !== draftKey) { upKey = draftKey; timeUp(g); }
}

function renderPlayers(g) {
  if (!g) { $('players').innerHTML = ''; return; }
  wantAvatars(g.players.map((p) => p.userId));
  const me = mySeat();
  $('players').innerHTML = g.players.map((p, k) => {
    let st = '';
    if (p.out) st = 'out';
    else if (p.away) st = '💤';
    else if (g.phase === 'write') st = g.done.includes(k) ? '✅' : '✏️';
    else if (g.vote) st = g.vote.voters.includes(k) ? (g.vote.done.includes(k) ? '✅' : '🗳️') : '';
    else if (g.phase === 'reveal' && g.pts[k] != null && (shownAll(g) || g.pts[k])) st = `+${g.pts[k]}`;
    return `<div class="pl ${k === me ? 'me' : ''} ${p.out ? 'out' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${g.scores[k]}</span></div>`;
  }).join('');
}

// The middle of the screen. Only redrawn when something in it changes (so typing isn't interrupted).
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; sel = []; return; }
  const me = mySeat();
  let h = '';
  if (!shownAll(g) || g.vote || !isHost()) sel = [];
  if (g.phase === 'write') {
    const sent = me == null ? null : g.answers[me];
    const key = `${g.id}.${g.turn}.${g.cue}|${me}|${sent ?? ''}|${g.endsAt ? 1 : 0}`;
    if (key === stageKey) return;
    stageKey = key;
    if (me == null) h = '<p class="wait">✏️ Everyone is writing…<br><span class="soft">You’ll see the words when the slates turn over.</span></p>';
    else if (sent == null) {
      h = `<div class="write"><div class="ansRow"><input id="ansBox" value="${esc(draft)}" maxlength="${E.MAX_WORD}" placeholder="One word…" aria-label="Your word" autocomplete="off" autocapitalize="characters" spellcheck="true" enterkeyhint="done"><button class="btn go big2" data-a="sendAns">✅ Done</button></div>
        <p class="hint">🤫 It’s a secret! Try to match <b>${g.cfg.scoring === 'crowd' ? 'as many players as you can' : 'just one other player'}</b>.</p></div>`;
    } else h = `<div class="write"><div class="slate mineSlate"><span class="w">${esc(sent)}</span></div><div class="row"><button class="btn gray" data-a="editAns">✏️ Change it</button></div></div>`;
    if (isHost()) h += `<div class="row"><button class="btn gray small" data-a="newCue">🔀 New clue</button><button class="btn gray small" data-a="skip">⏭️ Show the words now</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
    box.innerHTML = h;
    if (sent == null && $('ansBox') && matchMedia('(pointer:fine)').matches && !practice) setTimeout(() => { if (!$('overlay').classList.contains('show')) $('ansBox')?.focus(); }, 50);
    return;
  }
  h = g.phase === 'reveal' ? revealHTML(g) : overHTML(g) + `<!--${ui}|${lastReport}-->`;
  if (h === stageKey) return;
  stageKey = h;
  box.innerHTML = h;
}

const W = (g, i) => `<b class="wd">${esc(g.words[i].w)}</b>`;
const wordsOf = (g, ws) => ws.map((i) => W(g, i)).join(' / ');
let flip = { key: '', at: 0 };
function revealHTML(g) {
  const me = mySeat(), all = shownAll(g), pickable = all && !g.vote && isHost();
  const fk = `${g.id}.${g.turn}.${g.shown}`;
  if (flip.key !== fk) flip = { key: fk, at: Date.now() };
  const fresh = Date.now() - flip.at < 700 ? g.shown - 1 : -1;
  let h = '';
  if (g.vote) h += voteHTML(g);
  else if (all && sel.length) h += selHTML(g);
  else if (all && g.near.length) h += nearHTML(g);
  h += `<div class="slates">${g.groups.map((ws, i) => {
    if (!ws) return '<div class="slate down"><span class="w">?</span></div>';
    const seats = E.seatsOf(g, ws), p = E.groupPts(g, seats.length), tag = pickable ? 'button' : 'div';
    return `<${tag} class="slate ${seats.length > 1 ? 'match' : ''} ${seats.includes(me) ? 'mine' : ''} ${sel.includes(ws[0]) ? 'sel' : ''} ${i === fresh ? 'flip' : ''}" ${pickable ? `data-a="sel" data-v="${ws[0]}"` : ''}>
      <span class="w">${ws.map((x) => esc(g.words[x].w)).join(' <i>/</i> ')}</span>
      <span class="who">${seats.map((k) => `<span class="chip2"><span class="av">${pAvatar(g.players[k])}</span>${esc(nameOf(g, k))}</span>`).join('')}</span>
      <span class="pts ${p ? '' : 'zero'}">+${p}${seats.length > 1 ? ' each' : ''}</span></${tag}>`;
  }).join('')}</div>`;
  if (!g.groups.length) h += '<p class="wait">Nobody wrote a word! 😮</p>';
  if (!all) return h + (isHost() ? '<div class="row"><button class="btn gray small" data-a="skip">⏭️ Show them all</button></div>' : '');
  if (g.vote) return h;
  if (me != null) {
    const ws = g.groups.find((x) => E.seatsOf(g, x).includes(me)), n = ws ? E.seatsOf(g, ws) : [];
    h += `<div class="big4">${!ws ? '😴 You didn’t write a word' : n.length === 1 ? '🙈 Nobody matched you this time' : n.length === 2 ? `👯 You matched ${esc(g.players[n.find((k) => k !== me)].name)}! +${g.pts[me]}` : `🎉 ${n.length} of you wrote it! +${g.pts[me]}`}</div>`;
  }
  const last = E.isLast(g);
  if (isHost()) {
    h += `<div class="row"><button class="btn go big2" data-a="next" ${g.near.length ? 'disabled' : ''}>${last ? '🏆 See who won' : '▶️ Next round'}</button></div>`;
    if (!sel.length && g.groups.length > 1) h += `<p class="hint">${g.near.length ? '👆 First, are the two words at the top the same?' : 'Do two words mean the same answer? Tap both. To pull a match apart, tap it.'}</p>`;
  } else h += `<p class="soft center">⏳ ${g.near.length ? 'The host is checking words that look nearly the same…' : `Waiting for the host${last ? ' to show the end' : ' to go on'}…`}</p>`;
  return h + standingsHTML(g, false);
}
// The host: a question about two words (join them?) or one match (pull a word out of it?).
function askHTML(g, kind, a, b) {
  const two = E.sides(S, kind, a, b);
  if (!two) return '';
  const own = E.involved(S, two).includes(HS()), can = E.voters(S, two, awaySeats()).length, v = `${kind}|${a}|${b ?? a}`;
  const vote = can ? `<button class="btn ${own ? 'go' : 'gray'}" data-a="askVote" data-v="${v}">🗳️ Ask the players</button>` : '';
  if (E.votedOn(S, two)) return '<p>🗳️ The players already voted on this, so it stays.</p>';
  if (own) return `<p>${can ? 'One of these is <b>your</b> word, so the other players decide.' : 'One of these is <b>your</b> word, and there’s nobody else to vote. It stays as it is.'}</p><div class="row">${vote}</div>`;
  return `<div class="row">${kind === 'join' ? `<button class="btn go" data-a="decide" data-v="${v}|1">✅ Same word</button><button class="btn red" data-a="decide" data-v="${v}|0">✖ Different</button>`
    : `<button class="btn red" data-a="decide" data-v="${v}|1">✂️ Pull it out</button>`}${vote}</div>`;
}
function nearHTML(g) {
  const x = g.near[0], ga = g.groups.find((y) => y.includes(x.a)), gb = g.groups.find((y) => y.includes(x.b));
  return `<div class="near"><p class="nq">🔍 ${wordsOf(g, ga)} and ${wordsOf(g, gb)}: the same word?</p>${isHost() ? askHTML(g, 'join', x.a, x.b) : ''}</div>`;
}
function selHTML(g) {
  const gs = sel.map((x) => g.groups.find((y) => y.includes(x))).filter(Boolean);
  let q = '';
  if (gs.length === 2) q = `<p class="nq">${wordsOf(g, gs[0])} and ${wordsOf(g, gs[1])}: the same word?</p>${askHTML(g, 'join', gs[0][0], gs[1][0])}`;
  else if (gs[0].length > 1) q = `<p class="nq">✂️ Is one of these a different word?</p>${gs[0].map((w) => `<div class="splitRow">${W(g, w)}${askHTML(g, 'split', w)}</div>`).join('')}<p class="hint">Or tap another word to join it with these.</p>`;
  else q = `<p class="nq">${wordsOf(g, gs[0])}: now tap the word that’s the same.</p>`;
  return `<div class="near">${q}<div class="row"><button class="btn gray small" data-a="selNone">↩️ Never mind</button></div></div>`;
}
function voteHTML(g) {
  const v = g.vote, me = mySeat(), can = me != null && v.voters.includes(me), mine = v.votes[me];
  let h = `<div class="near"><p class="nq">🗳️ Are they the same word?<br>${wordsOf(g, v.a)} and ${wordsOf(g, v.b)}</p>`;
  if (can) h += `<div class="row"><button class="btn go big2 ${mine === true ? 'on' : ''}" data-a="castVote" data-v="1">${mine === true ? '☑️' : '✅'} Same</button><button class="btn red big2 ${mine === false ? 'on' : ''}" data-a="castVote" data-v="0">${mine === false ? '☑️' : '✖'} Different</button></div>`;
  else if (me != null) h += '<p>✋ It’s about your own word, so the others decide.</p>';
  return `${h}<p class="hint">${v.done.length} of ${v.voters.length} voted. It takes more than half to change the points.</p>${isHost() ? '<div class="row"><button class="btn gray small" data-a="addTime">➕ 30 sec</button><button class="btn gray small" data-a="people">👥 Players</button></div>' : ''}</div>`;
}
function standingsHTML(g, final) {
  const pl = E.places(g), order = g.players.map((_, k) => k).sort((a, b) => g.scores[b] - g.scores[a]);
  return `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3><div class="ranks">` + order.map((k) => `<div class="rank ${final && g.winners.includes(k) ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(g.players[k])}</span> ${esc(nameOf(g, k))}${!final ? ` <small>+${g.pts[k]} this time</small>` : ''}</span><b>${g.scores[k]}</b></div>`).join('') + '</div>';
}
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
function overHTML(g) {
  let h = `<div class="trophy">🏆</div><h2 class="center">${winText(g)}</h2>`;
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
  const tot = g.players.map((_, k) => E.totals(g, k));
  let h = `<div class="rep"><h1>🖍️ Fill the Blank</h1>
    <p class="rmeta">${esc(when)} · ${g.players.length} players · ${g.history.length} round${g.history.length === 1 ? '' : 's'}${g.online?.code ? ` · room ${esc(g.online.code)}` : ''}</p>`;
  h += `<p class="rwin">🏆 Winner${g.winners.length > 1 ? 's' : ''}: <b>${g.winners.map(P).join(' & ')}</b></p>`;
  h += `<table class="rt"><thead><tr><th>Place</th><th>Player</th><th>Score</th><th>👯 Matched one</th><th>🎉 Matched more</th></tr></thead><tbody>
    ${order.map((k) => `<tr><td>${placeTxt(pl[k])}</td><td>${P(k)}</td><td><b>${g.scores[k]}</b></td><td>${tot[k].twins}</td><td>${tot[k].crowd}</td></tr>`).join('')}</tbody></table>`;
  g.history.forEach((t, i) => {
    h += `<div class="rq"><h2>Round ${i + 1}</h2><p class="rqt">${esc(cueText(t.cue))}</p><table class="rt"><thead><tr><th>Word</th><th>Who wrote it</th><th>Points</th></tr></thead><tbody>`;
    h += t.groups.slice().reverse().map((x) => `<tr${x.pts ? ' class="rbest"' : ''}><td><b>${x.words.map(esc).join(' / ')}</b></td><td>${x.seats.map(P).join(', ')}</td><td>+${x.pts}${x.seats.length > 1 ? ' each' : ''}</td></tr>`).join('') || '<tr><td colspan="3"><i>Nobody wrote a word.</i></td></tr>';
    h += '</tbody></table>';
    h += t.votes.map((v) => `<p class="rmeta">🗳️ ${v.a.map(esc).join(' / ')} and ${v.b.map(esc).join(' / ')}: ${v.same} said the same, ${v.different} said different. ${v.result ? 'They counted as the same.' : 'They counted as different.'}</p>`).join('') + '</div>';
  });
  if (!g.history.length) h += '<p>No rounds were finished.</p>';
  return `${h}<p class="rmeta">Points: ${POINTS_TEXT[g.cfg.scoring]}</p></div>`;
}
function printReport() {
  const g = G(); if (!g || !g.history) return;
  $('print').innerHTML = reportHTML(g);
  const old = document.title;
  document.title = `Fill the Blank ${new Date(g.endedAt || Date.now()).toISOString().slice(0, 10)}`;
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

function peopleHTML() {
  const list = S ? S.players : NET.lobby;
  const status = (p) => (p.out ? '🚫 taken out' : p.away ? '💤 not connected' : '🟢 here');
  const rows = list.map((p, k) => `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${S ? pAvatar(p) : avatarHTML(p.userId, '🙂')}</span>
    <span class="nm2">${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${S ? status(p) : ''}</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b></p>
    <p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them (and carries on). They can come back with the code.</p>
    ${rows}<div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">🖍️ Fill the Blank</h2><p class="soft">SNOW ____? Write one word to fill the blank, and try to match another player!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>${MIN_PLAYERS} to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    <p style="margin-top:16px">…or join someone's room:</p>
    <div class="prow joinrow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:15px;margin:2px 0 0">👀 Watch: see the game without playing.</p>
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

const PACK = { easy: '🧸 Easy', regular: '🎓 Regular', mix: '🌈 Mix' };
const SCORING = { classic: '👯 Classic', crowd: '🎉 Bigger is better' };
const POINTS_TEXT = {
  classic: 'match exactly one other player: 3 each. Match two or more: 1 each. No match: 0.',
  crowd: '1 point for each other player who wrote the same word.',
};
// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  pack: '🧸 Easy: simple clues for ages 6 to 10, like ICE ____.\n🎓 Regular: clues for the whole family.\n🌈 Mix: some of each.',
  scoring: '👯 Classic: match exactly one other player for 3 points each. If three or more write the same word, it’s only 1 point each.\n🎉 Bigger is better: 1 point for each other player who wrote your word, so go for the most popular one!',
  end: '⭐ At a score: the first player to reach it ends the game.\n🔁 After rounds: play a set number of rounds.\nThe most points wins. A tie is a shared win.',
  target: 'The game ends after the round when someone has this many points.',
  rounds: 'How many clues you play.',
  writeTime: 'How long everyone has to write a word. When everyone is done, the slates turn over right away. “No limit” waits for everyone (the host can always go on).',
  slow: '🥁 One by one: the slates turn over one at a time, with the biggest match last.\n⚡ All at once: quicker.',
};
function settingsHTML(c, edit) {
  const pts = c.end === 'points';
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '📚 Clues', value: PACK[c.pack], text: CFG_HELP.pack },
      { label: '⭐ Scoring', value: SCORING[c.scoring], text: CFG_HELP.scoring },
      { label: '🏁 Game ends', value: pts ? `At ${c.target} points` : `After ${c.rounds} rounds`, text: CFG_HELP.end },
      { label: '✏️ Time to write', value: secs(c.writeTime), text: CFG_HELP.writeTime },
      { label: '🥁 Show words', value: c.slow ? 'One by one' : 'All at once', text: CFG_HELP.slow },
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('📚 Clues', CFG_HELP.pack)}</span>${seg(Object.entries(PACK), c.pack, 'cfgPack')}</div>
    <div class="step"><span>${tip('⭐ Scoring', CFG_HELP.scoring)}</span>${seg(Object.entries(SCORING), c.scoring, 'cfgScoring')}</div>
    <div class="step"><span>${tip('🏁 Game ends', CFG_HELP.end)}</span>${seg([['points', '⭐ At a score'], ['rounds', '🔁 After rounds']], c.end, 'cfgEnd')}</div>
    <div class="step">${pts ? `<span>${tip('⭐ Points to win', CFG_HELP.target)}</span>${seg(E.TARGETS.map((v) => [v, v]), c.target, 'cfgTarget')}` : `<span>${tip('🔁 Rounds', CFG_HELP.rounds)}</span>${seg(E.ROUNDS.map((v) => [v, v]), c.rounds, 'cfgRounds')}`}</div>
    <div class="step"><span>${tip('✏️ Time to write', CFG_HELP.writeTime)}</span>${seg([30, 60, 90, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.writeTime, 'cfgWrite')}</div>
    <div class="step"><span>${tip('🥁 Show words', CFG_HELP.slow)}</span>${seg([[1, '🥁 One by one'], [0, '⚡ All at once']], c.slow ? 1 : 0, 'cfgSlow')}</div>
    <p class="soft" style="font-size:14px">During the game you can always 🔀 change the clue, ⏭️ show the words without waiting, ➕ add time, or take someone out from 👥.</p>
  </div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Each round: writing (about 20 s, less with a short limit), turning the slates over, then looking and the host going on
// (about 15 s). In a game to a score, the leader gets about 1.7 points a round (more in 🎉 with more players).
function lengthGuess(c, players) {
  const roundSec = Math.min(20, c.writeTime ? c.writeTime * 0.6 : 99) + (c.slow ? players * 1.0 : 1) + 15;
  const perRound = c.scoring === 'crowd' ? Math.max(1, players * 0.3) : 1.7;
  const rounds = c.end === 'rounds' ? c.rounds : Math.ceil(c.target / perRound);
  return {
    minutes: (rounds * roundSec + 20) / 60, players,
    key: `end=${c.end === 'rounds' ? `r${c.rounds}` : `p${c.target}`}|score=${c.scoring}|write=${c.writeTime || 0}|slow=${c.slow ? 1 : 0}`,
    how: `About ${rounds} rounds of about ${Math.round(roundSec)} seconds each with ${players} players.${c.end === 'points' ? ` The game ends when someone gets ${c.target} points.` : ''}`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`).join('');
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Fill the Blank</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('fill-the-blank', lengthGuess(c, Math.max(MIN_PLAYERS, L.length)))}
    ${settingsHTML(c, host)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= MIN_PLAYERS ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < MIN_PLAYERS ? `<p class="soft">⏳ You need at least ${MIN_PLAYERS} players (${MIN_PLAYERS - L.length} more).</p>` : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  const now = S?.cfg || NET.lobby && NET.cfg;
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🖍️ Everyone sees the same clue, like <b>SNOW ____</b> or <b>____ BALL</b>.</p>
  <p>✏️ Secretly write <b>one word</b> that fills the blank. Try to write the same word as someone else!</p>
  <p>🥁 When everyone is done, the slates turn over.</p>
  <h3>⭐ Points</h3>
  ${!now || now.scoring === 'classic' ? '<p>👯 Match <b>exactly one</b> other player: <b>3 points</b> each.</p><p>🎉 Match <b>two or more</b>: <b>1 point</b> each.</p><p>🙈 Nobody else wrote it: 0 points.</p>' : ''}
  ${!now ? '<p>The host can also pick <b>🎉 Bigger is better</b>: 1 point for each other player who wrote your word.</p>' : now.scoring === 'crowd' ? '<p>🎉 <b>1 point</b> for each other player who wrote your word. Go for the most popular one!</p>' : ''}
  <p>🏆 The most points at the end wins. A tie is a shared win.</p>
  <h3>🔍 Is it the same word?</h3>
  <p>BALL and BALLS match by themselves, and so do capitals and small letters. If words look nearly the same (BALL and BAL), the <b>host</b> decides, or taps <b>🗳️ Ask the players</b>.</p>
  <p>Nobody decides about their <b>own</b> word. If it’s the host’s word, it has to go to a vote, and only players who didn’t write it can vote. It takes more than half to make a change.</p>
  <h3>🧑‍✈️ For the host</h3>
  <p>During the game you can 🔀 change the clue, ⏭️ show the words without waiting, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <p>📄 At the end, see the <b>report</b> with every clue and word. Save it as a PDF to keep.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'sendAns': sendAnswer(); return;
    case 'editAns': send({ t: 'ans', w: null }); setTimeout(() => $('ansBox')?.focus(), 80); return;
    case 'newCue': send({ t: 'newCue' }); return;
    case 'castVote': send({ t: 'vote', same: v === '1' }); return;
    // the host and words that might be the same: v = "kind|a|b|yes"
    case 'sel': sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel.slice(-1), n]; render(); return;
    case 'selNone': sel = []; render(); return;
    case 'decide': case 'askVote': {
      const [kind, x, y, yes] = v.split('|');
      sel = [];
      send({ t: a, kind, a: +x, b: +y, yes: yes === '1' }); render(); return;
    }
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
        if (navigator.share) await navigator.share({ title: 'Fill the Blank', text: `Join my Fill the Blank game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'cfgPack': case 'cfgScoring': case 'cfgEnd': case 'cfgTarget': case 'cfgRounds': case 'cfgWrite': case 'cfgSlow': {
      if (!isHost() || !NET.lobby) return;
      const f = { cfgPack: 'pack', cfgScoring: 'scoring', cfgEnd: 'end', cfgTarget: 'target', cfgRounds: 'rounds', cfgWrite: 'writeTime', cfgSlow: 'slow' }[a];
      NET.cfg[f] = f === 'slow' ? n === 1 : ['pack', 'scoring', 'end'].includes(f) ? v : n;
      saveCfg(NET.cfg); pump(); return;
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
  if (e.target.id === 'ansBox') {   // one word: no spaces (a keyboard's own space after a suggestion is dropped quietly)
    const raw = e.target.value, w = raw.replace(/\s+/g, '');
    if (/\S\s+\S/.test(raw) || (/\s$/.test(raw) && e.data === ' ')) toast('Just one word! ☝️');
    if (w !== raw) e.target.value = w;
    draft = w;
    const c = $('cueBlank'); if (c) c.innerHTML = cueHTML(G().cue, draft.toUpperCase());
    return;
  }
  const f = e.target.dataset.f;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'ansBox') { e.preventDefault(); act('sendAns'); } else if (e.target.dataset?.f === 'code') act('join');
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
window.__ftb = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), get practice() { return practice; } };
