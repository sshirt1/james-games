// 🎓 The learning games of Little Shopkeeper (kids mode): one comes after each level, and any can be played for bonus coins.
// Each is a few short rounds. A wrong tap only shakes and gives a hint; nothing is lost. The clock and money ones use the
// questions of engine.js (once Tick Tock Shop), which get harder or easier by themselves (record()).
import { COINS, QUICK, question, say, span, usd, change, record } from './engine.js';
import { coinSVG, SIDE } from './coins.js';
import { $, toast, note, good, oops, tada, confetti, pick, shuffle } from '../pinochle/js/kidkit.js';
export const LEARN = [['sort', '🫙', 'Coin sort'], ['name', '🪙', 'Name that coin'], ['more', '🏷️', 'Which costs more?'], ['buy', '👛', 'Can I buy it?'], ['stock', '🛒', 'Stock the shelves'], ['list', '📝', 'Shopping list'], ['clock', '🕰️', 'What time is it?'], ['money', '💵', 'Count the money']];
export const REQUIRED = 15, EXTRA = 10;   // coins for the game after a level, and for one played for fun
const NAMES = { 1: 'penny', 5: 'nickel', 10: 'dime', 25: 'quarter' }, CAP = (w) => w[0].toUpperCase() + w.slice(1);
const flip = () => (Math.random() < .5 ? 0 : 1), int = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const TREATS = ['🧁', '🍪', '🍩', '🥐', '🍰', '🥧', '🍞', '🥨', '🍭', '🍦', '🧃', '🍫'], TOYS = ['🧸', '🪀', '⚽', '🪁', '🎲', '🚂', '🎈', '🦆', '🖍️', '🪃', '🏀', '🛼'];
const GROUPS = [['🍎', 'Fruit', ['🍎', '🍌', '🍇', '🍓', '🍐', '🍊', '🍉']], ['🧸', 'Toys', ['🧸', '🪀', '⚽', '🪁', '🎲', '🚂', '🎈']], ['👕', 'Clothes', ['👕', '👖', '🧦', '🧢', '👗', '👟', '🧤']], ['🥕', 'Vegetables', ['🥕', '🥦', '🌽', '🥔', '🥒', '🫑', '🧅']], ['🍞', 'Bread', ['🍞', '🥖', '🥐', '🥯', '🥨', '🫓']], ['🥛', 'Drinks', ['🥛', '🧃', '☕', '🍵', '🧋']]];
const SHOP = ['🍎', '🍌', '🥕', '🧁', '🍪', '🥚', '🍋', '🍞', '🧀', '🍇'];
export const coin = (v, a = '', s = 0, nm = false) => v >= 100 ? `<button class="coin c${v}" ${a} aria-label="${COINS[v]} bill">${COINS[v]}</button>` : `<button class="coin c${v}${nm ? ' nm' : ''}" ${a} aria-label="${COINS[v]}, ${SIDE[s]}">${coinSVG(v, s)}${nm ? `<small>${COINS[v]}</small>` : ''}</button>`;
const flat = (v, s, nm) => coin(v, 'disabled', s, nm).replace('<button', '<span').replace(/<\/button>$/, '</span>');
export const key = () => `<div class="key">${[1, 5, 10, 25].map((v) => `<div>${coinSVG(v, 0)}${coinSVG(v, 1)}<b>${CAP(NAMES[v])}</b><span>${v}¢</span></div>`).join('')}</div><p><small>Each coin has two sides. Dimes and quarters have bumpy edges.</small></p>`;
const worth = (vs) => { const w = vs.filter((v) => v < 100).sort((a, b) => b - a).map((v) => `a ${COINS[v]} is ${v}¢`); if (!w.length) return ''; const t = w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w.at(-1) : w[0]; return CAP(t) + '.'; };
export function face(t) {
  let s = `<svg class="clock" viewBox="0 0 200 200" role="img" aria-label="A clock"><circle cx="100" cy="100" r="95" fill="#e8590c"/><circle cx="100" cy="100" r="85" fill="#fffdf5"/>`;
  for (let i = 0; i < 60; i++) { const a = i * 6 * Math.PI / 180, r = i % 5 ? 80 : 76; s += `<line x1="${100 + Math.sin(a) * r}" y1="${100 - Math.cos(a) * r}" x2="${100 + Math.sin(a) * 84}" y2="${100 - Math.cos(a) * 84}" stroke="#4a2f1a" stroke-width="${i % 5 ? 1 : 3}"/>`; }
  for (let i = 1; i <= 12; i++) { const a = i * 30 * Math.PI / 180; s += `<text x="${100 + Math.sin(a) * 62}" y="${100 - Math.cos(a) * 62}" text-anchor="middle" dominant-baseline="central" font-size="19" font-weight="700" fill="#4a2f1a">${i}</text>`; }
  return s + `<g id="hh" transform="rotate(${t * .5} 100 100)"><line x1="100" y1="104" x2="100" y2="62" stroke="#1c7ed6" stroke-width="11" stroke-linecap="round"/></g><g id="mh" transform="rotate(${(t % 60) * 6} 100 100)"><line x1="100" y1="106" x2="100" y2="30" stroke="#e03131" stroke-width="6.5" stroke-linecap="round"/></g><circle cx="100" cy="100" r="7" fill="#4a2f1a"/></svg>`;
}

