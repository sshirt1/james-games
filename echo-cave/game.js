// Echo Cave: screens, controls and online play. The rules live in engine.js (window.EchoCaveEngine), the secret
// words in words.js (window.EC_WORDS).
// Online only: the host's browser runs the game and everyone else connects with a room code (like Mind Meter).
// Sign-in (optional) uses the same accounts as Pinochle, for avatars and stats (echo-cave/supabase/echo_cave.sql;
// the Leaderboard page reads echo_cave_leaderboard()).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { usageGame } from '../pinochle/js/usage.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no clue, never the secret word).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
const GAME_TAG = gameNameTag('🦇 Echo Cave'); // shown at the top of what ☰ opens and of the waiting room

const E = window.EchoCaveEngine;
const ONLINE_KEY = 'echoCave.online.v1', CFG_KEY = 'echoCave.setup', NAME_KEY = 'echoCave.name', TOKEN_KEY = 'echoCave.token';
const DONE_KEY = 'echoCave.reported', PENDING_KEY = 'echoCave.pendingReports';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 10;
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const DEFAULT_CFG = { clueTime: 60, checkTime: 45, guessTime: 60, laps: 1, torches: 2 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player
// (the explorer never gets the word or the echoed clues; the crew only see their own clue until all are in).
let S = null;
let drafts = ['', ''], guessDraft = '', roundKey = ''; // what I'm typing this round
let picked = [];                                       // check: the clues I tapped, to mark as the same
let ui = 'menu';   // screen on top: 'menu' | 'help' | 'stats' | 'report' | 'people' | 'kick' | 'confirmLeave' | null
let statsView = null;
let uiBack = null;
let kickSeat = -1;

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
foldPlayers('echo-cave');   // 👥 the players strip folds into one button on small screens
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
const checkSeat = () => E.checker(S, HS(), awaySeats()); // who checks for echoes this round (host's device)
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (g, k) => (k === mySeat() ? 'You' : g.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
const amExplorer = (g) => g.explorer === mySeat();
const amCrew = (g) => mySeat() != null && !amExplorer(g);

/* ───────── clocks ───────── */
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => endsAt() - Date.now();
const timed = () => !!(S && ['pick', 'clue', 'check', 'guess'].includes(S.phase) && S.endsAt > 0);
const phaseTime = (g) => ({ pick: E.PICK_TIME, clue: g.cfg.clueTime, check: g.cfg.checkTime, guess: g.cfg.guessTime }[g.phase] || 60) * 1000;
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function save() { try { if (isHost() && S && !practice) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ } }

/* ───────── the game loop (on the host) ───────── */
function pump() {
  checkAllBack(); save(); broadcast(); render(); sounds(); maybeReport(); }

let endTimer = 0;
function tick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  if (!S || !isHost()) return;
  const now = Date.now(), away = awaySeats(), late = S.endsAt && now >= S.endsAt + 1500; // let the last clue arrive
  // The explorer's phone dropping off for a moment must not end the round (that shows everyone the word): the game waits
  // for them, and the host can skip. Only an explorer the host took out is skipped by itself.
  if (['pick', 'guess'].includes(S.phase) && S.players[S.explorer].out) { E.skipTurn(S, away); pump(); return; }
  if (S.phase === 'pick') { if (late) { E.pick(S, S.explorer, 'easy', now, away); pump(); } }
  else if (S.phase === 'clue') {
    if (late) { E.toCheck(S, now, away); pump(); }
    else if (E.allClued(S, away) && !endTimer) endSoon(() => E.allClued(S, awaySeats()), () => E.toCheck(S, Date.now(), awaySeats()));
  } else if (S.phase === 'check') {
    if (late) { E.toGuess(S, now); pump(); }
    else if (E.allReady(S, checkSeat()) && !endTimer) endSoon(() => E.allReady(S, checkSeat()), () => E.toGuess(S, Date.now()));
  }   // guess: when the clock runs out nothing is shown; the explorer still makes their guess
}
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
    case 'pick': err = E.pick(S, seat, String(msg.level || ''), now, awaySeats()); break;
    case 'newWord': err = E.newWord(S, seat, now); break;
    case 'clue': if (S.phase !== 'clue') return null; err = E.giveClues(S, seat, Array.isArray(msg.list) ? msg.list.map(String) : []); break;
    case 'takeBack': err = E.takeBack(S, seat); break;
    case 'link': case 'unlink': case 'agree':
      if (S.phase !== 'check') return null;
      if (seat !== checkSeat()) return `Only ${S.players[checkSeat()]?.name || 'the host'} can check for echoes.`;
      err = msg.t === 'link' ? E.link(S, seat, +msg.a, +msg.b) : msg.t === 'unlink' ? E.unlink(S, seat, +msg.a) : E.agree(S, seat, !!msg.on);
      break;
    case 'torch': err = E.torch(S, seat); break;
    case 'guess': if (S.phase !== 'guess') return null; err = E.guess(S, seat, String(msg.text || ''), awaySeats()); break;
    case 'judge': if (seat !== HS()) return 'Only the host decides that.'; err = E.judgeGuess(S, seat, !!msg.right); break;
    case 'skip':
      if (seat !== HS()) return 'Only the host can skip ahead.';
      if (S.phase === 'clue') E.toCheck(S, now, awaySeats());
      else if (S.phase === 'check') E.toGuess(S, now);
      else E.skipTurn(S, awaySeats());
      break;
    case 'addTime': if (seat !== HS()) return 'Only the host can add time.'; err = E.addTime(S, 30000, now); break;
    case 'next': if (seat !== HS()) return 'Only the host can go on.'; err = E.next(S, now, awaySeats()); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}

