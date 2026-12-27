// Doodle Telephone: screens, controls, online play and stats. The rules live in engine.js (window.DoodleEngine),
// the words in words.js and the drawing canvas in pad.js.
// Online only: the host's browser runs the game and everyone else connects to it over PeerJS (like Draw & Guess).
// Sign-in, avatars and camera/mic use Pinochle's shared code, so one account works in every game.
//
// Drawings: while you draw, your device sends each stroke to the host as small "ops", so the host always has your
// drawing (for when time runs out, or if you reload). Tapping ✅ sends the whole drawing once more. Nobody else
// sees a drawing until it's their turn to guess it, or until the show at the end. Finished drawings are fetched
// from the host by id ('<chain>.<page>') and kept, so they only travel once.
//
// Nobody gets stuck: the host picks time limits, can go on without waiting, add time, and take a player out of
// the game (or let them back in) from 👥. Players who drop out are not waited for.
//
// ⭐ Backup host: during a game the host keeps a copy of it on one other player's device. If the host leaves or
// their device goes away, that device opens the same room again and carries on, and everyone rejoins by themselves.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { partsOf, makePDF } from './pdf.js';
import { albumOf, isWhole, keepHere, keepOnline, listHere, listOnline, getAlbum, shareKey, getShared, KEEP_DAYS } from './albums.js';
import { shapeRow, bucketBtn, swatches, shapesIcon } from '../pinochle/js/shapes.js';
import { Pad, COLORS, SIZES, BRUSHES, cleanStrokes, isBlank, drawStrokes, W as PW, H as PH } from './pad.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { usageGame } from '../pinochle/js/usage.js';
// 🎓 Practice round with pretend players and a coach (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, no chain pages until the show at the end).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers, small } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
const GAME_TAG = gameNameTag('📞 Doodle Telephone'); // shown at the top of what ☰ opens and of the waiting room

const E = window.DoodleEngine;
const WORDS = window.DoodleWords;
const ONLINE_KEY = 'doodleTel.online.v1', CFG_KEY = 'doodleTel.setup', TOOL_KEY = 'doodleTel.tool';
const DONE_KEY = 'doodleTel.reported', PENDING_KEY = 'doodleTel.pendingReports', NAME_KEY = 'doodleTel.name', TOKEN_KEY = 'doodleTel.token';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 16, MIN_PLAYERS = 3;
const STARTS = [['both', '🎲✍️ Pick or write'], ['pick', '🎲 Pick 1 of 3'], ['write', '✍️ Write your own']];
const LEVELS = [['easy', '🙂 Easy'], ['medium', '😎 Medium'], ['hard', '🤯 Hard'], ['mix', '🎲 Mix']];
const JUDGES = [['auto', '🤖 Computer'], ['owner', '📖 Chain owner'], ['vote', '🗳️ Everyone votes']];
const JUDGE_INFO = {
  auto: 'The computer checks (capitals, plurals, “a/the” and one wrong letter don’t matter). The host or the chain’s owner can change it.',
  owner: 'The chain’s owner taps ✅ or ❌ for each guess in their chain.',
  vote: 'During the show, everyone taps ✅ or ❌ on each guess. Most votes wins (a tie goes by the computer’s check).',
};
const SCORES = [
  ['match', '✅ Guess matches', `+${E.PTS.match} to the guesser and +${E.PTS.match} to the artist when a guess matches the drawing’s word`],
  ['fav', '❤️ Favorite drawing', `Everyone picks a favorite drawing in each chain: +${E.PTS.fav} for each vote your drawing gets`],
  ['team', '🌈 Perfect chain', `The last guess is the start word again: everyone wins +${E.PTS.team}`],
];
const DRAW_TIMES = [[60, '1 min'], [120, '2 min'], [180, '3 min'], [300, '5 min'], [0, '∞ None']];
const GUESS_TIMES = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [180, '3 min'], [0, '∞ None']];

let S = null;            // the whole game (host only)
let V = null;            // what this device may see: the host's view for my seat
let ui = 'menu';         // screen on top: 'menu' | 'stats' | 'help' | 'people' | 'kick' | 'confirmLeave' | 'chain' | 'pdf' | 'link' | 'albums' | 'album' | null
let uiBack = 'menu';
let statsView = null;
let kickSeat = -1, chainSel = -1;
const DEFAULTS = { start: 'both', level: 'easy', judge: 'auto', match: true, fav: true, team: true, draw: 120, guess: 60 };
const cfg = Object.assign({ ...DEFAULTS }, loadJSON(CFG_KEY) || {});
cfg.judge = DEFAULTS.judge;   // a new room always starts with the 🤖 computer checking guesses (Play again keeps the room's choice)
for (const [k, opts] of [['start', STARTS], ['level', LEVELS], ['judge', JUDGES], ['draw', DRAW_TIMES], ['guess', GUESS_TIMES]]) {
  if (!opts.some((o) => o[0] === cfg[k])) cfg[k] = DEFAULTS[k];
}
for (const [k] of SCORES) cfg[k] = cfg[k] !== false;
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
// My brush (kept between games).
const tool = Object.assign({ color: COLORS[0], size: SIZES[1], eraser: false, brush: 'pen' }, loadJSON(TOOL_KEY) || {});
if (!BRUSHES.some(([b]) => b === tool.brush)) tool.brush = 'pen';
if (!COLORS.includes(tool.color)) tool.color = COLORS[0];
if (!SIZES.includes(tool.size)) tool.size = SIZES[1];
tool.shape = null; tool.bucket = false; tool.more = COLORS.indexOf(tool.color) >= 10;   // always start with a brush

// mode: 'offline' (not in a room), 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
// The lobby settings a game was played with (so Play again, or a new host after a handoff, keeps them).
const cfgOf = (g) => ({ start: g.start, level: g.level, judge: g.judge, match: !!g.score?.match, fav: !!g.score?.fav,
  team: !!g.score?.team, draw: g.timers?.draw ?? DEFAULTS.draw, guess: g.timers?.guess ?? DEFAULTS.guess });
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost && !practice,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (V ? V.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
foldPlayers('doodle-telephone', {
  always: true,
  extra: () => (!small() || !V ? '' : V.phase === 'word' ? '🌱 Start word' : E.working(V) ? `Round ${V.round} of ${V.nRounds}` : V.phase === 'reveal' ? `📖 Chain ${V.rev.c + 1} of ${V.rev.n}` : ''),
});   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : V ? (V.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (V ? V.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    NET.cfg = cfgOf(S);                                                   // the same settings as this game
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    lastReport = ''; backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, cfg: V ? cfgOf(V) : { ...NET.cfg } });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
  min: MIN_PLAYERS,
});
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() { if (practice) return;
  if (NET.mode !== 'host' || !S) return;
  // Too big to keep (a long game full of drawings)? Then don't leave an old copy behind to come back to.
  try { localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { try { localStorage.removeItem(ONLINE_KEY); } catch (x) { /* */ } }
}
let saveTimer = 0;
const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = 0; save(); }, 2000); };
// "1 word", "2 words": told to whoever picks a start word and to whoever guesses its drawing.
const wordCount = (t) => { const n = String(t || '').trim().split(/\s+/).filter(Boolean).length; return `${n} ${n === 1 ? 'word' : 'words'}`; };
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const isHost = () => NET.mode === 'host';

/* ───────── who's who ───────── */
const mySeat = () => (V && V.players[NET.seat] ? NET.seat : null);
// Players who dropped out more than GRACE ago: not waited for. (A quick reload, a phone that slept for a moment,
// or the host reloading, which drops everyone at once, gets that long to come back first.)
const GRACE = 15000;
const awaySeats = () => (S ? S.players.map((p, k) => (p.away && Date.now() - (p.awayAt || 0) > GRACE ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (k) => (k === mySeat() ? 'You' : V.players[k]?.name || '?');
const pAvatar = (p) => (p?.away ? '💤' : avatarHTML(p?.userId, p?.emoji || '🙂'));
const av = (k, size = '') => `<span class="av" ${size ? `style="font-size:${size}"` : ''}>${pAvatar(V.players[k])}</span>`;
const scoring = (v = V) => !!v && Object.values(v.score).some(Boolean);

/* ───────── the show never gets stuck ─────────
   The chain's owner taps ▶, and the host always can too. If the owner is away or has left, or nobody has gone on for a
   while (a phone in a pocket doesn't always count as away), everyone in the game gets the ▶ button. */
const SHOW_IDLE = 20000, VOTE_IDLE = 30000;
let revAt = 0, revKey = '';            // host: when the show last moved on
const revSpot = (R) => `${R.c}:${R.step}:${R.stage}`;
function markShow() {
  const key = S.phase === 'reveal' ? `${S.id}:${revSpot(S.rev)}` : '';
  if (key !== revKey) { revKey = key; revAt = Date.now(); }
}
const ownerGone = (v) => { const o = v.players[v.chains?.[v.rev.c]?.owner ?? v.rev.owner]; return !o || !!o.away || !!o.out; };
const anyoneCanGo = (v, idle) => ownerGone(v) || idle > SHOW_IDLE;
let showFree = '';                     // every device: which buttons are open now (tick() draws them when that changes)
const idleNow = () => (V?.rev ? Date.now() - V.revSince : 0);
const freeKey = () => (V?.phase === 'reveal' ? `${V.id}:${revSpot(V.rev)}:${anyoneCanGo(V, idleNow())}:${idleNow() > VOTE_IDLE}` : '');

/* ───────── the game loop on the host ───────── */
let autoTimer = 0, timerKey = '';
// 🔁 Start words offered lately (on this device, or to anyone at a table this device hosted), kept for 3 weeks. Each
// player's device sends its list to the host in the waiting room, and the host's new game offers words nobody there
// has seen lately first (avoid in E.newGame).
const RECENT_KEY = 'doodleTel.recent', RECENT_DAYS = 21, RECENT_MAX = 400;
function recentWords() {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}') || {}; } catch (e) { /* */ }
  const cut = Date.now() - RECENT_DAYS * 864e5;
  for (const k of Object.keys(m)) if (!(m[k] > cut)) delete m[k];
  return m;
}
let lastNoted = '';
function noteRecent(words) {
  const list = (words || []).filter((w) => typeof w === 'string' && w), key = list.join('|');
  if (!list.length || key === lastNoted) return;
  lastNoted = key;
  const m = recentWords(), t = Date.now();
  for (const w of list) m[w] = t;
  const out = {};
  for (const k of Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, RECENT_MAX)) out[k] = m[k];
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(out)); } catch (e) { /* */ }
}
// For the host: [word, minutes ago] (minutes, so different clocks on different devices don't matter).
const recentList = () => Object.entries(recentWords()).sort((a, b) => b[1] - a[1]).slice(0, 300).map(([w, t]) => [w, Math.max(0, Math.round((Date.now() - t) / 60000))]);
const recentBy = new Map();   // host: player token -> what their device sent
let sentRecent = false;       // player: sent this waiting room's list

function pump() {
  checkAllBack();
  if (isHost() && !practice && S?.phase === 'word') noteRecent(Object.values(S.work).flatMap((w) => w.choices || []));
  if (isHost() && S) { armTimer(); markShow(); V = viewFor(NET.seat); V.until = S.deadline; if (V.rev) V.revSince = Date.now() - V.rev.idle; }
  save(); broadcast(); afterView(); render(); ding(); maybeReport();
  if (!isHost() || !S || holding()) return;
  clearTimeout(autoTimer);
  // Everyone here is done: on to the next round (after a moment, so the last ✅ can be seen).
  const ready = () => S && E.working(S) && E.waitingFor(S, awaySeats()).length === 0;
  if (ready()) autoTimer = setTimeout(() => { if (ready()) { E.endRound(S); pump(); } }, 1200);
  else if (E.working(S)) {
    // Someone we're waiting for just dropped out: look again when their time to come back is up.
    const soon = S.players.filter((p) => p.away && Date.now() - (p.awayAt || 0) <= GRACE).map((p) => p.awayAt + GRACE - Date.now());
    if (soon.length) autoTimer = setTimeout(() => { if (S) pump(); }, Math.max(...soon) + 300);
  }
}

// A new round starts its clock (the host's choice of time for drawing or guessing; the start word uses the guess time).
function armTimer() {
  const key = E.working(S) ? `${S.id}:${S.phase}:${S.round}` : '';
  if (key === timerKey) return;
  timerKey = key;
  const secs = !key ? 0 : S.phase === 'draw' ? S.timers.draw : S.timers.guess;
  S.deadline = secs ? Date.now() + secs * 1000 : 0;
}

// Time's up (checked twice a second on the host).
function hostTick() {
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  // (a second's grace: everyone hands in what they have just before their own clock ends)
  if (!S || !S.deadline || Date.now() < S.deadline + (NET.net?.conns.size ? 1000 : 0) || !E.working(S)) return;
  S.deadline = 0;
  E.endRound(S);
  pump();
}

