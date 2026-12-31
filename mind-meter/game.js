// Mind Meter: screens, controls and online play. The rules live in engine.js (window.MindMeterEngine),
// the built-in cards in cards.js (window.MM_CARDS).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS with a room code
// (like the Family Game). Sign-in (optional) uses the same accounts as Pinochle, for avatars and
// stats (mind-meter/supabase/mind_meter.sql; the Leaderboard page reads mind_meter_leaderboard()).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { usageGame } from '../pinochle/js/usage.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no needle, never the clue giver, never the secret 🎯).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { mindMeterChallenges, MMC_CSS } from './duel.js';   // 📬 take-turns challenges with a friend
const GAME_TAG = gameNameTag('🎯 Mind Meter'); // shown at the top of what ☰ opens and of the waiting room

const E = window.MindMeterEngine;
let challenges = null;   // 📬 set up at the bottom
const ONLINE_KEY = 'mindMeter.online.v1', CFG_KEY = 'mindMeter.setup', NAME_KEY = 'mindMeter.name', TOKEN_KEY = 'mindMeter.token';
const DONE_KEY = 'mindMeter.reported', PENDING_KEY = 'mindMeter.pendingReports';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 10;
// Each player's needle color (by seat).
const PAL = ['#e03131', '#7048e8', '#2f9e44', '#f08c00', '#1c7ed6', '#d6336c', '#0ca678', '#5c940d', '#ae3ec9', '#495057'];
const colorOf = (k) => PAL[k % PAL.length];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const DEFAULT_CFG = { mode: 'solo', clueTime: 90, guessTime: 60, laps: 1 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false, ownL: '', ownR: '', showOwn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player
// (no target unless you're the clue giver, no one else's needle while guessing alone).
let S = null;
let clueDraft = '';                       // the clue as the clue giver types it
let needle = 50, touched = false, dragging = false, roundKey = ''; // my needle (solo), or the team needle as I drag it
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
foldPlayers('mind-meter');   // 👥 the players strip folds into one button on small screens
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
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (g, k) => (k === mySeat() ? 'You' : g.players[k].name);
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
const team = (g) => g.cfg.mode === 'team';
const amGiver = (g) => g.giver === mySeat();

/* ───────── clocks ───────── */
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => endsAt() - Date.now();
const timed = () => !!(S && ['clue', 'guess'].includes(S.phase) && S.endsAt > 0);
const phaseTime = (g) => (g.phase === 'clue' ? g.cfg.clueTime : g.cfg.guessTime) * 1000;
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
  const now = Date.now(), away = awaySeats(), grace = 1500; // let the last clue or guesses arrive
  if (S.phase === 'clue') {
    if ((S.endsAt && now >= S.endsAt + grace) || away.includes(S.giver)) { E.skipTurn(S, away); pump(); }
  } else if (S.phase === 'guess') {
    if (S.endsAt && now >= S.endsAt + grace) { E.reveal(S, away); pump(); }
    else if (E.allGuessed(S, away) && !endTimer) endSoon(() => S.phase === 'guess' && E.allGuessed(S, awaySeats()), () => E.reveal(S, awaySeats()));
  }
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
    case 'card': err = E.newCard(S, seat); break;
    case 'own': err = E.ownCard(S, seat, String(msg.l || ''), String(msg.r || '')); break;
    case 'clue': err = E.giveClue(S, seat, String(msg.text || ''), now); break;
    case 'guess': if (S.phase !== 'guess') return null; err = E.guess(S, seat, msg.v == null ? null : +msg.v); break;
    case 'move': if (S.phase !== 'guess') return null; err = E.move(S, seat, +msg.v); break;
    case 'agree': if (S.phase !== 'guess') return null; err = E.agree(S, seat, !!msg.on); break;
    case 'skip':
      if (seat !== HS()) return 'Only the host can skip ahead.';
      if (S.phase === 'clue') E.skipTurn(S, awaySeats());
      else if (S.phase === 'guess') E.reveal(S, awaySeats());
      break;
    case 'addTime': if (seat !== HS()) return 'Only the host can add time.'; err = E.addTime(S, 30000, now); break;
    case 'next': if (seat !== HS()) return 'Only the host can go on.'; err = E.next(S, now, awaySeats()); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}

