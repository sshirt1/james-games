// Mind Match screens, controls, online play and stats. The rules live in engine.js (window.MindMatchEngine),
// the picture bank in cards.js (window.MM_CARDS).
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS (like Casino
// and Yaniv). Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
// Host tools: the 👥 players panel and the countdown pill (shared by the online games).
import { HostTools } from '../pinochle/js/hosttools.js';

import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no picks, nobody's picks before the reveal).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { Duels } from './duel.js';
const NAME_TAG = gameNameTag('🧠 Mind Match');   // shown at the top of what ☰ opens and of the waiting room
const E = window.MindMatchEngine;
const CARDS = window.MM_CARDS;
const CARD = new Map(CARDS.map((c) => [c.id, c]));
const ONLINE_KEY = 'mindMatch.online.v1', CFG_KEY = 'mindMatch.setup';
const BEST_KEY = 'mindMatch.duoBest.v1';
const DONE_KEY = 'mindMatch.reported', PENDING_KEY = 'mindMatch.pendingReports', NAME_KEY = 'mindMatch.name', TOKEN_KEY = 'mindMatch.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 8;
const TEAM_COLORS = ['#4dabf7', '#ff8787', '#69db7c', '#ffa94d'];
const TEAM_NAMES = ['Blue', 'Red', 'Green', 'Orange'];
const PLAYER_COLORS = ['#4dabf7', '#ff8787', '#69db7c', '#ffa94d', '#da77f2', '#ffd43b', '#3bc9db', '#f783ac'];
const TARGETS = { teams: [10, 15, 20, 25], everyone: [10, 20, 30, 50] };
const ROUNDS = [5, 8, 10, 12];
// Host time limits, so nobody gets stuck: how long to pick, and how long the picks stay up before the next round.
const PICK_TIMES = [[60, '1 min'], [120, '2 min'], [180, '3 min'], [0, '∞ None']];
const NEXT_TIMES = [[0, '👆 Host taps'], [20, '20 s'], [30, '30 s'], [60, '1 min']];
const TIME_DEFAULTS = { pickTime: 120, nextTime: 30 };

let S = null;            // the game (on a joined device: the host's copy, other picks hidden until the reveal)
let mine = [];           // my picks so far, best first
let mineRound = 0;       // which round `mine` belongs to
// My shortlist (this device only): ⭐ the pictures that might fit, then show only those and pick from them.
let stars = new Set(), starKey = '', marking = false, onlyStars = false;
let ui = 'menu';         // screen on top: 'menu' | 'stats' | 'help' | 'topic' | 'confirmLeave' | null
let uiBack = 'menu';
let statsView = null;
const cfg = Object.assign({ mode: 'teams', picks: 5, orderBonus: false, endType: 'points', endValue: 15, slow: true, ...TIME_DEFAULTS }, loadJSON(CFG_KEY) || {});
for (const [k, opts] of [['pickTime', PICK_TIMES], ['nextTime', NEXT_TIMES]]) if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = TIME_DEFAULTS[k];
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false, topic: '' };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// mode: 'offline' (not in a room), 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() { if (practice) return;
  try { if (NET.mode === 'host' && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ }
}
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const isHost = () => NET.mode === 'host';
// 📬 take-turns challenges with a friend (duel.js): their box on the start screen, and their own screens over the game
const duels = new Duels({
  me: () => account.user?.id || null, myName, render, toast, held: () => held,
  signIn: () => { ui = 'menu'; form.showSignIn = true; form.signName = form.signName || form.name; render(); document.querySelector('#modal [data-f=signName]')?.scrollIntoView({ block: 'center' }); },
  inMenu: () => !!document.getElementById('duels'),
});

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
foldPlayers('mind-match');   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: p.kind === 'bot', gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these (host first, teams kept or re-made)
    lastReport = ''; backToLobby(); startOnline();   // if the teams don't work out (an odd number), this stays in the waiting room
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    const c = { ...NET.cfg };
    if (S) Object.assign(c, { mode: S.mode, picks: S.pickCount, orderBonus: !!S.orderBonus, endType: S.end.type, endValue: S.end.value, slow: S.slow !== false });
    if (S?.timers) Object.assign(c, { pickTime: S.timers.pick || 0, nextTime: S.timers.next || 0 });
    return hostGame(null, { code, cfg: c });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
  min: (keep) => (S?.mode === 'teams' ? Math.max(4, keep.length + (keep.length % 2)) : 2), // teams: 4 or more, an even number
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

/* ───────── who's who ───────── */
const mySeat = () => (S && S.players[NET.seat] ? NET.seat : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const sideColor = (i) => (S.mode === 'teams' ? TEAM_COLORS[i % 4] : PLAYER_COLORS[i % 8]);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k].name);
function sideName(i) {
  if (S.mode === 'duo') return sideMembers(i);
  if (S.mode !== 'teams') return nameOf(S.sides[i][0]);
  return `${TEAM_NAMES[i]} team`;
}
const sideMembers = (i) => S.sides[i].map(nameOf).join(' & ');
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));

/* ───────── Duo: your best score as a pair ───────── */
// Kept on each device, for each pair of players and each set of rules (picks, bonus, rounds),
// so scores are only compared with games played the same way.
function duoKey(people, c) {
  const who = people.map((p) => (p.userId ? 'u:' + p.userId : 'n:' + String(p.name).trim().toLowerCase())).sort().join('+');
  return `${who}|${c.picks}${c.orderBonus ? 'b' : ''}|${c.rounds}`;
}
const gameDuoKey = () => duoKey(S.players, { picks: S.pickCount, orderBonus: S.orderBonus, rounds: S.end.value });
const duoBest = (key) => (loadJSON(BEST_KEY) || {})[key] || null;
// When a Duo game ends, remember it if it beat the pair's best. Each game counts once.
function recordDuo() {
  if (!S || S.mode !== 'duo' || S.phase !== 'over' || watching()) return false;
  const all = loadJSON(BEST_KEY) || {}, key = gameDuoKey(), rec = all[key];
  if (rec && (rec.id === S.id || (rec.seen || []).includes(S.id))) return false;
  const seen = [...(rec?.seen || []), S.id].slice(-30);
  if (!rec || S.scores[0] > rec.score) all[key] = { score: S.scores[0], id: S.id, prev: rec ? rec.score : null, at: Date.now(), seen };
  else all[key] = { ...rec, seen };
  try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch (e) { /* */ }
  return true;
}
// The score so far, out of the most you could have got.
function duoSummaryHTML(final) {
  const most = E.maxRound(S) * S.round, sc = S.scores[0], pctOf = most ? Math.round((100 * sc) / most) : 0;
  const rec = duoBest(gameDuoKey());
  let h = `<div class="rank ${final ? 'win' : ''}"><span>🤝 ${final ? 'Your score' : 'Score so far'} <small>(${sc} of ${most} possible · ${pctOf}%)</small></span><b>${sc}</b></div>`;
  if (!final) return h + (rec ? `<div class="rank"><span>🏆 Your best</span><b>${rec.score}</b></div>` : '');
  if (rec && rec.id === S.id) h += rec.prev == null ? `<h3>🏆 Your first record: ${sc} points! Can you beat it next time?</h3>` : `<h3>🎉 NEW BEST! You beat ${rec.prev} by ${sc - rec.prev}!</h3>`;
  else if (rec) h += sc === rec.score ? `<h3>🤝 You tied your best: ${rec.score}!</h3>` : `<h3>🏆 Your best is ${rec.score}. Only ${rec.score - sc} more to beat it!</h3>`;
  return h;
}

