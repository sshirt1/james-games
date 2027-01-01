// 🍪 Treat Tray: the screens. The puzzle rules are in engine.js, the puzzles in levels.js (24 to a group).
import { SHAPES, COLORS, BANDS, shapeOf, colorOf, matches, solve, solved, makeChallenge, okClues } from './engine.js';
import { LEVELS } from './levels.js';
import { accounts, openSignIn } from '../pinochle/js/cloudlogin.js';
import { placeHTML } from '../pinochle/js/place.js';
import { timeTag, timeSay, groupTag, timesCard, short } from '../pinochle/js/leveltimes.js';
const $ = (id) => document.getElementById(id), KEY = 'treatTray.v1', still = matchMedia('(prefers-reduced-motion:reduce)').matches;
let S = null; try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* */ }
S = { done: {}, cur: null, times: {}, ...(S || {}) };   // times: { f: {level: first time, for good, with PEN for each hint}, sp: [level, seconds, hints] spent so far on the one not solved yet }. done: {level: 2 = no hints, 1 = with hints}; cur: the puzzle being played
const local = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
const save = () => { if (P) return; if (G?.duel) { keepDuel(); return; } spent(); S.dirty = (S.dirty || 0) + 1; local(); clearTimeout(sendT); sendT = setTimeout(send, 4000); };
let sendT = 0, acct = null;
let G = null, P = null, coach = null, sel = null, noting = false, past = [], duel = null, duelClock = null;