let L = null;   // the game being played: { id, n: round, of: rounds, ctx, s: the round's state, miss }
export const playing = () => !!L;
export function stopLearn() { L = null; }
// ctx: { data: the save, put(), done(coins) }; required: the game after a level (more coins)
export function runLearn(id, ctx, required) {
  const g = GAMES[id]; L = { id, g, n: 0, of: g.rounds, ctx, required, t0: 0 }; $('hud').textContent = ''; $('play').onclick = onLearnClick; next();
}
function next() {
  if (!L) return; if (L.n >= L.of) return finish(); L.miss = 0; L.s = L.g.make(L); L.t0 = performance.now(); draw();
}
function draw() {
  const [, e, n] = LEARN.find((x) => x[0] === L.id); $('title').textContent = `${e} ${n}`; $('play').className = 'learn';
  $('play').innerHTML = `<div class="steps">${Array.from({ length: L.of }, (_, i) => `<i class="${i < L.n ? 'on' : ''}"></i>`).join('')}</div>` + L.g.draw(L.s, L);
  L.g.after?.(L.s, L);
}
function finish() {
  const c = L.required ? REQUIRED : EXTRA, ctx = L.ctx; L = null; ctx.data.earned += c; ctx.put(); tada(); confetti(30);
  $('play').innerHTML = `<div class="win"><div class="big">🎉</div><h2>Great job!</h2><p>+${c} 🪙</p><button class="btn go" data-a="out">▶️ Go on</button></div>`;
  $('play').onclick = (e) => { if (e.target.closest('[data-a="out"]')) ctx.done(c); };
}
const win = () => { good(); L.n++; L.s.done = true; setTimeout(() => L && next(), 750); };
const shake = (el) => { oops(); L.miss++; if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
const ops = (opts, f, attr = 'o') => `<div class="ops">${opts.map((o) => `<button data-${attr}="${o}">${f(o)}</button>`).join('')}</div>`;
const ask = (t) => `<div class="say big">${t} <button class="hear" data-a="hear" aria-label="Read it to me">🔊</button></div>`;
// 🔊 reads the question out loud (the device's own voice)
function hear(b) { try { const t = b.closest('.say').textContent.replace('🔊', '').trim(), u = new SpeechSynthesisUtterance(t.replace(/¢/g, ' cents')); u.rate = .9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* no voice on this device */ } }
export function onLearnClick(e) {
  if (!L || L.s?.done) return; const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'hear') return hear(b); L.g.tap(b, b.dataset, L.s, L);
}

