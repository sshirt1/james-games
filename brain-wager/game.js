// Brain Wager: screens, live online play, practice alone, take-your-time quizzes and tournaments, and stats.
// The rules are in engine.js and the questions in questions.js.
// Ways to play:
//  - 🌐 Live: the host's browser runs the game and everyone else connects to it over PeerJS (like Gem Hunt);
//  - 🙂 Practice alone on this device (saved, so it can be picked up later);
//  - 📅 Take your time and 🏆 Tournament: kept in Supabase (supabase/brain_wager.sql). The database hands out one question
//    at a time, keeps the clock, grades the answer and shows everyone's answers to it.
// The game's name is in GAME below (and on the home page, README, search and stats pages).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId, probeRoom } from './net.js';
import { BackupHost } from '../pinochle/js/backup.js';
import { account, signIn, signOut, signInGuest, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { guestNote } from '../pinochle/js/guest.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder, rememberAvatar } from '../pinochle/js/avatar.js';
import { Media } from '../pinochle/js/media.js';
import { HostTools } from '../pinochle/js/hosttools.js';
import { usageGame, usageStart } from '../pinochle/js/usage.js';
// 🎓 Learn to play: a coached practice round (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';
import { timeEstimate, logGameLength } from '../pinochle/js/gametime.js';
import { pauseVote, pauseHTML, waitHTML, canPause, savePaused, resumePaused, releasePaused, donePaused } from '../pinochle/js/pause.js';
import { tip, settingsList, lobbyHelpButton, inviteButton, friendButton, roomToOpen, openRoom, joinFromLink, joinBox } from '../pinochle/js/lobbyhelp.js';
import { pickCodeButton, changeCodeButton, peerRoomCode } from '../pinochle/js/roomcode.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
import { notifications } from '../pinochle/js/async.js';
// 👀 Watch mode: people who join a live room only to watch (no seat, no answers, nobody's answer until time's up).
import { Reactions } from '../pinochle/js/reactions.js';
import { foldPlayers } from '../pinochle/js/playersfold.js';
import { Rematch } from '../pinochle/js/rematch.js';
import { WatchHost, watchClient, watching, watchPeers, watchMedia, watchLobbyHTML } from '../pinochle/js/watch.js';
import E from './engine.js';
import { ADULT, KIDS } from './questions.js';

export const GAME = { name: 'Brain Wager', emoji: '💡', folder: 'brain-wager' };
const TITLE = `${GAME.emoji} ${GAME.name}`;
const NAME_TAG = gameNameTag(TITLE);
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
const LOCAL_KEY = 'brainWager.local.v1', ONLINE_KEY = 'brainWager.online.v1', CFG_KEY = 'brainWager.setup', RECENT_KEY = 'brainWager.recent';
const DONE_KEY = 'brainWager.reported', PENDING_KEY = 'brainWager.pendingReports', NAME_KEY = 'brainWager.name', TOKEN_KEY = 'brainWager.token';
const MAX_PLAYERS = 12;
const bankFor = (level) => (level === 'kids' ? KIDS : ADULT);

// settings
const COUNTS = [10, 15, 20];
const TIMES = [[15, '15 s'], [20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '1 min'], [90, '1½ min'], [120, '2 min']];
const LIVE_ROUNDS = [1, 2, 3, 5];
const NEXT_TIMES = [[0, '👆 Host taps'], [8, '8 s'], [15, '15 s'], [25, '25 s']];
const LEVELS = [['mix', '🧠 Everyone'], ['kids', '🧒 Kids']];
const CHAMPS = [['total', '➕ Total points'], ['drop', '✂️ Drop lowest round']];
const T_ROUNDS = [3, 4, 5, 6, 8, 10];
const EVERY = [[24, 'Every day'], [48, 'Every 2 days'], [72, 'Every 3 days'], [120, 'Every 5 days'], [168, 'Every week']];
const OPEN_T = [[24, '1 day'], [48, '2 days'], [72, '3 days'], [120, '5 days'], [168, '1 week']];
const OPEN_Q = [[24, '1 day'], [72, '3 days'], [168, '1 week'], [336, '2 weeks']];
const DEFAULT_CFG = { n: 10, secs: 60, rounds: 1, level: 'mix', champ: 'total', next: 15 };
const cfg = Object.assign({}, DEFAULT_CFG, loadJSON(CFG_KEY) || {});
const okOpt = (list, v) => list.some((o) => (Array.isArray(o) ? o[0] : o) === v);
for (const [k, list] of [['n', COUNTS], ['secs', TIMES], ['rounds', LIVE_ROUNDS], ['level', LEVELS], ['champ', CHAMPS], ['next', NEXT_TIMES]]) if (!okOpt(list, cfg[k])) cfg[k] = DEFAULT_CFG[k];
const saveCfg = (c) => { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { /* */ } };
// a take-your-time quiz or tournament being made
const make = { kind: 'quiz', name: '', level: 'mix', n: 15, secs: 60, open: 168, rounds: 5, every: 168, champ: 'total' };

// What each setting means (for the tappable labels and the waiting room's list).
const HELP = {
  n: 'How many questions in each round. You get the same number of confidence numbers: with 10 questions you have 1 to 10, and you use each one once.',
  secs: 'How long everyone has to pick a number and type an answer for each question. When time runs out, whatever you typed counts and you use your smallest number left.',
  rounds: 'How many rounds to play back to back. After each round you see the standings. The champion has the most points, and most rounds won breaks a tie.',
  level: '🧠 Everyone is fun general knowledge for grown-ups and big kids. 🧒 Kids is easier questions for ages about 6 to 10.',
  champ: 'How the champion is picked after more than one round. ➕ Total points adds up every round. ✂️ Drop lowest round leaves out each player’s worst round (or a round they missed). A tie goes to whoever won the most rounds.',
  next: 'How long the answer stays on the screen before the next question starts by itself. “👆 Host taps” waits for the host to tap ▶️ Next.',
  open: 'How long the quiz stays open. Everyone plays whenever they like before it closes. A missed round scores 0.',
  every: 'How often a new round opens. Everyone gets a 🔔 notification (if they turned them on) and sees it at the top of the home page.',
};
const optName = (list, v) => (list.find((o) => o[0] === v) || [, String(v)])[1];

let S = null;          // a live game or practice game (on a joined device: the host's copy)
let ui = 'menu', uiBack = null, statsView = null;
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
let draft = { key: '', a: '', c: null };   // my answer to the question on screen

const NET = { mode: 'offline', seat: 0, code: '', peer: null, net: null, lobby: null, cfg: { ...cfg }, msg: '', busy: false, lost: false, skew: 0 };
const online = () => NET.mode !== 'offline';
const runsGame = () => NET.mode !== 'client';
const isHost = () => NET.mode === 'host';
const isLocal = () => NET.mode === 'offline' && !!S;
const isBoss = () => isHost() || isLocal();

/* ───────── who's who ───────── */
const mySeat = () => (S ? (isLocal() ? 0 : (S.players[NET.seat] ? NET.seat : null)) : null);
const nameOf = (k) => (k === mySeat() ? 'You' : S.players[k]?.name || '?');
const pAvatar = (p) => (p.out ? '🚫' : p.away ? '💤' : avatarHTML(p.userId, '🙂'));
const qKey = () => (S ? `${S.id}.${S.round}.${S.qi}` : '');

/* ───────── clocks ───────── */
const goAt = () => (S ? S.goAt + NET.skew : 0);
const endsAt = () => (S ? S.endsAt + NET.skew : 0);
const timeLeft = () => (S?.paused != null ? S.paused.left : endsAt() - Date.now());
const rolling = () => !!(S && S.phase === 'q' && (S.paused != null ? S.paused.go > 0 : Date.now() < goAt()));
const iLocked = () => !!(S && mySeat() != null && S.locked?.[mySeat()]);
const canAnswer = () => !!(S && S.phase === 'q' && mySeat() != null && !rolling() && timeLeft() > 0 && S.paused == null && !iLocked());
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}`; };

/* ───────── saving ───────── */
function save() {
  if (lesson) return;   // 🎓 the coached round is never saved
  try {
    if (isLocal()) localStorage.setItem(LOCAL_KEY, JSON.stringify({ S, draft }));
    else if (isHost() && S) localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full */ }
}
const savedLocal = () => { const x = loadJSON(LOCAL_KEY); return x && x.S && x.S.phase !== 'over' ? x : null; };

// Questions this device (and, signed in, these accounts) asked lately, so a new game asks new ones.
function recentSeen() {
  const m = new Map();
  const r = loadJSON(RECENT_KEY);
  if (r && typeof r === 'object') for (const [id, t] of Object.entries(r)) m.set(id, Number(t) || 0);
  return m;
}
function noteSeen(ids) {
  const r = loadJSON(RECENT_KEY) || {};
  const now = Date.now();
  for (const id of ids) r[id] = now;
  const keep = Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 5000);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(Object.fromEntries(keep))); } catch (e) { /* */ }
}
async function seenFor(userIds) {
  const m = recentSeen();
  const ids = [...new Set(userIds.filter(Boolean))].slice(0, 20);
  if (sb && account.user && ids.length) {
    try {
      const { data } = await sb.rpc('brain_wager_seen_ids', { p_ids: ids });
      for (const [id, t] of Object.entries(data || {})) m.set(id, Math.max(m.get(id) || 0, Number(t) || 0));
    } catch (e) { /* not set up yet: this device's list is enough */ }
  }
  return m;
}
async function chooseRounds(c, userIds) {
  const seen = await seenFor(userIds);
  const all = E.pickQuestions(bankFor(c.level), c.n * c.rounds, { seen, seed: Date.now() });
  const out = [];
  for (let r = 0; r < c.rounds; r++) out.push(all.slice(r * c.n, (r + 1) * c.n));
  return out;
}

/* ───────── the game loop (on the device that runs the game) ───────── */
function pump() {
  checkAllBack();
  if (isHost() && S) { until = S.deadline || 0; if (S.phase === 'q' && Date.now() < S.goAt - 300) S.sentText = false; }
  save(); broadcast(); render(); sounds(); maybeReport();
}
let pumpTimer = 0;
function pumpSoon() { clearTimeout(pumpTimer); pumpTimer = setTimeout(pump, 300); }

function closeNow() {
  if (!S || S.phase !== 'q') return;
  if (mySeat() != null && !S.locked[mySeat()] && draft.key === qKey()) E.setDraft(S, mySeat(), draft.a, draft.c);
  E.closeQuestion(S);
  if (!lesson) noteSeen([E.curQ(S).id]);
  S.deadline = S.cfg.next && !S.local ? Date.now() + S.cfg.next * 1000 : 0;
  pump();
}
let until = 0;   // this device's clock time when the answer on show runs out (online)
function tick() {
  if (lesson) coach.show(lessonTip());   // 🎓 the tip follows the clock
  if (isHost() && holding()) return;   // a resumed ⏸️ game waits for everyone
  updateClock();
  if (!S || !runsGame() || S.paused != null) return;
  const now = Date.now();
  if (S.phase === 'q' && now >= S.goAt) {
    const grace = isHost() ? 1500 : 0;   // let the last answers from other devices arrive
    const everyone = E.waitingFor(S).length === 0 && S.players.some((p, k) => S.locked[k]);
    if (now >= S.endsAt + grace || everyone) closeNow();
  } else if (S.phase === 'reveal' && S.deadline && now >= S.deadline && isHost()) {
    S.deadline = 0; E.next(S); pump();
  }
}
setInterval(tick, 250);

// A request from a player (or this device's own player). Returns an error message, or null.
function handle(seat, msg) {
  if (!S) return 'The game hasn’t started.';
  switch (msg.t) {
    case 'pause': return pauseAction(seat, !!msg.ok, !!msg.leave);
    case 'draft': case 'lock': {
      if (S.phase !== 'q' || Date.now() < S.goAt - 500) return null;
      const err = E.setDraft(S, seat, msg.a, msg.c, msg.t === 'lock');
      if (msg.t === 'lock' && !err) pump(); else pumpSoon();
      return msg.t === 'lock' ? err : null;
    }
    case 'challenge': { const err = E.challenge(S, seat, msg.r | 0, msg.qi | 0); if (!err) pump(); return err; }
    case 'judge': {
      if (seat !== HS() && !S.local) return 'Only the host can check answers.';
      const err = E.judge(S, msg.seat | 0, msg.r | 0, msg.qi | 0, !!msg.yes);
      if (!err) pump();
      return err;
    }
    case 'endNow': if (seat !== HS()) return 'Only the host can stop the timer.'; closeNow(); return null;
    case 'more':
      if (seat !== HS()) return 'Only the host can do that.';
      if (S.phase === 'q' && S.paused == null && Date.now() >= S.goAt) { S.endsAt = Math.max(S.endsAt, Date.now()) + 15000; pump(); }
      else if (S.deadline) { S.deadline += 15000; pump(); }
      return null;
    case 'hold': if (seat !== HS()) return 'Only the host can do that.'; S.deadline = 0; pump(); return null;
    case 'next':
      if (seat !== HS() && !S.local) return 'Only the host can go on.';
      if (S.phase === 'reveal' || S.phase === 'roundEnd' || S.phase === 'ready') { S.deadline = 0; E.next(S); pump(); }
      return null;
  }
  return 'Unknown move.';
}
function send(msg) {
  if (NET.mode === 'client') { NET.net.send(msg); return; }
  const err = handle(mySeat() ?? 0, msg);
  if (err) toast(err);
}

/* ───────── ⏸️ finish later (online) ───────── */
// Anyone can ask to stop and finish later (☰ → ⏸️ Finish later). When everyone says OK, the host saves the game in
// Supabase and it shows in ⏸️ Paused games on the home page. Whoever taps ▶️ Resume becomes the host (HS()), and the
// game waits, with its clock stopped, until everyone is back or the host taps ▶️ Play now.
const HS = () => S?.online?.hostSeat ?? S?.hostSeat ?? 0;
const pauseVoters = () => S.players.map((p, k) => k).filter((k) => !S.players[k].away && !S.players[k].out);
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
  const people = S.players.map((p) => ({ userId: p.userId || null, name: p.name }));
  try {
    await savePaused({ game: GAME.folder, label: TITLE, state, players: people, summary: `Round ${S.round + 1}, question ${S.qi + 1}` });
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
  if (isHost()) localStorage.removeItem(ONLINE_KEY);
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
  st.wasPaused = true;
  delete st.pause; delete st.pausedAt;
  hostGame(st);
}
const awayPerson = (p) => p.away && !p.out;
const holding = () => backup.holding() || (isHost() && !!S?.resumeId && !S.goNow && S.phase !== 'over' && S.players.some(awayPerson));
const holdPeople = () => S.players.filter((p) => !p.out).map((p) => ({ name: p.name, back: !p.away }));
function checkAllBack() {
  if (!isHost() || !S?.resumeId) return;
  const all = !S.players.some(awayPerson) || S.phase === 'over';
  if ((all || S.goNow) && S.holdFrom) {
    const d = Date.now() - S.holdFrom; delete S.holdFrom;
    if (d > 0) for (const f of ['deadline', 'endsAt', 'goAt']) if (typeof S[f] === 'number' && S[f] > 0) S[f] += d;
  }
  if (all) { donePaused(S.resumeId); delete S.resumeId; delete S.goNow; }
}

/* ───────── my answer ───────── */
function syncDraft() {
  if (!S || mySeat() == null || S.phase !== 'q') return;
  if (draft.key !== qKey()) {
    const d = S.drafts?.[mySeat()];
    draft = { key: qKey(), a: d?.a || '', c: d?.c ?? null };
  }
}
let draftTimer = 0;
function draftChanged() { clearTimeout(draftTimer); draftTimer = setTimeout(sendDraft, 1000); }
function sendDraft() {
  clearTimeout(draftTimer);
  if (!S || S.phase !== 'q' || iLocked() || draft.key !== qKey()) return;
  if (NET.mode === 'client') NET.net?.send({ t: 'draft', a: draft.a, c: draft.c });
  else if (mySeat() != null) { E.setDraft(S, mySeat(), draft.a, draft.c); save(); broadcast(); renderPlayers(); }
}
function lockIn() {
  if (!canAnswer()) return;
  if (!E.norm(draft.a)) { toast('Type an answer first! ✍️'); $('myAns')?.focus(); return; }
  if (draft.c == null) { toast('Pick how sure you are: tap a number. 🎯'); return; }
  send({ t: 'lock', a: draft.a, c: draft.c });
  document.activeElement?.blur?.();
}


/* ───────── 🎓 learn to play ─────────
   Three easy questions on this device, with a coach (pinochle/js/coach.js) explaining the answer box, the
   "how sure are you?" numbers and the points. (Not the same as 🙂 Practice, which is a whole game alone.)
   Nothing is saved, counted or remembered as asked. */
let lesson = null;   // { intro }
const coach = new window.JGCoach({ name: '💡 Brain Wager', avoid: '#bar, #myAns, .lockrow', onExit: () => endLesson() });
const LINTRO = [
  { title: '💡 Welcome to Brain Wager!', body: '<p>Trivia where you <b>bet</b> on how sure you are!</p><p>For each question, type your answer, then pick a <b>number</b>: the bigger the number, the surer you are.</p>' },
  { title: '⭐ How to score', body: '<p>✅ Right: you score your number. ❌ Wrong: 0.</p><p>Each number can only be used <b>once</b> a round, so save your <b>biggest</b> number for the question you’re surest about!</p><p>This practice has 3 questions, so your numbers are 1, 2 and 3.</p>' },
];
function startLesson() {
  const row = (id) => [...KIDS, ...ADULT].find((r) => r[0] === id);
  const qs = ['k0010', 'k0072', 'a0292'].map(row).filter(Boolean).map(E.asQ);
  S = E.newGame({ players: [{ name: myName() || 'You', userId: null }], cfg: { ...DEFAULT_CFG, n: qs.length, secs: 90, rounds: 1, next: 0 }, rounds: [qs] });
  S.local = true;
  E.startQuestion(S);
  S.paused = { left: 90000, go: 1500 };   // the clock waits for the tips
  lesson = { intro: 0 };
  draft = { key: '', a: '', c: null }; lastReport = ''; ui = null;
  pump();
}
function endLesson(then = 'menu') {
  if (!lesson) return;
  lesson = null; coach.close();
  S = null; draft = { key: '', a: '', c: null }; ui = then;
  render();
}
function lessonTip() {
  const i = lesson.intro;
  if (i < LINTRO.length) return { ...LINTRO[i], step: `${i + 1}/${LINTRO.length}`, next: () => { lesson.intro++; if (lesson.intro >= LINTRO.length) resumeClock(); else render(); }, back: i ? () => { lesson.intro--; render(); } : null };
  if (ui) return { title: '⏸️ Paused', body: '<p>The clock is stopped. Tap <b>▶️ Back to the game</b> to keep going.</p>' };
  if (S.phase === 'q') {
    if (S.paused != null) return { title: '⏸️ Paused', point: '[data-a="resume"]', body: '<p>Tap <b>▶️ Keep playing</b> to start the clock again.</p>' };
    if (Date.now() < S.goAt) return { title: '🎲 Get ready…', body: '<p>Here comes a question!</p>' };
    if (S.locked[0]) return { title: '🔒 Locked in!', body: '<p>Let’s see if you’re right…</p>' };
    const left = E.freeConf(S, 0);
    if (!E.norm(draft.a)) return { title: '✍️ Type your answer', point: '#myAns', body: `<p>Read the question and type your answer in the box.${S.qi === 0 ? ' Close spellings count!' : ''}</p>` };
    if (draft.c == null) return { title: '🎯 How sure are you?', point: '.cb:not(.used)', body: `<p>Tap a number. You have <b>${left.join(', ')}</b> left.</p><p>Really sure? Use your <b>biggest</b> one. Just guessing? Use a small one.</p>` };
    return { title: '🔒 Lock it in', point: '[data-a="lock"]', body: `<p>“${esc(draft.a)}” for <b>${draft.c}</b> point${draft.c === 1 ? '' : 's'}. Tap <b>🔒 Lock it in</b>.</p>` };
  }
  if (S.phase === 'reveal') {
    const x = S.rounds[S.round].res[0][S.qi] || {};
    return { title: x.ok ? `✅ Right! +${x.c}` : '❌ Not this time', point: '[data-a="next"]',
      body: `<p>${x.ok ? `You bet <b>${x.c}</b>, so you scored ${x.c}.` : 'A wrong answer scores 0, so the number you used is gone. That’s why you save big numbers for sure things!'}</p><p>Tap <b>${S.qi + 1 < E.nQ(S) ? '▶️ Next question' : '🏆 See the score'}</b>.</p>` };
  }
  return {
    title: '🎉 That’s Brain Wager!', where: 'top',
    body: '<p>A real game has 10, 15 or 20 questions. Think hard about where your big numbers go!</p><p>Play a 🌐 <b>Live game</b> with a room code, make a 📅 <b>Take your time</b> quiz, or 🙂 <b>Practice</b> alone.</p>',
    buttons: [['👍 Got it', () => endLesson('menu')], ['🔁 Learn again', () => startLesson()]],
  };
}

/* ───────── practice alone on this device ───────── */
async function startLocal() {
  const c = { ...cfg };
  let rounds;
  try { rounds = await chooseRounds(c, [account.user?.id]); } catch (e) { toast(e.message); return; }
  S = E.newGame({ players: [{ name: myName() || 'You', userId: account.user?.id || null }], cfg: c, rounds });
  S.local = true;
  E.startQuestion(S);
  draft = { key: '', a: '', c: null }; lastReport = ''; ui = null;
  saveCfg(c);
  pump();
}
function resumeLocal() {
  const x = savedLocal(); if (!x) return;
  S = x.S; draft = x.draft || { key: '', a: '', c: null };
  if (S.phase === 'q' && S.paused == null) pauseLocal(true);
  ui = null; pump();
}
function pauseLocal(force) {
  if (!isLocal() || S.phase !== 'q' || S.paused != null) return;
  const now = Date.now();
  S.paused = { left: Math.max(force ? 10000 : 0, S.endsAt - now), go: Math.max(0, S.goAt - now) };
  save();
}
function resumeClock() {
  if (!S || S.paused == null) return;
  const now = Date.now(), p = S.paused, total = S.cfg.secs * 1000;
  S.goAt = p.go > 0 ? now + p.go : now - (total - p.left);
  S.endsAt = p.go > 0 ? S.goAt + total : now + p.left;
  delete S.paused;
  lastTick = -1;
  pump();
}
function endLocal() { localStorage.removeItem(LOCAL_KEY); S = null; draft = { key: '', a: '', c: null }; ui = 'menu'; render(); }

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
foldPlayers('brain-wager');   // 👥 the players strip folds into one button on small screens
const again = new Rematch({
  phase: () => watching() ? '' : (!online() ? '' : S ? (S.phase === 'over' ? 'over' : '') : NET.lobby ? 'lobby' : ''),
  isHost: () => NET.mode === 'host',
  mySeat: () => NET.seat,
  people: () => (S ? S.players.map((p, k) => ({ seat: k, name: p.name, host: k === HS(), bot: false, gone: !!(p.away || p.out) }))
    : (NET.lobby || []).map((x, k) => ({ seat: k, name: x.name, host: !!x.host }))),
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
    const c = { ...cfg, ...(NET.cfg || {}) };
    if (S?.cfg) Object.assign(c, S.cfg);
    return hostGame(null, { code, cfg: c });
  },
  quit: (t) => { clearTimeout(retryTimer); leaveOnline(); if (t) toast(t); },
  hangUp: () => NET.net?.conn?.close(),
  lost: () => NET.lost,
  busy: () => NET.busy,
  min: 2,
});
peerRoomCode({ net: NET, createPeer, hostPeerId, reopen: (code) => again.o.takeOver(code) });   // ✏️ Change code

/* ───────── ⭐ backup host (shared: pinochle/js/backup.js) ─────────
   If the host leaves in the middle of a game, another player's device takes over and the game goes on. */
const backup = new BackupHost({
  net: NET, probe: probeRoom, toast: (t) => toast(t), name: () => myName(),
  isHost: () => NET.mode === 'host', isPlayer: () => NET.mode === 'client' && !watching(),
  playing: () => !!S && !lesson && S.phase !== 'over',
  state: () => S,
  people: () => S.players.map((p, k) => ({ seat: k, name: p.name, here: !p.away && !p.out && !(p.kind === 'bot') })).filter((p) => p.seat !== NET.seat),
  clocks: ['deadline', 'endsAt', 'goAt'],
  ready: (st, k) => { Object.assign(st.players[k], { token: myToken, out: false, away: false }); st.online = { ...st.online, code: NET.code, hostSeat: k }; },
  host: (st, h) => hostGame(st, null, h),
  join: (code) => { localStorage.removeItem(ONLINE_KEY); leaveOnline(true); S = null; ui = null; return joinGame(code); },
  changed: () => pump(),
});

/* ───────── live online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', host: false, token: null, userId: null, peerId: null, cam: false, mic: false, ...extra }; }
function shiftConns(from, delta) { for (const [c, s] of NET.net.conns) if (s >= from) NET.net.conns.set(c, s + delta); }

// take: { code, cfg } when 🔁 Play again hands this device the room. handoff: { tries, sure } when it's the ⭐ backup host (backup.js).
async function hostGame(resume, take, handoff) {
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  NET.busy = true; NET.msg = resume ? `Re-opening room ${resume.online.code}…` : take ? `Opening room ${take.code} again…` : 'Making a room…'; render();
  try {
    let peer = null, code = resume ? resume.online.code : take ? take.code : '';
    const same = !!(resume || take);
    for (let i = 0; i < (handoff ? handoff.tries : take?.tries || (same ? 8 : 4)) && !peer; i++) {
      if (!same) code = randomCode();
      try { peer = await createPeer(hostPeerId(code), handoff); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (same && !handoff) await new Promise((r) => setTimeout(r, 3000));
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
      NET.cfg = { ...(take?.cfg || cfg) };
      NET.lobby = [lobbySeat({ name: myName(), host: true, token: myToken, userId: account.user?.id || null, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
    pump();
    return true;
  } catch (e) {
    NET.msg = e.message || String(e);
    if ((resume || take) && !handoff) setURL({});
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
  if (msg.t === 'help') return;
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

// 👥 The host's players panel: take someone out (the game stops waiting for them; they come back with the code).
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
  return S.players.map((p, k) => [p, k]).filter(([, k]) => k !== HS()).map(([p, k]) => ({
    seat: k, name: p.name, avatar: pAvatar(p), canKick: !p.out,
    status: p.out ? '🚫 taken out: they can join again with the code' : p.away ? '💤 away'
      : S.phase === 'q' ? (S.locked[k] ? '🔒 locked in' : '💭 still thinking') : '🙂 here',
  }));
}
function kick(k) {
  if (!isHost() || k === HS()) return;
  const bye = (what) => ({ t: 'error', fatal: true, error: `The host took you out of this ${what}. You can join again with the code.` });
  if (!S) {
    const L = NET.lobby; if (!L?.[k] || k === 0) return;
    NET.net.kick(k, bye('room'));
    L.splice(k, 1); shiftConns(k + 1, -1);
    pump(); return;
  }
  const p = S.players[k]; if (!p || p.out) return;
  NET.net.kick(k, bye('game'));
  Object.assign(p, { out: true, away: false, peerId: null, cam: false, mic: false });
  toast(`${p.name} is out of the game.`);
  pump();
}
function renderHostTools() {
  tools.show(isHost() && !!(S || NET.lobby));
  tools.refresh();
  tools.clock(S && S.phase === 'reveal' && until ? until : 0, 'Next question in', true);
}

async function startOnline() {
  const L = NET.lobby, c = { ...NET.cfg };
  if (L.length < 2) { toast('Wait for someone to join.'); return; }
  NET.busy = true; render();
  let rounds;
  try { rounds = await chooseRounds(c, L.map((x) => x.userId)); } catch (e) { NET.busy = false; toast(e.message); return; }
  NET.busy = false;
  if (!NET.lobby || NET.mode !== 'host') return;
  const L2 = NET.lobby;
  S = E.newGame({ players: L2.map((x) => ({ name: x.name })), cfg: c, rounds });
  S.players.forEach((p, k) => Object.assign(p, { token: L2[k].token, userId: L2[k].userId, peerId: L2[k].peerId, cam: L2[k].cam, mic: L2[k].mic, away: false }));
  S.online = { code: NET.code, hostSeat: 0 };
  E.startQuestion(S);
  saveCfg(c); Object.assign(cfg, c);
  NET.lobby = null; lastReport = '';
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

// What each device gets: no join tokens, no questions ahead, no answers until they're shown, nobody else's answer while
// writing (only whether they've locked in).
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.players.forEach((p) => { delete p.token; });
  v.rounds = v.rounds.map((r, ri) => ({
    res: r.res,
    qs: r.qs.map((q, i) => {
      if (ri > S.round || (ri === S.round && i > S.qi)) return null;
      if (ri === S.round && i === S.qi && S.phase === 'q') return { id: q.id, cat: q.cat, q: Date.now() >= S.goAt - 400 ? q.q : '' };
      return q;
    }),
  }));
  if (v.phase === 'q') v.drafts = { [seat]: S.drafts[seat] || null };
  v.timeLeft = S.deadline ? Math.max(0, S.deadline - Date.now()) : 0;
  delete v.deadline;
  v.pause = S.pause || null; v.hold = holding() ? holdPeople() : null; v.hostSeat = HS();
  return v;
}
const lobbyView = () => NET.lobby.map(({ name, host, userId, peerId, cam, mic }) => ({ name, host, userId, peerId, cam, mic }));
// 👀 What a watcher gets: seat -1 is nobody's, so while people answer, every answer is hidden (they show with the answer).
function watchView() {
  if (S) return { t: 'state', seat: -1, S: viewFor(-1), code: NET.code, now: Date.now() };
  if (NET.lobby) return { t: 'lobby', seat: -1, lobby: lobbyView(), cfg: { ...NET.cfg }, code: NET.code };
  return null;
}
function broadcast() {
  if (!isHost() || !NET.net) return;
  const now = Date.now();
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code, now }));
  else if (NET.lobby) {
    const l = lobbyView();
    NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, cfg: { ...NET.cfg }, code: NET.code }));
  }
  NET.watch?.send();
  backup.send();
}
// The question text is sent only once "Get ready" is over, so it can't be read early: tell everyone again then.
setInterval(() => { if (isHost() && S?.phase === 'q' && !S.sentText && Date.now() >= S.goAt - 300) { S.sentText = true; broadcast(); } }, 100);

/* ───────── live online: joining someone's room ───────── */
async function joinGame(code, watch = false) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length === 6) { openEvent(code); return; }
  if (!myName()) { NET.msg = 'Type your name first.'; render(); return; }
  if (!/^[A-Z0-9]{5}$/.test(code)) { NET.msg = 'A live room code has 5 letters and numbers (a take-your-time quiz has 6).'; render(); return; }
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
    if (isLocal()) { save(); S = null; }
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
      until = S.timeLeft ? Date.now() + S.timeLeft : 0;
      if (msg.now) NET.skew = Date.now() - msg.now;
      syncDraft(); render(); sounds(); maybeReport();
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
  until = 0;
  if (quiet) return;
  form.code = '';
  if (was === 'host') {
    localStorage.removeItem(ONLINE_KEY);
    if (S?.resumeId && S.phase !== 'over') { const st = JSON.parse(JSON.stringify(S)); delete st.resumeId; delete st.pause; delete st.goNow; releasePaused(S.resumeId, st); }
  }
  setURL({});
  S = null; draft = { key: '', a: '', c: null }; ui = 'menu';
  render();
}

/* ───────── camera and microphone (Pinochle's Media class) ───────── */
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
  watchMedia(m);   // 👀 watchers' sound and pictures
}
const mediaTags = (x) => (x?.mic ? ' 🎤' : '') + (x?.cam ? ' 📷' : '');

function setURL(params) {
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
const linkTo = (params) => { const u = new URL(location.href); u.search = ''; for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v); return u.toString(); };
async function share(title, text, url) {
  try {
    if (navigator.share) await navigator.share({ title, text, url });
    else { await navigator.clipboard.writeText(url); toast('Link copied! 📋'); }
  } catch (e) { /* cancelled */ }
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
const rightSound = () => beep([523, 659, 784], 0.22, 0.08, 0.09);
const wrongSound = () => beep([330, 262], 0.3);
function sounds() {
  const key = S ? `${S.round}.${S.qi}.${S.phase}` : '';
  if (key === lastPhase) return;
  const first = !lastPhase; lastPhase = key;
  if (first || !S) return;
  if (S.phase === 'reveal') { const x = S.rounds[S.round].res[mySeat()]?.[S.qi]; if (x) (x.ok ? rightSound : wrongSound)(); }
  else if (S.phase === 'roundEnd' || S.phase === 'over') beep([523, 659, 784, 1047]);
}

/* ───────── stats (accounts in Supabase) ───────── */
let lastReport = '';
async function rpc(fn, args) {
  if (!sb) throw new Error('This needs the James Games account system, which didn’t load. Check your internet.');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(friendlyError(error.message));
  return data;
}
function friendlyError(m) {
  m = String(m || '');
  if (/could not find the function|does not exist|PGRST202|schema cache/i.test(m)) return 'Brain Wager’s online quizzes aren’t switched on yet. (One-time setup: run brain-wager/supabase/brain_wager.sql in Supabase.)';
  if (/failed to fetch|network|load failed/i.test(m)) return 'Could not reach the server. Check your internet.';
  if (/JWT|not signed in|Sign in first/i.test(m)) return 'Sign in first.';
  return m;
}
function maybeReport() {
  if (lesson || !S || S.phase !== 'over' || !S.id || !account.user || !sb) return;
  const me = mySeat(); if (me == null || S.players[me].userId !== account.user.id) return;
  const done = loadJSON(DONE_KEY) || [];
  if (done.includes(S.id)) { lastReport = lastReport || 'sent'; return; }
  const st = E.liveStandings(S);
  const g = {
    id: S.id, rounds: S.rounds.length, n: S.cfg.n, secs: S.cfg.secs, startedAt: S.startedAt,
    qids: S.rounds.flatMap((r) => r.qs.filter(Boolean).map((q) => q.id)),
    players: S.players.map((p, k) => {
      const res = S.rounds.flatMap((r) => r.res[k] || []).filter(Boolean);
      return { userId: p.userId || null, name: p.name, score: st.find((x) => x.seat === k).total, place: st.find((x) => x.seat === k).place,
        correct: res.filter((x) => x.ok).length, asked: res.length,
        perfect: S.rounds.filter((r) => (r.res[k] || []).filter((x) => x?.ok).length === r.qs.length).length };
    }),
  };
  try { localStorage.setItem(DONE_KEY, JSON.stringify([...done, S.id].slice(-50))); } catch (e) { /* */ }
  sendReport(g);
}
const permanent = (m) => /only report games|Bad game|Need 1|Unknown player/i.test(m);
async function sendReport(g) {
  lastReport = 'sending'; render();
  try { await rpc('brain_wager_report_game', { g }); lastReport = 'sent'; }
  catch (e) {
    if (!permanent(e.message)) {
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
    try { await rpc('brain_wager_report_game', { g }); } catch (e) { if (!permanent(e.message)) keep.push(g); }
  }
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(keep)); } catch (e) { /* */ }
}
function reportNote() {
  if (!account.user) return account.enabled ? '<p class="hint">🔑 Sign in from the menu to keep stats for your games.</p>' : '';
  if (mySeat() == null || S.players[mySeat()].userId !== account.user.id) return '';
  return { sending: '<p class="hint">📊 Saving to your stats…</p>', sent: '<p class="hint">📊 Saved to your stats!</p>', later: '<p class="hint">📊 Couldn’t save to your stats right now. It will try again later.</p>' }[lastReport] || '';
}
async function openStats(userId) {
  uiBack = ui === 'stats' ? uiBack : ui; ui = 'stats'; statsView = { loading: true }; render();
  await flushPending();
  try {
    const [d, lb] = await Promise.all([userId ? rpc('brain_wager_stats', { p: userId }) : null, rpc('brain_wager_leaderboard')]);
    statsView = { d, lb: lb || [] };
  } catch (e) { statsView = { err: e.message }; }
  if (ui === 'stats') render();
}

/* ───────── 📅 take-your-time quizzes and 🏆 tournaments (Supabase) ───────── */
// EV: the quiz or tournament on show. AQ: a round being played: { round, no, cur (question), rev (its answer), done }.
let EV = null, AQ = null, mine = null, mineErr = '', reviewView = null, notif = 'off';
const evLink = (code) => linkTo({ t: code });
async function loadMine() {
  if (!account.user || !sb) { mine = null; return; }
  try { mine = await rpc('brain_wager_mine'); mineErr = ''; } catch (e) { mine = []; mineErr = e.message; }
  if (ui === 'menu') render();
}
async function openEvent(code, { quiet = false } = {}) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  setURL({ t: code });
  if (!quiet) { ui = 'event'; EV = { loading: true, code }; render(); }
  await verify().catch(() => {});
  if (!account.user) {
    EV = { needSignIn: true, code }; ui = 'event'; render();
    try { const peek = await rpc('brain_wager_peek', { p_code: code }); if (EV?.needSignIn && EV.code === code) { EV = peek ? { ...EV, peek } : { missing: true, code }; render(); } } catch (e) { /* the screen works without it */ }
    return;
  }
  try {
    const ev = await rpc('brain_wager_event', { p_code: code });
    EV = ev ? { ...ev, code } : { missing: true, code };
    if (Array.isArray(EV.players)) for (const p of EV.players) if (p.avatar) rememberAvatar(p.id, p.avatar);   // not joined yet: players is a count
  } catch (e) { EV = { err: e.message, code }; }
  notif = await notifications.status().catch(() => 'off');
  if (ui === 'event' || !quiet) { ui = 'event'; render(); }
}
async function joinEvent() {
  try { await rpc('brain_wager_join', { p_code: EV.code }); toast('You’re in! 🎉'); } catch (e) { toast(e.message); }
  openEvent(EV.code);
}
// 🔗 Someone opened the link with no account: they join as a 👤 guest with just a name (pinochle/js/account.js).
async function joinAsGuest() {
  const name = String(form.guestName ?? form.name ?? '').trim();
  if (name.length < 2) { NET.msg = 'Type your name first (2 letters or more).'; render(); return; }
  NET.busy = true; NET.msg = ''; render();
  try {
    await signInGuest(name);
    await rpc('brain_wager_join', { p_code: EV.code });
    NET.busy = false; toast(`You’re in, ${account.user.name}! 🎉`);
    openEvent(EV.code);
  } catch (e) { NET.busy = false; NET.msg = e.message; if (account.user) openEvent(EV.code); else render(); }
}
// 📨 Invite a whole 🏘️ group or picked friends (brain_wager_group.sql): the invite stays on their lists until it closes.
async function inviteGroup() {
  const ev = EV; if (!ev?.code) return;
  const send = async (args) => {
    const r = await rpc('brain_wager_invite', { p_code: ev.code, p_group: null, p_ids: null, ...args });
    (await import('../pinochle/js/friends.js')).pushInvites(r?.ids);
    return r;
  };
  const kind = ev.kind === 'tournament' ? 'tournament' : 'quiz';
  const { openInvite } = await import('../pinochle/js/friends.js');
  openInvite({ code: ev.code, game: GAME.folder, label: `${GAME.emoji} the ${GAME.name} ${kind}`,
    what: `Invite people to your ${kind} “${ev.name}”. It stays on their lists until it closes.`,
    groupNote: 'Everyone in the group gets a 🔔 notification (if they turned them on) and sees it in 💡 Quiz time on their home page until it closes.',
    through: { group: (id) => send({ p_group: id }), friends: (ids) => send({ p_ids: ids }) } });
}
async function createEvent() {
  if (!account.user) { toast('Sign in first.'); return; }
  const m = make, nr = m.kind === 'quiz' ? 1 : m.rounds;
  const open = m.kind === 'quiz' ? m.open : Math.min(m.open, m.every);
  NET.busy = true; render();
  try {
    const seen = await seenFor([account.user.id]);
    const all = E.pickQuestions(bankFor(m.level), m.n * nr, { seen, seed: Date.now() });
    const questions = [];
    for (let r = 0; r < nr; r++) questions.push(all.slice(r * m.n, (r + 1) * m.n).map((q) => ({ id: q.id, cat: q.cat, q: q.q, a: q.a })));
    const name = m.name.trim() || `${account.user.name}’s ${m.kind === 'quiz' ? 'quiz' : 'tournament'}`;
    const r = await rpc('brain_wager_create', { p: { name, kind: m.kind, level: m.level, n: m.n, secs: m.secs, rounds: nr, everyHours: m.kind === 'quiz' ? 0 : m.every, openHours: open, champ: m.champ, questions } });
    noteSeen(all.map((q) => q.id));
    NET.busy = false; make.name = '';
    await openEvent(r.code);
    toast('Made! Share the link so people can join. 📤');
  } catch (e) { NET.busy = false; toast(e.message); render(); }
}

// Playing a round: the database starts each question's clock when it's served.
async function playRound(roundId) {
  const r = EV.roundList.find((x) => x.id === roundId);
  AQ = { round: roundId, no: r?.no || 1, cur: null, rev: null, busy: true };
  ui = null; render();
  usageStart('start');
  await serveNext();
}
async function serveNext() {
  AQ.busy = true; AQ.rev = null; render();
  try {
    const s = await rpc('brain_wager_serve', { p_round: AQ.round });
    AQ.busy = false;
    if (s.closed) { toast('This round has closed.'); AQ = null; openEvent(EV.code); return; }
    if (s.done) { AQ.done = s.score; AQ.cur = null; render(); return; }
    AQ.cur = { ...s, endsAt: Date.now() + s.left, key: `${AQ.round}.${s.idx}` };
    draft = { key: AQ.cur.key, a: '', c: null };
    lastTick = 99999; render();   // so a question whose time already ran out (after a reload) is sent at once
    setTimeout(() => $('myAns')?.focus(), 80);
  } catch (e) { AQ.busy = false; AQ.err = e.message; render(); }
}
async function answerAsync(auto = false) {
  if (!AQ?.cur || AQ.busy) return;
  if (!auto) {
    if (!E.norm(draft.a)) { toast('Type an answer first! ✍️'); $('myAns')?.focus(); return; }
    if (draft.c == null) { toast('Pick how sure you are: tap a number. 🎯'); return; }
  }
  AQ.busy = true; render();
  try {
    const rv = await rpc('brain_wager_answer', { p_round: AQ.round, p_idx: AQ.cur.idx, p_answer: draft.a, p_conf: draft.c });
    AQ.rev = rv; AQ.busy = false; AQ.last = AQ.cur; AQ.cur = null;
    const me = rv.answers.find((x) => x.id === account.user.id);
    (me?.ok ? rightSound : wrongSound)();
    render();
  } catch (e) { AQ.busy = false; toast(e.message); render(); }
}
async function challengeAsync(round, idx, again) {
  try { await rpc('brain_wager_challenge', { p_round: round, p_idx: idx }); toast('Sent to the host to check. ⚖️'); } catch (e) { toast(e.message); }
  await again();
}
async function openReview(roundId) {
  uiBack = 'event'; ui = 'review'; reviewView = { loading: true, round: roundId }; render();
  try { reviewView = { round: roundId, list: await rpc('brain_wager_review', { p_round: roundId }) }; } catch (e) { reviewView = { err: e.message }; }
  render();
}
async function judgeAsync(round, player, idx, yes) {
  try { await rpc('brain_wager_judge', { p_round: round, p_player: player, p_idx: idx, p_yes: yes }); toast(yes ? 'It counts now. ✅' : 'Kept as it was.'); } catch (e) { toast(e.message); }
  openEvent(EV.code, { quiet: true });
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }
const place = (n) => ['🥇', '🥈', '🥉'][n - 1] || `#${n}`;
const seg = (opts, cur, a) => `<div class="seg">${opts.map((o) => { const [v, label] = Array.isArray(o) ? o : [o, String(o)]; return `<button class="${String(v) === String(cur) ? 'on' : ''}" data-a="${a}" data-v="${v}">${label}</button>`; }).join('')}</div>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function leftText(t) {
  const ms = Date.parse(t) - Date.now();
  if (ms <= 0) return 'now';
  const h = ms / 3600000;
  return h < 1 ? `${Math.max(1, Math.round(ms / 60000))} min` : h < 48 ? plural(Math.round(h), 'hour') : plural(Math.round(h / 24), 'day');
}
const asyncQ = () => !!(AQ && !S);

function render() {
  if (lesson) { /* 🎓 not counted */ } else if (S && !S.local && !watching()) usageGame(S.id, NET.mode === 'client' ? 'join' : 'start', 'online');
  else if (S) usageGame(S.id, 'start', 'solo');
  if (isHost() && S?.phase === 'over') logGameLength(GAME.folder, S.id, lengthGuess(S.cfg, S.players.length), S.startedAt, { skip: !!S.wasPaused });
  syncDraft();
  renderTop(); renderBar(); renderPlayers(); renderList(); renderModal(); renderMedia(); renderHostTools();
  if (lesson) coach.show(lessonTip()); else coach.close();
}

function renderTop() {
  $('roomTag').textContent = online() ? `🌐 ${NET.code}${NET.lost ? ' ⚠️' : ''}` : '';
  let t = '';
  if (S) {
    const r = S.rounds.length > 1 ? `Round ${S.round + 1} · ` : '';
    if (S.phase === 'q') {
      if (S.paused != null) t = '⏸️ Paused';
      else if (rolling()) t = '✨ Get ready…';
      else if (timeLeft() <= 0) t = '⏰ Time’s up!';
      else if (watching()) t = '👀 Watching: everyone is thinking…';
      else if (iLocked()) {
        const wait = E.waitingFor(S).filter((k) => k !== mySeat());
        t = wait.length ? `⏳ Waiting for ${wait.map((k) => esc(S.players[k].name)).join(', ')}` : '🔒 Locked in!';
      } else t = `${r}Question ${S.qi + 1} of ${E.nQ(S)}`;
    } else if (S.phase === 'reveal') t = `${r}Question ${S.qi + 1} of ${E.nQ(S)}`;
    else if (S.phase === 'roundEnd') t = `⭐ Round ${S.round + 1} done!`;
    else if (S.phase === 'over') t = '🏆 Game over!';
  } else if (asyncQ()) t = AQ.cur ? `Round ${AQ.no} · Question ${AQ.cur.idx + 1} of ${AQ.cur.n}` : `Round ${AQ.no}`;
  else if (NET.lobby) t = `🌐 Room ${esc(NET.code)}`;
  $('turnBox').innerHTML = t;
}

// The clock bar.
const clockKey = () => (asyncQ() ? `a|${AQ.cur?.key}` : `${S?.phase}|${qKey()}|${rolling()}|${iLocked()}|${timeLeft() > 0}|${S?.paused != null}`);
let barKey = '', wasRolling = false;
function renderBar() {
  const live = S && S.phase === 'q', aq = asyncQ() && AQ.cur;
  if (!live && !aq) { $('bar').innerHTML = ''; barKey = ''; return; }
  let btns = '';
  if (live) {
    if (isHost() && !rolling() && S.paused == null && timeLeft() > 0) btns += '<button class="btn gray small" data-a="endNow">⏹️ Stop timer</button><button class="btn gray small" data-a="more">➕ Time</button>';
    if (isLocal() && S.paused != null) btns += '<button class="btn go" data-a="resume">▶️ Keep playing</button>';
  }
  $('bar').innerHTML = `<div class="clock" id="clock"><div class="t"><span id="tleft"></span><small>${live ? `Question ${S.qi + 1} of ${E.nQ(S)}` : `Question ${AQ.cur.idx + 1} of ${AQ.cur.n}`}</small></div><div class="tbar"><i id="tbar"></i></div></div>${btns}`;
  barKey = clockKey();
  updateClock();
}
// Every quarter second: the clock, and the ticks near the end.
function updateClock() {
  const aq = asyncQ() && AQ.cur;
  if (!(S && S.phase === 'q') && !aq) return;
  if (clockKey() !== barKey) { renderTop(); renderBar(); renderList(); return; }
  if (!$('tbar')) return;
  const total = (aq ? AQ.cur.secs : S.cfg.secs) * 1000;
  const left = aq ? AQ.cur.endsAt - Date.now() : timeLeft(), roll = !aq && rolling();
  if (!aq && wasRolling && !roll) { beep([523, 784], 0.3); setTimeout(() => $('myAns')?.focus(), 50); }
  wasRolling = roll;
  $('tleft').textContent = roll ? fmt(total) : fmt(left);
  $('tbar').style.width = `${roll ? 100 : Math.max(0, Math.min(100, (100 * left) / total))}%`;
  $('clock').classList.toggle('hurry', !roll && left < 6000);
  const sec = Math.ceil(left / 1000);
  if (!roll && (aq || S.paused == null) && sec !== lastTick) {
    if (sec <= 5 && sec >= 1 && lastTick !== -1) beep([880], 0.08, 0.05);
    if (sec <= 0 && lastTick > 0) { beep([220, 196], 0.35, 0.1, 0.2); timeUp(); }
    lastTick = sec;
  }
}
function timeUp() {
  const el = $('myAns'); if (el) { el.readOnly = true; el.blur(); }
  if (asyncQ()) answerAsync(true); else sendDraft();
}

// Each live player: lock status and points so far.
function totalSoFar(k) { let t = 0; for (let r = 0; r <= Math.min(S.round, S.rounds.length - 1); r++) t += E.roundScore(S, k, r); return t; }
function renderPlayers() {
  if (!S || S.local) { $('players').innerHTML = ''; return; }
  wantAvatars(S.players.map((p) => p.userId));
  const me = mySeat();
  $('players').innerHTML = S.players.map((p, k) => {
    const st = p.out ? '🚫' : p.away ? '💤' : S.phase === 'q' ? (S.locked[k] ? '🔒' : '💭') : '';
    return `<div class="pl ${k === me ? 'me' : ''}"><span class="av" data-vid="${k}">${pAvatar(p)}</span><span class="nm">${esc(nameOf(k))}${mediaTags(p)}</span><span class="st">${st}</span><span class="sc">${totalSoFar(k)}</span></div>`;
  }).join('');
}

// The question on screen, with the answer box and the confidence numbers. Only redrawn when the question changes,
// so typing isn't interrupted.
let listKey = '';
function qCardHTML({ cat, text, label, used, n, live, wait, lockedText }) {
  const nums = Array.from({ length: n }, (_, i) => i + 1).map((c) => `<button class="cb ${used.has(c) ? 'used' : ''} ${draft.c === c ? 'on' : ''}" data-a="conf" data-v="${c}" ${used.has(c) || !live ? 'disabled' : ''} aria-label="${c} points">${c}</button>`).join('');
  if (lockedText) return `<div class="q"><span class="qc">${esc(E.catName(cat))}</span><div class="qn">${label}</div><div class="qt">${esc(text)}</div><div class="right" style="background:#1c7ed6">${lockedText}</div></div>`;
  return `<div class="q ${wait ? 'wait' : ''}"><span class="qc">${wait ? '❔' : esc(E.catName(cat))}</span><div class="qn">${label}</div>
    <div class="qt">${wait ? 'Get ready…' : esc(text)}</div>
    <input id="myAns" value="${esc(draft.a)}" maxlength="60" placeholder="${wait ? '' : 'Type your answer…'}" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="words" enterkeyhint="done" ${live ? '' : 'readonly'}>
    <div class="conf"><div class="lab">🎯 How sure are you?<small>Right = that many points. Each number once a round.</small></div><div class="confs">${nums}</div></div>
    <div class="lockrow"><button class="btn go" data-a="lock" ${live ? '' : 'disabled'}>🔒 Lock it in</button></div></div>`;
}
function renderList() {
  const box = $('list');
  if (asyncQ() && AQ.cur) {
    const c = AQ.cur, key = `a|${c.key}|${AQ.busy}`;
    if (key === listKey) return;
    listKey = key;
    box.innerHTML = qCardHTML({ cat: c.cat, text: c.q, label: `Round ${AQ.no} · Question ${c.idx + 1} of ${c.n}`, used: new Set(c.used || []), n: c.n, live: !AQ.busy });
    return;
  }
  if (asyncQ() && AQ.busy && !AQ.rev) { box.innerHTML = '<div class="q"><div class="qt">⏳</div><p class="hint">Getting your question…</p></div>'; listKey = 'busy'; return; }
  if (asyncQ() && AQ.err) { box.innerHTML = `<div class="q"><p class="note">${esc(AQ.err)}</p><button class="btn" data-a="backEvent">↩️ Back</button></div>`; listKey = 'err'; return; }
  if (S && S.phase === 'q' && watching()) {   // 👀 a watcher sees the question, not anyone's answer
    const wait = rolling() || S.paused != null, key = `w|${qKey()}|${wait}`;
    if (key === listKey) return;
    listKey = key;
    const q = E.curQ(S) || {};
    box.innerHTML = `<div class="q ${wait ? 'wait' : ''}"><span class="qc">${wait ? '❔' : esc(E.catName(q.cat))}</span><div class="qt">${wait ? 'Get ready…' : esc(q.q)}</div>
      <p class="hint">👀 You’re watching. Everyone’s answers show when time’s up.</p></div>`;
    return;
  }
  if (!S || S.phase !== 'q' || mySeat() == null) { box.innerHTML = ''; listKey = ''; return; }
  const live = canAnswer(), wait = rolling() || S.paused != null, me = mySeat();
  const d = S.drafts?.[me];
  const key = `${qKey()}|${live}|${wait}|${iLocked()}`;
  if (key === listKey) return;
  listKey = key;
  const q = E.curQ(S) || {};
  const locked = iLocked() ? `🔒 Locked in: <b>${esc(d?.a || draft.a)}</b> for 🎯 ${d?.c ?? draft.c}` : '';
  box.innerHTML = qCardHTML({ cat: q.cat, text: q.q, label: `${S.rounds.length > 1 ? `Round ${S.round + 1} · ` : ''}Question ${S.qi + 1} of ${E.nQ(S)}`, used: new Set(E.usedConf(S, me)), n: E.nQ(S), live, wait, lockedText: locked });
}
// Picking a number (or typing) changes only those bits, not the whole card.
function showConf() { document.querySelectorAll('.cb').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === draft.c)); }

/* ───────── overlay screens ───────── */
function renderModal() {
  let h = '', wide = false;
  const hold = isHost() ? (holding() ? holdPeople() : null) : S?.hold;
  if (ui === 'paused') h = pauseHTML({ saved: true, guests: pausedGuests }, null, () => '', esc);
  else if (S?.pause && online() && S.phase !== 'over' && (!watching() || S.pause.saved) && !(S.pause.no != null && pauseNoSeen === S.pause.at)) h = pauseHTML(S.pause, NET.seat, (k) => S.players[k]?.name || '', esc, { leave: 'continue', host: isHost() });
  else if (S && hold && !NET.lost) h = waitHTML(hold, NET.code, isHost(), esc);
  else if (ui === 'stats') h = statsHTML();
  else if (ui === 'help') h = helpHTML();
  else if (ui === 'practice') h = practiceHTML();
  else if (ui === 'create') h = createHTML();
  else if (ui === 'event') { h = eventHTML(); wide = true; }
  else if (ui === 'review') { h = reviewHTML(); wide = true; }
  else if (ui === 'confirmLeave') h = `${NAME_TAG}<h2>Leave the game?</h2><p>${isHost() ? (again.hostLeaveNote() || backup.note()) || 'You are the host, so the game ends for everyone.' : 'You can join again with the same code.'}</p>${S && S.phase !== 'over' && !watching() ? '<p>Need to go? <b>⏸️ Finish later</b> asks everyone, saves the game, and puts it at the top of the home page to finish another time.</p>' : ''}<div class="row"><button class="btn gray" data-a="close">↩️ Stay</button>${S && S.phase !== 'over' && !watching() ? '<button class="btn go" data-a="pauseAsk">⏸️ Finish later</button>' : ''}<button class="btn red" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmQuit') h = `${NAME_TAG}<h2>Stop this round?</h2><p>You can come back and finish it while it’s open. The clock on a question keeps going, so a question you leave counts as 0.</p><div class="row"><button class="btn gray" data-a="close">↩️ Keep playing</button><button class="btn red" data-a="quitRound">🚪 Stop for now</button></div>`;
  else if (ui === 'confirmNew') h = `${NAME_TAG}<h2>Start a new game?</h2><p>The game you are playing now will end.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="newGame">🆕 New game</button></div>`;
  else if (ui === 'confirmEnd') h = `${NAME_TAG}<h2>End this game?</h2><p>It won’t count, and you can’t pick it up again.</p><div class="row"><button class="btn gray" data-a="menu">↩️ No</button><button class="btn red" data-a="endLocal">🗑️ End it</button></div>`;
  else if (ui === 'menu' || (!S && !NET.lobby && !AQ)) { h = menuHTML(); }
  else if (!S && NET.lobby) h = (NET.lost && again.lostHTML(esc)) || lobbyHTML();
  else if (NET.lost) h = again.lostHTML(esc) || backup.lostHTML() || '<h2>⚠️ Lost the connection</h2><p>Trying to get back in…</p><div class="row"><button class="btn" data-a="reconnect">🔄 Reconnect</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>';
  else if (asyncQ() && (AQ.rev || AQ.done != null)) { h = asyncResultHTML(); wide = true; }
  else if (S && S.phase === 'q' && S.paused != null && isLocal()) h = `<h2>⏸️ Paused</h2><p>Question ${S.qi + 1} of ${E.nQ(S)} · ${fmt(S.paused.left)} seconds left</p><div class="row"><button class="btn go" data-a="resume">▶️ Keep playing</button></div>`;
  else if (S && S.phase !== 'q') { h = resultsHTML(); wide = true; }
  const m = $('modal');
  const screen = S && S.phase !== 'q' && !ui ? `res${S.round}.${S.qi}.${S.phase}` : asyncQ() && !ui ? `aq${AQ.rev?.idx}.${AQ.done}` : ui || '';
  const keepScroll = m.dataset.screen === screen ? m.scrollTop : 0;
  const focused = document.activeElement;
  if (focused && m.contains(focused) && focused.dataset.f && m.innerHTML.length && ui && ui === m.dataset.screen) {
    const f = focused.dataset.f;
    m.innerHTML = h;
    const again = m.querySelector(`[data-f="${f}"]`);
    if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { /* */ } }
  } else m.innerHTML = h;
  m.dataset.screen = screen;
  m.scrollTop = keepScroll;
  m.classList.toggle('wide', wide);
  $('overlay').classList.toggle('show', !!h);
}

