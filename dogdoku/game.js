// Sudogku: find the hidden dogs. Puzzles and progress sums are in engine.js, the dog pictures in dogs.js.
// Sign-in and avatars use Pinochle's shared code, so one account works in every game.
// Dog Path progress is saved on this device and sent to Supabase (dogdoku/supabase/dogdoku.sql).
import { MISS, timeTag, timeSay, groupTag, timesCard } from '../pinochle/js/leveltimes.js';
import { account, signIn, signOut, verify, supabaseClient as sb } from '../pinochle/js/account.js';
import { avatarHTML, wantAvatars, onAvatars, openAvatarBuilder } from '../pinochle/js/avatar.js';
import { BREEDS, BREED_BY_ID, dogSVG } from './dogs.js';
import { usageStart, noteWay, lastWay, scrollToLast } from '../pinochle/js/usage.js';
import { placeHTML } from '../pinochle/js/place.js';
import { gameNameTag } from '../pinochle/js/gamename.js';
// 🎓 Learn to play: a coached puzzle (shared box: pinochle/js/coach.js).
import '../pinochle/js/coach.js';

const D = window.Sudogku;
const KEY = 'dogdoku.v1';
const HINTS = 2;  // sniffs per level
const LIVES = 3;
// Pen colors, one per pen (up to 12: the last two are for 11×11 and 12×12 yards).
const PEN = ['#9be08f', '#8fcfff', '#ffc27a', '#cfa8ff', '#fff07a', '#ffa8c5', '#7fe8d6', '#e0c49a', '#ff9f8f', '#dcdde3', '#c3f25c', '#a5b4ff'];
const DIFF_COLORS = { easy: '#2f9e44', medium: '#f08c00', hard: '#e03131', ultra: '#7048e8', giant: '#0c8599' };
const DIFF_EMOJI = { easy: '🐶', medium: '🐕', hard: '🦮', ultra: '🐺', giant: '🦴' };
// 📅 Daily Sudogku and 📬 challenges: a ❤️ lost or a 👃 sniff adds this many seconds to the time
const PENALTY = D.DAILY_PENALTY;
const timed = (g) => g && (g.mode === 'daily' || g.mode === 'duel');
const penalty = (g) => (timed(g) ? PENALTY * ((LIVES - g.lives) + (HINTS - g.hints)) : 0);

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

// switcher: the 🐶 Find / ✖️ Mark buttons. Off (the default): one tap puts a ✖ and two quick taps find a dog.
// (It replaced an older "taps" setting that was off unless turned on, so that one is ignored.)
const settings = { sound: true, voice: true, auto: true, switcher: false, seenHelp: false, ...load(KEY + '.settings', {}) };
delete settings.taps;
const saveSettings = () => store(KEY + '.settings', settings);

/* ───────── who is playing, and their Dog Path progress ───────── */
const who = () => account.user?.id || 'guest';
const progKey = () => `${KEY}.progress.${who()}`;
const pendKey = () => `${KEY}.pending.${who()}`;
const playKey = (mode) => `${KEY}.play.${who()}.${mode === 'practice' || mode === 'daily' ? mode : 'path'}`;
const dailyKey = () => `${KEY}.daily.${who()}`;   // { day, res: { solved, secs, lost, sniffs, score } } once today's is finished
const DKEY = `${KEY}.duel`;                       // a 📬 challenge board in the middle, in case the page closes
const seenKey = () => `${KEY}.seen.${who()}`; // dogs met in quick-play puzzles (not sent anywhere)
let progress = D.newProgress();
let t0 = Date.now();   // when the clock of the game being played last started counting
let serverState = 'unknown'; // 'ok' | 'missing' (dogdoku.sql not run yet) | 'offline'
function loadProgress() { progress = { ...D.newProgress(), ...load(progKey(), {}) }; loadBest(); firsts = load(firstKey(), {}) || {}; }

// ⏱️ Best times, to have something to beat: each Quick play size ('easy', 'medium', 'hard', 'ultra'). Only wins count. Kept on the device.
const bestKey = () => `${KEY}.best.${who()}`;
let best = {};
function loadBest() { best = load(bestKey(), {}) || {}; }
// Saves a time if it's the best yet. Returns the old best (null if there was none).
function noteBest(k, secs) {
  const old = best[k] ?? null;
  if (secs > 0 && (old == null || secs < old)) { best[k] = secs; store(bestKey(), best); }
  return old;
}
// ⏱️ The Dog Path: only the first try at a level counts, for good (../pinochle/js/leveltimes.js). { level: seconds, with PENALTY for each
// ❤️ or 👃, or 'x' when it was lost }. Kept on the device; the account's results have the last word (jg_level_times()).
const firstKey = () => `${KEY}.first.${who()}`;
let firsts = {};
const firstOf = (l) => (firsts[l] === 'x' ? MISS : firsts[l] || null);
function noteFirst(l, t) { if (firsts[l] == null) { firsts[l] = t; store(firstKey(), firsts); } }
const fmtTime = (s) => { s = Math.max(0, Math.round(s)); const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
// 📬 challenges use the real clock from when they started (it keeps going if the page closes), like every challenge
const playSecs = () => (!G ? 0 : G.mode === 'duel' ? ((G.endAt || Date.now()) - G.duel.t0) / 1000 : G.secs + (document.hidden || G.over ? 0 : (Date.now() - t0) / 1000));
const shownSecs = () => playSecs() + penalty(G);
const saveProgress = () => store(progKey(), progress);
loadProgress();

// The breeds a player has met: on the Dog Path (progress.dogs) plus quick play.
function metCounts() {
  const m = { ...load(seenKey(), {}) };
  if (account.user) for (const [b, n] of Object.entries(progress.dogs || {})) m[b] = (m[b] || 0) + n;
  return m;
}
const unlockedCount = () => (account.user ? D.unlockedAt(progress.level, BREEDS.length) : D.STARTER);

/* ───────── sounds (made on the fly, no files) ───────── */
let ac = null;
function audio() {
  if (!settings.sound) return null;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
  } catch { return null; }
  return ac;
}
function tone(f0, f1, dur, { type = 'sine', vol = 0.25, at = 0, filter } = {}) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; f.Q.value = 5; o.connect(f); node = f; }
  node.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, freq, vol, at = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.5; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(a.destination); s.start(t);
}
function bark(b) {
  if (b.howl) { tone(380, 720, 0.5, { type: 'triangle', vol: 0.3 }); tone(720, 480, 0.6, { type: 'triangle', vol: 0.28, at: 0.45 }); return; }
  const p = b.pitch || 1, times = p > 1.5 ? [0, 0.16] : [0, 0.22];
  for (const at of times) {
    tone(520 * p, 190 * p, 0.17, { type: 'sawtooth', vol: 0.35, at, filter: 1500 * p });
    noise(0.07, 1100 * p, 0.35, at);
  }
}
const meow = () => { tone(600, 950, 0.22, { type: 'sawtooth', vol: 0.18, filter: 2200 }); tone(950, 520, 0.4, { type: 'sawtooth', vol: 0.18, at: 0.2, filter: 2200 }); };
const thud = () => tone(160, 50, 0.3, { vol: 0.45 });
const blip = () => tone(700, 900, 0.06, { vol: 0.12 });
const sniffSnd = () => { for (let i = 0; i < 3; i++) noise(0.06, 2500, 0.25, i * 0.11); };
const fanfare = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.32, { type: 'triangle', vol: 0.25, at: i * 0.13 }));
const sadTrombone = () => [392, 370, 349, 294].forEach((f, i) => tone(f, f * 0.97, 0.4, { type: 'sawtooth', vol: 0.12, at: i * 0.35, filter: 900 }));
function say(text) {
  if (!settings.voice || !settings.sound || !window.speechSynthesis) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 1.15; speechSynthesis.speak(u); } catch { /* */ }
}

/* ───────── little effects ───────── */
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms);
}
const centerOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, w: r.width }; };
function burst(el, emojis, count = 12, spread = 110) {
  const c = centerOf(el);
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span'), a = Math.random() * Math.PI * 2, d = spread * (0.5 + Math.random() * 0.7);
    s.className = 'pt'; s.textContent = emojis[i % emojis.length];
    s.style.cssText = `left:${c.x}px;top:${c.y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 20}px;--rot:${Math.random() * 360 - 180}deg;animation-delay:${Math.random() * 0.08}s`;
    $('fx').append(s); setTimeout(() => s.remove(), 1100);
  }
}
function bubble(el, text, cls = '') {
  const c = centerOf(el), b = document.createElement('div');
  b.className = 'bubble ' + cls; b.textContent = text;
  $('fx').append(b);
  const w = b.offsetWidth / 2 + 8; // keep it on the screen
  b.style.left = Math.max(w, Math.min(innerWidth - w, c.x)) + 'px'; b.style.top = Math.max(b.offsetHeight + 10, c.top - 4) + 'px';
  setTimeout(() => b.remove(), 1950);
}
function confetti(n = 46) {
  const em = ['🐾', '🦴', '⭐', '🎉', '❤️', '🐶', '🎈'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'conf'; s.textContent = em[i % em.length];
    s.style.cssText = `left:${Math.random() * 100}vw;animation-duration:${1.8 + Math.random() * 1.6}s;animation-delay:${Math.random() * 0.6}s;--rot:${Math.random() * 720 - 360}deg;font-size:${22 + Math.random() * 18}px`;
    $('fx').append(s); setTimeout(() => s.remove(), 4200);
  }
}
const catSVG = () => `<svg class="cat" viewBox="0 0 100 100"><path d="M18 40 L22 8 L44 28 Z M82 40 L78 8 L56 28 Z" fill="#8d8d99" stroke="#444" stroke-width="2" stroke-linejoin="round"/>
  <path d="M24 32 L25 16 L37 27 Z M76 32 L75 16 L63 27 Z" fill="#f7b6c2"/><ellipse cx="50" cy="56" rx="34" ry="30" fill="#9d9daa" stroke="#444" stroke-width="2"/>
  <ellipse cx="37" cy="50" rx="7" ry="8" fill="#9be15d"/><ellipse cx="63" cy="50" rx="7" ry="8" fill="#9be15d"/><ellipse cx="37" cy="50" rx="2" ry="7" fill="#111"/><ellipse cx="63" cy="50" rx="2" ry="7" fill="#111"/>
  <path d="M45 62 L55 62 L50 67 Z" fill="#ff8fa8"/><path d="M50 67 q-5 6 -10 2 M50 67 q5 6 10 2" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round"/>
  <g stroke="#333" stroke-width="1.5"><path d="M30 64 L8 60 M30 68 L8 72 M70 64 L92 60 M70 68 L92 72"/></g></svg>`;