// ---- the treats: a shape tells which biscuit, a color which icing. Each icing has its own topping too, so nobody needs to tell the colors apart. ----
const BODY = { cookie: 'M50 5c25 0 45 20 45 45S75 95 50 95 5 75 5 50 25 5 50 5z', heart: 'M50 93C20 72 4 54 4 33 4 17 16 7 29 7c9 0 17 5 21 13C54 12 62 7 71 7c13 0 25 10 25 26 0 21-16 39-46 60z', star: 'M50 3c4 0 6 3 8 7l9 20 22 3c8 1 10 8 5 13L78 62l4 22c1 8-5 12-12 8L50 81 30 92c-7 4-13 0-12-8l4-22L6 46c-5-5-3-12 5-13l22-3 9-20c2-4 4-7 8-7z' };
const ICE = { pink: ['#ff8fb8', '#e8487f'], mint: ['#7fe3c4', '#1fa583'], lemon: ['#ffe45c', '#e0a800'], none: ['#fff', '#b79aa6'] };
const TOP = {
  pink: '<g stroke-width="5" stroke-linecap="round"><path d="m32 38 7 5" stroke="#fff"/><path d="m60 30-6 6" stroke="#7048e8"/><path d="m66 48 7 3" stroke="#fff"/><path d="m46 52-3 8" stroke="#ffd43b"/><path d="m60 66 7-4" stroke="#fff"/></g>',
  mint: '<g stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none"><path d="M30 42q10-9 20 0t20 0M32 60q9-8 18 0t18 0"/></g>',
  lemon: '<g fill="#fff"><circle cx="50" cy="34" r="6"/><circle cx="33" cy="46" r="6"/><circle cx="67" cy="46" r="6"/><circle cx="50" cy="56" r="6"/></g>',
};
$('defs').innerHTML = Object.entries(ICE).map(([k, [a, b]]) => `<radialGradient id="g-${k}" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join('') + '<linearGradient id="g-dough" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eeb878"/><stop offset="1" stop-color="#b87637"/></linearGradient>';
// s or k can be -1: only the color (a dollop of icing) or only the shape (a plain biscuit with a ?)
function art(s, k, cls = '') {
  const name = k >= 0 && s >= 0 ? `${COLORS[k]} ${SHAPES[s]}` : s >= 0 ? `a ${SHAPES[s]}, any color` : `something ${COLORS[k]}`, o = `<svg class="${cls}" viewBox="0 0 100 100" role="img" aria-label="${name}">`;
  if (s < 0) return `${o}<path d="M50 14c14-6 30 2 32 16 12 8 10 28-4 34-4 16-26 22-38 12-16 4-30-10-25-25-9-14 2-32 18-31 5-5 11-7 17-6z" fill="url(#g-${COLORS[k]})" stroke="${ICE[COLORS[k]][1]}" stroke-width="4" stroke-dasharray="9 6"/>${TOP[COLORS[k]]}</svg>`;
  if (k < 0) return `${o}<path d="${BODY[SHAPES[s]]}" fill="#fff" stroke="#9b7386" stroke-width="6"/><text x="50" y="66" text-anchor="middle" font-family="Fredoka,system-ui,sans-serif" font-weight="700" font-size="44" fill="#9b7386">?</text></svg>`;
  const b = BODY[SHAPES[s]], c = COLORS[k];
  return `${o}<path d="${b}" fill="url(#g-dough)" stroke="#8f5423" stroke-width="3"/><path d="${b}" transform="translate(50 48) scale(.8) translate(-50 -49)" fill="url(#g-${c})"/><g transform="translate(50 48) scale(.92) translate(-50 -49)">${TOP[c]}</g><path d="M27 27q8-9 18-10" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".7"/></svg>`;
}
const treat = (t, cls) => art(shapeOf(t), colorOf(t), cls);
function clueHTML(c, ok) { const cells = Array(c.w * c.h).fill('<i class="q"></i>'); for (const [x, y, s, k] of c.c) cells[y * c.w + x] = `<i>${art(s, k)}</i>`; return `<div class="clue ${ok ? 'ok' : ''} ${c.w === 3 && c.h === 3 ? 'whole' : ''}" style="grid-template-columns:repeat(${c.w},auto)">${cells.join('')}</div>`; }

// ---- playing ----
const PEN = 20, first = (n) => S.times.f?.[n] ?? null;   // seconds a 💡 adds, in levels and challenges
// t: seconds so far. A tray begun before there was a clock has none, so it never gets a time.
function open(n) {
  const sp = !S.done[n] && S.times.sp?.[0] === n ? S.times.sp : [n, 0, 0];
  if (S.cur?.n !== n) S.cur = { n, tray: Array(9).fill(null), nt: Array.from({ length: 9 }, () => [-1, -1]), hints: sp[2], t: sp[1] };
  else if (S.cur.t == null && !S.cur.hints && S.cur.tray.every((t) => t == null)) S.cur.t = sp[1];
  G = S.cur; begin(); if (G.tray.every((t) => t == null)) window.jgUsage?.start();
}
// What's been spent on an unsolved puzzle stays when its tray is emptied or another one is opened
function spent() { const c = S.cur; if (c && c.t != null && !S.done[c.n]) S.times.sp = [c.n, c.t, c.hints]; }
function begin() { G.clues ||= null; sel = null; noting = false; past = []; $('start').hidden = true; save(); render(); }
const clues = () => (P ? P.clues : G.duel ? G.list[G.i] : LEVELS[G.n]);
const answer = () => solve(clues(), 1)[0];
const keep = () => { past.push(JSON.stringify([G.tray, G.nt])); if (past.length > 60) past.shift(); };
function put(cell, t) {
  if (P && !(cell === P.want[0] && t === P.want[1])) { P.miss = true; sel = null; render(); return; }
  if (P?.lock.includes(cell)) return; keep();
  const from = G.tray.indexOf(t), was = G.tray[cell]; if (from >= 0) G.tray[from] = from === cell ? null : was; G.tray[cell] = t; sel = null; pop = cell; save(); render(); check();
}
function lift(cell) { if (P) return; keep(); G.tray[cell] = null; save(); render(); }
let pop = -1;
function check() {
  if (!solved(G.tray, clues())) { if (!P && G.tray.every((t) => t != null)) say('Almost! Look at the clues with no ✓.'); return; }
  if (P) return; if (G.duel) { duelSolved(); return; }
  const was = S.done[G.n], t = G.t == null ? null : Math.max(1, G.t), help = PEN * G.hints;
  if (!was && t != null) S.times.f = { ...S.times.f, [G.n]: t + help }; if (S.times.sp?.[0] === G.n) delete S.times.sp;
  S.done[G.n] = Math.max(S.done[G.n] || 0, G.hints ? 1 : 2); S.cur = null; save();
  party(); setTimeout(() => {
    const up = LEVELS.findIndex((_, i) => !S.done[i]), more = up >= 0;
    ask(`<h2>🎉 Yummy! Perfect tray!</h2><p>${G.hints ? `Solved with ${G.hints === 1 ? '1 hint' : G.hints + ' hints'}.` : '⭐ Solved with no hints!'}</p>${t == null ? '' : `<p>⏱️ ${short('treat_tray', t)}${was ? (first(G.n) ? ` · first time ${short('treat_tray', first(G.n))}` : '') : help ? ` + ${short('treat_tray', help)} for 💡 = <b>${short('treat_tray', t + help)}</b>` : ''}</p>`}${placeHTML('treat_tray', Object.keys(S.done).length, 'puzzle')}${more ? `<button class="wide go" data-v="next">▶️ Next puzzle</button>` : '<p>You solved every single one, all the way to Master!</p>'}<button class="wide" data-v="menu">🍪 Pick a puzzle</button>`, (v) => (v === 'next' ? open(up) : menu()));
  }, still ? 200 : 900);
}
const soloTime = () => (G.t == null ? '' : ` · ${innerWidth < 500 ? '' : '⏱️ '}${short('treat_tray', G.t)}`);
setInterval(() => { if (!G || P || G.duel || G.t == null || document.hidden || $('dlg').open || !$('start').hidden || solved(G.tray, clues())) return; G.t++; if (G.t % 15 === 0) { spent(); local(); } $('title').textContent = $('title').textContent.replace(/ · .*$/, '') + soloTime(); }, 1000);
function render() {
  const cl = clues(); $('title').textContent = P ? '🎓 Practice' : G.duel ? duelTitle() : `${innerWidth < 500 && G.t != null ? '' : BANDS[Math.floor(G.n / 24)].icon + ' '}${innerWidth < 500 ? '' : 'Puzzle '}${G.n + 1}${soloTime()}`;
  document.body.classList.toggle('prac', !!P); for (const id of ['undo', 'clear', 'hint']) $(id).hidden = !!P; $('notes').hidden = !!P;
  $('clues').innerHTML = cl.map((c) => clueHTML(c, matches(G.tray, c) >= 0)).join('');
  $('tray').innerHTML = G.tray.map((t, i) => { const [s, k] = G.nt[i]; return `<button class="cell ${i === pop ? 'pop' : ''}" data-cell="${i}" aria-label="Row ${Math.floor(i / 3) + 1}, spot ${i % 3 + 1}${t == null ? ', empty' : `, ${COLORS[colorOf(t)]} ${SHAPES[shapeOf(t)]}`}">${t != null ? treat(t, 'big') : s >= 0 || k >= 0 ? `<span class="nt">${s >= 0 ? art(s, -1) : '<b></b>'}${k >= 0 ? art(-1, k) : ''}</span>` : ''}</button>`; }).join(''); pop = -1;
  $('notes').setAttribute('aria-pressed', noting); $('notes').textContent = noting ? '✏️ Notes: on' : '✏️ Notes'; $('shelf').className = noting ? 'nts' : '';
  $('shelf').innerHTML = noting ? [0, 1, 2].map((s) => `<button class="tr ${sel === 's' + s ? 'sel' : ''}" data-t="s${s}">${art(s, -1)}</button>`).join('') + [0, 1, 2].map((k) => `<button class="tr ${sel === 'k' + k ? 'sel' : ''}" data-t="k${k}">${art(-1, k)}</button>`).join('')
    : [0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => `<button class="tr ${G.tray.includes(t) ? 'used' : ''} ${sel === t ? 'sel' : ''}" data-t="${t}" ${G.tray.includes(t) ? 'disabled' : ''}>${treat(t)}</button>`).join('');
  fit(); $('undo').disabled = !past.length; $('undo').style.opacity = past.length ? 1 : 0.4; tip();
}
// Make the clues and the tray as big as this screen allows
let fitKey = '';
function fit() {
  const c = $('clues'), t = $('tray'), pl = $('play'), key = [innerWidth, innerHeight, P ? 'p' : G.duel ? 'd' + G.i : G.n].join(), wide = getComputedStyle($('main')).flexDirection === 'row';
  if (key === fitKey) { apply(); return; } fitKey = key;
  const ok = () => c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth + 1 && pl.scrollHeight <= pl.clientHeight + 1;
  for (let s = wide ? 176 : Math.min(innerWidth * 0.27, 150); s >= 56; s -= 6) for (let k = wide ? 76 : 36; k >= (wide ? 40 : 27); k -= 3) { size = [k, s]; apply(); if (ok()) return; }
}
let size = [30, 90];
function apply() { $('clues').style.setProperty('--c', size[0] + 'px'); $('tray').style.setProperty('--s', size[1] + 'px'); }
addEventListener('resize', () => { if (G && $('start').hidden) fit(); });
document.fonts?.ready.then(() => { fitKey = ''; if (G && $('start').hidden) fit(); });
const parseT = (s) => (/^\d$/.test(s) ? +s : s);
function use(cell, t) {
  if (typeof t === 'string') { if (G.tray[cell] != null) return; keep(); const j = t[0] === 's' ? 0 : 1, v = +t[1]; G.nt[cell][j] = G.nt[cell][j] === v ? -1 : v; save(); render(); } else put(cell, t);
}
// tap a treat then a spot, or drag it there; tap a treat in the tray to pick it up again
let drag = null;
const cellAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-cell]');
document.addEventListener('pointerdown', (e) => {
  if (!G || !$('start').hidden) return; const b = e.target.closest('.tr'), c = e.target.closest('[data-cell]');
  if (b) drag = { t: parseT(b.dataset.t), x: e.clientX, y: e.clientY, el: b, id: e.pointerId }; else if (c && G.tray[+c.dataset.cell] != null && !P) drag = { t: G.tray[+c.dataset.cell], from: +c.dataset.cell, x: e.clientX, y: e.clientY, el: c, id: e.pointerId };
  if (drag?.el.hasPointerCapture?.(e.pointerId)) drag.el.releasePointerCapture(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; if (!drag.g && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
  if (!drag.g) { const g = drag.g = document.createElement('div'); g.id = 'ghost'; const w = drag.w = $('tray').querySelector('.cell').offsetWidth * 0.95; g.style.width = g.style.height = w + 'px'; const sv = drag.el.querySelector('svg'); g.innerHTML = sv.outerHTML; document.body.append(g); drag.el.style.opacity = 0.25; }
  drag.g.style.left = e.clientX - drag.w / 2 + 'px'; drag.g.style.top = e.clientY - drag.w * 0.75 + 'px';
  document.querySelectorAll('.aim').forEach((x) => x.classList.remove('aim')); cellAt(e.clientX, e.clientY - drag.w * 0.25)?.classList.add('aim');
});
let dragged = 0;
function drop(e, cancel) {
  if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.g) return; dragged = Date.now(); d.g.remove(); d.el.style.opacity = '';
  document.querySelectorAll('.aim').forEach((x) => x.classList.remove('aim'));
  const c = !cancel && cellAt(e.clientX, e.clientY - d.w * 0.25); if (c) { if (+c.dataset.cell !== d.from) use(+c.dataset.cell, d.t); } else if (!cancel && d.from != null) lift(d.from);
}
document.addEventListener('pointerup', (e) => drop(e)); document.addEventListener('pointercancel', (e) => drop(e, true));
$('main').addEventListener('click', (e) => {
  if (Date.now() - dragged < 250) return; const b = e.target.closest('.tr'), c = e.target.closest('[data-cell]');
  if (b) { const t = parseT(b.dataset.t); sel = sel === t ? null : t; render(); } else if (c) {
    const i = +c.dataset.cell; if (sel != null) use(i, sel); else if (G.tray[i] != null) { if (!P) { const t = G.tray[i]; lift(i); if (!noting) { sel = t; render(); } } } else if (!P) say('Pick a treat first, then tap a spot.');
  }
});
$('notes').onclick = () => { noting = !noting; sel = null; render(); };
$('undo').onclick = () => { if (past.length) { [G.tray, G.nt] = JSON.parse(past.pop()); sel = null; save(); render(); } };
$('clear').onclick = () => { if (G.tray.every((t) => t == null) && G.nt.every(([a, b]) => a < 0 && b < 0)) return; ask('<h2>Empty the tray?</h2><button class="wide go" data-v="n">Keep playing</button><button class="wide" data-v="y">🧹 Empty it</button>', (v) => { if (v === 'y') { keep(); G.tray = Array(9).fill(null); G.nt = Array.from({ length: 9 }, () => [-1, -1]); save(); render(); } }); };
$('hint').onclick = () => {
  const a = answer(), bad = G.tray.findIndex((t, i) => t != null && t !== a[i]); G.hints++; if (G.duel) { G.pen += PEN; keepDuel(); say('💡 +20 seconds'); }
  if (bad >= 0) { save(); say('This one belongs somewhere else.'); const c = $('tray').children[bad]; c.classList.add('shake', 'aim'); setTimeout(() => c.classList.remove('shake', 'aim'), 1600); return; }
  // the emptiest help first: a treat that a clue shows
  const free = G.tray.map((t, i) => i).filter((i) => G.tray[i] == null); if (!free.length) return; const i = free[Math.floor(Math.random() * free.length)]; put(i, a[i]);
};
$('menu').onclick = () => { if (P) coach.exit(); else if (G?.duel) duelMenu(); else { if (G && S.cur) save(); menu(); } };

function say(t) { let e = document.getElementById('say'); if (!e) { e = document.createElement('div'); e.id = 'say'; e.setAttribute('role', 'status'); e.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);background:#4a2338;color:#fff;border-radius:16px;padding:12px 18px;z-index:9;font-weight:600;width:max-content;max-width:calc(100vw - 30px)'; document.body.append(e); } e.textContent = t; e.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { e.hidden = true; }, 2600); }
function ask(html, then) { const d = $('dlg'); d.innerHTML = html; d.oncancel = (e) => e.preventDefault(); d.onclick = (e) => { const v = e.target.dataset?.v; if (v) { d.close(); then?.(v); } }; d.showModal(); }
function party() { if (!still) for (let i = 0; i < 26; i++) { const e = document.createElement('div'); e.className = 'fall'; e.style.left = Math.random() * 96 + 'vw'; e.style.animationDelay = Math.random() + 's'; e.innerHTML = treat(i % 9); document.body.append(e); setTimeout(() => e.remove(), 4200); } }

// ---- start screen ----
let shown = -1;   // the group that was open last time, so a fold you opened stays open when the screen is drawn again
function menu() {
  const was = !$('start').hidden && [...document.querySelectorAll('#start details')].map((d) => d.open);
  G = null; const up = LEVELS.findIndex((_, i) => !S.done[i]);   // one puzzle at a time: only the first unsolved one is open
  const next = S.cur ? S.cur.n : LEVELS.findIndex((_, i) => !S.done[i]), any = Object.keys(S.done).length || S.cur, here = Math.floor((next < 0 ? LEVELS.length - 1 : next) / 24);
  document.body.classList.remove('prac'); $('start').hidden = false;
  $('start').innerHTML = `<div class="card"><div class="show">${[0, 4, 8].map((t) => treat(t)).join('')}</div><h2>Treat Tray</h2><p>Use the clues to work out where every treat goes!</p>${placeHTML('treat_tray', Object.keys(S.done).length, 'puzzle')}
    <button class="wide go" data-open="${next < 0 ? 0 : next}">▶️ ${S.cur ? 'Keep going' : any ? 'Next puzzle' : 'Play'}</button><button class="wide" id="how" data-played="${Object.keys(S.done).length}">❓ How to play</button><button class="wide learn" id="learn">🎓 Learn to play</button>${acct?.account.user ? `<p id="cloud" style="margin:18px 0 4px">☁️ Saved on ${esc(acct.account.user.name)}'s account</p>` : '<button class="wide" id="signin">🔑 Sign in to keep your stars</button>'}<a class="ic" style="margin-top:12px;font-size:18px" href="../">🏠 All games</a></div>
    <div class="card" data-duel>${duel ? duel.card() : '<h3>📬 Challenge a friend</h3><p>⏳ One moment…</p>'}</div>
    ${timesCard('treat_tray', Object.keys(S.done).map(first))}
    ${BANDS.map((b, k) => { const ns = Array.from({ length: 24 }, (_, i) => k * 24 + i); return `<details class="card grp" ${(was && here === shown ? was[k] : k === here) ? 'open' : ''}><summary>${b.icon} ${b.name}${groupTag('treat_tray', ns.map(first))}<span>${ns.filter((n) => S.done[n]).length === 24 ? '✅ ' : ''}${ns.filter((n) => S.done[n]).length} of 24</span></summary><div class="nums">${ns.map((n) => `<button data-open="${n}" ${S.done[n] || n === up || n === S.cur?.n ? '' : 'disabled'} class="${S.done[n] === 2 ? 's' : S.done[n] ? 'd' : n === up ? 'up' : ''}" aria-label="Puzzle ${n + 1}${S.done[n] ? ', solved' : ''}${timeSay('treat_tray', first(n))}">${n + 1}${S.done[n] === 2 ? '⭐' : S.done[n] ? '✓' : ''}${timeTag('treat_tray', first(n))}</button>`).join('')}</div></details>`; }).join('')}`;
  shown = here;
}
$('start').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open) { const n = +b.dataset.open; if (S.cur && S.cur.n !== n && S.cur.tray.some((t) => t != null)) ask(`<h2>Start puzzle ${n + 1}?</h2><p>You're in the middle of puzzle ${S.cur.n + 1}. Its tray will be emptied.</p><button class="wide go" data-v="k">Go back to puzzle ${S.cur.n + 1}</button><button class="wide" data-v="y">Start puzzle ${n + 1}</button>`, (v) => open(v === 'y' ? n : S.cur.n)); else open(n); }
  if (b.id === 'how') ask(`<h2>❓ How to play</h2><ol><li>Put all <b>9 treats</b> in the tray. There's one of each.</li><li>Each paper clue shows <b>part of the tray</b>. A small one can go anywhere it fits, but it never turns.</li><li>A biscuit with a <b>?</b> tells you only the shape. A blob of icing tells you only the color.</li><li>A clue gets a <b>✓</b> when your tray matches it.</li><li><b>⏱️ My times</b> counts only your first try at each puzzle, with 20 seconds added for each 💡 hint.</li><li>📬 In a challenge with a friend, the quicker time wins each round, and the match keeps going until one of you ends it. Playing a kid? Give them a <b>⚖️ head start</b> of 15, 30 or 60 seconds when you start the challenge.</li></ol><button class="wide go" data-v="x">👍 Got it</button>`);
  if (b.id === 'learn') practice();
  if (b.id === 'signin') signIn('Your solved puzzles will be saved on your account, so you can play on any device.');
});