// One player's answer to a question, in the list after it's shown.
function answerRow({ who, avatar, a, c, ok, pts, timeout, extra = '', vid = null }) {
  const text = String(a || '').trim();
  return `<div class="ans"><span class="who"><span class="av" style="font-size:22px"${vid != null ? ` data-vid="${vid}"` : ''}>${avatar}</span>${esc(who)}</span>
    <span class="w ${text ? '' : 'none'}">${text ? esc(text) : timeout ? '⏰ out of time' : '— no answer'}${c ? ` <span class="chip2">🎯${c}</span>` : ''}</span>
    <span class="res ${ok ? 'ok' : 'no'}">${ok ? `✅ +${pts}` : '❌ 0'}</span>${extra}</div>`;
}
const rightBox = (list) => `<div class="right">✅ ${esc(list?.[0] ?? '')}${list?.length > 1 ? `<small>Also counted: ${list.slice(1, 5).map(esc).join(', ')}</small>` : ''}</div>`;

// A table of standings: rows from E.standings(), names[seat], with each round's points when there's more than one.
function standTable(rows, nameAt, { rounds = 1, champ = 'total', meSeat = null, final = false, playedRounds = rounds } = {}) {
  const many = playedRounds > 1;
  const head = `<tr><th>Player</th>${many ? Array.from({ length: playedRounds }, (_, r) => `<th>R${r + 1}</th>`).join('') + '<th>⭐</th>' : ''}<th>${champ === 'drop' && final && many ? 'Counted' : 'Points'}</th></tr>`;
  const body = rows.map((x) => `<tr class="${final && x.place === 1 && x.counted > 0 ? 'win' : ''} ${x.seat === meSeat ? 'me' : ''}"><td>${place(x.place)} ${nameAt(x.seat)}</td>${many ? x.rounds.map((v) => `<td>${v}</td>`).join('') + `<td>${x.wins}</td>` : ''}<td><b>${champ === 'drop' && final && many ? x.counted : x.total}</b></td></tr>`).join('');
  return `<div class="standwrap"><table class="stand">${head}${body}</table></div>`;
}

