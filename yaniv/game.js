// Yaniv screen, controls and online play. The rules and computer players live in engine.js (window.YV).
// Offline: you against 1–3 computer players. Online: 2–4 people, each on their own device; the host's
// browser runs the game and the others talk to it through Supabase (pinochle/js/rooms.js).
// Sign-in uses the same accounts as Pinochle.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
// Camera and microphone: Pinochle's peer-to-peer Media class (each person calls every other person).
import { Media } from '../pinochle/js/media.js';
// Host tools: a turn time limit and the 👥 players panel (shared by the online games).
import { HostTools, TurnClock, TURN_TIMES, TURN_DEFAULT, okTurnTime } from '../pinochle/js/hosttools.js';

import { usageGame, startScreen } from '../pinochle/js/usage.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
// ⏸️ Finish later: pause an online game, saved in Supabase, and resume it from the home page.
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, TURN_TIME_TEXT, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 👀 Watch mode: people who join only to watch (no seat, no turn, nobody's cards).
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import { Reactions } from '../pinochle/js/reactions.js';
import { Rematch } from '../pinochle/js/rematch.js';
// 🤖 Computers the host can add to empty online seats (shared: pinochle/js/botseats.js).
import { BotSeats } from '../pinochle/js/botseats.js';
// 🎓 Practice round: a fixed deal with a coach that says what to tap (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
const KEY = 'yaniv.v1', ONLINE_KEY = 'yaniv.online.v1', SETUP_KEY = 'yaniv.setup';
const DONE_KEY = 'yaniv.reported', PENDING_KEY = 'yaniv.pendingReports';
const NAME_KEY = 'yaniv.name', TOKEN_KEY = 'yaniv.token';
const $ = (id) => document.getElementById(id);
const { DEFAULTS, CHOICES } = YV;
const BOTS = [{ name: 'Bolt', av: '🤖' }, { name: 'Pixel', av: '👾' }, { name: 'Gizmo', av: '🦊' }];
const PEOPLE_AV = ['🙂', '😎', '🤠', '🥳'];
const LEVELS = ['easy', 'medium', 'hard'];
const LEVEL_TXT = { easy: '🟢 Easy', medium: '🔵 Medium', hard: '🔴 Hard' };
const MAX_PLAYERS = 4, SHOUT_MS = 1700;
const bots = new BotSeats({ max: MAX_PLAYERS, names: BOTS.map((b) => b.name), avs: BOTS.map((b) => b.av) });
const isBot = (p) => !!p.ai && !p.sub;
// How long a computer player waits before its move: slow enough to see what it did.
const SPEED_KEY = 'yaniv.speed', DELAYS = { slow: 2600, fast: 1100 };
let speed = localStorage.getItem(SPEED_KEY) === 'fast' ? 'fast' : 'slow';

let S = null;          // the game (on a joined device: the host's copy, with other hands hidden)
let sel = [];          // cards I've picked to throw
let hintMove = null;   // what the 💡 button suggested
let timer = 0;
// Screen on top of the table: 'menu' | 'offline' | 'online' | 'stats' | 'help' | 'scores'
// | 'confirmNew' | 'confirmLeave' | 'confirmYaniv' | null (just the table)
let ui = null, uiBack = 'menu';
let statsView = null;
let shownResult = '', shoutUntil = 0, lastThrowKey = '';

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const setup = Object.assign({ name: '', bots: ['medium', 'medium'], opts: { ...DEFAULTS } }, loadJSON(SETUP_KEY) || {});
setup.opts = Object.assign({ ...DEFAULTS }, setup.opts);
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', signName: '', pin: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// Online state. mode: 'offline', 'host' or 'client'.
const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, opts: { ...DEFAULTS }, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'offline';

/* ───────── 😀 quick reactions and 🔁 play again (shared: pinochle/js/reactions.js, rematch.js) ───────── */
const reacts = new Reactions({
  room: () => NET.code,
  active: () => !watching() && online() && !NET.lost,
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  nameOf: (k) => (S ? S.players[k]?.name : NET.lobby?.[k]?.name),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => { NET.net?.broadcast(m); NET.watch?.toWatchers(m); },
});
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: !!p.host, bot: p.ai && !p.sub, gone: !!p.away }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
  toHost: (m) => NET.net?.send(m),
  toAll: (m) => NET.net?.broadcast(m),
  changed: () => render(),
  start: (keep, drop) => {
    for (const k of drop) NET.net.kick(k, { t: 'error', fatal: true, error: 'The others started a new game. Ask the host for the room code to join the next one.' });
    S.players.forEach((p, k) => { if (!keep.includes(k)) p.away = true; }); // backToLobby keeps only these
    backToLobby(); startOnline();
  },
  takeOver: (code = NET.code) => {
    clearTimeout(retryTimer); retries = 99; NET.lost = false;
    return hostGame(null, { code, opts: { ...(S?.opts || NET.opts) }, turnTime: S?.turnTime ?? NET.turnTime, bots: S ? S.players.filter(isBot).map((p) => p.level) : bots.list });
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
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !(p.ai) })).filter((p) => p.seat !== NET.seat),
  clocks: [],
  ready: (st, k) => { st.players.forEach((p, i) => { p.host = i === k; }); Object.assign(st.players[k], { token: myToken, ai: false, sub: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
  left: (k) => kick(k),
});

/* ───────── host tools, so nobody gets stuck ───────── */
// The host picks a turn time limit in the lobby (2 minutes to start). When a person's turn runs out, the
// computer makes their move for them, and they play their next turn as normal. From 👥 the host can take a stuck
// player out: the computer plays their seat until they come back with the code.
NET.turnTime = okTurnTime(setup.turnTime) ? setup.turnTime : TURN_DEFAULT;
let moves = 0;        // host: counts moves, so every move restarts the clock
let turnUntil = 0;    // this device's clock time when the current turn runs out (0 = no clock)
const turnClock = new TurnClock({
  key: () => (NET.mode === 'host' && S && S.phase === 'play' && S.turnTime && !S.players[S.cur].ai ? `${S.id}|${S.cur}|${moves}` : ''),
  seconds: () => S?.turnTime || 0,
  onTimeUp: turnTimeUp,
});
function turnTimeUp() {
  if (NET.mode !== 'host' || !S || S.phase !== 'play') return;
  if (holding()) return;
  const k = S.cur, p = S.players[k];
  if (p.ai) return;
  for (let i = 0; i < 200 && S.phase === 'play' && S.cur === k; i++) {   // finish their turn
    const m = YV.chooseMove(S, k, 'medium');
    const err = m ? YV.apply(S, k, m) : 'no move';
    if (err) { console.warn('timed-out move failed', err, m); break; }
  }
  moves++;
  YVlog(`⏱️ Time’s up! The computer played for ${p.name}.`);
  pump();
}
const tools = new HostTools({
  before: $('menuBtn'),
  code: () => NET.code,
  rows: toolRows,
  kickText: () => (S ? 'The computer plays their cards from now on.' : 'They leave the room.'),
  onKick: kick,
  onAction: (id, seat) => act(id, seat),
});
function toolRows() {
  if (S) {
    return S.players.map((p, k) => [p, k]).filter(([p, k]) => k !== NET.seat && (!p.ai || p.sub)).map(([p, k]) => ({
      seat: k, name: p.name, avatar: avatarHTML(p.userId, p.av || '🙂'),
      status: p.sub ? '🤖 the computer plays for them until they come back' : p.away ? '💤 away' : S.phase === 'play' && S.cur === k ? '👉 their turn' : '🙂 here',
      canKick: !p.sub,
      actions: p.away && !p.ai ? [{ id: 'takeover', label: '🤖 Computer plays' }] : [],
    }));
  }
  return (NET.lobby || []).map((x, i) => [x, i]).filter(([x]) => !x.host).map(([x, i]) => ({ seat: i, name: x.name, avatar: avatarHTML(x.userId, '🙂'), status: 'in the room', canKick: true }));
}
// The host takes someone out: in the lobby they just leave; in a game the computer takes their seat.
function kick(k) {
  if (NET.mode !== 'host' || k === NET.seat) return;
  const bye = { t: 'error', fatal: true, error: 'The host took you out of this game. You can join again with the code.' };
  if (!S) {
    const L = NET.lobby; if (!L?.[k] || L[k].host) return;
    NET.net.kick(k, bye);
    L.splice(k, 1); shiftConns(k + 1, -1);
    if (NET.seat > k) NET.seat--;
    pump(); return;
  }
  const p = S.players[k]; if (!p || (p.ai && !p.sub)) return;
  NET.net.kick(k, bye);
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false, ai: true, sub: true, level: 'medium' });
  YVlog(`🤖 ${p.name} is out. The computer plays for them until they come back.`);
  pump();
}
function renderHostTools() {
  tools.show(NET.mode === 'host' && !!(S || NET.lobby));
  tools.refresh();
  const on = online() && S && S.phase === 'play' && turnUntil && !S.players[S.cur].ai;
  tools.clock(on ? turnUntil : 0, on ? (S.cur === mySeat() ? 'Your turn' : S.players[S.cur].name) : '');
}
function turnTimeHTML(host) {
  const label = (TURN_TIMES.find((o) => o[0] === NET.turnTime) || [, '?'])[1];
  if (!host) return settingsList([{ label: '⏱️ Time for each turn', value: label, text: TURN_TIME_TEXT }], '');
  return `<div class="opt"><span class="ol">${tip('⏱️ Time for each turn', TURN_TIME_TEXT)}</span>${TURN_TIMES.map(([v, t]) => `<button class="chip ${NET.turnTime === v ? 'on' : ''}" data-a="turnTime" data-v="${v}">${t}</button>`).join('')}</div>
    <p class="soft" style="font-size:14px">When time runs out, the computer plays that turn. 👥 lets you take out someone who’s stuck.</p>`;
}