/* ───────── the game being played ───────── */
// G: { mode: 'path'|'replay'|'practice', level, diff, seed, breeds, found, marks, bad, lives, hints, hintCell, secs }
let G = null, P = null;  // P is the puzzle (made again from the seed, so it isn't saved)
let screen = 'menu';
let tool = 'mark';   // ✖️ Mark first: most taps cross out spots
let lastTap = null;  // { i, t } of the last single tap, for two taps = 🐶

// A saved game still matches its puzzle (puzzles are made again from the seed, and a newer
// version of the game can make a different puzzle for the same level).
function stillFits(g) {
  if (!g || g.over) return false;
  try {
    const p = puzzleFor(g);
    return g.breeds?.length === p.n && g.found.every((i) => p.dogs.includes(i)) && g.bad.every((i) => i < p.n * p.n && !p.dogs.includes(i));
  } catch { return false; }
}
function puzzleFor(g) {
  if (g.mode === 'daily') return D.dailyPuzzle(g.day);
  if (g.mode === 'duel') return duelPuzzle(g.z);
  return g.mode === 'practice' || g.mode === 'lesson' ? D.practicePuzzle(g.diff, g.seed) : D.levelPuzzle(g.level);
}
function newGame(mode, opt = {}) {
  usageStart(); // a new puzzle, for the 📈 Usage page
  const g = { mode, level: opt.level || 0, diff: opt.diff || '', seed: opt.seed || 0, found: [], marks: [], bad: [], lives: LIVES, hints: HINTS, hintCell: -1, secs: 0 };
  if (mode === 'practice') g.seed = (Math.random() * 2 ** 32) >>> 0;
  if (mode === 'daily') g.day = opt.day;
  if (mode === 'duel') { g.z = opt.z; g.duel = opt.duel; }
  const p = puzzleFor(g);
  if (mode === 'daily' || mode === 'duel') { g.breeds = D.levelBreeds(p.seed, p.n, Math.min(BREEDS.length, Math.max(p.n, 10))).map((i) => BREEDS[i].id); return g; }   // the same dogs for everyone
  g.breeds = mode === 'practice'
    ? D.levelBreeds(g.seed, p.n, Math.min(BREEDS.length, Math.max(p.n, unlockedCount()))).map((i) => BREEDS[i].id)   // 🐺 Ultra needs 10 breeds
    : D.breedsForLevel(g.level, BREEDS.length).map((i) => BREEDS[i].id);
  return g;
}
function saveGame() {
  if (!G || G.mode === 'lesson') return;   // 🎓 the lesson is never saved
  if (!G.over) G.secs += (Date.now() - t0) / 1000;   // the clock stops when the last dog is found
  t0 = Date.now();
  if (G.mode === 'duel') { if (!G.over) store(DKEY, { at: G.duel.t0, found: G.found, marks: G.marks, bad: G.bad, lives: G.lives, hints: G.hints, hintCell: G.hintCell }); return; }
  if (G.mode !== 'replay' && !G.over) store(playKey(G.mode), G);
}
function startGame(g) {
  if (g.mode !== 'lesson') noteWay(g.mode === 'practice' ? 'practice' : g.mode === 'duel' ? 'duel' : 'solo');
  G = g; P = puzzleFor(g); t0 = Date.now(); tool = 'mark'; lastTap = null;
  screen = 'play'; saveGame(); render(); showLevelInfo();
  // closed the page right as the level ended: finish it now
  if (G.found.length === P.n) { G.over = true; winLevel(); return; }
  if (G.lives <= 0) { G.over = true; loseLevel(); return; }
  if (!settings.seenHelp && !timed(g)) { settings.seenHelp = true; saveSettings(); showHelp(); return; }   // not over a 📅 / 📬 clock
  introBanner();
}
function introBanner() {
  if (!G || G.found.length || G.introShown) return;
  G.introShown = true;
  if (G.mode === 'path') {
    const u = D.unlockedAt(G.level, BREEDS.length);
    if (G.level > 1 && u > D.unlockedAt(G.level - 1, BREEDS.length)) {
      const b = BREEDS[u - 1];
      showPanel(`<h2>🆕 A new dog!</h2><div class="dancers">${dogSVG(b.id, { cls: 'dance happy' })}</div>
        <div class="big1">Meet the ${esc(b.name)}!</div><p class="soft">${esc(b.fact)}</p><p>It's hiding somewhere in this level. Can you find it?</p>
        <div class="row"><button class="btn huge" data-a="closePanel">🐾 Let's look!</button></div>`);
      setTimeout(() => { bark(b); say(`Meet the ${b.name}!`); }, 300);
    }
  }
}

const cellsOfPen = (g) => P.reg.map((r, i) => (r === g ? i : -1)).filter((i) => i >= 0);
const rc = (i) => [(i / P.n) | 0, i % P.n];
function blockedBy(i) {
  const n = P.n, [r, c] = rc(i), out = new Set();
  for (let j = 0; j < n * n; j++) {
    const [r2, c2] = rc(j);
    if (j !== i && (r2 === r || c2 === c || P.reg[j] === P.reg[i] || (Math.abs(r2 - r) <= 1 && Math.abs(c2 - c) <= 1))) out.add(j);
  }
  return out;
}
function autoSet() {
  const s = new Set();
  if (!settings.auto || !G) return s;
  for (const i of G.found) for (const j of blockedBy(i)) s.add(j);
  return s;
}
const breedAt = (i) => BREED_BY_ID[G.breeds[P.reg[i]]];

/* ───────── drawing ───────── */
function topBar() {
  const home = '<a class="icon" href="../" aria-label="All games">🏠</a>';
  const snd = `<button class="icon" data-a="sound" aria-label="Sound">${settings.sound ? '🔊' : '🔇'}</button>`;
  if (screen === 'play' && G) {
    const title = G.mode === 'lesson' ? '🎓 Practice' : G.mode === 'practice' ? `${D.PRACTICE[G.diff].label} <small>${P.n}×${P.n}</small>`
      : G.mode === 'daily' ? `📅 Daily <small>${P.n}×${P.n}</small>` : G.mode === 'duel' ? `📬 vs ${esc(G.duel.name)} <small>${P.n}×${P.n}</small>`
      : `Level ${G.level} <small>${P.n}×${P.n}${G.mode === 'replay' ? ' · replay' : ''}</small>`;
    return `${home}<button class="icon" data-a="menu" aria-label="Menu">☰</button><h1>${title}</h1>${snd}<button class="icon" data-a="settings" aria-label="Settings">⚙️</button>`;
  }
  return `${home}<h1>🐶 Sudogku</h1>${snd}<button class="icon" data-a="settings" aria-label="Settings">⚙️</button>`;
}

function render() {
  $('top').innerHTML = topBar();
  const v = $('view');
  if (screen === 'play' && G) { v.innerHTML = playHTML(); drawBoard(); if (G.mode === 'lesson') coach.show(lessonTip()); return; }
  coach.close();
  if (screen === 'menu') fetchDaily();   // 📅 today's numbers (at most once a minute)
  v.innerHTML = `<div class="wrap">${screen === 'book' ? bookHTML() : screen === 'badges' ? badgesHTML() : menuHTML()}</div>`;
}

function playHTML() {
  const streak = G.mode === 'path' && account.user
    ? `<span class="pill" title="Win streak">🔥 ${progress.streak}</span><span class="pill" title="Perfect streak">⭐ ${progress.perfectStreak}</span>` : '';
  const tip = (G.mode === 'path' && G.level <= 3) || (G.mode === 'practice' && G.diff === 'easy')
    ? `<div class="tip">${G.found.length ? '🐾 Paw prints show where dogs can’t be. Keep going!' : '👆 Tap where a dog is hiding. Tiny pens are a great place to start!'}</div>` : '';
  return `<div class="play">
    <div class="boardbox"><div id="board"></div></div>
    <div class="side">
      <div class="status"><div class="sgrp"><div class="hearts" id="hearts">${heartsHTML()}</div>${streak}</div>${G.mode === 'lesson' ? '' : `<div class="sgrp"><span class="pill" title="Time">⏱️ <span class="t" id="clock">${fmtTime(shownSecs())}</span></span>${G.mode === 'practice' && best[G.diff] != null ? `<span class="pill" title="Your best time">🏆 ${fmtTime(best[G.diff])}</span>` : ''}</div>`}</div>
      ${timed(G) ? `<div class="tip">⏱️ Each ❤️ lost or 👃 sniff adds ${PENALTY} seconds.${G.mode === 'duel' ? ' The clock keeps going if you leave.' : ''}</div>` : ''}
      ${tip}
      ${(G.mode === 'path' || G.mode === 'replay') && account.user ? '<div class="tip" id="lvlInfo" hidden></div>' : ''}
      <div class="lineup" id="lineup"></div>
      <div class="tools" id="toolRow">${toolRowHTML()}</div>
      <div class="tools">
        <button class="tbtn" data-a="hint" ${G.hints ? '' : 'disabled'}>👃 Sniff<span class="n">${G.hints}</span></button>
        <button class="tbtn" data-a="clearMarks" aria-label="Clear marks">🧽 Clear ✖</button>
      </div>
    </div></div>`;
}
// The Find/Mark switch (🔀 setting), or else a reminder of what taps do.
function toolRowHTML() {
  if (taps()) return `<div class="tapkey"><span>👆 1 tap = ✖️</span><span>👆👆 2 taps = 🐶</span></div>`;
  return `<div class="seg"><button class="${tool === 'find' ? 'on' : ''}" data-a="tool" data-v="find">🐶 Find</button><button class="${tool === 'mark' ? 'on' : ''}" data-a="tool" data-v="mark">✖️ Mark</button></div>`;
}
const heartsHTML = () => Array.from({ length: LIVES }, (_, i) => `<span class="${i < G.lives ? '' : 'gone'}">❤️</span>`).join('');