// Live game: the answer to a question, a round's scores, and the end.
function resultsHTML() {
  const me = mySeat(), final = S.phase === 'over', R = S.round;
  const pill = online() && until && S.phase === 'reveal' ? '<div style="height:44px"></div>' : '';
  let h = pill;
  const boss = isBoss();
  const asked = S.challenges.filter((c) => c.status === 'asked');
  const checksHTML = (boss && asked.length) ? `<h3>⚖️ Answers to check</h3>${asked.map((c) => {
    const x = S.rounds[c.round].res[c.seat][c.qi], q = S.rounds[c.round].qs[c.qi];
    return `<div class="ans"><span class="w">${esc(nameOf(c.seat))}: “${esc(x.a)}”<small>${esc(q?.q || '')} · Right answer: ${esc(q?.a?.[0] || '')} · 🎯${x.c}</small></span>
      <span class="chk"><button class="btn go" data-a="judge" data-v="${c.seat}|${c.round}|${c.qi}|1">✅ Count it</button><button class="btn gray" data-a="judge" data-v="${c.seat}|${c.round}|${c.qi}|0">❌ No</button></span></div>`;
  }).join('')}` : '';
  if (S.phase === 'reveal') {
    const q = E.curQ(S);
    h += `<span class="qc" style="display:inline-block;background:rgba(0,0,0,.25);border-radius:12px;padding:4px 12px;font-weight:700;color:var(--muted)">${esc(E.catName(q.cat))}</span><h2>${esc(q.q)}</h2>${rightBox(q.a)}`;
    const order = S.players.map((_, k) => k).sort((a, b) => (b === me) - (a === me) || (S.rounds[R].res[b][S.qi]?.pts || 0) - (S.rounds[R].res[a][S.qi]?.pts || 0));
    for (const k of order) {
      const x = S.rounds[R].res[k][S.qi]; if (!x) continue;
      const ch = S.challenges.find((c) => c.seat === k && c.round === R && c.qi === S.qi);
      let extra = '';
      if (x.fixed) extra = '<span class="hint">⚖️ counted by the host</span>';
      else if (ch?.status === 'asked') extra = boss ? `<span class="chk"><button class="btn go" data-a="judge" data-v="${k}|${R}|${S.qi}|1">✅ Count it</button><button class="btn gray" data-a="judge" data-v="${k}|${R}|${S.qi}|0">❌ No</button></span>` : '<span class="hint">⚖️ asked the host</span>';
      else if (ch?.status === 'no') extra = '<span class="hint">⚖️ host said no</span>';
      else if (k === me && !x.ok && String(x.a || '').trim()) extra = `<button class="btn gray small" data-a="${S.local ? 'judge' : 'challenge'}" data-v="${S.local ? `${k}|${R}|${S.qi}|1` : `${R}|${S.qi}`}">⚖️ I was right</button>`;
      h += answerRow({ who: nameOf(k), avatar: pAvatar(S.players[k]), a: x.a, c: x.c, ok: x.ok, pts: x.pts, timeout: x.late && !String(x.a || '').trim(), extra, vid: k });
    }
    h += checksHTML.replace('⚖️ Answers to check', '⚖️ More answers to check');
    if (!S.local) {
      const st = E.standings(S.players.map((_, k) => [E.roundScore(S, k, R)]));
      h += `<h3>⭐ Round ${S.rounds.length > 1 ? R + 1 : ''} so far</h3>${standTable(st, (k) => esc(nameOf(k)), { meSeat: me })}`;
    } else h += `<p class="bigscore">${E.roundScore(S, 0, R)} <span class="hint">points so far, out of ${E.maxScore(E.nQ(S))}</span></p>`;
    const last = S.qi + 1 >= E.nQ(S);
    h += boss ? `<div class="row"><button class="btn go" data-a="next">${last ? (S.round + 1 < S.rounds.length ? '⭐ See the round’s scores' : '🏆 See who won') : '▶️ Next question'}</button>${isHost() && until ? '<button class="btn gray small" data-a="hold">✋ Wait</button>' : ''}${isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>`
      : '<p class="hint">⏳ Waiting for the host…</p>';
    return h;
  }
  const st = E.liveStandings(S);
  const nameAt = (k) => `<span class="av">${pAvatar(S.players[k])}</span> ${esc(nameOf(k))}`;
  if (S.phase === 'roundEnd') {
    h += `<h2>⭐ Round ${R + 1} of ${S.rounds.length} done!</h2>`;
    h += standTable(st, nameAt, { rounds: S.rounds.length, champ: S.cfg.champ, meSeat: me, playedRounds: R + 1 });
    h += checksHTML;
    h += boss ? `<div class="row"><button class="btn go" data-a="next">▶️ Start round ${R + 2}</button>${isHost() ? '<button class="btn gray small" data-a="people">👥 Players</button>' : ''}</div>` : '<p class="hint">⏳ Waiting for the host to start the next round…</p>';
    return h;
  }
  // over
  const champs = st.filter((x) => x.place === 1 && x.counted > 0);
  if (S.local) h += `<h2>🏁 All done!</h2><p class="bigscore">${st[0].total}</p><p class="hint">points out of ${E.maxScore(S.cfg.n) * S.rounds.length}</p>`;
  else h += `<h2>🏆 Game over!</h2>${champs.length ? `<div class="champ">👑 ${champs.map((x) => esc(nameOf(x.seat))).join(' & ')} ${champs.length === 1 && champs[0].seat !== me ? 'wins' : 'win'}!<small>${S.rounds.length > 1 ? `${champs[0].counted} points · ${plural(champs[0].wins, 'round')} won` : `${champs[0].total} points`}</small></div>` : ''}`;
  if (!S.local) h += standTable(st, nameAt, { rounds: S.rounds.length, champ: S.cfg.champ, meSeat: me, final: true });
  if (me != null) {
    const res = S.rounds.flatMap((r) => r.res[me] || []).filter(Boolean);
    h += `<p>✅ You got ${res.filter((x) => x.ok).length} of ${res.length} right.</p>`;
  }
  h += checksHTML;
  if (!watching()) h += reportNote() + (S.local ? '' : friendButton(S.players));   // 👀 a watcher has no stats and isn't one of the players
  if (isLocal()) h += '<div class="row"><button class="btn go" data-a="again">🔄 Play again</button><button class="btn gray" data-a="toMenu">☰ Menu</button></div>';
  else if (watching()) h += '<p class="hint">⏳ The host can start another game.</p><div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>';
  else h += again.html(esc) + (isHost() ? '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button><button class="btn gray" data-a="lobbyAgain">⚙️ Change settings</button></div>'
    : '<div class="row"><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>');
  return h;
}