function save() {
  try {
    if (!S || practice) return;   // 🎓 a practice round is never saved
    if (NET.mode === 'offline') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const inProgress = () => !!S && !online() && S.phase !== 'over';

// The seat this device plays.
function mySeat() {
  if (!S) return null;
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const k = S.players.findIndex((p) => !p.ai);
  return k >= 0 ? k : 0;
}
const computerPlays = (k) => !!S.players[k].ai;
const myTurn = () => S && S.phase === 'play' && S.cur === mySeat() && !computerPlays(S.cur);
// Who may start the next round: offline the person, online the host.
const canNext = () => NET.mode !== 'client';

/* ───────── 🎓 practice round ─────────
   A short round on a fixed deal: you against Bolt, 5 cards each. The coach (pinochle/js/coach.js) walks you
   through throwing one card, a set, a run, taking from the throw or the deck, and calling Yaniv. Only the move
   the coach asks for works, nothing is saved or counted, and a game in progress comes back afterwards. */
const CD = (r, s) => s * 13 + r - 1; // rank 1–13, suit 0 ♠ 1 ♥ 2 ♦ 3 ♣
const LESSON = {
  you: [CD(13, 0), CD(9, 1), CD(9, 3), CD(3, 2), CD(1, 3)],
  bolt: [CD(12, 1), CD(8, 0), CD(11, 3), CD(7, 1), CD(6, 0)],
  first: CD(2, 2),
  // the deck, top first: Bolt, you, Bolt, you, Bolt
  draws: [CD(10, 3), CD(4, 2), CD(10, 0), CD(2, 0), CD(13, 1)],
  mine: [{ cards: [CD(13, 0)], take: CD(2, 2) }, { cards: [CD(9, 1), CD(9, 3)], take: 'deck' }, { cards: [CD(2, 2), CD(3, 2), CD(4, 2)], take: 'deck' }],
  his: [{ cards: [CD(12, 1)], take: 'deck' }, { cards: [CD(8, 0)], take: 'deck' }, { cards: [CD(11, 3)], take: 'deck' }],
};
const INTRO = [
  { title: '🃏 Welcome to Yaniv!', body: '<p>The goal: have the <b>fewest points</b> in your hand.</p><p>🅰️ Ace = 1 · 2 to 10 = their number · J Q K = 10 · 🃏 Joker = 0</p><p>The little number at the bottom of each card shows its points.</p>' },
  { title: 'How a turn works', body: '<p>On your turn you do <b>two</b> things:</p><p>1️⃣ <b>Throw</b> cards from your hand.<br>2️⃣ <b>Take</b> one card: from the deck, or the card just thrown.</p><p>Let’s try it! You’re playing against Bolt 🤖.</p>' },
];
let practice = null;   // { saved: the real game to bring back, intro: page }
const coach = new window.JGCoach({ name: '🃏 Yaniv', avoid: '#hand, #bar, #mid', onExit: () => endPractice() });
function startPractice() {
  clearTimeout(timer);
  practice = { saved: practice ? practice.saved : S, intro: 0 };
  S = YV.newGame([{ name: setup.name || myName() || 'You', ai: false }, { name: 'Bolt', ai: true, level: 'easy' }], { ...DEFAULTS, hand: 5, limit: 7 });
  const used = [...LESSON.you, ...LESSON.bolt, LESSON.first, ...LESSON.draws];
  const rest = S.deck.concat(S.last, ...S.players.map((p) => p.hand)).filter((c) => !used.includes(c));
  S.players[0].hand = YV.sortHand(LESSON.you); S.players[1].hand = YV.sortHand(LESSON.bolt);
  S.players[0].av = '🙂'; S.players[1].av = BOTS[0].av;
  S.last = [LESSON.first]; S.deck = [...LESSON.draws, ...rest]; S.pile = [];
  S.cur = 0; S.turns = 0; S.moves = []; S.lastMove = null; S.log = ['Practice round: you go first.'];
  ui = null; sel = []; hintMove = null; shownResult = ''; lastThrowKey = '';
  pump();
}
function endPractice(then = 'menu') {
  if (!practice) return;
  clearTimeout(timer);
  coach.close();
  S = practice.saved; practice = null;
  sel = []; hintMove = null; ui = then;
  pump();
}
const myMovesDone = () => S.moves.filter((m) => m.seat === 0).length;
const lessonWant = () => (practice && S.phase === 'play' && S.cur === 0 ? LESSON.mine[myMovesDone()] || null : null);
const nm = (c) => `<b>${YV.name(c)}</b>`;
function practiceTip() {
  const i = practice.intro;
  if (i < INTRO.length) {
    return { ...INTRO[i], step: `${i + 1}/${INTRO.length}`, next: () => { practice.intro++; render(); }, back: i ? () => { practice.intro--; render(); } : null };
  }
  if (ui === 'confirmYaniv') return { title: '📣 Shout it!', body: '<p>Tap <b>📣 YANIV!</b> to show everyone your cards.</p>', point: '[data-a="yanivNow"]' };
  if (S.phase !== 'play') {
    const r = S.result, b = r.totals[1];
    return {
      title: '🎉 You won the round!', where: 'bottom',
      body: `<p>Bolt adds the <b>${b} points</b> left in his hand to his score. You add <b>0</b>.</p>
        <p>⚠️ Careful: if someone has the <b>same or fewer</b> points when you call Yaniv, that’s an <b>ASSAF</b>, and you get your points <b>plus 30</b>!</p>
        <p>Scores add up every round. Go over <b>200</b> and you’re out. The last player left wins.</p>`,
      buttons: [['🤖 Play the computer', () => endPractice('offline')], ['🔁 Practice again', () => startPractice()], ['☰ Menu', () => endPractice('menu')]],
    };
  }
  if (S.cur !== 0) {
    const lm = S.lastMove;
    const did = lm && lm.seat === 0 ? `<p>👍 You threw <b>${YV.total(lm.threw)}</b> points${lm.took === 'deck' ? ' and took a card from the deck' : ` and took back only <b>${YV.val(lm.took)}</b>`}. Your hand is now <b>${YV.total(S.players[0].hand)}</b>.</p>` : '';
    return { title: '🤖 Bolt’s turn', body: `${did}<p>Watch what Bolt throws. It shows in the middle of the table.</p>`, point: '#seat-top .opp, #seat-left .opp, #seat-right .opp' };
  }
  const n = myMovesDone(), want = LESSON.mine[n];
  if (!want) {
    return { title: '📣 Call YANIV!', body: `<p>Your hand is only <b>${YV.total(S.players[0].hand)} points</b>. When your hand is <b>7 or less</b>, you can shout YANIV on your turn.</p><p>Tap <b>📣 YANIV!</b></p>`, point: '#yanivBtn' };
  }
  const left = want.cards.filter((c) => !sel.includes(c));
  if (left.length) {
    const point = `#hand [data-v="${left[0]}"]`;
    if (n === 0) return { title: 'Throw your biggest card', body: `<p>Your ${nm(want.cards[0])} is worth <b>10 points</b>, the most in your hand.</p><p>Tap it.</p>`, point };
    if (n === 1) return { title: 'Throw a pair!', body: `<p>You have <b>two 9s</b>. Cards with the <b>same number</b> can be thrown <b>together</b>. That’s 18 points gone at once!</p><p>Tap ${left.length === 2 ? 'both 9s' : 'the other 9'}.</p>`, point };
    return { title: 'Throw a run!', body: `<p>You got the ${nm(CD(4, 2))}! ${nm(CD(2, 2))} ${nm(CD(3, 2))} ${nm(CD(4, 2))} are <b>in a row</b> and the <b>same suit</b>. That’s a <b>run</b>, and you can throw all of it.</p><p>Tap ${left.length === 3 ? 'all three' : 'the rest of them'}.</p>`, point };
  }
  if (want.take === 'deck') {
    const thrown = S.last;
    return n === 1
      ? { title: 'Now take from the deck', body: `<p>Bolt threw ${nm(thrown[0])}. That’s <b>10 points</b>: too many!</p><p>Tap the <b>deck</b> to take a surprise card instead.</p>`, point: '#mid .deck' }
      : { title: 'Take from the deck', body: '<p>Bolt’s card is high again. Tap the <b>deck</b>.</p>', point: '#mid .deck' };
  }
  return { title: 'Now take a card', body: `<p>The card on the table is a ${nm(want.take)}: only <b>2 points</b>!</p><p>Tap it to take it.</p>`, point: `#mid [data-a="take"][data-v="${want.take}"]` };
}
// Bolt's moves in the practice round (then whatever a computer would do).
function practiceBotMove(k) {
  const m = LESSON.his[S.moves.filter((x) => x.seat === k).length];
  return m && m.cards.every((c) => S.players[k].hand.includes(c)) ? { t: 'play', ...m } : YV.chooseMove(S, k, 'easy');
}

// In the practice round, only the move the coach asks for works (with a nudge toward it).
function practiceAllows(x) {
  if (practice.intro < INTRO.length) { toast('Tap Next ▶️ in the tip box first.'); return false; }
  const want = lessonWant();
  if (!want) return false;
  if (x.card != null && !want.cards.includes(x.card) && !sel.includes(x.card)) { toast('In practice, tap the card with the 👆.'); return false; }
  if (x.take != null && x.take !== want.take) { toast(want.take === 'deck' ? 'Tap the deck this time.' : 'Tap the low card on the table this time.'); return false; }
  if (x.take != null && (sel.length !== want.cards.length || !want.cards.every((c) => sel.includes(c)))) { toast('First tap all the cards with the 👆.'); return false; }
  return true;
}

/* ───────── running the game ───────── */
function pump() {
  clearTimeout(timer);
  if (NET.mode === 'host' && S) { checkAllBack(); S.turnEnds = holding() ? (turnClock.reset(), 0) : turnClock.update(); turnUntil = S.turnEnds; }
  if (S && S.phase === 'play' && NET.mode !== 'client' && computerPlays(S.cur) && !holding()) {
    const wait = Math.max(DELAYS[speed], shoutUntil - Date.now());
    timer = setTimeout(() => {
      if (!S || S.phase !== 'play' || !computerPlays(S.cur)) return;
      const k = S.cur, p = S.players[k];
      const err = YV.apply(S, k, practice ? practiceBotMove(k) : YV.chooseMove(S, k, p.level));
      if (err) console.warn('computer move failed', err);
      pump();
    }, wait);
  }
  save();
  broadcast();
  render();
  maybeReport();
}

// Apply one move for a seat. Returns an error message, or null when it worked.
function applyAction(seat, a) {
  if (!S) return 'No game.';
  if (a?.t === 'pause') return pauseAction(seat, !!a.ok, !!a.leave);
  if (a?.t === 'next' && NET.mode === 'host' && seat !== mySeat()) return 'The host starts the next round.';
  const err = YV.apply(S, seat, a);
  if (!err) { moves++; pump(); }
  return err;
}
/* ───────── ⏸️ finish later (online) ───────── */
// The people who must say OK: everyone in the room (not computers, and not anyone who's away).
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].ai && !S.players[k].away);
let pausedGuests = false, pauseNoSeen = 0;
function pauseAction(seat, ok, leave = false) {
  if (NET.mode !== 'host') return 'Only online games can be paused.';
  if (S.phase === 'over') return 'The game is over.';
  if (S.pause?.agreed && !S.pause.failed) return null;
  if (leave) { if (seat !== NET.seat) { kick(seat); if (S.pause?.by === seat) S.pause = null; pump(); } return null; }
  if (ok && !S.pause && !canPause()) return 'To finish later, the host needs to sign in with an account.';
  if (S.pause?.failed) S.pause = null;
  const r = pauseVote(S, seat, ok, pauseVoters());
  if (r === 'no') setTimeout(() => { if (S?.pause?.no != null) { S.pause = null; pump(); } }, 20000);
  if (r === 'agreed') savePause();
  pump();
  return null;
}
async function savePause() {
  const state = JSON.parse(JSON.stringify(S));
  delete state.pause; delete state.resumeId;
  const people = S.players.map((p) => ({ userId: p.ai && !p.sub ? null : p.userId, name: p.name }));
  try {
    await savePaused({ game: 'yaniv', label: '🃏 Yaniv', state, players: people,
      summary: `Round ${S.round}: ` + S.players.map((p) => `${p.name} ${p.score}`).join(' · ') });
    if (S.resumeId) donePaused(S.resumeId);   // it was already a resumed game: the new save takes its place
    S.pause = { ...S.pause, saved: true, guests: S.players.some((p) => !p.ai && !p.userId) };
    pump();
    setTimeout(closePaused, 1500);   // let the others see "Paused!" before the room closes
  } catch (e) {
    S.pause = { ...S.pause, agreed: false, failed: e.message };
    pump();
  }
}
// The game is saved: close the room on this device and show where to find it.
function closePaused() {
  if (!S?.pause?.saved) return;
  pausedGuests = !!S.pause.guests;
  if (NET.mode === 'host') localStorage.removeItem(ONLINE_KEY);
  clearTimeout(retryTimer);
  leaveOnline(true);
  setURL({});
  S = null; ui = 'paused'; sel = [];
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
  const st = row.state, k = st.players.findIndex((p) => p.userId === account.user.id);
  if (k < 0) { NET.msg = 'You aren’t in that game.'; render(); return; }
  st.players.forEach((p, i) => { p.host = i === k; });
  Object.assign(st.players[k], { token: myToken, ai: false, sub: false });
  st.online = { ...st.online, code, hostSeat: k };
  st.resumeId = id; st.resumed = true; // ⏱ its clock includes the paused time, so its length isn't sent
  delete st.pause;
  shownResult = st.id + ':' + st.round;
  hostGame(st);
}
// A paused game that was just resumed waits for everyone (no computer moves, no turn timer) until they're back,
// or until the host taps ▶️ Play now.
const awayPerson = (p) => (!p.ai || p.sub) && p.away;
const holding = () => backup.holding() || (NET.mode !== 'offline' && !!S?.resumeId && !S.goNow && S.players.some(awayPerson));
// When everyone is back, the game comes off the home page's ⏸️ list.
function checkAllBack() {
  if (NET.mode !== 'host' || !S?.resumeId) return;
  if (!S.players.some(awayPerson)) {
    donePaused(S.resumeId); delete S.resumeId; delete S.goNow;
    YVlog('Everyone is back! 🎉');
  }
}