/* ───────── 🎓 practice round ─────────
   Two rounds on this device with pretend players (Leo, Ava and Sam), run by the same host code as a real room but with
   no network: first you're in the crew, then you're the explorer. The coach (pinochle/js/coach.js) says what to do.
   Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {} (pretend moves already scheduled), timers: [] }
const coach = new window.JGCoach({ name: '🦇 Echo Cave', avoid: '#stage', onExit: () => endPractice() });
const LESSON = [
  { explorer: 1, level: 'easy', word: 'penguin', clues: { 2: ['ice'], 3: ['ice'] }, guess: 'penguin' },
  { explorer: 0, level: 'easy', word: 'pizza', clues: { 1: ['cheese'], 2: ['slice'], 3: ['cheesy'] }, link: true },
];
const PINTRO = [
  { title: '🦇 Welcome to Echo Cave!', body: '<p>You’re all <b>one team</b>. Each round one player is the 🔦 <b>explorer</b>, lost in the dark, trying to guess a secret word.</p><p>Everyone else is the <b>crew</b>. Each of you shouts <b>one word</b> as a clue.</p>' },
  { title: '🔁 Watch out for echoes!', body: '<p>If two clues <b>match</b>, they echo and cancel out, and the explorer never hears them. So don’t shout the first word everyone would think of!</p><p>Let’s practice with <b>Leo</b> 🦁, <b>Ava</b> 🦋 and <b>Sam</b> 🐢.</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }, { name: 'Sam', emoji: '🐢' }], cfg: { clueTime: 0, checkTime: 0, guessTime: 0, laps: 1, torches: 1 } });
  S.total = LESSON.length; S.goal = 4; S.hostSeat = 0;
  ui = null;
  practiceRound(0);
}
function practiceRound(i) {
  const L = LESSON[i];
  E.startTurn(S, 0);
  Object.assign(S, { turn: i, explorer: L.explorer, phase: 'clue', level: L.level, word: L.word, slots: 1, endsAt: 0 });
  if (L.explorer === 0) S.phase = 'pick';
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; roundKey = ''; stageKey = ''; ui = then;
  render();
}
// The pretend players' moves, each once, a little after it's their turn.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length) return;
  const L = LESSON[S.turn], later = (key, ms, f) => { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); };
  if (S.phase === 'clue') { let ms = 1500; for (const [k, list] of Object.entries(L.clues)) { later(`c${S.turn}.${k}`, ms, () => handle(+k, { t: 'clue', list })); ms += 1200; } }
  if (S.phase === 'check') {
    if (L.link) later(`l${S.turn}`, 1500, () => handle(1, { t: 'link', a: 0, b: 2 }));
    let ms = L.link ? 3000 : 1500;
    for (const k of E.crew(S).filter((x) => x)) { later(`r${S.turn}.${k}`, ms, () => handle(k, { t: 'agree', on: true })); ms += 700; }
  }
  if (S.phase === 'guess' && L.guess) later(`g${S.turn}`, 4500, () => handle(L.explorer, { t: 'guess', text: L.guess }));
}
// The word is fixed in practice, and skipping isn't part of the lesson.
function practiceHandle(seat, msg) {
  if (msg.t === 'pick') { S.level = String(msg.level); if (!E.TUNNELS[S.level]) return 'Pick one of the tunnels.'; S.phase = 'clue'; pump(); return null; }
  if (msg.t === 'next') { if (S.phase === 'reveal' && S.turn + 1 < LESSON.length) practiceRound(S.turn + 1); return null; }
  if (['skip', 'addTime', 'pause', 'newWord'].includes(msg.t) && seat === 0) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const g = G(), L = g.last;
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (g.turn === 0) {
    if (g.phase === 'clue') {
      if (g.clues[0]) return { title: '⏳ Waiting for the crew', body: '<p>Ava and Sam are still thinking…</p>' };
      return drafts[0].trim()
        ? { title: '📣 Shout it!', body: '<p>Tap <b>📣 Shout</b> to send your clue.</p>', point: '[data-a="sendClue"]' }
        : { title: '📣 You’re in the crew', body: '<p>Leo has to guess <b>penguin</b>. Type <b>one word</b> to help.</p><p>“Ice” is good, but somebody else might say it too! Try something like <b>waddle</b> or <b>tuxedo</b>.</p>', point: '#clue0' };
    }
    if (g.phase === 'check') return g.ready[0] ? { title: '⏳ Nearly there', body: '<p>Leo hears the clues next.</p>' }
      : { title: '🔁 An echo!', body: '<p>Two people said <b>ice</b>, so both clues are gone.</p><p>If the game misses a match, the <b>host</b> (that’s you!) taps all the clues that match and crosses them out. This looks right, so tap <b>👍 Looks right</b>.</p>', point: '[data-a="agree"]' };
    if (g.phase === 'guess') return { title: '🤫 Leo is guessing…', body: '<p>Leo can only hear the clues with no echo. No hints!</p>' };
    return { title: '💎 Leo got it!', body: '<p>Easy words are worth <b>2 💎</b>. With no echoes at all there’s <b>1 extra</b>. A wrong guess drops 1.</p><p>Now it’s your turn to explore. Tap <b>▶️ Next round</b>.</p>', point: '[data-a="next"]' };
  }
  if (g.phase === 'pick') return { title: '🔦 You’re the explorer!', body: '<p>Pick a tunnel. Deeper words are harder, but worth more 💎. For now, any one is fine.</p>', point: '.tunnels' };
  if (g.phase === 'clue' || g.phase === 'check') return { title: '🙉 The crew is busy', body: '<p>They can see the secret word and you can’t. They’re writing clues and checking for echoes…</p>' };
  if (g.phase === 'guess') {
    if (g.torches && g.dark) return { title: '🔦 Light a torch', body: `<p>You can hear <b>${esc(g.cards.map((c) => c.text).join(', '))}</b>, but two clues echoed.</p><p>Tap <b>🔦 Light a torch</b> to bring one of them back. The whole crew shares the torches, so save them for when you’re stuck.</p>`, point: '[data-a="torch"]' };
    return { title: '💡 What is it?', body: '<p><b>Slice</b> and <b>cheese</b>… Type your guess, then tap <b>✅ Guess</b>.</p>', point: '#guessBox' };
  }
  return {
    title: L.how === 'right' ? '🎉 You found it!' : '🙂 It was pizza!', where: 'bottom',
    body: '<p>That’s Echo Cave! Collect enough 💎 together by the last round and the whole crew gets out.</p><p>To play for real you need <b>3 or more</b> people. Tap <b>🌐 Start a room</b> and share the code.</p>',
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
    await savePaused({ game: 'echo-cave', label: '🦇 Echo Cave', state, players: people, summary: `Round ${S.turn + 1} of ${S.total}` });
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

/* ───────── what I'm typing ───────── */
const rKey = () => (S ? `${S.id}.${S.turn}.${G().explorer === mySeat() ? '' : S.word}` : '');
function syncRound() {
  if (!S || roundKey === rKey()) return;
  roundKey = rKey();
  drafts = ['', '']; guessDraft = ''; picked = [];
}
function sendClue(quiet) {
  const g = G(), list = drafts.slice(0, g.slots).map((t) => E.clean(t, E.MAX_CLUE)).filter(Boolean);
  const bad = list.map((t) => E.badClue(t, g.word)).find(Boolean) || (list.length < g.slots && !quiet ? (g.slots === 2 ? 'Shout two different words!' : 'Type a clue first! 📣') : null);
  if (bad) { if (!quiet) toast(bad); else if (list.length) { const ok = list.filter((t) => !E.badClue(t, g.word)); if (ok.length) send({ t: 'clue', list: ok }); } return; }
  if (!list.length) return;
  send({ t: 'clue', list });
  document.activeElement?.blur?.();
}
function sendGuess() {
  const t = E.clean(guessDraft, E.MAX_GUESS);
  if (!E.plain(t)) { toast('Type your guess first! 💡'); return; }
  send({ t: 'guess', text: t });
  document.activeElement?.blur?.();
}
// My clock ran out: send what I have, so it still counts.
function timeUp() {
  const g = G(); if (!g || mySeat() == null) return;
  if (g.phase === 'clue' && amCrew(g) && !g.clues[mySeat()]) sendClue(true);
  else if (g.phase === 'guess' && amExplorer(g)) toast('⏰ Time’s up! Make your best guess.');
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
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => (S ? canJoinNow() : !!NET.lobby && NET.lobby.length < MAX_PLAYERS), onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = HS();
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, peerId: null });
      });
    } else {
      NET.cfg = { ...cfg, ...(takeOver?.cfg || {}) };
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

// Room for one more in a game that's going on? (Someone taken out or gone doesn't count, but keeps their seat.)
const canJoinNow = () => S.phase !== 'over' && S.players.length < 16 && S.players.filter((p) => !p.out && !p.away).length < MAX_PLAYERS;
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
  // a guest back on another device or browser: the same name, and nobody is in that seat
  if (k < 0) k = S.players.findIndex((p, j) => j !== HS() && p.away && !p.out && !p.userId && p.name.toLowerCase() === name.toLowerCase());
  if (k >= 0 && token) S.players[k].token = token;
  if (k < 0) {   // 🙋 someone new, in the middle of the game
    if (S.phase === 'over') return { error: 'This game just ended. Ask the host to tap ⚙️ Change settings, then join again.' };
    if (!canJoinNow()) return { error: `This game is full (${MAX_PLAYERS} players).` };
    const seat = E.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
    S.joined = true;   // ⏱ the game's length no longer fits its settings
    setTimeout(() => toast(`👋 ${name} joined the game!`), 0);
    return { seat };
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
  if (L.length < E.MIN_PLAYERS) { toast(`Echo Cave needs ${E.MIN_PLAYERS} or more players.`); return; }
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

// What each device gets: no join tokens; the word and all the clues only for the crew. While clues come in, the crew see
// only their own. The explorer (and a 👀 watcher) hears only the clues with no echo, and only once it's time to guess.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  delete v.used;
  v.done = Object.keys(S.clues).map(Number);
  if (!['reveal', 'over'].includes(v.phase)) {
    const inCrew = E.isCrew(S, seat);
    if (v.phase === 'clue') v.clues = inCrew && S.clues[seat] ? { [seat]: S.clues[seat] } : {};
    if (v.phase === 'guess') { v.dark = E.darkGroups(S).length; v.echoes = S.cards.filter((c) => c.group).length; }
    if (!inCrew) {
      v.word = ''; v.clues = {};
      v.cards = v.phase === 'guess' ? E.heard(S).map(({ seat: k, text, group }) => ({ seat: k, text, group: 0, lit: !!group })) : [];
      v.lit = [];
    }
  }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  if (v.phase === 'check') v.checker = checkSeat();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: what the explorer hears. Seat -1 is never in the crew, so viewFor(-1) has no secret word.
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
  S = null; roundKey = ''; ui = 'menu';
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
    id: S.id, gems: S.gems, goal: S.goal, won: S.won, rounds: S.history.length, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ p, k })).filter(({ p }) => !p.out)
      .map(({ p, k }) => ({ userId: p.userId || null, name: p.name, ...E.totals(S, k) })),
  };
  if (g.players.length < 2 || !S.history.some((h) => h.how !== 'skipped')) return;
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run echo-cave/supabase/echo_cave.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; stageKey = ''; render();
  try { await rpc('echo_cave_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('echo_cave_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('echo_cave_stats', { p: userId }) : null, rpc('echo_cave_leaderboard')]);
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
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🌞 times you got out (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.found} / ${s.explored}</b><span>🔦 words you found</span></div>
        <div class="stat"><b>${s.helped}</b><span>📣 words your clues helped find</span></div>
        <div class="stat"><b>${pct(s.heardPct)}</b><span>👂 of your clues didn’t echo</span></div>
        <div class="stat"><b>${s.bestGems ?? '—'}</b><span>💎 most gems in a game</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Out?</th><th>💎</th><th>Crew</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${r.won ? '🌞' : '🦇'}</td><td>${r.gems} / ${r.goal}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>🌞 Got out</th><th>🔦 Found</th><th>📣 Helped</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${p.found}</td><td>${p.helped}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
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
  const key = S ? `${S.turn}.${S.phase}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key; lastTick = -1;
  if (first || !S) return;
  if (S.phase === 'pick') { if (S.explorer === mySeat()) beep([523, 659], 0.25); }
  else if (S.phase === 'clue' || S.phase === 'guess') beep([392, 523], 0.3);
  else if (S.phase === 'check') beep([330, 330, 330], 0.2, 0.05, 0.18);   // an echo
  else if (S.phase === 'reveal') {
    beep(S.last?.how === 'right' ? [523, 659, 784, 1047] : [330, 262]);
  } else if (S.phase === 'over') beep(S.won ? [523, 659, 784, 1047, 1319] : [392, 330, 262], 0.3);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('echo-cave', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!(S.resumed || S.joined) });
  syncRound();
  const g = G();
  renderTop(g);
  renderBar(g);
  renderPlayers(g);
  renderStage(g);
  renderModal(g);
  renderMedia();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

const rNum = (g) => `Round ${g.turn + 1} of ${g.total}`;
function renderTop(g) {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (g) {
    const ex = amExplorer(g), who = esc(g.players[g.explorer]?.name);
    if (g.phase === 'pick') t = ex ? '🔦 You’re the explorer!' : `🔦 ${who} is picking a tunnel…`;
    else if (g.phase === 'clue') t = ex ? '🙉 The crew is thinking of clues…' : amCrew(g) ? `📣 Help ${who} with one word!` : '📣 Clues are coming in…';
    else if (g.phase === 'check') t = ex ? '🙉 The crew is checking for echoes…' : '🔁 Any echoes?';
    else if (g.phase === 'guess') t = ex ? '💡 What’s the word?' : `🤫 ${who} is guessing…`;
    else if (g.phase === 'reveal') t = `${rNum(g)} · 💎 ${g.gems}`;
    else t = g.won ? '🌞 The crew got out!' : '🦇 Lost in the cave';
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

const gemsHTML = (g) => `<div class="gems"><span>💎 ${g.gems}</span><div class="track"><i style="width:${Math.min(100, (100 * g.gems) / g.goal)}%"></i></div><span>🌞 ${g.goal}</span><span>🔦 ${g.torches}</span></div>`;
// The round, the gems and the clock.
let barKey = '';
function renderBar(g) {
  if (!g || g.phase === 'over') { $('bar').innerHTML = ''; barKey = ''; return; }
  const key = `${g.id}.${g.turn}.${g.phase}.${g.gems}.${g.torches}.${g.total}`;
  if (key !== barKey) {
    barKey = key;
    const q = `<div style="flex:1 1 300px;max-width:560px"><div class="center soft" style="font-size:15px;font-weight:800">${rNum(g)}</div>${gemsHTML(g)}</div>`;
    $('bar').innerHTML = g.phase === 'reveal' ? q : `${q}<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${phaseLabel(g)}</small></div><div class="tbar"><i id="tbar"></i></div></div>`;
  }
  updateClock();
}
const phaseLabel = (g) => ({ pick: '🕳️ Tunnel', clue: '📣 Clues', check: '🔁 Check', guess: '💡 Guess' }[g.phase] || '') + (g.endsAt ? '' : ' · no time limit');
function updateClock() {
  const el = $('tleft'); if (!el || !S) return;
  if (!timed()) { el.textContent = S.endsAt ? '⏰' : '∞'; $('tbar').style.width = '0%'; $('clock').classList.remove('hurry'); return; }
  const left = timeLeft(), total = phaseTime(S);
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000);
  if (sec !== lastTick) {
    const v = G(), me = mySeat();
    const mustAct = me != null && (amExplorer(v) ? ['pick', 'guess'].includes(v.phase) : v.phase === 'clue' ? !v.clues[me] : v.phase === 'check' && v.checker === me && !v.ready[me]);
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && mustAct) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) timeUp();
    lastTick = sec;
  }
}

function renderPlayers(g) {
  if (!g) { $('players').innerHTML = ''; return; }
  wantAvatars(g.players.map((p) => p.userId));
  const me = mySeat();
  $('players').innerHTML = g.players.map((p, k) => {
    const ex = k === g.explorer && g.phase !== 'over';
    const st = p.out ? 'out' : p.away ? '💤' : ex ? '🔦' : g.phase === 'clue' ? (g.done.includes(k) ? '✅' : '🤔') : g.phase === 'check' ? (k === g.checker ? '🔍' : '') : '';
    return `<div class="pl ${k === me ? 'me' : ''} ${ex ? 'explorer' : ''} ${p.out ? 'out' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${mediaTags(p)}</span><span class="st">${st}</span></div>`;
  }).join('');
}