/* ───────── the game loop on the host ───────── */
let revealTimer = 0, timerKey = '';
let until = 0;   // this device's clock time when the picking (or the picks on show) runs out; 0 = no clock
// A new step starts its clock: the host's time for picking, or for looking at the picks before the next round.
function armTimer() {
  const key = S.phase === 'over' ? '' : `${S.round}:${S.phase}`;
  if (key === timerKey) return;
  timerKey = key;
  const secs = !S.timers ? 0 : S.phase === 'pick' ? S.timers.pick : S.phase === 'reveal' ? S.timers.next : 0;
  // A one-by-one reveal gets its own time first, so the clock only counts once everything is showing.
  S.deadline = secs ? Date.now() + secs * 1000 + (S.phase === 'reveal' ? revealTime() : 0) : 0;
}
// Time's up (checked twice a second on the host): show the picks of everyone who locked in, or start the next round.
function timeUp() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  if (!isHost() || !S || !S.deadline || Date.now() < S.deadline) return;
  S.deadline = 0;
  if (S.phase === 'pick') {
    if (!S.locked.some(Boolean)) { toast('⏱️ Time’s up, but nobody has locked in yet. Waiting…'); pump(); return; }
    E.reveal(S); pump();
  } else if (S.phase === 'reveal') { if (!E.nextRound(S)) pump(); }
}
setInterval(() => { timeUp(); }, 500);
// The countdown sits inside the word box and the reveal (the shared clock pill covered the word on phones).
setInterval(() => {
  for (const el of document.querySelectorAll('[data-clock]')) {
    const left = until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
    const label = el.dataset.clock;
    const txt = until ? `⏱️ ${label ? label + ' ' : ''}${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '';
    if (el.textContent !== txt) el.textContent = txt;
    el.classList.toggle('low', !!until && left <= 10);
  }
}, 250);
function pump() {
  checkAllBack();
  if (isHost() && S) { armTimer(); until = S.deadline || 0; }
  save(); broadcast(); syncMine(); render(); ding(); maybeReport();
  if (!isHost() || !S || holding()) return;
  clearTimeout(revealTimer);
  // Everyone here has locked in: show the picks (after a moment, so the last tap can be seen).
  if (S.phase === 'pick' && E.allIn(S, awaySeats()) && S.locked.some(Boolean)) {
    revealTimer = setTimeout(() => {
      if (S && S.phase === 'pick' && E.allIn(S, awaySeats())) { E.reveal(S); pump(); }
    }, 1200);
  }
}

// A request from a player (or the host themselves). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'lock': return E.lockIn(S, seat, Array.isArray(msg.ids) ? msg.ids.slice(0, 5).map(String) : []) || (pump(), null);
    case 'unlock': return E.unlock(S, seat) || (pump(), null);
    case 'topic': {
      if (seat !== HS()) return 'Only the host can change the word.';
      const err = E.setTopic(S, msg.text == null ? null : String(msg.text));
      if (!err) pump();
      return err;
    }
    case 'next': {
      if (seat !== HS()) return 'Only the host can start the next round.';
      const err = E.nextRound(S);
      if (!err) pump();
      return err;
    }
    case 'more':
      if (seat !== HS()) return 'Only the host can do that.';
      if (S.deadline) { S.deadline += (S.phase === 'pick' ? 30 : 15) * 1000; pump(); }
      return null;
    case 'hold':
      if (seat !== HS()) return 'Only the host can do that.';
      S.deadline = 0; pump(); return null;
    case 'reveal': {
      // The host doesn't wait for players who are still picking.
      if (seat !== HS() || S.phase !== 'pick') return null;
      if (!S.locked.some(Boolean)) return 'Nobody has locked in yet.';
      E.reveal(S); pump(); return null;
    }
  }
  return 'Unknown move.';
}
/* ───────── 🎓 practice round ─────────
   One round on this device with pretend players (Leo and Ava), run by the same host code as a real room but with
   no network: the word is Beach, you pick 3 pictures, and the picks are compared. The coach (pinochle/js/coach.js)
   says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {}, timers: [], beach: [ids] }
const coach = new window.JGCoach({ name: '🧠 Mind Match', avoid: '#tray, #topicBar', onExit: () => endPractice() });
const PINTRO = [
  { title: '🧠 Welcome to Mind Match!', body: '<p>Everyone sees the <b>same pictures</b> and the <b>same word</b>.</p><p>Each player secretly picks the 3 pictures that fit the word best. Then the picks are shown. Can you think alike?</p>' },
  { title: '⭐ How to score', body: '<p>You get <b>+1</b> for every picture you share with each other player.</p><p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players. The word is <b>Beach</b> 🏖️!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  const tags = Object.fromEntries(CARDS.map((x) => [x.id, (x.t || '').split(' ')]));
  const fits = (id) => tags[id].some((t) => ['beach', 'water', 'summer'].includes(t));
  const BEACH = ['tropical-beach', 'surfer', 'kids-in-the-sea', 'starfish', 'palm-island', 'beach-hut', 'sunglasses', 'lighthouse'];
  const beach = BEACH.filter((id) => tags[id]), others = CARDS.map((x) => x.id).filter((id) => !fits(id)).slice(0, 46);
  // a fixed deck: the beach pictures spread out among the others
  const deck = others.slice();
  beach.forEach((id, i) => deck.splice(3 + i * 6, 0, id));
  practice = { intro: 0, did: {}, timers: [], beach };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], mode: 'everyone', picks: 3, orderBonus: false,
    end: { type: 'rounds', value: 1 }, bank: CARDS.map((x) => x.id), seed: 7, tags });
  Object.assign(S, { deck, topic: 'Beach', hostSeat: 0, timers: { pick: 0, next: 0 }, slow: false });
  mine = []; ui = null;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; mine = []; ui = then;
  render();
}
function later(key, ms, f) { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); }
// Leo and Ava lock in their beach pictures.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length || S.phase !== 'pick') return;
  const b = practice.beach;
  later('l1', 3000, () => handle(1, { t: 'lock', ids: [b[0], b[1], b[2]] }));
  later('l2', 5000, () => handle(2, { t: 'lock', ids: [b[1], b[3], b[0]] }));
}
function practiceHandle(seat, msg) {
  if (seat === 0 && ['topic', 'next', 'more', 'hold', 'reveal', 'pause'].includes(msg.t)) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  if (S.phase === 'pick') {
    if (S.locked[0]) return { title: '⏳ Waiting for Leo and Ava', body: '<p>When everyone has locked in, all the picks are shown.</p>' };
    if (mine.length < 3) {
      const tip = practice.beach.find((id) => !mine.includes(id) && document.querySelector(`#grid [data-z="${id}"]`));
      return { title: mine.length ? `👍 ${3 - mine.length} more to pick` : '🏖️ Pick 3 for “Beach”', point: tip ? `#grid [data-z="${tip}"]` : '#grid',
        body: mine.length ? '<p>Keep going! Your picks show in order at the bottom. Tap one there to take it back.</p>' : '<p>Tap the picture that fits <b>Beach</b> the most first, then the next best, then one more.</p><p>👆 This one looks beachy! Or pick your own. (Press and hold a picture to see it big.)</p>' };
    }
    return { title: '✅ Lock it in', point: '[data-a="lock"]', body: '<p>Happy with your 3? Tap <b>✅ Lock in</b>.</p>' };
  }
  const pts = S.last.playerPts[0];
  return {
    title: '🎉 That’s Mind Match!', where: 'top',
    body: `<p>⭐ Gold pictures were picked by someone else too. You got <b>+${pts}</b>!</p><p>A real game has more rounds, and the host picks <b>👥 Teams</b> (score with a partner) or <b>🙋 Everyone</b>.</p><p>To play for real, tap <b>🏠 Start a room</b> and share the code.</p>`,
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
    await savePaused({ game: 'mind-match', label: '🧠 Mind Match', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, team: 0, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// Teams: put everyone on a team of 2 in join order (or mixed up).
function autoTeams(mix) {
  const L = NET.lobby; if (!L) return;
  const order = L.map((_, i) => i);
  if (mix) E.shuffle(order, Math.random);
  order.forEach((i, k) => { L[i].team = Math.floor(k / 2); });
}
// A new player joins the first team that isn't full.
function freeTeam() {
  const L = NET.lobby, n = Math.ceil((L.length + 1) / 2);
  for (let t = 0; t < n; t++) if (L.filter((x) => x.team === t).length < 2) return t;
  return 0;
}
function teamProblem(L) {
  if (L.length < 4) return 'Teams need at least 4 players.';
  if (L.length % 2) return 'Teams need an even number of players.';
  const n = L.length / 2;
  for (let t = 0; t < n; t++) if (L.filter((x) => x.team === t).length !== 2) return 'Each team needs exactly 2 players. Tap a team to move someone.';
  return null;
}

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
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onStatus: () => render(), onTaken: () => backup.replaced() });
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
      S = null; NET.cfg = { ...(takeOver?.cfg || cfg) };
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
      L.push(lobbySeat({ team: freeTeam() })); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer, team: L[i].team });
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.kind !== 'bot' && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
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