// Take-your-time: the answer to the question I just played, and the end of my round.
function asyncResultHTML() {
  if (AQ.done != null && !AQ.rev) {
    return `<h2>🏁 Round ${AQ.no} done!</h2><p class="bigscore">${AQ.done}</p><p class="hint">points</p>
      <p>Everyone’s answers are in 📋 See answers. If the game marked one of yours wrong, tap ⚖️ I was right there and the host will check it.</p>
      <div class="row"><button class="btn go" data-a="backEvent">🏆 Standings</button><button class="btn gray" data-a="review" data-v="${esc(AQ.round)}">📋 See answers</button></div>`;
  }
  const rv = AQ.rev, me = account.user?.id;
  let h = `<span class="qc" style="display:inline-block;background:rgba(0,0,0,.25);border-radius:12px;padding:4px 12px;font-weight:700;color:var(--muted)">${esc(E.catName(rv.cat))}</span><h2>${esc(rv.q)}</h2>${rightBox(rv.right)}`;
  for (const x of rv.answers) {
    let extra = '';
    if (x.challenge === 'asked') extra = '<span class="hint">⚖️ asked the host</span>';
    else if (x.challenge === 'yes') extra = '<span class="hint">⚖️ counted by the host</span>';
    else if (x.challenge === 'no') extra = '<span class="hint">⚖️ host said no</span>';
    else if (x.id === me && !x.ok && String(x.answer || '').trim() && !x.timeout) extra = `<button class="btn gray small" data-a="achallenge" data-v="${rv.idx}">⚖️ I was right</button>`;
    h += answerRow({ who: x.id === me ? 'You' : x.name, avatar: avatarHTML(x.id, '🙂'), a: x.answer, c: x.conf, ok: x.ok, pts: x.pts, timeout: x.timeout, extra });
  }
  if (rv.answers.length === 1) h += '<p class="hint">You’re the first to answer this one. Other players’ answers show here once they play.</p>';
  const last = rv.idx + 1 >= rv.n;
  h += `<p class="hint">Your score so far: <b>${rv.score}</b></p><div class="row"><button class="btn go" data-a="anext" ${AQ.busy ? 'disabled' : ''}>${last ? '🏁 Finish' : '▶️ Next question'}</button></div>`;
  return h;
}

