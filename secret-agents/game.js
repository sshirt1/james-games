// Secret Agents: screens, controls and online play. The rules live in engine.js (window.SecretAgentsEngine),
// the words in words.js (window.SA_WORDS).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS with a room code
// (like Fill the Blank and Mind Meter). Sign-in (optional) uses the same accounts as Pinochle, for avatars and
// stats (secret-agents/supabase/secret_agents.sql; the Leaderboard page reads secret_agents_leaderboard()).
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
// 👀 Watch mode: people who join only to watch (no seat, and they never see the secret map until the game is over).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 📬 Secret Agents for two, taking turns (duel.js, supabase/secret_agents_duel.sql)
import { Pairs } from './duel.js';
const GAME_TAG = gameNameTag('🕵️ Secret Agents'); // shown at the top of what ☰ opens and of the waiting room

const E = window.SecretAgentsEngine;
const ONLINE_KEY = 'secretAgents.online.v1', CFG_KEY = 'secretAgents.setup', NAME_KEY = 'secretAgents.name', TOKEN_KEY = 'secretAgents.token';
const RECENT_KEY = 'secretAgents.recent', DONE_KEY = 'secretAgents.reported', PENDING_KEY = 'secretAgents.pendingReports';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = E.MAX_PLAYERS;

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const cfg = E.fixCfg(loadJSON(CFG_KEY));
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player (viewFor: only clue givers
// ever get the secret map, until the game is over).
let S = null;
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
foldPlayers('secret-agents');   // 👥 the players strip folds into one button on small screens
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
    backToLobby();
    if (E.teamsProblem(NET.lobby, NET.cfg.mode)) E.balance(NET.lobby);   // someone left: even the teams out
    startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, cfg: { ...NET.cfg, ...(S?.cfg || {}) } });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
  min: () => E.minPlayers((S?.cfg || NET.cfg).mode),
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
const isCoop = (g) => g.cfg.mode === 'coop';
const teamName = (g, t) => (isCoop(g) ? 'Green' : ['Red', 'Blue'][t]);
const teamDot = (g, t) => (isCoop(g) ? '🟢' : ['🔴', '🔵'][t]);
const teamTag = (g, t) => `<b class="tt ${isCoop(g) ? 'tg' : `t${t}`}">${teamDot(g, t)} ${teamName(g, t)}</b>`;
const names = (g, ks) => { const n = ks.map((k) => esc(nameOf(g, k))); return n.length < 3 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };

/* ───────── clocks ───────── */
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => endsAt() - Date.now();
const timed = () => !!(S && S.phase !== 'over' && S.endsAt > 0);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function save() { try { if (isHost() && S && !practice) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ } }

/* ───────── the game loop (on the host) ───────── */
function pump() { checkAllBack(); save(); broadcast(); render(); sounds(); maybeReport(); }

let endTimer = 0;
function tick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  if (!S || !isHost()) return;
  const now = Date.now(), away = awaySeats();
  if (S.phase === 'clue' || S.phase === 'guess') {
    if (S.endsAt && now >= S.endsAt + 1500) { E.skip(S, 'time'); pump(); }   // 1.5 s: let a last tap arrive
  } else if (S.phase === 'object') {
    if (S.object.stage === 'ask') { if (now >= S.endsAt || !E.giversOf(S, S.team, away).length) { E.toVote(S, away); pump(); } }
    else if (now >= S.endsAt + 500) { E.endVote(S); pump(); }
    else if (E.allVoted(S, away) && !endTimer) {
      endTimer = setTimeout(() => { endTimer = 0; if (S && !holding() && E.allVoted(S, awaySeats())) { E.endVote(S); pump(); } }, 1200);
    }
  }
}
setInterval(tick, 250);

// A request from a player (or the host's own). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  const host = seat === HS();
  let err = null;
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'clue': err = E.giveClue(S, seat, String(msg.w ?? '').slice(0, 60), msg.n, Date.now(), msg.stars); break;
    case 'mark': err = E.mark(S, seat, +msg.i, !!msg.on); break;
    case 'lock': err = E.lockIn(S, seat, +msg.i); break;
    case 'more': err = E.answerAgain(S, seat, !!msg.yes, +msg.right); break;   // "Guess again?"
    case 'stop': err = E.stop(S, seat); break;
    case 'object': err = E.objectTo(S, seat); break;
    case 'answerObject': err = E.answerObject(S, seat, !!msg.change, awaySeats()); break;
    case 'vote': err = E.castVote(S, seat, !!msg.fair); break;
    case 'skip': if (!host) return 'Only the host can skip ahead.'; err = E.skip(S); break;
    case 'addTime': if (!host) return 'Only the host can add time.'; err = E.addTime(S, 30000); break;
    case 'addGiver': if (!host) return 'Only the host can do that.'; err = E.addGiver(S, +msg.k); if (!err) toast(`🕵️ ${S.players[+msg.k].name} can see the map and gives clues now.`); break;
    case 'moveTeam': if (!host) return 'Only the host can do that.'; err = E.moveTeam(S, +msg.k); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}