// The host takes someone out: the game stops waiting for them. They come back by joining with the code.
const tools = new HostTools({
  before: $('helpBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The game won’t wait for them anymore. Their points are kept.' : 'They leave the room.'),
  onKick: kick,
});
function toolRows() {
  if (!isHost()) return [];
  if (!S) return (NET.lobby || []).map((x, k) => [x, k]).filter(([x]) => !x.host).map(([x, k]) => ({ seat: k, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
  return S.players.map((p, k) => [p, k]).filter(([, k]) => k > 0).map(([p, k]) => ({
    seat: k, name: p.name, avatar: pAvatar(p), canKick: !p.out,
    status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away' : S.phase === 'pick' ? (S.locked[k] ? '✅ locked in' : '🤔 still picking') : '🙂 here',
  }));
}
function kick(k) {
  if (!isHost() || k <= 0) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const L = NET.lobby; if (!L?.[k]) return;
    NET.net.kick(k, bye('room'));
    L.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('game'));
  if (S.phase === 'pick' && S.locked[k]) E.unlock(S, k);
  Object.assign(p, { out: true, away: false, peerId: null, cam: false, mic: false });
  toast(`${p.name} is out of the game.`);
  pump();
}
function renderHostTools() {
  tools.show(isHost() && !!(S || NET.lobby));
  tools.refresh();
  const label = S?.phase === 'pick' ? (iAmLocked() ? 'Picks show in' : 'Pick in') : 'Next round in';
  tools.clock(0, label);   // Mind Match shows its own clock in the word box and the reveal (see [data-clock])
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  let teams = null;
  if (c.mode === 'teams') {
    const err = teamProblem(L);
    if (err) { toast(err); return; }
    teams = [];
    for (let t = 0; t < L.length / 2; t++) teams.push(L.map((x, i) => (x.team === t ? i : -1)).filter((i) => i >= 0));
  }
  try {
    S = E.newGame({
      players: L.map((x) => ({ name: x.name })), mode: c.mode, teams, picks: c.picks, orderBonus: c.orderBonus,
      end: { type: c.endType, value: c.endValue }, bank: CARDS.map((x) => x.id), tags: Object.fromEntries(CARDS.map((x) => [x.id, (x.t || '').split(' ')])),
    });
  } catch (e) { toast(e.message); return; }
  S.players.forEach((p, k) => Object.assign(p, { token: L[k].token, userId: L[k].userId, peerId: L[k].peerId, cam: L[k].cam, mic: L[k].mic, away: false }));
  S.online = { code: NET.code };
  S.timers = { pick: c.pickTime || 0, next: c.nextTime || 0 }; timerKey = '';
  S.slow = c.slow !== false;
  localStorage.setItem(CFG_KEY, JSON.stringify(c));
  Object.assign(cfg, c);
  NET.lobby = null;
  pump();
}
function backToLobby() {
  const keep = S.players.map((p, k) => k).filter((k) => k === HS() || (!S.players[k].away && !S.players[k].out)).sort((a, b) => (b === HS()) - (a === HS()));
  NET.lobby = keep.map((k, i) => { const p = S.players[k]; return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic, team: Math.max(0, E.sideOf(S, k)) }); });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  if (NET.cfg.mode === 'teams' && teamProblem(NET.lobby)) autoTeams();
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, no list of coming words, and no one else's picks until the reveal.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  delete v.topicBag; delete v.topicPool;
  v.players.forEach((p) => { delete p.token; });
  if (v.phase === 'pick') v.picks = v.picks.map((p, k) => (k === seat ? p : []));
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : 0;
  delete v.deadline;
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic, team }) => ({ name, host, userId, peerId, cam, mic, team }));
// 👀 What a watcher gets: seat -1 is nobody's, so viewFor(-1) hides every player's picks until the reveal
// (and, like every view, the coming words and the join tokens).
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
    let client = null;
    // Try twice: a room whose host just came back to the page may need a few seconds to be findable again.
    for (let attempt = 1; ; attempt++) {
      peer = await createPeer();
      const c = new NetClient(peer, code, {
        name: myName(), token: myToken, userId: account.user?.id || null, watch,
        onMessage: clientOnMessage,
        onClose: () => { if (NET.mode === 'client' && NET.net === c) { if (again.hostGone()) return; NET.lost = true; retries = 0; autoReconnect(); render(); } },
      });
      // 👀 the watcher list, and the host giving a watcher a seat (they join again as a player)
      watchClient(c, { onChange: render, onSeat: () => joinGame(code) });
      try { await c.connect(); client = c; break; } catch (e) {
        try { peer.destroy(); } catch (x) { /* */ }
        peer = null;
        if (attempt >= 2 || NET.lost || !['timeout', 'peer-unavailable'].includes(e.type)) throw e;
        NET.msg = `Still looking for room ${code}…`; render();
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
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
    case 'state': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; S = msg.S; if (S.pause?.saved) setTimeout(closePaused, 1200); until = S.timeLeft ? Date.now() + S.timeLeft : 0; syncMine(); render(); ding(); maybeReport(); break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; S = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; render(); }
      break;
  }
}

function leaveOnline(quiet) {
  clearTimeout(revealTimer);
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, watch: null, watching: quiet ? NET.watching : false });
  until = 0; timerKey = '';
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; mine = []; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Casino and Yaniv) ───────── */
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
// The host's room can't take NEW players while its link to the matchmaking server is down (players already in still can play).
const roomUnlinked = () => isHost() && NET.net && NET.net.linked === false;
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

