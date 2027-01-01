// Surprise Slides: screens, controls and online play. The rules and the deck maker live in engine.js
// (window.SlidesEngine), the slide words in talks-*.js (🎯 on topic) and decks-*.js (🤪 anything goes), and how a slide looks in slides.js.
// Online (the main way): the host's browser runs the game and everyone else connects to it with a room code
// (shared rooms: pinochle/js/rooms.js), with the site's 🎤 mic and 📷 camera (pinochle/js/media.js), so the
// presenter's camera shows big next to the slide. One screen: everyone takes turns on one device, no video.
// Built from If You Were…'s code (same lobby, host tools, ⏸️ finish later, ⭐ backup host, 👀 watch, 🔁 play again).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { usageGame } from '../pinochle/js/usage.js';
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { slideHTML, themeOf } from './slides.js';
const GAME_TAG = gameNameTag('📽️ Surprise Slides');

const E = window.SlidesEngine;
const ONLINE_KEY = 'surpriseSlides.online.v1', CFG_KEY = 'surpriseSlides.setup', NAME_KEY = 'surpriseSlides.name', TOKEN_KEY = 'surpriseSlides.token';
const SEEN_KEY = 'surpriseSlides.seen.v1', LOCAL_KEY = 'surpriseSlides.names';
const $ = (id) => document.getElementById(id);
const MAX_PLAYERS = 10;
const CHEERS = ['👏', '😂', '😮', '🔥', '❤️'];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const DEFAULT_CFG = { slides: 5, pace: 20, score: 'stars', deck: 'kids', style: 'topic', source: 'game', laps: 1 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false, wTitle: '', wLine1: '', wLine2: '', local: loadJSON(LOCAL_KEY) || ['', '', ''] };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// S: on the host, the whole game; on a joined device, the host's view of it for this player.
let S = null;
let ui = 'menu';   // 'menu' | 'help' | 'report' | 'people' | 'kick' | 'confirmLeave' | 'local' | 'paused' | null
let uiBack = null, kickSeat = -1;

// mode: 'offline' | 'host' | 'client' | 'local' (one screen, and 🎓 practice: the game runs here with no network)
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
const online = () => NET.mode === 'host' || NET.mode === 'client';
const isHost = () => NET.mode === 'host' || NET.mode === 'local';
let practice = null;
const oneScreen = () => NET.mode === 'local' && !practice;   // 📺 everyone on this one device

/* ───────── 😀 quick reactions and 🔁 play again ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
foldPlayers('surprise-slides');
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
    NET.cfg = { ...NET.cfg, ...S.cfg };
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; });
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
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });

/* ───────── ⭐ backup host ───────── */
const CLOCKS = ['endsAt', 'at', 'endedAt'];
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => !!S && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out })).filter((p) => p.seat !== NET.seat),
  clocks: CLOCKS,
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
function saveCfg(c) { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* */ } }

/* ───────── who's who ───────── */
const G = () => (isHost() && S ? viewFor(oneScreen() ? -2 : NET.seat) : S);
const mySeat = () => (oneScreen() ? null : S && S.players[NET.seat] ? NET.seat : null);
const awaySeats = () => (S ? S.players.map((p, k) => (p.away || p.out ? k : -1)).filter((k) => k >= 0) : []);
const nameOf = (g, k) => (k === mySeat() ? 'You' : g.players[k]?.name || '?');
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, p.emoji || '🙂'));
const presenting = (g) => g && ['ready', 'talk'].includes(g.phase) && g.presenter === mySeat();
// Who may move the slides: the presenter, the host (in case the presenter is stuck) and everyone on one screen.
const canDrive = (g) => !watching() && g && (oneScreen() || presenting(g) || (isHost() && !practice));

/* ───────── clocks ───────── */
const skewed = (t) => (t ? t + NET.skew : 0);
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function save() { try { if (NET.mode === 'host' && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S)); } catch (e) { /* storage full */ } }

// Lines this device's games already showed (titles and topics), so the next games pick others first.
function seenList() { return loadJSON(SEEN_KEY) || {}; }
function noteSeen(deck) {
  if (!deck?.shown) return;
  const s = seenList();
  for (const [tag, i] of deck.shown) { const a = (s[tag] || []).filter((x) => x !== i); a.push(i); s[tag] = a.slice(-120); }
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch (e) { /* */ }
}

/* ───────── the game loop (on the host) ───────── */
let lastDeck = '';
function pump() {
  if (S?.deck && S.deck.title + S.turn !== lastDeck && !practice) { lastDeck = S.deck.title + S.turn; noteSeen(S.deck); }
  checkAllBack(); save(); broadcast(); render(); sounds();
}

let endTimer = 0;
function tick() {
  if (isHost() && holding()) return;
  updateClock();
  if (!S || !isHost()) return;
  const now = Date.now(), away = awaySeats(), grace = 1500;
  if (S.phase === 'talk') { if (E.tick(S, now)) pump(); return; }
  if (S.phase === 'write') {
    if (S.endsAt && now >= S.endsAt + grace) { E.next(S, now, Math.random, seenList()); pump(); }
    else if (E.allWritten(S, away) && !endTimer) endSoon(() => S.phase === 'write' && E.allWritten(S, awaySeats()), () => E.next(S, Date.now(), Math.random, seenList()));
  } else if (S.phase === 'rate') {
    if (S.endsAt && !oneScreen() && now >= S.endsAt + grace) { E.closeRating(S); pump(); }
    else if (!oneScreen() && E.allRated(S, away) && !endTimer) endSoon(() => S.phase === 'rate' && E.allRated(S, awaySeats()), () => E.closeRating(S));
  } else if (S.phase === 'awards') {
    if (S.endsAt && !oneScreen() && now >= S.endsAt + grace) { E.closeAwards(S); pump(); }
    else if (!oneScreen() && E.allAwarded(S, away) && !endTimer) endSoon(() => S.phase === 'awards' && E.allAwarded(S, awaySeats()), () => E.closeAwards(S));
  }
}
function endSoon(still, go) { endTimer = setTimeout(() => { endTimer = 0; if (S && still()) { go(); pump(); } }, 1500); }
setInterval(tick, 250);