function doAction(a) {
  hintMove = null;
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); return; }
  const err = applyAction(mySeat(), a);
  if (err) toast(err);
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// takeOver = { code, opts, turnTime }: the host left, so this device opens the same room again (🔁 rematch.js).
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
        if (fixed && !handoff) await new Promise((r) => setTimeout(r, 3000)); // the old page may still hold the code for a moment
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    leaveOnline(true);
    Object.assign(NET, { mode: 'host', code, peer, msg: '', lost: false });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave, onTaken: () => backup.replaced() });
    NET.watch = new WatchHost(NET.net, { view: watchView, seatFree: () => !S && !!NET.lobby && NET.lobby.length < MAX_PLAYERS, onChange: pump });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null; NET.seat = S.online.hostSeat ?? 0;
      S.players.forEach((p, k) => {
        p.cam = false; p.mic = false;
        if (k === NET.seat) Object.assign(p, { peerId: peer.id, away: false });
        else if (!p.ai || p.sub) Object.assign(p, { away: true, peerId: null });
      });
    } else {
      S = null; NET.seat = 0; NET.opts = { ...(takeOver?.opts || setup.opts) };
      if (takeOver && okTurnTime(takeOver.turnTime)) NET.turnTime = takeOver.turnTime;
      bots.set(takeOver?.bots);
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; sel = []; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    if (takeOver) { leaveOnline(); ui = 'online'; }
    NET.msg = e.message || String(e);
    if (resume && !handoff) setURL({});
  } finally { NET.busy = false; render(); }
}

function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const userId = typeof msg.userId === 'string' && /^[0-9a-f-]{36}$/i.test(msg.userId) ? msg.userId : null;
  if (!S) { // still in the lobby
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token && !x.host);
    if (i < 0) {
      if (L.length >= MAX_PLAYERS) return { error: 'This room is full (4 players).' };
      L.push(lobbySeat()); i = L.length - 1;
    }
    L[i] = lobbySeat({ name, token, userId, peerId: conn.peer });
    bots.joined(L.length);
    return { seat: i };
  }
  // the same device, or (after ⏸️ finish later) the same account on any device
  let k = S.players.findIndex((p) => token && p.token === token && !p.host);
  if (k < 0) k = S.players.findIndex((p) => userId && p.userId === userId && !p.host);
  if (k < 0) return { error: 'This game has already started. Ask the host to start a new one.' };
  const p = S.players[k];
  Object.assign(p, { name, userId, token, peerId: conn.peer, away: false, cam: false, mic: false });
  if (p.sub) { p.ai = false; p.sub = false; }
  YVlog(`${name} is back!`);
  return { seat: k };
}
function YVlog(t) { S.log.push(t); }

function hostOnMessage(seat, msg, conn) {
  if (reacts.fromPlayer(seat, msg) || again.fromPlayer(seat, msg)) return;
  if (msg.t === 'act') { const err = applyAction(seat, msg.a); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'media') {
    const x = S ? S.players[seat] : NET.lobby?.[seat];
    if (x) { x.cam = !!msg.cam; x.mic = !!msg.mic; pump(); }
  }
}

function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1); shiftConns(seat + 1, -1);
    if (NET.seat > seat) NET.seat--;
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, cam: false, mic: false });
  YVlog(`${p.name} left. The game waits for them to come back.`);
  pump();
}

function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  const cpu = bots.cfg();
  S = YV.newGame([...L.map((x) => ({ name: x.name, userId: x.userId })), ...cpu.map((b) => ({ name: b.name, ai: true, level: b.level }))], NET.opts);
  S.players.forEach((p, k) => {
    const x = L[k];
    if (!x) { Object.assign(p, { av: cpu[k - L.length].av, away: false, host: false }); return; }
    Object.assign(p, { token: x.token, peerId: x.peerId, host: x.host, away: false, cam: x.cam, mic: x.mic, av: PEOPLE_AV[k % PEOPLE_AV.length] });
  });
  S.online = { code: NET.code, hostSeat: L.findIndex((x) => x.host) };
  S.turnTime = NET.turnTime; turnClock.reset();
  NET.seat = S.online.hostSeat;
  NET.lobby = null; sel = []; hintMove = null;
  pump();
}
// Back to the lobby with the same people, for another game.
function backToLobby() {
  bots.set(S.players.filter(isBot).map((p) => p.level));
  NET.lobby = S.players.filter((p) => !isBot(p) && (!p.away || p.host)).map((p) => lobbySeat({ name: p.name, host: !!p.host, token: p.token, userId: p.userId, peerId: p.peerId, cam: !!p.cam, mic: !!p.mic }));
  // the connections' seat numbers follow the new lobby order
  for (const [c] of NET.net.conns) {
    const i = NET.lobby.findIndex((x) => x.peerId === c.peer);
    if (i >= 0) NET.net.conns.set(c, i); else NET.net.conns.delete(c);
  }
  NET.seat = NET.lobby.findIndex((x) => x.host);
  NET.opts = { ...S.opts };
  NET.turnTime = S.turnTime ?? NET.turnTime;
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each device gets: everything except other people's cards, the deck order and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.turnLeft = S.turnEnds ? Math.max(0, S.turnEnds - Date.now()) : 0;
  v.deck = Array(S.deck.length).fill(-1);
  v.players.forEach((p, k) => { if (k !== seat) p.hand = Array(p.hand.length).fill(-1); delete p.token; });
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, host, peerId, userId, cam, mic }) => ({ name, host, peerId, userId, cam, mic })); }
// 👀 What a watcher gets: the table with every hand face down (seat -1 is nobody's).
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), bots: bots.list, opts: NET.opts, turnTime: NET.turnTime, code: NET.code };
  return null;
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, bots: bots.list, opts: NET.opts, turnTime: NET.turnTime, code: NET.code })); }
  NET.watch?.send();
  backup.send();
}