// A request from a player (or the host themselves). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  const host = seat === HS();
  const done = (err) => err || (pump(), null);
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'pick': return done(E.pickWord(S, seat, msg.i));
    case 'write': return done(E.writeWord(S, seat, String(msg.text || '').slice(0, 80)));
    case 'reroll': return done(E.reroll(S, seat));
    case 'draft': E.setDraft(S, seat, String(msg.text || '').slice(0, 80)); saveSoon(); mirrorSoon(); return null;
    case 'ink':   // an unfinished drawing, handed in as it is
      if (S.phase !== 'draw' || msg.r !== S.round || !S.work[seat]) return null;
      S.cur[seat] = cleanStrokes(msg.strokes); saveSoon(); mirrorSoon();
      return null;
    case 'drawn': if (msg.r !== S.round) return null; return done(E.drawDone(S, seat, cleanStrokes(msg.strokes)));
    case 'guess': return done(E.guessDone(S, seat, String(msg.text || '').slice(0, 80)));
    case 'undo': return done(E.undoDone(S, seat));
    case 'mine':
      if (S.phase === 'draw' && S.cur[seat]) result(seat, { t: 'mine', id: S.id, r: S.round, strokes: JSON.parse(JSON.stringify(S.cur[seat])) });
      return null;
    case 'pics': sendPics(seat, Array.isArray(msg.ids) ? msg.ids.slice(0, 40) : []); return null;
    case 'next': {
      if (S.phase === 'reveal' && msg.at && msg.at !== revSpot(S.rev)) return null;   // someone else tapped ▶ just before
      const idle = S.phase === 'reveal' ? Date.now() - revAt + 2000 : 0, inGame = !!S.players[seat] && !S.players[seat].out && !S.players[seat].watch;
      const free = host || (inGame && anyoneCanGo(S, idle));
      return done(E.next(S, seat, free, free && !!msg.force && (host || idle > VOTE_IDLE)));
    }
    case 'judge': return done(E.judge(S, seat, String(msg.key || ''), !!msg.ok, host));
    case 'fav': return done(E.fav(S, seat, msg.page));
    case 'skip':
      if (!host) return 'Only the host can do that.';
      if (!E.working(S)) return done(E.skip(S));   // in the show there's nothing to hand in: go on at once
      // ask for everyone's unfinished drawings and words first, then go on
      NET.net?.broadcast({ t: 'handin' });
      if (isHost() && !practice) sendUnfinished();
      { const at = `${S.id}:${S.round}`; if (practice || !NET.net?.conns.size) return done(E.skip(S)); setTimeout(() => { if (S && isHost() && at === `${S.id}:${S.round}` && E.working(S)) { E.skip(S); pump(); } }, 1500); }
      return null;
    case 'more':
      if (!host) return 'Only the host can do that.';
      if (S.deadline) { S.deadline += 30 * 1000; pump(); }
      return null;
  }
  return 'Unknown move.';
}
/* ───────── 🎓 practice round ─────────
   A whole small game on this device with pretend players (Leo and Ava), run by the same host code as a real room
   but with no network: you pick a word, draw Ava's word, guess Ava's drawing of Leo's word, then your chain is
   shown page by page. The coach (pinochle/js/coach.js) says what to do. Nothing is saved, counted or sent. */