/* ───────── 🎓 practice round ─────────
   A fixed board on this device with pretend players (Mia on your team, Leo and Max on Blue), run by the same host code
   as a real room but with no network. First you guess from Mia's clue, then you see the map and give a clue yourself.
   The coach (pinochle/js/coach.js) says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, part: 1|2, did: {}, timers: [] }
const coach = new window.JGCoach({ name: '🕵️ Secret Agents', avoid: '#stage .again, #stage .clueForm, #stage .lockRow, #stage .clue', onExit: () => endPractice() });
const LESSON = {
  red: ['SHARK', 'WHALE', 'COW', 'PIG', 'SHEEP', 'MOON', 'KEY', 'PIANO', 'CAKE'],
  blue: ['SNOW', 'CASTLE', 'BUS', 'LEMON', 'ROBOT', 'DRUM', 'TIGER', 'BOOK'],
  by: ['SOCK', 'CHAIR', 'PENCIL', 'CLOUD', 'PIZZA', 'BRIDGE', 'HAT'], double: ['SPIDER'],
};
const PINTRO = [
  { title: '🕵️ Welcome to Secret Agents!', body: '<p>Agents are hiding behind these 25 words. Some are on your team, some aren’t!</p><p>Each team has a <b>clue giver</b> who can see the <b>secret map</b>. They say <b>one word</b> and <b>a number</b>, and the team guesses the cards.</p>' },
  { title: '🔴 You’re on Red', body: '<p><b>Mia</b> 🦋 is your clue giver. <b>Leo</b> 🦁 and <b>Max</b> 🐸 are Blue. They’re all pretend players.</p><p>Find all your team’s agents before Blue finds theirs!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, part: 1, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({
    players: [{ name: myName() || 'You', team: 0 }, { name: 'Mia', emoji: '🦋', team: 0, giver: true }, { name: 'Leo', emoji: '🦁', team: 1, giver: true }, { name: 'Max', emoji: '🐸', team: 1 }],
    cfg: { mode: 'teams', clueTime: 0, guessTime: 0 }, first: 0,
  });
  const all = [...LESSON.red.map((w) => [w, 0]), ...LESSON.blue.map((w) => [w, 1]), ...LESSON.by.map((w) => [w, 'n']), [LESSON.double[0], 'x']];
  const mixed = all.map((_, i) => all[(i * 7 + 3) % 25]);
  S.words = mixed.map((x) => x[0]); S.key = mixed.map((x) => x[1]);
  S.hostSeat = 0; pick = -1; stars = []; clueDraft = ''; clueNum = 1;
  E.startTurn(S);
  ui = null;
  pump();
}
// Part 2: later in the same game, and now you have the map.
function practicePart2() {
  practice.part = 2; practice.did = {};
  S.players[0].giver = true; S.players[1].giver = false;
  for (const w of ['MOON', 'KEY', 'PIANO', 'CAKE']) S.open[S.words.indexOf(w)] = { by: 1 };
  S.last = null; stars = []; clueNum = 1; clueDraft = '';
  E.startTurn(S);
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
// What the pretend players do, each thing once, a little after it's their turn.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length || S.phase === 'over') return;
  const once = (key, ms, seat, msg) => {
    if (practice.did[key]) return;
    practice.did[key] = 1;
    practice.timers.push(setTimeout(() => { if (practice && S) handle(seat, msg); }, ms));
  };
  const guess = (seat, words) => words.forEach((w, n) => { const i = S.words.indexOf(w); once(`m${w}`, 1200 + n * 2600, seat, { t: 'mark', i, on: true }); once(`l${w}`, 2600 + n * 2600, seat, { t: 'lock', i }); if (n) once(`a${w}`, 600 + n * 2600, seat, { t: 'more', yes: true, right: n }); });
  if (practice.part === 1) {
    if (S.phase === 'clue' && S.turn === 0) once('c0', 1500, 1, { t: 'clue', w: 'OCEAN', n: 2 });
    if (S.phase === 'clue' && S.turn === 1) once('c1', 2200, 2, { t: 'clue', w: 'WINTER', n: 2 });
    if (S.phase === 'guess' && S.team === 1) guess(3, ['SNOW', 'SOCK']);
  } else if (S.phase === 'guess') guess(1, ['COW', 'PIG', 'SHEEP']);
}
const practiceCard = () => ['SHARK', 'WHALE'].find((w) => !S.open[S.words.indexOf(w)]);
function practiceHandle(seat, msg) {
  if (seat !== 0) return undefined;
  const no = (t) => { toast(t); return null; }, w = practiceCard();
  if (msg.t === 'mark' || msg.t === 'lock') return w && S.words[msg.i] === w ? undefined : no(w ? `For practice, tap ${w}.` : 'In practice, tap ✋ No, we’re done.');
  if (msg.t === 'more') return !!msg.yes === !!w ? undefined : no(w ? 'For practice, tap 👍 Yes.' : 'For practice, tap ✋ No.');
  if (msg.t === 'stop') return no('In practice, follow the 👆.');
  if (msg.t === 'clue') return E.clean(msg.w) === 'FARM' && +msg.n === 3 ? undefined : no('For practice, type FARM and choose 3.');
  return no('In practice, follow the 👆.');
}
const cardSel = (w) => `#board [data-v="${S.words.indexOf(w)}"]`;
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can help out when someone is stuck or has to go. Tap 👍 Done to go back.</p>' };
  if (ui === 'clues') return { title: '📜 Clues so far', body: '<p>See how every clue turned out. Tap 👍 to go back.</p>' };
  if (S.phase === 'over') return {
    title: '🎉 Red wins!', where: 'bottom',
    body: '<p>You found all 9 agents! Watch out for the 🎭 <b>double agent</b>: whoever picks it <b>loses right away</b>.</p><p>To play for real, tap <b>🌐 Start a room</b> and share the code.</p>',
    buttons: [['▶️ Play for real', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
  };
  if (practice.part === 2) {
    if (S.phase === 'guess') return { title: '🤞 Mia is guessing…', body: '<p>Clue givers keep a straight face: no hints!</p>' };
    const n = ['COW', 'PIG', 'SHEEP'].find((w) => !stars.includes(S.words.indexOf(w)));
    if (n) return { title: '🗺️ Now you have the map!', point: cardSel(n), body: '<p>Later in the game, it’s your turn to give clues. The <b>red</b> cards are your agents, and three are left.</p><p>👆 Tap <b>COW</b>, <b>PIG</b> and <b>SHEEP</b> to star them ⭐. The stars are just for planning, and stay secret until the game is over.</p>' };
    return { title: '💬 One clue for all three', point: '#clueBox', body: '<p>Type <b>FARM</b>. The number is already <b>3</b>, one for each star. Then tap <b>📣 Give clue</b>.</p><p>A clue can’t be a word on the board.</p>' };
  }
  if (S.turn === 0) {
    if (S.phase === 'clue') return { title: '⏳ Mia is thinking…', body: '<p>She’s looking at the map for words that go together.</p>' };
    const w = practiceCard();
    if (!w) return { title: '✅ You found both!', point: '[data-a="again"][data-v="0"]', body: '<p>You may guess <b>one more</b> than the number, but a wrong card could help Blue.</p><p>👆 Tap <b>✋ No, we’re done</b>.</p>' };
    if (S.ask) return { title: '🎉 Yes! Guess again?', point: '[data-a="again"][data-v="1"]', body: '<p>SHARK was a Red agent! After each one, your team chooses to keep going or stop. One teammate’s tap decides.</p><p>👆 Tap <b>👍 Yes</b>.</p>' };
    return pick === S.words.indexOf(w) ? { title: `🔒 Sure about ${w}?`, point: '[data-a="lock"]', body: '<p>Teammates see what you’re thinking of. Tap <b>🔒 Lock in</b> to turn the card over.</p>' }
      : { title: w === 'SHARK' ? '🌊 OCEAN 2' : '🌊 One more', point: cardSel(w), body: w === 'SHARK' ? '<p>So <b>two</b> cards go with OCEAN.</p><p>👆 Tap <b>SHARK</b>.</p>' : '<p>What else goes with OCEAN?</p><p>👆 Tap <b>WHALE</b>.</p>' };
  }
  if (S.team === 1) return { title: '🔵 Blue’s turn', body: '<p>Leo gives a clue, and Max guesses. Let’s see how they do…</p>' };
  return { title: '🚶 Oops, a bystander!', body: '<p>SNOW was right, but SOCK was just a <b>bystander</b>, so Blue’s turn is over. Finding the <b>other</b> team’s agent ends your turn too, and helps them!</p>', next: () => practicePart2() };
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
    await savePaused({ game: 'secret-agents', label: '🕵️ Secret Agents', state, players: people, summary: rNum(S) });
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

/* ───────── on this device only: my card, my stars, the clue I'm typing ───────── */
let pick = -1, pickKey = '';            // the guesser's chosen card, ready to 🔒 lock in
let stars = [], clueDraft = '', clueNum = 1, clueKey = '';   // the clue giver's plan
function syncLocal(g) {
  if (!g) return;
  const k = `${g.id}.${g.turn}`;
  if (k !== pickKey) { pickKey = k; pick = -1; }
  if (pick >= 0 && g.open[pick]) pick = -1;
  if (k !== clueKey) { clueKey = k; stars = []; clueDraft = ''; clueNum = 1; }
}
const myClue = (g) => { const p = g.players[mySeat()]; return g.phase === 'clue' && !!p && p.giver && !p.out && p.team === g.team; };
const canGuess = (g) => mySeat() != null && E.canGuess(g, mySeat());
function tapCard(i) {
  const g = G(), me = mySeat();
  if (!g || me == null || watching() || g.open[i] || g.phase === 'over') return;
  if (myClue(g)) {   // plan: star the agents my clue is for, and the number follows
    if (g.key[i] !== g.team) { toast('Star only your own agents ⭐'); return; }
    stars = stars.includes(i) ? stars.filter((x) => x !== i) : [...stars, i];
    clueNum = Math.max(1, stars.length); render(); return;
  }
  if (!canGuess(g)) return;
  if (practice && practiceCard() !== S.words[i]) { send({ t: 'mark', i, on: true }); return; }
  const on = pick !== i;
  pick = on ? i : -1;
  send({ t: 'mark', i, on }); render();
}
function sendClue() {
  const bad = E.clueProblem(G(), clueDraft);
  if (bad) { toast(bad); return; }
  document.activeElement?.blur?.();
  send({ t: 'clue', w: clueDraft, n: clueNum, stars });
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, team: 0, giver: false, ...extra }; }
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
      NET.lobby = [lobbySeat({ name: myName(), host: true, giver: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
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
      L.push(lobbySeat({ team: E.smallerTeam(L) })); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer, team: L[i].team, giver: L[i].giver });
    E.fixGivers(L, NET.cfg.mode);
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
  if (!S) { lobbyAsk(seat, msg); return; }
  const err = handle(seat, msg);
  if (err) NET.net.sendConn(conn, { t: 'error', error: err });
}
// In the waiting room: a player switches teams or takes the clue giver job (the host can do it for anyone).
function lobbyAsk(seat, msg) {
  const L = NET.lobby, x = L?.[seat]; if (!x) return;
  if (msg.t === 'team') { x.team = 1 - x.team; x.giver = false; }
  else if (msg.t === 'giver') { for (const y of L) if (NET.cfg.mode === 'coop' || y.team === x.team) y.giver = y === x; }
  else return;
  E.fixGivers(L, NET.cfg.mode); pump();
}
function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1); E.fixGivers(NET.lobby, NET.cfg.mode);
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
    L.splice(k, 1); shiftConns(k + 1, -1); E.fixGivers(L, NET.cfg.mode);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('game'));
  Object.assign(p, { out: true, peerId: null, away: false, cam: false, mic: false });
  const made = E.patch(S, awaySeats()).map((x) => S.players[x].name);   // their team still needs a clue giver
  toast(`${p.name} is out of the game.${made.length ? ` 🕵️ ${made.join(' and ')} gives the clues now.` : ''}`);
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
  const recent = loadJSON(RECENT_KEY) || [];   // words from the last few games, so boards keep changing
  try { S = E.newGame({ players: L.map((x) => ({ name: x.name, team: x.team, giver: x.giver })), cfg: c, avoid: recent }); } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([...recent, ...S.words].slice(-150))); } catch (e) { /* */ }
  S.online = { code: NET.code };
  E.startTurn(S, Date.now());
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null;
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  // the clue giver job goes to the next teammate (in the order they sat in this game)
  const jobs = E.passJob(E.fixGivers(keep.slice().sort((a, b) => a - b).map((k) => ({ k, team: S.players[k].team, giver: S.players[k].giver })), S.cfg.mode), S.cfg.mode);
  NET.lobby = keep.map((k) => { const p = S.players[k]; return lobbySeat({ team: p.team, giver: jobs.find((j) => j.k === k).giver, name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, and the secret map only for clue givers (E.hide).
function viewFor(seat) {
  const v = E.hide(S, seat);
  v.players.forEach((p) => { delete p.token; });
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic, team, giver }) => ({ name, host, userId, peerId, cam, mic, team, giver }));
// 👀 What a watcher gets: viewFor(-1), so no secret map until the game is over.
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
    id: S.id, mode: S.cfg.mode, turns: S.history.length, startedAt: S.startedAt,
    players: S.players.map((p, k) => ({ p, k })).filter(({ p }) => !p.out)
      .map(({ p, k }) => ({ userId: p.userId || null, name: p.name, ...E.totals(S, k) })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run secret-agents/supabase/secret_agents.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; stageKey = ''; render();
  try { await rpc('secret_agents_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('secret_agents_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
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
    const [d, lb] = await Promise.all([userId ? rpc('secret_agents_stats', { p: userId }) : null, rpc('secret_agents_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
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
        <div class="stat"><b>${s.wins} / ${s.teamGames}</b><span>🏆 Red against Blue games won</span></div>
        <div class="stat"><b>${s.coopWins} / ${s.coopGames}</b><span>🤝 games won together</span></div>
        <div class="stat"><b>${s.found}</b><span>🔎 agents found</span></div>
        <div class="stat"><b>${s.clueAgents}</b><span>💬 agents found from your clues</span></div>
        <div class="stat"><b>${s.perClue ?? '—'}</b><span>💡 agents for each clue you gave</span></div>
        <div class="stat"><b>${s.clues}</b><span>🕵️ clues given</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Game</th><th></th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${r.mode === 'coop' ? '🤝 Together' : '🔴🔵 Teams'}</td><td>${r.won ? '🏆 Won' : 'Lost'}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>🔎 Found</th><th>💬 By clues</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.teamGames}</td><td>${p.found}</td><td>${p.clueAgents}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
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
  const key = S ? `${S.id}.${S.turn}.${S.phase}.${S.open.filter(Boolean).length}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key; lastTick = -1;
  if (first || !S) return;
  if (S.phase === 'over') beep(S.why === 'all' ? [523, 659, 784, 1047] : [330, 262, 196], 0.35);
  else if (S.last?.kind != null) beep(S.last.kind === S.last.team ? [659, 880] : [294, 220], 0.22);
  else if (S.phase === 'guess') beep([523, 784], 0.3);
  else if (S.phase === 'object') beep([440, 440], 0.2);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
const pairs = new Pairs({
  me: () => account.user?.id || null, name: () => account.user?.name || 'Your friend', sb,
  inMenu: () => !online() && !S && !practice && (ui === 'menu' || !ui), changed: () => { if (!online() && !S && !practice && (ui === 'menu' || !ui)) render(); },
  used: (id) => usageGame(id, 'start', 'duel'), toast: (t) => toast(t),
});
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('secret-agents', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.resumed });
  const g = G();
  syncLocal(g);
  renderTop(g);
  renderBar(g);
  renderPlayers(g);
  renderStage(g);
  renderModal(g);
  renderMedia();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

const rNum = (g) => (isCoop(g) ? (g.sudden ? '⚡ Last chance' : `Clue ${Math.min(g.turn + 1, g.cfg.turns)} of ${g.cfg.turns}`) : `Red ${E.remaining(g, 0)} left, Blue ${E.remaining(g, 1)} left`);
const winText = (g) => (g.winTeam == null ? (g.why === 'double' ? '🎭 The double agent got you!' : '⏳ Out of clues!') : isCoop(g) ? '🎉 You found all the agents!' : `🏆 ${teamName(g, g.winTeam)} wins!`);
function renderTop(g) {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (g) {
    const T = `${teamDot(g, g.team)} ${teamName(g, g.team)}`;
    if (g.phase === 'over') t = winText(g);
    else if (g.phase === 'object') t = '✋ Is the clue fair?';
    else if (g.phase === 'clue') t = myClue(g) ? '🕵️ Your turn: give a clue!' : `${T}: waiting for a clue`;
    else t = canGuess(g) ? '👆 Your team: find the agents!' : `${T} is guessing`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// How many agents each team still has to find, and the clock.
let barKey = '';
function renderBar(g) {
  if (!g || g.phase === 'over') { $('bar').innerHTML = ''; barKey = ''; return; }
  const me = mySeat(), mine = me == null ? null : g.players[me].team;
  const what = { clue: '🕵️ Clue', guess: '👆 Guessing', object: g.object?.stage === 'vote' ? '🗳️ Voting' : '✋ Fair?' }[g.phase];
  const pill = (t) => `<div class="team ${isCoop(g) ? 'tg' : `t${t}`} ${g.team === t ? 'on' : ''}"><b>${g.counts[t]}</b><span><span style="display:block"><i class="td" style="font-style:normal">${teamDot(g, t)} </i>${teamName(g, t)}</span><small>${!isCoop(g) && mine === t ? 'your team' : 'left'}</small></span></div>`;
  const left = Math.max(0, g.cfg.turns - g.turn);
  const key = `${g.id}|${g.counts}|${g.team}|${mine}|${what}|${g.endsAt ? 1 : 0}|${g.turn}`;
  if (key !== barKey) {
    barKey = key;
    $('bar').innerHTML = pill(0) + (isCoop(g) ? `<div class="team tc"><b>${g.sudden ? '⚡' : left}</b><span><span style="display:block">${g.sudden ? 'last' : `clue${left === 1 ? '' : 's'}`}</span><small>${g.sudden ? 'chance' : 'left'}</small></span></div>` : pill(1))
      + `<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${what}</small></div><div class="tbar" ${g.endsAt ? '' : 'hidden'}><i id="tbar"></i></div></div><button class="hist" data-a="clues" aria-label="Clues so far">📜<small>Clues</small></button>`;
  }
  updateClock();
}
function updateClock() {
  const el = $('tleft'); if (!el || !S) return;
  if (!timed()) { el.textContent = '∞'; $('tbar').style.width = '0%'; $('clock').classList.remove('hurry'); return; }
  const left = timeLeft(), total = (S.phase === 'object' ? E.VOTE_SECS : S.phase === 'clue' ? S.cfg.clueTime : S.cfg.guessTime) * 1000;
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000), g = G();
  if (sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && !watching() && (myClue(g) || canGuess(g))) beep([880], 0.08, 0.05);
    lastTick = sec;
  }
}

const busy = (g, k) => { const p = g.players[k]; return !p.out && p.team === g.team && (g.phase === 'clue' ? p.giver : g.phase === 'guess' ? !p.giver : false); };
function renderPlayers(g) {
  if (!g) { $('players').innerHTML = ''; return; }
  wantAvatars(g.players.map((p) => p.userId));
  const me = mySeat(), order = g.players.map((_, k) => k).sort((a, b) => g.players[a].team - g.players[b].team || g.players[b].giver - g.players[a].giver || a - b);
  $('players').innerHTML = order.map((k) => {
    const p = g.players[k];
    const st = p.out ? 'out' : p.away ? '💤' : g.object?.stage === 'vote' && !p.giver ? (g.object.votes[k] != null ? '✅' : '🗳️') : p.giver ? '🕵️' : g.phase !== 'over' && busy(g, k) ? '🤔' : '';
    return `<div class="pl ${isCoop(g) ? 'tg' : `t${p.team}`} ${k === me ? 'me' : ''} ${p.out ? 'out' : ''} ${g.phase !== 'over' && busy(g, k) ? 'turn' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${mediaTags(p)}</span><span class="st">${st}</span></div>`;
  }).join('');
}

// The middle of the screen: what to do now (`.act`), then the 25 cards. Only redrawn when something in it changes, and
// the clue being typed keeps its place.
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; return; }
  const h = g.phase === 'over' ? `${overTop(g)}${boardHTML(g)}${overHTML(g)}<!--${ui}|${lastReport}-->` : `<div class="act">${actHTML(g)}</div>${legendHTML(g)}${boardHTML(g)}${hostRow(g)}`;
  if (h === stageKey) return;
  stageKey = h;
  const had = document.activeElement?.id === 'clueBox' ? document.activeElement.selectionStart : -1;
  box.innerHTML = h;
  const f = $('clueBox');
  if (f) { f.value = clueDraft; if (had >= 0) { f.focus({ preventScroll: true }); try { f.setSelectionRange(had, had); } catch (e) { /* */ } } }
}

const KIND = { n: ['🚶', 'bystander'], x: ['🎭', 'double agent'] };
const kindClass = (g, x) => (x === 'n' ? 'kn' : x === 'x' ? 'kx' : isCoop(g) ? 'kg' : `k${x}`);
const kindIcon = (g, x) => (KIND[x] ? KIND[x][0] : isCoop(g) ? '▲' : ['◆', '●'][x]);   // a shape as well as a color
const kindText = (g, x) => (KIND[x] ? KIND[x][1] : `${teamName(g, x)} agent`);
let flips = { id: '', at: {} };
function boardHTML(g) {
  const me = mySeat(), guess = canGuess(g), plan = myClue(g), over = g.phase === 'over';
  if (flips.id !== g.id) flips = { id: g.id, at: Object.fromEntries(g.open.map((o, i) => [i, o ? 1 : 0])) };
  const by = {};
  for (const [k, list] of Object.entries(g.marks)) for (const i of list) (by[i] ||= []).push(+k);
  return `<div id="board" class="${g.sees && !over ? 'map' : ''}">${g.words.map((w, i) => {
    const o = g.open[i], x = g.key[i], tap = !o && (guess || plan);
    if (o && !flips.at[i]) flips.at[i] = Date.now();
    const cls = ['card', x != null ? kindClass(g, x) : '', o ? 'open' : '', x != null && !o ? 'peek' : '', i === pick && guess ? 'pick' : '', plan && stars.includes(i) ? 'star' : '', o && Date.now() - flips.at[i] < 700 ? 'flip' : ''].join(' ');
    const label = `${w}${x != null ? `, ${kindText(g, x)}` : ''}${o ? ', found' : ''}`;
    return `<button class="${cls}" ${tap ? `data-a="card" data-v="${i}"` : `data-v="${i}" tabindex="-1"`} aria-label="${esc(label)}">${x != null ? `<i class="ic">${kindIcon(g, x)}</i>` : ''}<span class="w ${w.length > 8 ? 'long' : ''}" style="--n:${w.length}">${esc(w)}</span>${(by[i] || []).length ? `<span class="mks">${by[i].map((k) => `<i class="${k === me ? 'mine' : ''}">${esc(k === me ? 'You' : g.players[k].name.slice(0, 6))}</i>`).join('')}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

// The clue giver's key to the colors, with how many of each are still hidden.
function legendHTML(g) {
  if (!g.sees || g.phase === 'over') return '';
  const n = (x) => g.key.filter((k, i) => k === x && !g.open[i]).length, me = mySeat(), mine = me == null ? 0 : g.players[me].team;
  const item = (x, t) => `<span class="lg ${kindClass(g, x)}">${kindIcon(g, x)} ${t} <b>${n(x)}</b></span>`;
  return `<div class="legend" aria-label="What the colors mean">${E.teamsIn(g).map((t) => item(t, t === mine ? `${teamName(g, t)} (you)` : teamName(g, t))).join('')}${item('n', 'Neutral')}${item('x', 'Danger!')}</div>`;
}
// 📜 Every clue so far and how it turned out, newest first. Built only from cards that are already turned over.
function cluesHTML(g) {
  const L = E.clueLog(g).reverse(), coop = isCoop(g);
  const rows = L.map((c) => `<div class="cl ${coop ? 'tg' : `t${c.team}`}"><div class="ch">${teamDot(g, c.team)} <b>${esc(c.w)} ${c.n}</b><small>${esc(nameOf(g, c.by))}${c.now ? ' · now' : ''}</small></div>
    <div class="cr"><span class="${c.own ? 'yes' : ''}">✅ ${c.own} of ${c.n}${c.own > c.n ? ' (1 extra)' : ''}</span>${coop ? '' : `<span class="${c.other ? 'bad' : ''}">😬 ${c.other} other team</span>`}<span class="${c.miss ? 'bad' : ''}">🚶 ${c.miss} miss</span>${c.double ? '<span class="bad">🎭 double agent</span>' : ''}${c.open && !c.now ? `<span class="opn">🔎 ${c.open} not found then</span>` : ''}</div>
    ${c.picks.length ? `<div class="cp">${c.picks.map((x) => `<span class="pk ${kindClass(g, x.kind)}">${kindIcon(g, x.kind)} ${esc(g.words[x.i])}</span>`).join(' ')}</div>` : ''}</div>`).join('');
  return `<h2>📜 Clues so far</h2>${rows || '<p class="soft">No clues yet.</p>'}${L.some((c) => c.open && !c.now) ? '<p class="soft" style="font-size:15px">🔎 Cards from an older clue may still be hiding. Use your extra guess to go back for one!</p>' : ''}
    <div class="row sticky"><button class="btn go" data-a="close">👍 Back to the game</button></div>`;
}

// What just happened, in a few words.
function lastHTML(g) {
  const l = g.last; if (!l) return '';
  const T = teamTag(g, l.team), next = g.phase === 'over' || isCoop(g) ? '' : ` ${teamTag(g, g.team)}’s turn.`;
  if (l.i != null) {
    const who = esc(nameOf(g, l.by)), w = `<b>${esc(g.words[l.i])}</b>`;
    if (l.kind === l.team) return `✅ ${who} found ${w}!${l.end === 'used' ? ` No guesses left.${next}` : ''}`;
    if (l.kind === 'n') return `🚶 ${who} picked ${w}: a bystander.${next}`;
    if (l.kind === 'x') return `🎭 ${who} picked ${w}: the double agent!`;
    return `😬 ${who} picked ${w}: a ${teamTag(g, l.kind)} agent!${next}`;
  }
  return {
    stop: `✋ ${T} stopped guessing.${next}`, time: `⏰ Time ran out for ${T}.${next}`, skip: `⏭️ The host ended ${T}’s turn.${next}`,
    thrown: `✏️ <b>${esc(l.w || '')}</b> is gone. ${T} gives a new clue.`, fair: `👍 The clue <b>${esc(l.w || '')}</b> stays.`,
  }[l.end] || '';
}
function actHTML(g) {
  const me = mySeat(), T = teamTag(g, g.team), away = g.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0);
  const said = lastHTML(g);
  let h = said ? `<p class="ev">${said}</p>` : '';
  const no = E.missing(g, g.team, away);
  if (no && g.phase !== 'object') h += `<p class="ev warn">⚠️ ${T} has nobody here to ${no === 'giver' ? 'give clues' : 'guess'}. ${isHost() ? 'Tap 👥 to pick someone, or ⏭️ to end their turn.' : 'The host can fix it from 👥.'}</p>`;
  if (g.phase === 'clue') {
    if (myClue(g)) {
      return `${h}<div class="clueForm"><input id="clueBox" maxlength="${E.MAX_CLUE}" placeholder="One-word clue…" aria-label="Your clue" autocomplete="off" autocapitalize="characters" spellcheck="true" enterkeyhint="done">
        <div class="num"><button data-a="num" data-v="-1" aria-label="Fewer" ${clueNum <= 1 ? 'disabled' : ''}>−</button><b aria-label="Number of cards">${clueNum}</b><button data-a="num" data-v="1" aria-label="More" ${clueNum >= 9 ? 'disabled' : ''}>+</button></div>
        <button class="btn go" data-a="giveClue">📣 Give clue</button></div>
        <p class="hint">⭐ Tap your agents to plan (the stars stay secret until the game is over). Keep away from the 🎭!</p>`;
    }
    const w = E.giversOf(g, g.team, away);
    return `${h}<p class="lead">⏳ ${w.length ? `${names(g, w)} ${w.length > 1 || w[0] === me ? 'are' : 'is'} thinking of a clue for ${T}…` : `Waiting for ${T}’s clue giver…`}</p>`;
  }
  const c = g.clue;
  if (g.sudden) {   // ⚡ out of clues: no clue, no stopping, no mistakes
    h += '<div class="near"><p class="nq">⚡ Last chance! The clues ran out.</p><p>Find the agents still hiding, with no clue. <b>One wrong card and you lose.</b></p></div>';
    if (canGuess(g)) h += `<div class="row lockRow"><button class="btn gold big2" data-a="lock" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '👆 Tap a card' : `🔒 Lock in ${esc(g.words[pick])}`}</button></div>`;
    else h += `<p class="hint">${me != null && g.players[me].giver ? '🤐 No hints!' : 'The guessers are picking.'}</p>`;
    return h;
  }
  h += `<div class="clue ${isCoop(g) ? 'tg' : `t${g.team}`}"><span class="cw">${esc(c.w)}</span><span class="cn">${c.n}</span></div>`;
  if (g.phase === 'object') return h + objectHTML(g);
  if (g.ask) {
    const open = Math.max(0, g.clue.n - g.right);
    const why = open ? `${open} more card${open === 1 ? '' : 's'} for <b>${esc(c.w)}</b>, plus 1 extra if you want.` : `That’s all ${c.n} for <b>${esc(c.w)}</b>. You may try <b>1 extra</b>, maybe from an older clue.`;
    return h + (canGuess(g) ? `<div class="near again"><p class="nq">🤔 Guess again?</p><p>${why}</p><div class="row"><button class="btn go" data-a="again" data-v="1">👍 Yes, guess again</button><button class="btn red" data-a="again" data-v="0">✋ No, we’re done</button></div>${E.guessersOf(g, g.team, away).length > 1 ? '<p class="hint">Talk it over first. One tap decides for the team.</p>' : ''}</div>`
      : `<p class="lead">🤔 ${T} is deciding whether to guess again…</p>`);
  }
  if (canGuess(g)) {
    const some = g.right > 0;
    h += `<div class="row lockRow"><button class="btn gold big2" data-a="lock" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '👆 Tap a card' : `🔒 Lock in ${esc(g.words[pick])}`}</button><button class="btn gray" data-a="stop" ${some ? '' : 'disabled'}>✋ Stop here</button></div>
      <p class="hint">${g.right < c.n ? `${c.n - g.right} more for this clue` : 'You found them all'}${g.left > c.n - g.right ? ', plus 1 extra if you want' : ''}.</p>`;
  } else {
    h += `<p class="hint">${T} can turn over ${g.left} more card${g.left === 1 ? '' : 's'}.${me != null && g.players[me].giver && g.players[me].team === g.team ? ' 🤐 No hints!' : ''}</p>`;
    if (me != null && E.canObject(g, me)) h += '<div class="row"><button class="btn gray small" data-a="object">✋ That clue isn’t fair</button></div>';
  }
  return h;
}
function objectHTML(g) {
  const o = g.object, me = mySeat(), p = me == null ? null : g.players[me], who = esc(nameOf(g, o.by));
  if (o.stage === 'ask') {
    return p?.giver && p.team === g.team
      ? `<div class="near"><p class="nq">✋ ${who} think${o.by === me ? '' : 's'} your clue isn’t fair.</p><div class="row"><button class="btn go" data-a="answerObject" data-v="1">✏️ Give a new clue</button><button class="btn gray" data-a="answerObject" data-v="0">👍 It’s fair: vote</button></div></div>`
      : `<div class="near"><p class="nq">✋ ${who} said this clue isn’t fair.</p><p>The clue giver can change it, or ask everyone to vote.</p></div>`;
  }
  const can = p && !p.giver && !p.out, mine = o.votes[me];
  return `<div class="near"><p class="nq">🗳️ Is it a fair clue?</p>${can ? `<div class="row"><button class="btn go ${mine === true ? 'on' : ''}" data-a="castVote" data-v="1">${mine === true ? '☑️' : '👍'} Fair</button><button class="btn red ${mine === false ? 'on' : ''}" data-a="castVote" data-v="0">${mine === false ? '☑️' : '👎'} Not fair</button></div>` : me != null ? '<p>Clue givers don’t vote.</p>' : ''}
    <p class="hint">${Object.keys(o.votes).length} voted. It takes more than half to throw a clue out.</p></div>`;
}
const hostRow = (g) => (isHost() && !practice ? `<div class="row hostRow"><button class="btn gray small" data-a="skip">⏭️ ${g.phase === 'object' ? 'Keep the clue' : 'End this turn'}</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>` : '');

function overTop(g) {
  const me = mySeat(), won = me != null && g.winners.includes(me);
  const all = g.key.filter((x) => x === 0).length, spare = g.cfg.turns - g.turn - 1;
  const why = g.why === 'double' ? `🎭 ${esc(nameOf(g, g.last.by))} picked <b>${esc(g.words[g.last.i])}</b>, the double agent.`
    : g.why === 'sudden' ? `⚡ ${esc(nameOf(g, g.last.by))} picked <b>${esc(g.words[g.last.i])}</b> on the last chance. You found ${all - g.counts[0]} of ${all} agents.`
    : g.why === 'turns' ? `You found ${all - g.counts[0]} of ${all} agents. So close!`
    : isCoop(g) ? (g.sudden ? '⚡ On the last chance!' : `With ${spare} clue${spare === 1 ? '' : 's'} to spare.`) : 'They found all their agents.';
  return `<div class="overTop"><h2>${winText(g)}${won && !isCoop(g) ? ' 🎉' : ''}</h2><p>${why}</p></div>`;
}
function overHTML(g) {
  let h = '';
  if (practice) return h;
  h += `<h3>🕵️ How it went</h3>${turnsHTML(g)}`;
  if (g.history.some((t) => t.stars?.length)) h += '<p class="hint">⭐ The cards the clue giver starred. ✓ means the team found it with that clue.</p>';
  h += reportNote();
  h += '<div class="row"><button class="btn gold" data-a="report">📄 See the report</button><button class="btn" data-a="pdf">🖨️ Save as PDF</button></div>';
  if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
  h += again.html(esc);
  if (!watching()) h += '<p class="hint">🔁 In the next game, the next teammate gives the clues.</p>';
  h += isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change teams or settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>';
  return h;
}
const END = { stop: 'stopped', time: '⏰ out of time', skip: '⏭️ ended by the host', used: 'no guesses left', all: '🏆 found them all' };
function turnsHTML(g) {
  return `<div class="turnsWrap"><table class="rt"><thead><tr><th>Clue</th><th>From</th><th>Cards</th></tr></thead><tbody>${g.history.map((t) => `<tr><td>${teamDot(g, t.team)} ${t.w ? `<b>${esc(t.w)} ${t.n}</b>` : t.sudden ? '<b>⚡ Last chance</b>' : '<i>no clue</i>'}</td><td>${t.by == null ? '' : esc(g.players[t.by].name)}</td>
    <td>${t.picks.map((x) => `<span class="pk ${kindClass(g, x.kind)}">${kindIcon(g, x.kind)} ${esc(g.words[x.i])}</span>`).join(' ')}${END[t.end] ? ` <small>${END[t.end]}</small>` : ''}${t.stars?.length ? `<div class="meant">⭐ Meant: ${t.stars.map((i) => `${esc(g.words[i])}${t.picks.some((x) => x.i === i) ? ' ✓' : ''}`).join(', ')}</div>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ───────── the report (on screen, and printed or saved as a PDF) ───────── */
function reportHTML(g) {
  const P = (k) => esc(g.players[k]?.name || '?');
  const when = new Date(g.endedAt || Date.now()).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
  let h = `<div class="rep"><h1>🕵️ Secret Agents</h1>
    <p class="rmeta">${esc(when)} · ${g.players.length} players · ${isCoop(g) ? 'Together' : 'Red against Blue'}${g.online?.code ? ` · room ${esc(g.online.code)}` : ''}</p>
    <p class="rwin">${winText(g)}</p>`;
  for (const t of E.teamsIn(g)) h += `<p>${teamTag(g, t)}: ${g.players.map((p, k) => (p.team === t ? `${P(k)}${p.giver ? ' 🕵️' : ` (${E.totals(g, k).found} found)`}` : '')).filter(Boolean).join(', ')}</p>`;
  h += `<h2>Every clue</h2>${turnsHTML(g)}<h2>The secret map</h2><table class="rt mapT"><tbody>${[0, 1, 2, 3, 4].map((r) => `<tr>${[0, 1, 2, 3, 4].map((c) => { const i = r * 5 + c; return `<td class="${kindClass(g, g.key[i])}">${kindIcon(g, g.key[i])} ${esc(g.words[i])}${g.open[i] ? ' ✓' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
  return `${h}<p class="rmeta">${isCoop(g) ? '▲ agent' : '◆ Red agent · ● Blue agent'} · 🚶 bystander · 🎭 double agent · ✓ turned over</p></div>`;
}
function printReport() {
  const g = G(); if (!g || g.phase !== 'over') return;
  $('print').innerHTML = reportHTML(g);
  const old = document.title;
  document.title = `Secret Agents ${new Date(g.endedAt || Date.now()).toISOString().slice(0, 10)}`;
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
  else if (ui === 'clues' && g) h = cluesHTML(g);
  else if (ui === 'people' && isHost() && (S || NET.lobby)) h = peopleHTML();
  else if (ui === 'kick' && isHost()) h = kickHTML();
  else if (ui === 'confirmLeave') h = `${GAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (!S && NET.lobby) { h = lobbyHTML(); wide = NET.cfg.mode !== 'coop'; }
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
  const list = S ? S.players : NET.lobby, live = S && S.phase !== 'over';
  const status = (p) => (p.out ? '🚫 taken out' : p.away ? '💤 not connected' : '🟢 here');
  const rows = list.map((p, k) => {
    const can = live && !p.out && !p.giver;
    return `<div class="prow lob ppl ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${S ? pAvatar(p) : avatarHTML(p.userId, '🙂')}</span>
    <span class="nm2">${S ? `${teamDot(S, p.team)} ` : ''}${esc(p.name)}${p.giver ? ' 🕵️' : ''}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${S ? status(p) : ''}</small></span>
    <span class="acts">${can ? `<button class="btn gray small" data-a="addGiver" data-v="${k}">🕵️ Give clues</button>${isCoop(S) ? '' : `<button class="btn gray small" data-a="moveTeam" data-v="${k}">↔️ To ${teamName(S, 1 - p.team)}</button>`}` : ''}
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</span></div>`;
  }).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b></p>
    <p class="soft">If a clue giver has to go, tap <b>🕵️ Give clues</b> on a teammate. They see the secret map from then on, so they can’t guess any more. If someone has left, take them out. They can come back with the code.</p>
    ${rows}<div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">🕵️ Secret Agents</h2><p class="soft">One clue, one number: find your team’s agents hiding behind the words!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    ${pairs.card()}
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

const MODES = { teams: '🔴🔵 Red against Blue', coop: '🤝 Together' };
const PACK = { easy: '🧸 Easy', regular: '🎓 Regular', mix: '🌈 Mix' };
// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  mode: '🔴🔵 Red against Blue: two teams race to find their own agents first. For 4 or more players.\n🤝 Together: everyone is on one team, like the two-player board game. Find all 15 agents before you run out of clues, and watch out for 3 double agents. For 2 or more players.',
  pack: '🧸 Easy: simple words for ages 6 to 10.\n🎓 Regular: words for the whole family.\n🌈 Mix: some of each.',
  turns: 'How many clues your team gets to find all 15 agents. 9 is the board game’s number. Fewer clues is harder. When they run out, you get one last chance with no clue, and one wrong card loses.',
  clueTime: 'How long a clue giver has to think of a clue. When time runs out, their team misses that turn. “No limit” waits (the host can always end the turn).',
  guessTime: 'How long a team has to guess after each clue. When time runs out, their turn is over. “No limit” waits.',
};
function settingsHTML(c, edit) {
  const coop = c.mode === 'coop';
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🎮 Way to play', value: MODES[c.mode], text: CFG_HELP.mode },
      { label: '📚 Words', value: PACK[c.pack], text: CFG_HELP.pack },
      ...(coop ? [{ label: '💡 Clues', value: `${c.turns}`, text: CFG_HELP.turns }] : []),
      { label: '🕵️ Time for a clue', value: secs(c.clueTime), text: CFG_HELP.clueTime },
      { label: '👆 Time to guess', value: secs(c.guessTime), text: CFG_HELP.guessTime },
    ])}</div>`;
  }
  const times = E.TIMES.map((v) => [v, v ? secs(v) : '∞ No limit']);
  return `<div class="settings">
    <div class="step"><span>${tip('🎮 Way to play', CFG_HELP.mode)}</span>${seg(Object.entries(MODES), c.mode, 'cfgMode')}</div>
    <div class="step"><span>${tip('📚 Words', CFG_HELP.pack)}</span>${seg(Object.entries(PACK), c.pack, 'cfgPack')}</div>
    ${coop ? `<div class="step"><span>${tip('💡 Clues', CFG_HELP.turns)}</span>${seg([[11, '11 easier'], [9, '9'], [7, '7 harder']], c.turns, 'cfgTurns')}</div>` : ''}
    <div class="step"><span>${tip('🕵️ Time for a clue', CFG_HELP.clueTime)}</span>${seg(times, c.clueTime, 'cfgClue')}</div>
    <div class="step"><span>${tip('👆 Time to guess', CFG_HELP.guessTime)}</span>${seg(times, c.guessTime, 'cfgGuess')}</div>
    <p class="soft" style="font-size:14px">During the game you can always ⏭️ end a turn, ➕ add time, or help a team from 👥.</p>
  </div>`;
}

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Red against Blue is about 9 turns; together uses most of its clues. Each turn: about a minute for the clue, then
// about 45 seconds of guessing (less with short limits).
function lengthGuess(c, players) {
  const coop = c.mode === 'coop', turns = coop ? Math.max(3, c.turns - 0.5) : 9;
  const turnSec = Math.min(65, c.clueTime ? c.clueTime * 0.65 : 99) + Math.min(players > (coop ? 2 : 4) ? 50 : 35, c.guessTime ? c.guessTime * 0.6 : 99) + 5;
  return {
    minutes: (turns * turnSec + 30) / 60, players,
    key: `mode=${coop ? `coop${c.turns}` : 'teams'}|clue=${c.clueTime || 0}|guess=${c.guessTime || 0}`,
    how: `About ${Math.round(turns)} turns of about ${Math.round(turnSec / 10) * 10} seconds each.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg, coop = c.mode === 'coop', bad = E.teamsProblem(L, c.mode);
  wantAvatars(L.map((x) => x.userId));
  const row = (x, i) => {
    const mine = i === NET.seat && !watching(), can = host || mine, who = mine ? 'me' : x.name;
    return `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${mine ? ' <span class="you">you</span>' : ''}${mediaTags(x)}${x.giver ? '<small class="gv">🕵️ gives clues</small>' : ''}</span>
      ${can && !x.giver ? `<button class="kick lb" data-a="lobGiver" data-v="${i}" aria-label="Let ${esc(who)} give the clues">🕵️</button>` : ''}${can && !coop ? `<button class="kick lb" data-a="lobTeam" data-v="${i}" aria-label="Move ${esc(who)} to the other team">↔️</button>` : ''}${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`;
  };
  const side = (t) => `<div class="side t${t}"><h3>${['🔴 Red', '🔵 Blue'][t]}</h3>${L.map((x, i) => (x.team === t ? row(x, i) : '')).join('') || '<p class="soft">Nobody yet</p>'}</div>`;
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    ${coop ? `<div style="margin:14px 0">${L.map(row).join('')}</div>` : `<div class="sides">${side(0)}${side(1)}</div>`}
    ${watching() ? '' : `<p class="soft" style="font-size:15px">${coop ? 'Tap 🕵️ to be the one who gives clues.' : 'Tap ↔️ to switch teams, or 🕵️ to give your team’s clues.'}</p>`}
    ${host && L.length > 1 ? `<div class="row" style="margin-top:4px"><button class="btn gray small" data-a="lobMix">🔀 Mix everyone up</button></div>` : ''}
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('secret-agents', lengthGuess(c, Math.max(E.minPlayers(c.mode), L.length)))}
    ${settingsHTML(c, host)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${bad ? 'disabled' : ''}>▶️ Start!</button></div>${bad ? `<p class="soft">⏳ ${bad}</p>` : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  const now = S?.cfg || NET.lobby && NET.cfg, coop = now?.mode === 'coop', both = !now;
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🕵️ Secret agents hide behind 25 words. ${coop ? 'Find all 15 of yours before you run out of clues!' : 'Find all of your team’s agents before the other team finds theirs!'}</p>
  <p>🗺️ The <b>clue giver</b> sees a secret map of who is where. Everyone else sees only the words.</p>
  <p>${coop ? '▲ green: your agents' : '◆ red and ● blue: each team’s agents'} · 🚶 tan: neutral bystanders · 🎭 black: ${coop ? 'the 3 double agents' : 'the double agent'}.</p>
  <h3>💬 The clue</h3>
  <p>The clue giver says <b>one word</b> and <b>a number</b>. <b>OCEAN 2</b> means “two cards go with ocean”.</p>
  <p>A clue can’t be a word on the board, or too close to one (no SNOWMAN when SNOW is there). Then no more hints!</p>
  <p>⭐ The clue giver can star the cards they mean, to help plan. Stars don’t change the guessing or who wins. Everyone sees them when the game is over.</p>
  <h3>👆 Guessing</h3>
  <p>Tap a card to show your team what you’re thinking, then tap <b>🔒 Lock in</b>. Talk it over first: anyone who guesses can lock in a card.</p>
  <p>📜 <b>Clues</b> shows every clue so far and how many cards it found.</p>
  <p>✅ <b>Your agent:</b> the game asks <b>“Guess again?”</b> Any guesser can tap yes or no for the team. You can guess up to <b>one more</b> than the number, which is handy for a card you missed from an older clue.</p>
  <p>🚶 <b>A bystander:</b> your turn is over.</p>
  ${coop ? '' : '<p>😬 <b>The other team’s agent:</b> your turn is over, and you helped them!</p>'}
  <p>🎭 <b>A double agent:</b> you lose right away!</p>
  ${coop || both ? '<p>⚡ <b>Together, out of clues:</b> you get one last chance with no clue. Keep picking agents. One wrong card and you lose.</p>' : ''}
  ${coop ? '' : '<h3>✋ Is the clue fair?</h3><p>Before the first card is locked in, the <b>other</b> clue giver can say a clue isn’t fair. The clue giver changes it, or keeps it and everyone who isn’t a clue giver votes. It takes more than half to throw a clue out.</p>'}
  ${both ? '<h3>🤝 Together</h3><p>With 2 or more players, you can all be one team, set up like the two-player board game: find 15 agents before you run out of clues (11, 9 or 7), with 3 double agents to stay away from.</p>' : ''}
  ${both ? '<h3>📬 Take turns with a friend</h3><p>Two friends play one board together, each whenever they can, just like the two-player board game. You both have your own secret map with 9 agents and 3 double agents, and 3 of the agents are on both maps, so there are 15 to find. On your turn, guess the cards your friend’s clue is about (keep going as long as you find agents), then give a clue for your own agents.</p><p>🚶 A bystander ends your guessing, but it may still be one of <b>your</b> agents, so your friend can pick it later. 🎭 A double agent ends the game.</p><p>You get 11, 9 or 7 clues together. ⚡ When they run out, you each get one last turn to pick the other’s agents with no clue, and one wrong card loses.</p>' : ''}
  <h3>🧑‍✈️ For the host</h3>
  <p>During the game you can ⏭️ end a turn, ➕ add time, and use 👥 to pick a new clue giver, move a guesser to the other team, or take someone out.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'card': tapCard(n); return;
    case 'lock': if (pick >= 0) { const i = pick; if (!practice) pick = -1; send({ t: 'lock', i }); render(); } return;
    case 'again': send({ t: 'more', yes: v === '1', right: G().right }); return;
    case 'clues': uiBack = ui; ui = 'clues'; render(); return;
    case 'stop': case 'object': send({ t: a }); return;
    case 'num': clueNum = Math.max(1, Math.min(9, clueNum + n)); render(); return;
    case 'giveClue': sendClue(); return;
    case 'answerObject': send({ t: a, change: v === '1' }); return;
    case 'castVote': send({ t: 'vote', fair: v === '1' }); return;
    // the waiting room: teams and who gives the clues
    case 'lobTeam': case 'lobGiver': { const m = { t: a === 'lobTeam' ? 'team' : 'giver' }; if (isHost()) lobbyAsk(n, m); else if (n === NET.seat) NET.net?.send(m); return; }
    case 'lobMix': if (isHost() && NET.lobby) { E.mix(NET.lobby, NET.cfg.mode); pump(); } return;
    case 'addGiver': case 'moveTeam': send({ t: a, k: n }); render(); return;
    case 'skip': send({ t: 'skip' }); return;
    case 'addTime': send({ t: 'addTime' }); return;
    case 'people': if (isHost()) { uiBack = null; ui = 'people'; render(); } return;
    case 'askKick': kickSeat = n; uiBack = ui; ui = 'kick'; render(); return;
    case 'kickNo': ui = uiBack === 'people' ? 'people' : null; uiBack = null; render(); return;
    case 'kick': kick(kickSeat); ui = S ? 'people' : null; uiBack = null; render(); return;
    case 'letBack': letBack(n); render(); return;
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
      ui = uiBack && !['help', 'report', 'people', 'kick', 'clues'].includes(uiBack) ? uiBack : null; uiBack = null;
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
        if (navigator.share) await navigator.share({ title: 'Secret Agents', text: `Join my Secret Agents game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'cfgMode': case 'cfgPack': case 'cfgTurns': case 'cfgClue': case 'cfgGuess': {
      if (!isHost() || !NET.lobby) return;
      const f = { cfgMode: 'mode', cfgPack: 'pack', cfgTurns: 'turns', cfgClue: 'clueTime', cfgGuess: 'guessTime' }[a];
      NET.cfg[f] = f === 'mode' || f === 'pack' ? v : n;
      if (f === 'mode') { if (v === 'teams') E.balance(NET.lobby); E.fixGivers(NET.lobby, v); }
      saveCfg(NET.cfg); pump(); return;
    }
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); pairs.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; pairs.games = null; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'clueBox') {   // one word: no spaces (a keyboard's own space after a suggestion is dropped quietly)
    const raw = e.target.value, w = raw.replace(/\s+/g, '');
    if (/\S\s+\S/.test(raw) || (/\s$/.test(raw) && e.data === ' ')) toast('Just one word! ☝️');
    if (w !== raw) e.target.value = w;
    clueDraft = w;
    return;
  }
  const f = e.target.dataset.f;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'clueBox') { e.preventDefault(); act('giveClue'); } else if (e.target.dataset?.f === 'code') act('join');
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
} else if (q.get('g') && !account.user) {   // 📬 a game for two, before signing in
  NET.msg = 'Sign in to play your game for two.'; form.showSignIn = true; render();
} else render();
verify().then(() => { render(); flushPending(); }).catch(() => {}).then(() => pairs.start()).catch(() => {});
window.__sa = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), get practice() { return practice; } };