const wordHTML = (g, small) => `<div class="word"><small>${small}</small><b>${esc(g.word)}</b></div>`;
const darkHTML = (big, small) => `<div class="word dark"><b>${big}</b><small>${small}</small></div>`;
const shout = (g, c, { tap = -1, on = false, echo = !!c.group && !c.lit } = {}) => {
  const inner = `<b>${esc(c.text)}</b><small>${c.lit ? '🔦 ' : echo ? '🔁 ' : ''}${esc(nameOf(g, c.seat))}</small>`, cls = `sh ${echo ? 'echo' : ''} ${on ? 'on' : ''} ${c.lit ? 'lit' : ''}`;
  return tap >= 0 ? `<button class="${cls}" data-a="echo" data-v="${tap}">${inner}</button>` : `<div class="${cls}">${inner}</div>`;
};
// The middle of the screen. Only redrawn when something in it changes, so typing isn't interrupted.
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; return; }
  const me = mySeat(), ex = amExplorer(g), crew = amCrew(g), who = esc(g.players[g.explorer]?.name);
  let h = '', focus = '';
  if (g.phase === 'pick') {
    h = ex ? `<p class="lead">Which tunnel will you explore?</p><div class="tunnels">${Object.entries(E.TUNNELS).map(([k, t]) => `<button class="tun ${k}" data-a="pick" data-v="${k}"><span>${'💎'.repeat(t.gems)}</span>${t.name}<small>${{ easy: 'like “cookie”', tricky: 'like “lantern”', deep: 'like “courage”' }[k]}</small></button>`).join('')}</div><p class="hint">Deeper words are harder to guess, but worth more 💎.</p>`
      : `${caveSVG()}<div class="wait">🔦 <b>${who}</b> is picking a tunnel…</div>`;
    if (isHost() && !ex) h += hostTools(g, '⏭️ Skip their turn');
  } else if (g.phase === 'clue') {
    const mine = g.clues[me];
    if (!crew) h = `${darkHTML('🙉 ???', `${E.TUNNELS[g.level].name} tunnel · worth ${E.TUNNELS[g.level].gems} 💎`)}<div class="wait">The crew is thinking of clues…<br><span class="soft">${ex ? 'No peeking at their screens!' : ''}</span></div>`;
    else if (mine) h = `${wordHTML(g, `${who} has to guess`)}<div class="shouts">${mine.map((text) => shout(g, { text, seat: me })).join('')}</div><div class="wait soft">⏳ Waiting for the others…</div><div class="row"><button class="btn gray small" data-a="takeBack">✏️ Change it</button></div>`;
    else {
      focus = 'clue0';
      h = `${wordHTML(g, `${who} has to guess`)}
        ${Array.from({ length: g.slots }, (_, i) => `<div class="clueRow"><input id="clue${i}" value="${esc(drafts[i])}" maxlength="${E.MAX_CLUE}" placeholder="${g.slots === 2 ? (i ? 'Your second word…' : 'Your first word…') : 'One word…'}" autocomplete="off" autocapitalize="none" enterkeyhint="send">${i === g.slots - 1 ? '<button class="btn go" data-a="sendClue">📣 Shout</button>' : ''}</div>`).join('')}
        <p class="hint">🔁 If someone else shouts the same thing, both clues are lost. Be helpful, but be different!</p>
        ${g.done.length ? '' : '<div class="row" style="margin-top:4px"><button class="btn gray small" data-a="newWord">🔀 We don’t know this word</button></div>'}`;
    }
    if (isHost()) h += hostTools(g, '⏭️ Go on with these clues');
  } else if (g.phase === 'check') {
    if (!crew) h = `${darkHTML('🔁 …🔁 …🔁', 'Checking for echoes')}<div class="wait">You’ll hear the clues in a moment…</div>`;
    else {
      picked = picked.filter((i) => g.cards[i]);
      const mine = g.checker === me, judge = esc(g.players[g.checker]?.name || 'The host'), echoes = g.cards.filter((c) => c.group).length;
      h = `${wordHTML(g, 'The secret word')}
        <p class="lead">${mine && picked.length ? (picked.length === 1 ? 'Now tap every clue that matches it' : 'Tap more, or cross them out') : echoes ? `🔁 ${echoes} clues echoed` : '✨ No echoes so far!'}</p>
        <div class="shouts">${g.cards.map((c, i) => shout(g, c, { tap: mine ? i : -1, on: mine && picked.includes(i) })).join('')}</div>
        ${!mine ? `<div class="wait">🔍 <b>${judge}</b> is checking for matches…<br><span class="soft">See one they missed? Tell them!</span></div>` : `<div class="row">${picked.length ? `<button class="btn gold big2" data-a="crossOut" ${picked.length > 1 ? '' : 'disabled'}>🔁 Cross out ${picked.length > 1 ? `these ${picked.length}` : 'matches'}</button><button class="btn gray" data-a="unpick">✖ Cancel</button>`
          : '<button class="btn go big2" data-a="agree" data-v="1">👍 Looks right</button>'}</div>
        <p class="hint">${me === g.hostSeat ? '' : '🔍 The host is exploring, so you check this round. '}Same thing, or the same word spelled wrong? Tap all the clues that match, 2 or more, then cross them out. Tap a crossed-out clue to bring it back.</p>`}`;
    }
    if (isHost()) h += hostTools(g, '⏭️ Go on now');
  } else if (g.phase === 'guess') {
    const none = '<p class="lead">😮 Every clue echoed away!</p>';
    if (ex) {
      focus = 'guessBox';
      h = `<p class="lead">${g.cards.length ? 'Out of the dark you hear…' : ''}</p>${g.cards.length ? `<div class="shouts">${g.cards.map((c) => shout(g, c)).join('')}</div>` : none}
        <div class="clueRow"><input id="guessBox" value="${esc(guessDraft)}" maxlength="${E.MAX_GUESS}" placeholder="The word is…" autocomplete="off" autocapitalize="none" enterkeyhint="send"><button class="btn go" data-a="sendGuess">✅ Guess</button></div>
        ${g.dark ? `<div class="row"><button class="btn gold" data-a="torch" ${g.torches ? '' : 'disabled'}>🔦 Light a torch (${g.torches} left)</button></div>` : ''}
        <p class="hint">${g.echoes ? `🔁 ${g.echoes} clues echoed. ` : '✨ No echoes: 1 extra 💎 if you’re right! '}You get one guess. Wrong drops 1 💎.</p>`;
    } else if (crew) h = `${wordHTML(g, `${who} has to guess`)}<div class="shouts">${g.cards.map((c, i) => shout(g, { ...c, lit: g.lit.includes(i) })).join('')}</div><div class="wait">${g.players[g.explorer].away ? `💤 ${who} lost the connection. Waiting for them to come back…` : '🤫 No hints!'}</div>`;
    else h = `${darkHTML('???', 'What could it be?')}${g.cards.length ? `<div class="shouts">${g.cards.map((c) => shout(g, c)).join('')}</div>` : none}`;
    if (isHost() && !ex) h += hostTools(g, '⏭️ Skip their guess');
  } else h = g.phase === 'reveal' ? revealHTML(g) : overHTML(g);
  const key = `${g.id}.${g.turn}.${g.phase}|${h}`;
  // a new key while I'm typing in the same box (someone else finished): keep the words and the cursor
  if (key.replace(/ value="[^"]*"/g, '') === stageKey) return;
  const el = document.activeElement, typing = el && box.contains(el) && el.id ? [el.id, el.selectionStart] : null;
  stageKey = key.replace(/ value="[^"]*"/g, '');
  box.innerHTML = h;
  if (typing && $(typing[0])) { $(typing[0]).focus(); try { $(typing[0]).setSelectionRange(typing[1], typing[1]); } catch (e) { /* */ } }
  else if (focus) setTimeout(() => { const b = $(focus); if (b && document.activeElement !== b && !$('overlay').classList.contains('show') && matchMedia('(pointer:fine)').matches) b.focus(); }, 50);
}