// ---- 🎓 Learn to play: six treats are already in; three clues give the rest ----
function practice() {
  coach ||= new window.JGCoach({ name: '🍪 Treat Tray', avoid: '#tray, #clues, #shelf', onExit: () => { P = null; menu(); } });
  const T = [[2, 8], [3, 5], [7, 2]];
  P = { i: 0, want: T[0], all: T, lock: [0, 1, 4, 5, 6, 8], intro: true, clues: [{ w: 3, h: 3, c: [[2, 0, 2, 2], [0, 0, 0, 0]] }, { w: 3, h: 3, c: [[0, 1, 1, -1], [1, 1, 2, 0]] }, { w: 1, h: 2, c: [[0, 0, 2, 0], [0, 1, 0, -1]] }] };
  G = { n: -1, tray: [0, 4, null, null, 6, 1, 7, null, 3], nt: Array.from({ length: 9 }, () => [-1, -1]), hints: 0 }; $('start').hidden = true; sel = null; noting = false; past = []; render();
}
function tip() {
  if (!P) return; const n = P.all.findIndex(([c]) => G.tray[c] == null), at = { where: innerWidth < 900 ? 'bottom' : undefined };
  if (n < 0) { coach.done({ title: '🎉 The tray is perfect!', body: '<p>Every clue has a <b>✓</b>. In real puzzles, look for the clue that tells you the most and start there.</p>', buttons: [['▶️ Play for real', () => { P = null; coach.close(); open(S.cur ? S.cur.n : 0); }], ['🔁 Practice again', () => { coach.close(); practice(); }]] }); return; }
  P.want = P.all[n]; const picked = sel === P.want[1], point = picked ? `[data-cell="${P.want[0]}"]` : `[data-t="${P.want[1]}"]`, miss = P.miss ? '<p>Not there. Try again!</p>' : ''; P.miss = false;
  if (P.intro) { coach.show({ ...at, step: '1/4', title: 'Fill the tray', body: '<p>All 9 treats go in the tray. The <b>paper clues</b> show where. Six are in already!</p>', point: '#clues', next: () => { P.intro = false; tip(); } }); return; }
  coach.show({ ...at, step: `${n + 2}/4`, point, key: n + (picked ? 'b' : 'a') + miss, title: ['A clear clue', 'Only a shape', 'A small clue'][n], body: miss + (picked ? '<p>Now tap its spot in the tray.</p>' : ['<p>The first clue shows a <b>lemon star</b> in the top corner. Tap the lemon star.</p>', '<p>A <b>?</b> means any color. This spot needs a <b>heart</b>, and only one heart is left!</p>', '<p>A small clue can go <b>anywhere it fits</b>. It says a cookie goes right under the <b>pink star</b>.</p>'][n]) });
}
const signIn = (why) => openSignIn(why).then(async (ok) => { if (ok) { await connect(); duel?.start(); } return ok; });
menu();

