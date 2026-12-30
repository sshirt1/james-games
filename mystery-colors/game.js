// 🎨 Mystery Colors: the screens. The rules are in engine.js; the pictures (all our own) come from make-pictures.mjs.
// The picture's name and look stay secret until every square is colored.
// It's played from inside 🖍️ Color Corner (color-corner/), so the home page has no tile for it.
import { COLORS, PICTURES } from './pictures.js';
import { empty, merge, toHex, fromHex, paints, squareAt } from './engine.js';
import { smallSave } from '../pinochle/js/smallsave.js';
const $ = (id) => document.getElementById(id), cv = $('cv'), cx = cv.getContext('2d');
const PRACTICE = { name: 'Heart', n: 7, g: 'sssssss' + 'srrsrrs' + 'rrrrrrr' + 'rrrrrrr' + 'srrrrrs' + 'ssrrrss' + 'sssrsss' };
const GROUPS = [['🌱', 'Small', 14], ['🌼', 'Medium', 18], ['🌳', 'Big', 24], ['🏔️', 'Huge', 32], ['🌌', 'Giant (great for grown-ups)', 48], ['🌠', 'Enormous (tiny squares: just slide)', 64]];
let G = null;   // { i, p, fill, row: paint letters, sel, z, ox, oy, left }  (i = -1 in practice)
let coach = null, glow = null;
const save = smallSave({ game: 'mystery_colors', key: 'mysteryColors.v1', empty, merge, changed: () => { if (!G) menu(); } });
const dark = (hex) => { const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)); return r * .3 + g * .59 + b * .11 < 140; };
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').classList.remove('on'), 1500); }
let ac = null;
function ding(f, d = .12) { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime; o.type = 'triangle'; o.frequency.value = f; v.gain.setValueAtTime(.12, t); v.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + d); } catch (e) { /* no sound */ } }
function thumb(p, c) { c.width = c.height = p.n; const x = c.getContext('2d'); [...p.g].forEach((k, i) => { x.fillStyle = COLORS[k]; x.fillRect(i % p.n, Math.floor(i / p.n), 1, 1); }); return c; }

// ---- start screen ----
function menu() {
  store(); G = null; $('start').hidden = false; const d = save.data, started = PICTURES.findIndex((_, i) => d.part[i]), next = started >= 0 ? started : PICTURES.findIndex((_, i) => !d.done[i]);
  $('start').innerHTML = `<div class="card"><div style="font-size:54px">🎨</div><h2>Mystery Colors</h2><p>Color the numbers and find out what’s hiding!</p>
    <button class="wide go" data-open="${Math.max(0, next)}">▶️ ${started >= 0 ? 'Keep going' : 'Play'}</button><button class="wide" data-do="how">❓ How to play</button><button class="wide learn" data-do="learn">🎓 Learn to play</button>
    ${save.user() ? '<p>☁️ Your pictures are saved on your account.</p>' : '<button class="wide" data-do="sign">🔑 Sign in to keep your pictures</button>'}<a class="wide" href="../color-corner/">🖍️ Back to Color Corner</a><a class="wide" href="../">🏠 All games</a></div>`
    + GROUPS.map(([e, name, n]) => { const list = PICTURES.map((p, i) => [p, i]).filter(([p]) => p.n === n);
      return `<div class="card"><h3>${e} ${name}<span>${list.filter(([, i]) => d.done[i]).length} of ${list.length}</span></h3><div class="pics">${list.map(([p, i], k) => {
        const part = d.part[i] && fromHex(d.part[i], p.g.length).filter(Boolean).length / p.g.length;
        return `<button class="pic" data-open="${i}" aria-label="${d.done[i] ? p.name + ', finished' : `Mystery ${k + 1}`}">${d.done[i] ? '' : '?'}${part ? `<i style="width:${Math.max(6, part * 100)}%"></i>` : ''}</button>`; }).join('')}</div></div>`; }).join('');
  for (const b of $('start').querySelectorAll('.pic')) if (d.done[b.dataset.open]) b.append(thumb(PICTURES[b.dataset.open], document.createElement('canvas')));
}
$('start').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.open != null) { const i = +b.dataset.open; save.data.done[i] ? finished(i) : open(i); }
  if (b.dataset.do === 'how') how();
  if (b.dataset.do === 'learn') learn();
  if (b.dataset.do === 'sign' && await save.signIn('Your pictures will be there on any device.')) menu();
};
function how() { box(`<h2>❓ How to play</h2><p>1. Tap a paint. 🎨</p><p>2. Color every square with that number. You can slide your finger!</p><p>3. Keep going until you see what’s hiding.</p><p>💡 shows you a square. 🔍 makes it bigger. Two fingers move the picture.</p><p>🌠 Enormous pictures have tiny squares: just slide over the shaded ones and see what appears.</p>`, [['👍 Got it', null, 1]]); }
function box(html, btns) {
  const d = $('dlg'); d.innerHTML = html + btns.map(([t, , go], k) => `<button class="wide${go ? ' go' : ''}" data-k="${k}">${t}</button>`).join('');
  d.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k != null) { d.close(); btns[k][1]?.(); } }; if (!d.open) d.showModal(); return d;
}