function accountHTML() {
  if (!account.enabled) return '';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button> Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="avatar">🎨 Avatar</button> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn small" data-a="showSignIn">🔑 Sign in</button><div class="hint" style="margin-top:4px">Same name and PIN as every James Games game. Needed to make a group challenge.</div></div>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your James Games account (the same one in every game)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
function mineHTML() {
  if (!account.user) return '';
  if (mine == null) return '<p class="hint">Loading your quizzes…</p>';
  if (!mine.length) return mineErr ? `<p class="hint">${esc(mineErr)}</p>` : '';
  return `<h3 class="left">📅 Yours</h3>${mine.map((x) => {
    const r = x.round;
    if (x.invited) {
      return `<div class="evrow"><span class="e" style="font-size:30px">📨</span><span class="w"><b>${esc(x.name)}</b><span>${esc(`${x.from} invited you to ${x.kind === 'tournament' ? 'a tournament' : 'a quiz'}${r?.status === 'open' ? ` · ${leftText(r.closesAt)} left` : ''}`)}</span></span>
        <button class="btn go small" data-a="openEvent" data-v="${esc(x.code)}">👀 See</button><button class="btn gray small" data-a="noThanks" data-v="${esc(x.code)}" aria-label="No thanks">✖</button></div>`;
    }
    let sub = x.settled ? '🏁 Finished' : !r ? '' : r.status === 'soon' ? `🔒 ${x.rounds > 1 ? `Round ${r.no} opens` : 'Opens'} ${when(r.opensAt)}`
      : r.answered >= x.n ? `✅ Done · ${x.rounds > 1 ? `round ${r.no} ` : ''}closes in ${leftText(r.closesAt)}` : `⏰ ${x.rounds > 1 ? `Round ${r.no}: ` : ''}${leftText(r.closesAt)} left to play`;
    const play = !x.settled && r && r.status === 'open' && r.answered < x.n;
    const go = x.checks ? `⚖️ Check ${x.checks}` : play ? '▶️ Play' : '👀 See';
    return `<button class="evrow" data-a="openEvent" data-v="${esc(x.code)}"><span class="e" style="font-size:30px">${x.kind === 'tournament' ? '🏆' : '📅'}</span><span class="w"><b>${esc(x.name)}</b><span>${esc(sub)}${x.isHost ? ' · you host it' : ` · by ${esc(x.host)}`}</span></span><span class="btn ${play || x.checks ? 'go' : 'gray'} small" style="display:grid;place-items:center">${go}</span></button>`;
  }).join('')}`;
}
function menuHTML() {
  const saved = !S && savedLocal();
  const inGame = isLocal() && S.phase !== 'over';
  return `<h2 class="title">${TITLE}</h2><p class="hint" style="font-size:17px">Answer trivia and bet on how sure you are!</p>
    ${inGame ? '<button class="big go" data-a="close">▶️ Back to the game<small>The clock is paused</small></button><div class="row" style="margin:8px 0 4px"><button class="btn gray small" data-a="askEnd">🗑️ End this game</button></div>' : ''}
    ${saved ? `<button class="big go" data-a="resume">▶️ Keep playing<small>Question ${saved.S.qi + 1} of ${saved.S.cfg.n}</small></button>` : ''}
    ${accountHTML()}
    ${account.user ? '' : `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`}
    <div class="menugrid">
      <button class="big go" data-a="host" ${NET.busy ? 'disabled' : ''}>🌐 Live game<small>Everyone plays at once, with a room code</small></button>
      <button class="big" data-a="practice">🙂 Practice<small>Play alone on this device</small></button>
    </div>
    ${pickCodeButton()}
    ${joinBox(form.code, NET.busy)}
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="grpbox">
      <h3 class="left">📬 Group challenge</h3>
      <p class="hint">For lots of people at once, like a class, a team at work or the family. Everyone plays when they can. Share one link anyone can join, or invite a whole 🏘️ group.</p>
      <div class="menugrid">
        <button class="big" data-a="make" data-v="quiz">📅 Quiz<small>One round, open 1 day to 2 weeks</small></button>
        <button class="big gold" data-a="make" data-v="tournament">🏆 Tournament<small>A round every day or week, with standings</small></button>
      </div>
      ${mineHTML()}
    </div>
    <div class="menugrid">
      <button class="big" data-a="stats">📊 Stats<small>${account.user ? 'Yours and your friends’' : 'Your friends’'}</small></button>
      <button class="big" data-a="help">❓ How to play<small>With an example</small></button>
      ${inGame ? '' : '<button class="big learn" data-a="learn" style="grid-column:1/-1;margin:0">🎓 Learn to play<small>3 questions with tips</small></button>'}
    </div>
    <div class="row"><a class="btn gray small" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>`;
}

// The host's choices for a live or practice game.
function liveSettingsHTML(c, edit, solo = false) {
  if (!edit) {
    return `<div class="settings">${settingsList([
      { label: '📚 Questions', value: optName(LEVELS, c.level), text: HELP.level },
      { label: '🔢 How many', value: `${c.n} a round`, text: HELP.n },
      { label: '⏱️ Time', value: optName(TIMES, c.secs), text: HELP.secs },
      { label: '🔁 Rounds', value: `${c.rounds}`, text: HELP.rounds },
      c.rounds > 1 ? { label: '👑 Champion', value: optName(CHAMPS, c.champ), text: HELP.champ } : null,
      { label: '⏭️ Next question', value: optName(NEXT_TIMES, c.next), text: HELP.next },
    ])}</div>`;
  }
  return `<div class="settings">
    <div class="step"><span>${tip('📚 Questions', HELP.level)}</span>${seg(LEVELS, c.level, 'cLevel')}</div>
    <div class="step"><span>${tip('🔢 How many', HELP.n)}</span>${seg(COUNTS, c.n, 'cN')}</div>
    <div class="step"><span>${tip('⏱️ Time', HELP.secs)}</span>${seg(TIMES, c.secs, 'cSecs')}</div>
    <div class="step"><span>${tip('🔁 Rounds', HELP.rounds)}</span>${seg(LIVE_ROUNDS, c.rounds, 'cRounds')}</div>
    ${c.rounds > 1 && !solo ? `<div class="step"><span>${tip('👑 Champion', HELP.champ)}</span>${seg(CHAMPS, c.champ, 'cChamp')}</div>` : ''}
    ${solo ? '' : `<div class="step"><span>${tip('⏭️ Next question', HELP.next)}</span>${seg(NEXT_TIMES, c.next, 'cNext')}</div>`}
  </div>`;
}
function practiceHTML() {
  return `<h2>🙂 Practice</h2><p>Play alone. Can you get every number’s worth?</p>${liveSettingsHTML(cfg, true, true)}
    <div class="row sticky"><button class="btn gray" data-a="menu">↩️ Back</button><button class="btn go" data-a="startLocal">▶️ Start!</button></div>`;
}
// ⏱ How long a live game takes with these settings: about 3 s to get ready, people use about 60% of the time, then the
// answer shows (the next-question time, or about 12 s until the host taps), and about 30 s of standings between rounds.
function lengthGuess(c, players) {
  const n = Math.max(2, players);
  const qSec = 3 + (c.secs || 60) * 0.6 + (c.next || 12) + 1;
  const minutes = ((c.rounds || 1) * ((c.n || 10) * qSec + 30)) / 60;
  return {
    minutes, players: n,
    key: `n=${c.n}|secs=${c.secs}|rounds=${c.rounds}|next=${c.next}`,
    how: `${c.rounds || 1} round${c.rounds > 1 ? 's' : ''} of ${c.n} questions, about ${Math.round(qSec)} seconds each with ${n} players, counting answering, looking at the answers and the standings.`,
  };
}
function lobbyHTML() {
  const L = NET.lobby, host = isHost(), c = NET.cfg;
  wantAvatars(L.map((x) => x.userId));
  const people = L.map((x, i) => `<div class="prow lob"><span class="av" data-vid="${i}" style="font-size:26px">${avatarHTML(x.userId, '🙂')}</span><span class="nm2">${esc(x.name)}${x.host ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${mediaTags(x)}</span></div>`).join('');
  return `${NAME_TAG}<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>${changeCodeButton()}
    <p>Others open <b>James Games</b>, tap <b>🔑 Join with a code</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="shareRoom">📤 Share link</button></div>
    <div style="margin:14px 0">${people}</div>
    ${NET.media ? `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>` : ''}
    ${watchLobbyHTML()}
    ${lobbyHelpButton()}${inviteButton(NET.code)}
    ${timeEstimate(GAME.folder, lengthGuess(c, Math.max(2, L.length)))}
    ${liveSettingsHTML(c, host)}
    ${host ? `<div class="row"><button class="btn go" data-a="startOnline" ${L.length >= 2 && !NET.busy ? '' : 'disabled'}>▶️ Start!</button></div>${L.length < 2 ? '<p class="hint">⏳ Waiting for someone to join…</p>' : ''}` : '<p class="hint">⏳ Waiting for the host to start…</p>'}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

// Making a take-your-time quiz or a tournament.
function createHTML() {
  const m = make, t = m.kind === 'tournament';
  const opens = OPEN_T.filter((o) => o[0] <= m.every);
  if (t && m.open > m.every) m.open = m.every;
  const nr = t ? m.rounds : 1, open = t ? m.open : m.open;
  const last = new Date(Date.now() + ((t ? m.every * (nr - 1) : 0) + open) * 3600000);
  return `<h2>${t ? '🏆 New tournament' : '📅 New quiz'}</h2>
    <p class="hint">${t ? 'A group challenge with several rounds that open on a schedule, like a weekly office quiz. Everyone plays each round when they can, and the standings add up to a champion.' : 'A group challenge: everyone plays it whenever they like before it closes, then sees how everyone did.'}</p>
    <div class="field"><b>Name</b><input data-f="mkName" value="${esc(m.name)}" maxlength="40" placeholder="${esc(`${account.user?.name || 'My'}’s ${t ? 'tournament' : 'quiz'}`)}"></div>
    <div class="settings">
      <div class="step"><span>${tip('📚 Questions', HELP.level)}</span>${seg(LEVELS, m.level, 'mLevel')}</div>
      <div class="step"><span>${tip('🔢 How many', HELP.n)}</span>${seg(COUNTS, m.n, 'mN')}</div>
      <div class="step"><span>${tip('⏱️ Time', HELP.secs)}</span>${seg(TIMES, m.secs, 'mSecs')}</div>
      ${t ? `<div class="step"><span>${tip('🔁 Rounds', 'How many rounds the tournament has. A round someone misses counts as 0.')}</span>${seg(T_ROUNDS, m.rounds, 'mRounds')}</div>
        <div class="step"><span>${tip('📆 New round', HELP.every)}</span>${seg(EVERY, m.every, 'mEvery')}</div>
        <div class="step"><span>${tip('⌛ Open for', HELP.open)}</span>${seg(opens, m.open, 'mOpen')}</div>
        <div class="step"><span>${tip('👑 Champion', HELP.champ)}</span>${seg(CHAMPS, m.champ, 'mChamp')}</div>`
      : `<div class="step"><span>${tip('⌛ Open for', HELP.open)}</span>${seg(OPEN_Q, m.open, 'mOpen')}</div>`}
    </div>
    <p class="hint">${t ? `Round 1 opens as soon as you make it. The last round closes ${when(last)}.` : `It opens now and closes ${when(last)}.`} Then send one link to everyone, or invite a whole group.</p>
    <div class="row sticky"><button class="btn gray" data-a="menu">↩️ Back</button><button class="btn go" data-a="createEvent" ${NET.busy ? 'disabled' : ''}>${NET.busy ? '⏳ Making it…' : '✅ Make it'}</button></div>`;
}

// One quiz or tournament: its rounds, standings, players, invites, and the host's ⚖️ checks.
function eventHTML() {
  const v = EV || {};
  const back = '<button class="btn gray" data-a="toMenu">↩️ Back</button>';
  if (v.loading) return `${NAME_TAG}<p class="hint">Loading…</p><div class="row">${back}</div>`;
  if (v.needSignIn) {
    const p = v.peek, t = p?.kind === 'tournament';
    const top = p ? `<h2>${t ? '🏆' : '📅'} ${esc(p.name)}</h2><p>${t ? 'A tournament' : 'A quiz'} by <b>${esc(p.host)}</b> · ${plural(p.players, 'player')} so far</p>
      <p class="hint">${t ? `${p.rounds} rounds · ` : ''}${p.n} questions · ${optName(TIMES, p.secs)} each · ${optName(LEVELS, p.level)}</p>` : `<h2>📬 A group challenge</h2>`;
    if (p?.settled) return `${NAME_TAG}${top}<p class="note">This one is over.</p><div class="row">${back}</div>`;
    return `${NAME_TAG}${top}
      ${form.showSignIn ? accountHTML() : `<div class="field"><b>Your name</b><input data-f="guestName" value="${esc(form.guestName || form.name)}" maxlength="20" placeholder="Name" autocapitalize="words"></div>
      <div class="row"><button class="btn go" data-a="joinGuest" ${NET.busy ? 'disabled' : ''}>${NET.busy ? '⏳ One moment…' : '▶️ Join as a guest'}</button></div>
      ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
      <p class="hint">Just a name, kept on this device. You can make a free account later and keep your scores.</p>
      <div class="row"><button class="btn gray small" data-a="showSignIn">🔑 I have an account</button></div>`}
      <div class="row">${back}</div>`;
  }
  if (v.err) return `${NAME_TAG}<p class="note">${esc(v.err)}</p><div class="row"><button class="btn" data-a="openEvent" data-v="${esc(v.code)}">🔄 Try again</button>${back}</div>`;
  if (v.missing) return `${NAME_TAG}<h2>😕 No quiz with code ${esc(v.code)}</h2><p>Check the code. The host may have deleted it.</p><div class="row">${back}</div>`;
  const t = v.kind === 'tournament';
  const what = `${t ? `${v.rounds} rounds · ` : ''}${v.n} questions · ${optName(TIMES, v.secs)} each · ${optName(LEVELS, v.level)}`;
  if (!v.joined) {
    return `${NAME_TAG}<h2>${t ? '🏆' : '📅'} ${esc(v.name)}</h2><p>${t ? 'A tournament' : 'A quiz'} by <b>${esc(v.host)}</b> · ${plural(v.players, 'player')} so far</p><p class="hint">${what}</p>
      ${v.invitedBy ? `<p>📨 <b>${esc(v.invitedBy)}</b> invited you.</p>` : ''}
      ${v.settled ? '<p class="note">This one is over.</p>' : `<div class="row"><button class="btn go" data-a="joinEvent">✅ Join</button></div>`}<div class="row">${back}${v.invitedBy && !v.settled ? `<button class="btn gray small" data-a="noThanks" data-v="${esc(v.code)}">✖ No thanks</button>` : ''}</div>`;
  }
  const me = account.user?.id;
  let h = `${NAME_TAG}<h2>${t ? '🏆' : '📅'} ${esc(v.name)}</h2><p class="hint">${t ? 'Tournament' : 'Quiz'} by ${v.isHost ? 'you' : esc(v.host.name)} · ${what}</p>${guestNote()}`;
  const invites = v.settled ? '' : `<h3 class="left">📨 Invite people</h3>
    <div class="evrow"><span class="w"><b>🔗 One link for everyone</b><span>Anyone who opens it can join, with their account or as a guest. Or they type the code <b style="color:#ffe066;letter-spacing:2px;display:inline">${esc(v.code)}</b> in 🔑 Got a room code?</span></span><button class="btn small" data-a="shareEvent">📤 Share</button></div>
    ${account.user?.guest ? '' : `<div class="evrow"><span class="w"><b>🏘️ A group, or friends</b><span>Each one gets a 🔔 and sees it on their home page until it closes.</span></span><button class="btn small" data-a="inviteGroup">📨 Invite</button></div>`}`;
  if ((v.players || []).length <= 1) h += invites;
  // standings
  const players = v.players || [];
  const opened = (v.roundList || []).filter((r) => r.status !== 'soon').length;
  const scores = players.map((p) => (v.scores?.[p.id] || []).slice(0, Math.max(1, opened)));
  const st = E.standings(scores, { champ: v.champ, finished: v.settled });
  if (v.settled && v.champions?.length) {
    const names = players.filter((p) => v.champions.includes(p.id)).map((p) => (p.id === me ? 'You' : esc(p.name)));
    const top = st[0];
    h += `<div class="champ">👑 ${names.join(' & ')} ${names.length === 1 && v.champions[0] !== me ? 'is' : 'are'} the champion${names.length > 1 ? 's' : ''}!<small>${t ? `${top.counted} points · ${plural(top.wins, 'round')} won` : `${top.total} points`}</small></div>`;
  } else if (v.settled) h += '<p class="note">🏁 It’s over.</p>';
  // rounds
  h += `<h3 class="left">${t ? '🔁 Rounds' : '📝 The quiz'}</h3>`;
  for (const r of v.roundList || []) {
    const label = t ? `Round ${r.no}` : 'Quiz';
    const doneR = r.answered >= v.n;
    let sub, btn = '';
    if (r.status === 'soon') sub = `🔒 Opens ${when(r.opensAt)}`;
    else if (r.status === 'open') {
      sub = doneR ? `✅ You scored ${r.myScore} · ${r.finished} done · closes ${when(r.closesAt)}` : `⏰ ${leftText(r.closesAt)} left · ${r.finished} done so far`;
      btn = doneR ? `<button class="btn gray small" data-a="review" data-v="${esc(r.id)}">📋 Answers</button>`
        : `<button class="btn go" data-a="play" data-v="${esc(r.id)}">▶️ ${r.answered ? `Keep going (${r.answered}/${v.n})` : 'Play'}</button>`;
    } else {
      sub = `Closed · ${r.answered ? `you scored ${r.myScore}` : 'you didn’t play (0)'} · ${r.finished} finished`;
      btn = `<button class="btn gray small" data-a="review" data-v="${esc(r.id)}">📋 Answers</button>`;
    }
    h += `<div class="evrow"><span class="w"><b>${label}</b><span>${esc(sub)}</span></span>${btn}</div>`;
  }
  // ⚖️ checks for the host
  if (v.isHost && (v.checks?.length || v.waitingChecks)) {
    h += '<h3 class="left">⚖️ Answers to check</h3>';
    if (!v.checks.length) h += '<p class="hint">Someone asked you to check an answer. Finish that round yourself first, then it shows here.</p>';
    for (const c of v.checks) {
      h += `<div class="ans"><span class="w">${esc(c.name)}: “${esc(c.answer)}”<small>${t ? `Round ${c.no}, ` : ''}question ${c.idx + 1}: ${esc(c.q)} · Right answer: ${esc(c.right)} · 🎯${c.conf}</small></span>
        <span class="chk"><button class="btn go" data-a="ajudge" data-v="${esc(c.round)}|${esc(c.player)}|${c.idx}|1">✅ Count it</button><button class="btn gray" data-a="ajudge" data-v="${esc(c.round)}|${esc(c.player)}|${c.idx}|0">❌ No</button></span></div>`;
    }
    if (v.checks.length && v.waitingChecks > v.checks.length) h += '<p class="hint">More are waiting in rounds you haven’t finished yet.</p>';
  }
  h += `<h3 class="left">🏆 Standings</h3>${standTable(st, (k) => `<span class="av">${avatarHTML(players[k].id, '🙂')}</span> ${players[k].id === me ? 'You' : esc(players[k].name)}`, { rounds: v.rounds, champ: v.champ, meSeat: players.findIndex((p) => p.id === me), final: v.settled, playedRounds: Math.max(1, opened) })}`;
  h += `<p class="hint">${t ? (v.champ === 'drop' ? 'The champion has the most points with each player’s lowest round left out. ' : 'The champion has the most points over all the rounds. ') + 'A tie goes to whoever won the most rounds (⭐). A missed round is 0.' : 'Anyone who hasn’t played yet shows 0.'}</p>`;
  // invite
  if ((v.players || []).length > 1) h += invites;
  if (notif === 'off') h += '<div class="row"><button class="btn gray small" data-a="notifOn">🔔 Tell me when a round is ready</button></div>';
  else if (notif === 'install') h += '<p class="hint">🔔 Tip: add James Games to your Home Screen to get a buzz when a new round is ready.</p>';
  h += `<p class="hint">👥 ${players.map((p) => esc(p.name)).join(', ')}</p>`;
  h += `<div class="row">${back}${v.isHost ? `<button class="btn red small" data-a="delEvent">${delArm ? '🗑️ Tap again to delete' : '🗑️ Delete'}</button>` : '<button class="btn gray small" data-a="leaveEvent">🚪 Leave</button>'}</div>`;
  return h;
}
let delArm = 0;

// Every answer to a round: mine, the right one and everyone else's.
function reviewHTML() {
  const v = reviewView || {};
  const back = '<button class="btn gray" data-a="backEvent">↩️ Back</button>';
  if (v.loading) return '<p class="hint">Loading…</p>';
  if (v.err) return `<p class="note">${esc(v.err)}</p><div class="row">${back}</div>`;
  const me = account.user?.id;
  let h = `<h2>📋 Answers</h2>${v.list.length ? '' : '<p>Play the round first, then the answers show here.</p>'}`;
  for (const rv of v.list) {
    h += `<div class="rvq"><h4>${rv.idx + 1}. ${esc(rv.q)}</h4>${rightBox(rv.right)}`;
    for (const x of rv.answers) {
      let extra = '';
      if (x.challenge === 'asked') extra = '<span class="hint">⚖️ asked the host</span>';
      else if (x.challenge === 'yes') extra = '<span class="hint">⚖️ counted</span>';
      else if (x.challenge === 'no') extra = '<span class="hint">⚖️ host said no</span>';
      else if (x.id === me && !x.ok && String(x.answer || '').trim() && !x.timeout) extra = `<button class="btn gray small" data-a="rchallenge" data-v="${rv.idx}">⚖️ I was right</button>`;
      h += answerRow({ who: x.id === me ? 'You' : x.name, avatar: avatarHTML(x.id, '🙂'), a: x.answer, c: x.conf, ok: x.ok, pts: x.pts, timeout: x.timeout, extra });
    }
    h += '</div>';
  }
  return h + `<div class="row">${back}</div>`;
}

const pct = (x) => (x == null ? '—' : `${x}%`);
const day = (t) => (t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
function statsHTML() {
  const v = statsView || {};
  const backBtn = '<button class="btn gray" data-a="back">↩️ Back</button>';
  let h = '<h2>📊 Stats</h2>';
  if (v.loading) return h + `<p class="hint">Loading…</p><div class="row">${backBtn}</div>`;
  if (v.err) return h + `<p class="note">${esc(v.err)}</p><div class="row">${backBtn}</div>`;
  const d = v.d;
  if (d) {
    const s = d.summary, meNow = account.user?.id === d.user.id;
    h += `<h3>${esc(d.user.name)}${meNow ? ' (you)' : ''}</h3>`;
    if (!s.games) h += '<p class="hint">No finished games yet.</p>';
    else {
      h += `<div class="statgrid">
        <div class="stat"><b>${s.wins} / ${s.vsGames}</b><span>🏆 games won (${pct(s.winPct)})</span></div>
        <div class="stat"><b>${s.titles}</b><span>👑 tournaments won</span></div>
        <div class="stat"><b>${s.correct}</b><span>✅ right answers (${pct(s.rightPct)})</span></div>
        <div class="stat"><b>${s.perfect}</b><span>💯 perfect rounds</span></div>
        <div class="stat"><b>${s.bestScore}</b><span>⭐ best round</span></div>
        <div class="stat"><b>${s.games}</b><span>🎮 games and rounds played</span></div>
      </div>`;
      if (d.recent.length) {
        h += '<h4>Recent games</h4><table class="stable"><tr><th>Date</th><th>Place</th><th>Score</th><th>Players</th></tr>'
          + d.recent.map((r) => `<tr><td>${day(r.ended_at)} ${r.kind === 'round' ? '📅' : r.kind === 'live' ? '🌐' : '🙂'}</td><td>${r.players === 1 ? '—' : place(r.place)}</td><td>${r.score}</td><td style="text-align:left">${r.event ? `${esc(r.event)}: ` : ''}${r.table.map((p) => esc(p.name)).join(', ')}</td></tr>`).join('') + '</table>';
      }
    }
  } else if (account.enabled) h += '<p class="hint">🔑 Sign in from the menu to get your own stats.</p>';
  h += '<h4>You and your friends</h4><table class="stable"><tr><th>Player</th><th>Wins</th><th>👑</th><th>✅</th></tr>'
    + ((v.lb || []).map((p) => `<tr><td><button class="link" data-a="statsOf" data-v="${esc(p.id)}">${esc(p.name)}</button></td><td>${p.wins} / ${p.vsGames}</td><td>${p.titles}</td><td>${p.correct}</td></tr>`).join('') || '<tr><td colspan="4" class="hint">Nobody has finished a game yet.</td></tr>') + '</table>';
  h += `<div class="row">${d && account.user && d.user.id !== account.user.id ? '<button class="btn gray" data-a="stats">🙂 My stats</button>' : ''}${backBtn}</div>`;
  return h;
}

function helpHTML() {
  return `<div class="help">${NAME_TAG}<h2 style="text-align:center">❓ How to play ${GAME.name}</h2>
  <p>💬 Questions show <b>one at a time</b>. Type your answer before the time runs out. Close spellings count!</p>
  <p>🎯 For each question, also pick <b>how sure you are</b>: a number from 1 up to the number of questions. If you’re right, you get that many points. If you’re wrong, you get 0.</p>
  <p>☝️ You can use each number <b>only once</b> a round, so save your big numbers for the questions you’re sure about!</p>
  <div class="ex">🌊 <b>What is the largest ocean on Earth?</b><br>You’re sure it’s the Pacific, so you pick 🎯 10. Right: +10!<br>🎻 <b>How many strings does a violin have?</b><br>Not so sure… you pick 🎯 2. You say 5: wrong, but you only lose out on 2.</div>
  <p>⏰ Out of time? Whatever you typed counts, and you use your smallest number left.</p>
  <p>👀 After each question you see the right answer and everyone’s answers.</p>
  <h3>⚖️ I was right!</h3>
  <p>If the game marked your answer wrong but you think it’s right, tap <b>⚖️ I was right</b>. The host checks it (after they’ve played that round), and if they say yes, it counts.</p>
  <h3>🎮 Ways to play</h3>
  <p>🌐 <b>Live:</b> everyone plays at the same time with a room code, and sees the scores after every question.</p>
  <p>📬 <b>Group challenge:</b> for lots of people, and everyone plays whenever they like before it closes. Send one link that anyone can join (with an account, or as a guest with just a name), or invite a whole 🏘️ group or some friends, who each get a 🔔 and see it on their home page.</p>
  <p>📅 <b>Quiz:</b> one round, open from 1 day to 2 weeks.</p>
  <p>🏆 <b>Tournament:</b> several rounds that open on a schedule (like one a week), good for a club or a team at work. The standings add up, and a champion is crowned at the end. A round you miss counts as 0.</p>
  <p>🙂 <b>Practice:</b> play alone.</p>
  <div class="row"><button class="btn go" data-a="close">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
const needAccount = () => { if (account.user) return false; form.showSignIn = true; ui = 'menu'; NET.msg = 'Sign in (or make a free account) first.'; render(); return true; };
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'conf': {
      if (asyncQ() ? !AQ.cur || AQ.busy : !canAnswer()) return;
      draft.c = draft.c === n ? null : n; showConf();
      if (!asyncQ()) draftChanged();
      return;
    }
    case 'lock': if (asyncQ()) answerAsync(); else lockIn(); return;
    case 'endNow': send({ t: 'endNow' }); return;
    case 'more': send({ t: 'more' }); return;
    case 'hold': send({ t: 'hold' }); return;
    case 'next': send({ t: 'next' }); return;
    case 'people': tools.open(); return;
    case 'challenge': { const [r, qi] = v.split('|').map(Number); send({ t: 'challenge', r, qi }); toast('Sent to the host to check. ⚖️'); return; }
    case 'judge': { const [seat, r, qi, yes] = v.split('|').map(Number); send({ t: 'judge', seat, r, qi, yes: !!yes }); return; }
    // take-your-time
    case 'achallenge': return challengeAsync(AQ.round, n, async () => { try { AQ.rev = await rpc('brain_wager_reveal', { p_round: AQ.round, p_idx: n }); } catch (e) { /* */ } render(); });
    case 'rchallenge': return challengeAsync(reviewView.round, n, () => openReview(reviewView.round));
    case 'ajudge': { const [r, p, idx, yes] = v.split('|'); return judgeAsync(r, p, +idx, yes === '1'); }
    case 'anext': if (AQ) serveNext(); return;
    case 'backEvent': AQ = null; ui = 'event'; openEvent(EV?.code || ''); return;
    case 'play': return playRound(v);
    case 'review': return openReview(v);
    case 'openEvent': return openEvent(v);
    case 'joinEvent': return joinEvent();
    case 'joinGuest': return joinAsGuest();
    case 'inviteGroup': return inviteGroup();
    case 'noThanks':
      try { await rpc('brain_wager_invite_dismiss', { p_code: v }); toast('Okay, it’s off your list.'); } catch (e) { toast(e.message); return; }
      if (ui === 'event') { act('toMenu'); return; }
      loadMine(); return;
    case 'shareEvent': return share(EV.name, `Play my ${GAME.name} ${EV.kind === 'tournament' ? 'tournament' : 'quiz'} “${EV.name}”! Code ${EV.code}`, evLink(EV.code));
    case 'shareRoom': return share(GAME.name, `Join my ${GAME.name} game! Room code ${NET.code}`, linkTo({ join: NET.code }));
    case 'notifOn':
      try { notif = await notifications.enable('trivia'); toast('🔔 You’ll get a buzz when a round is ready.'); } catch (e) { toast(e.message); notif = await notifications.status().catch(() => 'off'); }
      render(); return;
    case 'delEvent':
      if (!delArm || Date.now() - delArm > 4000) { delArm = Date.now(); render(); setTimeout(() => { delArm = 0; if (ui === 'event') render(); }, 4000); return; }
      delArm = 0;
      try { await rpc('brain_wager_delete', { p_event: EV.id }); toast('Deleted.'); EV = null; setURL({}); ui = 'menu'; loadMine(); render(); } catch (e) { toast(e.message); }
      return;
    case 'leaveEvent':
      try { await rpc('brain_wager_leave', { p_event: EV.id }); toast('You left it.'); EV = null; setURL({}); ui = 'menu'; loadMine(); render(); } catch (e) { toast(e.message); }
      return;
    case 'make': if (needAccount()) return; make.kind = v; ui = 'create'; render(); return;
    case 'createEvent': return createEvent();
    case 'mLevel': make.level = v; render(); return;
    case 'mN': make.n = n; render(); return;
    case 'mSecs': make.secs = n; render(); return;
    case 'mRounds': make.rounds = n; render(); return;
    case 'mEvery': { const wasFull = make.open >= make.every; make.every = n; if (wasFull || make.open > n) make.open = n; render(); return; }
    case 'mOpen': make.open = n; render(); return;
    case 'mChamp': make.champ = v; render(); return;
    // live and practice settings
    case 'cLevel': case 'cN': case 'cSecs': case 'cRounds': case 'cChamp': case 'cNext': {
      if (online() && !isHost()) return;
      const c = online() ? NET.cfg : cfg;
      if (a === 'cLevel') c.level = v; else if (a === 'cChamp') c.champ = v;
      else c[{ cN: 'n', cSecs: 'secs', cRounds: 'rounds', cNext: 'next' }[a]] = n;
      if (!online()) saveCfg(cfg);
      if (isHost()) pump(); else render();
      return;
    }
    case 'learn': rememberName(); startLesson(); return;
    case 'practice':
      if ((isLocal() && S.phase !== 'over') || savedLocal()) { ui = 'confirmNew'; render(); return; }
      rememberName(); ui = 'practice'; render(); return;
    case 'newGame': endLocal(); ui = 'practice'; render(); return;
    case 'startLocal': rememberName(); startLocal(); return;
    case 'again': ui = null; S = null; startLocal(); return;
    case 'askEnd': ui = 'confirmEnd'; render(); return;
    case 'endLocal': endLocal(); return;
    case 'resume': if (isLocal()) { ui = null; resumeClock(); } else resumeLocal(); return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': lastReport = ''; backToLobby(); return;
    case 'host': rememberName(); if (isLocal()) { save(); S = null; } hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'watch':
      rememberName();
      if (String(form.code || '').replace(/[^A-Za-z0-9]/g, '').length === 6) { joinGame(form.code); return; }   // a quiz: just open it
      joinGame(form.code, true); return;
    case 'reconnect': { retries = 0; clearTimeout(retryTimer); const q = new URLSearchParams(location.search); joinGame(NET.code || q.get('join') || q.get('watch'), NET.watching || (!NET.code && !!q.get('watch'))); return; }
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'leave': clearTimeout(retryTimer); again.leave(() => backup.leave(() => { leaveOnline(); loadMine(); })); return;
    case 'quitRound': ui = 'event'; AQ = null; openEvent(EV.code); return;
    case 'pauseAsk': case 'pauseYes': ui = null; send({ t: 'pause', ok: true }); render(); return;
    case 'pauseNo':
      if (isHost() && S?.pause?.failed) { S.pause = null; pump(); return; }
      send({ t: 'pause', ok: false }); return;
    case 'goNow': if (isHost() && S) { S.goNow = true; pump(); } return;
    case 'pauseLeave':
      if (NET.mode === 'client') { send({ t: 'pause', leave: true }); setTimeout(() => { clearTimeout(retryTimer); leaveOnline(); }, 300); } else { ui = null; backup.leave(() => leaveOnline()); }
      return;
    case 'pauseOk': pauseNoSeen = S?.pause?.at || 0; render(); return;
    case 'help': if (ui !== 'help') uiBack = ui; ui = 'help'; render(); return;
    case 'mic': return toggleMedia('mic');
    case 'cam': return toggleMedia('cam');
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'close':
      ui = uiBack && uiBack !== 'help' ? uiBack : null; uiBack = null;
      if (ui === 'menu' && (S || NET.lobby || AQ)) ui = null;
      if (!ui && isLocal()) resumeClock();
      render(); return;
    case 'back': ui = uiBack || ((S || NET.lobby || AQ) ? null : 'menu'); uiBack = null; if (!ui && isLocal()) resumeClock(); render(); return;
    case 'menu': ui = 'menu'; render(); return;
    case 'toMenu':
      ui = 'menu'; AQ = null; NET.msg = '';
      if (S?.phase === 'over' && isLocal()) { localStorage.removeItem(LOCAL_KEY); S = null; }
      if (EV) { EV = null; setURL({}); }
      loadMine(); render(); return;
    case 'stats': openStats(account.user?.id || null); return;
    case 'statsOf': openStats(v); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; NET.msg = ''; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try {
        await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = ''; toast(`Hi ${account.user?.name}! 👋`); flushPending(); loadMine();
        if (EV?.needSignIn) { openEvent(EV.code); return; }
      } catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; mine = null; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'myAns') {
    if (asyncQ() ? !AQ.cur : !canAnswer()) return;
    draft.a = t.value.slice(0, 60);
    if (!asyncQ()) draftChanged();
    if (lesson) coach.show(lessonTip());
    return;
  }
  const f = t.dataset.f;
  if (f === 'mkName') { make.name = t.value; return; }
  if (f === 'guestName') { form.guestName = t.value; return; }
  if (f) form[f] = f === 'code' ? t.value.toUpperCase() : t.value;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (t.id === 'myAns') { e.preventDefault(); if (draft.c == null) { toast('Now tap a number: how sure are you? 🎯'); t.blur(); return; } act('lock'); return; }
});
$('helpBtn').onclick = () => { if (isLocal()) pauseLocal(); act('help'); };
$('micBtn').onclick = () => act('mic');
$('camBtn').onclick = () => act('cam');
$('menuBtn').onclick = () => {
  if (lesson) { coach.exit(); return; }
  NET.msg = '';
  if (online()) { ui = 'confirmLeave'; render(); return; }
  if (asyncQ()) { if (AQ.cur) { ui = 'confirmQuit'; render(); } else act('backEvent'); return; }
  if (isLocal()) pauseLocal();
  if (ui === 'event' || ui === 'create' || ui === 'review') { act('toMenu'); return; }
  ui = 'menu'; render();
};
onAvatars(() => render());
addEventListener('resize', () => { renderPlayers(); renderModal(); });
addEventListener('pagehide', () => { if (isLocal()) { if (canAnswer() && draft.key === qKey()) E.setDraft(S, 0, draft.a, draft.c); save(); } try { NET.net?.close(); } catch (e) { /* */ } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && isLocal()) { pauseLocal(); render(); }
  if (!document.hidden && ui === 'event' && EV?.code) openEvent(EV.code, { quiet: true });
  if (!document.hidden && ui === 'menu') loadMine();
});