// ---- 📬 Challenge a friend: the same new puzzles for both, one after the other (../pinochle/js/duel.js). Never the levels: makeChallenge() makes fresh ones.
const DKEY = 'treatTray.v1.duel';   // where I am in a challenge, in case the page closes
const duelTime = () => { const t = Math.max(0, Math.floor((Date.now() - G.duel.t0) / 1000) + G.pen); return t >= 3600 ? duelClock(t * 1000) : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };   // short, so it fits a phone's top bar
const duelTitle = () => `⏱️ ${duelTime()}${G.list.length > 1 ? ` · ${G.i + 1}/${G.list.length}` : ''}`;
function keepDuel() { if (!G?.duel) return; try { localStorage.setItem(DKEY, JSON.stringify({ at: G.duel.t0, i: G.i, tray: G.tray, nt: G.nt, pen: G.pen })); } catch (e) { /* private mode */ } }
const duelMenu = () => ask('<h2>⏱️ The clock keeps going!</h2><p>You can come back to this, but the time doesn’t stop.</p><button class="wide go" data-v="k">▶️ Keep playing</button><button class="wide" data-v="l">☰ Leave it for now</button><button class="wide" data-v="q">🏳️ Give up this round</button>',
  (v) => { if (v === 'l') { keepDuel(); duel.close(); } if (v === 'q') duelEnd(-1); });