// Thick lines between pens, thin lines inside a pen.
function borderStyle(i, n, reg) {
  const [r, c] = [(i / n) | 0, i % n], th = 'max(2px,calc(var(--cs) * .045))', tn = '.5px';
  const side = (rr, cc) => (rr < 0 || cc < 0 || rr >= n || cc >= n ? '0' : reg[rr * n + cc] !== reg[i] ? th : tn);
  return `border-width:${side(r - 1, c)} ${side(r, c + 1)} ${side(r + 1, c)} ${side(r, c - 1)}`;
}
function drawBoard() {
  const b = $('board'); if (!b) return;
  const n = P.n;
  b.style.gridTemplateColumns = b.style.gridTemplateRows = `repeat(${n},1fr)`;
  b.style.setProperty('--cs', `calc(var(--bs) / ${n})`);
  b.parentElement.style.setProperty('--cs', `calc(var(--bs) / ${n})`);
  b.innerHTML = P.reg.map((g, i) => `<div class="cell" data-i="${i}" style="background-color:${PEN[g]};${borderStyle(i, n, P.reg)}"><span class="mk"></span></div>`).join('');
  for (const i of G.found) putDog(i, false);
  refreshMarks(false);
  drawLineup();
  if (G.hintCell >= 0 && !G.found.includes(G.hintCell)) cellEl(G.hintCell).classList.add('hint');
}
const cellEl = (i) => document.querySelector(`#board .cell[data-i="${i}"]`);
function putDog(i, fresh) {
  const el = cellEl(i), b = breedAt(i);
  el.insertAdjacentHTML('beforeend', dogSVG(b.id, { cls: fresh ? 'pop happy' : '' }));
  el.querySelector('.dog').style.setProperty('--d', `${(-Math.random() * 5).toFixed(2)}s`);
  for (const j of cellsOfPen(P.reg[i])) cellEl(j).classList.add('done-pen');
  el.classList.remove('x', 'auto', 'hint');
  if (fresh) setTimeout(() => el.querySelector('.dog')?.classList.remove('pop', 'happy'), 1500);
}
function refreshMarks(animate, from = -1) {
  const auto = autoSet(), marks = new Set(G.marks), bad = new Set(G.bad), dogs = new Set(G.found);
  document.querySelectorAll('#board .cell').forEach((el) => {
    const i = +el.dataset.i;
    const isAuto = auto.has(i) && !dogs.has(i) && !bad.has(i);
    if (isAuto && animate && !el.classList.contains('auto') && from >= 0) {
      const [r, c] = rc(i), [r0, c0] = rc(from);
      el.style.setProperty('--ad', `${(Math.max(Math.abs(r - r0), Math.abs(c - c0)) * 0.07).toFixed(2)}s`);
    }
    el.classList.toggle('auto', isAuto);
    el.classList.toggle('x', marks.has(i) && !dogs.has(i) && !bad.has(i) && !isAuto);
    el.classList.toggle('bad', bad.has(i));
  });
}
function drawLineup() {
  const box = $('lineup'); if (!box) return;
  const pens = [...new Set(P.reg)].sort((a, b) => a - b);
  const got = new Set(G.found.map((i) => P.reg[i]));
  box.innerHTML = pens.map((g) => {
    const b = BREED_BY_ID[G.breeds[g]];
    return `<button class="slot" data-a="slot" data-v="${g}" style="background:${PEN[g]}" aria-label="${got.has(g) ? esc(b.name) : 'Hidden dog'}">${got.has(g) ? dogSVG(b.id) : dogSVG(b.id, { shadow: 'rgba(0,0,0,.2)' }) + '<span class="q">?</span>'}</button>`;
  }).join('');
}

/* ───────── playing ───────── */
function findTap(i) {
  if (!G || G.over) return;
  if (G.found.includes(i) || G.bad.includes(i)) return;
  if (G.mode === 'lesson' && i !== lessonTarget()?.i) { toast('In practice, tap the spot with the 👆'); return; }
  const el = cellEl(i);
  if (autoSet().has(i)) {
    el.classList.remove('wiggle'); void el.offsetWidth; el.classList.add('wiggle'); blip();
    if (!findTap.told) { findTap.told = true; toast('🐾 No dog can hide on a paw print'); }
    return;
  }
  if (G.marks.includes(i)) { G.marks = G.marks.filter((x) => x !== i); refreshMarks(false); saveGame(); return; }
  if (P.dogs.includes(i)) foundDog(i); else wrongSpot(i);
}
function foundDog(i) {
  G.found.push(i);
  G.marks = G.marks.filter((x) => x !== i);
  if (G.hintCell === i) G.hintCell = -1;
  const b = breedAt(i), el = cellEl(i);
  putDog(i, true);
  const pen = P.reg[i], [r0, c0] = rc(i);
  for (const j of cellsOfPen(pen)) {
    const c = cellEl(j), [r, cc] = rc(j);
    c.style.setProperty('--rd', `${((Math.abs(r - r0) + Math.abs(cc - c0)) * 0.06).toFixed(2)}s`);
    c.classList.remove('ripple'); void c.offsetWidth; c.classList.add('ripple');
  }
  refreshMarks(true, i);
  // Games are timed, so nothing pops up over the board (it would hide spots); only the untimed 🎓 lesson shows the breed.
  if (G.mode === 'lesson') {
    burst(el, ['🐾', '❤️', '🦴', '⭐'], 12);
    bubble(el, b.howl ? `Awoooo! I'm a ${b.name}!` : `Woof! I'm a ${b.name}!`);
  }
  bark(b); setTimeout(() => say(b.name), 450);
  drawLineup();
  const slot = document.querySelector(`.slot[data-v="${pen}"]`);
  slot?.classList.add('got'); slot?.querySelector('.dog')?.classList.add('happy');
  saveGame();
  if (G.mode === 'lesson') { coach.show(lessonTip()); if (G.found.length === P.n) G.over = true; }
  else if (G.found.length === P.n) { saveGame(); G.over = true; G.endAt = Date.now(); setTimeout(winLevel, 1100); }
  else if ((G.mode === 'path' && G.level <= 3) || G.diff === 'easy') { const t = document.querySelector('.tip'); if (t) t.textContent = '🐾 Paw prints show where dogs can’t be. Keep going!'; }
}
function wrongSpot(i) {
  G.bad.push(i); G.lives--;
  const el = cellEl(i);
  el.insertAdjacentHTML('beforeend', catSVG());
  setTimeout(() => el.querySelector('.cat')?.remove(), 1450);
  bubble(el, 'Meow! Not a dog!', 'cat');
  meow(); setTimeout(thud, 250);
  const h = $('hearts')?.children[G.lives];
  h?.classList.add('breaking');
  $('board').classList.add('shake'); setTimeout(() => $('board')?.classList.remove('shake'), 450);
  setTimeout(() => { refreshMarks(false); }, 900);
  saveGame();
  if (G.lives <= 0) { saveGame(); G.over = true; setTimeout(loseLevel, 1300); }
}
function hint() {
  if (!G || G.over || !G.hints) return;
  const cell = D.hintCell(P, G.found);
  if (cell == null) return;
  G.hints--; G.hintCell = cell;
  G.marks = G.marks.filter((x) => x !== cell);
  document.querySelectorAll('#board .cell.hint').forEach((c) => c.classList.remove('hint'));
  refreshMarks(false);
  const el = cellEl(cell);
  el.classList.add('hint');
  bubble(el, '👃 Sniff sniff… a dog is here!', 'sniff');
  burst(el, ['💨', '👃', '🐾'], 6, 60);
  sniffSnd();
  saveGame();
  const n = document.querySelector('[data-a="hint"]');
  if (n) { n.querySelector('.n').textContent = G.hints; n.disabled = !G.hints; }
}
function setMark(i, on) {
  if (G.found.includes(i) || G.bad.includes(i) || autoSet().has(i)) return;
  const has = G.marks.includes(i);
  if (on && !has) G.marks.push(i);
  else if (!on && has) G.marks = G.marks.filter((x) => x !== i);
  else return;
  refreshMarks(false);
}

// Board touches: Find mode taps; Mark mode taps or drags. Holding a finger in Find mode marks a spot.
// Without the 🔀 Find / Mark switch, one tap (or a drag) marks and a quick second tap on the same spot finds.
let drag = null;
const DOUBLE_MS = 400;
const taps = () => !settings.switcher && G?.mode !== 'lesson';   // the 🎓 lesson always uses Find / Mark
const marking = () => taps() || tool === 'mark';
const cellFromPoint = (x, y) => { const el = document.elementFromPoint(x, y)?.closest?.('#board .cell'); return el ? +el.dataset.i : -1; };
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('#board .cell');
  if (!el || !G || G.over) return;
  e.preventDefault();
  audio();
  const i = +el.dataset.i;
  drag = { start: i, last: i, moved: false, long: false, id: e.pointerId };
  if (taps() && lastTap && lastTap.i === i && e.timeStamp - lastTap.t < DOUBLE_MS) { drag.second = true; return; }
  if (marking()) { drag.paint = !G.marks.includes(i); setMark(i, drag.paint); }
  else drag.timer = setTimeout(() => { if (!drag || drag.moved) return; drag.long = true; setMark(i, !G.marks.includes(i)); navigator.vibrate?.(20); saveGame(); }, 450);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const i = cellFromPoint(e.clientX, e.clientY);
  if (i < 0 || i === drag.last) return;
  drag.last = i; drag.moved = true;
  if (drag.second) { drag.second = false; drag.paint = !G.marks.includes(drag.start); setMark(drag.start, drag.paint); }
  if (marking()) setMark(i, drag.paint);
});
document.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  clearTimeout(drag.timer);
  const d = drag; drag = null;
  if (taps()) {
    if (d.second) {
      // Second quick tap: take back the first tap's ✖ and look for a dog there.
      lastTap = null;
      if (G.marks.includes(d.start)) { G.marks = G.marks.filter((x) => x !== d.start); refreshMarks(false); }
      findTap(d.start);
      return;
    }
    lastTap = d.moved ? null : { i: d.start, t: e.timeStamp };
    saveGame();
    return;
  }
  if (tool === 'mark') { saveGame(); return; }
  if (!d.moved && !d.long) findTap(d.start);
});
document.addEventListener('pointercancel', () => { if (drag) clearTimeout(drag.timer); drag = null; });