// ---- coloring ----
function open(i, p = PICTURES[i]) {
  const fill = i < 0 ? Array(p.g.length).fill(false) : fromHex(save.data.part[i], p.g.length);
  G = { i, p, fill, row: paints(p.g, i + 2), sel: 0, z: 1, ox: 0, oy: 0 };
  if (i >= 0 && !save.data.part[i]) window.jgUsage?.start();
  $('start').hidden = true; $('title').textContent = i < 0 ? '🎓 Practice' : '🎨 What is it?'; pickNext(); size();
  if (p.n >= 64) toast('🖐️ Slide over the shaded squares!', 3200);   // tiny squares: the whole picture shows, made for sliding around
  else if (W / p.n < 13) { G.z = p.n / Math.max(12, W / 26); center(fill.findIndex((f, k) => !f && p.g[k] === G.row[G.sel])); draw(); toast('🔍 shows it all. Two fingers move it.', 3200); }   // tiny squares on a phone: start zoomed in
}
const left = (c) => { let n = 0; for (let i = 0; i < G.fill.length; i++) if (!G.fill[i] && G.p.g[i] === c) n++; return n; };
function pickNext() { const k = G.row.findIndex((_, j) => left(G.row[(G.sel + j) % G.row.length])); if (k >= 0) G.sel = (G.sel + k) % G.row.length; paintRow(); }
function paintRow() {
  $('paints').classList.toggle('many', G.row.length > 10);
  $('paints').innerHTML = G.row.map((c, k) => { const n = left(c); return `<button class="paint${k === G.sel ? ' on' : ''}${n ? '' : ' ok'}" data-k="${k}" ${n ? '' : 'disabled'} aria-label="Paint ${k + 1}, ${n} left" style="background:${COLORS[c]};color:${dark(COLORS[c]) ? '#fff' : '#2f2350'}">${n ? k + 1 : '✓'}${n ? `<small>${n}</small>` : ''}</button>`; }).join('');
}
$('paints').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b || !G) return; G.sel = +b.dataset.k; ding(500 + G.sel * 40); paintRow(); draw(); tips(); };
let W = 0;
function size() { if (!G) return; const r = $('wrap').getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); W = Math.floor(Math.min(r.width, r.height)); cv.style.width = cv.style.height = W + 'px'; cv.width = cv.height = Math.round(W * d); draw(); }
addEventListener('resize', size);
function clamp() { G.z = Math.min(G.p.n / 8, Math.max(1, G.z)); const m = G.p.n - G.p.n / G.z; G.ox = Math.min(m, Math.max(0, G.ox)); G.oy = Math.min(m, Math.max(0, G.oy)); }
let rq = 0;
const redraw = () => { rq ||= requestAnimationFrame(() => { rq = 0; draw(); }); };   // at most once a frame while a finger slides
function draw() {
  if (!G) return; clamp(); const { p, fill, row, sel } = G, n = p.n, s = (cv.width / n) * G.z, nums = s * W / cv.width >= 9;   // numbers too small to read are left out

  cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `700 ${Math.round(s * .58)}px Fredoka,system-ui,sans-serif`;
  for (let i = 0; i < fill.length; i++) {
    const x = Math.round((i % n - G.ox) * s), y = Math.round((Math.floor(i / n) - G.oy) * s), x2 = Math.round((i % n + 1 - G.ox) * s), y2 = Math.round((Math.floor(i / n) + 1 - G.oy) * s);
    if (x2 < 0 || y2 < 0 || x > cv.width || y > cv.height) continue;
    const c = p.g[i], on = c === row[sel];
    cx.fillStyle = fill[i] ? COLORS[c] : on ? '#cdbff2' : '#fbf9ff'; cx.fillRect(x, y, x2 - x, y2 - y);
    if (!fill[i]) { cx.strokeStyle = '#d9cff0'; cx.lineWidth = 1; cx.strokeRect(x + .5, y + .5, x2 - x - 1, y2 - y - 1); if (nums) { cx.fillStyle = on ? '#2f2350' : '#7a6e99'; cx.fillText(row.indexOf(c) + 1, (x + x2) / 2, (y + y2) / 2 + s * .04); } }
    if (glow === i) { cx.strokeStyle = '#e8590c'; cx.lineWidth = Math.max(4, s * .16); cx.strokeRect(x + 1, y + 1, x2 - x - 2, y2 - y - 2); }
  }
}
const touches = new Map(); let last = null, pinch = null;
const where = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * G.p.n / G.z + G.ox, ((e.clientY - r.top) / r.height) * G.p.n / G.z + G.oy]; };
function brush(x, y, reach) {
  const i = squareAt(G.p.g, G.p.n, G.fill, G.row[G.sel], x, y, reach); if (i < 0) return false;
  G.fill[i] = true; if (glow === i) glow = null; return true;
}
let keep = 0;
function store() { clearTimeout(keep); keep = 0; if (G?.i >= 0 && !G.fill.every(Boolean)) { save.data.part[G.i] = toHex(G.fill); save.put(); } }
addEventListener('pagehide', store); document.addEventListener('visibilitychange', () => { if (document.hidden) store(); });
function painted() {   // after some squares were colored
  const done = !left(G.row[G.sel]), all = G.fill.every(Boolean);
  if (G.i >= 0 && !all) { clearTimeout(keep); keep = setTimeout(store, 400); }   // saved a moment after the finger stops
  if (all) { clearTimeout(keep); return win(); }
  if (done) { ding(660, .2); setTimeout(() => ding(990, .25), 110); G.sel = (G.sel + 1) % G.row.length; pickNext(); } else paintRow();
  redraw(); tips();
}
cv.onpointerdown = (e) => {
  if (!G) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ } touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: G.z, at: where({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 }) }; last = null; return; }
  if (touches.size > 2) return;
  const [x, y] = where(e); last = [x, y];
  if (brush(x, y, .9)) { ding(420 + Math.random() * 60, .07); painted(); } else {
    const i = Math.floor(y) * G.p.n + Math.floor(x); if (G.p.g[i] && !G.fill[i]) toast(`That one is a ${G.row.indexOf(G.p.g[i]) + 1}`); }
};
cv.onpointermove = (e) => {
  if (!G || !touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && touches.size >= 2) { const [a, b] = [...touches.values()], r = cv.getBoundingClientRect(), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    G.z = Math.min(G.p.n / 8, Math.max(1, pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d)); G.ox = pinch.at[0] - ((mx - r.left) / r.width) * G.p.n / G.z; G.oy = pinch.at[1] - ((my - r.top) / r.height) * G.p.n / G.z; redraw(); return; }
  if (!last) return; const [x, y] = where(e), [x0, y0] = last, k = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) * 3)); let any = false;
  const paint = G.sel; for (let j = 1; j <= k; j++) any = brush(x0 + (x - x0) * j / k, y0 + (y - y0) * j / k, .25) || any;
  last = [x, y]; if (any) { painted(); if (G && G.sel !== paint) last = null; }   // a finished color lifts the brush, so the next one isn't smeared
};
cv.onpointerup = cv.onpointercancel = (e) => { touches.delete(e.pointerId); last = null; if (touches.size < 2) pinch = null; };
$('zoom').onclick = () => { if (!G) return; if (G.z > 1) G.z = 1; else { G.z = Math.max(2, G.p.n / Math.max(12, W / 34)); center(G.fill.findIndex((f, i) => !f && G.p.g[i] === G.row[G.sel])); } draw(); };
function center(i) { if (i < 0) return; const v = G.p.n / G.z; G.ox = i % G.p.n + .5 - v / 2; G.oy = Math.floor(i / G.p.n) + .5 - v / 2; }
$('hint').onclick = () => { if (!G) return; const i = G.fill.findIndex((f, k) => !f && G.p.g[k] === G.row[G.sel]); glow = i; if (G.z > 1) center(i); draw(); ding(880); setTimeout(() => { if (glow === i) { glow = null; draw(); } }, 2500); };
$('back').onclick = () => { if (G?.i < 0) { coach?.exit?.(); return; } store(); menu(); };
function win() {
  const { i, p } = G; glow = null; G.sel = -1; paintRow(); draw(); [523, 659, 784, 1047].forEach((f, k) => setTimeout(() => ding(f, .3), k * 120));
  for (let k = 0; k < 50; k++) { const b = document.createElement('div'); b.className = 'bit'; b.style.cssText = `left:${Math.random() * 100}vw;background:${Object.values(COLORS)[k % 14]};animation-delay:${Math.random() * .7}s`; document.body.append(b); setTimeout(() => b.remove(), 3600); }
  if (i < 0) { tips(); return; }
  save.data.done[i] = 1; delete save.data.part[i]; save.put(); $('title').textContent = `🎉 ${p.name}!`; const g = G; setTimeout(() => { if (G === g) finished(i, true); }, 1400);
}
function finished(i, fresh) {
  const p = PICTURES[i], next = PICTURES.findIndex((q, k) => !save.data.done[k] && k > i), n = next >= 0 ? next : PICTURES.findIndex((_, k) => !save.data.done[k]);
  const d = box(`<h2>${fresh ? '🎉 ' : ''}${p.name}!</h2><div class="pc"></div>`, [...(n >= 0 ? [['▶️ Next mystery', () => open(n), 1]] : []), ['🔁 Color it again', () => { delete save.data.part[i]; open(i); }], ['🖼️ All pictures', menu]]);
  d.querySelector('.pc').append(thumb(p, document.createElement('canvas'))); d.oncancel = () => setTimeout(() => { if (G) menu(); });
}