function duelSolved() {
  const me = G; party(); keepDuel();
  if (G.i < G.list.length - 1) { say(`🎉 ${G.i + 1} of ${G.list.length} done!`); setTimeout(() => { if (G !== me) return; G.i++; G.tray = Array(9).fill(null); G.nt = Array.from({ length: 9 }, () => [-1, -1]); past = []; sel = null; keepDuel(); render(); }, 900); return; }
  const ms = Date.now() - G.duel.t0 + G.pen * 1000; $('title').textContent = `⏱️ ${duelClock(ms)}`; setTimeout(() => { if (G === me) duelEnd(ms); }, 1300);
}
function duelEnd(ms) { try { localStorage.removeItem(DKEY); } catch (e) { /* */ } G = null; duel.finish(ms); }
setInterval(() => { if (G?.duel && $('start').hidden && !solved(G.tray, clues())) $('title').textContent = duelTitle(); }, 1000);
(async () => {
  const link = new URLSearchParams(location.search).get('g'), box = () => document.querySelector('[data-duel]');
  if (!await accounts()) { if (box()) box().innerHTML = '<h3>📬 Challenge a friend</h3><p>This needs the internet. Try again when you’re online.</p>'; return; }
  const M = await import('../pinochle/js/duel.js'); duelClock = M.clock;
  duel = new M.Duel({ game: 'treat-tray', label: '🍪 Treat Tray', signIn, stop: () => { G = null; menu(); },
    options: [['diff', 'How hard?', { easy: '🐣 Easy', medium: '🙂 Medium', hard: '🔥 Hard', mix: '🎲 Mix' }, 'easy'], ['n', 'Puzzles in each round', { 1: '1', 3: '3', 5: '5' }, 1]],
    puzzle: (o) => Array.from({ length: [1, 3, 5].includes(+o.n) ? +o.n : 1 }, () => makeChallenge(o.diff)),
    play: (z, d) => {
      const list = (Array.isArray(z) ? z : []).filter(okClues); if (!list.length) { duel.finish(-1); return; }
      let was = null; try { was = JSON.parse(localStorage.getItem(DKEY)); } catch (e) { /* */ } if (was?.at !== d.t0) was = null;
      const i = Math.min(+was?.i || 0, list.length - 1), good = (t) => Array.isArray(t) && t.length === 9;
      P = null; G = { n: -1, duel: d, list, i, tray: good(was?.tray) ? was.tray : Array(9).fill(null), nt: good(was?.nt) ? was.nt : Array.from({ length: 9 }, () => [-1, -1]), hints: 0, pen: +was?.pen || 0 };
      sel = null; noting = false; past = []; $('start').hidden = true; keepDuel(); render(); say(`📬 vs ${d.name}: a hint adds 20 seconds`);
    } });
  if (box()) box().innerHTML = duel.card();
  if (link) duel.open(link); else duel.start();
  if (!link && window.jgUsage?.last() === 'duel') window.jgUsage.scrollToLast(() => (G ? null : box()));   // a challenge was the last thing played
})().catch((e) => console.warn('duel', e));