/* ───────── my picks ───────── */
// Keeps `mine` in step with the game: a new round clears it; once locked in, it shows what the host has.
function syncMine() {
  if (!S || mySeat() == null) { mine = []; return; }
  if (S.round !== mineRound) { mine = []; mineRound = S.round; }
  if (S.phase === 'pick' && S.locked[mySeat()] && S.picks[mySeat()]?.length) mine = S.picks[mySeat()].slice();
  mine = mine.filter((id) => S.deck.includes(id));
}
// A new round or a new word starts a fresh shortlist.
function syncStars() {
  const key = S && S.phase === 'pick' ? `${S.id}:${S.round}:${S.topic}` : '';
  if (key !== starKey) { starKey = key; stars = new Set(); marking = false; onlyStars = false; }
}
function shortBarHTML() {
  if (!canPick()) return '';
  const n = stars.size;
  let h;
  if (marking) h = `<span>⭐ Tap every picture that <b>might</b> fit.</span><button class="btn go small" data-a="starsDone">✅ Done${n ? ` (${n})` : ''}</button>`;
  else if (onlyStars) h = `<span>⭐ Your ${n} finalist${n === 1 ? '' : 's'}: tap to pick.</span><button class="btn gray small" data-a="starsMark">⭐ Mark more</button><button class="btn gray small" data-a="starsAll">👁️ Show all</button>`;
  else if (n) h = `<button class="btn small" data-a="starsOnly">🔍 Only ⭐ (${n})</button><button class="btn gray small" data-a="starsMark">⭐ Mark more</button><button class="btn gray small" data-a="starsClear">✖ Clear ⭐</button>`;
  else h = '<button class="btn gray small" data-a="starsMark">⭐ Shortlist</button><span class="soft">Too many? Star the maybes first.</span>';
  return `<div class="shortbar${marking ? ' on' : ''}">${h}</div>`;
}
const iAmLocked = () => !!(S && mySeat() != null && S.locked[mySeat()]);
const canPick = () => !!(S && S.phase === 'pick' && mySeat() != null && !iAmLocked());