let practice = null;   // { intro, did: {}, timers: [] }
const coach = new window.JGCoach({ name: '📞 Doodle Telephone', avoid: '#tools, #actBox, #gbox, .pad', onExit: () => endPractice() });
const PINTRO = [
  { title: '📞 Welcome to Doodle Telephone!', body: '<p>Everyone starts a <b>chain</b> with a secret word. Then the chains get passed around:</p><p>✏️ draw the word you see → 🤔 guess the drawing you see → ✏️ draw that guess…</p><p>At the end, see how your word changed along the way! 😂</p>' },
  { title: 'Let’s practice!', body: '<p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players.</p><p>First, pick the word that starts <b>your</b> chain.</p>' },
];
// Simple pictures for the pretend players.
const ring = (cx, cy, rx, ry, c, w = 12) => { const p = []; for (let a = 0; a <= 360; a += 12) p.push(Math.round(cx + rx * Math.cos(a * Math.PI / 180)), Math.round(cy + ry * Math.sin(a * Math.PI / 180))); return { c, w, p }; };
const line = (c, w, ...p) => ({ c, w, p });
const PDRAW = {
  sun: () => [ring(400, 290, 90, 90, '#fcc419'), ...[0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const r = a * Math.PI / 180; return line('#f76707', 12, Math.round(400 + 115 * Math.cos(r)), Math.round(290 + 115 * Math.sin(r)), Math.round(400 + 170 * Math.cos(r)), Math.round(290 + 170 * Math.sin(r))); })],
  fish: () => [ring(380, 300, 150, 80, '#1c7ed6'), line('#1c7ed6', 12, 530, 300, 640, 220, 640, 380, 530, 300), ring(300, 285, 10, 10, '#212529', 8)],
  cat: () => [ring(400, 320, 120, 110, '#f76707'), line('#f76707', 12, 300, 250, 310, 150, 370, 215), line('#f76707', 12, 430, 215, 490, 150, 500, 250), ring(360, 300, 8, 8, '#212529', 8), ring(440, 300, 8, 8, '#212529', 8), line('#212529', 5, 300, 350, 220, 330), line('#212529', 5, 300, 365, 220, 375), line('#212529', 5, 500, 350, 580, 330), line('#212529', 5, 500, 365, 580, 375)],
  tree: () => [line('#8d5524', 28, 400, 500, 400, 330), ring(400, 240, 130, 110, '#2f9e44', 20)],
  other: () => [ring(400, 300, 120, 120, '#7048e8'), ring(360, 270, 10, 10, '#212529', 8), ring(440, 270, 10, 10, '#212529', 8), line('#212529', 6, 340, 340, 400, 370, 460, 340)],
};
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'host', seat: 0, code: '', lobby: null, lost: false,
    net: { send() {}, broadcast() {}, conns: new Map(), close() {} } });   // no network: messages to Leo and Ava go nowhere
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], level: 'easy', start: 'pick', judge: 'auto',
    timers: { draw: 0, guess: 0 } });
  // A fixed circle: You → Leo → Ava. Leo starts with "sun", Ava with "house", and you pick one of 3.
  S.ring = [0, 1, 2]; S.hops = [0, 1, 2];
  S.chains = S.ring.map((k) => ({ owner: k, pages: [], res: null }));
  S.work = {};
  for (const k of S.ring) S.work[k] = { chain: k, done: false, text: '', draft: '', choices: k === 0 ? ['fish', 'cat', 'tree'] : [k === 1 ? 'sun' : 'house'], rerolls: E.REROLLS };
  E.pickWord(S, 1, 0); E.pickWord(S, 2, 0);
  S.hostSeat = 0;
  Object.assign(S.players[1], { emoji: '🦁' }); Object.assign(S.players[2], { emoji: '🦋' });
  ui = null;
  pump();
}
function endPracticeTimers() { for (const t of practice?.timers || []) clearTimeout(t); }
function endPractice(then = 'menu') {
  if (!practice) return;
  endPracticeTimers(); practice = null;
  coach.close();
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', net: null, lobby: null, lost: false });
  S = null; V = null; ui = then;
  render();
}
function later(key, ms, f) { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); }
const wordOf = (c) => S.chains[c].pages[0]?.text || '';
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length) return;
  if (S.phase === 'draw') {
    // Leo draws your word (chain 0), Ava draws Leo's sun (chain 1).
    later('d1', 3000, () => handle(1, { t: 'drawn', r: S.round, strokes: (PDRAW[wordOf(0)] || PDRAW.other)() }));
    later('d2', 4500, () => handle(2, { t: 'drawn', r: S.round, strokes: PDRAW.sun() }));
  }
  if (S.phase === 'guess') {
    // Leo guesses your drawing of Ava's house; Ava guesses Leo's drawing of your word.
    later('g1', 3000, () => handle(1, { t: 'guess', text: 'a house' }));
    later('g2', 4500, () => handle(2, { t: 'guess', text: wordOf(0) }));
  }
  if (S.phase === 'reveal' && S.rev.stage === 'fav' && S.rev.c === 0) {
    later('f1', 1500, () => handle(2, { t: 'fav', page: 1 }));   // Ava likes Leo’s drawing
  }
}
function practiceHandle(seat, msg) {
  if (seat === 0 && ['skip', 'more', 'reroll', 'pause'].includes(msg.t)) { toast('In practice, follow the 👆.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  if (!V) return { title: '…', body: '' };
  if (ui === 'people') return { title: '👥 Players', body: '<p>As the host, you can take out a player who’s stuck. Tap ↩️ to go back.</p>' };
  const T = V.task || {};
  if (V.phase === 'word') return T.done ? { title: '⏳ Get ready to draw…', body: '<p>Everyone has a start word. Now every chain goes to someone else!</p>' }
    : { title: '🔤 Pick your start word', point: '.choices', body: '<p>This word starts <b>your</b> chain. Only you can see it. Pick one!</p>' };
  if (V.phase === 'draw') {
    if (T.done) return { title: '⏳ Waiting for Leo and Ava', body: '<p>They’re drawing too, each on a different chain.</p>' };
    const drew = (MINE?.strokes || []).some((s) => s.p);
    return drew
      ? { title: '✅ Done drawing?', point: '[data-a="drawDone"]', body: '<p>Looks great! Add more if you like, then tap <b>✅ Done</b>.</p>' }
      : { title: `✏️ Draw “${esc(T.prompt?.text || '')}”`, point: '.pad.mine', body: '<p>That’s <b>Ava’s</b> start word. Draw it with your finger so the next person can guess it!</p><p>🤫 No letters or numbers.</p>' };
  }
  if (V.phase === 'guess') {
    if (T.done) return { title: '⏳ Waiting for Leo and Ava', body: '<p>When everyone is done, it’s time for the big show!</p>' };
    const typed = ($('gin')?.value || '').trim();
    return typed
      ? { title: '✅ Tap the check', point: '#gform button', body: `<p>Send “${esc(typed)}” as your guess.</p>` }
      : { title: '🤔 What did Ava draw?', point: '#gin', body: '<p>This drawing came from Ava. Type what you think it is!</p>' };
  }
  if (V.phase === 'reveal' && V.rev?.c === 0) {
    const st = V.rev.stage;
    if (st === 'steps') return { title: '📖 Your chain!', point: '[data-a="next"]', body: '<p>This is <b>your</b> chain. You tap <b>▶</b> to show it one page at a time. Did your word make it all the way around?</p><p>✅ A guess that matches its drawing scores +1 for the guesser and the artist.</p>' };
    if (st === 'fav') return { title: '❤️ Pick a favorite', point: document.querySelector('[data-a="fav"]:not(.on)') ? '[data-a="fav"]' : '[data-a="next"]', body: '<p>Tap 🤍 under the drawing you like best (not your own), then <b>▶ See the points</b>.</p>' };
  }
  return {
    title: '🎉 That’s Doodle Telephone!', where: 'top',
    body: '<p>In a real game every chain is shown like this, one at a time, and points add up.</p><p>To play for real, tap <b>🏠 Start a room</b>. It needs 3 or more people.</p>',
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
    await savePaused({ game: 'doodle-telephone', label: '📞 Doodle Telephone', state, players: people, summary: S.round ? `Round ${S.round}` : null });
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
const holding = () => backup.holding() || isHost() && !!S?.resumeId && !S.goNow && S.phase !== 'over' && S.players.some(awayPerson);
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
// May this seat see this finished drawing now? (Only to guess it, or in the show at the end.)
function picAllowed(seat, id) {
  if (!S.pics[id]) return false;
  const [c, j] = id.split('.').map(Number);
  if (S.phase === 'over') return true;
  if (S.phase === 'reveal') return c < S.rev.c || (c === S.rev.c && j <= S.rev.step);
  if (S.phase === 'guess') {
    const w = S.work[seat];
    return !!w && E.promptFor(S, w.chain, S.round)?.pic === id;
  }
  return false;
}
function sendPics(seat, ids) {
  const data = {};
  for (const id of ids.map(String)) if (picAllowed(seat, id)) data[id] = S.pics[id];
  result(seat, { t: 'pics', id: S.id, data: JSON.parse(JSON.stringify(data)) });
}

// 👀 Watchers ask for drawings the same way players do (pinochle/js/watch.js ignores that message, so it's answered
// here). picAllowed(-1, …) only lets through drawings already shown in the show at the end (or all of them when it's over).
function watchDrawings() {
  const onWatch = NET.net.h.onWatch;
  NET.net.h.onWatch = (conn, msg) => {
    onWatch(conn, msg);
    if (!NET.watch?.w.has(conn)) return;
    conn.on('data', (m) => {
      if (!m || m.t !== 'pics' || !S || !NET.watch?.w.has(conn) || !Array.isArray(m.ids)) return;
      const data = {};
      for (const id of m.ids.slice(0, 40).map(String)) if (picAllowed(-1, id)) data[id] = S.pics[id];
      if (conn.open) conn.send({ t: 'pics', id: S.id, data: JSON.parse(JSON.stringify(data)) });
    });
  };
}

/* ───────── drawings (every device) ───────── */
let PICS = { gid: null, map: {} };        // finished drawings I've been sent: id -> strokes
let MINE = { key: '', strokes: [], asked: false };   // the drawing I'm making this round
const pads = new Map();                  // canvas on the page -> Pad
let asked = '', askTimer = 0;
const picWaiters = [];
function askPics(ids) {
  const key = ids.slice().sort().join(',');
  if (asked === key) return;
  asked = key;
  clearTimeout(askTimer);
  askTimer = setTimeout(() => { asked = ''; }, 3000);
  send({ t: 'pics', ids });
}
// Wait until these drawings are here (for the 📤 picture).
function fetchPics(ids) {
  const missing = () => ids.filter((id) => !PICS.map[id]);
  if (!missing().length) return Promise.resolve(true);
  return new Promise((resolve) => {
    const w = { check: () => { if (!missing().length) { done(true); } } };
    const done = (ok) => { clearTimeout(w.t); const i = picWaiters.indexOf(w); if (i >= 0) picWaiters.splice(i, 1); resolve(ok); };
    w.t = setTimeout(() => done(!missing().length), 8000);
    picWaiters.push(w);
    asked = '';
    askPics(missing());
  });
}
// After each new view: forget drawings from an old game, and start (or get back) my own drawing.
function afterView() {
  if (!V) return;
  if (PICS.gid !== V.id) PICS = { gid: V.id, map: {} };
  askAllPics(); keepAlbum();
  if (V.task?.kind === 'draw') {
    const key = `${V.id}:${V.round}`;
    if (MINE.key !== key) MINE = { key, strokes: savedMine(key), asked: false };
    if (V.task.ink > 0 && !MINE.strokes.length && !MINE.asked) { MINE.asked = true; send({ t: 'mine' }); }  // I reloaded
  }
}
// The last page of the show: get any drawing this device hasn't seen yet, while the host is sure to be here.
let gotAll = '';
function askAllPics() {
  if (V.phase !== 'reveal' || V.rev.c < V.rev.n - 1 || V.rev.stage !== 'sum' || gotAll === V.id) return;
  gotAll = V.id;
  const ids = [];
  for (let c = 0; c < V.rev.n; c++) for (let j = 1; j <= V.nRounds; j += 2) if (!PICS.map[`${c}.${j}`]) ids.push(`${c}.${j}`);
  for (let i = 0; i < ids.length; i += 12) send({ t: 'pics', ids: ids.slice(i, i + 12) });
}
function gotPics(m) {
  if (!V || m.id !== V.id) return;
  Object.assign(PICS.map, m.data || {});
  for (const [cv, pad] of pads) {
    const strokes = PICS.map[cv.dataset.pic];
    if (strokes && pad.strokes !== strokes) { pad.set(strokes); refreshBlank(cv, pad); }
  }
  asked = '';
  for (const w of picWaiters.slice()) w.check();
}
function gotMine(m) {
  if (!V || m.id !== V.id || `${m.id}:${m.r}` !== MINE.key || MINE.strokes.length) return;
  MINE.strokes = Array.isArray(m.strokes) ? m.strokes : [];
  for (const [cv, pad] of pads) if (cv.dataset.pic === 'mine') { pad.set(MINE.strokes); refreshBlank(cv, pad); }
}
// Put a Pad on every canvas on the page: data-pic="mine" (my drawing) or "<chain>.<page>" (a finished one).
function mountPads() {
  const live = new Set(document.querySelectorAll('canvas[data-pic]'));
  for (const [cv, pad] of pads) if (!live.has(cv)) { pad.destroy(); pads.delete(cv); }
  const need = [];
  for (const cv of live) {
    const id = cv.dataset.pic, mine = id === 'mine';
    let pad = pads.get(cv);
    if (!pad) {
      pad = new Pad(cv, { mine, onOp: mine ? () => keepMine() : null });
      if (mine) {
        Object.assign(pad, { color: tool.color, size: tool.size, eraser: tool.eraser, brush: tool.brush, shape: tool.shape, bucket: !!tool.bucket });
        cv.addEventListener('pointerdown', () => { const el = cv.parentElement?.querySelector('.nopic'); if (el && !pad.locked) el.hidden = true; });
      }
      pads.set(cv, pad);
    }
    const want = mine ? MINE.strokes : PICS.map[id];
    if (want && pad.strokes !== want) pad.set(want);
    if (!mine && !want) need.push(id);
    if (mine) pad.locked = !!V?.task?.done;
    refreshBlank(cv, pad);
  }
  if (need.length) askPics(need);
}
// The note over a canvas: "Draw here!" on my empty drawing, "Loading…" until a drawing arrives.
function refreshBlank(cv, pad) {
  const el = cv.parentElement?.querySelector('.nopic');
  if (!el) return;
  const mine = cv.dataset.pic === 'mine';
  if (mine) { el.hidden = !isBlank(pad.strokes); return; }
  el.hidden = !!PICS.map[cv.dataset.pic];
}
const myPad = () => { for (const [cv, pad] of pads) if (cv.dataset.pic === 'mine') return pad; return null; };
// Undo or clear on my drawing (then "Draw here!" comes back if it's empty).
function padOp(k) {
  for (const [cv, pad] of pads) if (cv.dataset.pic === 'mine' && !pad.locked) { pad.emit({ k }); refreshBlank(cv, pad); }
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, cfg }: the host left, so this device opens the same room again (🔁 rematch.js).
// handoff = { tries }: this device is the ⭐ backup host taking over a game (returns false if it couldn't).
async function hostGame(resume, takeOver, handoff) {
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  const fixed = resume ? resume.online.code : takeOver?.code;
  NET.busy = true; NET.msg = fixed ? `Re-opening room ${fixed}…` : 'Making a room…'; render();
  try {
    let peer = null, code = fixed || '';
    for (let i = 0; i < (handoff ? handoff.tries : (takeOver ? takeOver.tries || 15 : resume ? 8 : 4)) && !peer; i++) {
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
      timerKey = E.working(S) ? `${S.id}:${S.phase}:${S.round}` : '';   // keep the clock that was running
      S.players.forEach((p, k) => {
        Object.assign(p, { cam: false, mic: false });
        if (k === HS()) p.peerId = peer.id;
        else Object.assign(p, { away: true, awayAt: Date.now(), peerId: null });
      });
    } else {
      S = null; V = null; NET.cfg = { ...cfg, ...(takeOver?.cfg || {}) };
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    if (takeOver) leaveOnline();
    NET.msg = e.message || String(e);
    if (resume && !handoff) setURL({});
    return false;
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
  // Someone new: the passing order is already set, so they watch this game and play in the next one.
  if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
  if (S.players.length >= MAX_PLAYERS * 2) return { error: 'This room is full.' };
  const seat = E.addWatcher(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
  setTimeout(() => toast(`👋 ${name} joined! They’ll watch this game and play in the next one.`), 0);
  return { seat };
}

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'recent') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x?.token && Array.isArray(msg.w)) recentBy.set(x.token, msg.w.slice(0, 300).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && e[0].length <= 40 && typeof e[1] === 'number'));
    return;
  }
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
  Object.assign(p, { away: true, awayAt: Date.now(), peerId: null, cam: false, mic: false });
  pump();
}

// The host takes someone out: the game stops waiting for them. They can come back with the code.
function kick(k) {
  if (!isHost() || k < 0 || k === (S ? HS() : 0)) return;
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

// Everyone's recently offered words, newest time for each (see recentWords).
function avoidWords(L) {
  const m = recentWords();
  for (const x of L) {
    for (const [w, mins] of recentBy.get(x.token) || []) {
      const t = Date.now() - mins * 60000;
      if (typeof w === 'string' && Number.isFinite(t) && !(m[w] >= t)) m[w] = t;
    }
  }
  return m;
}

function startOnline() {
  const L = NET.lobby, c = NET.cfg;
  if (L.length < MIN_PLAYERS) { toast(`You need at least ${MIN_PLAYERS} players.`); return; }
  try {
    S = E.newGame({
      players: L.map((x) => ({ name: x.name, token: x.token, userId: x.userId, peerId: x.peerId, cam: x.cam, mic: x.mic, away: false })),
      words: WORDS, level: c.level, start: c.start, judge: c.judge, avoid: avoidWords(L),
      score: { match: c.match, fav: c.fav, team: c.team },
      timers: { draw: c.draw, guess: c.guess },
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
  NET.lobby = keep.map((k) => {
    const p = S.players[k];
    return lobbySeat({ name: p.name, host: k === HS(), token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic });
  });
  NET.seat = 0;
  for (const [c, s] of NET.net.conns) { const i = keep.indexOf(s); if (i >= 0) NET.net.conns.set(c, i); else c.close(); }
  S = null; V = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: no join tokens, no word list, nobody else's pages until the show,
// and only its own job for this round.
const pageView = (c, pg, j) => ({ kind: pg.kind, seat: pg.seat, text: pg.text ?? null, how: pg.how ?? null, skip: !!pg.skip,
  pic: pg.kind === 'draw' && !pg.skip ? E.picId(c, j) : null });
function viewFor(seat) {
  const v = {
    id: S.id, phase: S.phase, round: S.round, nRounds: S.nRounds, ownerDraws: S.ownerDraws, start: S.start, judge: S.judge,
    score: S.score, level: S.level, timers: S.timers, startedAt: S.startedAt, ring: S.ring, winners: S.winners,
    players: S.players.map((p) => ({ name: p.name, userId: p.userId || null, peerId: p.peerId || null, cam: !!p.cam, mic: !!p.mic,
      away: !!p.away, out: !!p.out, watch: !!p.watch, score: p.score, stats: p.stats })),
    done: E.working(S) ? Object.fromEntries(S.ring.map((k) => [k, !!S.work[k]?.done])) : {},
    waiting: E.waitingFor(S, awaySeats()),
    timeLeft: S.deadline ? Math.max(0, S.deadline - Date.now()) : null,
  };
  const w = S.work[seat];
  if (E.working(S) && w && !S.players[seat].out) {
    const pr = S.phase === 'word' ? null : E.promptFor(S, w.chain, S.round);
    v.task = { kind: S.phase, done: !!w.done, text: w.done ? w.text : w.draft, how: w.how || null,
      choices: w.choices || null, rerolls: E.REROLLS - (w.rerolls || 0),
      // a guesser is told how many words the drawing was made from (never the words themselves)
      prompt: pr ? (pr.pic ? { pic: pr.pic, words: wordCount(E.promptFor(S, w.chain, pr.page)?.text) } : { text: pr.text }) : null,
      ink: S.phase === 'draw' ? (S.cur[seat] || []).length : 0 };
  }
  if (S.phase === 'reveal') {
    const R = S.rev, ch = S.chains[R.c];
    v.rev = {
      idle: Math.max(0, Date.now() - revAt),
      c: R.c, n: S.chains.length, owner: ch.owner, stage: R.stage, step: R.step,
      pages: ch.pages.slice(0, R.step + 1).map((pg, j) => pageView(R.c, pg, j)),
      checks: Object.fromEntries(Object.entries(R.checks).filter(([key]) => key.endsWith(':match')).map(([key, x]) => {
        const votes = Object.values(x.votes);
        return [key, { auto: x.auto, against: x.against, verdict: E.verdict(S, key), judge: E.needsJudge(S),
          flipped: x.flip != null, owner: x.owner, mine: x.votes[seat] ?? null, yes: votes.filter(Boolean).length, no: votes.filter((b) => !b).length,
          yesBy: Object.keys(x.votes).filter((k) => x.votes[k]).map(Number), noBy: Object.keys(x.votes).filter((k) => !x.votes[k]).map(Number) }];
      })),
      favs: Object.values(R.favs).reduce((o, j) => { o[j] = (o[j] || 0) + 1; return o; }, {}),
      myFav: R.favs[seat] ?? null, voted: Object.keys(R.favs).length, votedBy: Object.keys(R.favs).map(Number),
      toVote: E.favWaiting(S),
      favChoices: E.favChoices(S, R.c, seat),
      undecided: E.undecided(S),
      res: ch.res,
    };
  }
  if (S.phase === 'over') v.chains = S.chains.map((ch, c) => ({ owner: ch.owner, pages: ch.pages.map((pg, j) => pageView(c, pg, j)), res: ch.res }));
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyList = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: what someone with no chain sees (who's done, the clock; no words, drawings or guesses
// until the show at the end, and then only the pages shown so far). They can't vote for a favorite.
function watchView() {
  if (S) {
    const v = viewFor(-1);
    delete v.task;
    if (v.rev) { v.rev.favChoices = []; v.rev.myFav = null; }
    return { t: 'state', seat: -1, S: v, code: NET.code };
  }
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyList(), cfg: NET.cfg, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) {
    const l = lobbyList();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: NET.cfg, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}

/* ───────── ⭐ backup host (shared: pinochle/js/backup.js) ─────────
   If the host leaves in the middle of a game, another player's device takes over and the game goes on. Finished
   drawings go to the backup once each, and unfinished ones every couple of seconds. */
let resendMine = false, mirrorTimer = 0;
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => !!S && !practice && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out && !p.watch })).filter((p) => p.seat !== NET.seat),
  clocks: ['deadline'],
  ready: (st, k) => {
    Object.assign(st.players[k], { token: myToken, away: false, out: false });
    st.online = { ...st.online, code: NET.code, hostSeat: k };
    if (st.phase === 'draw') {
      for (const x of st.ring) st.cur[x] = st.cur[x] || [];
      if (MINE.key === `${st.id}:${st.round}` && MINE.strokes.length) st.cur[k] = JSON.parse(JSON.stringify(MINE.strokes));
    }
  },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; V = null; NET.watching = false; resendMine = true; ui = null; form.code = code; return joinGame(code); },
  changed: () => pump(),
});
// Drawing and typing change the game many times a second: send those at most every 2 seconds.
function mirrorSoon() {
  if (!mirrorTimer) mirrorTimer = setTimeout(() => { mirrorTimer = 0; backup.send(); }, 2000);
}
/* A drawing stays on the device that's making it until it's handed in: with ✅ Done, just before the clock runs out, when
   the host goes on without waiting ('handin'), or when the page closes. Sending every stroke would use up the site's
   message allowance (relay.js), and nobody sees a drawing before the round is over. A copy in this tab survives a reload. */
const MINE_KEY = 'doodleTel.mine';
let keepTimer = 0;
function keepMine() {
  if (practice) { send({ t: 'ink', r: V?.round, strokes: MINE.strokes }); return; }
  if (!keepTimer) keepTimer = setTimeout(() => { keepTimer = 0; try { sessionStorage.setItem(MINE_KEY, JSON.stringify({ key: MINE.key, strokes: MINE.strokes })); } catch (e) { /* too big, or private mode */ } }, 1000);
}
function savedMine(key) {
  try { const m = JSON.parse(sessionStorage.getItem(MINE_KEY) || 'null'); return m && m.key === key && Array.isArray(m.strokes) ? cleanStrokes(m.strokes) : []; } catch (e) { return []; }
}
addEventListener('pagehide', () => { if (NET.mode === 'client' && !practice) sendUnfinished(); });
let handedIn = '';   // the round whose clock ran out here
// Hand in what I haven't finished: also after losing the room and getting back in.
function sendUnfinished() {
  if (!V?.task || V.task.done) return;
  if (V.task.kind === 'draw') { if (MINE.key === `${V.id}:${V.round}` && MINE.strokes.length) send({ t: 'ink', r: V.round, strokes: MINE.strokes }); }
  else { const text = ($('gin') || $('win'))?.value; if (text) send({ t: 'draft', text }); }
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
    if (NET.lost) resendMine = true;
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
    case 'handin': sendUnfinished(); break;   // the host is going on without waiting
    case 'welcome': NET.seat = msg.seat; break;
    case 'state':
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null; sentRecent = false;
      V = msg.S; if (V.pause?.saved) setTimeout(closePaused, 1200); V.until = V.timeLeft == null ? 0 : Date.now() + V.timeLeft;
      if (V.rev) V.revSince = Date.now() - (V.rev.idle || 0);
      afterView(); render(); ding(); maybeReport();
      if (resendMine) { resendMine = false; sendUnfinished(); }
      break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; NET.cfg = msg.cfg; V = null; render();
      if (!sentRecent && !NET.watching) { sentRecent = true; NET.net?.send({ t: 'recent', w: recentList() }); }
      break;
    case 'note': toast(msg.text); break;
    case 'pics': gotPics(msg); break;
    case 'mine': gotMine(msg); break;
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
  resendMine = false;
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; V = null; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class, as in Draw & Guess and Yaniv) ───────── */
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
let lastDing = '', lastSum = '';
function ding() {
  const key = V ? `${V.id}.${V.phase}.${V.round}.${V.rev ? `${V.rev.c}.${V.rev.step}.${V.rev.stage}` : ''}` : '';
  if (!key || key === lastDing) { if (!key) lastDing = ''; return; }
  const first = !lastDing; lastDing = key;
  if (first) return;
  if (V.rev?.stage === 'sum' && lastSum !== `${V.id}.${V.rev.c}`) {
    lastSum = `${V.id}.${V.rev.c}`;
    const r = V.rev.res;
    if (r?.perfect) { burst('🌈'); chime([523, 659, 784, 1047, 1319]); return; }
    if (r?.home) { burst('🏠'); chime([659, 784, 1047]); return; }
  }
  chime(V.phase === 'draw' ? [660] : V.phase === 'guess' ? [587, 740] : V.phase === 'reveal' ? [523, 659] : [523, 659, 784]);
}
let burstTimer = 0;
function burst(t) {
  const el = $('burst'); el.textContent = t; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(burstTimer); burstTimer = setTimeout(() => el.classList.remove('show'), 1000);
}

/* ───────── 📤 a picture of a whole chain ───────── */
// One tall picture: the start word, then every drawing and guess with who made it.
async function saveChain(chain) {
  const ids = chain.pages.map((pg) => pg.pic).filter(Boolean);
  toast('📤 Making the picture…');
  if (!(await fetchPics(ids))) { toast('Some drawings didn’t arrive. Try again.'); return; }
  const Wd = 1000, pad = 40, inner = Wd - pad * 2, picH = inner * PH / PW;
  const font = (px, w = 800) => `${w} ${px}px ui-rounded, "SF Pro Rounded", system-ui, -apple-system, sans-serif`;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const wrap = (text, px) => {
    ctx.font = font(px, 900);
    const words = String(text).split(' '), lines = [];
    let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > inner - 40 && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    return lines;
  };
  const who = (k) => V.players[k]?.name || '?';
  const blocks = chain.pages.map((pg, j) => {
    const cap = pg.kind === 'word' ? `🌱 ${who(pg.seat)} started with:` : pg.kind === 'draw' ? `✏️ ${who(pg.seat)} drew:` : `🤔 ${who(pg.seat)} guessed:`;
    if (pg.kind === 'draw' && !pg.skip) return { cap, pic: pg.pic, h: 44 + picH + 24 };
    const lines = pg.skip ? ['(skipped)'] : wrap(pg.text, 48);
    return { cap, lines, word: pg.kind === 'word', skip: pg.skip, h: 44 + lines.length * 60 + 30 + 24, j };
  });
  const head = 130, foot = 60;
  cv.width = Wd; cv.height = head + blocks.reduce((n, b) => n + b.h, 0) + foot;
  const g = ctx.createLinearGradient(0, 0, Wd, cv.height);
  g.addColorStop(0, '#16697a'); g.addColorStop(1, '#082a33');
  ctx.fillStyle = g; ctx.fillRect(0, 0, Wd, cv.height);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = font(54, 900); ctx.fillText('📞 Doodle Telephone', Wd / 2, 56);
  ctx.font = font(32, 700); ctx.fillStyle = '#b5e3e8'; ctx.fillText(`${who(chain.owner)}’s chain`, Wd / 2, 104);
  let y = head;
  for (const b of blocks) {
    ctx.textAlign = 'left'; ctx.font = font(30, 800); ctx.fillStyle = '#b5e3e8';
    ctx.fillText(b.cap, pad, y + 20);
    y += 44;
    if (b.pic) {
      drawStrokes(ctx, PICS.map[b.pic] || [], pad, y, inner);
      ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 4; ctx.strokeRect(pad, y, inner, picH);
      y += picH + 24;
    } else {
      const h = b.lines.length * 60 + 30;
      ctx.fillStyle = b.skip ? 'rgba(255,255,255,.15)' : b.word ? '#ffd43b' : '#fff';
      roundRect(ctx, pad, y, inner, h, 24); ctx.fill();
      ctx.fillStyle = b.skip ? '#b5e3e8' : '#0d3b47'; ctx.textAlign = 'center'; ctx.font = font(48, 900);
      b.lines.forEach((l, i) => ctx.fillText(l, Wd / 2, y + 45 + i * 60));
      y += h + 24;
    }
  }
  ctx.textAlign = 'center'; ctx.font = font(26, 700); ctx.fillStyle = '#b5e3e8';
  ctx.fillText('James Games', Wd / 2, cv.height - 32);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  if (!blob) { toast('Couldn’t make the picture.'); return; }
  const file = new File([blob], `doodle-telephone-${(who(chain.owner)).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Doodle Telephone' }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('📤 Picture saved!');
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ───────── 📄 the whole game, or just my drawings, as a PDF (pdf.js) ───────── */
// Making it can take a while, and phones only open the share screen right after a tap: so it's made first, and then
// a box asks where to put it.
let PDF = null;   // { album, step: 'busy' | 'ready' | 'fail', mine, done, all, file, from }
async function startPDF(album, mine, from) {
  if (!album || PDF?.step === 'busy' && PDF.album.id === album.id) return;
  const name = (k) => album.players[k]?.name || '?', me = album.me;
  const parts = partsOf(E, album.chains, name, mine ? me : null);
  if (!parts.length) return;
  const job = PDF = { album, step: 'busy', mine, done: 0, all: 0, file: null, from };
  ui = 'pdf'; render();
  const show = () => { if (PDF === job && ui === 'pdf') renderModal(); };
  try {
    if (!isWhole(album)) {   // still at the table: the rest is on the host's device
      if (V?.id !== album.id || !(await fetchAll())) throw new Error('drawings missing');
      Object.assign(album.pics, PICS.gid === album.id ? PICS.map : {});
    }
    const now = new Date(album.at), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const blob = await makePDF({ parts, pics: album.pics, name, date: now.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
      title: mine ? `Doodle Telephone: ${name(me)}’s drawings` : 'Doodle Telephone',
      onPage: (done, all) => { Object.assign(job, { done, all }); show(); } });
    const who = mine ? `-${name(me).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'my'}-drawings` : '';
    job.file = new File([blob], `doodle-telephone${who}-${day}.pdf`, { type: 'application/pdf' });
    job.step = 'ready';
  } catch (e) { job.step = 'fail'; }
  show();
}
// Every drawing of the game that just ended, a few at a time (the host only answers so many at once).
async function fetchAll() {
  const gid = V.id, ids = V.chains.flatMap((ch) => ch.pages.map((pg) => pg.pic).filter(Boolean)).filter((id) => !PICS.map[id]);
  for (let i = 0; i < ids.length; i += 12) {
    const some = ids.slice(i, i + 12);
    if (!(await fetchPics(some)) && !(await fetchPics(some))) return false;
    if (V?.id !== gid || PICS.gid !== gid) return false;   // a new game has started
  }
  return true;
}

/* ───────── 📚 past games (albums.js): kept on this device, and on the accounts of the people who played ───────── */
let ALBUM = null;      // the last finished game at this table: stays when the host leaves
let albumView = null;  // the past game on the screen: { loading } | { album } | { none: true }
let albumList = null;  // null: loading
const nowAlbum = () => (ALBUM && ALBUM.id === V?.id ? ALBUM : null);
async function keepAlbum() {
  if (practice || V.phase !== 'over' || !V.chains || ALBUM?.id === V.id) return;
  const me = watching() || V.players[NET.seat]?.watch ? null : mySeat(), a = ALBUM = albumOf(V, PICS.map, me), v = V;
  keepHere(a).catch(() => {});   // what's here already, in case this device closes now
  if (!isWhole(a)) { await fetchAll(); if (PICS.gid === a.id) { Object.assign(a.pics, albumOf(v, PICS.map, me).pics); keepHere(a).catch(() => {}); } }
  if (me == null || !account.user || !sb || v.players[me].userId !== account.user.id) return;
  // the signed-in players take turns, so normally only the first one sends it
  const turn = v.players.filter((p, k) => p.userId && k < me).length;
  a.online = await keepOnline(sb, a, 1500 + turn * 2500).catch(() => false);
  if (V?.id === a.id) render();
}
async function openAlbums() {
  ui = 'albums'; albumList = null; render();
  const [here, there] = await Promise.all([listHere(), account.user && sb ? listOnline(sb).catch(() => []) : []]);
  const all = new Map(there.map((x) => [x.id, x]));
  for (const x of here) all.set(x.id, x);
  albumList = [...all.values()].sort((a, b) => b.at - a.at);
  if (ui === 'albums') render();
}
async function openAlbum(id) {
  ui = 'album';
  if (albumView?.album?.id === id) { render(); return; }
  const v = albumView = { loading: true }; render();
  try { v.album = ALBUM?.id === id && isWhole(ALBUM) ? ALBUM : await getAlbum(id, sb, account.user?.id); } catch (e) { /* none */ }
  v.loading = false;
  if (albumView === v && ui === 'album') render();
}
// 🔗 A link to a finished game, for anyone (phones' group texts often refuse a PDF). Made when someone taps the button,
// then a box offers to send it (phones only open the share screen right after a tap).
let LINK = null;   // { album, step: 'busy' | 'ready' | 'fail' | 'none' | 'signin', url, from }
const canLink = (a) => !!sb && !!account.user && a?.me != null && a.players[a.me]?.u === account.user.id;
async function startLink(album, from) {
  if (!album || (LINK?.step === 'busy' && LINK.album.id === album.id)) return;
  const job = LINK = { album, step: canLink(album) ? 'busy' : 'signin', url: '', from };
  ui = 'link'; render();
  if (job.step !== 'busy') return;
  try {
    if (!isWhole(album) && V?.id === album.id && await fetchAll()) Object.assign(album.pics, PICS.gid === album.id ? PICS.map : {});
    const key = await shareKey(sb, album);
    if (key) { const u = new URL('./', location.href); u.searchParams.set('shared', key); job.url = u.toString(); }
    job.step = key ? 'ready' : 'none';
  } catch (e) { job.step = 'fail'; }
  if (LINK === job && ui === 'link') renderModal();
}
const LINK_TEXT = '📞 Look at our Doodle Telephone game! 🎨';
async function copyLink() {
  try { await navigator.clipboard.writeText(LINK.url); toast('🔗 Link copied! Paste it in a message.'); }
  catch (e) { const i = $('modal').querySelector('.linkbox'); i?.focus(); i?.select(); toast('Hold down on the link to copy it.'); }
}
async function sendLink() {
  try { await navigator.share({ title: 'Doodle Telephone', text: LINK_TEXT, url: LINK.url }); } catch (e) { if (e?.name !== 'AbortError') copyLink(); }
}
function linkHTML() {
  const L = LINK, back = '<button class="btn gray" data-a="linkBack">↩️ Back</button>';
  if (L.step === 'busy') return `<h2>🔗 Making the link…</h2><div class="row">${back}</div>`;
  if (L.step === 'signin') return `<h2>🔗 Share link</h2><p>Someone who played this game <b>signed in</b> can make the link. ${account.user ? '' : 'Sign in before you play and you can too!'}</p><div class="row">${back}</div>`;
  if (L.step === 'none') return `<h2>😕 No link for this game</h2><p>Its drawings aren’t saved online. You can still make a PDF.</p><div class="row">${back}</div>`;
  if (L.step === 'fail') return `<h2>😕 That didn’t work</h2><p>Check your internet and try again.</p><div class="row"><button class="btn go" data-a="linkAgain">🔄 Try again</button>${back}</div>`;
  return `<h2>🔗 Your link is ready!</h2><p>It opens the whole game, with every drawing.</p><input class="linkbox" readonly aria-label="The link" value="${esc(L.url)}">
    <div class="row">${navigator.share ? '<button class="btn go" data-a="linkSend">📤 Send link</button>' : ''}<button class="btn ${navigator.share ? 'gray' : 'go'}" data-a="linkCopy">📋 Copy link</button></div>
    <p class="soft" style="font-size:15px">👀 Anyone with the link can see the drawings, guesses and names, without signing in. It stops working ${KEEP_DAYS} days after the game.</p><div class="row">${back}</div>`;
}
// Someone opened a share link: the game, with no account needed.
async function openShared(key) {
  ui = 'album';
  const v = albumView = { loading: true, shared: key }; render();
  try { v.album = await getShared(key, sb); } catch (e) { v.failed = true; }
  v.loading = false;
  if (albumView === v && ui === 'album') render();
}
const longDay = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
function albumsHTML() {
  const back = '<div class="row"><button class="btn gray" data-a="albumsBack">↩️ Back</button></div>';
  if (!albumList) return `<h2>📚 Past games</h2><p class="soft">Loading…</p>${back}`;
  return `<h2>📚 Past games</h2><p class="soft">Games stay here for ${KEEP_DAYS} days. ${account.user ? 'Games you played signed in show on all your devices.' : 'Sign in when you play to see them on all your devices.'}</p>
    ${albumList.length ? `<div class="gallery">${albumList.map((x) => `<button class="gal" data-a="openAlbum" data-v="${esc(x.id)}"><b>📖 ${esc(longDay(x.at))}</b><small>${esc(x.names.join(', '))}</small></button>`).join('')}</div>` : '<p>No games yet. Play one and its drawings show up here! 🎨</p>'}${back}`;
}
function albumHTML() {
  const v = albumView || {}, a = v.album, back = v.shared ? '<div class="row"><button class="btn go" data-a="sharedDone">🎮 Play Doodle Telephone</button></div>' : '<div class="row"><button class="btn gray" data-a="pastGames">↩️ Past games</button></div>';
  if (v.loading) return `<h2>📖 One moment…</h2>${back}`;
  if (v.failed) return `<h2>😕 Couldn’t open the game</h2><p>Check your internet and try again.</p><div class="row"><button class="btn" data-a="sharedAgain">🔄 Try again</button></div>${back}`;
  if (!a && v.shared) return `<h2>😕 This link has ended</h2><p>Drawings are kept for ${KEEP_DAYS} days after the game.</p>${back}`;
  if (!a) return `<h2>😕 Can’t find that game</h2><p>Drawings are kept for ${KEEP_DAYS} days. If you played signed in, sign in here too.</p>${back}`;
  const name = (k) => a.players[k]?.name || '?', mine = a.me != null && partsOf(E, a.chains, name, a.me).length;
  return `${v.shared ? '<h2>📞 Doodle Telephone</h2><p>' + esc(longDay(a.at)) + ' · ' + esc(a.players.map((p) => p.name).join(', ')) + '</p>' : `<h2>📖 ${esc(longDay(a.at))}</h2>`}<div class="row pdfrow">${canLink(a) ? '<button class="btn go" data-a="albumLink">🔗 Share link</button>' : ''}<button class="btn" data-a="albumPdf" data-v="all">📄 Whole game</button>${mine ? '<button class="btn" data-a="albumPdf" data-v="mine">🎨 My drawings</button>' : ''}</div>
    ${partsOf(E, a.chains, name).map((p) => `<h3 style="margin-top:20px">${esc(p.title)}</h3><div class="card">🌱 “${esc(p.start)}”</div>${p.items.map((d) => `<div class="albitem"><p>✏️ <b>${esc(name(d.seat))}</b> drew “${esc(d.word)}”${d.favs ? ` ❤️ ${d.favs}` : ''}</p>
      <canvas class="albart" width="640" height="480" data-art="${esc(d.pic)}"></canvas>${d.guesses.map((g) => `<p>🤔 <b>${esc(name(g.seat))}</b> guessed “${esc(g.text)}”${g.ok ? ' ✅' : ''}</p>`).join('')}</div>`).join('')}`).join('')}${back}`;
}
function paintAlbum() {
  const pics = albumView?.album?.pics || {};
  document.querySelectorAll('canvas[data-art]').forEach((cv) => drawStrokes(cv.getContext('2d'), pics[cv.dataset.art] || [], 0, 0, cv.width));
}
const lastGameBtn = () => (ALBUM ? '<div class="row"><button class="btn gold small" data-a="lastGame">📖 Last game’s drawings</button></div>' : '');

const canShareFile = (file) => { try { return !!navigator.share && !!navigator.canShare?.({ files: [file] }); } catch (e) { return false; } };
async function sharePDF() {
  try { await navigator.share({ files: [PDF.file], title: 'Doodle Telephone' }); } catch (e) { if (e?.name !== 'AbortError') downloadPDF(); }
}
function downloadPDF() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(PDF.file); a.download = PDF.file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('📄 PDF saved! Look in your downloads.');
}
function pdfHTML() {
  const P = PDF, what = P.mine ? '🎨 My drawings' : '📚 The whole game';
  const back = `<button class="btn gray" data-a="pdfBack">↩️ Back</button>`;
  if (P.step === 'busy') return `<h2>📄 Making the PDF…</h2><p>${what}</p><p class="soft">${P.all ? `Page ${P.done + 1} of ${P.all}` : 'Getting the drawings'}</p><div class="row">${back}</div>`;
  if (P.step === 'fail') return `<h2>😕 That didn’t work</h2><p>Some drawings didn’t arrive.</p><div class="row"><button class="btn go" data-a="pdfAgain">🔄 Try again</button>${back}</div>`;
  const share = canShareFile(P.file);
  return `<h2>📄 Your PDF is ready!</h2><p>${what} · ${P.all} page${P.all === 1 ? '' : 's'}</p>
    <div class="row">${share ? '<button class="btn go" data-a="pdfShare">📤 Save or share</button>' : ''}<button class="btn ${share ? 'gray' : 'go'}" data-a="pdfSave">⬇️ Download</button></div>
    ${canLink(P.album) ? '<p class="soft" style="font-size:15px;margin-bottom:0">💬 Texting a group? A link works better than a PDF.</p><div class="row"><button class="btn" data-a="pdfLink">🔗 Share link</button></div>' : ''}<div class="row">${back}</div>`;
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
function maybeReport() {
  if (watching() || !V || V.phase !== 'over' || !V.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || V.players[me].out || V.players[me].watch || V.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(V.id)) { lastReport = lastReport || 'sent'; return; }
  const g = {
    id: V.id, chains: V.chains.length, scored: scoring(), startedAt: V.startedAt,
    players: V.ring.filter((k) => !V.players[k].out).map((k) => {
      const p = V.players[k], s = p.stats;
      return { userId: p.userId || null, name: p.name, score: p.score, matches: s.matches, drawGot: s.drawGot, favs: s.favs, homes: s.homes, perfect: s.perfect };
    }),
  };
  if (g.players.length < MIN_PLAYERS) return;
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run doodle-telephone/supabase/doodle_telephone.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
const permanent = (m) => /only report games|Bad game|Need 3|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('doodle_telephone_report_game', { g }); lastReport = 'sent'; }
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
    try { await rpc('doodle_telephone_report_game', { g }); } catch (e) { if (!permanent(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  const note = (t) => `<p class="soft" style="font-size:14px;text-align:center">${t}</p>`;
  if (watching()) return '';
  if (!account.user) return account.enabled ? note('🔑 Sign in from the menu to keep stats for your games.') : '';
  const me = mySeat();
  if (me == null || V.players[me].userId !== account.user.id || V.players[me].watch) return '';
  return { sending: note('📊 Saving to your stats…'), sent: note('📊 Saved to your stats!'), later: note('📊 Couldn’t save to your stats right now. It will try again later.') }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('doodle_telephone_stats', { p: userId }) : null, rpc('doodle_telephone_leaderboard')]);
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
        <div class="stat"><b>${s.games}</b><span>🎮 games played</span></div>
        <div class="stat"><b>${s.wins}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.matches}</b><span>🤔 guesses that matched</span></div>
        <div class="stat"><b>${s.drawGot}</b><span>✏️ drawings guessed right</span></div>
        <div class="stat"><b>${s.favs}</b><span>❤️ favorite votes</span></div>
        <div class="stat"><b>${s.homes}</b><span>🏠 chains back home</span></div>
        <div class="stat"><b>${s.perfect}</b><span>🌈 perfect chains</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)}</td><td>${r.scored ? placeTxt(r.place) : '🎉'}</td><td>${r.scored ? r.score : '—'}</td><td style="text-align:left">${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>❤️</th><th>✏️ Guessed right</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${p.favs}</td><td>${p.drawGot}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

/* ───────── drawing the screen ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
// Only touch the page when something changed (so typing, drawing and camera pictures aren't disturbed).
function paint(el, html, key = html) { if (!el || el._key === key) return false; el._key = key; el.innerHTML = html; return true; }

function render() {
  if (!watching() && !practice) usageGame(V?.id, NET.mode === 'client' ? 'join' : 'start'); // counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns (not a resumed ⏸️ game)
  if (isHost() && !practice && S?.phase === 'over') {
    logGameLength('doodle-telephone', S.id, lengthGuess({ start: S.start, judge: S.judge, ...S.timers }, S.chains.length), S.startedAt, { skip: !!S.resumed });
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

const phaseName = { word: '🌱 Start word', draw: '✏️ Draw', guess: '🤔 Guess' };
function renderTop() {
  $('roomTag').textContent = practice ? '🎓' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('peopleBtn').style.display = isHost() && S ? '' : 'none';
  let t = '';
  if (V) {
    if (V.phase === 'word') t = '🌱 Pick a start word';
    else if (E.working(V)) t = `${phaseName[V.phase]} · ${V.round} of ${V.nRounds}`;
    else if (V.phase === 'reveal') t = `📖 Chain ${V.rev.c + 1} of ${V.rev.n}`;
    else t = `🏆 ${esc(winnersText())}`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}
function winnersText() {
  if (!scoring()) return 'What a game!';
  const w = V.winners || [];
  if (!w.length) return 'Game over';
  if (w.length === V.ring.filter((k) => !V.players[k].out).length && w.length > 1) return 'Everyone wins!';
  const names = w.map(nameOf).join(' & ');
  return `${names} win${w.length === 1 && w[0] !== mySeat() ? 's' : ''}!`;
}

// Timer in the top bar (every device), and the host's "time's up" check.
function tick() {
  if (freeKey() !== showFree) { showFree = freeKey(); render(); }
  const el = $('timer');
  const left = V && V.until && E.working(V) ? Math.max(0, Math.ceil((V.until - Date.now()) / 1000)) : null;
  const txt = left == null ? '' : `⏱️ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  if (el.textContent !== txt) el.textContent = txt;
  el.classList.toggle('low', left != null && left <= 10);
  if (left != null && left <= 2 && !practice && handedIn !== `${V.id}:${V.round}`) { handedIn = `${V.id}:${V.round}`; sendUnfinished(); }
}
setInterval(() => { tick(); if (isHost()) hostTick(); }, 500);

function chip(k) {
  const p = V.players[k], me = mySeat();
  const busy = E.working(V) && V.ring.includes(k) && !p.out;
  const done = busy && V.done[k];
  const showing = V.phase === 'reveal' && V.rev.owner === k;
  let st = '';
  if (p.away) st = '💤';
  else if (p.watch) st = '👀';
  else if (done) st = '✅';
  else if (busy) st = { word: '🌱', draw: '✏️', guess: '🤔' }[V.phase];
  else if (showing) st = '📖';
  const sc = scoring() && !p.watch ? `<span class="sc">${p.score}</span>` : '';
  return `<div class="pl ${k === me ? 'me' : ''} ${showing ? 'turn' : ''} ${done ? 'got' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span>${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span>${sc}</div>`;
}
function renderPlayers() {
  if (!V) { paint($('players'), ''); return; }
  // The players, then anyone watching.
  const order = [...V.ring, ...V.players.map((_, k) => k).filter((k) => !V.ring.includes(k))];
  paint($('players'), order.map((k) => (V.players[k].out ? '' : chip(k))).join(''));
}

function hostBar(buttons) {
  if (!isHost()) return '';
  return `<div class="hostbar"><div class="lbl">⭐ Host</div>${buttons.join('')}<button class="btn gray small" data-a="people">👥 Players</button></div>`;
}
// Who we're still waiting for (and the host's buttons) under every working screen.
function workStatus() {
  const waiting = V.waiting.filter((k) => k !== mySeat());
  let h = '';
  // on a phone the 👥 button already counts who's done, so the names only show once you're done yourself
  const busy = small() && V.task && !V.task.done;
  if (waiting.length && !busy) h += `<div class="waitlist">⏳ Waiting for ${waiting.map((k) => `<span class="pl">${av(k)} ${esc(V.players[k].name)}</span>`).join('')}</div>`;
  else if (!waiting.length && V.task?.done) h += '<div class="waitlist">🎉 Everyone’s done! Here comes the next round…</div>';
  h += hostBar([
    `<button class="btn gold small" data-a="skip">⏭️ Go on now</button>`,
    V.until > 0 ? '<button class="btn gray small" data-a="addTime">➕ 30 s</button>' : '',
  ].filter(Boolean));
  return h;
}

// How far along the game is, above every screen (the top bar's copy is hidden on phones).
function progressHTML() {
  if (!V) return '';
  if (V.phase === 'reveal') return `<b>📖 Chain ${V.rev.c + 1} of ${V.rev.n}</b>`;
  if (!E.working(V)) return '';
  if (V.phase === 'word') return `<b>🌱 Start word</b><span>then ${V.nRounds} rounds</span>`;
  const left = V.nRounds - V.round;
  const dots = Array.from({ length: V.nRounds }, (_, i) => `<i class="${i + 1 < V.round ? 'done' : i + 1 === V.round ? 'now' : ''}"></i>`).join('');
  return `<b>Round ${V.round} of ${V.nRounds}</b><span class="dots">${dots}</span><span>${left ? `${left} more after this` : 'Last round!'}</span>`;
}
function renderStage() {
  paint($('progress'), progressHTML());
  if (!V) { paint($('stage'), ''); paint($('status'), ''); return; }
  if (V.phase === 'reveal') revealStage();
  else if (V.phase === 'over') overStage();
  else if (!V.task) watchStage();
  else if (V.phase === 'word') wordStage();
  else if (V.phase === 'draw') drawStage();
  else guessStage();
}

function watchStage() {
  const me = mySeat(), p = me != null ? V.players[me] : null;
  const what = watching() ? '👀 You’re watching. Everyone’s chains stay secret until the show at the end.' : p?.watch ? '👀 You joined after the start, so you’re watching this game.<br>You’ll play in the next one!' : '👀 You’re out of this game.<br>The host can let you back in.';
  paint($('stage'), `<p class="bigq" style="margin-top:30px">${phaseName[V.phase]}</p><div class="card" style="max-width:560px;margin:10px auto">${what}</div><p class="sub">Everyone is busy. Wait for the show at the end! 🍿</p>`);
  paint($('status'), workStatus());
}

const doneCard = (title, body) => `<div class="donecard">✅ ${title}<div class="big2">${body}</div>
  <button class="btn gray small" data-a="undo" style="margin-top:6px">✏️ Change it</button></div>`;

function wordStage() {
  const T = V.task;
  let h;
  if (T.done) {
    h = `<p class="bigq">🌱 Your chain starts with…</p>${doneCard(`Your start word (${wordCount(T.text)}):`, esc(T.text))}
      <p class="sub">${V.ownerDraws ? 'Next, you’ll draw it yourself!' : 'Next, someone else will draw it.'}</p>`;
    paint($('stage'), h, `word:done:${V.id}:${T.text}`);
  } else {
    h = `<p class="bigq">🌱 Start your chain!</p><p class="sub">${V.ownerDraws ? 'Pick a word. Then you draw it first!' : 'Pick a word. The next person will draw it!'} Shh, it’s a secret. 🤫</p>`;
    if (T.choices) {
      if (!practice) noteRecent(T.choices);
      h += `<div class="choices">${T.choices.map((w, i) => `<button class="choice" data-a="pick" data-v="${i}">${esc(w)}<small>${wordCount(w)}</small></button>`).join('')}</div>`;
      h += `<div class="row" style="margin-top:0"><button class="btn gray small" data-a="reroll" ${T.rerolls > 0 ? '' : 'disabled'}>🔄 Other words (${T.rerolls} left)</button></div>`;
    }
    if (V.start !== 'pick') {
      if (T.choices) h += '<p class="or">…or write your own:</p>';
      else h += '<p class="sub">✍️ Write any word or idea for someone to draw.</p>';
      h += `<form class="wbox" id="wform"><input id="win" maxlength="${E.MAX_TEXT}" placeholder="Short is best, like “flying pig”" autocomplete="off" autocorrect="on" spellcheck="true" enterkeyhint="done" value="${esc(T.text || '')}"><button class="btn go" type="submit" aria-label="Done">✅</button></form>`;
    }
    paint($('stage'), h, `word:${V.id}:${(T.choices || []).join('|')}:${T.rerolls}`);
  }
  paint($('status'), workStatus());
}

// The drawing screen: built once per round, so drawing is never disturbed; the parts that change are painted
// into their own boxes.
function drawStage() {
  const T = V.task;
  paint($('stage'), `<div class="drawgrid"><div class="dleft"><div class="prompt">✏️ Draw: <span class="secret">${esc(T.prompt?.text || '')}</span></div>
    <div class="pad mine"><canvas data-pic="mine"></canvas><div class="nopic">✏️ Draw here!</div></div></div>
    <div class="dside"><div class="tools" id="tools"></div><div id="actBox"></div></div></div>`, `draw:${V.id}:${V.round}`);
  paint($('tools'), T.done ? '<p class="soft" style="margin:4px">🔒 Handed in</p>' : toolsHTML());
  paint($('actBox'), T.done
    ? '<div class="donecard" style="margin:0">✅ Drawing handed in!<br><button class="btn gray small" data-a="undo" style="margin-top:8px">✏️ Keep drawing</button></div>'
    : '<button class="btn go" data-a="drawDone" style="width:100%">✅ Done</button><p class="soft" style="text-align:center;margin:6px 0;font-size:15px">🤫 No letters or numbers in your drawing!</p>');
  paint($('status'), workStatus());
}

function toolsHTML() {
  const sz = SIZES.map((s, i) => `<button class="tool ${!tool.eraser && !tool.bucket && tool.size === s ? 'on' : ''}" data-a="size" data-v="${s}" aria-label="Brush size"><span class="dot" style="width:${[8, 16, 26][i]}px;height:${[8, 16, 26][i]}px"></span></button>`).join('');
  const br = BRUSHES.map(([b, e, label]) => `<button class="tool brush ${!tool.eraser && !tool.shape && !tool.bucket && tool.brush === b ? 'on' : ''}" data-a="brush" data-v="${b}">${e}<small>${label}</small></button>`).join('')
    + `<button class="tool brush ${tool.shape && !tool.eraser && !tool.bucket ? 'on' : ''}" data-a="shapes">${shapesIcon}<small>Shapes</small></button>`;
  return `<div class="brushes">${br}</div>${shapeRow(tool, '<button class="tool tobrush" data-a="toBrush" aria-label="Back to the brushes">✏️</button>')}${swatches(COLORS, tool)}${sz}${bucketBtn(tool)}<button class="tool ${tool.eraser ? 'on' : ''}" data-a="eraser" aria-label="Eraser">🧽</button><button class="tool" data-a="padUndo" aria-label="Undo">↩️</button><button class="tool" data-a="clear" aria-label="Clear">🗑️</button>`;
}

function guessStage() {
  const T = V.task, pic = T.prompt?.pic;
  const top = pic
    ? `<div class="prompt">🤔 What is this drawing? <span class="count">🔤 ${esc(T.prompt.words)}</span></div><div class="pad"><canvas data-pic="${esc(pic)}"></canvas><div class="nopic">⏳ Loading…</div></div>`
    : '<div class="prompt">😮 No drawing came to you!</div><div class="card">Write any word or idea for the next person to draw.</div>';
  paint($('stage'), `<div class="solo">${top}<div id="gbox" style="width:100%;max-width:640px"></div></div>`, `guess:${V.id}:${V.round}:${pic || ''}`);
  const gb = $('gbox');
  if (T.done) paint(gb, doneCard('You guessed:', esc(T.text)), `done:${T.text}`);
  else {
    paint(gb, `<form class="wbox" id="gform"><input id="gin" maxlength="${E.MAX_TEXT}" placeholder="${pic ? `Guess ${esc(T.prompt.words)}…` : 'Write anything'}" autocomplete="off" autocorrect="on" spellcheck="true" enterkeyhint="done" value="${esc(T.text || '')}"><button class="btn go" type="submit" aria-label="Done">✅</button></form>`, 'typing');
  }
  paint($('status'), workStatus());
}

/* ───────── the show at the end ───────── */
// (No 💤 here: these stay on the screen, and people come back.)
const face = (k) => `<span class="av">${avatarHTML(V.players[k]?.userId, V.players[k]?.emoji || '🙂')}</span>`;
const capOf = (pg) => (pg.kind === 'word' ? `🌱 ${face(pg.seat)} ${esc(nameOf(pg.seat))} ${pg.how === 'write' ? 'wrote' : pg.how === 'auto' ? 'got' : 'picked'}:`
  : pg.kind === 'draw' ? `✏️ ${face(pg.seat)} ${esc(nameOf(pg.seat))} drew:` : `🤔 ${face(pg.seat)} ${esc(nameOf(pg.seat))} guessed:`);
// One page of a chain. live = in the show (with spots for checks and favorites).
function pageHTML(pg, j, live, isNew) {
  let body;
  if (pg.skip) body = `<div class="bubble">😴 ${pg.kind === 'draw' ? 'No drawing' : 'No guess'} (skipped)</div>`;
  else if (pg.kind === 'draw') body = `<div class="pad"><canvas data-pic="${esc(pg.pic)}"></canvas><div class="nopic">⏳ Loading…</div></div>`;
  else body = `<div class="bubble">${esc(pg.text)}</div>`;
  const extra = live ? `<div id="chk${j}" class="chk"></div>` : '';
  return `<div class="pg ${pg.kind} ${pg.skip ? 'skip' : ''} ${isNew ? 'new' : ''}" id="pg${j}"><div class="cap">${capOf(pg)}</div>${body}${extra}</div>`;
}
// A check under a guess: ✅/❌, and the buttons to decide it (who can depends on the host's choice).
const names = (seats) => seats.map((k) => esc(nameOf(k))).join(', ');
// What a ✅/❌ check is for, and who decides it.
function checkAbout(x, rv) {
  const owner = rv.owner === mySeat() ? 'you' : esc(V.players[rv.owner].name);
  const prize = V.score.match ? `Yes = +${E.PTS.match} for the guesser and +${E.PTS.match} for the artist`
      : V.score.team ? 'A Yes can help make a 🌈 perfect chain' : 'No points, just for fun';
  const who = !x.judge ? `🤖 The computer checked. ${owner === 'you' ? 'You' : owner} or the host can change it.`
    : V.judge === 'owner' ? `📖 Only ${owner} ${owner === 'you' ? 'decide' : 'decides'} (the host can too).`
      : '🗳️ Everyone votes. Most votes wins.';
  return `<div class="about"><b>Does this guess match its drawing’s word?</b><br>${prize}<br>${who}</div>`;
}
function checkHTML(key, x, rv) {
  const me = mySeat(), owner = rv.owner === me;
  const what = `Was it “${esc(x.against)}”?`;
  let tag;
  if (x.verdict == null) tag = `<span class="tag wait">❓ ${what}</span>`;
  else tag = `<span class="tag ${x.verdict ? 'yes' : 'no'}">${x.verdict ? '✅' : '❌'} ${what}</span>`;
  if (rv.stage !== 'steps' || me == null || V.players[me].out) return tag;
  let btns = '';
  if (!x.judge) {
    if (owner || isHost()) btns = `<button class="jb" data-a="judge" data-v="${key}|${x.verdict ? 0 : 1}">${x.verdict ? '👎 Doesn’t count' : '👍 Count it'}</button>`;
  } else if (V.judge === 'owner') {
    if (owner || isHost()) btns = `<button class="jb ${x.owner === true ? 'on' : ''}" data-a="judge" data-v="${key}|1">✅ Yes</button><button class="jb ${x.owner === false ? 'on' : ''}" data-a="judge" data-v="${key}|0">❌ No</button>`;
    else if (x.verdict == null) btns = `<span class="soft">${esc(V.players[rv.owner].name)} decides</span>`;
  } else {
    btns = `<button class="jb ${x.mine === true ? 'on' : ''}" data-a="judge" data-v="${key}|1">✅ ${x.yes}</button><button class="jb ${x.mine === false ? 'on' : ''}" data-a="judge" data-v="${key}|0">❌ ${x.no}</button>`;
  }
  const voters = x.judge && V.judge === 'vote' && (x.yesBy.length || x.noBy.length)
    ? `<div class="about">${x.yesBy.length ? `✅ ${names(x.yesBy)}` : ''}${x.yesBy.length && x.noBy.length ? ' · ' : ''}${x.noBy.length ? `❌ ${names(x.noBy)}` : ''}</div>` : '';
  return checkAbout(x, rv) + tag + btns + voters;
}

let lastRevKey = '';
function revealStage() {
  const rv = V.rev, me = mySeat(), owner = rv.owner;
  const skel = `rev:${V.id}:${rv.c}:${rv.step}`;
  const isNewStep = skel !== lastRevKey;
  const title = revTitle(rv);
  const changed = paint($('stage'), `${title}<div class="chain">${rv.pages.map((pg, j) => pageHTML(pg, j, true, rv.stage === 'steps' && isNewStep && j === rv.step && j > 0)).join('')}</div><div id="favBox"></div><div id="sumBox"></div>`, skel);
  // Checks under each guess.
  for (const [key, x] of Object.entries(rv.checks)) {
    const j = +key.split(':')[0], el = $(`chk${j}`);
    if (!el) continue;
    paint(el, `<div class="chk">${checkHTML(key, x, rv)}</div>`);
  }
  // ❤️ Favorites: a button on every drawing I can vote for, and hearts on the ones with votes.
  document.querySelectorAll('.chain .pg.draw').forEach((el) => {
    const j = +el.id.slice(2);
    let box = el.querySelector('.favs');
    if (!box) { box = document.createElement('div'); box.className = 'favs chk'; el.append(box); }
    const n = rv.favs[j] || 0, mine = rv.myFav === j;
    let h = '';
    if (rv.stage === 'fav' && rv.favChoices.includes(j)) h += `<button class="favb ${mine ? 'on' : ''}" data-a="fav" data-v="${j}">${mine ? '❤️ My favorite!' : '🤍 Favorite'}</button>`;
    if (n && rv.stage !== 'steps') h += `<span class="hearts">${'❤️'.repeat(Math.min(n, 8))}${n > 8 ? ` ×${n}` : ''}</span>`;
    paint(box, h);
    el.classList.toggle('faved', mine && rv.stage === 'fav');
  });
  paint($('favBox'), rv.stage === 'fav'
    ? `<div class="card" style="max-width:640px;margin:10px auto">${watching() ? '❤️ The players are picking their favorite drawing in this chain.' : `❤️ <b>${V.score.fav ? 'Everyone picks one' : 'Pick one if you like'}:</b> which drawing in this chain do you like best?<br><small class="soft">${V.score.fav ? `The artist gets +${E.PTS.fav} for each vote.` : 'No points, just for fun.'} You can’t vote for your own.</small>`}<br><small class="soft">${rv.votedBy.length ? `✅ Voted: ${names(rv.votedBy)}` : 'Nobody has voted yet'}${rv.toVote.length ? `<br>⏳ Waiting for: ${names(rv.toVote)}` : ''}</small></div>` : '');
  paint($('sumBox'), rv.stage === 'sum' ? sumHTML(rv) : '');
  if (changed && isNewStep) {
    lastRevKey = skel;
    requestAnimationFrame(() => { (rv.stage === 'steps' ? $(`pg${rv.step}`) : $('favBox'))?.scrollIntoView({ behavior: 'smooth', block: rv.step ? 'center' : 'start' }); });
  }
  revBar(rv);
}
const revTitle = (rv) => `<p class="bigq">📖 ${rv.owner === mySeat() ? 'Your' : `${esc(V.players[rv.owner].name)}’s`} chain <span class="soft" style="font-size:18px">(${rv.c + 1} of ${rv.n})</span></p>`;
// ▶ for the chain's owner (and the host).
function revBar(rv) {
  const me = mySeat(), owner = rv.owner;
  const canPlay = me != null && !watching() && !V.players[me].out && !V.players[me].watch;
  const extra = owner !== me && !isHost() && canPlay && anyoneCanGo(V, idleNow());   // the ▶ that everyone gets
  const boss = owner === me || isHost() || extra;
  const why = extra ? `<p class="soft">${ownerGone(V) ? `💤 ${esc(V.players[owner].name)} is away, so anyone can tap ▶` : 'Taking a while? Anyone can tap ▶'}</p>` : '';
  let bar = '';
  const last = rv.c + 1 >= rv.n;
  if (rv.stage === 'steps') {
    const nextKind = rv.step < V.nRounds ? (rv.step + 1) % 2 === 1 ? 'drawing' : 'guess' : null;
    const label = nextKind ? `▶ Show the ${nextKind}` : rv.pages.some((pg) => pg.kind === 'draw' && !pg.skip) ? '▶ Pick favorites' : '▶ See the points';
    if (boss) {
      const wait = rv.undecided && owner === me;
      bar = `<button class="btn go" data-a="next" ${wait ? 'disabled' : ''}>${label}</button>${wait ? '<p class="soft">Tap ✅ or ❌ first.</p>' : ''}`;
    }
    if (owner !== me) bar += `<p class="soft">⏳ ${esc(V.players[owner].name)} is showing their chain…${V.players[owner].away || V.players[owner].out ? ' (the host can tap ▶)' : ''}</p>`;
    if (extra) bar = bar.replace(/<p class="soft">⏳.*$/, why);
  } else if (rv.stage === 'fav') {
    const wait = V.score.fav && rv.toVote.length;   // when favorites count, everyone votes
    if (wait) {
      bar = rv.toVote.includes(me) ? '<p class="bigq" style="margin:4px 0">❤️ Tap your favorite drawing!</p>' : '';
      bar += `<p class="soft">⏳ Waiting for ${rv.toVote.length === 1 ? '1 vote' : `${rv.toVote.length} votes`}: ${names(rv.toVote)}</p>`;
      if (canPlay && !isHost() && idleNow() > VOTE_IDLE) bar += '<button class="btn gold small" data-a="nextNow">⏭️ Go on without waiting</button>';
    } else if (boss) bar = `<button class="btn go" data-a="next">▶ See the points (${rv.voted} voted)</button>${why}`;
    else bar = `<p class="soft">⏳ ${esc(V.players[owner].name)} goes on to the points…</p>`;
  } else {
    if (boss) bar = `<button class="btn go" data-a="next">${last ? '🏁 See who won!' : '▶ Next chain'}</button>${why}`;
    else bar = `<p class="soft">⏳ ${esc(V.players[owner].name)} goes on to the ${last ? 'results' : 'next chain'}…</p>`;
    bar += '<button class="btn gray small" data-a="saveRev">📤 Save this chain</button>';
  }
  paint($('status'), `<div class="revbar">${bar}</div>${hostBar(rv.stage === 'steps' ? ['<button class="btn gold small" data-a="skip">⏭️ Next</button>']
    : rv.stage === 'fav' && V.score.fav && rv.toVote.length ? ['<button class="btn gold small" data-a="skip">⏭️ Go on without waiting</button>'] : [])}`);
}
function sumHTML(rv) {
  const r = rv.res;
  if (!r) return '';
  const first = rv.pages[0]?.text, lastG = [...rv.pages].reverse().find((pg) => pg.kind === 'guess' && !pg.skip);
  let h = '<div class="sum">';
  if (r.perfect) h += `<div class="card rainbow">🌈 Perfect chain! ${r.home ? 'It ended just like it started!' : 'Every guess was right!'}${V.score.team ? `<br>Everyone wins +${E.PTS.team}!` : ''}</div>`;
  if (r.home === true) h += `<div class="card good">🏠 It came back home! “${esc(first)}” → “${esc(lastG?.text)}”</div>`;
  else if (lastG) h += `<div class="card">🌱 “${esc(first)}” turned into 🤔 “${esc(lastG.text)}”</div>`;
  const gains = Object.entries(r.gains || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (scoring() && gains.length) h += `<div class="gains">${gains.map(([k, n]) => `<span class="gain">${av(+k)} ${esc(nameOf(+k))} +${n}</span>`).join('')}</div>`;
  const favTop = Object.entries(r.favs || {}).sort((a, b) => b[1] - a[1])[0];
  if (favTop) { const pg = rv.pages[favTop[0]]; h += `<div class="card">❤️ Favorite drawing: ${av(pg.seat)} ${esc(nameOf(pg.seat))} (${favTop[1]} vote${favTop[1] === 1 ? '' : 's'})</div>`; }
  return h + '</div>';
}

function overStage() {
  let h = `<p class="bigq">🏆 ${esc(winnersText())}</p><div style="max-width:640px;margin:0 auto">`;
  const act = V.ring.filter((k) => !V.players[k].out);
  if (scoring()) {
    const order = act.slice().sort((a, b) => V.players[b].score - V.players[a].score);
    h += order.map((k) => {
      const p = V.players[k], s = p.stats, place = 1 + act.filter((j) => V.players[j].score > p.score).length;
      return `<div class="rank ${place === 1 ? 'win' : ''}"><span class="l">${placeTxt(place)} ${av(k)} ${esc(nameOf(k))} <small>🤔 ${s.matches} · ✏️ ${s.drawGot} · ❤️ ${s.favs}${s.homes ? ` · 🏠 ${s.homes}` : ''}</small></span><b>${p.score}</b></div>`;
    }).join('');
    h += '<p class="soft" style="font-size:14px;text-align:center">🤔 guesses that matched · ✏️ drawings guessed right · ❤️ favorite votes · 🏠 chains back home</p>';
  } else {
    h += `<div class="card">🎉 Thanks for playing! Here are all the chains:</div>`;
  }
  h += '</div>' + reportNote();
  // 🔁 Play again (above the chains, so nobody has to scroll past them all to find it)
  h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  const drew = (k) => k != null && V.chains.some((ch) => ch.pages.some((pg) => pg.kind === 'draw' && !pg.skip && pg.seat === k));
  if (V.chains.some((ch) => ch.pages.some((pg) => pg.kind === 'draw' && !pg.skip))) {
    h += `<h3 style="text-align:center;margin-top:18px">🎨 Share or keep the drawings</h3><div class="row pdfrow"><button class="btn go" data-a="gameLink">🔗 Share link</button></div><div class="row pdfrow"><button class="btn" data-a="pdfAll">📄 Whole game PDF</button>${drew(mySeat()) ? '<button class="btn" data-a="pdfMine">📄 My drawings PDF</button>' : ''}</div><p class="soft" style="text-align:center;font-size:15px;margin:6px 0">💾 Kept for ${KEEP_DAYS} days in 📚 Past games on this device${nowAlbum()?.online ? ' and in your 👤 Profile' : ''}, even if the host leaves.</p>`;
  }
  h += `<h3 style="text-align:center;margin-top:18px">📚 All the chains</h3><div class="gallery">${V.chains.map((ch, c) => {
    const lastG = [...ch.pages].reverse().find((pg) => pg.kind === 'guess' && !pg.skip);
    const badge = ch.res?.perfect ? ' 🌈' : ch.res?.home ? ' 🏠' : '';
    return `<button class="gal" data-a="openChain" data-v="${c}"><b>📖 ${esc(nameOf(ch.owner))}${badge}</b><small>“${esc(ch.pages[0]?.text)}” → “${esc(lastG?.text ?? '…')}”</small></button>`;
  }).join('')}</div>`;
  if (!watching()) h += friendButton(V.players);   // 👥 ask the other players to be friends
  paint($('stage'), h, `over:${V.id}:${h}`);
  paint($('status'), '');
}

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '';
  const calm = !V || V.phase === 'over';   // no game going on: past games may cover the screen
  const PS = PV(), hold = isHost() ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'people' && isHost() && S) h = peopleHTML();
  else if (ui === 'kick' && isHost()) h = kickHTML();
  else if (ui === 'chain' && V?.chains?.[chainSel]) h = chainHTML(chainSel);
  else if (ui === 'pdf' && PDF && calm) h = pdfHTML();
  else if (ui === 'link' && LINK && calm) h = linkHTML();
  else if (ui === 'albums' && calm) h = albumsHTML();
  else if (ui === 'album' && calm) h = albumHTML();
  else if (ui === 'confirmLeave') h = `${GAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? again.hostLeaveNote() || backup.note() || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${PV() && PV().phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${PV() && PV().phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'menu' || (!V && !NET.lobby)) h = menuHTML();
  else if (NET.lost) h = (again.lostHTML(esc) || backup.lostHTML() || `<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`) + (calm ? lastGameBtn() : '');
  else if (!V && NET.lobby) h = lobbyHTML();
  if (['chain', 'pdf', 'link', 'albums', 'album'].includes(ui) && !(h && (ui === 'chain' || calm))) ui = null;
  if (paint($('modal'), h) && ui === 'album') paintAlbum();
  $('overlay').classList.toggle('show', !!h);
}

function chainHTML(c) {
  const ch = V.chains[c];
  const r = ch.res || {};
  const badges = [r.perfect ? '🌈 Perfect chain!' : '', r.home ? '🏠 Came back home!' : ''].filter(Boolean).join(' · ');
  return `<h2>📖 ${ch.owner === mySeat() ? 'Your' : `${esc(nameOf(ch.owner))}’s`} chain</h2>${badges ? `<p class="note">${badges}</p>` : ''}
    <div class="chain">${ch.pages.map((pg, j) => {
      let h = pageHTML(pg, j, false, false);
      const ok = r.match?.[j], n = r.favs?.[j];
      if (ok != null || n) h = h.replace(/<\/div>$/, `<div class="chk">${ok != null ? `<span class="tag ${ok ? 'yes' : 'no'}">${ok ? '✅ Matched' : '❌ Didn’t match'}</span>` : ''}${n ? `<span class="hearts">${'❤️'.repeat(Math.min(n, 8))}</span>` : ''}</div></div>`);
      return h;
    }).join('')}</div>
    <div class="row"><button class="btn" data-a="saveChain" data-v="${c}">📤 Save picture</button><button class="btn gray" data-a="close">↩️ Back</button></div>`;
}

function statusOf(k) {
  const p = S.players[k];
  if (p.out) return '🚫 taken out';
  if (p.away) return '💤 away';
  if (p.watch) return '👀 watching (plays next game)';
  if (E.working(S)) return S.work[k]?.done ? '✅ done' : { word: '🌱 picking a word', draw: '✏️ drawing', guess: '🤔 guessing' }[S.phase];
  if (S.phase === 'reveal' && S.chains[S.rev.c].owner === k) return '📖 showing their chain';
  return '';
}
function peopleHTML() {
  const rows = S.players.map((p, k) => {
    const sc = E.scoring(S) && !p.watch ? ` · ${p.score} pts` : '';
    return `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${pAvatar(p)}</span>
    <span class="nm2">${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : isHost() && k === backup.seat() ? ' <span class="you">⭐ backup</span>' : ''} <small class="soft">${statusOf(k)}${sc}</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`;
  }).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b><br><span class="soft" style="font-size:15px">New people can join with it. They watch this game and play the next one.</span></p><p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them. Their pages are skipped (their chain still goes around), their points are kept, and they can come back with the code.</p>
    <div style="margin:10px 0">${rows}</div><div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '<h2>They already left.</h2><div class="row"><button class="btn" data-a="close">👍 OK</button></div>';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore, and their pages will be skipped.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>It’s like the telephone game, but with drawings! Watch your word change as it goes around. 😂</p>
  <h3>🌱 1. Start your chain</h3>
  <p>Everyone picks a secret start word (or writes their own, if the host allows it). That starts <b>your chain</b>.</p>
  <h3>✏️ 2. Draw it</h3>
  <p>Draw the word you see with your finger. Pick a brush (✏️ pen, 🖍️ marker, chalk, 💨 spray or 🌈 rainbow) or 🔺 <b>Shapes</b> (drag to make a line, circle, box, triangle, star or heart), colors 🎨 (➕ for more), the 🪣 paint bucket (tap inside a shape or anything you drew all the way round), sizes, the 🧽 eraser, ↩️ undo or 🗑️ start over. <b>No letters or numbers!</b> Tap <b>✅ Done</b> when you’re finished.</p>
  <h3>🤔 3. Guess it</h3>
  <p>Look at the drawing you get and type what you think it is. Then the next person draws <b>your guess</b>!</p>
  <h3>🔁 4. Pass it on</h3>
  <p>The chains get passed around until every chain has visited everyone. The order is mixed up, so you get pages from different people. Each chain ends with a guess.
  With an <b>even</b> number of players, you draw your own word first. With an <b>odd</b> number, you just pick it.</p>
  <h3>📖 5. The show!</h3>
  <p>At the end, each chain is shown one page at a time. The chain’s owner taps <b>▶</b> (the host can too, and so can anyone if it’s taking a while). After the last page everyone taps their <b>❤️ favorite drawing</b> in it (not your own).</p>
  <p>When ❤️ favorites count for points, the show waits until everyone has picked one.</p>
  <p>After the game, <b>🔗 Share link</b> makes a link you can text to anyone, so they can see the whole game (someone who played signed in can make it). Or make a 📄 <b>PDF</b> to save or print: the whole game, or just 🎨 your own drawings with what each was meant to be and what people guessed. Every game stays in <b>📚 Past games</b> for 30 days.</p>
  <h3>⭐ Points (the host picks which count)</h3>
  <p>✅ <b>Guess matches</b> the drawing’s word: +${E.PTS.match} to the guesser and +${E.PTS.match} to the artist.<br>
  ❤️ <b>Favorite drawing:</b> +${E.PTS.fav} for each vote.<br>
  🌈 <b>Perfect chain:</b> the last guess is the start word again, even if the chain went off track on the way (and nobody missed a turn): everyone wins +${E.PTS.team}!</p>
  <h3>⚖️ Does it match?</h3>
  <p>The host picks who decides: 🤖 the computer (capitals, plurals, “a” and “the”, and one wrong letter don’t matter), 📖 the chain’s owner, or 🗳️ everyone votes. A ✅ is what earns the match points.</p>
  <p>The votes come one at a time: ✅/❌ on a guess asks <b>“does this guess match its drawing’s word?”</b>, and ❤️ asks <b>everyone</b> “which drawing do you like best?”</p>
  <h3>⭐ For the host</h3>
  <p>Pick time limits so nobody gets stuck. When time runs out, whatever is drawn or typed so far is handed in. You can always ⏭️ go on without waiting, ➕ add time, and take out (or let back in) a player from 👥. If the host leaves or their device drops, a ⭐ backup host takes over and the game keeps going.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

function menuHTML() {
  return `<h2 class="title">📞 Doodle Telephone</h2><p class="soft">Draw it, guess it, pass it on. See how it changes!</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room<small>Then share the code. ${MIN_PLAYERS} to ${MAX_PLAYERS} players, each on their own device</small></button>
    ${pickCodeButton()}
    <p style="margin-top:16px">…or join someone's room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button><button class="btn gray" data-a="watch" ${NET.busy ? 'disabled' : ''}>👀 Watch</button></div>
    <p class="soft" style="font-size:15px;margin:4px 0 0">👀 Watch: see the game without playing.</p>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>Draw, guess, pass it on</small></button>
      <button class="big" data-a="pastGames">📚 Past games<small>Drawings from the last ${KEEP_DAYS} days</small></button>
      <button class="big learn" data-a="practice" style="margin:0">🎓 Learn to play<small>A practice round with pretend players</small></button>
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

// How long each chain is with n players (every chain ends on a guess).
function chainText(n) {
  if (n < MIN_PLAYERS) return '';
  const pages = n % 2 === 0 ? n : n - 1;
  return `With ${n} players, each chain gets ${pages / 2} drawings and ${pages / 2} guesses. ${n % 2 === 0 ? 'Even number: you draw your own word first.' : 'Odd number: you pick your word and the next person draws it.'}`;
}

// What each host setting means, for the pop-up when someone taps it in the waiting room.
const CFG_HELP = {
  start: 'How each chain gets its first word. 🎲 Pick 1 of 3: choose one of three words the game shows you. ✍️ Write your own: type any word you like. 🎲✍️ Pick or write: you can do either.',
  level: 'How tricky the start words are. 🙂 Easy words are simple things to draw, 🤯 Hard ones take more thinking. 🎲 Mix gives some of each.',
  judge: 'Who decides if a guess matches the word that was drawn. 🤖 Computer: the game checks, and small things like capitals, plurals or one wrong letter don’t matter. 📖 Chain owner: the person whose chain it is taps ✅ or ❌. 🗳️ Everyone votes: most votes wins.',
  points: 'Which things earn points. The host can turn each one on or off. With none on, the game is just for laughs.',
  draw: 'How long you have to draw each picture. When time runs out, whatever you drew so far is handed in. “∞ None” means no time limit.',
  guess: 'How long you have to type each guess (and to pick a start word). When time runs out, whatever you typed so far is handed in. “∞ None” means no time limit.',
};
// ⏱ How long a game takes with these settings (pinochle/js/gametime.js learns from real games and fixes this guess).
// Everyone works at once: a start word, then one page per player (one less with an odd number), half drawing and half
// guessing, each waiting for the slowest (about 70% of the time limit). Then the show: every chain, page by page.
function lengthGuess(o, players) {
  const n = Math.max(3, players), pages = n % 2 ? n - 1 : n;
  const word = Math.min(o.start === 'pick' ? 15 : o.start === 'write' ? 30 : 20, o.guess ? o.guess * 0.7 : 99);
  const draw = o.draw ? Math.min(150, o.draw * 0.7) : 100;
  const guess = o.guess ? Math.min(40, o.guess * 0.7) : 30;
  const show = pages * (o.judge === 'auto' ? 5 : 7) + 15;   // ▶ each page, ✅/❌ checks, ❤️ favorite, the points
  const sec = word + (pages / 2) * (draw + guess) + pages * 2 + n * show;
  return {
    minutes: sec / 60, players,
    key: `start=${o.start}|judge=${o.judge}|draw=${o.draw}|guess=${o.guess}`,
    how: `${pages / 2} ${pages === 2 ? 'turn' : 'turns'} to draw (about ${Math.round(draw)} seconds) and ${pages / 2} to guess (about ${Math.round(guess)} seconds) with ${n} players, then about ${Math.max(1, Math.round(show / 60))} min to show each of the ${n} chains.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg, me = NET.seat;
  wantAvatars(L.map((x) => x.userId));
  const person = (x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === me ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>`
    + (host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : '') + '</div>';
  const people = `<div style="margin:14px 0">${L.map(person).join('')}</div>`;
  const pts = SCORES.filter(([k]) => c[k]);
  const settings = host ? `
    <h4>⭐ Host settings</h4>
    <div class="step"><span>${tip('🌱 Start words', CFG_HELP.start)}</span>${seg(STARTS, c.start, 'cfgStart')}</div>
    ${c.start === 'write' ? '' : `<div class="step"><span>${tip('📚 Words to pick from', CFG_HELP.level)}</span>${seg(LEVELS, c.level, 'cfgLevel')}</div>`}
    <div class="step"><span>${tip('⚖️ Who checks guesses', CFG_HELP.judge)}</span>${seg(JUDGES, c.judge, 'cfgJudge')}</div>
    <p class="soft" style="font-size:15px;margin-top:0">${JUDGE_INFO[c.judge]}</p>
    <h4>${tip('⭐ What scores points?', CFG_HELP.points)} <span class="soft" style="font-size:14px">(tap to turn on or off)</span></h4>
    <div class="toggles">${SCORES.map(([k, label, info]) => `<button class="tog ${c[k] ? 'on' : ''}" data-a="cfgScore" data-v="${k}"><b>${c[k] ? '☑️' : '⬜'} ${label}</b><small>${info}</small></button>`).join('')}</div>
    ${pts.length ? '' : '<p class="soft" style="font-size:15px;margin-top:0">😂 No points: just for laughs!</p>'}
    <h4>⏱️ Time limits (so nobody gets stuck)</h4>
    <div class="step"><span>${tip('✏️ Drawing', CFG_HELP.draw)}</span>${seg(DRAW_TIMES, c.draw, 'cfgDraw')}</div>
    <div class="step"><span>${tip('🤔 Guessing', CFG_HELP.guess)}</span>${seg(GUESS_TIMES, c.guess, 'cfgGuess')}</div>
    <p class="soft" style="font-size:14px">Picking a start word uses the guessing time. When time runs out, what’s drawn or typed so far is handed in. You can always skip waiting, add time, or take someone out during the game.</p>`
    : settingsList([
      { label: '🌱 Start words', value: labelOf(STARTS, c.start), text: CFG_HELP.start },
      c.start === 'write' ? null : { label: '📚 Words to pick from', value: labelOf(LEVELS, c.level), text: CFG_HELP.level },
      { label: '⚖️ Who checks guesses', value: labelOf(JUDGES, c.judge), text: `${CFG_HELP.judge}\nNow: ${JUDGE_INFO[c.judge]}` },
      ...(pts.length ? pts.map(([, l, info]) => ({ label: l, value: 'On', text: `This scores points: ${info}.` }))
        : [{ label: '⭐ Points', value: '😂 None', text: CFG_HELP.points }]),
      { label: '✏️ Time to draw', value: labelOf(DRAW_TIMES, c.draw), text: CFG_HELP.draw },
      { label: '🤔 Time to guess', value: labelOf(GUESS_TIMES, c.guess), text: CFG_HELP.guess },
    ]);
  const canStart = L.length >= MIN_PLAYERS;
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games → Doodle Telephone</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    ${people}
    <p class="soft" style="font-size:14px">${L.length} of up to ${MAX_PLAYERS} players (at least ${MIN_PLAYERS}). ${chainText(L.length)}</p>
    ${lastGameBtn()}
    ${timeEstimate('doodle-telephone', lengthGuess(c, Math.max(MIN_PLAYERS, L.length)))}
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${canStart ? '' : 'disabled'}>▶️ Start!</button></div>${canStart ? '' : `<p class="soft">⏳ Waiting for ${MIN_PLAYERS - L.length} more ${MIN_PLAYERS - L.length === 1 ? 'person' : 'people'} to join…</p>`}`
      : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    ${lobbyHelpButton('help', '', 'Draw, guess, pass it on')}${inviteButton(NET.code)}
    ${settings}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

/* ───────── input ───────── */
function setTool(change) {
  Object.assign(tool, change);
  try { localStorage.setItem(TOOL_KEY, JSON.stringify(tool)); } catch (e) { /* */ }
  const pad = myPad();
  if (pad) Object.assign(pad, { color: tool.color, size: tool.size, eraser: tool.eraser, brush: tool.brush, shape: tool.shape, bucket: !!tool.bucket });
  render();
}
let draftTimer = 0;
function sendDraft(text) {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => send({ t: 'draft', text }), practice ? 400 : 2500);   // also handed in just before the clock ends
}

async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'pick': send({ t: 'pick', i: n }); return;
    case 'reroll': send({ t: 'reroll' }); return;
    case 'undo': send({ t: 'undo' }); return;
    case 'color': setTool({ color: v, eraser: false }); return;
    case 'size': setTool({ size: n, eraser: false, bucket: false }); return;
    case 'brush': setTool({ brush: v, eraser: false, shape: null, bucket: false }); return;
    case 'shapes': setTool({ shape: tool.shape && !tool.eraser && !tool.bucket ? null : tool.shape || 'oval', eraser: false, bucket: false }); return;
    case 'shape': setTool({ shape: v, eraser: false, bucket: false }); return;
    case 'toBrush': setTool({ shape: null, bucket: false, eraser: false }); return;
    case 'bucket': setTool({ bucket: !tool.bucket || tool.eraser, eraser: false }); return;
    case 'more': setTool({ more: !tool.more }); return;
    case 'eraser': setTool({ eraser: !tool.eraser }); return;
    case 'padUndo': padOp('u'); return;
    case 'clear': padOp('x'); return;
    case 'drawDone':
      if (isBlank(MINE.strokes)) { toast('✏️ Draw something first!'); return; }
      send({ t: 'drawn', r: V.round, strokes: MINE.strokes }); return;
    case 'next': case 'nextNow': if (V?.rev) send({ t: 'next', at: revSpot(V.rev), force: a === 'nextNow' }); return;
    case 'judge': { const [key, ok] = String(v).split('|'); send({ t: 'judge', key, ok: ok === '1' }); return; }
    case 'fav': send({ t: 'fav', page: n }); return;
    case 'saveRev': if (V?.rev) saveChain({ owner: V.rev.owner, pages: V.rev.pages }); return;
    case 'openChain': chainSel = n; uiBack = null; ui = 'chain'; render(); return;
    case 'saveChain': if (V?.chains?.[n]) saveChain(V.chains[n]); return;
    case 'skip': send({ t: 'skip' }); return;
    case 'addTime': send({ t: 'more' }); return;   // (not 'more': that's the ➕ colors button)
    case 'people': ui = 'people'; render(); return;
    case 'pdfAll': case 'pdfMine': startPDF(nowAlbum(), a === 'pdfMine', null); return;
    case 'albumPdf': startPDF(albumView?.album, v === 'mine', 'album'); return;
    case 'pdfAgain': startPDF(PDF?.album, PDF?.mine, PDF?.from); return;
    case 'pdfBack': ui = PDF?.from || null; render(); return;
    case 'gameLink': startLink(nowAlbum(), null); return;
    case 'albumLink': startLink(albumView?.album, 'album'); return;
    case 'pdfLink': startLink(PDF?.album, PDF?.from); return;
    case 'linkAgain': startLink(LINK?.album, LINK?.from); return;
    case 'linkBack': ui = LINK?.from || null; render(); return;
    case 'linkSend': if (LINK?.url) sendLink(); return;
    case 'linkCopy': if (LINK?.url) copyLink(); return;
    case 'sharedAgain': openShared(albumView?.shared || ''); return;
    case 'sharedDone': setURL({}); albumView = null; ui = 'menu'; render(); return;
    case 'pastGames': openAlbums(); return;
    case 'openAlbum': openAlbum(v); return;
    case 'lastGame': if (ALBUM) openAlbum(ALBUM.id); return;
    case 'albumsBack': ui = V || NET.lobby ? null : 'menu'; render(); return;
    case 'pdfShare': if (PDF?.file) sharePDF(); return;
    case 'pdfSave': if (PDF?.file) downloadPDF(); return;
    case 'askKick': kickSeat = n; uiBack = ui; ui = 'kick'; render(); return;
    case 'kickNo': ui = uiBack === 'people' ? 'people' : null; render(); return;
    case 'kick': kick(kickSeat); ui = S ? 'people' : null; render(); return;
    case 'letBack': letBack(n); render(); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = uiBack === 'menu' && (V || NET.lobby) ? null : (['people', 'kick', 'chain'].includes(uiBack) ? null : uiBack); uiBack = null; render(); return;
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
      if (NET.mode === 'client') { send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; leaveRoom(); }
      return;
    case 'pauseOk': pauseNoSeen = PV()?.pause?.at || 0; render(); return;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Doodle Telephone', text: `Join my Doodle Telephone game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    // lobby settings (host)
    case 'cfgStart': if (isHost()) { NET.cfg.start = v; pump(); } return;
    case 'cfgLevel': if (isHost()) { NET.cfg.level = v; pump(); } return;
    case 'cfgJudge': if (isHost()) { NET.cfg.judge = v; pump(); } return;
    case 'cfgScore': if (isHost() && SCORES.some(([k]) => k === v)) { NET.cfg[v] = !NET.cfg[v]; pump(); } return;
    case 'cfgDraw': if (isHost()) { NET.cfg.draw = n; pump(); } return;
    case 'cfgGuess': if (isHost()) { NET.cfg.guess = n; pump(); } return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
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
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'gform' && e.target.id !== 'wform') return;
  e.preventDefault();
  const inp = e.target.querySelector('input'), text = inp.value.trim();
  if (!text) { toast(e.target.id === 'gform' ? 'Type what you think it is.' : 'Write a word or two.'); return; }
  clearTimeout(draftTimer);
  inp.blur();
  send(e.target.id === 'gform' ? { t: 'guess', text } : { t: 'write', text });
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'gin' || e.target.id === 'win') { sendDraft(e.target.value); return; }
  const f = e.target.dataset.f;
  if (!f) return;
  form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.f === 'code') act('join');
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('peopleBtn').onclick = () => act('people');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
onAvatars(() => render());
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } save(); });
// A host page brought back from the browser's memory has closed its room already: load it again.
addEventListener('pageshow', (e) => { if (e.persisted && isHost()) location.reload(); });

// Start: re-open a room after the host reloads, join a room from a link, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (q.get('album')) {   // 📚 from 👤 Profile → My recent games
  setURL({}); ui = 'album'; albumView = { loading: true }; render();
  verify().catch(() => {}).then(() => { albumView = null; openAlbum(q.get('album')); });
} else if (q.get('shared')) {   // 🔗 a share link: anyone can look
  openShared(q.get('shared'));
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
window.__dt = { get ALBUM() { return ALBUM; }, get S() { return S; }, get V() { return V; }, NET, E, act, get PICS() { return PICS; }, get MINE() { return MINE; }, pads, get practice() { return practice; } };