// ---- 🎓 learn to play ----
let intro = false;
function learn() { coach ||= new window.JGCoach({ name: '🎨 Mystery Colors', avoid: '#cv, #paints', onExit: () => { coach.close(); menu(); } }); intro = true; open(-1, PRACTICE); tips(); }
function tips() {
  if (!G || G.i >= 0) return;
  if (G.fill.every(Boolean)) return coach.done({ title: '❤️ It’s a heart!', body: '<p>Every mystery works like that. Bigger pictures have more colors.</p>', buttons: [['▶️ Play for real', () => { coach.close(); menu(); open(Math.max(0, PICTURES.findIndex((_, i) => !save.data.done[i]))); }], ['🔁 Practice again', learn]] });
  if (intro) return coach.show({ key: 'a', title: '🎨 What’s hiding?', body: '<p>Each number is a color. Color them all to see the secret picture!</p>', next: () => { intro = false; tips(); } });
  const n = G.fill.filter(Boolean).length, two = G.row.filter(left).length > 1;
  coach.show(n < 4 && two ? { key: 'b', title: `🖌️ Color the ${G.sel + 1}s`, body: `<p>Tap the squares with a <b>${G.sel + 1}</b>. They’re shaded for you.</p>`, point: '#cv' }
    : two ? { key: 'c', title: '👆 Slide!', body: '<p>Slide your finger to color lots of squares. Finish all of this color.</p>' }
      : { key: 'd', title: '✨ Next color', body: '<p>It picked the next paint for you. Can you tell what it is yet?</p>' });
}
menu();