/* ───────── 🎓 practice round ─────────
   Two rounds on this device with pretend players (Leo and Ava), run by the same host code as a real room but with
   no network: first Leo gives a clue and you guess, then you give a clue and they guess. The coach
   (pinochle/js/coach.js) says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {} (pretend moves already scheduled), timers: [] }
const coach = new window.JGCoach({ name: '🎯 Mind Meter', avoid: '#stage .meter, #stage .row, #stage .clueRow, #bar', onExit: () => endPractice() });
const LESSON = [
  { giver: 1, left: 'Cold', right: 'Hot', target: 82, clue: 'Hot chocolate ☕', guesses: { 2: 74 } },
  { giver: 0, left: 'Tiny', right: 'Huge', target: 22, guesses: { 1: 25, 2: 11 } },
];
const PINTRO = [
  { title: '🎯 Welcome to Mind Meter!', body: '<p>The meter has two opposite ends, like <b>Cold ↔ Hot</b>.</p><p>Each round, one player is the <b>clue giver</b>. Only they can see a secret 🎯 <b>spot</b> on the meter, and they give a clue that fits right there.</p><p>Everyone else turns a needle to guess where the spot is.</p>' },
  { title: 'Let’s practice!', body: '<p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players.</p><p>First Leo gives a clue and you guess. Then it’s your turn to give one!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], cfg: { mode: 'solo', clueTime: 0, guessTime: 0, laps: 1 } });
  S.total = LESSON.length; S.hostSeat = 0;
  ui = null;
  practiceRound(0);
}
function practiceRound(i) {
  const L = LESSON[i];
  Object.assign(S, { turn: i, giver: L.giver, phase: 'clue', card: { left: L.left, right: L.right, i: null, own: false }, target: L.target,
    clue: '', guesses: {}, team: { v: 50, ready: {}, by: null }, last: null, endsAt: 0 });
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; clueDraft = ''; roundKey = ''; stageKey = ''; ui = then;
  render();
}
// The pretend players' moves, each once, a little after it's their turn.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length) return;
  const L = LESSON[S.turn], later = (key, ms, f) => { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); };
  if (S.phase === 'clue' && L.clue) later(`clue${S.turn}`, 4500, () => handle(L.giver, { t: 'clue', text: L.clue }));
  if (S.phase === 'guess') {
    let ms = 2500;
    for (const [k, v] of Object.entries(L.guesses)) { later(`g${S.turn}.${k}`, ms, () => handle(+k, { t: 'guess', v })); ms += 2200; }
  }
}
// Host actions in practice: Next goes to the next lesson round; skipping isn't part of the lesson.
function practiceHandle(seat, msg) {
  if (msg.t === 'next') {
    if (S.phase !== 'reveal') return 'Not yet.';
    if (S.turn + 1 < LESSON.length) { practiceRound(S.turn + 1); return null; }
    return null;
  }
  if (['skip', 'addTime', 'pause'].includes(msg.t) && seat === 0) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const g = G(), me = 0, L = g.last;
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (g.turn === 0) {
    if (g.phase === 'clue') return { title: '🤔 Leo is thinking…', body: '<p>Only <b>Leo</b> can see where the 🎯 spot is. Leo is thinking of a clue that fits right there…</p>' };
    if (g.phase === 'guess') {
      if (g.guesses[me] == null) {
        return touched
          ? { title: '🔒 Lock it in', body: '<p>Happy with your needle? Tap <b>🔒 Lock it in</b>.</p><p>You can drag it again first if you like.</p>', point: '#lockBtn' }
          : { title: `Leo says: “${esc(g.clue)}”`, body: '<p>Hot chocolate is <b>very hot</b>, so the spot is probably near the <b>Hot</b> end. But is it <i>all</i> the way?</p><p>👆 <b>Drag the needle</b> to where you think the 🎯 is.</p>', point: '#stage .meter.live svg' };
      }
      return { title: '⏳ Waiting for Ava', body: '<p>Nice! Ava is still turning her needle. When everyone has locked in, the answer shows.</p>' };
    }
    if (g.phase === 'reveal') {
      const p = L.pts[me];
      return { title: p >= 3 ? '🎉 Great guess!' : '👀 There’s the answer!', point: '[data-a="next"]',
        body: `<p>You got <b>+${p}</b>. The closer your needle is to the middle of the 🎯, the more points: <b>4</b> for a bullseye, then 3, 2, 1.</p><p>Leo, the clue giver, gets the <b>average</b> of everyone’s points, so good clues pay off!</p><p>Tap <b>▶️ Next round</b>.</p>` };
    }
  }
  if (g.phase === 'clue') {
    return clueDraft.trim()
      ? { title: '✅ Send your clue', body: `<p>“${esc(clueDraft.trim())}”: nice! Tap <b>✅ Send</b>.</p>`, point: '[data-a="sendClue"]' }
      : { title: '💬 Your turn to give a clue!', point: '#clueBox',
        body: '<p>Now <b>you</b> can see the 🎯 spot. It’s on the <b>Tiny</b> side, but not all the way.</p><p>Think of something a little small, like <b>“a cat”</b> 🐱 or <b>“a shoe”</b> 👟. Type it in the box.</p><p>💡 Say a thing, not a number!</p>' };
  }
  if (g.phase === 'guess') return { title: '🤐 No hints!', body: '<p>Leo and Ava are turning their needles to match your clue. Clue givers aren’t allowed to help!</p>' };
  return {
    title: '🎉 That’s Mind Meter!', where: 'bottom',
    body: `<p>You got the <b>average</b> of Leo’s and Ava’s points: <b>+${L.pts[me]}</b>.</p><p>In a real game everyone takes a turn giving clues, and the most points wins. There’s also a 🤝 <b>One team</b> mode, where everyone turns one needle together.</p><p>To play for real, tap <b>🌐 Start a room</b> and share the code.</p>`,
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
    await savePaused({ game: 'mind-meter', label: '🎯 Mind Meter', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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

/* ───────── my clue and my needle ───────── */
const rKey = () => (S ? `${S.id}.${S.turn}` : '');
function syncRound() {
  if (!S || roundKey === rKey()) return;
  roundKey = rKey();
  clueDraft = ''; touched = false; dragging = false;
  form.showOwn = false;
  const g = G();
  needle = team(g) ? g.team.v : (g.guesses?.[mySeat()] ?? 50);
}
function sendClue() {
  const t = E.clean(clueDraft, E.MAX_CLUE);
  if (!t) { toast('Type a clue first! 💬'); return; }
  send({ t: 'clue', text: t });
  document.activeElement?.blur?.();
}
function lockIn() { touched = false; send({ t: 'guess', v: needle }); }
// My clock ran out: send what I have, so it still counts.
function timeUp() {
  const g = G(); if (!g || mySeat() == null) return;
  if (g.phase === 'clue' && amGiver(g) && E.clean(clueDraft, E.MAX_CLUE)) sendClue();
  else if (g.phase === 'guess' && !team(g) && !amGiver(g) && touched && g.guesses?.[mySeat()] !== needle) lockIn();
}