// ---- ☁️ progress on the account (supabase/treat_tray.sql). S.owner: whose progress this is (none until someone signs in). ----
function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const me = () => acct?.account.user?.id || null;
async function rpc(fn, args) { const { data, error } = await acct.sb.rpc(fn, args); if (error) throw new Error(error.message); return data; }
const best = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) if (LEVELS[k] && (v === 1 || v === 2)) o[k] = Math.max(o[k] || 0, v); return o; };
const goodCur = (c) => (c && LEVELS[c.n] && Array.isArray(c.tray) && c.tray.length === 9 && c.tray.every((t) => t == null || (Number.isInteger(t) && t >= 0 && t < 9)) && Array.isArray(c.nt) && c.nt.length === 9 && c.nt.every((x) => Array.isArray(x) && x.length === 2) ? { n: c.n, tray: c.tray, nt: c.nt, hints: +c.hints || 0, ...(c.t >= 0 && c.t != null ? { t: Math.min(86400, Math.floor(+c.t)) } : {}) } : null);
async function send() {
  clearTimeout(sendT); if (!me() || S.owner !== me() || !S.dirty) return; const was = S.dirty, mine = S;
  try { await rpc('treat_tray_save', { p_done: S.done, p_cur: goodCur(S.cur), p_times: S.times }); if (mine === S && S.dirty === was) { S.dirty = 0; local(); } } catch (e) { console.warn('save', e); sendT = setTimeout(send, 60000); }
}
async function connect() {
  acct = await accounts(); const id = me(); if (!id) return; const start = () => !$('start').hidden;
  if (S.owner && S.owner !== id) {   // someone else's progress on a shared iPad: put it aside until they're back
    if (!start()) { menu(); }
    try { localStorage.setItem(`${KEY}.${S.owner}`, JSON.stringify(S)); S = { done: {}, cur: null, times: {}, ...JSON.parse(localStorage.getItem(`${KEY}.${id}`) || '{}') }; } catch (e) { S = { done: {}, cur: null, times: {} }; }
  }
  S.owner = id; local(); if (start()) menu();
  try {
    const d = await rpc('treat_tray_load', {}); if (me() !== id) return;
    const more = JSON.stringify(best(d?.done, S.done)) !== JSON.stringify(best({}, d?.done)); S.done = best(S.done, d?.done);
    const T = d?.times || {}, was = JSON.stringify(S.times); S.times = { f: { ...S.times.f, ...T.f } };   // the account's first times stay
    const sp = [JSON.parse(was).sp, T.sp].filter((x) => Array.isArray(x) && !S.done[x[0]]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0]; if (sp) S.times.sp = sp;
    if (!S.cur && !S.dirty && d) S.cur = goodCur(d.cur); if (more || (S.cur && !d) || Object.keys(S.times.f).length > Object.keys(T.f || {}).length) S.dirty = (S.dirty || 0) + 1;
    local(); if (start()) menu(); send();
  } catch (e) { console.warn('load', e); }
}
addEventListener('online', connect); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G && !P && !G.duel && S.cur) save(); send(); } });
connect();