function hostTools(g, skipLabel) {
  return `<div class="row"><button class="btn gray small" data-a="skip">${skipLabel}</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}
const HOW = { right: '🎉 Found it!', wrong: '🙈 Not this time', pass: '⏭️ Guess skipped', skipped: '⏭️ Round skipped' };
function revealHTML(g) {
  const L = g.last, last = g.turn + 1 >= g.total, name = esc(nameOf(g, L.explorer));
  return `<div class="big4">${HOW[L.how]} ${L.gain ? `<span style="color:var(--gem)">${L.gain > 0 ? '+' : '−'}${Math.abs(L.gain)} 💎</span>` : ''}</div>
    ${L.word ? `<div class="word"><small>The secret word</small><b>${esc(L.word)}</b></div>` : ''}
    ${L.guess ? `<p class="lead">${name} guessed “${esc(L.guess)}”${L.judged != null ? ' <small class="soft">(the host decided)</small>' : ''}</p>` : ''}
    ${L.bonus ? '<p class="hint">✨ Nothing echoed: 1 extra 💎!</p>' : ''}
    ${L.cards.length ? `<div class="shouts">${L.cards.map((c) => shout(g, c)).join('')}</div>` : ''}
    ${isHost() && ['right', 'wrong'].includes(L.how) ? `<div class="row"><button class="btn gray small" data-a="judge" data-v="${L.how === 'wrong' ? 1 : 0}">${L.how === 'wrong' ? '👍 That’s right, count it' : '👎 That’s not it, don’t count it'}</button></div>` : ''}
    ${isHost() ? `<div class="row"><button class="btn go big2" data-a="next">${last ? '🌞 See how we did' : '▶️ Next round'}</button></div>` : `<p class="soft center">⏳ Waiting for the host${last ? ' to show the end' : ' to go on'}…</p>`}`;
}
function totalsHTML(g) {
  return `<div class="ranks">${g.players.map((p, k) => { const t = E.totals(g, k); return `<div class="rank"><span><span class="av">${pAvatar(p)}</span> ${esc(nameOf(g, k))}</span><small>🔦 found ${t.found} of ${t.explored} · 📣 helped ${t.helped}</small></div>`; }).join('')}</div>`;
}
function overHTML(g) {
  const r = E.rating(g);
  let h = `<div class="trophy">${r.ico}</div><h2 class="center">${r.text}</h2><div class="big4">💎 ${g.gems} <small class="soft">of ${g.goal} needed</small></div>${totalsHTML(g)}`;
  h += reportNote();
  h += '<div class="row"><button class="btn gold big2" data-a="report">📄 See the report</button><button class="btn" data-a="pdf">🖨️ Save as PDF</button></div>';
  if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
  h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  return h;
}
// The picture on the start screen: a cave mouth with crystals, a lantern and shouts fading into the dark.
function caveSVG() {
  const gem = (x, y, s, c) => `<path d="M${x} ${y} l${s} ${-s * 2.4} l${s} ${s * 2.4} z" fill="${c}"/><path d="M${x + s} ${y - s * 2.4} l${s} ${s * 2.4} h${-s} z" fill="#fff" opacity=".25"/>`;
  return `<svg class="cave" viewBox="0 0 360 150" aria-hidden="true"><rect width="360" height="150" fill="#5a4391"/>
    <path d="M0 150 V40 Q40 5 90 22 T180 8 T280 24 T360 30 V150 Z" fill="#33255f"/><path d="M60 150 Q60 34 180 34 T300 150 Z" fill="#120b26"/>
    <g fill="none" stroke="#ffc857" stroke-width="4" stroke-linecap="round"><path d="M142 78 q10 14 0 28" opacity=".9"/><path d="M156 70 q17 22 0 44" opacity=".5"/><path d="M170 62 q24 30 0 60" opacity=".22"/></g>
    <circle cx="112" cy="112" r="34" fill="#ffc857" opacity=".2"/><rect x="104" y="98" width="16" height="24" rx="5" fill="#ffc857"/><path d="M104 98 q8 -14 16 0" fill="none" stroke="#fff8e7" stroke-width="3"/><rect x="101" y="120" width="22" height="6" rx="3" fill="#8a6d1f"/>
    ${gem(228, 150, 11, '#5eead4')}${gem(246, 150, 16, '#38d9a9')}${gem(272, 150, 9, '#da77f2')}${gem(18, 150, 13, '#da77f2')}${gem(326, 150, 13, '#4dabf7')}
    <path d="M206 62 q10 -14 20 0 q10 -14 20 0 q-8 0 -12 8 q-4 -5 -8 0 q-4 -5 -8 0 q-4 -8 -12 -8 z" fill="#8f7ac9"/></svg>`;
}

/* ───────── the report (on screen, and printed or saved as a PDF) ───────── */
function reportHTML(g) {
  const P = (k) => esc(g.players[k]?.name || '?');
  const when = new Date(g.endedAt || Date.now()).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
  let h = `<div class="rep"><h1>🦇 Echo Cave</h1>
    <p class="rmeta">${esc(when)} · ${g.players.length} players · ${g.history.length} round${g.history.length === 1 ? '' : 's'}${g.online?.code ? ` · room ${esc(g.online.code)}` : ''}</p>
    <p class="rwin">${g.won ? '🌞 The crew got out' : '🦇 The crew didn’t make it out'} with <b>${g.gems}</b> 💎 (${g.goal} needed)</p>
    <table class="rt"><thead><tr><th>Player</th><th>🔦 Words found</th><th>📣 Words helped</th><th>👂 Clues heard</th></tr></thead><tbody>
    ${g.players.map((_, k) => { const t = E.totals(g, k); return `<tr><td>${P(k)}</td><td>${t.found} of ${t.explored}</td><td>${t.helped}</td><td>${t.heard} of ${t.clues}</td></tr>`; }).join('')}</tbody></table>`;
  g.history.forEach((t, i) => {
    h += `<div class="rq"><h2>Round ${i + 1}: ${t.word ? esc(t.word) : 'no word'}</h2><p class="rmeta">${P(t.explorer)} explored${t.level ? ` the ${E.TUNNELS[t.level].name} tunnel` : ''}</p>
      <p class="rqt">${HOW[t.how]}${t.guess ? ` “${esc(t.guess)}”` : ''}${t.gain ? ` (${t.gain > 0 ? '+' : '−'}${Math.abs(t.gain)} 💎)` : ''}</p>
      ${t.cards.length ? `<table class="rt"><tbody>${t.cards.map((c) => `<tr><td>${P(c.seat)}</td><td><b>${esc(c.text)}</b></td><td>${c.lit ? '🔦 brought back' : c.group ? '🔁 echoed' : 'heard'}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
  });
  return `${h}</div>`;
}
function printReport() {
  const g = G(); if (!g || !g.history) return;
  $('print').innerHTML = reportHTML(g);
  const old = document.title;
  document.title = `Echo Cave ${new Date(g.endedAt || Date.now()).toISOString().slice(0, 10)}`;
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
  else if (ui === 'confirmSkip' && g?.phase === 'guess') h = `<h2>⏭️ Skip this guess?</h2><p>Everyone will see the secret word, and <b>${esc(g.players[g.explorer].name)}</b> doesn’t get to guess.</p><div class="row"><button class="btn go" data-a="close">↩️ Keep waiting</button><button class="btn red" data-a="skipGuess">⏭️ Skip it</button></div>`;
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
    <p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them. They can come back with the code.</p>
    ${S && S.phase !== 'over' ? '<p>🙋 <b>Someone new?</b> They can join right now with this code. They get turns too, so a few rounds are added.</p>' : ''}
    ${rows}<div class="row"><button class="btn" data-a="share">📤 Share link</button><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `${caveSVG()}<h2 class="title">🦇 Echo Cave</h2><p class="soft">Shout one word to guide your friend out. If two of you shout the same thing, it echoes away!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>3 to ${MAX_PLAYERS} players, each on their own device</small></button>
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
const TORCHES = [0, 1, 2, 3, 5];

// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  clueTime: 'How long the crew has to shout a clue. When time runs out, the clues that are in go to the explorer. “No limit” means the game waits for everyone.',
  checkTime: 'How long the host has to look over the clues and cross out any matches the game missed. It goes on as soon as they tap 👍.',
  guessTime: 'How long the explorer has to guess. When time runs out, they’re told to make their best guess. The round doesn’t end until they do.',
  torches: 'A torch brings one echoed clue back, so the explorer can hear it. The whole crew shares them for the whole game. Fewer torches is harder.',
  laps: 'How many times everyone gets a turn to be the explorer. More times around means more rounds and a longer game.',
};
function settingsHTML(c, edit, people) {
  const rounds = Math.max(E.MIN_PLAYERS, people) * c.laps;
  const note = `💎 Collect ${rounds * 2} gems together in ${rounds} rounds to get out.`;
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '📣 Time for clues', value: secs(c.clueTime), text: CFG_HELP.clueTime },
      { label: '🔁 Time to check', value: secs(c.checkTime), text: CFG_HELP.checkTime },
      { label: '💡 Time to guess', value: secs(c.guessTime), text: CFG_HELP.guessTime },
      { label: '🔦 Torches', value: c.torches, text: CFG_HELP.torches },
      { label: '🗺️ Times around', value: `${c.laps} (${rounds} rounds)`, text: CFG_HELP.laps },
    ])}<p class="soft" style="font-size:15px">${note}</p></div>`;
  }
  const times = (l) => l.map((v) => [v, v ? secs(v) : '∞ No limit']);
  return `<div class="settings">
    <p class="soft" style="font-size:15px">${note}</p>
    <div class="step"><span>${tip('📣 Time for clues', CFG_HELP.clueTime)}</span>${seg(times([30, 60, 90, 120, 0]), c.clueTime, 'cfgClue')}</div>
    <div class="step"><span>${tip('🔁 Time to check', CFG_HELP.checkTime)}</span>${seg(times([30, 45, 90, 0]), c.checkTime, 'cfgCheck')}</div>
    <div class="step"><span>${tip('💡 Time to guess', CFG_HELP.guessTime)}</span>${seg(times([30, 60, 90, 120, 0]), c.guessTime, 'cfgGuess')}</div>
    <div class="step"><span>${tip('🔦 Torches', CFG_HELP.torches)}</span>${seg(TORCHES.map((n) => [n, String(n)]), c.torches, 'cfgTorches')}</div>
    <p class="soft" style="font-size:14px">During the game you can always ⏭️ go on without waiting, ➕ add time, or take someone out from 👥.</p>
    <div class="step"><span>${tip('🗺️ Times around', CFG_HELP.laps)}</span>${seg([[1, '1'], [2, '2'], [3, '3']], c.laps, 'cfgLaps')}<span class="soft">= ${rounds} rounds</span></div>
  </div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
function lengthGuess(c, players) {
  const part = (usual, limit) => (limit ? Math.min(usual, limit * 0.8) : usual);
  const roundSec = 8 + part(35, c.clueTime) + part(15, c.checkTime) + part(25, c.guessTime) + 12;
  const rounds = Math.max(E.MIN_PLAYERS, players) * (c.laps || 1);
  return {
    minutes: (rounds * roundSec + 20) / 60, players,
    key: `clue=${c.clueTime || 0}|check=${c.checkTime || 0}|guess=${c.guessTime || 0}|laps=${c.laps || 1}`,
    how: `About ${rounds} rounds of about ${Math.round(roundSec)} seconds each with ${Math.max(E.MIN_PLAYERS, players)} players. Everyone explores ${c.laps === 1 ? 'once' : `${c.laps} times`}.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`).join('');
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Echo Cave</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('echo-cave', lengthGuess(c, L.length))}
    ${settingsHTML(c, host, L.length)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= E.MIN_PLAYERS ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < E.MIN_PLAYERS ? `<p class="soft">⏳ Waiting for ${E.MIN_PLAYERS - L.length} more to join…</p>` : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>You’re all on <b>one team</b>, trying to get out of the cave.</p>
  <p>🔦 Each round one player is the <b>explorer</b>. They pick a tunnel: <b>Easy</b> (2 💎), <b>Tricky</b> (3 💎) or <b>Deep</b> (4 💎). There’s a secret word inside, and they can’t see it.</p>
  <p>📣 Everyone else is the <b>crew</b>. You see the word and shout <b>one word</b> as a clue, without seeing the others’. With only 3 players, shout two each.</p>
  <p>🔁 <b>Matching clues echo and cancel out!</b> So think of something helpful that nobody else will say. The game finds most matches, and the <b>host</b> checks for others. (When the host is the explorer, the next player checks.)</p>
  <p>💡 The explorer hears only the clues that are left, and gets <b>one guess</b>.</p>
  <h3>🔦 Torches</h3>
  <p>The crew shares a few torches. The explorer can light one to bring an echoed clue back.</p>
  <h3>💎 Gems</h3>
  <p><b>Right:</b> the tunnel’s gems, and <b>+1</b> if nothing echoed. <b>Wrong:</b> drop 1.  Get 2 💎 for every round in the game and you’re out!</p>
  <h3>🙅 Not allowed as a clue</h3>
  <p>The secret word or part of it, more than one word, or made-up words. Is a guess right but said another way? Only the <b>host</b> decides if a guess counts.</p>
  <h3>🙋 Joining late</h3>
  <p>Anyone can join in the middle of a game with the room code. They get turns too, so a few rounds (and 2 💎 each to the goal) are added.</p>
  <h3>🧑‍✈️ For the host</h3>
  <p>Pick time limits (or no limit) in the lobby. During the game you can always ⏭️ go on without waiting, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'pick': send({ t: 'pick', level: v }); return;
    case 'newWord': send({ t: 'newWord' }); return;
    case 'sendClue': sendClue(); return;
    case 'takeBack': send({ t: 'takeBack' }); return;
    case 'agree': send({ t: 'agree', on: !!n }); return;
    case 'torch': send({ t: 'torch' }); return;
    case 'sendGuess': sendGuess(); return;
    case 'judge': send({ t: 'judge', right: !!n }); return;
    case 'echo': {   // check: tap an echo to bring it back, or all the clues that match
      const g = G();
      if (!g.cards[n]) return;
      if (picked.includes(n)) picked = picked.filter((i) => i !== n);
      else if (!picked.length && g.cards[n].group) send({ t: 'unlink', a: n });
      else picked = [...picked, n];
      render(); return;
    }
    case 'unpick': picked = []; render(); return;
    case 'crossOut': {   // all of them become one echo (joined to the first, one at a time)
      const cards = G().cards.map((c) => ({ ...c })), [first, ...rest] = picked;
      picked = [];
      for (const b of rest) if (!cards[first].group || cards[b].group !== cards[first].group) send({ t: 'link', a: first, b });
      render(); return;
    }
    case 'skip':
      if (S?.phase === 'guess') { ui = 'confirmSkip'; render(); return; }   // it shows the word: ask first
      send({ t: 'skip' }); return;
    case 'skipGuess': ui = null; if (S?.phase === 'guess') send({ t: 'skip' }); else render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Echo Cave', text: `Join my Echo Cave game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'cfgClue': case 'cfgCheck': case 'cfgGuess': case 'cfgTorches': case 'cfgLaps': {
      if (!isHost()) return;
      const c = NET.cfg;
      c[{ cfgClue: 'clueTime', cfgCheck: 'checkTime', cfgGuess: 'guessTime', cfgTorches: 'torches', cfgLaps: 'laps' }[a]] = n;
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
  if (t.id === 'clue0' || t.id === 'clue1') { drafts[+t.id.slice(4)] = t.value; if (practice) coach.show(practiceTip()); return; }
  if (t.id === 'guessBox') { guessDraft = t.value; return; }
  const f = t.dataset.f;
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'clue0' && $('clue1')) { e.preventDefault(); $('clue1').focus(); return; }
  if (t.id === 'clue0' || t.id === 'clue1') { e.preventDefault(); sendClue(); return; }
  if (t.id === 'guessBox') { e.preventDefault(); sendGuess(); return; }
  const f = t.dataset?.f;
  if (f === 'code') act('join');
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
window.__ec = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), get practice() { return practice; } };