/* ───────── online: joining someone's game ───────── */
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
    ui = null; sel = [];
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
    case 'state': {
      const wasMine = myTurn();
      NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      if (ui === 'menu' || ui === 'online') ui = null;
      S = msg.S;
      if (S.pause?.saved) { render(); setTimeout(closePaused, 1200); break; }
      turnUntil = S.turnLeft ? Date.now() + S.turnLeft : 0;
      sel = sel.filter((c) => S.players[NET.seat]?.hand.includes(c));
      if (!myTurn()) hintMove = null;
      render();
      if (!wasMine && myTurn()) ding();
      maybeReport();
      break;
    }
    case 'lobby': if (ui === 'menu' || ui === 'online') ui = null; NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; bots.set(msg.bots); NET.opts = msg.opts || { ...DEFAULTS }; NET.turnTime = msg.turnTime ?? 0; S = null; render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'online'; render(); }
      break;
  }
}

// Stop being online. quiet = we're about to connect again, so leave the screen alone.
function leaveOnline(quiet) {
  clearTimeout(timer);
  if (NET.media) {
    mediaWant = quiet && (NET.media.cam || NET.media.mic) ? { cam: NET.media.cam, mic: NET.media.mic } : null;
    NET.media.stopAll(); NET.media = null;
  }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, lost: false, watch: null, watching: quiet ? NET.watching : false });
  turnUntil = 0; turnClock.reset();
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; releasePaused(S.resumeId, st); }
  }
  setURL({});
  const saved = loadJSON(KEY);
  S = saved && saved.v === 1 && saved.phase !== 'over' ? saved : null;
  sel = []; hintMove = null;
  ui = 'menu';
  pump();
}
/* ───────── online: camera and microphone ───────── */
let mediaWant = null; // camera/mic that were on before a reconnect, to turn back on
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
  if (mediaWant) { const w = mediaWant; mediaWant = null; NET.media.set(w).then(reportMedia, () => reportMedia()); }
}
// The people (not computers) at the table, with the PeerJS id to call them on.
function mediaPeople() {
  if (S) return S.players.map((p, k) => ({ k, peerId: !p.away && !p.ai ? p.peerId : null, cam: p.cam, mic: p.mic }));
  return (NET.lobby || []).map((x, k) => ({ k, peerId: x.peerId, cam: x.cam, mic: x.mic }));
}
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (NET.mode === 'host') { const x = S ? S.players[NET.seat] : NET.lobby?.[NET.seat]; if (x) { x.cam = cam; x.mic = mic; } pump(); }
  render();
}
// Taps are done one after another, so tapping 🎤 and 📷 quickly can't undo each other.
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
// Puts each person's camera picture where their avatar is (any element with data-vid="<seat>"),
// and plays everyone's sound through hidden <audio> elements.
const vids = new Map(); // seat -> <video>
function renderMedia() {
  const m = NET.media, people = online() && m ? mediaPeople() : [];
  if (m) m.setTargets([...people.map((x) => x.peerId).filter(Boolean), ...watchPeers()]);
  const me = S ? mySeat() : NET.seat;
  for (const x of people) {
    const mine = x.k === me;
    const stream = mine ? (m.cam ? m.local : null) : (x.cam && x.peerId ? m.remote.get(x.peerId) : null);
    const spot = stream && stream.getVideoTracks().length ? document.querySelector(`[data-vid="${x.k}"]`) : null;
    let v = vids.get(x.k);
    if (!spot) { if (v) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(x.k); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.k, v); }
    v.classList.toggle('mirror', mine);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) { v.parentElement?.classList.remove('has-video'); spot.append(v); spot.classList.add('has-video'); }
    v.play().catch(() => {});
  }
  for (const [k, v] of vids) if (!people.some((x) => x.k === k)) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(k); }
  // sound
  const box = $('audio');
  const want = new Map(m ? [...m.remote].filter(([id, st]) => st.getAudioTracks().length && people.some((x) => x.peerId === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  // header buttons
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
function shareLink() {
  const u = new URL(location.href); u.search = '';
  u.searchParams.set('join', NET.code);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  return u.toString();
}

/* ───────── sounds and shouts ───────── */
let actx = null;
function beep(freq, len, when = 0) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + len + 0.05);
  } catch (e) { /* no sound */ }
}
// iPads only play sound after a tap, so wake the sound up on every tap.
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* */ } });
function ding() { beep(880, 0.15); beep(1320, 0.2, 0.12); }
function say(t) {
  try { const u = new SpeechSynthesisUtterance(t); u.rate = 1.05; u.pitch = 1.2; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* */ }
}
// A round just ended: shout "Yaniv!" (and "Assaf!"), then show the scores.
function checkShout() {
  if (!S || !S.result || (S.phase !== 'roundEnd' && S.phase !== 'over')) return;
  const key = S.id + ':' + S.round;
  if (key === shownResult) return;
  shownResult = key;
  const r = S.result, el = $('shout');
  el.innerHTML = `<div>YANIV!</div>`;
  el.classList.add('show');
  say('Yaniv!');
  beep(660, 0.15); beep(990, 0.25, 0.12);
  shoutUntil = Date.now() + (r.assaf != null ? SHOUT_MS * 2 : SHOUT_MS);
  if (r.assaf != null) {
    setTimeout(() => { el.innerHTML = `<div class="assaf">ASSAF!</div>`; say('Assaf!'); beep(300, 0.3); }, SHOUT_MS);
  }
  setTimeout(() => { el.classList.remove('show'); el.innerHTML = ''; render(); }, shoutUntil - Date.now());
}