/* ───────── sounds ───────── */
let lastDing = '';
function ding() {
  const key = S ? `${S.round}.${S.phase}` : '';
  if (!key || key === lastDing) { if (!key) lastDing = ''; return; }
  const first = !lastDing; lastDing = key;
  if (first) return;
  try {
    const ac = ding.ac || (ding.ac = new (window.AudioContext || window.webkitAudioContext)());
    const notes = S.phase === 'pick' ? [660] : [523, 659, 784];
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
  if (watching()) return;   // 👀 a watcher's device keeps no stats
  if (S?.mode === 'duo') { if (recordDuo()) render(); return; } // practice as a pair: not a win or a loss
  if (!S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: S.id, mode: S.mode, picks: S.pickCount, orderBonus: S.orderBonus, endType: S.end.type, endValue: S.end.value,
    rounds: S.round, startedAt: S.startedAt,
    players: S.players.map((p, k) => {
      const side = E.sideOf(S, k);
      return { userId: p.userId || null, name: p.name, team: side, score: S.scores[side], matches: p.stats.matches, sameSpot: p.stats.sameSpot, perfect: p.stats.perfect };
    }),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run mind-match/supabase/mind_match.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 2|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('mind_match_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('mind_match_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (watching()) return '';
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('mind_match_stats', { p: userId }) : null, rpc('mind_match_leaderboard')]);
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
        <div class="stat"><b>${s.teamWins} / ${s.teamGames}</b><span>👥 team games won</span></div>
        <div class="stat"><b>${s.matches}</b><span>🧠 pictures matched</span></div>
        <div class="stat"><b>${s.sameSpot}</b><span>🎯 matched in the same spot</span></div>
        <div class="stat"><b>${s.perfect}</b><span>💯 perfect rounds</span></div>
        <div class="stat"><b>${s.rounds}</b><span>🔁 rounds played</span></div>
      </div>`;
      if (d.partners.length) {
        h += '<h4>Best partners</h4><table class="stable"><tr><th>Partner</th><th>Games</th><th>Won</th><th>Matches</th></tr>'
          + d.partners.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.wins}</td><td>${o.matches}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'teams' ? '👥' : '🙋'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Matches</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.matches}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

// One picture card. opts: { n: order number, cls, badge, a: action, zoom }
function cardHTML(id, o = {}) {
  const c = CARD.get(id);
  if (!c) return `<div class="pc empty">${o.n ?? ''}</div>`;
  const act = o.a ? ` data-a="${o.a}" data-v="${esc(id)}"` : '';
  return `<div class="pc ${o.cls || ''}"${act} data-z="${esc(id)}" role="img" aria-label="${esc(c.name)}"><img src="pics/${esc(id)}.jpg" alt=""${o.eager ? '' : ' loading="lazy"'} draggable="false">${o.n ? `<span class="n">${o.n}</span>` : ''}${o.badge ? `<span class="badge">${o.badge}</span>` : ''}</div>`;
}

function sizeCards() {
  const w = innerWidth;
  const cw = w < 500 ? Math.floor((w - 24 - 30) / 4) : w < 900 ? 104 : 118;
  document.documentElement.style.setProperty('--cw', cw + 'px');
}

function render() {
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') logGameLength('mind-match', S.id, lengthGuess(gameCfg(), S.players.length), S.startedAt, { skip: !!S.wasPaused });
  sizeCards();
  renderTop();
  renderBoard();
  renderModal();
  renderMedia();
  renderHostTools();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

function renderTop() {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost || roomUnlinked() ? ' ⚠️' : ''}` : '';
  let t = '';
  if (S) {
    const me = mySeat();
    if (S.phase === 'pick') {
      const wait = E.waitingFor(S, awaySeats()).filter((k) => k !== me);
      if (watching()) t = wait.length ? `👀 Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '🎉 Everyone’s in!';
      else if (iAmLocked()) t = wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '🎉 Everyone’s in!';
      else t = `👆 Pick ${S.pickCount} pictures`;
    } else if (S.phase === 'reveal') t = `🎉 Round ${S.round} picks!`;
    else if (S.mode === 'duo') t = `🏁 Done! ${S.scores[0]} points`;
    else t = `🏆 ${esc(S.winners.map(sideName).join(' & '))} win${S.winners.length === 1 && !(S.mode !== 'teams' && S.sides[S.winners[0]][0] === me) ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

function playersHTML() {
  const me = mySeat();
  const goal = S.end.type === 'points' ? S.end.value : 0;
  const st = (k) => {
    const p = S.players[k];
    if (p.out) return '🚫';
    if (p.away) return '💤';
    if (S.phase !== 'pick') return '';
    return S.locked[k] ? '✅' : '🤔';
  };
  return S.sides.map((members, i) => {
    const bar = goal ? `<div class="bar"><i style="width:${Math.min(100, (S.scores[i] / goal) * 100)}%"></i></div>` : '';
    const people = members.map((k) => `<div class="row1"><span class="av" data-vid="${k}">${pAvatar(S.players[k])}</span><span>${esc(nameOf(k))}${mediaTags(S.players[k])}</span><span class="st">${st(k)}</span></div>`).join('');
    return `<div class="pl ${S.mode !== 'everyone' ? 'team' : ''} ${members.includes(me) ? 'me' : ''}" style="border-left:8px solid ${sideColor(i)}"><div class="who">${people}${bar}</div><span class="sc">${S.scores[i]}</span></div>`;
  }).join('');
}

function renderBoard() {
  if (!S) { ['topicBar', 'players', 'grid', 'tray'].forEach((id) => { $(id).innerHTML = ''; }); return; }
  wantAvatars(S.players.map((p) => p.userId));
  const best = S.mode === 'duo' ? duoBest(gameDuoKey()) : null;
  const roundTxt = (S.end.type === 'rounds' ? `Round ${S.round} of ${S.end.value}` : `Round ${S.round} · first to ${S.end.value}`) + (best ? ` · 🏆 best ${best.score}` : '');
  $('topicBar').innerHTML = `<div class="topic">${esc(S.topic)}<small>${roundTxt}</small>${S.phase === 'pick' && until ? `<small class="tclock" data-clock="${iAmLocked() ? 'Picks show in' : ''}"></small>` : ''}</div>`
    + (isHost() && S.phase === 'pick' ? '<button class="btn gray small" data-a="topicEdit" aria-label="Change the word">✏️<span> Word</span></button><button class="btn gray small" data-a="topicNew" aria-label="New random word">🎲</button>' : '');
  $('players').innerHTML = playersHTML();

  const pick = canPick();
  syncStars();
  const filter = pick && onlyStars && !marking;
  $('grid').classList.toggle('marking', pick && marking);
  $('grid').classList.toggle('few', filter);
  const cards = S.deck.filter((id) => !filter || stars.has(id) || mine.includes(id)).map((id) => {
    const i = mine.indexOf(id);
    let cls = i >= 0 ? 'sel' : (!marking && (iAmLocked() || mine.length >= S.pickCount) ? 'off' : '');
    if (mySeat() == null) cls = '';   // 👀 a watcher just looks
    if (pick && stars.has(id)) cls += ' star';
    return { id, cls, n: i >= 0 ? i + 1 : 0 };
  });
  drawGrid(shortBarHTML(), cards);

  // The tray: my picks in order, and the lock-in button.
  let tray = '';
  if (S.phase === 'pick' && mySeat() != null) {
    const slots = Array.from({ length: S.pickCount }, (_, i) => (mine[i] ? cardHTML(mine[i], { n: i + 1, a: pick ? 'unpick' : '', eager: true }) : `<div class="pc empty">${i + 1}</div>`));
    tray = `<div class="slots">${slots.join('')}</div>`;
    if (iAmLocked()) tray += '<div class="msg">✅ Locked in!</div><button class="btn gray small" data-a="unlock">✏️ Change</button>';
    else if (mine.length < S.pickCount) tray += `<div class="msg">${mine.length ? `${S.pickCount - mine.length} more…` : 'Tap the best one first!'}</div>`;
    else tray += '<button class="btn go" data-a="lock">✅ Lock in</button>';
    if (isHost() && S.locked.some(Boolean) && E.waitingFor(S, awaySeats()).length) tray += '<button class="btn gray small" data-a="revealNow">⏭️ Show picks now</button>';
    if (isHost() && until) tray += '<button class="btn gray small" data-a="more">➕ Time</button>';
  } else if (S.phase === 'pick' && watching()) {
    // 👀 a watcher has no picks: everyone's picks show at the reveal
    tray = `<div class="msg">👀 Watching. Everyone’s picks show when they’ve all locked in.</div>`;
  }
  drawTray(tray);
}
// Only the parts of the tray that changed are replaced, so the pictures already in the slots don't flash.
function drawTray(html) {
  const t = $('tray');
  if (t.dataset.html === html) return;
  t.dataset.html = html;
  const tmp = document.createElement('div'); tmp.innerHTML = html;
  const oldSlots = t.querySelector('.slots'), newSlots = tmp.querySelector('.slots');
  if (oldSlots && newSlots && oldSlots.children.length === newSlots.children.length) {
    [...newSlots.children].forEach((n, i) => { const o = oldSlots.children[i]; if (o.outerHTML !== n.outerHTML) o.replaceWith(n.cloneNode(true)); });
    while (oldSlots.nextSibling) oldSlots.nextSibling.remove();
    [...tmp.childNodes].slice(1).forEach((n) => t.append(n));
  } else t.innerHTML = html;
}

// Redraws the picture grid. When the same pictures are showing, only their marks change (selected, star,
// number), so the photos aren't rebuilt: rebuilding them made pictures flash when tapped.
function drawGrid(bar, cards) {
  const g = $('grid'), key = cards.map((c) => c.id).join(',');
  if (g.dataset.key !== key || !g.querySelector('.pc')) {
    g.innerHTML = bar + cards.map((c) => cardHTML(c.id, { n: c.n, cls: c.cls, a: 'card' })).join('');
    g.dataset.key = key; g.dataset.bar = bar;
    return;
  }
  if (g.dataset.bar !== bar) {
    const old = g.querySelector('.shortbar');
    if (old) old.outerHTML = bar || ''; else if (bar) g.insertAdjacentHTML('afterbegin', bar);
    g.dataset.bar = bar;
  }
  const els = g.querySelectorAll('.pc');
  cards.forEach((c, i) => {
    const el = els[i];
    const cls = `pc ${c.cls}`.trim();
    if (el.className.trim() !== cls) el.className = cls;
    let n = el.querySelector('.n');
    if (c.n) { if (!n) { n = document.createElement('span'); n.className = 'n'; el.append(n); } if (n.textContent !== String(c.n)) n.textContent = c.n; } else if (n) n.remove();
  });
}

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '', wide = false;
  const PS = PV(), hold = isHost() ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'topic') h = topicHTML();
  else if (ui === 'confirmLeave') h = `${NAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
  else if (!S && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || `<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  else if (S && S.phase !== 'pick') { h = revealHTML(); wide = true; }
  $('modal').innerHTML = h;
  $('modal').classList.toggle('wide', wide);
  $('overlay').classList.toggle('show', !!h);
}

/* ───────── the reveal: all at once, or 🥁 one card at a time ───────── */
// One by one: every card starts face down, then they flip one at a time, going around the players spot by spot
// (everyone's 1st, then everyone's 2nd…), lowest score of the round first. A card lights up gold (or green) as soon
// as the card it matches is showing too. Scores wait until every card is up.
const revealOrder = () => S.sides.map((_, i) => i).sort((a, b) => S.last.sidePts[b] - S.last.sidePts[a] || a - b).reverse();
function flipSeq() {
  const L = S.last, seq = [], seats = revealOrder().flatMap((i) => S.sides[i]);
  const most = Math.max(0, ...seats.map((k) => (L.picks[k] || []).length));
  for (let j = 0; j < most; j++) for (const k of seats) if ((L.picks[k] || [])[j]) seq.push(`${k}:${j}`);
  return seq;
}
// ms per flip: about a second each, quicker with lots of cards so the whole reveal stays under about 20 s
const flipStep = (n) => Math.max(400, Math.min(1100, Math.floor(20000 / Math.max(1, n))));
const revealTime = () => { if (!S.slow || !S.last) return 0; const n = flipSeq().length; return n * flipStep(n) + 1500; };
let revealKey = '', revealStart = 0, revealTick = 0;
// The set of cards showing ('seat:spot'), or null when all of them are.
function revealShown() {
  if (!S.slow) return null;
  const seq = flipSeq(), step = flipStep(seq.length);
  const key = `${S.id}:${S.round}`;
  if (key !== revealKey) { revealKey = key; revealStart = Date.now(); }
  const shown = Math.min(seq.length, 1 + Math.floor((Date.now() - revealStart) / step));
  clearTimeout(revealTick);
  if (shown >= seq.length) return null;
  revealTick = setTimeout(() => { render(); document.querySelector('.pc.flipnew')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, step - ((Date.now() - revealStart) % step) + 30);
  return { up: new Set(seq.slice(0, shown)), last: seq[shown - 1] };
}

function revealHTML() {
  const L = S.last, me = mySeat(), final = S.phase === 'over';
  const flips = revealShown(), all = !flips;
  const up = (k, j) => all || flips.up.has(`${k}:${j}`);
  const back = (j) => `<div class="pc back"><span class="n">${j + 1}</span><span class="q">❓</span></div>`;
  // one card: face down until its turn; the newest one flips in
  const card = (k, j, id, o) => (up(k, j) ? cardHTML(id, { ...o, cls: `${o.cls || ''}${!all && flips.last === `${k}:${j}` ? ' flipnew' : ''}` }) : back(j));
  let h = `<h2>🎯 ${esc(L.topic)}</h2>`;
  const row = (k, cards) => `<div class="rvp"><span class="nm"><span class="av" style="font-size:18px">${pAvatar(S.players[k])}</span>${esc(nameOf(k))}</span><div class="cards">${cards}</div></div>`;
  const none = '<span class="soft">(didn’t pick)</span>';
  // Order: best score this round first; one by one, the best comes last.
  const order = S.slow ? revealOrder() : S.sides.map((_, i) => i).sort((a, b) => L.sidePts[b] - L.sidePts[a]);
  h += '<div class="rv">';
  for (const i of order) {
    const members = S.sides[i];
    const label0 = S.mode === 'duo' ? `🤝 ${esc(sideMembers(i))}` : S.mode === 'teams' ? `${TEAM_NAMES[i]} team · ${esc(sideMembers(i))}` : `<span class="av" style="font-size:20px">${pAvatar(S.players[members[0]])}</span> ${esc(sideName(i))}`;
    let body = '';
    if (S.mode !== 'everyone') {
      const [a, b] = members;
      const pa = L.picks[a], pb = L.picks[b];
      const top = S.orderBonus ? E.compare(pa, pb).same : [];   // matched in order from the 1st spot
      // gold (or green) once the partner's matching card is showing too
      const cls = (id, other, ok) => { const j = other.indexOf(id); return j >= 0 && up(ok, j) ? (top.includes(id) ? 'same' : 'match') : ''; };
      body = row(a, pa.length ? pa.map((id, j) => card(a, j, id, { n: j + 1, cls: cls(id, pb, b) })).join('') : none)
        + row(b, pb.length ? pb.map((id, j) => card(b, j, id, { n: j + 1, cls: cls(id, pa, a) })).join('') : none);
    } else {
      const k = members[0], p = L.picks[k];
      // Green when someone else matched this one AND every spot above it, in order.
      const sameSpot = (id, j) => S.orderBonus && L.picks.some((q, o) => o !== k && E.compare(p, q).same.length > j);
      const seenElsewhere = (id) => L.picks.some((q, o) => o !== k && q.some((x, jj) => x === id && up(o, jj)));
      body = `<div class="rvp"><div class="cards">${p.length ? p.map((id, j) => {
        const others = (L.counts[id] || 1) - 1;
        // The badge shows the points this picture earned: 1 for each other player who picked it, +1 more with
        // each one it matched in order from the 1st spot (when the bonus is on).
        const pts = L.picks.reduce((t, q, o) => t + (o === k || !q.includes(id) ? 0 : 1 + (S.orderBonus && E.compare(p, q).same.length > j ? 1 : 0)), 0);
        const lit = others && (all || seenElsewhere(id));
        return card(k, j, id, { n: j + 1, cls: lit ? (sameSpot(id, j) ? 'same' : 'match') : '', badge: all && pts ? `+${pts}` : '' });
      }).join('') : none}</div></div>`;
    }
    h += `<div class="rvrow" style="border-color:${sideColor(i)}"><div class="hd">${label0}${all ? `<span class="pts">+${L.sidePts[i]}</span>` : ''}</div>${body}</div>`;
  }
  h += '</div>';
  // Scores wait until everyone is showing.
  if (!all) return h + '<div class="row"><button class="btn gray small" data-a="showAll">⏩ Show all</button></div>';
  h += `<p class="soft" style="font-size:15px">${S.mode !== 'everyone' ? '⭐ Gold = you both picked it.' : '⭐ Gold = someone else picked it too (+ the points it earned).'}${S.orderBonus ? ' 💚 Green = same spot, in order from the 1st, +1 more!' : ''}</p>`;
  // Standings
  const pl = E.places(S);
  const rank = S.sides.map((_, i) => i).sort((a, b) => S.scores[b] - S.scores[a]);
  if (S.mode === 'duo') h += duoSummaryHTML(final);
  else h += `<h3>${final ? '🏆 Final scores' : '⭐ Scores'}</h3>` + rank.map((i) => `<div class="rank ${final && pl[i] === 1 ? 'win' : ''}"><span>${placeTxt(pl[i])} ${S.mode === 'teams' ? `${TEAM_NAMES[i]} team <small>(${esc(sideMembers(i))})</small>` : esc(sideName(i))}</span><b>${S.scores[i]}</b></div>`).join('');
  if (final && practice) { /* 🎓 the coach offers what's next */ } else if (final) {
    if (S.mode !== 'duo') h += reportNote();
    if (!watching()) h += friendButton(S.players);   // 👥 ask the other players to be friends
    h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
      : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  } else {
    h += `<p class="soft">${S.end.type === 'rounds' ? `${S.end.value - S.round} round${S.end.value - S.round === 1 ? '' : 's'} left.` : `First to ${S.end.value} wins.`}</p>`;
    if (until) h += '<p class="clockline" data-clock="Next round in"></p>';
    h += isHost() ? `<div class="row"><button class="btn go" data-a="next">▶️ Next round</button>${until ? '<button class="btn gray small" data-a="hold">✋ Wait</button>' : ''}<button class="btn gray small" data-a="people">👥 Players</button></div>` : '<p class="soft">⏳ Waiting for the host to start the next round…</p>';
  }
  return h;
}

function topicHTML() {
  return `<h2>✏️ Change the word</h2><p class="soft">Type any word, or roll a new one. Everyone picks again.</p>
    <div class="prow"><input data-f="topic" value="${esc(form.topic)}" maxlength="40" placeholder="Like: Pizza party" autocomplete="off"></div>
    <div class="row"><button class="btn gray" data-a="close">↩️ Cancel</button><button class="btn gray" data-a="topicNew">🎲 Random</button><button class="btn go" data-a="topicSet">✅ Use it</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">🧠 Mind Match</h2><p class="soft">Pick the pictures that fit the word. Do you think alike?</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room<small>Then share the code. 2 to 8 players, each on their own device</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="duelbox" id="duels">${duels.card()}</div>
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round with pretend players</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a><a class="btn gray small" href="credits.html" style="display:grid;place-items:center;text-decoration:none;color:#fff">📷 Photo credits</a></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
// What each waiting-room setting means, for the pop-up when someone taps it.
const CFG_HELP = {
  mode: 'How people play together.\n👥 Teams: teams of 2. Your team scores when you and your partner pick the same pictures. The host can tap a player’s team to change it.\n🙋 Everyone: no teams. You score a point for each picture you share with each other player.\n🤝 Duo: just 2 players on one team, trying to beat your best score.',
  picks: 'How many pictures each player picks every round. Picking 5 gives you more chances to match.',
  bonus: 'When this is On, matching in the same order from the top scores extra. Same picture in 1st place? +1 more. Same 2nd too? +1 more again. When it’s Off, only matching pictures count.',
  slow: 'How the picks are shown at the end of a round. 🥁 One by one flips the cards over one at a time, going around everyone. ⚡ All at once shows everybody straight away.',
  end: 'How the game finishes. ⭐ At a score: the first to reach the points wins. 🔁 After rounds: play that many rounds, then the best score wins.',
  points: 'How many points you need to win. A bigger number makes a longer game.',
  rounds: 'How many rounds to play before the game ends. A bigger number makes a longer game.',
  pickTime: 'How long everyone gets to pick their pictures. When time runs out, the picks of everyone who locked in are shown, and anyone who didn’t lock in scores 0 that round. “∞ None” means no time limit.',
  nextTime: 'How long the picks stay on the screen before the next round starts by itself. “👆 Host taps” means the next round only starts when the host taps ▶️ Next round.',
};
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;

// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// A round: picking (about 70% of the pick time, or 1 to 1.5 min with no limit), the one-by-one reveal, then looking at
// the picks (the next-round time, or about 20 s until the host taps). Rounds: as set, or the target ÷ the leader's points a round.
function lengthGuess(c, players) {
  const duo = c.mode === 'duo', everyone = c.mode === 'everyone', picks = c.picks === 3 ? 3 : 5;
  const n = Math.max(2, players), sides = duo ? 2 : everyone ? n : Math.max(2, Math.floor(n / 2));
  const pickSec = c.pickTime ? c.pickTime * 0.7 : picks === 5 ? 90 : 60;
  const flips = n * picks;   // 🥁 one by one: every card flips in turn (flipStep)
  const showSec = (c.slow !== false ? flips * Math.max(0.4, Math.min(1.1, 20 / flips)) + 1.5 : 0) + (c.nextTime || 20) + 2;
  const roundMin = (pickSec + showSec) / 60;
  // A pair usually shares about 1.6 of 5 pictures (1 of 3); everyone scores with every other player; the leader gets a bit more.
  const pairPts = (picks === 5 ? 1.6 : 1) * (c.orderBonus ? 1.25 : 1);
  const leadPts = pairPts * (everyone ? n - 1 : 1) * 1.2;
  const byRounds = duo || c.endType === 'rounds';
  const rounds = byRounds ? Math.max(1, c.endValue || 8) : Math.max(2, Math.ceil((c.endValue || 15) / leadPts));
  return {
    minutes: rounds * roundMin, players: n,
    key: `mode=${duo ? 'duo' : everyone ? 'everyone' : 'teams'}|picks=${picks}|bonus=${c.orderBonus ? 1 : 0}|end=${byRounds ? 'rounds' : 'points'}|to=${c.endValue || 0}|pick=${c.pickTime || 0}|next=${c.nextTime || 0}|slow=${c.slow === false ? 0 : 1}`,
    how: `About ${rounds} rounds of about ${Math.max(1, Math.round(roundMin * 2) / 2)} min each with ${n} players.${byRounds ? '' : ' A bigger "Points to win" number means more rounds.'}`,
  };
}
// The settings a game started with, in the waiting room's shape (for the ⏱ guess when it ends).
const gameCfg = () => ({ mode: S.mode, picks: S.pickCount, orderBonus: S.orderBonus, endType: S.end.type, endValue: S.end.value,
  pickTime: S.timers?.pick || 0, nextTime: S.timers?.next || 0, slow: S.slow !== false });
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const person = (x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>`
    + (c.mode === 'teams' ? (host ? `<button class="teamchip" style="background:${TEAM_COLORS[x.team % 4]}" data-a="teamOf" data-v="${i}">${TEAM_NAMES[x.team % 4]} ↻</button>` : `<span class="you" style="background:${TEAM_COLORS[x.team % 4]};color:#2b1b5a">${TEAM_NAMES[x.team % 4]}</span>`) : '')
    + '</div>';
  let people = L.map(person).join('');
  const tp = c.mode === 'teams' ? teamProblem(L) : c.mode === 'duo' && L.length !== 2 ? 'Duo is for exactly 2 players.' : null;
  const duo = c.mode === 'duo';
  const rec = duo && L.length === 2 ? duoBest(duoKey(L, { picks: c.picks, orderBonus: c.orderBonus, rounds: c.endValue })) : null;
  const rounds = duo || c.endType === 'rounds';
  const endOpts = rounds ? ROUNDS.map((v) => [v, `${v}`]) : TARGETS[c.mode].map((v) => [v, `${v}`]);
  const settings = host ? `
    <div class="step"><span>${tip('🎮 Mode', CFG_HELP.mode)}</span>${seg([['teams', '👥 Teams'], ['everyone', '🙋 Everyone'], ['duo', '🤝 Duo']], c.mode, 'cfgMode')}</div>
    ${duo ? '<p class="soft" style="font-size:15px">🤝 Just the 2 of you on one team. Match as many as you can and beat your best score!</p>' : ''}
    <div class="step"><span>${tip('🖼️ Pick', CFG_HELP.picks)}</span>${seg([[3, '3 cards'], [5, '5 cards']], c.picks, 'cfgPicks')}</div>
    <div class="step"><span>${tip('🎯 Same spot bonus', CFG_HELP.bonus)}</span>${seg([[0, 'Off'], [1, 'On']], c.orderBonus ? 1 : 0, 'cfgBonus')}</div>
    <div class="step"><span>${tip('🥁 Show picks', CFG_HELP.slow)}</span>${seg([[1, '🥁 One by one'], [0, '⚡ All at once']], c.slow === false ? 0 : 1, 'cfgSlow')}</div>
    ${duo ? '' : `<div class="step"><span>${tip('🏁 Game ends', CFG_HELP.end)}</span>${seg([['points', '⭐ At a score'], ['rounds', '🔁 After rounds']], c.endType, 'cfgEnd')}</div>`}
    <div class="step"><span>${rounds ? tip('🔁 Rounds', CFG_HELP.rounds) : tip('⭐ Points to win', CFG_HELP.points)}</span>${seg(endOpts, c.endValue, 'cfgValue')}</div>
    <div class="step"><span>${tip('⏱️ Time to pick', CFG_HELP.pickTime)}</span>${seg(PICK_TIMES, c.pickTime ?? 0, 'cfgPickTime')}</div>
    <div class="step"><span>${tip('⏭️ Next round', CFG_HELP.nextTime)}</span>${seg(NEXT_TIMES, c.nextTime ?? 0, 'cfgNextTime')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the picks are shown. 👥 lets you take out someone who’s stuck.</p>`
    : settingsList([
      { label: '🎮 Mode', value: duo ? '🤝 Duo' : c.mode === 'teams' ? '👥 Teams' : '🙋 Everyone', text: CFG_HELP.mode },
      { label: '🖼️ Pick', value: `${c.picks} cards`, text: CFG_HELP.picks },
      { label: '🎯 Same spot bonus', value: c.orderBonus ? 'On' : 'Off', text: CFG_HELP.bonus },
      { label: '🥁 Show picks', value: c.slow === false ? '⚡ All at once' : '🥁 One by one', text: CFG_HELP.slow },
      duo ? null : { label: '🏁 Game ends', value: c.endType === 'rounds' ? '🔁 After rounds' : '⭐ At a score', text: CFG_HELP.end },
      rounds ? { label: '🔁 Rounds', value: `${c.endValue}`, text: CFG_HELP.rounds } : { label: '⭐ Points to win', value: `${c.endValue}`, text: CFG_HELP.points },
      { label: '⏱️ Time to pick', value: (PICK_TIMES.find((o) => o[0] === (c.pickTime ?? 0)) || [, '?'])[1], text: CFG_HELP.pickTime },
      { label: '⏭️ Next round', value: (NEXT_TIMES.find((o) => o[0] === (c.nextTime ?? 0)) || [, '?'])[1], text: CFG_HELP.nextTime },
    ]);
  const can = L.length >= 2 && !tp;
  return `${NAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    ${roomUnlinked() ? '<p class="note">📡 Reconnecting the room… New players can’t join for a moment. Keep this screen open.</p>' : ''}
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${host && c.mode === 'teams' && L.length >= 4 ? '<div class="row" style="margin-top:0"><button class="btn gray small" data-a="mixTeams">🔀 Mix up teams</button></div>' : ''}
    ${tp ? `<p class="note">${esc(tp)}${L.length === 2 ? ' Or play 🤝 Duo or 🙋 Everyone.' : L.length % 2 || L.length < 4 ? ' Or play 🙋 Everyone mode.' : ''}</p>` : ''}
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('mind-match', lengthGuess(c, Math.max(2, L.length)))}
    ${settings}
    ${duo && L.length === 2 ? `<p class="note">🏆 ${rec ? `Your best with these rules: ${rec.score}. Beat it!` : 'No best score yet with these rules. Set one!'}</p>` : ''}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${can ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  const cs = (ids, mark = []) => ids.map((id, j) => cardHTML(id, { n: j + 1, cls: mark.includes(id) ? 'match' : '' })).join('');
  return `<div class="help"><h2 style="text-align:center">❓ How to play Mind Match</h2>
  <p>🎯 <b>Goal:</b> think alike! Pick the same pictures as your partner.</p>
  <p>🖼️ Everyone gets the <b>same 54 pictures</b>. Each game picks 54 new ones from about 440, and only uses words that some of them fit.</p>
  <p>💬 Each round shows a <b>word</b>, like <b>Summer</b>. Secretly tap the ${'3 or 5'} pictures that fit it best, best one first, then tap <b>✅ Lock in</b>.</p>
  <div class="ex"><span>You:</span>${cs(['watermelon', 'pool-fun', 'sunflower'], ['watermelon', 'pool-fun'])}</div>
  <div class="ex"><span>Partner:</span>${cs(['pool-fun', 'watermelon', 'sundae'], ['watermelon', 'pool-fun'])}</div>
  <p>⭐ When everyone has locked in, the picks are shown one team (or player) at a time, or all at once if the host chooses. You both picked 🍉 and the pool, so your team gets <b>2 points</b>.</p>
  <h3>⭐ Too many to choose from?</h3>
  <p>Tap <b>⭐ Shortlist</b>, then tap every picture that <b>might</b> fit. Tap <b>✅ Done</b> and only your ⭐ pictures stay, so you can pick your best ones from them. Only you see your stars.</p>
  <h3>👥 Teams mode</h3>
  <p>Play in teams of 2. Your team scores a point for each picture you and your partner both picked.</p>
  <h3>🙋 Everyone mode</h3>
  <p>No teams, so any number can play. You score a point for each picture you share with each other player. If 2 other people picked the pool too, that's 2 points!</p>
  <h3>🤝 Duo mode</h3>
  <p>Just 2 players on the same team, with nobody to beat. Play some rounds, match as many as you can, and try to beat your best score!</p>
  <h3>🎯 Same spot bonus</h3>
  <p>If the host turns it on, matching <b>in order from the top</b> scores more. Both put the same picture 1st? +1 more. The same 2nd too? +1 more again, and so on. It stops at the first spot that's different, so a match only in 3rd place is just a normal match.</p>
  <h3>🏁 The end</h3>
  <p>The host chooses: the first to a score wins, or the best score after some rounds.</p>
  <p>👀 Press and hold a picture to see it big. The host can ✏️ type their own word or 🎲 roll a new one.</p>
  <h3>📬 Challenge a friend</h3>
  <p>Play with a friend without being on at the same time. Take turns: choose a word and pick 3 pictures for it. Your friend picks for your word without seeing yours, and then you both see how you matched. Then they choose the next word for you. After 5 words, your points together are the score to beat next time!</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'card': {
      if (!S || S.phase !== 'pick' || mySeat() == null) return;   // 👀 watchers can't pick
      if (iAmLocked()) { toast('Tap ✏️ Change to change your picks.'); return; }
      if (marking) { if (stars.has(v)) stars.delete(v); else stars.add(v); render(); return; }
      const i = mine.indexOf(v);
      if (i >= 0) mine.splice(i, 1);
      else if (mine.length < S.pickCount) mine.push(v);
      else { toast(`You already have ${S.pickCount}. Tap one to take it back.`); return; }
      render(); return;
    }
    case 'starsMark': marking = true; onlyStars = false; render(); return;
    case 'starsDone': marking = false; onlyStars = stars.size > 0; render(); $('gridWrap').scrollTo({ top: 0, behavior: 'smooth' }); return;
    case 'starsOnly': onlyStars = true; marking = false; render(); return;
    case 'starsAll': onlyStars = false; render(); return;
    case 'starsClear': stars = new Set(); onlyStars = false; marking = false; render(); return;
    case 'unpick': if (canPick()) { mine = mine.filter((x) => x !== v); render(); } return;
    case 'lock': if (canPick() && mine.length === S.pickCount) send({ t: 'lock', ids: mine.slice() }); return;
    case 'unlock': send({ t: 'unlock' }); return;
    case 'revealNow': send({ t: 'reveal' }); return;
    case 'more': send({ t: 'more' }); return;
    case 'people': tools.open(); return;
    case 'hold': send({ t: 'hold' }); return;
    case 'topicEdit': form.topic = ''; uiBack = null; ui = 'topic'; render(); setTimeout(() => document.querySelector('[data-f="topic"]')?.focus(), 50); return;
    case 'topicNew': ui = null; send({ t: 'topic', text: null }); render(); return;
    case 'topicSet': if (!form.topic.trim()) { toast('Type a word first.'); return; } ui = null; send({ t: 'topic', text: form.topic }); render(); return;
    case 'next': send({ t: 'next' }); return;
    case 'showAll': revealStart = -1e15; render(); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = uiBack === 'menu' && (S || NET.lobby) ? null : uiBack; uiBack = null; render(); return;
    case 'back': ui = uiBack || ((S || NET.lobby) ? null : 'menu'); uiBack = null; render(); return;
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
        if (navigator.share) await navigator.share({ title: 'Mind Match', text: `Join my Mind Match game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // lobby settings (host)
    case 'cfgMode':
      if (!isHost()) return;
      if (v === 'duo') Object.assign(NET.cfg, { mode: v, endType: 'rounds', endValue: ROUNDS.includes(NET.cfg.endValue) ? NET.cfg.endValue : 8 });
      else { NET.cfg.mode = v; NET.cfg.endValue = NET.cfg.endType === 'rounds' ? NET.cfg.endValue : (v === 'teams' ? 15 : 20); }
      if (v === 'teams') autoTeams();
      pump(); return;
    case 'cfgPicks': if (isHost()) { NET.cfg.picks = n; pump(); } return;
    case 'cfgBonus': if (isHost()) { NET.cfg.orderBonus = !!n; pump(); } return;
    case 'cfgSlow': if (isHost()) { NET.cfg.slow = !!n; pump(); } return;
    case 'cfgEnd': if (isHost()) { NET.cfg.endType = v; NET.cfg.endValue = v === 'rounds' ? 8 : (NET.cfg.mode === 'teams' ? 15 : 20); pump(); } return;
    case 'cfgValue': if (isHost()) { NET.cfg.endValue = n; pump(); } return;
    case 'cfgPickTime': if (isHost() && PICK_TIMES.some((o) => o[0] === n)) { NET.cfg.pickTime = n; pump(); } return;
    case 'cfgNextTime': if (isHost() && NEXT_TIMES.some((o) => o[0] === n)) { NET.cfg.nextTime = n; pump(); } return;
    case 'teamOf': {
      if (!isHost()) return;
      const L = NET.lobby, teams = Math.max(1, Math.ceil(L.length / 2));
      if (L[n]) L[n].team = (L[n].team + 1) % teams;
      pump(); return;
    }
    case 'mixTeams': if (isHost()) { autoTeams(true); pump(); } return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); duels.start(); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; duels.signedOut(); render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

// Press and hold a picture to see it big.
let holdTimer = 0, held = false;
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-z]'); held = false;
  if (!el) return;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    held = true;
    const id = el.dataset.z, z = $('zoom');
    z.querySelector('img').src = `pics/${id}.jpg`;
    z.querySelector('img').alt = CARD.get(id)?.name || '';
    z.classList.add('show');
  }, 450);
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(ev, () => clearTimeout(holdTimer));
document.addEventListener('scroll', () => clearTimeout(holdTimer), true);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-z]')) e.preventDefault(); });
$('zoom').onclick = () => $('zoom').classList.remove('show');

document.addEventListener('click', (e) => {
  if (held) { held = false; return; } // that tap was a press-and-hold
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const f = e.target.dataset?.f;
  if (f === 'topic') act('topicSet');
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());
addEventListener('resize', render);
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
verify().then(() => { render(); flushPending(); duels.start(); }).catch(() => {});
window.__mm = { get S() { return S; }, NET, E, act, get mine() { return mine; }, get practice() { return practice; } };