/* ───────── 🎓 learn to play ─────────
   A small 5×5 puzzle with a coach (pinochle/js/coach.js) that explains the rules and, for each dog, why it has to
   be in the spot it rings. Only that spot can be tapped, so no hearts are lost. Nothing is saved or counted. */
const coach = new window.JGCoach({ name: '🐶 Sudogku', avoid: '#board', onExit: () => endLesson() });
const LESSON_SEED = 3;
let lessonIntro = 0;
const LINTRO = [
  { title: '🐶 Welcome to Sudogku!', body: '<p>Dogs are hiding in the yard. Find them all!</p><p>Each <b>row</b>, each <b>column</b> and each colored <b>pen</b> has exactly <b>one</b> dog.</p>' },
  { title: '🐾 One more rule', body: '<p>Dogs don’t like to be squished: two dogs never <b>touch</b>, not even corner to corner.</p><p>A wrong tap finds a 🐱 cat and costs a ❤️. So think first, then tap!</p>' },
];
function startLesson() {
  closePanel();
  const g = { mode: 'lesson', level: 0, diff: 'easy', seed: LESSON_SEED, found: [], marks: [], bad: [], lives: LIVES, hints: 0, hintCell: -1, secs: 0, introShown: true };
  const p = puzzleFor(g);
  g.breeds = D.levelBreeds(LESSON_SEED, p.n, Math.min(9, BREEDS.length)).map((i) => BREEDS[i].id);
  G = g; P = p; tool = 'find'; lessonIntro = 0;   // the coach asks for dog taps
  screen = 'play'; render();
}
function endLesson(then) {
  if (G?.mode !== 'lesson') return;
  coach.close(); $('fx').innerHTML = ''; tool = 'mark';
  G = null; screen = 'menu'; render(); $('view').scrollTop = 0;
  if (then === 'again') startLesson();
}
// The next dog to find, and why it has to be there: the only free spot left in a pen, a row or a column.
function lessonTarget() {
  const n = P.n, taken = new Set(G.found);
  const blocked = new Set(); for (const i of G.found) for (const j of blockedBy(i)) blocked.add(j);
  const free = [...Array(n * n).keys()].filter((j) => !taken.has(j) && !blocked.has(j));
  const doneP = new Set(G.found.map((i) => P.reg[i])), doneR = new Set(G.found.map((i) => rc(i)[0])), doneC = new Set(G.found.map((i) => rc(i)[1]));
  for (const g of new Set(P.reg)) { const f = free.filter((j) => P.reg[j] === g); if (!doneP.has(g) && f.length === 1) return { i: f[0], why: 'pen', size: P.reg.filter((x) => x === g).length }; }
  for (let r = 0; r < n; r++) { const f = free.filter((j) => rc(j)[0] === r); if (!doneR.has(r) && f.length === 1) return { i: f[0], why: 'row' }; }
  for (let c = 0; c < n; c++) { const f = free.filter((j) => rc(j)[1] === c); if (!doneC.has(c) && f.length === 1) return { i: f[0], why: 'col' }; }
  const left = P.dogs.find((i) => !taken.has(i));
  return left == null ? null : { i: left, why: 'only' };
}
function lessonTip() {
  if (lessonIntro < LINTRO.length) return { ...LINTRO[lessonIntro], step: `${lessonIntro + 1}/${LINTRO.length}`, next: () => { lessonIntro++; coach.show(lessonTip()); }, back: lessonIntro ? () => { lessonIntro--; coach.show(lessonTip()); } : null };
  if (G.found.length >= P.n) return { title: '🎉 You found them all!', where: 'top',
    body: '<p>That’s Sudogku! Bigger yards need more thinking.</p><p>Stuck? <b>👃 Sniff</b> shows a spot. Not sure? Switch to <b>✖️ Mark</b> to cross out spots where a dog can’t be.</p>',
    buttons: [['▶️ Play for real', () => endLesson()], ['🔁 Practice again', () => endLesson('again')]] };
  const t = lessonTarget();
  const point = `#board .cell[data-i="${t.i}"]`;
  if (!G.found.length) return { title: '👆 Start small', point, body: `<p>Look at the tiny pen${t.size === 1 ? ': it has only <b>one</b> square' : ''}. Its dog can only be in one spot!</p><p>Tap it.</p>` };
  if (G.found.length === 1) return { title: '🐾 Paw prints', point, body: '<p>See the 🐾 paw prints? No dog can be there: they’re in the same row, column or pen as your dog, or touching it.</p><p>Now this pen has only one spot <b>without</b> a paw print. Tap it!</p>' };
  const why = { pen: 'This pen has only <b>one</b> spot left without a paw print.', row: 'This <b>row</b> needs a dog, and it has only <b>one</b> spot left.', col: 'This <b>column</b> needs a dog, and it has only <b>one</b> spot left.', only: 'Everywhere else is ruled out. The dog must be here!' }[t.why];
  return { title: `🔎 Dog ${G.found.length + 1} of ${P.n}`, point, body: `<p>${why}</p><p>Tap it.</p>` };
}