/* ───────── the meter (a half-circle dial; 0 is the left end, 100 the right) ───────── */
const CX = 100, CY = 100, R = 92;
const pol = (v, r = R) => { const a = Math.PI * (1 - v / 100); return [CX + r * Math.cos(a), CY - r * Math.sin(a)]; };
const f2 = (n) => n.toFixed(2);
function wedge(a, b, fill) {
  a = Math.max(0, a); b = Math.min(100, b);
  if (b <= a) return '';
  const [x1, y1] = pol(a), [x2, y2] = pol(b);
  return `<path d="M${CX} ${CY} L${f2(x1)} ${f2(y1)} A${R} ${R} 0 0 1 ${f2(x2)} ${f2(y2)} Z" fill="${fill}"/>`;
}
const ZONE = ['#c5f6fa', '#66d9e8', '#15aabf', '#f03e3e']; // 1, 2, 3, 4 points
function zoneSVG(t, B = E.BANDS) {   // B: the bands to draw (📬 the team challenge leaves out the 1-point one)
  let h = '';
  for (let i = B.length - 1; i >= 0; i--) { const [w, p] = B[i]; h += wedge(t - w, t + w, ZONE[p - 1]); }
  // the points in each band
  const spots = [[t, 4]];
  for (let i = 1; i < B.length; i++) { const mid = (B[i - 1][0] + B[i][0]) / 2; spots.push([t - mid, B[i][1]], [t + mid, B[i][1]]); }
  for (const [v, p] of spots) {
    if (v < 1 || v > 99) continue;
    const [x, y] = pol(v, 74);
    h += `<text x="${f2(x)}" y="${f2(y)}" font-size="9" font-weight="900" text-anchor="middle" dominant-baseline="central" fill="${p >= 3 ? '#fff' : '#0b4f5c'}">${p}</text>`;
  }
  return `<g class="zone">${h}</g>`;
}
const needleSVG = (v, color, id = '', w = 3.5) => `<g ${id ? `id="${id}"` : ''} transform="rotate(${f2((v - 50) * 1.8)} ${CX} ${CY})"><line x1="${CX}" y1="${CY}" x2="${CX}" y2="${CY - R + 10}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/><circle cx="${CX}" cy="${CY - R + 10}" r="${w + 0.8}" fill="${color}" stroke="#fff" stroke-width="1"/></g>`;
// zone: the target (or null to hide it); needles: [{ v, color, id }]; live: can be turned here.
function meterHTML(g, { zone = null, needles = [], live = false, bands } = {}) {
  let ticks = '';
  for (let v = 0; v <= 100; v += 10) { const [x1, y1] = pol(v, R + 1), [x2, y2] = pol(v, R + (v % 50 ? 5 : 8)); ticks += `<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="rgba(255,255,255,.6)" stroke-width="1.2"/>`; }
  const svg = `<svg viewBox="-8 -8 216 116" aria-label="Meter">
    <defs><linearGradient id="mmEdge" x1="0" x2="1"><stop offset="0" stop-color="#4dabf7"/><stop offset="1" stop-color="#ff922b"/></linearGradient></defs>
    <path d="M${CX - R - 4} ${CY} A${R + 4} ${R + 4} 0 0 1 ${CX + R + 4} ${CY}" fill="none" stroke="url(#mmEdge)" stroke-width="7"/>
    <path d="M${CX - R} ${CY} A${R} ${R} 0 0 1 ${CX + R} ${CY} Z" fill="#fdf6e3"/>
    ${zone != null ? zoneSVG(zone, bands) : ''}${ticks}
    ${needles.map((n) => needleSVG(n.v, n.color, n.id, n.w)).join('')}
    <circle cx="${CX}" cy="${CY}" r="8" fill="#06323a"/><circle cx="${CX}" cy="${CY}" r="3" fill="#ffd43b"/>
  </svg>`;
  return `<div class="meter ${live ? 'live' : ''}">${svg}<div class="ends"><div class="end l">⬅️ ${esc(g.card.left)}</div><div class="end r">${esc(g.card.right)} ➡️</div></div></div>`;
}
function setNeedleEl(v) {
  const el = $('needle'); if (el) el.setAttribute('transform', `rotate(${f2((v - 50) * 1.8)} ${CX} ${CY})`);
}
function valueAt(svg, e) {
  const r = svg.getBoundingClientRect(), s = r.width / 216;
  const x = (e.clientX - r.left) / s - 8, y = (e.clientY - r.top) / s - 8;
  let a = Math.atan2(CY - y, x - CX);
  if (a < 0) a = x < CX ? Math.PI : 0;
  return E.clamp(100 * (1 - a / Math.PI));
}
let lastMove = 0, moveTimer = 0;
function turnTo(v) {
  needle = v; touched = true; setNeedleEl(v);
  const g = G();
  if (team(g)) {
    clearTimeout(moveTimer);
    const go = () => { lastMove = Date.now(); send({ t: 'move', v: needle }); };
    if (Date.now() - lastMove > 90) go(); else moveTimer = setTimeout(go, 90);
  } else updateLockBtn();
  if (practice && touched) coach.show(practiceTip());
}
document.addEventListener('pointerdown', (e) => {
  const svg = e.target.closest?.('.meter.live svg'); if (!svg) return;
  e.preventDefault();
  dragging = true;
  try { svg.setPointerCapture(e.pointerId); } catch (x) { /* */ }
  turnTo(valueAt(svg, e));
});
document.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const svg = document.querySelector('.meter.live svg'); if (!svg) { dragging = false; return; }
  turnTo(valueAt(svg, e));
});
const endDrag = () => {
  if (!dragging) return;
  dragging = false;
  const g = G();
  if (g && team(g)) { clearTimeout(moveTimer); send({ t: 'move', v: needle }); }
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
function updateLockBtn() {
  const b = $('lockBtn'), g = G(); if (!b || !g) return;
  const mine = g.guesses?.[mySeat()];
  const locked = mine != null && mine === needle;
  b.disabled = locked;
  b.textContent = locked ? '✅ Locked in!' : mine != null ? '🔒 Lock in my new spot' : '🔒 Lock it in';
  const n = $('lockNote');
  if (n) n.textContent = locked ? 'You can still move it until time’s up.' : mine != null ? 'Your old spot still counts until you lock this one in.' : touched ? 'Happy with that? Lock it in!' : '👆 Drag the needle to where you think the 🎯 is.';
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
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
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

// What each device gets: no join tokens; the target only for the clue giver (until it's shown);
// when guessing alone, only your own needle.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  if (['clue', 'guess'].includes(v.phase) && seat !== S.giver) delete v.target;
  if (v.phase === 'guess' && !team(S)) {
    v.guessedList = Object.keys(S.guesses).map(Number);
    v.guesses = S.guesses[seat] != null ? { [seat]: S.guesses[seat] } : {};
  }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: what a guesser sees. Seat -1 is never the clue giver, so viewFor(-1) has no 🎯 target
// until the reveal, and (everyone alone) nobody's needle until the reveal.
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
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; clueDraft = ''; roundKey = ''; ui = 'menu';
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
function playerTotals(g, k) {
  let bullseyes = 0, guesses = 0, guessPoints = 0, clues = 0, cluePoints = 0;
  for (const h of g.history) {
    if (h.skipped) continue;
    if (h.giver === k) { clues++; cluePoints += h.pts[k]; continue; }
    const p = h.teamPts != null ? (h.away.includes(k) ? null : h.teamPts) : (h.guesses[k] != null ? h.pts[k] : null);
    if (p == null) continue;
    guesses++; guessPoints += p; if (p === 4) bullseyes++;
  }
  return { bullseyes, guesses, guessPoints, clues, cluePoints };
}
function maybeReport() {
  if (watching()) return;   // 👀 a watcher's device keeps no stats
  if (!S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].out || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, mode: S.cfg.mode, rounds: S.history.length, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ p, k })).filter(({ p }) => !p.out)
      .map(({ p, k }) => ({ userId: p.userId || null, name: p.name, score: S.scores[k], ...playerTotals(S, k) })),
  };
  if (g.players.length < 2 || !S.history.some((h) => !h.skipped)) return;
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run mind-meter/supabase/mind_meter.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; stageKey = ''; render();
  try { await rpc('mind_meter_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('mind_meter_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('mind_meter_stats', { p: userId }) : null, rpc('mind_meter_leaderboard')]);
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
        <div class="stat"><b>${s.wins} / ${s.soloGames}</b><span>🏆 wins, everyone alone (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.games}</b><span>🎲 games played</span></div>
        <div class="stat"><b>${s.bullseyes}</b><span>🎯 bullseyes</span></div>
        <div class="stat"><b>${s.pointsPerGuess ?? '—'}</b><span>⭐ points per guess</span></div>
        <div class="stat"><b>${s.cluePoints}</b><span>💡 points from your clues</span></div>
        <div class="stat"><b>${s.teamBest ?? '—'}</b><span>🤝 best team score</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Way</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${r.mode === 'team' ? '🤝' : '👤'}</td><td>${r.mode === 'team' ? '—' : placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>🎯 Bullseyes</th><th>💡 Clue pts</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.soloGames}</td><td>${p.bullseyes}</td><td>${p.cluePoints}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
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
  if (S.phase === 'clue' && S.giver === mySeat()) beep([523, 659], 0.25);
  else if (S.phase === 'guess') beep([523, 784], 0.3);
  else if (S.phase === 'reveal') {
    const p = mySeat() == null ? 1 : S.last?.pts?.[mySeat()] ?? 0;   // 👀 a watcher hears the happy sound
    beep(p >= 4 ? [523, 659, 784, 1047] : p > 0 ? [523, 659, 784] : [330, 262]);
  } else if (S.phase === 'over') beep([523, 659, 784, 1047], 0.3);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('mind-meter', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.resumed });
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
    const me = mySeat();
    if (g.phase === 'clue') t = amGiver(g) ? '🔮 You give the clue!' : `🔮 ${esc(g.players[g.giver].name)} is thinking of a clue…`;
    else if (g.phase === 'guess' && me == null) t = team(g) ? '👀 They’re turning the needle together…' : '👀 Everyone is guessing…';
    else if (g.phase === 'guess') t = amGiver(g) ? '🤐 No hints! Watch them guess…' : team(g) ? '🤝 Turn the needle together!' : g.guesses[me] != null ? '✅ Locked in! Waiting for the others…' : '🎯 Where’s the target?';
    else if (g.phase === 'reveal') t = `⭐ ${rNum(g)}: how close?`;
    else t = team(g) ? `🤝 Team score: ${g.scores[0]}` : `🏆 ${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== me ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// The clue and the clock.
let barKey = '';
function renderBar(g) {
  if (!g || g.phase === 'over') { $('bar').innerHTML = ''; barKey = ''; return; }
  const key = `${g.id}.${g.turn}.${g.phase}`;
  if (key !== barKey) {
    barKey = key;
    let q;
    if (g.phase === 'clue') q = `<div class="qcard wait">🔮 ${amGiver(g) ? 'Your turn to give the clue!' : `${esc(g.players[g.giver].name)} is thinking of a clue…`}</div>`;
    else if (g.phase === 'reveal' && g.last?.skipped) q = `<div class="qcard"><div class="qtop">${rNum(g)}</div><div class="qtext">⏭️ No clue this time</div></div>`;
    else q = `<div class="qcard"><div class="qtop">${rNum(g)} · 💬 clue from ${esc(nameOf(g, g.giver))}</div><div class="qtext">“${esc(g.clue)}”</div></div>`;
    $('bar').innerHTML = g.phase === 'reveal' ? q : `${q}<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${phaseLabel(g)}</small></div><div class="tbar"><i id="tbar"></i></div></div>`;
  }
  updateClock();
}
const phaseLabel = (g) => ({ clue: '💬 Clue', guess: '🎯 Guessing' }[g.phase] || '') + (g.endsAt ? '' : ' · no time limit');
function updateClock() {
  const el = $('tleft'); if (!el || !S) return;
  const g = S;
  if (!timed()) { el.textContent = S.endsAt ? '⏰' : '∞'; $('tbar').style.width = '0%'; $('clock').classList.remove('hurry'); return; }
  const left = timeLeft(), total = phaseTime(g);
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000);
  if (sec !== lastTick) {
    const v = G(), me = mySeat();
    const mustAct = me != null && ((v.phase === 'clue' && amGiver(v)) || (v.phase === 'guess' && !amGiver(v) && (team(v) ? !v.team.ready[me] : v.guesses[me] == null)));
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && mustAct) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { if (mustAct) beep([220, 196], 0.35, 0.1, 0.2); timeUp(); }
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
    else if (k === g.giver && g.phase !== 'over') st = '🔮';
    else if (g.phase === 'guess') st = team(g) ? (g.team.ready[k] ? '👍' : '🤔') : (g.guessedList || []).includes(k) ? '✅' : '🤔';
    else if (g.phase === 'reveal' && !team(g) && !g.last.skipped) { const pts = g.last.pts[k]; st = `+${pts}`; }
    const dot = !team(g) && g.phase !== 'over' ? `<span class="dot" style="background:${colorOf(k)}"></span>` : '';
    return `<div class="pl ${k === me ? 'me' : ''} ${k === g.giver && g.phase !== 'over' ? 'giver' : ''} ${p.out ? 'out' : ''}">${dot}<span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${mediaTags(p)}</span><span class="st">${st}</span>${team(g) ? '' : `<span class="sc">${g.scores[k]}</span>`}</div>`;
  }).join('') + (team(g) ? `<div class="pl"><span class="nm">🤝 Team</span><span class="sc">${g.scores[0]}</span></div>` : '');
}

// The middle of the screen. Only redrawn when something in it changes, so typing and dragging aren't interrupted.
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; return; }
  const me = mySeat(), giver = amGiver(g);
  let key = `${g.id}.${g.turn}.${g.phase}`, h = '';
  if (g.phase === 'clue') {
    key += `|${giver}|${g.card.left}|${g.card.right}|${form.showOwn}`;
    if (key === stageKey) return;
    if (giver) {
      h = `<p class="lead">🎯 The target is the red spot. Give a clue that fits right there!</p>
        ${meterHTML(g, { zone: g.target })}
        <div class="row" style="margin-top:10px"><button class="btn gray small" data-a="card">🔀 Another card</button><button class="btn gray small" data-a="showOwn">✏️ Make my own</button></div>
        ${form.showOwn ? `<div class="clueRow"><input data-f="ownL" value="${esc(form.ownL)}" maxlength="${E.MAX_END}" placeholder="⬅️ Left end" autocomplete="off"><input data-f="ownR" value="${esc(form.ownR)}" maxlength="${E.MAX_END}" placeholder="Right end ➡️" autocomplete="off"><button class="btn go small" data-a="useOwn">✅ Use</button></div>` : ''}
        <div class="clueRow"><input id="clueBox" value="${esc(clueDraft)}" maxlength="${E.MAX_CLUE}" placeholder="Type your clue…" autocomplete="off" enterkeyhint="send"><button class="btn go" data-a="sendClue">✅ Send</button></div>
        <p class="hint">💡 Say a thing, not a number! For <b>Cold ↔ Hot</b> near the hot end you might say “soup”.</p>`;
    } else {
      h = `${meterHTML(g)}<div class="wait">⏳ <b>${esc(g.players[g.giver].name)}</b> knows where the 🎯 is,<br><span class="soft">and is thinking of a clue…</span></div>`;
    }
    if (isHost() && !giver) h += hostTools(g, '⏭️ Skip their turn');
  } else if (g.phase === 'guess') {
    if (team(g)) {
      const ready = Object.keys(g.team.ready).map(Number), gs = g.players.map((_, k) => k).filter((k) => k !== g.giver && !g.players[k].away && !g.players[k].out);
      key += `|${giver}|${ready.join(',')}|${gs.join(',')}`;
      if (key === stageKey) { if (!dragging) { needle = g.team.v; setNeedleEl(needle); } return; }
      if (!dragging) needle = g.team.v;
      const mine = !!g.team.ready[me];
      const agreed = `👍 ${ready.length} of ${gs.length} agree${gs.length ? `: ${gs.map((k) => `${g.team.ready[k] ? '👍' : '🤔'} ${esc(nameOf(g, k))}`).join(' · ')}` : ''}`;
      if (giver) h = `${meterHTML(g, { zone: g.target, needles: [{ v: needle, color: '#06323a', id: 'needle' }] })}<p class="lead">🤐 Your team is turning the needle. No hints!</p><p class="center">${agreed}</p>`;
      else if (me == null) h = `${meterHTML(g, { needles: [{ v: needle, color: '#06323a', id: 'needle' }] })}<div class="wait">👀 The team is turning the needle…</div><p class="center">${agreed}</p>`;
      else {
        h = `${meterHTML(g, { needles: [{ v: needle, color: '#06323a', id: 'needle' }], live: true })}
          <p class="hint">👆 Anyone can turn the needle. Talk it over, then everyone taps 👍.</p>
          <div class="row"><button class="btn ${mine ? 'gray' : 'go'} big2" data-a="agree" data-v="${mine ? 0 : 1}">${mine ? '↩️ Wait, not yet' : '👍 I agree!'}</button></div>
          <p class="center">${agreed}</p>`;
      }
    } else {
      const mine = g.guesses[me];
      key += `|${giver}|${mine ?? ''}`;
      if (key === stageKey) return;
      if (giver) h = `${meterHTML(g, { zone: g.target })}<p class="lead">🤐 Everyone is guessing. No hints!</p>`;
      else if (me == null) h = `${meterHTML(g)}<div class="wait">🎯 Everyone is guessing…</div>`;
      else {
        if (mine != null && !touched) needle = mine;
        h = `${meterHTML(g, { needles: [{ v: needle, color: colorOf(me), id: 'needle' }], live: true })}
          <div class="row"><button class="btn go big2" id="lockBtn" data-a="lock"></button></div>
          <p class="hint" id="lockNote"></p>`;
      }
    }
    if (isHost()) h += hostTools(g, '⏭️ Show the answer now');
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
  updateLockBtn();
  if (g.phase === 'clue' && giver && !form.showOwn) setTimeout(() => { const b = $('clueBox'); if (b && document.activeElement !== b && !$('overlay').classList.contains('show') && matchMedia('(pointer:fine)').matches) b.focus(); }, 50);
}

function hostTools(g, skipLabel) {
  return `<div class="row"><button class="btn gray small" data-a="skip">${skipLabel}</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}