// A request from a player (or this device). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  const now = Date.now(), host = seat === HS() || NET.mode === 'local';
  const driver = host || seat === S.presenter;
  if (practice) { const r = practiceHandle(seat, msg); if (r !== undefined) return r; }
  let err = null;
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'write': err = E.write(S, seat, msg); break;
    case 'begin': if (!driver) return 'It’s not your talk.'; err = E.startTalk(S, now); break;
    case 'nav': if (!driver) return 'Only the presenter can change slides.'; err = E.nav(S, +msg.d, now); break;
    case 'pace': if (!driver) return 'Only the presenter can change the speed.'; err = E.setPace(S, +msg.s, now); break;
    case 'hold': if (!driver) return 'Only the presenter can pause the slides.'; err = E.setPaused(S, !!msg.on, now); break;
    case 'finish': if (!driver) return 'Only the presenter can end the talk.'; E.endTalk(S, now); break;
    case 'rate': {
      const by = NET.mode === 'local' && msg.by != null ? +msg.by : seat;
      err = E.rate(S, by, msg.s == null ? null : +msg.s); break;
    }
    case 'award':
      if (NET.mode === 'local' && msg.group) {   // 📺 one screen: the group picks together
        if (S.phase !== 'awards' || !S.awards.includes(msg.a) || !E.nominees(S).includes(+msg.to)) return null;
        (S.avotes.group || (S.avotes.group = {}))[msg.a] = +msg.to; break;
      }
      err = E.voteAward(S, seat, msg.a, msg.to == null ? null : +msg.to); break;
    case 'skip':
      if (!host) return 'Only the host can skip ahead.';
      if (S.phase === 'write' || S.phase === 'awards') err = E.next(S, now, Math.random, seenList());
      else if (S.phase === 'rate') E.closeRating(S);
      else err = E.skipTurn(S);
      break;
    case 'addTime': if (!host) return 'Only the host can add time.'; err = E.addTime(S, 30000, now); break;
    case 'next': if (!host) return 'Only the host can go on.'; err = E.next(S, now, Math.random, seenList()); break;
    default: return 'Unknown move.';
  }
  if (!err) pump();
  return err;
}
function send(msg) {
  if (NET.mode === 'client') { NET.net.send(msg); return; }
  const err = handle(oneScreen() ? HS() : mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── 👏 cheering during a talk ───────── */
// A cheer floats up everyone's screen (the shared 😀 reactions), and the host counts them for the end of the talk.
const lastCheer = new Map();
function countCheer(seat) {
  if (!S || S.phase !== 'talk' || seat === S.presenter) return;
  const now = Date.now();
  if (now - (lastCheer.get(seat) || 0) < 600) return;
  lastCheer.set(seat, now);
  S.claps = (S.claps || 0) + 1;   // sent with the next change, nothing extra goes out for it
}
function cheer(e) {
  if (online()) { reacts.send(e); if (isHost()) countCheer(NET.seat); return; }
  reacts.show(e, oneScreen() ? '' : 'You');
  if (isHost()) countCheer(oneScreen() ? -1 : mySeat());
}

/* ───────── 🎓 practice ─────────
   On this device with two pretend players (Leo and Ava), run by the same code with no network: first you give a
   3-slide talk (moving the slides yourself), then you watch Leo's and give him stars. Nothing is saved or sent. */
const coach = new window.JGCoach({ name: '📽️ Surprise Slides', avoid: '#stage .ctrl, #stage .rate, #stage .row', onExit: () => endPractice() });
const PDECKS = [
  { title: 'Why socks are secretly amazing', topic: 'socks', friend: null, slides: [
    { k: 'title', t: 'Why socks are secretly amazing' },
    { k: 'bar', h: 'How much I love socks', labels: ['Me', 'My dog', 'Grandma', 'Aliens'], values: [9, 4, 6, 12] },
    { k: 'end', t: 'Thank you! Any questions?' }] },
  { title: 'My plan to live on the moon', topic: 'the moon', friend: null, slides: [
    { k: 'title', t: 'My plan to live on the moon' },
    { k: 'pic', e: '🚀🌙🧀', c: 'The moon mission' },
    { k: 'end', t: 'Ta-da!' }] },
];
const PINTRO = [
  { title: '📽️ Welcome to Surprise Slides!', body: '<p>Each turn, one person gives a <b>talk</b> with a slide show they have <b>never seen before</b>.</p><p>The slides are a surprise, so you make it up as you go! The sillier the better.</p>' },
  { title: '🎤 How it works', body: '<p>Everyone sees the same slide at the same time. Online, everyone sees the presenter on 📷 camera.</p><p>When the talk ends, everyone gives it ⭐ <b>1 to 5 stars</b> (or the host can pick awards, or just for fun).</p><p>You’re playing with <b>Leo</b> 🦁 and <b>Ava</b> 🦋, two pretend players. You go first!</p>' },
];
function startPractice() {
  if (online()) return;
  endPracticeTimers();
  practice = { intro: 0, did: {}, timers: [] };
  Object.assign(NET, { mode: 'local', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: [{ name: myName() || 'You' }, { name: 'Leo', emoji: '🦁' }, { name: 'Ava', emoji: '🦋' }], cfg: { slides: 5, pace: 0, score: 'stars', deck: 'kids', laps: 1 } });
  S.order = [0, 1, 2]; S.queue = [0, 1]; S.total = 2; S.hostSeat = 0;
  ui = null;
  practiceTurn(0);
}
function practiceTurn(i) {
  Object.assign(S, { turn: i, presenter: i, deck: JSON.parse(JSON.stringify(PDECKS[i])), phase: 'ready', slide: 0, at: 0, paused: false, left: 0, pace: i === 0 ? 0 : 6, ratings: {}, claps: 0, endsAt: 0 });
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
// The pretend players: they rate your talk, and Leo gives his.
function practiceBots() {
  if (!practice || !S || practice.intro < PINTRO.length) return;
  const later = (key, ms, f) => { if (practice.did[key]) return; practice.did[key] = 1; practice.timers.push(setTimeout(() => { if (practice && S) f(); }, ms)); };
  if (S.turn === 0 && S.phase === 'rate') { later('r1', 1500, () => handle(1, { t: 'rate', s: 5 })); later('r2', 3000, () => handle(2, { t: 'rate', s: 4 })); }
  if (S.turn === 1 && S.phase === 'ready') later('go', 2500, () => handle(1, { t: 'begin' }));
  if (S.turn === 1 && S.phase === 'rate') later('r3', 1500, () => handle(2, { t: 'rate', s: 4 }));
  if (S.turn === 1 && S.phase === 'talk') later(`c${S.slide}`, 1800, () => reacts.show('😂', 'Ava'));
}
function practiceHandle(seat, msg) {
  if (msg.t === 'next') { if (S.phase !== 'after') return 'Not yet.'; if (S.turn === 0) practiceTurn(1); else { S.phase = 'over'; S.winners = []; pump(); } return null; }
  if (['skip', 'addTime', 'pause'].includes(msg.t) && seat === 0) { toast('In practice, follow the 👆.'); return null; }
  if (seat === 0 && S.turn === 1 && ['nav', 'pace', 'hold', 'finish', 'begin'].includes(msg.t)) { toast('It’s Leo’s talk! Just watch and cheer.'); return null; }
  return undefined;
}
function practiceTip() {
  const i = practice.intro;
  if (i < PINTRO.length) return { ...PINTRO[i], step: `${i + 1}/${PINTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  const g = G();
  if (g.turn === 0) {
    if (g.phase === 'ready') return { title: '🎤 It’s your turn!', point: '[data-a="begin"]', body: '<p>You don’t know what’s on your slides. Nobody does!</p><p>👆 Tap <b>▶️ Start my talk</b> when you’re ready.</p>' };
    if (g.phase === 'talk' && g.slide === 0) return { title: '📣 Read your title out loud', point: '[data-a="nav"][data-v="1"]', body: `<p>Your talk is called <b>“${esc(g.deck.title)}”</b>. Say it like you planned it all along!</p><p>In a real game the slides move on by themselves, and you can change the speed or ⏸️ pause them. Here you move them: 👆 tap <b>▶️ Next</b>.</p>` };
    if (g.phase === 'talk' && g.slide === 1) return { title: '📊 Explain the chart', point: '[data-a="nav"][data-v="1"]', body: '<p>Why do aliens love socks so much? Make something up! There are no wrong answers.</p><p>👆 Tap <b>▶️ Next</b>.</p>' };
    if (g.phase === 'talk') return { title: '🙇 Take a bow', point: '[data-a="nav"][data-v="1"]', body: '<p>That’s the last slide. 👆 Tap <b>🏁 Finish</b> to end your talk.</p>' };
    if (g.phase === 'rate') return { title: '⭐ The stars are coming in', body: '<p>Leo and Ava are giving your talk 1 to 5 stars. Nobody sees anyone’s stars until everyone is done.</p>' };
    if (g.phase === 'after') return { title: '🎉 Great talk!', point: '[data-a="next"]', body: '<p>Your stars add up through the game. The most stars at the end wins.</p><p>👆 Tap <b>▶️ Next talk</b>. Now it’s Leo’s turn!</p>' };
  }
  if (g.phase === 'ready' || g.phase === 'talk') return { title: '👀 Leo is presenting', point: '#stage .cheers', body: '<p>Online you’d see Leo on camera next to his slides.</p><p>👆 Tap 👏 or 😂 to cheer him on! Everyone sees it.</p>' };
  if (g.phase === 'rate') return { title: '⭐ Rate Leo’s talk', point: '#stage .rate', body: '<p>How was it? 👆 Tap 1 to 5 stars. Be kind! Everyone is making it up.</p>' };
  if (g.phase === 'after') return { title: '👏 That was Leo’s talk', point: '[data-a="next"]', body: '<p>👆 Tap the button to see the end.</p>' };
  return {
    title: '🎉 That’s Surprise Slides!', where: 'bottom',
    body: '<p>The host picks how many slides, how fast they go, kids or grown-up decks, and how to score: ⭐ stars, 🏅 awards at the end, or 🎉 just for fun.</p><p>Friends can even secretly write a talk title for each other! To play for real, tap <b>🌐 Start a room</b> and share the code.</p>',
    buttons: [['👍 Got it', () => endPractice('menu')], ['🔁 Practice again', () => startPractice()]],
  };
}

/* ───────── ⏸️ finish later (online) ───────── */
const HS = () => { const x = !isHost() ? S : S; return x?.online?.hostSeat ?? x?.hostSeat ?? 0; };
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out);
let pausedGuests = false, pauseNoSeen = 0;
function pauseAction(seat, ok, leave = false) {
  if (NET.mode !== 'host') return 'Only online games can be paused.';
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
  if (state.phase === 'talk') { state.phase = 'ready'; state.slide = 0; state.at = 0; }   // a talk starts over when the game comes back
  state.pausedAt = Date.now();
  const people = S.players.map((p) => ({ userId: p.userId || null, name: p.name }));
  try {
    await savePaused({ game: 'surprise-slides', label: '📽️ Surprise Slides', state, players: people, summary: S.turn >= 0 ? `Talk ${S.turn + 1} of ${S.total}` : null });
    if (S.resumeId) donePaused(S.resumeId);
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.out && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
function closePaused() {
  if (!S?.pause?.saved) return;
  pausedGuests = !!S.pause.guests;
  if (NET.mode === 'host') localStorage.removeItem(ONLINE_KEY);
  clearTimeout(retryTimer);
  leaveOnline(true);
  setURL({});
  S = null; ui = 'paused';
  render();
}
async function resumeFromList(id) {
  await verify().catch(() => {});
  if (!account.user) { ui = 'menu'; NET.msg = 'Sign in with your account to finish a paused game.'; render(); return; }
  NET.busy = true; NET.msg = 'Opening your paused game…'; ui = 'menu'; render();
  const code = randomCode();
  let row;
  try { row = await resumePaused(id, code); } catch (e) { NET.busy = false; NET.msg = e.message; render(); return; }
  NET.busy = false;
  if (!row.state) { form.code = row.code; NET.msg = `${row.hostName || 'Someone'} already opened it. Joining…`; joinGame(row.code); return; }
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  Object.assign(st.players[k], { token: myToken, out: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id; st.holdFrom = st.pausedAt || Date.now();
  st.resumed = true;
  delete st.pause; delete st.pausedAt;
  hostGame(st);
}
const awayPerson = (p) => p.away && !p.out;
const holding = () => backup.holding() || (NET.mode === 'host' && !!S?.resumeId && !S.goNow && S.phase !== 'over' && S.players.some(awayPerson));
const holdPeople = () => S.players.filter((p) => !p.out).map((p) => ({ name: p.name, back: !p.away }));
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  const all = !S.players.some(awayPerson) || S.phase === 'over';
  if ((all || S.goNow) && S.holdFrom) {
    const d = Date.now() - S.holdFrom; delete S.holdFrom;
    if (d > 0) for (const f of CLOCKS) if (typeof S[f] === 'number' && S[f] > 0) S[f] += d;
  }
  if (all) { donePaused(S.resumeId); delete S.resumeId; delete S.goNow; }
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

async function hostGame(resume, takeOver, handoff) {
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  const fixed = resume ? resume.online.code : takeOver?.code;
  NET.busy = true; NET.msg = fixed ? `Re-opening room ${fixed}…` : 'Making a room…'; render();
  try {
    let peer = null, code = fixed || '';
    for (let i = 0; i < (handoff ? handoff.tries : takeOver ? takeOver.tries || 15 : resume ? 8 : 4) && !peer; i++) {
      if (!fixed) code = randomCode();
      try { peer = await createPeer(hostPeerId(code), handoff); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (fixed && !handoff) await new Promise((r) => setTimeout(r, 3000));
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
  let k = S.players.findIndex((p, j) => j !== HS() && token && p.token === token);
  if (k < 0 && userId) k = S.players.findIndex((p, j) => j !== HS() && p.userId === userId);
  if (k >= 0 && token) S.players[k].token = token;
  // 🙋 joining in the middle: a new player gets a turn at the end
  if (k < 0) {
    if (S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
    if (S.players.length >= MAX_PLAYERS) return { error: `This game is full (${MAX_PLAYERS} players).` };
    k = E.addPlayer(S, { name, token, userId, peerId: conn.peer, cam: false, mic: false, away: false });
    setTimeout(() => toast(`👋 ${name} joined the game.`), 0);
    return { seat: k };
  }
  if (S.players[k].out && S.phase === 'over') return { error: 'This game just ended. Ask the host to start a new one.' };
  if (S.players[k].out) setTimeout(() => toast(`👋 ${name} is back in the game.`), 0);
  Object.assign(S.players[k], { name, userId: userId || S.players[k].userId, away: false, out: false, peerId: conn.peer, cam: false, mic: false });
  return { seat: k };
}
function hostOnMessage(seat, msg, conn) {
  if (msg?.t === 'react') countCheer(seat);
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
function kick(k) {
  if (NET.mode !== 'host' || k === HS()) return;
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
  if (S.presenter === k && ['ready', 'talk'].includes(S.phase)) E.skipTurn(S);
  toast(`${p.name} is out of the game.`);
  pump();
}
function letBack(k) {
  if (NET.mode !== 'host' || !S || !S.players[k]?.out || S.phase === 'over') return;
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
  E.start(S, Date.now(), Math.random, seenList());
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

// What each device gets: no join tokens or deck library state; the next talk's slides stay hidden until it starts;
// while writing, only what you wrote; while rating or voting, only your own stars and votes.
// seat -2: everyone on one screen (sees every row they need to fill in).
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  delete v.used;
  if (v.deck) delete v.deck.shown;
  const own = seat >= 0 ? S.written[S.assign[seat]] : null;
  v.myTarget = seat >= 0 ? S.assign[seat] ?? null : null;
  v.wroteList = Object.values(S.written).map((w) => w.by);
  v.written = own && S.phase === 'write' ? { [S.assign[seat]]: own } : {};
  delete v.assign;
  if (v.phase === 'ready' && v.deck) v.deck = { n: S.deck.slides.length, friend: S.deck.friend };   // a surprise, even for the presenter
  if (v.phase === 'rate' && seat !== -2) { v.ratedList = Object.keys(S.ratings).map(Number); v.ratings = S.ratings[seat] != null ? { [seat]: S.ratings[seat] } : {}; }
  if (v.phase === 'awards' && seat !== -2) { v.votedList = Object.keys(S.avotes).map(Number); v.avotes = S.avotes[seat] ? { [seat]: S.avotes[seat] } : {}; }
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: NET.cfg, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: NET.cfg, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}

/* ───────── online: joining ───────── */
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
    if (await backup.takeOver()) return;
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
      render(); sounds();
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

/* ───────── 📷 camera and 🎤 mic ───────── */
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
  else if (NET.mode === 'host') { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.cam = cam; x.mic = mic; } pump(); }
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
// Each person's camera goes where their face is (data-vid="<seat>"); the presenter's goes in the big box by the slide.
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
  $('peopleBtn').style.display = NET.mode === 'host' && (S || NET.lobby) ? '' : 'none';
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
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
function shareLink() { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); }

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
  const key = S ? `${S.turn}.${S.phase}.${S.slide}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key; lastTick = -1;
  if (first || !S) return;
  if (S.phase === 'talk') beep(S.slide === 0 ? [523, 659, 784] : [660], S.slide === 0 ? 0.25 : 0.08, 0.04);
  else if (S.phase === 'ready') beep([392, 523], 0.3);
  else if (S.phase === 'after' || S.phase === 'over') beep([523, 659, 784, 1047], 0.3);
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function render() {
  if (!watching() && !practice && (online() || oneScreen())) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', oneScreen() ? 'solo' : 'online');
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('surprise-slides', S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.resumed });
  const g = G();
  document.body.classList.toggle('talking', !!g && g.phase === 'talk');
  renderTop(g);
  renderBar(g);
  renderPlayers(g);
  renderStage(g);
  renderModal(g);
  renderMedia();
  if (practice) { coach.show(practiceTip()); practiceBots(); } else coach.close();
}

const tNum = (g) => `Talk ${Math.min(g.turn + 1, g.total)} of ${g.total}`;
function renderTop(g) {
  $('roomTag').textContent = practice ? '🎓' : oneScreen() ? '📺' : online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (g) {
    const me = mySeat(), who = g.presenter != null ? nameOf(g, g.presenter) : '';
    if (g.phase === 'write') t = '✍️ Everyone is writing a talk title';
    else if (g.phase === 'ready') t = g.presenter === me ? '🎤 You’re up next!' : `🎤 Next up: ${esc(who)}`;
    else if (g.phase === 'talk') t = g.presenter === me ? `🎤 You’re presenting · slide ${g.slide + 1} of ${g.deck.slides.length}` : `🎤 ${esc(who)} is presenting`;
    else if (g.phase === 'rate') t = g.presenter === me ? '⭐ Everyone is rating your talk…' : `⭐ Rate ${esc(who)}’s talk`;
    else if (g.phase === 'after') t = `👏 ${tNum(g)}`;
    else if (g.phase === 'awards') t = '🏅 Vote for the awards!';
    else t = g.cfg.score === 'fun' || !g.winners.length ? '🎉 What a show!' : `🏆 ${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== me ? 's' : ''}!`;
  } else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// The clock for writing, rating and awards (the slides have their own bar under the slide).
let barKey = '';
function renderBar(g) {
  const timedPhase = g && !oneScreen() && ['write', 'rate', 'awards'].includes(g.phase);
  if (!timedPhase) { $('bar').innerHTML = ''; barKey = ''; return; }
  const key = `${g.id}.${g.turn}.${g.phase}.${g.endsAt ? 1 : 0}`;
  if (key !== barKey) {
    barKey = key;
    const what = { write: '✍️ Writing', rate: '⭐ Rating', awards: '🏅 Voting' }[g.phase];
    $('bar').innerHTML = `<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${what}${g.endsAt ? '' : ' · no time limit'}</small></div><div class="tbar" ${g.endsAt ? '' : 'hidden'}><i id="tbar"></i></div></div>`;
  }
  updateClock();
}
function updateClock() {
  // the slide timer
  const sb = $('sbar'), g = S;
  if (sb && g?.phase === 'talk') {
    const left = !g.pace ? null : g.paused ? g.left : Math.max(0, skewed(g.at) + g.pace * 1000 - Date.now());
    sb.style.width = left == null ? '0%' : `${Math.max(0, Math.min(100, (100 * left) / (g.pace * 1000)))}%`;
    const st = $('stime'); if (st) st.textContent = left == null ? '✋' : g.paused ? '⏸️' : `${Math.ceil(left / 1000)}s`;
  }
  const el = $('tleft'); if (!el || !S) return;
  const total = { write: E.WRITE_SECS, rate: E.RATE_SECS, awards: E.AWARD_SECS }[S.phase];
  if (!total || !S.endsAt) { el.textContent = '∞'; return; }
  const left = skewed(S.endsAt) - Date.now();
  el.textContent = fmt(left);
  $('tbar').style.width = `${Math.max(0, Math.min(100, (100 * left) / (total * 1000)))}%`;
  $('clock').classList.toggle('hurry', left < 10000);
  const sec = Math.ceil(left / 1000);
  if (sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1 && mustAct()) beep([880], 0.08, 0.05);
    lastTick = sec;
  }
}
function mustAct() {
  const g = G(), me = mySeat(); if (!g || me == null) return false;
  if (g.phase === 'write') return !g.wroteList?.includes(me);
  if (g.phase === 'rate') return me !== g.presenter && g.ratings?.[me] == null;
  if (g.phase === 'awards') return g.awards.some((a) => g.avotes?.[me]?.[a] == null);
  return false;
}

function renderPlayers(g) {
  if (!g) { $('players').innerHTML = ''; return; }
  wantAvatars(g.players.map((p) => p.userId));
  const me = mySeat(), pres = ['ready', 'talk', 'rate', 'after'].includes(g.phase) ? g.presenter : null;
  const bigVid = ['ready', 'talk'].includes(g.phase);   // the presenter's camera goes in the big box instead
  $('players').innerHTML = g.players.map((p, k) => {
    let st = '';
    if (p.out) st = 'out';
    else if (p.away) st = '💤';
    else if (g.phase === 'write') st = (g.wroteList || []).includes(k) ? '✅' : '✍️';
    else if (g.phase === 'rate' && k !== pres) st = (oneScreen() ? g.ratings?.[k] != null : (g.ratedList || []).includes(k)) ? '✅' : '🤔';
    else if (g.phase === 'awards') st = (oneScreen() ? '' : (g.votedList || []).includes(k) ? '✅' : '🤔');
    const sc = g.cfg.score === 'stars' || (g.cfg.score === 'awards' && g.phase === 'over') ? `<span class="sc">${fmtStars(g.scores[k])}</span>` : '';
    const vid = bigVid && k === pres ? '' : `data-vid="${k}"`;
    return `<div class="pl ${k === me ? 'me' : ''} ${k === pres ? 'giver turn' : ''} ${p.out ? 'out' : ''}"><span class="av" ${vid}>${pAvatar(p)}</span><span class="nm">${esc(nameOf(g, k))}${k === pres ? ' 🎤' : ''}${mediaTags(p)}</span><span class="st">${st}</span>${sc}</div>`;
  }).join('');
}
const fmtStars = (n) => (Math.round(10 * (n || 0)) / 10).toString();

// The middle of the screen. Only redrawn when something in it changes.
let stageKey = '';
function renderStage(g) {
  const box = $('stage');
  if (!g) { box.innerHTML = ''; stageKey = ''; return; }
  const me = mySeat();
  let key = `${g.id}.${g.turn}.${g.phase}.${me}`, h = '';
  if (g.phase === 'write') { key += `|${JSON.stringify(g.written)}|${(g.wroteList || []).join()}`; if (key === stageKey) return; h = writeHTML(g); }
  else if (g.phase === 'ready') { key += `|${g.pace}|${g.players[g.presenter]?.cam}|${NET.media?.cam}`; if (key === stageKey) return; h = readyHTML(g); }
  else if (g.phase === 'talk') { key += `|${g.slide}|${g.pace}|${g.paused}|${g.players[g.presenter]?.cam}|${innerWidth > innerHeight}`; if (key === stageKey) return; h = talkHTML(g); }
  else if (g.phase === 'rate') { key += `|${JSON.stringify(g.ratings)}`; if (key === stageKey) return; h = rateHTML(g); }
  else if (g.phase === 'after') { if (key === stageKey) return; h = afterHTML(g); }
  else if (g.phase === 'awards') { key += `|${JSON.stringify(g.avotes)}`; if (key === stageKey) return; h = awardsHTML(g); }
  else { h = overHTML(g); key += `|${ui}|${h}`; if (key === stageKey) return; }
  // keep what someone is typing in the writing boxes
  const typing = document.activeElement?.dataset?.f;
  stageKey = key;
  box.innerHTML = h;
  if (typing) { const f = box.querySelector(`[data-f="${typing}"]`); if (f) { f.focus(); try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* */ } } }
  updateClock();
}

const hostRow = (btns) => (isHost() && !practice ? `<div class="row hosttools">${btns}${NET.mode === 'host' ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>` : '');

function writeHTML(g) {
  const me = mySeat();
  const tools = hostRow(`<button class="btn gray small" data-a="skip">⏭️ Start the talks</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}`);
  if (me == null) return `<p class="wait">✍️ Everyone is secretly writing a talk title for someone else…</p>${tools}`;
  const t = g.myTarget, mine = g.written?.[t];
  if (t == null || !g.players[t]) return `<p class="wait">✍️ The others are writing talk titles. Your talk comes at the end!</p>${tools}`;
  let h = `<div class="writebox"><div class="subj"><span class="face">${pAvatar(g.players[t])}</span><b>Write a talk for ${esc(g.players[t].name)}!</b></div>
    <p class="soft center">${esc(g.players[t].name)} will have to give a talk with this title. Make it fun, not mean! The game makes the rest of the slides.</p>
    <div class="prow"><input data-f="wTitle" value="${esc(form.wTitle)}" maxlength="${E.MAX_TITLE}" placeholder="Talk title, like: Why my cat is the boss" autocomplete="off"></div>
    <p class="soft" style="margin:4px 0">Want to put words on a slide too? (You can leave these empty.)</p>
    <div class="prow"><input data-f="wLine1" value="${esc(form.wLine1)}" maxlength="${E.MAX_LINE}" placeholder="Slide words (optional)" autocomplete="off"></div>
    <div class="prow"><input data-f="wLine2" value="${esc(form.wLine2)}" maxlength="${E.MAX_LINE}" placeholder="More slide words (optional)" autocomplete="off"></div>
    <div class="row"><button class="btn go big2" data-a="write">${mine ? '✅ Update it' : '✅ Done'}</button><button class="btn gray" data-a="idea">🎲 Give me an idea</button></div>`;
  if (mine) h += `<p class="note center">✅ Sent: “${esc(mine.title)}”. You can change it until everyone is done.</p>`;
  return h + `</div>${tools}`;
}

function readyHTML(g) {
  const p = g.players[g.presenter], mine = g.presenter === mySeat() || oneScreen();
  let h = `<div class="ready"><div class="pvid big" data-vid="${g.presenter}"><span class="face">${pAvatar(p)}</span></div>
    <h2 class="center">${mine && !oneScreen() ? '🎤 It’s your turn to present!' : `🎤 Next up: ${esc(p.name)}`}</h2>
    <p class="center soft">${g.deck?.n || g.cfg.slides} surprise slides${g.deck?.friend != null ? `, with a title written by ${esc(nameOf(g, g.deck.friend))}` : ''}. Nobody has seen them yet!</p>`;
  if (mine) {
    if (online() && NET.media && !NET.media.cam) h += '<div class="row"><button class="btn gold" data-a="cam">📷 Turn on my camera</button></div>';
    h += `<div class="step"><span>⏱️ Slides change</span>${paceSeg(g.pace)}</div>
      <div class="row"><button class="btn go big2" data-a="begin">▶️ Start my talk</button></div>`;
    if (!oneScreen()) h += '<p class="soft center">You can change the speed, pause, or go back during your talk too.</p>';
  } else h += `<p class="wait">⏳ Waiting for ${esc(p.name)} to start…</p>`;
  h += hostRow(`${!mine ? '<button class="btn gray small" data-a="begin">▶️ Start it for them</button>' : ''}<button class="btn gray small" data-a="skip">⏭️ Skip this talk</button>`);
  return h + '</div>';
}
const PACE_LABEL = (s) => (s ? `${s} sec` : '✋ When I tap');
const paceSeg = (cur) => `<div class="seg">${E.PACES.map((s) => `<button class="${s === cur ? 'on' : ''}" data-a="pace" data-v="${s}">${PACE_LABEL(s)}</button>`).join('')}</div>`;

function talkHTML(g) {
  const p = g.players[g.presenter], d = g.deck, s = d.slides[g.slide], last = g.slide >= d.slides.length - 1;
  const theme = themeOf(d.title);
  const slide = `<div class="slidewrap"><div class="slide t${theme}">${slideHTML(s, { by: p.name, friend: s.friend && d.friend != null ? nameOf(g, d.friend) : '', esc })}</div>
    <div class="sfoot"><span>${g.slide + 1} / ${d.slides.length}</span>${g.slide ? `<span class="stt">${esc(d.title)}</span>` : ''}<div class="sprog"><i id="sbar"></i></div><span id="stime"></span></div></div>`;
  const vid = `<div class="pvid${presenting(g) ? ' mine' : ''}" data-vid="${g.presenter}"><span class="face">${pAvatar(p)}</span><span class="pname">🎤 ${esc(nameOf(g, g.presenter))}</span></div>`;
  let h = `<div class="talk">${slide}${oneScreen() || practice ? '' : vid}</div>`;
  if (canDrive(g)) {
    const who = presenting(g) || oneScreen() ? '' : '<span class="soft">🧑‍✈️ Host:</span>';
    h += `<div class="ctrl">${who}
      <button class="btn gray" data-a="nav" data-v="-1" ${g.slide ? '' : 'disabled'} aria-label="Back">◀️ Back</button>
      ${g.pace ? `<button class="btn gray" data-a="hold" data-v="${g.paused ? 0 : 1}">${g.paused ? '▶️ Go on' : '⏸️ Pause'}</button>` : ''}
      <button class="btn ${last ? 'gold' : 'go'} big2" data-a="nav" data-v="1">${last ? '🏁 Finish' : '▶️ Next'}</button>
    </div>
    <div class="step"><span>⏱️ Slides change</span>${paceSeg(g.pace)}</div>`;
  }
  if (g.presenter !== mySeat() && !watching()) h += `<div class="cheers">${CHEERS.map((e) => `<button data-a="cheer" data-v="${e}" aria-label="Cheer ${e}">${e}</button>`).join('')}</div>`;
  return h;
}

function rateHTML(g) {
  const pres = g.presenter, who = esc(nameOf(g, pres)), me = mySeat();
  const stars = (cur, by) => `<div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${cur >= n ? 'on' : ''}" data-a="rate" data-v="${n}" ${by != null ? `data-by="${by}"` : ''} aria-label="${n} star${n > 1 ? 's' : ''}">⭐</button>`).join('')}</div>`;
  let h = `<div class="rate"><h2 class="center">⭐ How was ${pres === me ? 'your' : `${who}’s`} talk?</h2><p class="center soft">“${esc(g.deck.title)}”</p>`;
  if (oneScreen()) {
    h += E.raters(g).map((k) => `<div class="raterow"><span class="nm2">${esc(g.players[k].name)}</span>${stars(g.ratings[k] || 0, k)}</div>`).join('');
    h += '<div class="row"><button class="btn go big2" data-a="skip">✅ Done</button></div>';
  } else if (pres === me) h += '<p class="wait">🙈 Everyone is giving your talk stars. Great job!</p>';
  else if (me == null) h += '<p class="wait">👀 Everyone is rating the talk…</p>';
  else {
    const mine = g.ratings?.[me] || 0;
    h += stars(mine) + `<p class="center soft">${mine ? '✅ Sent! Tap another star to change it.' : 'Be kind: everyone is making it up!'}</p>`;
  }
  return h + '</div>' + (oneScreen() ? '' : hostRow(`<button class="btn gray small" data-a="skip">⏭️ Show the stars now</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}`));
}

function afterHTML(g) {
  const t = g.talks[g.talks.length - 1], last = g.turn + 1 >= g.total;
  let h = `<div class="after"><div class="trophy">👏</div><h2 class="center">Give it up for ${esc(nameOf(g, t.seat))}!</h2><p class="center big3">“${esc(t.title || '')}”</p>`;
  if (t.skipped) h = `<div class="after"><h2 class="center">⏭️ ${esc(nameOf(g, t.seat))}’s talk was skipped</h2>`;
  else if (g.cfg.score === 'stars') {
    h += t.avg != null ? `<div class="big4">⭐ ${t.avg} <small>from ${t.n} ${t.n === 1 ? 'person' : 'people'}</small></div>${starBars(t)}` : '<p class="center soft">Nobody gave stars this time.</p>';
  }
  if (!t.skipped && t.claps) h += `<p class="center big3">👏 ${t.claps} cheer${t.claps === 1 ? '' : 's'}!</p>`;
  if (g.cfg.score === 'stars') h += standingsHTML(g, false);
  h += isHost() && (!practice || true) ? `<div class="row"><button class="btn go big2" data-a="next">${last ? (g.cfg.score === 'awards' ? '🏅 On to the awards' : '🏆 See the end') : '▶️ Next talk'}</button></div>`
    : `<p class="soft center">⏳ Waiting for the host${last ? ' to show the end' : ' to start the next talk'}…</p>`;
  return h + '</div>';
}
function starBars(t) {
  const most = Math.max(1, ...t.counts);
  return `<div class="sbars">${[5, 4, 3, 2, 1].map((n) => `<div class="sb"><span>${n} ⭐</span><i style="width:${(100 * t.counts[n - 1]) / most}%"></i><b>${t.counts[n - 1] || ''}</b></div>`).join('')}</div>`;
}
function standingsHTML(g, final) {
  const pl = E.places(g), order = g.players.map((_, k) => k).filter((k) => !g.players[k].out || g.scores[k]).sort((a, b) => g.scores[b] - g.scores[a]);
  const unit = g.cfg.score === 'awards' ? '🏅' : '⭐';
  return `<h3>${final ? '🏆 Final scores' : '⭐ Stars so far'}</h3><div class="ranks">` + order.map((k) => `<div class="rank ${final && pl[k] === 1 && g.scores[k] > 0 ? 'win' : ''}"><span>${placeTxt(pl[k])} <span class="av">${pAvatar(g.players[k])}</span> ${esc(nameOf(g, k))}</span><b>${unit} ${fmtStars(g.scores[k])}</b></div>`).join('') + '</div>';
}
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;

function awardsHTML(g) {
  const me = mySeat(), noms = E.nominees(g);
  const mineFor = (a) => (oneScreen() ? g.avotes.group?.[a] : g.avotes?.[me]?.[a]);
  let h = '<div class="awards"><h2 class="center">🏅 The awards</h2>';
  if (me == null && !oneScreen()) h += '<p class="wait">👀 Everyone is voting…</p>';
  else {
    h += `<p class="center soft">${oneScreen() ? 'Decide together and tap who wins each one.' : 'Tap who should win each award. You can’t vote for yourself.'}</p>`;
    for (const a of g.awards) {
      const [, e, name] = E.award(a), cur = mineFor(a);
      h += `<div class="aw"><div class="awn">${e} ${name}</div><div class="awp">${noms.map((k) => `<button class="${cur === k ? 'on' : ''}" data-a="award" data-v="${k}" data-award="${a}" ${k === me && noms.length > 1 ? 'disabled' : ''}><span class="av">${pAvatar(g.players[k])}</span>${esc(nameOf(g, k))}</button>`).join('')}</div></div>`;
    }
    if (oneScreen()) h += '<div class="row"><button class="btn go big2" data-a="skip">🏆 Show the winners</button></div>';
  }
  return h + '</div>' + (oneScreen() ? '' : hostRow(`<button class="btn gray small" data-a="skip">⏭️ Show the winners now</button>${g.endsAt ? '<button class="btn gray small" data-a="addTime">➕ 30 sec</button>' : ''}`));
}

function overHTML(g) {
  let h = '';
  if (g.cfg.score === 'fun' || !g.winners.length) h = '<div class="trophy">🎉</div><h2 class="center">What a show!</h2>';
  else h = `<div class="trophy">🏆</div><h2 class="center">${esc(g.winners.map((k) => nameOf(g, k)).join(' & '))} win${g.winners.length === 1 && g.winners[0] !== mySeat() ? 's' : ''}!</h2>`;
  if (g.cfg.score === 'awards' && g.aresults) {
    h += '<div class="ranks">' + g.awards.map((a) => { const [, e, n] = E.award(a), w = g.aresults[a]?.winners || []; return `<div class="rank ${w.length ? 'win' : ''}"><span>${e} ${n}</span><b>${w.length ? w.map((k) => esc(nameOf(g, k))).join(' & ') : '—'}</b></div>`; }).join('') + '</div>';
  }
  if (g.cfg.score !== 'fun') h += standingsHTML(g, true);
  h += `<h3>🎤 The talks</h3><div class="talks">${g.talks.filter((t) => !t.skipped).map((t) => `<div class="tk"><b>${esc(nameOf(g, t.seat))}</b>: “${esc(t.title)}”${t.by != null ? ` <small>✍️ by ${esc(nameOf(g, t.by))}</small>` : ''} <span class="soft">${t.avg != null ? `⭐ ${t.avg}` : ''}${t.claps ? ` 👏 ${t.claps}` : ''}</span></div>`).join('')}</div>`;
  if (online() && !watching()) h += friendButton(S.players);
  if (oneScreen()) return h + '<div class="row"><button class="btn go big2" data-a="localAgain">🔁 Play again</button><button class="btn gray" data-a="leave">🚪 Done</button></div>';
  if (practice) return h;
  h += again.html(esc) + (NET.mode === 'host' ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  return h;
}

/* ───────── overlay screens ───────── */
function renderModal(g) {
  let h = '';
  const PS = S, hold = NET.mode === 'host' ? (holding() ? holdPeople() : null) : PS?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (PS?.pause && online() && PS.phase !== 'over' && (!watching() || PS.pause.saved) && !(PS.pause.no != null && pauseNoSeen === PS.pause.at)) h = pauseHTML(PS.pause, NET.seat, (k) => PS.players[k]?.name || '', esc, { leave: 'continue', host: NET.mode === 'host' });
  else if (PS && hold && !NET.lost) h = waitHTML(hold, NET.code, NET.mode === 'host', esc);
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'people' && NET.mode === 'host' && (S || NET.lobby)) h = peopleHTML();
  else if (ui === 'kick' && NET.mode === 'host') h = kickHTML();
  else if (ui === 'local') h = localHTML();
  else if (ui === 'confirmLeave') {
    const can = PS && PS.phase !== 'over' && !watching() && online();
    h = `${GAME_TAG}<h2>Leave the game?</h2><p>${oneScreen() ? 'This game ends.' : NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${can ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${can ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  } else if (ui === 'menu' || (!S && !NET.lobby)) h = menuHTML();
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
  $('overlay').classList.toggle('show', !!h);
}

function peopleHTML() {
  const list = S ? S.players : NET.lobby;
  const status = (p) => (p.out ? '🚫 taken out' : p.away ? '💤 not connected' : '🟢 here');
  const rows = list.map((p, k) => `<div class="prow lob ${p.out ? 'out' : ''}"><span class="av" style="font-size:26px">${S ? pAvatar(p) : avatarHTML(p.userId, '🙂')}</span>
    <span class="nm2">${esc(p.name)}${k === HS() ? ' <span class="you">host</span>' : ''} <small class="soft">${S ? status(p) : ''}</small></span>
    ${k === HS() ? '' : p.out ? (S.phase === 'over' ? '' : `<button class="btn gray small" data-a="letBack" data-v="${k}">↩️ Let back in</button>`) : `<button class="kick" data-a="askKick" data-v="${k}">✖ Take out</button>`}</div>`).join('');
  return `<h2>👥 Players</h2><p>🌐 Room code <b class="note" style="font-size:24px;letter-spacing:3px">${esc(NET.code)}</b></p>
    <p class="soft">If someone has left or is stuck, take them out so the game doesn’t wait for them (their talks are skipped). They can come back with the code.</p>
    ${rows}<div class="row"><button class="btn go" data-a="close">👍 Done</button></div>`;
}
function kickHTML() {
  const p = S ? S.players[kickSeat] : NET.lobby?.[kickSeat];
  if (!p) return '';
  return `<h2>✖ Take ${esc(p.name)} out?</h2><p>${S ? 'The game won’t wait for them anymore.' : 'They leave the room.'} They can join again with the code.</p>
    <div class="row"><button class="btn gray" data-a="kickNo">↩️ No</button><button class="btn red" data-a="kick">✖ Take out</button></div>`;
}

function menuHTML() {
  return `<h2 class="title">📽️ Surprise Slides</h2><p class="soft">Give a talk with slides you’ve never seen! Make it up as you go.</p>
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Start a room<small>2 to ${MAX_PLAYERS} players, each on their own device, with camera and mic</small></button>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    <button class="big" data-a="local">📺 Play on one screen<small>Everyone takes turns on this device</small></button>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="help">❓ How to play</button><a class="btn gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>
    <button class="big learn" data-a="practice" style="margin-top:12px">🎓 Learn to play<small>A practice round with pretend players</small></button>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game, for your face and friends. You can also just type a name.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
const seg = (opts, cur, a) => `<div class="seg">${opts.map(([v, label]) => `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`).join('')}</div>`;

const SCORE = { stars: '⭐ Stars for each talk', awards: '🏅 Awards at the end', fun: '🎉 Just for fun' };
const DECK = { kids: '🧒 Kids', grown: '🧑 Grown-ups' };
const STYLE = { topic: '🎯 Stay on topic', wild: '🤪 Anything goes' };
const SOURCE = { game: '🎲 The game makes them', friends: '✍️ Friends write the titles' };
const CFG_HELP = {
  score: '⭐ Stars: after each talk, everyone else gives it 1 to 5 stars. The most stars at the end wins.\n🏅 Awards: at the end, everyone votes for awards like Funniest, Most convincing and Best save.\n🎉 Just for fun: no scores. Cheer with 👏 and 😂 during the talks.',
  deck: '🧒 Kids: simple, silly topics for everyone. 🧑 Grown-ups: jokes about work, home and everyday life (still nothing rude).',
  style: '🎯 Stay on topic: every slide is about your title, like a real (and very silly) presentation. You explain how it all fits together.\n🤪 Anything goes: the slides have nothing to do with each other. The hardest and wildest way to play!',
  source: '🎲 The game makes every slide show from its big library, so each one is new.\n✍️ Friends write the titles: first, everyone secretly writes a talk title (and a slide or two if they like) for someone else. The game makes the other slides.',
  slides: 'How many slides each talk has. More slides means a longer talk.',
  pace: 'How long each slide stays before the next one shows. ✋ means it only changes when the presenter taps. The presenter can always change the speed, pause, or go back during their talk.',
  laps: 'How many talks each person gives.',
};
function settingsHTML(c, edit) {
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '🏆 Scoring', value: SCORE[c.score], text: CFG_HELP.score },
      { label: '🎨 Decks', value: DECK[c.deck], text: CFG_HELP.deck },
      { label: '🧩 Slides', value: STYLE[c.style] || STYLE.topic, text: CFG_HELP.style },
      ...(NET.mode === 'local' ? [] : [{ label: '✍️ Titles', value: SOURCE[c.source], text: CFG_HELP.source }]),
      { label: '🖼️ Slides per talk', value: String(c.slides), text: CFG_HELP.slides },
      { label: '⏱️ Each slide', value: PACE_LABEL(c.pace), text: CFG_HELP.pace },
      { label: '🔁 Talks each', value: String(c.laps), text: CFG_HELP.laps },
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('🏆 Scoring', CFG_HELP.score)}</span>${seg(Object.entries(SCORE), c.score, 'cfgScore')}</div>
    <div class="step"><span>${tip('🎨 Decks', CFG_HELP.deck)}</span>${seg(Object.entries(DECK), c.deck, 'cfgDeck')}</div>
    <div class="step"><span>${tip('🧩 Slides', CFG_HELP.style)}</span>${seg(Object.entries(STYLE), c.style, 'cfgStyle')}</div>
    ${oneScreen() ? '' : `<div class="step"><span>${tip('✍️ Titles', CFG_HELP.source)}</span>${seg(Object.entries(SOURCE), c.source, 'cfgSource')}</div>`}
    <div class="step"><span>${tip('🖼️ Slides per talk', CFG_HELP.slides)}</span>${seg(E.SLIDES.map((n) => [n, String(n)]), c.slides, 'cfgSlides')}</div>
    <div class="step"><span>${tip('⏱️ Each slide', CFG_HELP.pace)}</span>${seg(E.PACES.map((s) => [s, PACE_LABEL(s)]), c.pace, 'cfgPace')}</div>
    <div class="step"><span>${tip('🔁 Talks each', CFG_HELP.laps)}</span>${seg([[1, '1'], [2, '2']], c.laps, 'cfgLaps')}</div>
  </div>`;
}

// ⏱ How long a game takes (gametime.js learns from real games and fixes this guess).
function lengthGuess(c, players) {
  const slideSec = c.pace || 18;
  const talkSec = c.slides * slideSec + 15 + (c.score === 'stars' ? 20 : 0) + 12;
  const talks = players * (c.laps || 1);
  const extra = (c.source === 'friends' ? 90 : 0) + (c.score === 'awards' ? 45 : 0);
  return {
    minutes: (talks * talkSec + extra + 20) / 60, players,
    key: `slides=${c.slides}|pace=${c.pace}|score=${c.score}|src=${c.source}|laps=${c.laps}`,
    how: `${talks} talk${talks === 1 ? '' : 's'} of ${c.slides} slides, about ${Math.round(talkSec / 6) / 10} minutes each.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host', c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span>${host && !x.host ? `<button class="kick" data-a="askKick" data-v="${i}" aria-label="Take ${esc(x.name)} out">✖</button>` : ''}</div>`).join('');
  return `${GAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div><p class="soft" style="font-size:14px">Turn both on, so everyone can see and hear the talks!</p>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate('surprise-slides', lengthGuess(c, Math.max(2, L.length)))}
    ${settingsHTML(c, host)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="soft">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

// 📺 One screen: type everyone's names, pick the settings, play.
function localHTML() {
  const names = form.local;
  return `<h2>📺 Play on one screen</h2><p class="soft">Put this device where everyone can see it. Each person takes a turn presenting.</p>
    ${names.map((n, i) => `<div class="prow"><span class="lab2">Player ${i + 1}</span><input data-f="local.${i}" value="${esc(n)}" maxlength="16" placeholder="Name" autocomplete="off">${names.length > 2 ? `<button class="kick" data-a="localDel" data-v="${i}" aria-label="Remove">✖</button>` : ''}</div>`).join('')}
    ${names.length < MAX_PLAYERS ? '<div class="row"><button class="btn gray small" data-a="localAdd">➕ Add a player</button></div>' : ''}
    ${settingsHTML(NET.cfg, true)}
    <div class="row sticky"><button class="btn gray" data-a="close">↩️ Back</button><button class="btn go big2" data-a="localStart">▶️ Start!</button></div>`;
}
function startLocal() {
  const names = form.local.map((n) => E.clean(n, 16)).filter(Boolean);
  if (names.length < 2) { toast('Type at least 2 names.'); return; }
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(form.local)); } catch (e) { /* */ }
  const c = { ...NET.cfg, source: 'game' };
  saveCfg({ ...NET.cfg }); Object.assign(cfg, NET.cfg);
  Object.assign(NET, { mode: 'local', seat: 0, code: '', net: null, lobby: null, lost: false, skew: 0 });
  S = E.newGame({ players: names.map((name) => ({ name })), cfg: c });
  S.hostSeat = 0;
  E.start(S, Date.now(), Math.random, seenList());
  ui = null;
  pump();
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🎤 Each turn, one person gives a <b>talk</b> with a slide show they’ve <b>never seen</b>. Nobody has! Read each slide and make up what it means.</p>
  <p>📽️ Everyone sees the same slide at the same time. Online, everyone sees the presenter on 📷 camera next to the slides, so turn on your camera and mic.</p>
  <p>⏱️ The slides move on by themselves. The presenter can <b>◀️ go back</b>, <b>▶️ go on</b>, <b>⏸️ pause</b>, or change the speed any time.</p>
  <p>👏 While someone talks, cheer with 👏 😂 😮 🔥 ❤️. Everyone sees it.</p>
  <h3>🏆 Scoring (the host picks)</h3>
  <p>⭐ <b>Stars:</b> after each talk, everyone else gives it 1 to 5 stars. The most stars at the end wins.</p>
  <p>🏅 <b>Awards:</b> at the end, everyone votes for awards like 😂 Funniest, 🧐 Most convincing and 🛟 Best save.</p>
  <p>🎉 <b>Just for fun:</b> no scores, just cheering.</p>
  <h3>🧩 Slides (the host picks)</h3>
  <p>🎯 <b>Stay on topic:</b> every slide is about your title, like a real (and very silly) presentation.</p>
  <p>🤪 <b>Anything goes:</b> the slides have nothing to do with each other, and you have to make them fit. The wildest way to play!</p>
  <h3>✍️ Friends write the titles</h3>
  <p>If the host picks it, everyone first secretly writes a talk title (and a slide or two if they like) for someone else. Keep it fun, not mean!</p>
  <h3>🧑‍✈️ For the host</h3>
  <p>Pick the scoring, kids or grown-up slides, how many slides, how fast they change and how many talks each. During the game you can move the slides if the presenter is stuck, skip a talk, ➕ add time, and take out (or let back in) a player from 👥.</p>
  <p>📺 No cameras? Play on <b>one screen</b>: everyone sits around one device and takes turns.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
const IDEAS = ['Why my cat is the boss', 'How to win at hide and seek', 'The secret life of my socks', 'My plan to make every day a weekend', 'Why pizza should be a vegetable', 'How I trained a dragon to do the dishes', 'The day the dog ran for mayor', 'Why naps should be a sport'];
async function act(a, v, el) {
  const n = +v;
  switch (a) {
    case 'write': send({ t: 'write', title: form.wTitle, lines: [form.wLine1, form.wLine2] }); return;
    case 'idea': form.wTitle = IDEAS[Math.floor(Math.random() * IDEAS.length)]; stageKey = ''; render(); return;
    case 'begin': send({ t: 'begin' }); return;
    case 'nav': send({ t: 'nav', d: n }); return;
    case 'hold': send({ t: 'hold', on: n === 1 }); return;
    case 'pace': send({ t: 'pace', s: n }); return;
    case 'cheer': cheer(v); return;
    case 'rate': {
      const by = el?.dataset.by;
      if (by != null) { const cur = G()?.ratings?.[+by]; send({ t: 'rate', by: +by, s: cur === n ? null : n }); }
      else send({ t: 'rate', s: n });
      return;
    }
    case 'award': {
      const aw = el?.dataset.award; const g = G();
      if (oneScreen()) send({ t: 'award', group: true, a: aw, to: n });
      else send({ t: 'award', a: aw, to: g?.avotes?.[mySeat()]?.[aw] === n ? null : n });
      return;
    }
    case 'skip': send({ t: 'skip' }); return;
    case 'addTime': send({ t: 'addTime' }); return;
    case 'people': if (NET.mode === 'host') { uiBack = null; ui = 'people'; render(); } return;
    case 'askKick': kickSeat = n; uiBack = ui; ui = 'kick'; render(); return;
    case 'kickNo': ui = uiBack === 'people' ? 'people' : null; uiBack = null; render(); return;
    case 'kick': kick(kickSeat); ui = S ? 'people' : null; uiBack = null; render(); return;
    case 'letBack': letBack(n); render(); return;
    case 'next': send({ t: 'next' }); return;
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close':
      ui = uiBack && !['help', 'people', 'kick'].includes(uiBack) ? uiBack : null; uiBack = null;
      if (!S && !NET.lobby) ui = 'menu';
      render(); return;
    case 'host': rememberName(); hostGame(); return;
    case 'practice': rememberName(); startPractice(); return;
    case 'local': NET.cfg = { ...cfg }; NET.mode = 'offline'; uiBack = 'menu'; ui = 'local'; render(); return;
    case 'localAdd': if (form.local.length < MAX_PLAYERS) form.local.push(''); render(); setTimeout(() => document.querySelector(`[data-f="local.${form.local.length - 1}"]`)?.focus(), 30); return;
    case 'localDel': form.local.splice(n, 1); render(); return;
    case 'localStart': startLocal(); return;
    case 'localAgain': { const c = S.cfg; NET.cfg = { ...c }; S = null; NET.mode = 'offline'; startLocal(); return; }
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('watch'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'pauseAsk': case 'pauseYes': ui = null; send({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (NET.mode === 'host' && S?.pause?.failed) { S.pause = null; pump(); return; }
      send({ t: 'pause', ok: false }); return;
    case 'goNow': if (NET.mode === 'host' && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'leave':
      clearTimeout(retryTimer);
      if (NET.mode === 'local') { if (practice) { endPractice(); return; } NET.mode = 'offline'; S = null; ui = 'menu'; render(); return; }
      again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Surprise Slides', text: `Join my Surprise Slides game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'cfgScore': case 'cfgDeck': case 'cfgStyle': case 'cfgSource': case 'cfgSlides': case 'cfgPace': case 'cfgLaps': {
      if (NET.mode !== 'host' && ui !== 'local') return;
      const c = NET.cfg;
      if (a === 'cfgScore') c.score = v; else if (a === 'cfgDeck') c.deck = v; else if (a === 'cfgStyle') c.style = v; else if (a === 'cfgSource') c.source = v;
      else c[{ cfgSlides: 'slides', cfgPace: 'pace', cfgLaps: 'laps' }[a]] = n;
      saveCfg(c);
      if (ui === 'local') render(); else pump();
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v, el);
});
document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  if (f.startsWith('local.')) { form.local[+f.slice(6)] = e.target.value; return; }
  form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
document.addEventListener('keydown', (e) => {
  const g = G();
  // a keyboard (a laptop or an iPad keyboard): arrows and space move the slides for whoever is driving
  if (g?.phase === 'talk' && canDrive(g) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); act('nav', 1); return; }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); act('nav', -1); return; }
  }
  if (e.key !== 'Enter') return;
  const f = e.target.dataset?.f;
  if (f && f.startsWith('w')) { e.preventDefault(); act('write'); }
});
$('helpBtn').onclick = () => act('help');
$('peopleBtn').onclick = () => act('people');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (practice) { coach.exit(); return; }
  NET.msg = '';
  if (online() || oneScreen()) { ui = 'confirmLeave'; render(); return; }
  ui = 'menu'; render();
};
onAvatars(() => { stageKey = ''; render(); });
addEventListener('resize', () => { stageKey = ''; render(); });
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open a room after the host reloads, join a room from a link, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const toOpen = roomToOpen();
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  ui = 'menu'; render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) {
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else render();
verify().then(() => render()).catch(() => {});
window.__ss = { get S() { return S; }, set S(x) { S = x; }, NET, E, act, render, viewFor: (k) => viewFor(k), get practice() { return practice; } };