/* ───────── end of a level ───────── */
function finishedDogs() { return G.found.map((i) => G.breeds[P.reg[i]]); }
function noteSeen() {
  if (G.mode !== 'practice') return;
  const s = load(seenKey(), {});
  for (const b of finishedDogs()) s[b] = (s[b] || 0) + 1;
  store(seenKey(), s);
}
// Dog Path: count the result, save it, and send it to the account.
function reportPath(won) {
  const before = progress;
  const r = { id: rid(), level: G.level, won, livesLost: LIVES - G.lives, hints: HINTS - G.hints, seconds: Math.round(G.secs), dogs: finishedDogs() };
  progress = D.applyResult(progress, r);
  saveProgress(); noteFirst(r.level, won ? Math.max(1, r.seconds) + PENALTY * (r.livesLost + r.hints) : 'x');
  const q = load(pendKey(), []); q.push(r); store(pendKey(), q);
  flushPending();
  const had = new Set(D.earnedBadges(before).map((b) => b.id));
  return { before, fresh: D.earnedBadges(progress).filter((b) => !had.has(b.id)) };
}
const medalColor = (b) => ({ streak: '#ff8a3d', perfect: '#ffc83d', levels: '#5c9dff', breeds: '#c084fc' }[b.kind]);
const medalHTML = (b, cls = '') => `<div class="medal ${cls}" style="--m:${medalColor(b)}"><div class="disc">${b.ico}<b>${b.v}</b></div>${esc(b.name)}<small>${esc(b.need)}</small></div>`;
function nextGoal(kind) {
  const val = kind === 'streak' ? progress.streak : progress.perfectStreak;
  const best = kind === 'streak' ? progress.bestStreak : progress.bestPerfect;
  const b = D.BADGES.find((x) => x.kind === kind && x.v > best);
  if (!b) return '';
  const left = b.v - val;
  return kind === 'streak' ? `${left} more win${left > 1 ? 's' : ''} in a row → 🔥 ${b.name}` : `${left} more perfect${left > 1 ? 's' : ''} in a row → ⭐ ${b.name}`;
}
function winLevel() {
  saveGame();
  if (G.mode === 'daily') { dailyDone(true); return; }
  if (G.mode === 'duel') { duelDone(true); return; }
  const lost = LIVES - G.lives, stars = 3 - lost, mode = G.mode;
  let extra = '', fresh = [];
  const secs = Math.max(1, Math.round(G.secs)), was = mode === 'practice' ? noteBest(G.diff, secs) : null;
  const where = mode === 'practice' ? D.PRACTICE[G.diff]?.label || '' : `Level ${G.level}`;
  const help = PENALTY * (lost + HINTS - G.hints), had = mode === 'practice' ? null : firstOf(G.level);   // the first try at this level, if there was one before
  const timeLine = mode !== 'practice' ? (had == null && mode === 'path'
      ? `<div class="big1">⏱️ ${fmtTime(secs)}${help ? ` <small class="soft">+ ${fmtTime(help)} for ❤️ and 👃 =</small> ${fmtTime(secs + help)}` : ''}</div>`
      : `<div class="soft" style="font-size:20px;font-weight:800">⏱️ ${fmtTime(secs)}${had === MISS ? ' · missed on the first try' : had ? ` · first try ${fmtTime(had)}` : ''}</div>`)
    : was == null ? `<div class="big1">⏱️ ${fmtTime(secs)}: your time to beat on ${esc(where)}!</div>`
    : secs < was ? `<div class="big1">⏱️ ${fmtTime(secs)} · 🏆 New best! <small class="soft">(was ${fmtTime(was)})</small></div>`
    : `<div class="soft" style="font-size:20px;font-weight:800">⏱️ ${fmtTime(secs)} · 🏆 Best ${fmtTime(was)}</div>`;
  const newBest = was != null && secs < was;
  if (mode === 'path') {
    ({ fresh } = reportPath(true));
    store(playKey('path'), null);
    extra = `<div class="streakline">🔥 ${progress.streak} level${progress.streak === 1 ? '' : 's'} in a row</div>
      <div class="streakline">⭐ ${progress.perfectStreak} perfect${progress.perfectStreak === 1 ? '' : 's'} in a row</div>
      <p class="soft" style="margin:4px 0">${[nextGoal('streak'), nextGoal('perfect')].filter(Boolean).map(esc).join('<br>')}</p>`;
    if (G.solvedBefore != null) {
      const n = G.solvedBefore + 1;
      extra = `<div class="big1">${n === 1 ? `🥇 You're the first player to beat Level ${G.level}!` : `🏅 You're the ${ordinal(n)} player to beat Level ${G.level}!`}</div>` + extra;
    }
    rankLine();   // asks for your place now; the box below shows it
    levelInfo.delete(G.level); levelInfo.delete(progress.level);
  } else if (mode === 'practice') { noteSeen(); store(playKey('practice'), null); }
  const dancers = P.dogs.map((i, k) => dogSVG(breedAt(i).id, { cls: 'dance happy' }).replace('<svg ', `<svg style="--dd:${k * 0.08}s" `)).join('');
  document.querySelectorAll('#board .dog').forEach((d, k) => { d.style.setProperty('--dd', `${k * 0.1}s`); d.classList.add('dance', 'happy'); });
  confetti(); fanfare();
  const title = mode === 'practice' ? 'You found all the dogs!' : `Level ${G.level} done!`;
  const btns = mode === 'path' ? `<button class="btn huge green" data-a="nextLevel">▶ Level ${progress.level}</button>`
    : mode === 'practice' ? `<button class="btn huge green" data-a="practice" data-v="${G.diff}">🔁 New puzzle</button>` : '';
  setTimeout(() => {
    showPanel(`<h2>🎉 ${title}</h2>
      <div class="stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? '' : 'off'}" style="animation-delay:${0.2 + k * 0.25}s">⭐</span>`).join('')}</div>
      ${timeLine}
      ${lost === 0 && G.hints === HINTS ? '<div class="big1">💯 Perfect! No ❤️ lost and no sniffs!</div>' : lost === 0 && mode === 'path' ? '<div class="soft">👃 No ❤️ lost! (A perfect is with no sniffs, too.)</div>' : ''}
      <div class="dancers">${dancers}</div>
      ${mode === 'path' ? rankLine() : ''}${extra}
      ${fresh.length ? `<div class="big1">🏅 New badge${fresh.length > 1 ? 's' : ''}!</div><div class="medals">${fresh.map((b) => medalHTML(b, 'new')).join('')}</div>` : ''}
      <div class="row">${btns}<button class="btn gray" data-a="menu">☰ Menu</button></div>`);
    if (fresh.length) { setTimeout(() => { fanfare(); say(`New badge! ${fresh[0].name}!`); }, 700); confetti(30); }
    else if (newBest) say('New best time!');
  }, 900);
}
function loseLevel() {
  saveGame();
  if (G.mode === 'daily') { dailyDone(false); return; }
  if (G.mode === 'duel') { duelDone(false); return; }
  const mode = G.mode;
  let extra = '';
  if (mode === 'path') {
    const { before } = reportPath(false);
    store(playKey('path'), null);
    extra = before.streak > 0 ? `<p class="big1">Your 🔥 streak of ${before.streak} ended.</p><p class="soft">Beat this level to start a new one!</p>` : '<p class="soft">Every try makes you a better dog finder!</p>';
  } else if (mode === 'practice') store(playKey('practice'), { ...G, found: [], marks: [], bad: [], lives: LIVES, hints: HINTS, hintCell: -1, over: false, secs: 0 });
  sadTrombone();
  showPanel(`<h2>🙀 Oh no!</h2><div style="width:120px;margin:0 auto">${catSVG().replace('class="cat"', 'style="width:120px"')}</div>
    <div class="big1">The sneaky cats scared the dogs away!</div>${extra}
    <div class="row"><button class="btn huge green" data-a="retry">🔁 Try again</button>
    ${mode === 'practice' ? `<button class="btn blue" data-a="practice" data-v="${G.diff}">🆕 New puzzle</button>` : ''}<button class="btn gray" data-a="menu">☰ Menu</button></div>`);
}

/* ───────── panels ───────── */
function showPanel(html) { $('ov').innerHTML = `<div class="panel">${html}</div>`; $('ov').classList.add('on'); }
function closePanel() { $('ov').classList.remove('on'); $('ov').innerHTML = ''; }

function showHelp() {
  const ex = D.generate(5, 0, 7);
  const breeds = D.levelBreeds(7, 5, D.STARTER).map((i) => BREEDS[i].id);
  const mini = ex.reg.map((g, i) => `<div class="cell" style="background-color:${PEN[g]};${borderStyle(i, 5, ex.reg)}">${ex.dogs.includes(i) ? dogSVG(breeds[g]) : ''}</div>`).join('');
  showPanel(`<h2>❓ How to play</h2>
    <div class="mini" style="grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(5,1fr)">${mini}</div>
    <div class="helpgrid">
      <div class="rule"><span class="ico">↔️</span><span>Every <b>row</b> has 1 dog.</span></div>
      <div class="rule"><span class="ico">↕️</span><span>Every <b>column</b> has 1 dog.</span></div>
      <div class="rule"><span class="ico">🎨</span><span>Every <b>color pen</b> has 1 dog.</span></div>
      <div class="rule"><span class="ico">🚫</span><span>Dogs <b>never touch</b>, not even at the corners.</span></div>
      <div class="rule"><span class="ico">👆</span><span>Tap where a dog is hiding. Wrong spot? A sneaky 🐱 cat! You lose a ❤️. Lose all 3 and you try again.</span></div>
      ${!settings.switcher
        ? '<div class="rule"><span class="ico">✖️</span><span><b>Tap once</b> to cross out a spot with no dog. <b>Tap twice</b> fast to find a dog.</span></div>'
        : '<div class="rule"><span class="ico">✖️</span><span><b>Mark</b> crosses out spots with no dog. (Or hold your finger on a spot.)</span></div>'}
      <div class="rule"><span class="ico">👃</span><span><b>Sniff</b> shows you where a dog is. You get 2 each level (but then the level can’t be ⭐ perfect).</span></div>
      <div class="rule"><span class="ico">🔥</span><span>On the Dog Path, win levels <b>in a row</b> for streak badges. Win with no ❤️ lost and no 👃 sniffs for ⭐ perfect badges!</span></div>
      <div class="rule"><span class="ico">📅</span><span><b>Daily Sudogku:</b> everyone gets the same 10×10 yard each day. Your <b>first try</b> counts, and the fastest time wins. Each ❤️ lost or 👃 sniff adds ${PENALTY} seconds.</span></div>
      <div class="rule"><span class="ico">📬</span><span><b>Challenge a friend:</b> you both get the same puzzle, one after the other. The quicker time wins the round (❤️ and 👃 add ${PENALTY} seconds here too). The clock keeps going if you leave, and the match keeps going until one of you ends it.</span></div>
      <div class="rule"><span class="ico">⚖️</span><span><b>Playing a kid?</b> When you start a challenge, you can give them a head start of 15, 30 or 60 seconds a round.</span></div>
    </div>
    <div class="row"><button class="btn huge" data-a="closePanel">🐾 Let's play!</button></div>`);
}
function toggleRow(k, label, sub) {
  return `<button class="toggle${settings[k] ? ' on' : ''}" data-a="set" data-v="${k}"><span>${label}<br><small class="soft">${sub}</small></span><span class="sw"></span></button>`;
}
function showSettings() {
  showPanel(`${gameNameTag('🐶 Sudogku')}<h2>⚙️ Settings</h2>
    ${toggleRow('sound', '🔊 Sounds', 'Barks, meows and music')}
    ${toggleRow('voice', '🗣️ Say dog names', 'Hear each breed’s name')}
    ${toggleRow('switcher', '🔀 Find / Mark switch', 'Use 🐶 Find and ✖️ Mark buttons instead of one tap = ✖, two quick taps = 🐶')}
    ${toggleRow('auto', '🐾 Paw prints', 'After you find a dog, cross out spots where dogs can’t be')}
    <div class="row"><button class="btn" data-a="closePanel">✔ Done</button></div>`);
}
function showDog(id) {
  const b = BREED_BY_ID[id], n = metCounts()[id] || 0;
  showPanel(`<div class="dancers">${dogSVG(id, { cls: 'dance happy' }).replace('<svg ', '<svg style="width:170px;height:170px" ')}</div>
    <h2>${esc(b.name)}</h2><p style="font-size:20px">${esc(b.fact)}</p><p class="soft">Found ${n} time${n === 1 ? '' : 's'}</p>
    <div class="row"><button class="btn blue" data-a="bark" data-v="${id}">🔊 Woof!</button><button class="btn" data-a="closePanel">✔ OK</button></div>`);
  bark(b); say(`${b.name}. ${b.fact}`);
}

/* ───────── menu, Dog Book, badges ───────── */
function menuHTML() {
  const pick = D.levelBreeds((Date.now() / 86400000) | 0, 4, unlockedCount()).map((i) => BREEDS[i].id);
  const hero = `<div class="hero"><p class="title">Sudogku</p><div class="dogs">${pick.map((id) => dogSVG(id, { cls: 'tongue-out' })).join('')}</div>
    <p style="margin:6px 0 0;font-weight:800;font-size:19px">Find the hidden dogs! 🐾</p></div>`;
  const pp = load(playKey('practice'));
  const practice = `<div class="card" id="quick"><h2>🎯 Quick play</h2>
    ${pp && !pp.over && pp.diff in D.PRACTICE && (pp.found?.length || pp.bad?.length) ? `<button class="btn huge blue" data-a="resumePractice" style="margin-bottom:10px">▶ Keep going (${esc(D.PRACTICE[pp.diff].label)})</button>` : ''}
    <div class="diffs">${Object.entries(D.PRACTICE).map(([k, d]) => `<button data-a="practice" data-v="${k}" style="background:${DIFF_COLORS[k]}">${DIFF_EMOJI[k]} ${d.label}<small>${d.n}×${d.n}</small>${best[k] != null ? `<small>🏆 ${fmtTime(best[k])}</small>` : ''}</button>`).join('')}</div>
    ${account.user ? '' : '<p class="note">🔑 Sign in to play the <b>Dog Path</b>: new levels every time, win streaks, ⭐ perfect streaks, badges and new dogs to meet!</p>'}</div>`;
  // 🏁 the online race lives in ../dogdoku-race/ (its own page, with the same settings as here)
  const race = `<div class="card racecard"><h2>🏁 Race friends</h2>
    <p style="margin:0 0 10px;font-weight:700">2 to 8 players, each on their own device. Everyone gets the same puzzle: find all the dogs first to win!</p>
    <a class="btn huge green" href="../dogdoku-race/">🏁 Start a race</a>
    <p style="margin:10px 0 0;text-align:center"><a href="../#join" style="color:inherit;font-weight:700">🔑 Got a room code?</a></p></div>`;
  const duelBox = `<div class="card" data-duel id="duelBox">${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>`;
  return `${hero}${dailyCard()}${account.user ? pathCard() : ''}${duelBox}${race}${practice}
    <div class="card">${accountHTML()}</div>
    <div class="menugrid">
      <button class="btn blue" data-a="book">🐕 Dog Book</button>
      ${account.user ? '<button class="btn" data-a="badges">🏅 Badges</button>' : ''}
      <button class="btn green" data-a="help" data-played="${account.user ? progress.level - 1 : 0}">❓ How to play</button>
      <button class="btn huge learn" style="grid-column:1/-1;margin:0" data-a="learn">🎓 Learn to play</button>
      <a class="btn white" href="../stats/">🏆 Leaderboard</a>
      <a class="btn gray" href="../">🏠 All games</a>
    </div>`;
}
function pathCard() {
  const L = progress.level, stars = progress.stars || '';
  let trail = '';
  for (let l = Math.max(1, L - 3); l <= L + 2; l++) {
    if (trail) trail += '<span class="dash"></span>';
    trail += l < L ? `<span class="node done">${l}<i>${'⭐'.repeat(+stars[l - 1] || 0)}</i></span>` : l === L ? `<span class="node cur">${l}</span>` : `<span class="node">🔒</span>`;
  }
  const saved = load(playKey('path'));
  const going = saved && saved.level === L && (saved.found?.length || saved.bad?.length);
  const nBadges = D.earnedBadges(progress).length;
  const goals = [nextGoal('streak'), nextGoal('perfect')].filter(Boolean);
  const note = serverState === 'missing' ? '<p class="note">💾 Your Dog Path is saved on this device. (Grown-ups: run <code>dogdoku/supabase/dogdoku.sql</code> in Supabase to save it to the account.)</p>' : '';
  return `<div class="card"><h2>🐾 Dog Path</h2>
    <div class="trail">${trail}</div>
    ${rankLine()}
    <button class="btn huge" data-a="path">${going ? '▶ Keep going: ' : '▶ Play '}Level ${L}</button>
    <div class="chips">
      <span class="chip">🔥 Streak <b>${progress.streak}</b> <small>(best ${progress.bestStreak})</small></span>
      <span class="chip">⭐ Perfect streak <b>${progress.perfectStreak}</b> <small>(best ${progress.bestPerfect})</small></span>
      <span class="chip">🏅 <b>${nBadges}</b> badge${nBadges === 1 ? '' : 's'}</span>
    </div>
    ${goals.length ? `<p class="soft" style="margin:0">${goals.map(esc).join('<br>')}</p>` : ''}
    ${L > 1 ? `<div class="row" style="margin-top:10px"><button class="btn small gray" data-a="replayPick">📋 My levels and times</button></div>` : ''}
    ${note}</div>`;
}
const form = { signName: '', pin: '', showSignIn: false, msg: '' };
function accountHTML() {
  if (!account.enabled) return '<p class="soft" style="margin:0">Accounts aren’t available right now. You can still play Quick play!</p>';
  if (account.user) return `<div class="acct"><button class="avbtn" data-a="avatar" aria-label="Change my avatar">${avatarHTML(account.user.id, '🎨', '100%')}</button>
    <span>Playing as <b>${esc(account.user.name)}</b></span><button class="btn small gray" data-a="avatar">🎨 Avatar</button><button class="btn small gray" data-a="signOut">Sign out</button></div>`;
  if (!form.showSignIn) return '<div class="acct"><button class="btn" data-a="showSignIn">🔑 Sign in</button><span class="soft">Same name and PIN in every James Games game.</span></div>';
  return `<p style="margin:0 0 8px;font-weight:800">🔑 Sign in with your James Games account</p>
    <div class="row" style="flex-wrap:nowrap"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name" autocomplete="username"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN" autocomplete="current-password"></div>
    ${form.msg ? `<p class="note">${esc(form.msg)}</p>` : ''}
    <div class="row" style="margin-top:8px"><button class="btn small gray" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn small blue" data-a="signIn" data-v="1">New account</button></div>`;
}
function bookHTML() {
  const met = metCounts(), u = unlockedCount();
  const n = BREEDS.filter((b) => met[b.id]).length;
  return `<div class="card"><h2>🐕 Dog Book</h2><p class="soft" style="margin:0 0 10px">You’ve met <b>${n}</b> of ${BREEDS.length} breeds. Tap a dog to hear about it!</p>
    <div class="book">${BREEDS.map((b, i) => {
      if (met[b.id]) return `<button class="bk" data-a="dog" data-v="${b.id}">${dogSVG(b.id)}${esc(b.name)}<small>Found ${met[b.id]}×</small></button>`;
      const when = i < u ? 'Find it in a puzzle!' : account.user ? `Joins on Level ${D.debutLevel(i)}` : 'Sign in to meet';
      return `<div class="bk locked">${dogSVG(b.id, { shadow: '#b9c4b4' })}???<small>${when}</small></div>`;
    }).join('')}</div>
    <div class="row" style="margin-top:14px"><button class="btn gray" data-a="home">☰ Back</button></div></div>`;
}
function badgesHTML() {
  const have = new Set(D.earnedBadges(progress).map((b) => b.id));
  const group = (kind, title) => `<h2 style="margin-top:14px">${title}</h2><div class="medals">${D.BADGES.filter((b) => b.kind === kind).map((b) => medalHTML(b, have.has(b.id) ? '' : 'locked')).join('')}</div>`;
  return `<div class="card"><h2>🏅 Badges</h2><p class="soft" style="margin:0">You have <b>${have.size}</b> of ${D.BADGES.length}.
    Best 🔥 streak: <b>${progress.bestStreak}</b> · Best ⭐ perfect streak: <b>${progress.bestPerfect}</b> · Levels beaten: <b>${progress.wins}</b></p>
    ${group('streak', '🔥 Win streaks')}<p class="soft" style="margin:0">Levels in a row without running out of ❤️.</p>
    ${group('perfect', '⭐ Perfect streaks')}<p class="soft" style="margin:0">Levels in a row without losing a single ❤️ or using a 👃 sniff.</p>
    ${group('levels', '🏅 Levels beaten')}
    ${group('breeds', '🐕 Dog friends')}
    <div class="row" style="margin-top:14px;justify-content:center"><button class="btn gray" data-a="home">☰ Back</button></div></div>`;
}
// Every level beaten, by yard size, newest first: its stars and first time. Tap one to play it again.
function replayPicker() {
  const stars = progress.stars || '', last = progress.level - 1, sizes = new Map();
  for (let l = last; l >= 1; l--) { const { n } = D.levelSpec(l); if (!sizes.has(n)) sizes.set(n, []); sizes.get(n).push(l); }
  const lv = (l) => `<button class="btn small white" data-a="replay" data-v="${l}" aria-label="Level ${l}${timeSay('dogdoku', firstOf(l))}" style="min-width:76px;flex-direction:column;gap:0;min-height:64px">${l}<small style="font-size:11px">${'⭐'.repeat(+stars[l - 1] || 0)}</small>${timeTag('dogdoku', firstOf(l))}</button>`;
  showPanel(`<h2>📋 My levels</h2>${timesCard('dogdoku', Array.from({ length: last }, (_, i) => firstOf(i + 1)), 'ltbox')}
    ${[...sizes].map(([n, L], i) => `<details class="lvgrp" ${i ? '' : 'open'}><summary>${n}×${n} yards${groupTag('dogdoku', L.map(firstOf))}<span>${L.length}</span></summary><div class="row">${L.map(lv).join('')}</div></details>`).join('')}
    <p class="soft">Tap a level to play it again, just for fun: replays don’t change your times or streaks.</p>
    <div class="row"><button class="btn gray" data-a="closePanel">✖ Close</button></div>`);
}

/* ───────── buttons ───────── */
async function act(a, v) {
  switch (a) {
    case 'closePanel': closePanel(); if (screen === 'play') introBanner(); return;
    case 'sound': settings.sound = !settings.sound; saveSettings(); if (!settings.sound) speechSynthesis?.cancel(); render(); return;
    case 'settings': showSettings(); return;
    case 'set': settings[v] = !settings[v]; saveSettings(); showSettings(); if (screen === 'play') { refreshMarks(false); const tr = $('toolRow'); if (tr) tr.innerHTML = toolRowHTML(); lastTap = null; } $('top').innerHTML = topBar(); return;
    case 'help': showHelp(); return;
    case 'learn': startLesson(); return;
    case 'menu':
      if (G?.mode === 'lesson') { coach.exit(); return; }
      if (G?.mode === 'duel' && !G.over && screen === 'play') {
        showPanel(`<h2>⏱️ The clock keeps going!</h2><p style="font-size:19px">You can come back to this challenge, but the time doesn’t stop.</p>
          <div class="row"><button class="btn huge green" data-a="closePanel">▶ Keep playing</button></div>
          <div class="row"><button class="btn gray" data-a="duelLeave">☰ Leave it for now</button><button class="btn" data-a="duelQuit">🏳️ Give up this round</button></div>`);
        return;
      }
      // falls through
    case 'home': saveGame(); closePanel(); $('fx').innerHTML = ''; screen = 'menu'; G = null; render(); $('view').scrollTop = 0; return;
    case 'book': screen = 'book'; render(); $('view').scrollTop = 0; return;
    case 'badges': screen = 'badges'; render(); $('view').scrollTop = 0; return;
    case 'dog': showDog(v); return;
    case 'bark': bark(BREED_BY_ID[v]); return;
    case 'tool': tool = v; document.querySelectorAll('[data-a="tool"]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); blip(); return;
    case 'hint':
      // on the Dog Path, the first sniff of a level still going perfectly spoils the ⭐ perfect: ask first
      if (G?.mode === 'path' && account.user && G.hints === HINTS && G.lives === LIVES && !G.over) {
        showPanel(`<h2>👃 Use a sniff?</h2><p style="font-size:19px">Then this level won’t count as ⭐ perfect${progress.perfectStreak ? `, and your ⭐ perfect streak of ${progress.perfectStreak} will end` : ''}.</p>
          <div class="row"><button class="btn gray" data-a="closePanel">🐾 No, I’ll keep looking</button><button class="btn" data-a="hintYes">👃 Yes, sniff</button></div>`);
        return;
      }
      if (timed(G) && G.hints === HINTS && !G.over) {   // 📅 / 📬: say once what a sniff costs
        showPanel(`<h2>👃 Use a sniff?</h2><p style="font-size:19px">It adds ${PENALTY} seconds to your time.</p>
          <div class="row"><button class="btn gray" data-a="closePanel">🐾 No, I’ll keep looking</button><button class="btn" data-a="hintYes">👃 Yes, sniff</button></div>`);
        return;
      }
      hint(); return;
    case 'hintYes': closePanel(); hint(); return;
    case 'clearMarks':
      if (!G.marks.length) { toast('No ✖ marks to clear'); return; }
      showPanel(`<h2>🧽 Clear your ✖ marks?</h2><div class="row"><button class="btn gray" data-a="closePanel">No</button><button class="btn" data-a="clearYes">Yes, clear</button></div>`);
      return;
    case 'clearYes': G.marks = []; refreshMarks(false); saveGame(); closePanel(); return;
    case 'slot': {
      const b = BREED_BY_ID[G.breeds[+v]];
      if (G.found.some((i) => P.reg[i] === +v)) { bark(b); say(b.name); const s = document.querySelector(`.slot[data-v="${v}"]`); s.classList.remove('got'); void s.offsetWidth; s.classList.add('got'); }
      else toast('🐾 A dog is hiding in this color pen!');
      return;
    }
    case 'path': case 'nextLevel': {
      closePanel();
      const saved = load(playKey('path'));
      startGame(saved && saved.level === progress.level && stillFits(saved) ? saved : newGame('path', { level: progress.level }));
      return;
    }
    case 'replayPick': replayPicker(); return;
    case 'daily': {
      closePanel();
      if (dailyMine()) { toast('✅ You did today’s puzzle! A new one comes tomorrow.'); render(); return; }
      const saved = load(playKey('daily'));
      startGame(saved?.day === today() && stillFits(saved) ? saved : newGame('daily', { day: today() }));
      return;
    }
    case 'duelLeave': saveGame(); closePanel(); $('fx').innerHTML = ''; G = null; P = null; screen = 'menu'; render(); duel?.close(); return;
    case 'duelQuit': closePanel(); if (G?.mode === 'duel') { G.over = true; store(DKEY, null); G = null; P = null; screen = 'menu'; $('fx').innerHTML = ''; render(); duel?.finish(-1); } return;
    case 'replay': closePanel(); startGame(newGame('replay', { level: +v })); return;
    case 'practice': closePanel(); startGame(newGame('practice', { diff: v })); return;
    case 'resumePractice': { const pp = load(playKey('practice')); startGame(stillFits(pp) ? pp : newGame('practice', { diff: pp?.diff in D.PRACTICE ? pp.diff : 'easy' })); return; }
    case 'retry': {
      closePanel();
      if (G.mode === 'path') startGame(newGame('path', { level: progress.level }));
      else { usageStart(); startGame({ ...G, found: [], marks: [], bad: [], lives: LIVES, hints: HINTS, hintCell: -1, over: false, secs: 0 }); }
      return;
    }
    case 'avatar': if (await openAvatarBuilder()) render(); return;
    case 'showSignIn': form.showSignIn = true; form.msg = ''; render(); return;
    case 'hideSignIn': form.showSignIn = false; form.msg = ''; render(); return;
    case 'signOut': await signOut(); switchedUser(); return;
    case 'signIn':
      form.msg = v === '1' ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, v === '1'); form.pin = ''; form.showSignIn = false; form.msg = ''; toast(`Hi ${account.user.name}! 🐶`); switchedUser(); }
      catch (e) { form.msg = e.message || String(e); render(); }
      return;
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  audio();
  act(b.dataset.a, b.dataset.v);
});
document.addEventListener('input', (e) => { const f = e.target.dataset?.f; if (f) form[f] = e.target.value; });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.f) act('signIn', '0'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); else t0 = Date.now(); });   // time away doesn't count
// the ⏱️ clock while playing
setInterval(() => { const c = $('clock'); if (c && G && !G.over && screen === 'play') c.textContent = fmtTime(shownSecs()); }, 1000);
addEventListener('pagehide', saveGame);