const GAMES = {
  // 🫙 tap a coin, then the jar it goes in
  sort: { rounds: 1,
    make: () => ({ pile: shuffle([1, 5, 10, 25, ...Array.from({ length: 4 }, () => pick([1, 5, 10, 25]))]).map((v) => ({ v, s: flip() })), jars: { 1: 0, 5: 0, 10: 0, 25: 0 }, sel: 0, tries: 0 }),
    draw: (s) => `${ask('Put each coin in its jar!')}<div class="line pile">${s.pile.map((c, i) => coin(c.v, `data-p="${i}"`, c.s).replace('class="coin ', `class="coin ${s.sel === i ? 'sel ' : ''}`)).join('') || '🎉'}</div>
      <div class="jars">${[1, 5, 10, 25].map((v) => `<button data-j="${v}" class="${s.hint === v ? 'hint' : ''}"><span class="jl">${coinSVG(v, 0)}${coinSVG(v, 1)}</span><b>${CAP(NAMES[v])}</b><span class="jc">${Array.from({ length: s.jars[v] }, () => coinSVG(v, 0)).join("") || "&nbsp;"}</span></button>`).join('')}</div>`,
    tap(b, x, s) {
      if (x.p != null) { s.sel = +x.p; s.tries = 0; s.hint = 0; note(1100, .05); return draw(); }
      if (x.j == null) return; if (s.sel < 0) { if (s.pile.length) { s.sel = 0; } else return; }
      const c = s.pile[s.sel]; if (+x.j === c.v) { s.jars[c.v]++; s.pile.splice(s.sel, 1); s.sel = s.pile.length ? 0 : -1; s.hint = 0; note(1300, .06); if (!s.pile.length) return win(); return draw(); }
      shake(b); if (++s.tries >= 2) { s.hint = c.v; draw(); } toast(s.tries >= 2 ? 'Look at its color, its size and its edge.' : 'Not that jar. Look again!', 2000);
    } },
  // 🪙 one big coin: which one is it?
  name: { rounds: 5,
    make: (l) => { let v; do v = pick([1, 5, 10, 25]); while (v === l.last); l.last = v; return { v, s: flip() }; },
    draw: (s) => `${ask('Which coin is this?')}<div class="big-coin">${coinSVG(s.v, s.s)}</div>${ops([1, 5, 10, 25], (v) => CAP(NAMES[v]))}`,
    tap(b, x, s) { if (x.o == null) return; if (+x.o === s.v) { b.classList.add('yes'); return win(); } b.classList.add('no'); b.disabled = true; shake(b); toast(s.v === 1 ? 'Pennies are the only copper coins.' : 'Look at its size and its edge.', 2200); } },
  // 🏷️ two price tags
  more: { rounds: 5,
    make: (l) => { const hi = l.n < 2 ? 10 : l.n < 4 ? 20 : 50; let a, b; do { a = int(1, hi); b = int(1, hi); } while (a === b); const [x, y] = shuffle(TREATS); return { p: [a, b], e: [x, y] }; },
    draw: (s) => `${ask('Which one costs <b>more</b>?')}<div class="tags">${s.p.map((p, i) => `<button data-o="${i}"><span>${s.e[i]}</span><b>${p}¢</b></button>`).join('')}</div>`,
    tap(b, x, s) { if (x.o == null) return; const i = +x.o; if (s.p[i] > s.p[1 - i]) { b.classList.add('yes'); return win(); } b.classList.add('no'); shake(b); toast(`${s.p[i]} is less than ${s.p[1 - i]}.`, 2200); } },
  // 👛 four kinds of question, one of each, in a new order every time, so tapping the cheapest toy isn't a trick that works:
  // can you buy this one? / which is the most you can buy? / which one can't you buy? / can you buy both together?
  buy: { rounds: 4,
    make: (l) => {
      if (!l.kinds || l.n === 0) l.kinds = shuffle(['one', 'most', 'not', 'both']); const kind = l.kinds[l.n % 4], kinds = l.n === 0 ? [1, 5] : l.n === 1 ? [1, 5, 10] : [1, 5, 10, 25];
      let coins, t; do { coins = Array.from({ length: int(2, kind === 'both' ? 3 : 4) }, () => pick(kinds)).sort((a, b) => b - a); t = coins.reduce((a, b) => a + b, 0); } while (t < (kind === 'most' || kind === 'not' ? 6 : 4) || (kind === 'both' && t > 30));
      const toys = shuffle(TOYS), cheap = (n) => { const set = new Set(); while (set.size < n) set.add(int(1, t)); return [...set]; }, dear = () => int(t + 1, t + Math.max(4, Math.round(t * .5)));
      const base = { coins: coins.map((v) => ({ v, s: flip() })), t, kind };
      if (kind === 'one') { const yes = flip(); return { ...base, toys: [{ e: toys[0], p: yes ? int(Math.max(1, t - 6), t) : dear() }], ans: yes }; }
      if (kind === 'both') { const yes = flip(); let a, b; do { a = int(1, t - 1); b = int(1, Math.max(1, t + 4 - a)); } while ((a + b <= t) !== !!yes || a + b > t + 6 || a === b); return { ...base, toys: [{ e: toys[0], p: a }, { e: toys[1], p: b }], ans: yes }; }
      const ps = shuffle(kind === 'most' ? [...cheap(2), dear()] : [...cheap(2), dear()]), list = ps.map((p, i) => ({ e: toys[i], p }));
      const ans = kind === 'most' ? ps.indexOf(Math.max(...ps.filter((p) => p <= t))) : ps.findIndex((p) => p > t); return { ...base, toys: list, ans };
    },
    draw: (s) => {
      const Q = { one: 'Can you buy this with your coins?', both: 'Can you buy <b>both</b> of these together?', most: 'Which is the <b>most</b> you can buy with your coins?', not: 'Which <b>one</b> can you <b>not</b> buy?' }[s.kind];
      const tag = (y, i) => (s.kind === 'one' || s.kind === 'both' ? `<div class="toy"><span>${y.e}</span><b>${y.p}¢</b></div>` : `<button data-o="${i}"><span>${y.e}</span><b>${y.p}¢</b></button>`);
      return `${ask(Q)}<div class="line purse">👛 ${s.coins.map((c) => flat(c.v, c.s, true)).join('')}</div><div class="tags">${s.toys.map(tag).join(s.kind === 'both' ? '<i class="plus">+</i>' : '')}</div>`
        + (s.kind === 'one' || s.kind === 'both' ? '<div class="line"><button class="btn yn" data-o="y">✅ Yes</button><button class="btn yn" data-o="n">❌ No</button></div>' : '');
    },
    tap(b, x, s) {
      if (x.o == null) return; const sum = s.toys.reduce((a, y) => a + y.p, 0), pick1 = s.toys[+x.o];
      const ok = s.kind === 'one' || s.kind === 'both' ? (x.o === 'y') === !!s.ans : +x.o === s.ans;
      if (ok) { toast({ one: () => (s.ans ? `Yes! It costs ${s.toys[0].p}¢ and you have ${s.t}¢.` : `Right! It costs ${s.toys[0].p}¢ but you only have ${s.t}¢.`), both: () => (s.ans ? `Yes! Together they cost ${sum}¢, and you have ${s.t}¢.` : `Right! Together they cost ${sum}¢. You only have ${s.t}¢.`), most: () => `Yes! ${pick1.p}¢ is the most you can spend on one toy.`, not: () => `Right! It costs ${pick1.p}¢ and you only have ${s.t}¢.` }[s.kind](), 2000); return win(); }
      shake(b); const how = worth([...new Set(s.coins.map((c) => c.v))]) + ' How much do you have?';
      toast(L.miss < 2 ? how : { one: () => `You have ${s.t}¢. It costs ${s.toys[0].p}¢.`, both: () => `You have ${s.t}¢. Add the two prices: ${s.toys[0].p}¢ + ${s.toys[1].p}¢.`, most: () => (pick1 && pick1.p > s.t ? `You have ${s.t}¢, and that costs ${pick1.p}¢: too much!` : `You have ${s.t}¢. Is there a toy that costs more, but not more than ${s.t}¢?`), not: () => `You have ${s.t}¢. Find the toy that costs more than ${s.t}¢.` }[s.kind](), 3600);
    } },
  // 🛒 put each thing on the right shelf
  stock: { rounds: 1,
    make: () => { const gs = shuffle(GROUPS).slice(0, 3), things = shuffle(gs.flatMap((g, i) => shuffle(g[2]).slice(0, 2).map((e) => ({ e, g: i })))); return { gs, things, shelf: [[], [], []] }; },
    draw: (s) => `${ask('Put it on the right shelf!')}<div class="cart">🛒 <span class="pop">${s.things[0]?.e || '🎉'}</span><small>${s.things.length ? `${s.things.length} left` : ''}</small></div>
      <div class="shelves">${s.gs.map((g, i) => `<button data-o="${i}"><b>${g[0]} ${g[1]}</b><span>${s.shelf[i].join('') || '&nbsp;'}</span></button>`).join('')}</div>`,
    tap(b, x, s) { if (x.o == null || !s.things.length) return; const t = s.things[0]; if (+x.o === t.g) { s.shelf[t.g].push(t.e); s.things.shift(); note(1200, .06); if (!s.things.length) return win(); return draw(); } shake(b); toast(`Which shelf has things like ${t.e}?`, 2000); } },
  // 📝 fill the basket to match the list
  list: { rounds: 3,
    make: (l) => { const kinds = shuffle(SHOP).slice(0, 5), want = kinds.slice(0, l.n < 2 ? 2 : 3).map((e) => [e, int(1, l.n < 1 ? 3 : 5)]); return { kinds: shuffle(kinds), want, bag: [] }; },
    draw: (s) => `<div class="list">📝 ${s.want.map(([e, n]) => `<span><b>${n}</b> ${e}</span>`).join('')}</div><div class="line bins">${s.kinds.map((e) => `<button class="btn bin" data-i="${e}">${e}</button>`).join('')}</div>
      <div class="tray basket">🧺 ${s.bag.map((e, i) => `<button class="got" data-off="${i}">${e}</button>`).join('') || '<span>Tap the food to put it in the basket</span>'}</div><button class="btn go" data-a="check">✅ Done</button>`,
    tap(b, x, s) {
      if (x.i) { if (s.bag.length < 20) s.bag.push(x.i); note(1000 + s.bag.length * 30, .05); return draw(); } if (x.off != null) { s.bag.splice(+x.off, 1); note(500, .05); return draw(); }
      if (x.a !== 'check') return; const n = (e) => s.bag.filter((y) => y === e).length, ok = s.want.every(([e, k]) => n(e) === k) && s.bag.every((e) => s.want.some(([w]) => w === e)); if (ok) return win();
      const off = s.want.find(([e, k]) => n(e) !== k), extra = s.bag.find((e) => !s.want.some(([w]) => w === e)); shake(b); toast(extra ? `${extra} isn’t on the list.` : n(off[0]) > off[1] ? `Too many ${off[0]}. The list says ${off[1]}.` : `We need ${off[1]} ${off[0]}. Count them!`, 2600);
    } },
  // 🕰️ and 💵: the questions from Tick Tock Shop
  clock: { rounds: 4, make: (l) => qmake('clock', l), draw: (s) => qdraw(s), after: (s) => s.kind === 'set' && drag(s), tap: (b, x, s) => qtap(b, x, s) },
  money: { rounds: 4, make: (l) => qmake('money', l), draw: (s) => qdraw(s), after: () => {}, tap: (b, x, s) => qtap(b, x, s) },
};
// ---- the clock and money questions ----
function qmake(topic, l) { const d = l.ctx.data; let q; for (let i = 0; !q || (i < 5 && q.kind === l.lastKind); i++) q = question(topic, d[topic]); l.lastKind = q.kind; return { ...q, first: true, tray: [], ts: [], cs: (q.coins || []).map(flip), face: Object.fromEntries((q.kinds || []).map((v) => [v, flip()])), set: q.kind === 'set' ? q.t : null }; }
const labels = (s) => L.ctx.data.money < 2 || s.help, total = (s) => s.tray.reduce((a, b) => a + b, 0);
function qdraw(s) {
  let h = ask(s.text); const op = (f) => ops(s.opts, f);
  if (s.kind === 'read' || s.kind === 'later' || s.kind === 'earlier') h += face(s.t) + op(say);
  else if (s.kind === 'between') h += `<div class="line pair">${face(s.t)}<b>➡️</b>${face(s.t2).replace(/id="[hm]h"/g, '')}</div>` + op(span);
  else if (s.kind === 'set') h += `<div id="ck">${face(s.set)}</div><div class="line"><button class="btn" data-mv="-60">🔵 ➖ hour</button><button class="btn" data-mv="60">🔵 ➕ hour</button>${s.step < 60 ? `<button class="btn" data-mv="${-s.step}">🔴 ➖ ${s.step} min</button><button class="btn" data-mv="${s.step}">🔴 ➕ ${s.step} min</button>` : ''}<button class="btn go" data-a="check">✅ Done</button></div>`;
  else if (s.kind === 'count') h += `<div class="line" id="cl">${s.coins.map((v, i) => flat(v, s.cs[i], labels(s))).join('')}</div>${op(usd)}`;
  else h += `<div class="tray" id="tray">${s.tray.map((v, i) => coin(v, `data-off="${i}"`, s.ts[i])).join('') || '<span>Tap the coins</span>'}${s.tray.length && labels(s) ? `<b class="sum">= ${usd(total(s))}</b>` : ''}</div><div class="line">${s.kinds.map((v) => coin(v, `data-c="${v}"`, s.face[v], labels(s))).join('')}</div><button class="btn go" data-a="check">✅ ${s.kind === 'pay' ? 'Pay' : 'Give change'}</button>`;
  return h;
}
function setTo(s, t) { s.set = ((t % 720) + 720) % 720; $('hh')?.setAttribute('transform', `rotate(${s.set * .5} 100 100)`); $('mh')?.setAttribute('transform', `rotate(${(s.set % 60) * 6} 100 100)`); }
function drag(s) {   // turn the hands with a finger: the one closest to the touch moves
  const e = $('ck').firstElementChild; let on = null; const ang = (v) => { const r = e.getBoundingClientRect(), x = v.clientX - r.left - r.width / 2, y = v.clientY - r.top - r.height / 2; return [(Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, Math.hypot(x, y) / (r.width / 2)]; }, gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  e.onpointerdown = (v) => { v.preventDefault(); e.setPointerCapture(v.pointerId); const [a, d] = ang(v), h = gap(a, s.set * .5), m = gap(a, (s.set % 60) * 6); on = s.step === 60 || d < .5 && h < m + 25 || h + 12 < m ? 'h' : 'm'; };
  e.onpointermove = (v) => { if (!on) return; const [a] = ang(v), was = s.set; if (on === 'h') setTo(s, (Math.round((a - (s.set % 60) * .5) / 30) * 60 + 720) % 720 + (s.set % 60)); else { const m = (Math.round(a / 6 / s.step) * s.step) % 60, o = s.set % 60; let h = Math.floor(s.set / 60); if (m - o > 30) h--; else if (o - m > 30) h++; setTo(s, h * 60 + m); } if (s.set !== was) note(300, .03, 0, 'square', .04); };
  e.onpointerup = e.onpointercancel = () => { on = null; };
}
function qtap(b, x, s) {
  if (x.mv) { setTo(s, s.set + +x.mv); note(360, .04); return; }
  if (x.c && s.tray.length < 24) { s.tray.push(+x.c); s.ts.push(flip()); note(1200 + Math.random() * 200, .07); return draw(); }
  if (x.off != null) { s.tray.splice(+x.off, 1); s.ts.splice(+x.off, 1); note(500, .06); return draw(); }
  if (x.o != null) { if (+x.o === s.ans) { b.classList.add('yes'); return qright(s); } b.classList.add('no'); b.disabled = true; return qwrong(s); }
  if (x.a === 'check') { const v = s.kind === 'set' ? s.set : total(s); if (v === s.ans) return qright(s); if (s.kind !== 'set' && !v) return toast('Tap some coins first.'); qwrong(s, v); }
}
function qright(s) { const d = L.ctx.data; record(d, s, s.first, (performance.now() - L.t0) / 1000, Date.now()); L.ctx.put(); win(); if (s.first && (performance.now() - L.t0) / 1000 <= QUICK[s.kind]) toast('⚡ Quick!', 900); }
function qwrong(s, v) {
  s.first = false; L.miss++; oops(); const say1 = $('play').querySelector('.say'); say1.classList.remove('shake'); void say1.offsetWidth; say1.classList.add('shake');
  if (s.kind === 'set') toast(L.miss > 1 ? `The clock says ${say(v)}. We want ${say(s.ans)}.` : '🔵 Short hand: the hour. 🔴 Long hand: the minutes.', 3200);
  else if (s.kind === 'read') toast('🔵 Read the short hand first, then the 🔴 long one.', 2800); else if (s.kind === 'between') toast('Count the whole hours first, then the extra minutes.', 2800); else if (s.kind === 'later' || s.kind === 'earlier') toast(s.kind === 'later' ? 'Count forward around the clock.' : 'Count back around the clock.', 2600);
  else if (s.kind === 'count') { s.help = true; $('cl').innerHTML = s.coins.map((c, i) => flat(c, s.cs[i], true)).join(''); toast(worth([...new Set(s.coins)]) + ' Start with the ones worth the most.', 3600); }
  else { s.help = true; draw(); toast(s.kind === 'change' ? `Count up from ${usd(s.price)} to ${usd(s.paid)}.` : v > s.ans ? 'That’s a little too much.' : 'We need a little more.', 2800); }
  if (L.miss === 3) { if (s.kind === 'set') setTo(s, s.ans); else if (!s.opts) { s.tray = change(s.ans, s.kinds); s.ts = s.tray.map(flip); draw(); } toast('Here’s one way. Tap ✅ to go on!', 2800); }
}