/* ───────── stats ───────── */
let lastReport = '';
function places() {
  // Winner first, then everyone else by score (lower is better).
  const order = S.players.map((p, k) => k).sort((a, b) => (a === S.winner ? -1 : b === S.winner ? 1 : S.players[a].score - S.players[b].score));
  const place = [];
  order.forEach((k, i) => { place[k] = i > 0 && k !== S.winner && order[i - 1] !== S.winner && S.players[order[i - 1]].score === S.players[k].score ? place[order[i - 1]] : i + 1; });
  return place;
}
function maybeReport() {
  if (!S || practice || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null) return;
  if (NET.mode === 'offline' && !S.players[me].userId) { S.players[me].userId = account.user.id; save(); }
  if (S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const pl = places();
  const g = {
    id: S.id, mode: online() ? 'online' : 'offline', rounds: S.round, startedAt: S.startedAt, opts: S.opts,
    players: S.players.map((p, k) => ({
      userId: p.userId || null, name: p.name, isBot: !!p.ai && !p.sub, level: p.ai ? p.level : null, score: p.score, place: pl[k],
      roundsWon: p.stats.rounds, yanivs: p.stats.yanivs, assafs: p.stats.assafs, assafed: p.stats.assafed, halved: p.stats.halved,
    })),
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
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Stats aren’t switched on yet. (One-time setup: run yaniv/supabase/yaniv.sql in the Supabase project.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the stats server. Check your internet.';
  return m;
}
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('yaniv_report_game', { g }); lastReport = 'sent'; } catch (e) {
    const msg = statsError(e);
    if (!/only report games|Bad game|Need 2|Unknown player|Nobody/i.test(msg)) {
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
    try { await rpc('yaniv_report_game', { g }); } catch (e) { if (!/only report games|Bad game|Unknown player/i.test(e?.message || '')) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="soft" style="font-size:14px">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  const me = mySeat();
  if (me == null || S.players[me].userId !== account.user.id) return '';
  return { sending: '<p class="soft" style="font-size:14px">📊 Saving to your stats…</p>', sent: '<p class="soft" style="font-size:14px">📊 Saved to your stats!</p>', later: '<p class="soft" style="font-size:14px">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('yaniv_stats', { p: userId }) : null, rpc('yaniv_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: statsError(e) }; }
  if (ui === 'stats') render();
}
const pct = (x) => (x == null ? '—' : `${x}%`);
const placeTxt = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
function statsHTML() {
  const v = statsView || {};
  let h = '<h2>📊 Stats</h2>';
  const back = '<div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>';
  if (v.loading) return h + '<p class="soft">Loading…</p>' + back;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p>` + back;
  const d = v.d;
  if (d) {
    const s = d.summary, mine = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${mine ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="soft">No finished games yet. A game counts when it ends and someone wins.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.games}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.avgPlace ?? '—'}</b><span>🎖️ average place</span></div>
        <div class="stat"><b>${s.roundsWon}</b><span>⭐ rounds won</span></div>
        <div class="stat"><b>${s.yanivs}</b><span>📣 Yanivs called</span></div>
        <div class="stat"><b>${s.assafs}</b><span>💥 Assafs (caught someone)</span></div>
        <div class="stat"><b>${s.assafed}</b><span>😬 got caught</span></div>
        <div class="stat"><b>${s.halved}</b><span>✂️ scores cut in half</span></div>
        <div class="stat"><b>${s.peopleWins} / ${s.peopleGames}</b><span>👥 wins with real people</span></div>
      </div>`;
      if (d.timeline.length > 1) {
        let w = 0;
        const pts = d.timeline.map((t, i) => { w += t.w; return Math.round((100 * w) / (i + 1)); });
        h += '<h4>Win % over time</h4><div style="display:flex;align-items:flex-end;gap:2px;height:70px;background:rgba(255,255,255,.05);border-radius:10px;padding:4px">'
          + pts.map((p, i) => `<span style="flex:1;border-radius:3px 3px 0 0;height:${Math.max(4, p)}%;background:${d.timeline[i].w ? '#40c057' : '#fa5252'}"></span>`).join('') + '</div>';
      }
      if (d.opponents.length) {
        h += '<h4>Against each person</h4><table class="stable"><tr><th>Player</th><th>Games</th><th>You finished ahead</th><th>Behind</th></tr>'
          + d.opponents.map((o) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(o.user_id)}">${esc(o.name)}</button></td><td>${o.games}</td><td>${o.ahead}</td><td>${o.behind}</td></tr>`).join('') + '</table>';
      }
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Table</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.mode === 'online' ? '🌐' : '📴'}</td><td>${placeTxt(r.place)}</td><td>${r.score}</td><td class="tbl">${r.table.map((p) => `${p.bot ? '🤖' : '🙂'} ${esc(p.name)}`).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="soft">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>Everyone</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>Win %</th><th>Yanivs</th></tr>'
    + (v.lb.map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.games}</td><td>${pct(p.winPct)}</td><td>${p.yanivs}</td></tr>`).join('') || '<tr><td colspan="4" class="soft">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}<button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div>`;
  return h;
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function cardHTML(c, cls = '', attrs = '') {
  if (c < 0) return `<div class="back ${cls}"></div>`;
  if (YV.isJoker(c)) return `<div class="card joker ${cls}" ${attrs}><div class="tl">J<small>★</small></div><div class="pip">🃏</div><div class="pts">0</div></div>`;
  const r = YV.RANKS[YV.rank(c)], s = YV.SUITS[YV.suit(c)];
  return `<div class="card ${YV.red(c) ? 'red' : ''} ${cls}" ${attrs}><div class="tl">${r}<small>${s}</small></div><div class="pip">${s}</div><div class="pts">${YV.val(c)}</div></div>`;
}
const pAv = (p, k) => avatarHTML(p.ai && !p.sub ? null : p.userId, p.av || (p.ai ? '🤖' : PEOPLE_AV[k % PEOPLE_AV.length]));
const selValid = () => sel.length > 0 && !!YV.classify(sel);

// Where the other players sit, going clockwise from me: left, top, right.
function seatsAround() {
  const me = mySeat() ?? 0, n = S.players.length, others = [];
  for (let i = 1; i < n; i++) others.push((me + i) % n);
  const spots = others.length === 1 ? ['top'] : others.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
  return others.map((k, i) => [k, spots[i]]);
}
// A player's latest move this round, as little cards: what they threw and what they took.
const movesOf = (k) => (S.moves || []).filter((m) => m.seat === k);
function tookHTML(m, who) {
  const me = mySeat();
  if (m.took === 'deck') return `<span class="tk">took from the deck 🂠</span>`;
  const mineCard = m.from === me && m.seat !== me;
  return `<span class="tk ${mineCard ? 'yours' : ''}">took ${mineCard ? '<b>YOUR</b> ' : m.from == null ? 'the first card ' : ''}${cardHTML(m.took, 'mini')}${mineCard ? ' 👀' : ''}</span>`;
}
function moveHTML(m) {
  return `<div class="mv mvthrew"><span class="tk">threw</span><span class="minis">${m.threw.map((c) => cardHTML(c, 'mini')).join('')}</span></div>
    <div class="mv">${tookHTML(m)}</div>`;
}
// Every move this round, newest first.
function movesHTML() {
  const me = mySeat(), list = (S.moves || []).slice().reverse();
  const rows = list.map((m) => {
    const p = S.players[m.seat];
    return `<div class="mvrow ${m.from === me && m.took !== 'deck' && m.seat !== me ? 'yours' : ''}"><span class="who">${pAv(p, m.seat)} ${m.seat === me ? 'You' : esc(p.name)}</span>
      <span class="tk">threw</span><span class="minis">${m.threw.map((c) => cardHTML(c, 'mini')).join('')}</span>${tookHTML(m)}</div>`;
  }).join('');
  return `<h2>📜 Moves this round</h2><p class="soft">Newest at the top.</p>
    <div class="mvlist">${rows || '<p class="soft">Nobody has played yet this round.</p>'}</div>
    <div class="row"><button class="btn go" data-a="close">👍 OK</button></div>`;
}

function sizeCards() {
  if (!S) return;
  const n = Math.max(5, S.players[mySeat() ?? 0].hand.length), gap = innerWidth <= 900 ? 4 : 8, w = $('table').clientWidth - 24;
  const cw = Math.max(38, Math.min(innerWidth <= 900 ? 62 : 104, Math.floor((w - gap * (n - 1)) / n), Math.floor(innerHeight * 0.135)));
  document.documentElement.style.setProperty('--cw', cw + 'px');
}
// On a short window (a computer browser that's wide but not tall) the deck and the last throw can need more
// height than the middle of the table has, and then they spill over the other player's box and the
// "Your turn" line. Shrink the cards a little at a time until they fit. (Phones scroll instead, so not there.)
function fitCards() {
  if (!S || innerWidth <= 900) return;
  const mid = $('mid'), root = document.documentElement.style;
  const need = () => Math.max(0, ...[...mid.querySelectorAll('.pilebox')].map((e) => e.offsetHeight)) + 8;
  let cw = parseFloat(root.getPropertyValue('--cw')) || 0;
  for (let i = 0; i < 30 && cw > 38 && need() > mid.clientHeight; i++) root.setProperty('--cw', (cw -= 3) + 'px');
}

function render() {
  renderMain(); renderMedia(); renderHostTools();
  if (practice) coach.show(practiceTip()); else coach.close();
  if (!watching() && !practice) usageGame(S?.id, NET.mode === 'client' ? 'join' : 'start', NET.mode === 'offline' ? 'solo' : 'online'); // the usageGame call counts this game once for the 📈 Usage page
  // ⏱ the host sends how long the online game took, so the waiting room's time guess learns
  if (NET.mode === 'host' && S?.phase === 'over') logGameLength('yaniv', S.id, lengthGuess(S.opts, S.players.length, S.turnTime), S.startedAt, { skip: !!S.resumed });
}
function renderMain() {
  renderHeader();
  if (!S) {
    for (const id of ['seat-left', 'seat-top', 'seat-right', 'mid', 'msg', 'hand', 'bar']) $(id).innerHTML = '';
    if (!ui && !NET.lobby && !online()) ui = 'menu';
    renderModal(); return;
  }
  sizeCards();
  checkShout();
  const me = mySeat(), playing = S.phase === 'play';
  // 👀 a watcher sees the table from player 1's side, with player 1's cards face down too
  const W = watching(), P = S.players[W ? 0 : me];
  const throwKey = S.round + ':' + (S.lastMove?.n || 0);
  const isNew = throwKey !== lastThrowKey, isNewMove = isNew && !!S.lastMove; lastThrowKey = throwKey;
  wantAvatars(S.players.map((p) => p.userId));
  // other players
  for (const spot of ['left', 'top', 'right']) $('seat-' + spot).innerHTML = '';
  for (const [k, spot] of seatsAround()) {
    const p = S.players[k];
    const backs = p.out ? '' : p.hand.map(() => '<div class="back"></div>').join('');
    const last = playing ? movesOf(k).pop() : null;
    const just = !!last && !!S.lastMove && S.lastMove.n === last.n && S.lastMove.seat === k;
    $('seat-' + spot).innerHTML = `<div class="opp ${playing && S.cur === k ? 'cur' : ''} ${p.out ? 'out' : ''} ${just && isNewMove ? 'just' : ''}">
      <div class="av" data-vid="${k}">${p.out ? '👋' : pAv(p, k)}</div>
      <div class="nm">${esc(p.name)} ${p.ai && !p.sub ? `<span class="lv">${LEVEL_TXT[p.level].split(' ')[1]}</span>` : ''}${p.away ? ' <span class="away">away</span>' : ''}${online() ? mediaTags(p) : ''}</div>
      <div class="sc">${p.out ? 'out' : `${p.score} pts`}</div>
      <div class="backs">${backs}</div>
      <div class="did">${last ? moveHTML(last) : ''}</div></div>`;
  }
  // deck and the last throw
  const mine = myTurn(), takes = YV.takeOptions(S), ready = mine && selValid();
  const hintTake = hintMove && hintMove.t === 'play' ? hintMove.take : null;
  const lm = S.lastMove;
  const throwLab = lm ? `${lm.seat === me ? 'You' : esc(S.players[lm.seat].name)} threw:` : 'First card:';
  const L = S.last;
  $('mid').innerHTML = `
    <div class="pilebox"><div class="lab">Deck</div>
      <div class="deck ${ready ? 'glow' : ''} ${hintTake === 'deck' ? 'hintTake' : ''}" data-a="take" data-v="deck"><span>${S.deck.length}</span></div></div>
    <div class="pilebox"><div class="lab">${throwLab}</div>
      <div class="throw ${isNew ? 'new' : ''}">${L.map((c, i) => {
        const end = takes.includes(c) && (i === 0 || i === L.length - 1);
        return cardHTML(c, `${ready && end ? 'glow' : ''} ${hintTake === c ? 'hintTake' : ''}`, end ? `data-a="take" data-v="${c}"` : '');
      }).join('')}</div>
      <div class="lab took">${lm ? `${lm.seat === me ? 'You' : esc(S.players[lm.seat].name)} ${tookHTML(lm)}` : '&nbsp;'}</div>
      ${mine && L.length > 1 ? '<div class="lab" style="font-size:13px">You can take the first or last card</div>' : ''}</div>`;
  // my hand
  const hintCards = hintMove && hintMove.t === 'play' ? hintMove.cards : [];
  $('hand').innerHTML = W ? (P.out ? `<p style="font-size:22px;font-weight:800">👋 ${esc(P.name)} is out.</p>` : P.hand.map(() => '<div class="back"></div>').join(''))
    : P.out ? '<p style="font-size:22px;font-weight:800">👋 You’re out this game. Watch the others finish!</p>'
    : P.hand.map((c) => cardHTML(c, `${sel.includes(c) ? 'sel' : ''} ${hintCards.includes(c) && !sel.includes(c) ? 'hint' : ''}`, `data-a="card" data-v="${c}"`)).join('');
  // message
  let msg = '';
  if (!playing) msg = S.phase === 'over' ? `🏆 ${esc(S.players[S.winner].name)} wins!` : 'Round over!';
  else if (mine) {
    const canY = YV.canYaniv(S, me);
    if (hintMove && hintMove.t === 'yaniv') msg = '💡 Call Yaniv now!';
    else if (hintMove && hintMove.t === 'play' && sel.length && sel.every((c) => hintMove.cards.includes(c)) && sel.length === hintMove.cards.length)
      msg = `💡 Throw ${sel.length > 1 ? 'these cards' : 'this card'}, then tap ${hintMove.take === 'deck' ? 'the deck' : 'the card with the blue dashes'}.`;
    else if (!sel.length) msg = canY ? '⭐ Your turn! Call YANIV, or tap cards to throw.' : '👉 Your turn! Tap the cards you want to throw.';
    else if (!selValid()) msg = sel.length === 2 ? '🤔 Two cards must be the same number.' : '🤔 Those don’t go together.';
    else msg = '👍 Now tap the deck, or a glowing card to take it.';
  } else {
    const p = S.players[S.cur];
    if (p.away && !p.ai) msg = `💤 ${esc(p.name)} left. Waiting for them to come back…`;
    else msg = `⏳ ${esc(p.name)} is ${p.ai ? 'thinking' : 'playing'}…`;
  }
  $('msg').innerHTML = msg;
  // buttons
  const t = YV.total(P.hand), low = t <= S.opts.limit;
  const awayCur = playing && NET.mode === 'host' && S.players[S.cur].away && !S.players[S.cur].ai;
  $('bar').innerHTML = W ? `
    <div class="mebox ${playing && S.cur === 0 ? 'cur' : ''}"><span class="meav" data-vid="0">${pAv(P, 0)}</span><span>${esc(P.name)}${P.away ? ' <span class="away">away</span>' : ''}${online() ? mediaTags(P) : ''}</span><span class="sc">${P.score} pts</span></div>
    <div class="total"><small>👀</small>Watching</div>`
    : P.out ? '' : `
    <div class="mebox ${playing && S.cur === me ? 'cur' : ''}"><span class="meav" data-vid="${me}">${pAv(P, me)}</span><span>${esc(P.name)}${online() ? mediaTags(P) : ''}</span><span class="sc">${P.score} pts</span></div>
    <div class="total ${low ? 'low' : ''}"><small>MY HAND</small>${t} pts</div>
    ${sel.length ? `<button class="btn gray small" data-a="clearSel">↩️ Undo</button>` : ''}
    <button class="btn" data-a="hint" ${mine ? '' : 'disabled'}>💡 Hint</button>
    <button class="btn ${mine && YV.canYaniv(S, me) ? 'ready' : ''}" id="yanivBtn" data-a="yaniv" ${mine ? '' : 'disabled'}>📣 YANIV!</button>
    ${awayCur ? `<button class="btn gray small" data-a="takeover" data-v="${S.cur}">🤖 Computer plays for ${esc(S.players[S.cur].name)}</button>` : ''}`;
  fitCards();
  renderModal();
}

function renderHeader() {
  let st = '';
  if (S) {
    const alive = YV.alive(S).length;
    st = `Round ${S.round}<span class="long"> · Yaniv at ${S.opts.limit} or less · Out over ${S.opts.out}</span>${alive < S.players.length ? ` · ${alive} left` : ''}`;
  } else if (NET.lobby) st = 'Waiting for players…';
  $('status').innerHTML = st;
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  $('scoreBtn').style.display = S ? '' : 'none';
  $('movesBtn').style.display = S ? '' : 'none';
  $('speedBtn').style.display = online() ? 'none' : '';
  $('speedBtn').textContent = speed === 'slow' ? '🐢' : '🐇';
  $('speedBtn').setAttribute('aria-label', speed === 'slow' ? 'Computers play slowly. Tap to speed up.' : 'Computers play fast. Tap to slow down.');
}

// The pop-up on top of the table, if any.
function renderModal() {
  let h = '', wide = false;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, mySeat(), (k) => S.players[k]?.name || '', esc, { leave: 'bot', host: NET.mode === 'host' });
  else if (S && holding()) h = waitHTML(S.players.filter((p) => (!p.ai || p.sub)).map((p) => ({ name: p.name, back: !p.away })), NET.code, NET.mode === 'host', esc);
  else if (NET.lost && online()) {
    h = again.lostHTML(esc) || backup.lostHTML() || `<h2>📡 Lost the connection</h2><p>Trying to get back into room <b>${esc(NET.code)}</b>…</p>
      <div class="row"><button class="btn go" data-a="reconnect">🔄 Try now</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
  } else if (ui === 'menu') h = menuHTML();
  else if (ui === 'offline') h = offlineHTML();
  else if (ui === 'online') h = onlineHTML();
  else if (ui === 'stats') { h = statsHTML(); wide = true; }
  else if (ui === 'help') { h = helpHTML(); wide = true; }
  else if (ui === 'scores') { h = scoresHTML(); wide = true; }
  else if (ui === 'moves' && S) { h = movesHTML(); wide = true; }
  else if (ui === 'confirmNew') h = `<h2>Start a new game?</h2><p>Your game in progress will be lost.</p><div class="row"><button class="btn gray" data-a="go" data-v="offline">↩️ No</button><button class="btn go" data-a="startNow">✅ Yes, new game</button></div>`;
  else if (ui === 'confirmLeave') h = `${gameNameTag('🃏 Yaniv')}<h2>Leave the online game?</h2><p>${NET.mode === 'host' ? (again.hostLeaveNote() || backup.note()) || 'You are the host: the game ends for everyone.' : 'You can come back with the same room code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn go" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmYaniv') h = `<h2>📣 Call Yaniv?</h2><p>Your hand is <b>${YV.total(S.players[mySeat()].hand)}</b> points. If someone has the same or less, it’s an <b>Assaf</b> and you get +${S.opts.assaf}!</p><div class="row"><button class="btn gray" data-a="close">↩️ Not yet</button><button class="btn go" data-a="yanivNow">📣 YANIV!</button></div>`;
  else if (NET.lobby && !S) h = lobbyHTML();
  else if (S && (S.phase === 'roundEnd' || S.phase === 'over') && Date.now() >= shoutUntil) { h = resultHTML(); wide = true; }
  const ov = $('overlay');
  ov.classList.toggle('show', !!h);
  const m = $('modal');
  m.classList.toggle('wide', wide);
  if (m.dataset.html !== h) {
    // keep typing focus if the same input is still there
    const f = document.activeElement?.dataset?.f, pos = document.activeElement?.selectionStart;
    m.innerHTML = h; m.dataset.html = h;
    if (f) { const el = m.querySelector(`[data-f="${f}"]`); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* */ } } }
  }
}

function resultHTML() {
  const r = S.result, me = mySeat(), ps = S.players;
  let banner = r.assaf == null
    ? `🎉 ${r.caller === me ? 'You' : esc(ps[r.caller].name)} called Yaniv with ${r.totals[r.caller]}!`
    : `💥 Assaf! ${r.assaf === me ? 'You' : esc(ps[r.assaf].name)} had ${r.totals[r.assaf]}, ${r.caller === me ? 'you' : esc(ps[r.caller].name)} had ${r.totals[r.caller]}.`;
  if (S.phase === 'over') banner = `🏆 ${S.winner === me ? 'You win' : esc(ps[S.winner].name) + ' wins'} the game!`;
  const rows = ps.map((p, k) => {
    if (r.totals[k] == null) return `<tr class="outrow"><td>👋 ${esc(p.name)}</td><td colspan="4" class="soft">out</td></tr>`;
    const tags = [];
    if (k === r.caller) tags.push('<span class="tag y">📣 Yaniv</span>');
    if (k === r.assaf) tags.push('<span class="tag a">💥 Assaf</span>');
    if (k === r.winner) tags.push('<span class="tag">⭐ won round</span>');
    if (r.halved.includes(k)) tags.push(`<span class="tag h">✂️ ${r.after[k] * 2} → ${r.after[k]}</span>`);
    if (r.newlyOut.includes(k)) tags.push('<span class="tag">👋 out</span>');
    const extra = k === r.caller && r.assaf != null ? ` <small class="soft">(${r.totals[k]} + ${S.opts.assaf})</small>` : '';
    return `<tr class="${k === r.winner ? 'win' : ''}"><td>${pAv(p, k)} ${esc(p.name)}${k === me ? ' <span class="you">you</span>' : ''}<br>${tags.join('')}</td>
      <td><div class="cards">${r.hands[k].map((c) => cardHTML(c, 'mini')).join('')}</div></td>
      <td>+${r.add[k]}${extra}</td><td><b style="font-size:22px">${r.after[k]}</b></td></tr>`;
  }).join('');
  let btns;
  if (S.phase === 'over') {
    btns = NET.mode === 'client' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>'
      : NET.mode === 'host' ? again.html(esc) + '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
        : '<div class="row"><button class="btn gray" data-a="go" data-v="menu">☰ Menu</button><button class="btn go" data-a="again">🔁 Play again</button></div>';
    if (!watching()) btns = friendButton(S.players) + btns;   // 👥 ask the other players to be friends
  } else if (practice) btns = '';   // 🎓 the coach has the buttons
  else btns = canNext() ? '<div class="row"><button class="btn go" data-a="next">▶️ Next round</button></div>' : '<p class="soft">⏳ Waiting for the host to start the next round…</p>';
  return `<div class="banner">${banner}</div>
    <table class="res"><tr><th>Player</th><th>Cards</th><th>Added</th><th>Score</th></tr>${rows}</table>
    <p class="soft" style="font-size:15px">Out when you go over ${S.opts.out}.${S.opts.halve ? ' Land exactly on 50, 100, 150… to cut your score in half!' : ''}</p>
    ${S.phase === 'over' ? reportNote() : ''}${btns}`;
}

function scoresHTML() {
  const ps = S.players;
  const head = `<tr><th>Round</th>${ps.map((p, k) => `<th>${pAv(p, k)} ${esc(p.name)}</th>`).join('')}</tr>`;
  const rows = S.history.map((h) => `<tr><td>${h.round}</td>${ps.map((p, k) => `<td>${h.after[k]}${k === h.caller ? ' 📣' : ''}${k === h.assaf ? ' 💥' : ''}</td>`).join('')}</tr>`).join('');
  return `<h2>📋 Scores</h2><table class="res">${head}${rows || `<tr><td colspan="${ps.length + 1}" class="soft">No rounds finished yet.</td></tr>`}
    <tr><td><b>Now</b></td>${ps.map((p) => `<td><b>${p.out ? '👋 out' : p.score}</b></td>`).join('')}</tr></table>
    <p class="soft">📣 called Yaniv · 💥 Assaf · Out when you go over ${S.opts.out}.</p>
    <div class="row"><button class="btn go" data-a="close">👍 OK</button></div>`;
}

function menuHTML() {
  const bots = S ? S.players.filter((p) => p.ai).length : 0;
  return `<div class="setup menu"><h2 class="title">🃏 Yaniv</h2><p class="soft">Get your hand as low as you can, then shout YANIV!</p>
    ${accountHTML()}
    ${inProgress() ? `<button class="big go" data-a="continue">▶️ Continue your game<small>vs ${bots} computer${bots > 1 ? 's' : ''} · round ${S.round}</small></button>` : ''}
    <div class="menugrid">
      <button class="big" data-a="go" data-v="offline">🤖 Play the computer<small>Up to 3 computer players</small></button>
      <button class="big" data-a="go" data-v="online">🌐 Play online<small>Everyone on their own device</small></button>
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Your record and everyone’s' : 'Everyone’s record'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With pictures</small></button>
      <button class="big learn" data-a="practice" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>A practice round that shows you what to do</small></button>
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div></div>`;
}

const fmt = {
  limit: (v) => `${v}`, assaf: (v) => (v ? `+${v}` : 'none'), hand: (v) => `${v}`, jokers: (v) => (v ? `${v} 🃏` : 'none'), out: (v) => `${v}`,
};
const OPT_LABELS = { limit: '📣 Call Yaniv at', assaf: '💥 Assaf penalty', hand: '🂠 Cards each', jokers: '🃏 Jokers', out: '👋 Out over' };
// What each rule means, for the pop-up when someone taps it (in the waiting room and when setting up).
const OPT_HELP = {
  limit: 'You can shout YANIV on your turn once the cards in your hand add up to this many points or fewer. A smaller number makes it harder to call.',
  assaf: 'If you call Yaniv but someone has the same or fewer points than you, that’s an ASSAF. You get your points plus this many extra. “none” means no extra points.',
  hand: 'How many cards everyone gets at the start of each round. More cards means more points to get rid of.',
  jokers: 'How many Jokers are in the deck. A Joker is worth 0 points and can fill a gap in a run, so it’s the best card to have.',
  out: 'Your score keeps adding up each round. Go over this number and you’re out of the game. The last player left wins.',
  halve: 'When this is On, if your score lands exactly on 50, 100, 150 or 200, it gets cut in half. When it’s Off, nothing special happens.',
};
function rulesHTML(opts, editable, action) {
  if (!editable) {
    return settingsList([...Object.keys(OPT_LABELS).map((k) => ({ label: OPT_LABELS[k], value: fmt[k](opts[k]), text: OPT_HELP[k] })),
      { label: '✂️ Land on 50s = half', value: opts.halve ? 'On' : 'Off', text: OPT_HELP.halve }], '📏 Rules');
  }
  return `<h4>📏 Rules</h4>` + Object.keys(OPT_LABELS).map((k) => `<div class="opt"><span class="ol">${tip(OPT_LABELS[k], OPT_HELP[k])}</span>
    ${CHOICES[k].map((v) => `<button class="chip ${opts[k] === v ? 'on' : ''}" data-a="${action}" data-v="${k}:${v}">${fmt[k](v)}</button>`).join('')}</div>`).join('')
    + `<div class="opt"><span class="ol">${tip('✂️ Land on 50s = half', OPT_HELP.halve)}</span>
      <button class="chip ${opts.halve ? 'on' : ''}" data-a="${action}" data-v="halve:1">On</button><button class="chip ${!opts.halve ? 'on' : ''}" data-a="${action}" data-v="halve:0">Off</button></div>`;
}
function offlineHTML() {
  const bots = setup.bots.map((lv, i) => `<div class="botc"><div class="av">${BOTS[i].av}</div><b>${BOTS[i].name}</b>
    <button class="lvl ${lv}" data-a="botLevel" data-v="${i}">${LEVEL_TXT[lv]}</button></div>`).join('');
  return `<div class="setup"><h2>🤖 Play the computer</h2>
    <div class="prow"><span class="lab2">Your name</span><input data-f="soloName" value="${esc(setup.name || myName())}" maxlength="14" placeholder="Name"></div>
    <div class="step"><span>Computers</span><button data-a="bots" data-v="-1" aria-label="Fewer">−</button><span class="v">${setup.bots.length}</span><button data-a="bots" data-v="1" aria-label="More">+</button></div>
    <div class="bots">${bots}</div>
    <p class="soft" style="font-size:14px">Tap a level to change it.</p>
    ${rulesHTML(setup.opts, true, 'soloOpt')}
    ${account.user ? `<p class="soft" style="font-size:15px">📊 This game will count in ${esc(account.user.name)}’s stats.</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button>
      <button class="btn go" data-a="start">▶️ ${inProgress() ? 'Start a new game' : 'Start!'}</button></div></div>`;
}
function onlineHTML() {
  return `<div class="setup"><h2>🌐 Play online</h2>
    <p>2 to 4 people, each on their own device. The host can add computers to empty seats.</p>
    ${account.user ? `<div class="acct">${avatarHTML(account.user.id, '🙂')} Playing as <b>${esc(account.user.name)}</b> · 📊 games count in your stats</div>`
      : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="go" data-v="menu">↩️ Back</button></div></div>`;
}
function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Signed in as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return `<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in to keep your stats</button><div class="soft" style="font-size:14px;margin-top:4px">Same name and PIN in every James Games game.</div></div>`;
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
// ⏱ How long a game takes with these rules (pinochle/js/gametime.js learns from real games and fixes this guess).
// A round: each person takes about (cards − 2) turns of about 12 seconds (less with a short turn timer), plus the scores.
// Rounds: until all but one go over "Out over": about that many points ÷ the points a player usually takes in a round.
function lengthGuess(o, players, turnTime) {
  const turnSec = turnTime ? Math.min(12, turnTime / 4) : 12;
  const turns = Math.max(3, o.hand - 2) * (1 + (7 - o.limit) * 0.08);
  const roundMin = (players * turns * turnSec + 25) / 60;
  const ptsPerRound = 14 + (o.hand - 5) * 3 + (o.assaf || 0) * 0.1;
  const rounds = Math.max(2, (o.out / ptsPerRound) * 1.1 * (o.halve ? 1.15 : 1));
  return {
    minutes: rounds * roundMin, players,
    key: `out=${o.out}|limit=${o.limit}|hand=${o.hand}|halve=${o.halve ? 1 : 0}|turn=${turnTime || 0}`,
    how: `About ${Math.round(rounds)} rounds of about ${Math.max(1, Math.round(roundMin))} min each with ${players} players. A bigger "Out over" number means more rounds.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host';
  wantAvatars(L.map((x) => x.userId));
  const rows = L.map((x, i) => `<div class="prow lob"><span class="meav" data-vid="${i}">${avatarHTML(x.userId, PEOPLE_AV[i % PEOPLE_AV.length])}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  const media = NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : '';
  return `<div class="setup">${gameNameTag('🃏 Yaniv')}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button></div>
    <div style="margin:14px 0">${rows}${bots.html({ host, people: L.length })}</div>${media}
    ${watchLobbyHTML()}
    ${timeEstimate('yaniv', lengthGuess(NET.opts, Math.max(2, L.length + bots.list.length), NET.turnTime))}
    ${turnTimeHTML(host)}
    ${L.length + bots.list.length < MAX_PLAYERS ? `<p class="soft">Room for ${MAX_PLAYERS - L.length - bots.list.length} more.</p>` : `<p class="soft">The room is full.${bots.list.length ? ' Someone who joins takes a computer’s seat.' : ''}</p>`}
    ${host ? `<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>${L.length < 2 ? '<p class="soft">You need at least 2 people.</p>' : ''}`
      : `<p class="soft">⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${rulesHTML(NET.opts, host, 'onlineOpt')}</div>`;
}

function helpHTML() {
  const c = (r, s) => s * 13 + r - 1, J = 52;
  const ex = (cards, after = '') => `<div class="ex">${cards.map((x) => cardHTML(x)).join('')}${after}</div>`;
  const o = S ? S.opts : NET.lobby ? NET.opts : setup.opts, lim = o.limit, pen = o.assaf, out = o.out;
  return `<div class="help"><h2 style="text-align:center">❓ How to play Yaniv</h2>
    <h3>🎯 The goal</h3>
    <p>Get the cards in your hand to add up to as <b>few points</b> as you can, then shout <b>YANIV!</b></p>
    <h3>🔢 What cards are worth</h3>
    ${ex([c(1, 0), c(5, 1), c(10, 3), c(13, 2), J])}
    <p>Ace = 1 · number cards = their number · J, Q, K = 10 · Joker = 0 (the best card!). The little number in the corner of each card shows its points.</p>
    <h3>👉 Your turn: 1. Throw</h3>
    <p>Tap cards in your hand to throw them. You can throw:</p>
    <p><b>One card</b>, any card:</p>${ex([c(12, 0)], '<span class="ok">✅</span>')}
    <p><b>A set</b>: 2 or more cards with the same number:</p>${ex([c(7, 0), c(7, 1), c(7, 3)], '<span class="ok">✅</span>')}
    <p><b>A run</b>: 3 or more in a row, all the same suit. A Joker can fill a gap:</p>${ex([c(4, 1), c(5, 1), c(6, 1)], '<span class="ok">✅</span>')}${ex([c(8, 3), J, c(10, 3)], '<span class="ok">✅</span>')}
    <p>These don’t go together:</p>${ex([c(4, 1), c(5, 2), c(6, 1)], '<span class="ok">❌</span>')}
    <h3>👉 Your turn: 2. Take a card</h3>
    <p>Then tap the <b>deck</b> to take a surprise card, or tap the <b>first or last</b> card the player before you threw (they glow).</p>
    ${ex([c(3, 2), c(4, 2), c(5, 2)], '<span class="arrow">👈 take the 3 or the 5, not the 4</span>')}
    <h3>📣 Calling Yaniv</h3>
    <p>When your hand is <b>${lim} points or less</b> (and everyone has had a turn), tap <b>YANIV!</b> on your turn. It glows when you can. Everyone shows their cards:</p>
    <p>🎉 If you have the lowest, you win the round and score <b>0</b>. Everyone else adds up the points in their hand.</p>
    <p>💥 But if someone has the <b>same or less</b> than you, that’s an <b>ASSAF!</b> They score 0, and you get your points <b>+${pen}</b>.</p>
    <h3>🏁 Winning</h3>
    <p>Scores keep adding up. Go over <b>${out}</b> and you’re out. The last player left wins!</p>
    <p>✂️ Land <b>exactly</b> on 50, 100, 150 or 200 and your score is cut in half (if that rule is on).</p>
    <h3>💡 Tips</h3>
    <p>Throw your big cards (10, J, Q, K) early. Keep sets and runs to throw lots of points at once. Tap 💡 Hint if you’re stuck!</p>
    <p>👀 Watch what the others pick up: each player’s box shows what they threw and took. If someone takes <b>your</b> card, it lights up yellow. Tap 📜 to see every move this round, and 🐢 / 🐇 to make the computers slower or faster.</p>
    <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'card': {
      if (!S || S.phase !== 'play') return;
      if (!myTurn()) { toast(`Wait for your turn. ${S.players[S.cur].name} is playing.`); return; }
      if (practice && !practiceAllows({ card: n })) return;
      sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n];
      hintMove = null; render(); return;
    }
    case 'clearSel': sel = []; render(); return;
    case 'practice': startPractice(); return;
    case 'take': {
      if (!S || !myTurn()) return;
      if (!sel.length) { toast('First tap the cards you want to throw.'); return; }
      if (!selValid()) { toast('Those cards don’t go together. Throw one card, a set (like 7-7) or a run of 3+ in one suit.'); return; }
      if (practice && !practiceAllows({ take: v === 'deck' ? 'deck' : n })) return;
      const cards = YV.classify(sel).order; sel = [];
      doAction({ t: 'play', cards, take: v === 'deck' ? 'deck' : n });
      return;
    }
    case 'hint': {
      if (!myTurn()) return;
      hintMove = YV.hint(S, mySeat());
      sel = hintMove.t === 'play' ? hintMove.cards.slice() : [];
      render(); return;
    }
    case 'yaniv': {
      if (!myTurn()) return;
      const me = mySeat();
      if (!YV.everyonePlayed(S)) { toast('Everyone has to play once before anyone can call Yaniv.'); return; }
      if (YV.total(S.players[me].hand) > S.opts.limit) { toast(`You need ${S.opts.limit} points or less to call Yaniv. You have ${YV.total(S.players[me].hand)}.`); return; }
      ui = 'confirmYaniv'; render(); return;
    }
    case 'yanivNow': ui = null; sel = []; if (myTurn()) doAction({ t: 'yaniv' }); else render(); return;
    case 'next': doAction({ t: 'next' }); return;
    case 'again': {
      const cfg = S.players.map((p) => ({ name: p.name, ai: p.ai, level: p.level, userId: p.userId }));
      const avs = S.players.map((p) => p.av);
      S = YV.newGame(cfg, S.opts); S.players.forEach((p, k) => { p.av = avs[k]; });
      sel = []; hintMove = null; ui = null; lastReport = ''; pump(); return;
    }
    case 'turnTime':
      if (NET.mode !== 'host' || !okTurnTime(n)) return;
      NET.turnTime = n; setup.turnTime = n;
      try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (e) { /* */ }
      pump(); return;
    case 'takeover': {
      if (NET.mode !== 'host' || !S) return;
      const p = S.players[n];
      if (p && p.away && !p.ai) { p.ai = true; p.sub = true; p.level = 'medium'; YVlog(`🤖 A computer plays for ${p.name} until they come back.`); pump(); }
      return;
    }
    case 'help': uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close': ui = ui === 'help' && ['menu', 'offline', 'online'].includes(uiBack) ? uiBack : (!S && !NET.lobby ? 'menu' : null); render(); return;
    case 'go': if (v !== 'menu' && online()) { ui = 'confirmLeave'; render(); return; } ui = v; NET.msg = ''; render(); return;
    case 'continue': ui = null; render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'bots': {
      const k = Math.max(1, Math.min(3, setup.bots.length + n));
      while (setup.bots.length < k) setup.bots.push('medium');
      setup.bots.length = k; render(); return;
    }
    case 'botLevel': setup.bots[n] = LEVELS[(LEVELS.indexOf(setup.bots[n]) + 1) % 3]; render(); return;
    case 'soloOpt': case 'onlineOpt': {
      const [k, x] = v.split(':');
      const o = a === 'soloOpt' ? setup.opts : NET.opts;
      if (a === 'onlineOpt' && NET.mode !== 'host') return;
      o[k] = k === 'halve' ? x === '1' : +x;
      if (a === 'onlineOpt') pump(); else render();
      return;
    }
    case 'start': if (inProgress()) { ui = 'confirmNew'; render(); return; } return act('startNow');
    case 'startNow': {
      setup.name = (setup.name || myName() || 'Player').trim().slice(0, 14) || 'Player';
      localStorage.setItem(SETUP_KEY, JSON.stringify(setup));
      const cfg = [{ name: setup.name, ai: false, userId: account.user?.id || null },
        ...setup.bots.map((lv, i) => ({ name: BOTS[i].name, ai: true, level: lv }))];
      S = YV.newGame(cfg, setup.opts);
      S.players[0].av = '🙂';
      S.players.slice(1).forEach((p, i) => { p.av = BOTS[i].av; });
      ui = null; sel = []; hintMove = null; lastReport = ''; pump(); return;
    }
    case 'scores': ui = 'scores'; render(); return;
    // online
    case 'host': rememberName(); hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch': rememberName(); joinGame(form.code, true); return;
    case 'reconnect': { const q0 = new URLSearchParams(location.search); retries = 0; clearTimeout(retryTimer); joinGame(NET.code || q0.get('join') || q0.get('watch'), NET.watching || (!NET.code && !!q0.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'pauseAsk': case 'pauseYes': ui = null; doAction({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (NET.mode === 'host' && S?.pause?.failed) { S.pause = null; pump(); return; }
      doAction({ t: 'pause', ok: false }); return;
    case 'goNow': if (NET.mode === 'host' && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { doAction({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'leave': ui = null; clearTimeout(retryTimer); again.leave(() => backup.leave(() => leaveOnline())); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Yaniv', text: `Join my Yaniv game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'startOnline': startOnline(); return;
    case 'botSeat': if (NET.mode === 'host' && NET.lobby && !S && bots.act(v, NET.lobby.length)) pump(); return;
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
  const f = e.target.dataset.f;
  if (f === 'soloName') setup.name = e.target.value;
  else if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => act('help');
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
onAvatars(() => render());
$('scoreBtn').onclick = () => act('scores');
$('movesBtn').onclick = () => { ui = 'moves'; render(); };
$('speedBtn').onclick = () => {
  speed = speed === 'slow' ? 'fast' : 'slow';
  localStorage.setItem(SPEED_KEY, speed);
  toast(speed === 'slow' ? '🐢 Computers play slowly' : '🐇 Computers play fast');
  render();
};
$('menuBtn').onclick = () => { if (practice) { coach.exit(); return; } ui = online() ? 'confirmLeave' : 'menu'; NET.msg = ''; render(); };
addEventListener('resize', render);
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin a room from a link, or resume this device's game.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY), saved = loadJSON(KEY);
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  shownResult = savedOnline.id + ':' + savedOnline.round;
  backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
} else if (toOpen) {
  ui = 'online'; openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
} else if (q.get('resume')) {
  ui = 'online'; render();
  resumeFromList(q.get('resume'));
} else if (q.get('join')) {
  ui = 'online'; form.code = q.get('join').toUpperCase();
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) { // 👀 a watch link
  ui = 'online'; form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else {
  if (saved && saved.v === 1 && saved.phase !== 'over') {
    S = saved;
    if (S.result) shownResult = S.id + ':' + S.round; // don't shout again for a round that already ended
  }
  ui = startScreen(S);   // the way you played last
  pump();
}
verify().then(() => { render(); flushPending(); }).catch(() => {});
window.__yv = { get S() { return S; }, set S(v) { S = v; }, pump, NET, act, get practice() { return practice; } };