const ptsWord = (p) => (p === 4 ? '🎯 Bullseye!' : p === 3 ? '🔥 So close!' : p === 2 ? '👍 Close' : p === 1 ? '🙂 Not bad' : '🙈 Missed');
function revealHTML(g) {
  const L = g.last, me = mySeat();
  let h = '';
  if (L.skipped) h = `${meterHTML(g, { zone: L.target })}<p class="lead">⏭️ ${esc(nameOf(g, L.giver))} didn’t give a clue, so nobody scores this round.</p>`;
  else if (team(g)) {
    h = `${meterHTML(g, { zone: L.target, needles: [{ v: L.teamV, color: '#06323a', w: 4 }] })}
      <div class="big4">${ptsWord(L.teamPts)} +${L.teamPts} for the team</div>`;
  } else {
    const seats = Object.keys(L.guesses).map(Number);
    h = meterHTML(g, { zone: L.target, needles: seats.map((k) => ({ v: L.guesses[k], color: colorOf(k), w: k === me ? 4.5 : 3 })) });
    if (me != null && me !== L.giver) h += `<div class="big4">${L.guesses[me] != null ? `${ptsWord(L.pts[me])} +${L.pts[me]}` : '😴 You didn’t guess'}</div>`;
    const order = seats.sort((a, b) => L.pts[b] - L.pts[a]);
    h += `<div class="res">${order.map((k) => `<div class="ri"><span class="dot" style="background:${colorOf(k)}"></span><span class="av">${pAvatar(g.players[k])}</span>${esc(nameOf(g, k))}<span class="pts ${L.pts[k] ? '' : 'zero'}">+${L.pts[k]}</span></div>`).join('')}
      <div class="ri"><span>🔮</span><span class="av">${pAvatar(g.players[L.giver])}</span>${esc(nameOf(g, L.giver))} <small class="soft">clue</small><span class="pts ${L.pts[L.giver] ? '' : 'zero'}">+${L.pts[L.giver]}</span></div></div>`;
    if (!seats.length) h += '<p class="lead">Nobody guessed! 😮</p>';
    else h += '<p class="hint">🔮 The clue giver gets the average of everyone’s points.</p>';
  }
  if (!team(g)) h += standingsHTML(g, false);
  const last = g.turn + 1 >= g.total;
  h += isHost() ? `<div class="row"><button class="btn go big2" data-a="next">${last ? '🏆 See how we did' : '▶️ Next round'}</button></div>`
    : `<p class="soft center">⏳ Waiting for the host${last ? ' to show the end' : ' to go on'}…</p>`;
  return h;
}
function standingsHTML(g, final) {
  const pl = E.places(g), order = g.players.map((_, k) => k).sort((a, b) => g.scores[b] - g.scores[a]);
  const L = g.last;
  return `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3><div class="ranks">` + order.map((k) => `<div class="rank ${final && pl[k] === 1 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(g.players[k])}</span> ${esc(nameOf(g, k))}${!final && L && !L.skipped ? ` <small>+${L.pts[k]} this time</small>` : ''}</span><b>${g.scores[k]}</b></div>`).join('') + '</div>';
}
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
function overHTML(g) {
  let h;
  if (team(g)) {
    const r = E.teamRating(g), played = g.history.filter((x) => !x.skipped).length;
    h = `<div class="trophy">${r.ico}</div><h2 class="center">${r.text}</h2>
      <div class="big4">🤝 Team score: ${g.scores[0]} <small class="soft">out of ${played * 4}</small></div>
      <p class="center soft">${played ? `${r.avg.toFixed(1)} points a round (4 is perfect)` : ''}</p>`;
  } else {
    h = `<div class="trophy">🏆</div><h2 class="center">${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== mySeat() ? 's' : ''}!</h2>`;
    h += standingsHTML(g, true);
  }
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
  const tot = g.players.map((_, k) => playerTotals(g, k));
  let h = `<div class="rep"><h1>🎯 Mind Meter</h1>
    <p class="rmeta">${esc(when)} · ${g.players.length} players · ${g.history.length} round${g.history.length === 1 ? '' : 's'} · ${team(g) ? '🤝 one team' : '👤 everyone alone'}${g.online?.code ? ` · room ${esc(g.online.code)}` : ''}</p>`;
  if (team(g)) h += `<p class="rwin">🤝 Team score: <b>${g.scores[0]}</b> · ${E.teamRating(g).text}</p>`;
  else h += `<p class="rwin">🏆 Winner${g.winners.length > 1 ? 's' : ''}: <b>${g.winners.map(P).join(' & ')}</b></p>`;
  h += `<table class="rt"><thead><tr>${team(g) ? '' : '<th>Place</th>'}<th>Player</th>${team(g) ? '' : '<th>Score</th>'}<th>🎯 Bullseyes</th><th>💡 Clue points</th></tr></thead><tbody>
    ${order.map((k) => `<tr>${team(g) ? '' : `<td>${placeTxt(pl[k])}</td>`}<td>${P(k)}</td>${team(g) ? '' : `<td><b>${g.scores[k]}</b></td>`}<td>${tot[k].bullseyes}</td><td>${tot[k].cluePoints}</td></tr>`).join('')}</tbody></table>`;
  g.history.forEach((t, i) => {
    h += `<div class="rq"><h2>Round ${i + 1}: ${esc(t.card.left)} ↔ ${esc(t.card.right)}${t.card.own ? ' <small>(their own card)</small>' : ''}</h2>
      <p class="rqt">${t.skipped ? '⏭️ No clue (skipped)' : `💬 “${esc(t.clue)}”`}</p><p class="rmeta">Clue from ${P(t.giver)} · 🎯 target at ${t.target} (0 = ${esc(t.card.left)}, 100 = ${esc(t.card.right)})</p>`;
    if (!t.skipped) {
      if (t.teamPts != null) h += `<p>🤝 The team’s needle: <b>${t.teamV}</b> → <b>+${t.teamPts}</b></p>`;
      else {
        h += '<table class="rt"><thead><tr><th>Player</th><th>Needle</th><th>Points</th></tr></thead><tbody>';
        g.players.forEach((p, k) => {
          if (k === t.giver) { h += `<tr><td>${P(k)} 🔮</td><td><i>gave the clue</i></td><td>+${t.pts[k]}</td></tr>`; return; }
          const v = t.guesses[k];
          h += `<tr${v != null && t.pts[k] === 4 ? ' class="rbest"' : ''}><td>${P(k)}</td><td>${v != null ? v : t.away?.includes(k) ? '<i>(not playing)</i>' : '<i>(no guess)</i>'}</td><td>${v != null ? `+${t.pts[k]}` : ''}</td></tr>`;
        });
        h += '</tbody></table>';
      }
    }
    h += '</div>';
  });
  if (!g.history.length) h += '<p>No rounds were finished.</p>';
  h += '<p class="rmeta">Points: 🎯 4 for a bullseye (within 4 of the target), 3 within 10, 2 within 17, 1 within 25.' + (team(g) ? '' : ' The clue giver gets the average of everyone’s points.') + '</p></div>';
  return h;
}
function printReport() {
  const g = G(); if (!g || !g.history) return;
  $('print').innerHTML = reportHTML(g);
  const old = document.title;
  document.title = `Mind Meter ${new Date(g.endedAt || Date.now()).toISOString().slice(0, 10)}`;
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
    <p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them (and skips their clue turns). They can come back with the code.</p>
    ${rows}<div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">🎯 Mind Meter</h2><p class="soft">One clue. One secret spot. Can you read their mind?</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to ${MAX_PLAYERS} players, each on their own device (3 or more is best)</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="ttslot">${challenges?.card() || ''}</div>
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
const MODES = { solo: '👤 Everyone alone', team: '🤝 One team' };

// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  mode: '👤 Everyone alone: you each turn your own needle and get your own points. The clue giver gets the average of everyone’s points. Most points wins.\n🤝 One team: everyone shares one needle and talks it over. When everyone taps 👍 it locks in, and the whole team scores together.',
  clueTime: 'How long the clue giver has to type a clue. If time runs out with no clue, that turn is skipped and nobody scores. “No limit” means the game waits.',
  guessTime: 'How long everyone has to turn the needle. When time runs out, the needle counts where it is. “No limit” means the host goes on when ready.',
  laps: 'How many times everyone gets a turn to be the clue giver. More times around means more rounds and a longer game.',
};
function settingsHTML(c, edit, people) {
  const rounds = people * c.laps;
  const modeNote = c.mode === 'team' ? 'Everyone turns one needle together and agrees 👍. The team scores together.' : 'Everyone turns their own needle. Closest gets the most points, and the clue giver gets the average.';
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🎮 Way to play', value: MODES[c.mode], text: CFG_HELP.mode },
      { label: '💬 Time for the clue', value: secs(c.clueTime), text: CFG_HELP.clueTime },
      { label: '🎯 Time to guess', value: secs(c.guessTime), text: CFG_HELP.guessTime },
      { label: '🔁 Times around', value: `${c.laps} (${rounds} rounds)`, text: CFG_HELP.laps },
    ])}<p class="soft" style="font-size:15px">${modeNote}</p></div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('🎮 Way to play', CFG_HELP.mode)}</span>${seg(Object.entries(MODES), c.mode, 'cfgMode')}</div>
    <p class="soft" style="font-size:15px">${modeNote}</p>
    <div class="step"><span>${tip('💬 Time for the clue', CFG_HELP.clueTime)}</span>${seg([60, 90, 120, 180, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.clueTime, 'cfgClue')}</div>
    <div class="step"><span>${tip('🎯 Time to guess', CFG_HELP.guessTime)}</span>${seg([30, 60, 90, 120, 0].map((v) => [v, v ? secs(v) : '∞ No limit']), c.guessTime, 'cfgGuess')}</div>
    <p class="soft" style="font-size:14px">During the game you can always ⏭️ go on without waiting, ➕ add time, or take someone out from 👥.</p>
    <div class="step"><span>${tip('🔁 Times around', CFG_HELP.laps)}</span>${seg([[1, '1'], [2, '2'], [3, '3']], c.laps, 'cfgLaps')}<span class="soft">= ${rounds} rounds</span></div>
  </div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Rounds = players × times around. Each round: the clue (about 40 s, less with a short limit), turning the needle
// (about 25 s alone, 45 s as one team talking it over, less with a short limit), then the host taps on from the points.
function lengthGuess(c, players) {
  const clue = c.clueTime ? Math.min(40, c.clueTime * 0.6) : 40;
  const guess = Math.min(c.mode === 'team' ? 45 : 25, c.guessTime ? c.guessTime * 0.7 : 99);
  const roundSec = clue + guess + 15;
  const rounds = Math.max(2, players) * (c.laps || 1);
  return {
    minutes: (rounds * roundSec + 20) / 60, players,
    key: `mode=${c.mode === 'team' ? 'team' : 'solo'}|clue=${c.clueTime || 0}|guess=${c.guessTime || 0}|laps=${c.laps || 1}`,
    how: `About ${rounds} rounds of about ${Math.round(roundSec)} seconds each with ${players} players. Everyone gives a clue ${c.laps === 1 ? 'once' : `${c.laps} times`}.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`).join('');
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('mind-meter', lengthGuess(c, Math.max(2, L.length)))}
    ${settingsHTML(c, host, L.length)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🔮 Take turns being the <b>clue giver</b>. You see a card with two ends, like <b>Cold ↔ Hot</b>, and a secret 🎯 spot on the meter.</p>
  <p>💬 Type a <b>clue</b> that fits that spot. If the 🎯 is near Hot, you might say “soup”. Right in the middle? Maybe “a bath”.</p>
  <p>🎯 Everyone else <b>turns the needle</b> to where they think the spot is.</p>
  <h3>⭐ Points</h3>
  <p>🎯 <b>4</b> for a bullseye, then <b>3</b>, <b>2</b> or <b>1</b> the closer you are.</p>
  <h3>🎮 Two ways to play (the host picks)</h3>
  <p>👤 <b>Everyone alone:</b> you each turn your own needle and get your own points. The clue giver gets the average of everyone’s points, so a good clue helps you too! Most points wins.</p>
  <p>🤝 <b>One team:</b> everyone shares one needle. Talk it over (turn on 🎤!), and when everyone taps 👍 it locks in. See how high the team can score.</p>
  <h3>🧑‍✈️ For the host</h3>
  <p>Pick time limits (or no limit) in the lobby. During the game you can always ⏭️ go on without waiting, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <p>📄 At the end, see the <b>report</b> with every card, clue and guess. Save it as a PDF to keep.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'card': send({ t: 'card' }); return;
    case 'showOwn': form.showOwn = !form.showOwn; render(); if (form.showOwn) setTimeout(() => document.querySelector('[data-f="ownL"]')?.focus(), 30); return;
    case 'useOwn': {
      const l = E.clean(form.ownL, E.MAX_END), r = E.clean(form.ownR, E.MAX_END);
      if (!l || !r) { toast('Type both ends, like “Grumpy” and “Cheerful”.'); return; }
      send({ t: 'own', l, r }); form.ownL = ''; form.ownR = ''; form.showOwn = false; render(); return;
    }
    case 'sendClue': sendClue(); return;
    case 'lock': lockIn(); return;
    case 'agree': send({ t: 'agree', on: !!n }); return;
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
        if (navigator.share) await navigator.share({ title: 'Mind Meter', text: `Join my Mind Meter game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'cfgMode': case 'cfgClue': case 'cfgGuess': case 'cfgLaps': {
      if (!isHost()) return;
      const c = NET.cfg;
      if (a === 'cfgMode') c.mode = v === 'team' ? 'team' : 'solo';
      else c[{ cfgClue: 'clueTime', cfgGuess: 'guessTime', cfgLaps: 'laps' }[a]] = n;
      saveCfg(c); pump(); return;
    }
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': backToLobby(); return;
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
  const t = e.target;
  if (t.id === 'clueBox') { clueDraft = t.value.slice(0, E.MAX_CLUE); if (practice) coach.show(practiceTip()); return; }
  const f = t.dataset.f;
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'clueBox') { e.preventDefault(); sendClue(); return; }
  const f = t.dataset?.f;
  if (f === 'ownL') document.querySelector('[data-f="ownR"]')?.focus();
  else if (f === 'ownR') act('useOwn');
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

// 📬 take-turns challenges (duel.js, pinochle/js/turns.js): opens ?g=<id> and ?challenge=<friend> links by itself once signed in
{ const st = document.createElement('style'); st.textContent = MMC_CSS + '.ttslot{margin:12px 0}.ttslot .tt-box{background:rgba(0,0,0,.18);border-radius:16px;padding:12px}'; document.head.append(st); }
challenges = mindMeterChallenges({ E, meterHTML, valueAt, changed: () => { if (!S && !NET.lobby && !practice) render(); } });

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
verify().then(() => { render(); flushPending(); challenges.start(); }).catch(() => {});
window.__mm = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), playerTotals, get practice() { return practice; } };