/* ───────── how many family players have beaten a level (dogdoku_level_info in dogdoku.sql) ───────── */
const levelInfo = new Map(); // level → { solved, players }
async function fetchLevelInfo(L, fresh = false) {
  if (!sb || !account.user) return null;
  if (levelInfo.has(L) && !fresh) return levelInfo.get(L);
  try {
    const { data, error } = await sb.rpc('dogdoku_level_info', { p_level: L });
    if (error || !data) return null;
    levelInfo.set(L, data);
    return data;
  } catch { return null; }
}
function levelInfoText(L, info) {
  if (!info) return '';
  if (!info.solved) return `🌟 Nobody has beaten Level ${L} yet. Be the first!`;
  return `🐾 ${info.solved} of ${info.players} player${info.players === 1 ? '' : 's'} ${info.solved === 1 ? 'has' : 'have'} beaten Level ${L}.`;
}
// Fill in the line under the hearts once the count arrives.
async function showLevelInfo() {
  if (!G || G.mode === 'practice') return;
  const L = G.level, info = await fetchLevelInfo(L);
  const el = $('lvlInfo');
  if (!el || !G || G.level !== L || !info) return;
  if (G.mode === 'path') G.solvedBefore = info.solved;
  el.textContent = levelInfoText(L, info); el.hidden = false;
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const rankLine = () => (account.user ? placeHTML('dogdoku', progress.level - 1).replace('<p ', '<p class="note" style="background:#e7f5ff" ') : '');

/* ───────── 📅 Daily Sudogku ─────────
   Everyone gets the same 10×10 yard each day (dailyPuzzle() in engine.js, ready-made in daily.js). The first try counts:
   its time, plus 30 seconds for each ❤️ lost or 👃 sniff, goes on today's board (dogdoku/supabase/dogdoku_daily.sql,
   which keeps an account's first result for the day). Guests can play it too, but only accounts are on the board. */
let dailyInfo = null;   // { day, played, solved, best, mine, people: [me and my friends] } from dogdoku_daily_day()
const today = () => D.dailyDay();
function dailyMine() {   // my result today: kept on this device, or the account's from another device
  const d = load(dailyKey());
  if (d?.day === today()) return d.res;
  const m = dailyInfo?.day === today() && account.user ? dailyInfo.mine : null;
  return m ? { solved: m.solved, score: m.score } : null;
}
const placeWord = (n) => (n === 1 ? '🥇 1st' : n === 2 ? '🥈 2nd' : n === 3 ? '🥉 3rd' : ordinal(n));
function dailyCountsHTML(info) {
  if (!info) return '';
  if (!info.solved) return `<p class="soft" style="margin:6px 0">🌟 Nobody has solved today’s puzzle yet. Be the first!</p>`;
  return `<p class="soft" style="margin:6px 0">🏆 Fastest today: <b>${fmtTime(info.best)}</b> · ${info.solved} solved${info.played > info.solved ? ` of ${info.played}` : ''}</p>`;
}
function dailyBoardHTML() {
  const info = dailyInfo?.day === today() ? dailyInfo : null, mine = dailyMine();
  if (!info) return navigator.onLine === false ? '<p class="soft">📶 Today’s times show up when you’re online.</p>' : '<p class="soft">⏳ Getting today’s times…</p>';
  const me = account.user?.id, people = info.people || [];
  wantAvatars(people.map((p) => p.id));
  const rows = people.map((p) => `<div class="drow${p.id === me ? ' me' : ''}"><span class="rk">${p.solved ? (p.place <= 3 ? ['🥇', '🥈', '🥉'][p.place - 1] : p.place) : '·'}</span><span class="av">${avatarHTML(p.id, '🐶', '100%')}</span><span class="nm">${esc(p.id === me ? 'You' : p.name)}</span><b>${p.solved ? fmtTime(p.score) : '🙀'}</b></div>`).join('');
  const place = mine?.solved && info.mine?.place ? `<div class="big1">${placeWord(info.mine.place)} of ${info.solved} today!</div>` : '';
  return `${place}${rows ? `<div class="dboard">${rows}</div>` : ''}${dailyCountsHTML(info)}
    ${account.user ? (people.length <= 1 ? '<p class="soft" style="margin:4px 0">👥 Your friends’ times show here too.</p>' : '') : '<p class="note">🔑 Sign in to be on the leaderboard tomorrow.</p>'}`;
}
function dailyCard() {
  const day = today(), mine = dailyMine(), info = dailyInfo?.day === day ? dailyInfo : null;
  const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const head = `<h2>📅 Daily Sudogku <small class="soft">${esc(date)}</small></h2>`;
  if (mine) {
    return `<div class="card daily done" id="dailyCard">${head}
      <div class="big1">${mine.solved ? `✅ Your time: ${fmtTime(mine.score)}` : '🙀 The cats won today.'}</div>
      ${dailyBoardHTML()}<p class="soft" style="margin:4px 0 0">🐾 A new puzzle comes tomorrow!</p></div>`;
  }
  const saved = load(playKey('daily')), going = saved?.day === day && (saved.found?.length || saved.bad?.length);
  return `<div class="card daily" id="dailyCard">${head}
    <p style="margin:0 0 6px;font-weight:700">The same 10×10 yard for everyone today. Your first try counts: fastest time wins!</p>
    ${dailyCountsHTML(info)}
    <button class="btn huge" data-a="daily">${going ? '▶ Keep going' : '▶ Play today’s puzzle'}</button>
    ${account.user ? '' : '<p class="note">🔑 Sign in to be on today’s leaderboard.</p>'}</div>`;
}
let dailyAt = 0;
async function fetchDaily(force = false) {
  if (!sb || (!force && Date.now() - dailyAt < 60000 && dailyInfo?.day === today())) return;
  dailyAt = Date.now();
  try {
    const day = today(), { data, error } = await sb.rpc('dogdoku_daily_day', { p_day: day });
    if (error || !data) return;
    dailyInfo = { ...data, day, who: account.user?.id || null };
    if (screen === 'menu') render();
    const b = $('dailyBoard'); if (b) b.innerHTML = dailyBoardHTML();
  } catch { /* offline: the card works without it */ }
}
// Send a finished daily to the account (again later if it didn't go).
async function sendDaily() {
  const d = load(dailyKey());
  if (!d || d.sent || !account.user || !sb) return fetchDaily();
  if (d.who && d.who !== account.user.id) return;
  try {
    const { data, error } = await sb.rpc('dogdoku_daily_save', { p: { day: d.day, solved: d.res.solved, secs: d.res.secs, lost: d.res.lost, sniffs: d.res.sniffs } });
    if (error) { if (/too late|bad/i.test(error.message || '')) store(dailyKey(), { ...d, sent: true }); return; }
    store(dailyKey(), { ...d, sent: true });
    if (data) { dailyInfo = { ...data, day: d.day, who: account.user.id }; dailyAt = Date.now(); }
    const b = $('dailyBoard'); if (b) b.innerHTML = dailyBoardHTML();
    if (screen === 'menu') render();
  } catch { /* offline: tried again when the page opens or comes back online */ }
}
function dailyDone(won) {
  const lost = LIVES - G.lives, sniffs = HINTS - G.hints, secs = Math.max(1, Math.round(G.secs)), score = secs + PENALTY * (lost + sniffs);
  const res = { solved: won, secs, lost, sniffs, score };
  store(dailyKey(), { day: G.day, res, sent: false, who: account.user?.id || null });
  store(playKey('daily'), null);
  if (won) {
    document.querySelectorAll('#board .dog').forEach((d, k) => { d.style.setProperty('--dd', `${k * 0.1}s`); d.classList.add('dance', 'happy'); });
    confetti(); fanfare();
  } else sadTrombone();
  const extra = lost + sniffs ? `<p class="soft" style="margin:2px 0">${fmtTime(secs)} + ${PENALTY * (lost + sniffs)} sec for ${[lost ? `${lost} ❤️` : '', sniffs ? `${sniffs} 👃` : ''].filter(Boolean).join(' and ')}</p>` : '';
  setTimeout(() => {
    showPanel(`<h2>${won ? '🎉 Today’s puzzle: done!' : '🙀 Oh no!'}</h2>
      ${won ? `<div class="big1">⏱️ ${fmtTime(score)}</div>${extra}` : '<div class="big1">The sneaky cats scared the dogs away!</div><p class="soft">Only the first try counts. A new puzzle comes tomorrow!</p>'}
      <div id="dailyBoard">${dailyBoardHTML()}</div>
      <div class="row"><button class="btn gray" data-a="menu">☰ Menu</button></div>`);
    if (won) say('Daily puzzle done!');
  }, won ? 900 : 0);
  sendDaily();
}

/* ───────── 📬 challenges ─────────
   Take-your-time duels with a friend (the shared ../pinochle/js/duel.js): you both get the same new puzzle, one after the
   other, and the quicker one wins the round. The clock is real time from Start (it keeps going if the page closes), plus 30
   seconds for each ❤️ lost or 👃 sniff; losing all 3 ❤️ loses the round. The puzzle itself is saved in the challenge
   ({ d: size, s: seed, n, p: pens then dogs }), so a newer puzzle maker never changes one being played. */
let duel = null;
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const DUEL_SIZES = { easy: '🐶 5×5', medium: '🐕 7×7', hard: '🦮 8×8', ultra: '🐺 10×10', giant: '🦴 12×12' };
function makeDuelPuzzle(diff) {
  const d = diff in DUEL_SIZES ? diff : 'medium', seed = (Math.random() * 2 ** 32) >>> 0, p = D.practicePuzzle(d, seed);
  return { d, s: seed, n: p.n, p: p.reg.map((g) => B36[g]).join('') + p.sol.map((c) => B36[c]).join('') };
}
const okDuelZ = (z) => !!z && Number.isInteger(z.n) && z.n >= 5 && z.n <= 12 && typeof z.p === 'string' && z.p.length === z.n * z.n + z.n && /^[0-9a-b]+$/.test(z.p);
function duelPuzzle(z) {
  const n = z.n, reg = Array.from(z.p.slice(0, n * n), (c) => B36.indexOf(c)), sol = Array.from(z.p.slice(n * n), (c) => B36.indexOf(c));
  return { n, reg, sol, dogs: sol.map((c, r) => r * n + c), tier: 0, seed: (z.s >>> 0) || 1, diff: z.d };
}
function duelDone(won) {
  const ms = won ? Math.round((playSecs() + penalty(G)) * 1000) : -1, g = G;
  store(DKEY, null);
  if (won) { document.querySelectorAll('#board .dog').forEach((d, k) => { d.style.setProperty('--dd', `${k * 0.1}s`); d.classList.add('dance', 'happy'); }); confetti(); fanfare(); }
  else sadTrombone();
  setTimeout(() => { if (G !== g) return; G = null; P = null; screen = 'menu'; closePanel(); $('fx').innerHTML = ''; render(); duel?.finish(ms); }, won ? 1400 : 900);
}
const duelSignIn = (why) => import('../pinochle/js/cloudlogin.js').then((m) => m.openSignIn(why)).then((ok) => { if (ok) switchedUser(); return ok; });
async function startDuels() {
  const link = new URLSearchParams(location.search).get('g');
  const box = () => $('duelBox');
  if (!sb) { duel = null; if (box()) box().innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const M = await import('../pinochle/js/duel.js');
  duel = new M.Duel({ game: 'dogdoku', label: '🐶 Sudogku', signIn: duelSignIn, failed: '🙀 ran out of ❤️',
    stop: () => { if (G?.mode === 'duel') return; G = null; P = null; screen = 'menu'; render(); },
    options: [['diff', 'How big a yard?', DUEL_SIZES, 'medium']],
    puzzle: (o) => makeDuelPuzzle(o.diff),
    play: (z, d) => {
      if (!okDuelZ(z)) { duel.finish(-1); return; }
      const was = load(DKEY), g = newGame('duel', { z, duel: d });
      if (was?.at === d.t0) for (const k of ['found', 'marks', 'bad', 'lives', 'hints', 'hintCell']) if (was[k] != null) g[k] = was[k];
      closePanel(); startGame(g);
      toast(`📬 vs ${d.name}: each ❤️ or 👃 adds ${PENALTY} sec`, 3000);
    } });
  if (box()) box().innerHTML = duel.card();
  if (link) duel.open(link); else duel.start();
  if (!link && lastWay() === 'duel') scrollToLast(() => (screen === 'menu' ? box() : null));   // a challenge was the last thing played
}

/* ───────── the account: send results, fetch progress ───────── */
const missingFn = (e) => /PGRST202|could not find the function|does not exist|schema cache/i.test(`${e?.code} ${e?.message}`);
let flushing = false;
async function flushPending() {
  if (!account.user || !sb) { fetchDaily(); return; }
  if (flushing) return;
  flushing = true;
  const me = account.user.id;
  try {
    let q = load(pendKey(), []);
    while (q.length) {
      const { data, error } = await sb.rpc('dogdoku_report', { r: q[0] });
      if (account.user?.id !== me) return;
      if (error) {
        if (missingFn(error)) { serverState = 'missing'; return; }
        if (/bad|unknown|invalid/i.test(error.message || '')) { q.shift(); store(pendKey(), q); continue; } // a result the server will never take
        serverState = 'offline'; return;
      }
      q.shift(); store(pendKey(), q);
      if (data) { progress = { ...D.newProgress(), ...data }; saveProgress(); }
    }
    const { data, error } = await sb.rpc('dogdoku_my_progress');
    if (account.user?.id !== me) return;
    if (error) { serverState = missingFn(error) ? 'missing' : 'offline'; return; }
    serverState = 'ok';
    if (data) { progress = { ...D.newProgress(), ...data }; saveProgress(); }
    // ⏱️ first times on the Dog Path, from every try the account has
    const ft = await sb.rpc('jg_level_times', { p_game: 'dogdoku' });
    if (account.user?.id === me && !ft.error && ft.data?.mine) { for (const [k, v] of Object.entries(ft.data.mine)) firsts[k] = v == null ? 'x' : +v; store(firstKey(), firsts); }
  } catch { serverState = 'offline'; } finally {
    flushing = false;
    sendDaily();   // 📅 a finished daily that hasn't reached the account yet (or just today's numbers)
    if (screen === 'menu' || screen === 'badges' || screen === 'book') render();
  }
}
function switchedUser() {
  loadProgress(); serverState = 'unknown';
  if (dailyInfo?.who !== (account.user?.id || null)) { dailyInfo = null; dailyAt = 0; }   // 📅 "mine" and friends are someone else's
  duel?.start();
  if (screen !== 'play') { screen = 'menu'; render(); }
  flushPending();
}
onAvatars(() => { if (screen === 'menu') render(); });
addEventListener('online', flushPending);

render();
if (lastWay() === 'practice') scrollToLast(() => $('quick'));   // 🎯 Quick play was the last thing played
if (account.user) wantAvatars([account.user.id]);
verify().then(() => { if (account.user) wantAvatars([account.user.id]); switchedUser(); }).catch(() => flushPending()).finally(() => startDuels().catch((e) => console.warn('duel', e)));
// for automated tests and the browser console
window.dogdoku = { get game() { return G; }, get puzzle() { return P; }, get progress() { return progress; }, get duel() { return duel; } };
if (location.hash === '#daily') { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => $('dailyCard')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80); }   // from the home page's 📅 Today's puzzles