// Start: re-open a room after the host reloads, open a quiz from its link, join a room, or show the menu.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY);
const linkCode = (q.get('t') || q.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const toOpen = roomToOpen();   // a game night's room, or the waiting room this tab was hosting
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') backup.reopen(savedOnline.online.code, (h) => hostGame(savedOnline, null, h));
else if (toOpen) openRoom(toOpen, { net: NET, host: (t) => hostGame(null, t), join: joinGame });
else if (q.get('resume')) { ui = 'menu'; render(); resumeFromList(q.get('resume')); }
else if (linkCode.length === 6) openEvent(linkCode);
else if (q.get('join')) {
  form.code = linkCode;
  if (myName()) joinFromLink(form.code, { net: NET, join: joinGame, render }); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else if (q.get('watch')) {   // 👀 a watch link
  form.code = q.get('watch').toUpperCase();
  if (myName()) joinGame(form.code, true); else { NET.msg = 'Type your name, then tap 👀 Watch.'; render(); }
} else render();
verify().then(() => { render(); flushPending(); loadMine(); }).catch(() => {});
window.__bw = { get S() { return S; }, NET, E, act, get ui() { return ui; }, get AQ() { return AQ; }, get EV() { return EV; }, get draft() { return draft; }, get lesson() { return lesson; } };
