// 🎨 Order Up Bakery's pictures, all drawn here in code (no image files, nothing copied): the treats as they bake and
// with their toppings, the drinks, and the customers with their faces. Everything is drawn in a 100 × 100 box around
// (0, 0) and scaled; scene.js keeps each finished picture in a small cache, so a frame only copies pictures.
const OUT = '#5a3524';
export function rr(c, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
export function grad(c, x0, y0, x1, y1, ...cols) { const g = c.createLinearGradient(x0, y0, x1, y1); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); return g; }
export function rgrad(c, x, y, r, ...cols) { const g = c.createRadialGradient(x - r * .3, y - r * .35, r * .05, x, y, r); cols.forEach((k, i) => g.addColorStop(i / (cols.length - 1), k)); return g; }
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function mix(a, b, t) { const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join(''); }
export const shade = (a, t) => mix(a, t > 0 ? '#ffffff' : '#000000', Math.abs(t));
function ink(c, fill, w = 3.2) { c.fillStyle = fill; c.fill(); c.lineWidth = w; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); }
function ell(c, x, y, rx, ry, a = 0) { c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), a, 0, Math.PI * 2); }
function shine(c, x, y, rx, ry, a = -.5, o = .55) { ell(c, x, y, rx, ry, a); c.fillStyle = `rgba(255,255,255,${o})`; c.fill(); }
// a little seeded random, so sprinkles land in the same places every frame
const rnd = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

// ── treats: each draws itself and says where its top is { x, y, rx, ry }, for the toppings
const BASE = {
  cupcake(c, p) {
    const h = 8 + 20 * p, top = 12 - h * .55;
    c.beginPath(); c.moveTo(-31, 10); c.lineTo(31, 10); c.lineTo(23, 46); c.lineTo(-23, 46); c.closePath(); ink(c, grad(c, -30, 0, 30, 0, '#ff8fb8', '#ff5d98', '#e83e7f'));
    c.save(); c.clip(); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 3; for (let x = -26; x <= 26; x += 9) { c.beginPath(); c.moveTo(x, 10); c.lineTo(x * .76, 46); c.stroke(); } c.restore();
    c.beginPath(); c.moveTo(-36, 12); c.bezierCurveTo(-38, top - 10, 38, top - 10, 36, 12); c.closePath(); ink(c, grad(c, 0, top - 8, 0, 14, mix('#fbe7bd', '#e2a056', p), mix('#f1d39b', '#b8692b', p)));
    shine(c, -12, top + 2, 10, 4, -.25, .35);
    return { x: 0, y: top + 2, rx: 29, ry: 10 };
  },
  // a wide, flat cookie seen from the side a little: a golden top with a bumpy edge, its darker side showing below,
  // and chocolate chips all round the rim, where no topping ever covers them
  cookie(c, p) {
    const top = mix('#f3cf86', '#d99a4e', p), side = mix('#d9a55e', '#9c5a22', p), chip = mix('#7a4a2a', '#3d1f0e', p);
    const wavy = (y) => { c.beginPath(); for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2, k = 1 + (i % 2 ? .035 : -.02); const x = Math.cos(a) * 47 * k, yy = y + Math.sin(a) * 27 * k; i ? c.lineTo(x, yy) : c.moveTo(x, yy); } c.closePath(); };
    wavy(15); ink(c, side); wavy(5); ink(c, rgrad(c, -10, 0, 52, shade(top, .18), top));
    c.fillStyle = chip; for (const [x, y, k] of [[-36, 2, 5], [-26, -12, 5.5], [-6, -19, 5], [16, -18, 5.5], [33, -9, 5], [38, 8, 5], [24, 20, 5.5], [2, 24, 5], [-20, 22, 5.5], [-37, 14, 4.5]]) { ell(c, x, y + 5, k * (.75 + p * .25), k * .7 * (.75 + p * .25), x / 60); c.fill(); }
    shine(c, -22, -6, 12, 4, -.2, .3); return { x: 0, y: 4, rx: 22, ry: 11 };
  },
  // a puffy ring: golden dough, a big hole in the middle, and its rounded side showing below
  donut(c, p) {
    const dough = mix('#fbe3b0', '#e8a85c', p), side = mix('#efc98a', '#b8692b', p);
    const ring = (y, rx, ry, fill) => { c.beginPath(); c.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2); c.moveTo(18, y - 2); c.ellipse(0, y - 2, 18, 12, 0, 0, Math.PI * 2, true); c.fillStyle = fill; c.fill('evenodd'); c.lineWidth = 3.2; c.strokeStyle = OUT; c.stroke(); };
    ring(14, 42, 30, side); ring(4, 42, 30, rgrad(c, 0, 4, 46, shade(dough, .2), dough));
    c.beginPath(); c.ellipse(0, 2, 18, 12, 0, Math.PI * .05, Math.PI * .95); c.strokeStyle = 'rgba(90,53,36,.35)'; c.lineWidth = 4; c.stroke();   // the hole's inside wall
    c.beginPath(); c.ellipse(0, 4, 31, 21, 0, Math.PI * 1.1, Math.PI * 1.7); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 4; c.stroke();
    return { x: 0, y: 3, rx: 30, ry: 20, ring: 1 };
  },
  croissant(c, p) {
    const col = mix('#f9e3b2', '#e19a4b', p), dk = mix('#ecca8c', '#a9622a', p);
    for (const [x, y, rx, ry, a] of [[-34, 12, 11, 15, .9], [34, 12, 11, 15, -.9], [-20, 2, 15, 20, .45], [20, 2, 15, 20, -.45], [0, -2, 17, 23, 0]]) { ell(c, x, y, rx * (.9 + .1 * p), ry * (.9 + .1 * p), a); ink(c, grad(c, x, y - ry, x, y + ry, col, dk)); }
    shine(c, -4, -12, 7, 4, -.3, .4); return { x: 0, y: -6, rx: 24, ry: 10 };
  },
  cake(c, p) {
    const sp = mix('#fdf1c7', '#f7d27a', p);
    c.beginPath(); c.moveTo(-38, -4); c.lineTo(28, -4); c.lineTo(38, -18); c.lineTo(-24, -18); c.closePath(); ink(c, '#fff7f0');
    rr(c, -38, -4, 66, 42, 4); ink(c, sp); c.beginPath(); c.moveTo(28, -4); c.lineTo(38, -18); c.lineTo(38, 26); c.lineTo(28, 38); c.closePath(); ink(c, shade(sp, -.12));
    c.fillStyle = '#ff9fc0'; c.fillRect(-36.5, 13, 63, 6); c.fillStyle = '#ffffff'; c.fillRect(-36.5, -2.5, 63, 5);
    c.globalAlpha = 1 - p; c.fillStyle = '#f3e6c8'; rr(c, -38, -18, 76, 56, 4); c.fill(); c.globalAlpha = 1;
    return { x: 0, y: -11, rx: 26, ry: 6 };
  },
  pie(c, p) {
    const fill = mix('#f3c6c6', '#c92a52', p), crust = mix('#f6e2b6', '#d9913f', p);
    c.beginPath(); c.moveTo(-42, 14); c.lineTo(40, -14); c.lineTo(40, 22); c.closePath(); ink(c, fill);
    c.beginPath(); c.moveTo(-42, 14); c.lineTo(40, 22); c.lineTo(40, 36); c.lineTo(-42, 24); c.closePath(); ink(c, crust);
    ell(c, 40, 4, 8, 20); ink(c, crust); c.strokeStyle = shade(crust, -.25); c.lineWidth = 2; for (const y of [-6, 4, 14]) { c.beginPath(); c.moveTo(34, y); c.lineTo(46, y + 2); c.stroke(); }
    c.strokeStyle = shade(fill, .35); c.lineWidth = 2.5; c.beginPath(); c.moveTo(-14, 6); c.lineTo(24, -4); c.stroke();
    return { x: 8, y: 2, rx: 18, ry: 7 };
  },
  pancakes(c, p) {
    const col = mix('#fbe7bd', '#e7a85a', p), sd = mix('#f2d49a', '#b96d2c', p);
    for (const y of [28, 15, 2]) { ell(c, 0, y + 6, 42, 12); ink(c, sd); ell(c, 0, y, 42, 12); ink(c, grad(c, 0, y - 12, 0, y + 12, shade(col, .1), col)); }
    rr(c, -8, -6, 16, 9, 2); ink(c, '#fff3a6', 2.4); return { x: 0, y: -1, rx: 30, ry: 8 };
  },
};
const DRINK = {
  cocoa(c, p) {
    c.beginPath(); c.arc(30, 12, 13, -1.3, 1.3); c.lineWidth = 9; c.strokeStyle = OUT; c.stroke(); c.lineWidth = 5; c.strokeStyle = '#e8590c'; c.stroke();
    rr(c, -28, -16, 56, 58, 10); ink(c, grad(c, -28, 0, 28, 0, '#ff8a3d', '#f76707', '#d9480f'));
    ell(c, 0, -14, 25, 7); c.fillStyle = '#ffe8cc'; c.fill(); ell(c, 0, -14, 23, 5.5); c.fillStyle = mix('#ffe8cc', '#6f3b1f', Math.min(1, p * 1.4)); c.fill();
    if (p >= 1) for (const [x, y] of [[-9, -17], [5, -15], [13, -19]]) { rr(c, x - 4, y - 3, 9, 7, 2); ink(c, '#ffffff', 1.6); }
    shine(c, -16, 8, 4, 14, 0, .35); return null;
  },
  milk(c, p) {
    c.beginPath(); c.moveTo(-24, -26); c.lineTo(24, -26); c.lineTo(19, 44); c.lineTo(-19, 44); c.closePath(); c.fillStyle = 'rgba(214,240,255,.55)'; c.fill();
    const top = 42 - 62 * p; c.save(); c.clip(); c.fillStyle = '#ffffff'; c.fillRect(-30, top, 60, 80); ell(c, 0, top, 24, 4); c.fillStyle = '#f1f3f5'; c.fill(); c.restore();
    c.save(); c.beginPath(); c.moveTo(-24, -26); c.lineTo(24, -26); c.lineTo(19, 44); c.lineTo(-19, 44); c.closePath(); c.clip();   // a blue band with a white drop, so a full glass still shows on white
    c.fillStyle = '#4dabf7'; c.fillRect(-30, 8, 60, 18); c.beginPath(); c.moveTo(0, 10); c.quadraticCurveTo(7, 18, 0, 23); c.quadraticCurveTo(-7, 18, 0, 10); c.fillStyle = '#fff'; c.fill(); c.restore();
    c.beginPath(); c.moveTo(-24, -26); c.lineTo(24, -26); c.lineTo(19, 44); c.lineTo(-19, 44); c.closePath(); c.lineWidth = 3.2; c.strokeStyle = OUT; c.stroke(); shine(c, -14, -6, 3, 12, .07, .6); return null;
  },
  juice(c, p) {
    c.save(); c.translate(6, 0); c.rotate(.35); rr(c, -2, -48, 6, 40, 3); ink(c, '#ff6b6b', 2); c.restore();
    c.beginPath(); c.moveTo(-24, -24); c.lineTo(24, -24); c.lineTo(19, 44); c.lineTo(-19, 44); c.closePath(); c.fillStyle = 'rgba(214,240,255,.55)'; c.fill();
    const top = 42 - 60 * p; c.save(); c.clip(); c.fillStyle = grad(c, 0, -20, 0, 44, '#ffc046', '#ff8c1a'); c.fillRect(-30, top, 60, 80); c.restore();
    c.beginPath(); c.moveTo(-24, -24); c.lineTo(24, -24); c.lineTo(19, 44); c.lineTo(-19, 44); c.closePath(); c.lineWidth = 3.2; c.strokeStyle = OUT; c.stroke();
    if (p >= 1) { c.beginPath(); c.arc(22, -24, 11, Math.PI * .9, Math.PI * 1.9); c.closePath(); ink(c, '#ffd43b', 2.4); }
    shine(c, -14, 6, 3, 18, .07, .6); return null;
  },
};
// ── toppings, drawn on a treat's top
function sprinkleCols(c, T, n, cols, len, seed) {
  const r = rnd(seed); for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = T.ring ? .74 + r() * .24 : Math.sqrt(r()) * .85; const x = T.x + Math.cos(a) * T.rx * d, y = T.y + Math.sin(a) * T.ry * d;
    c.save(); c.translate(x, y); c.rotate(r() * Math.PI); rr(c, -len / 2, -1.5, len, 3.2, 1.6); c.fillStyle = cols[i % cols.length]; c.fill(); c.restore(); }
}
const TOP = {
  choc(c, T) {
    if (T.ring) { c.beginPath(); c.ellipse(T.x, T.y, T.rx + 5, T.ry + 5, 0, 0, Math.PI * 2); c.moveTo(T.x + 21, T.y - 1); c.ellipse(T.x, T.y - 1, 21, 14, 0, 0, Math.PI * 2, true); c.fillStyle = grad(c, 0, T.y - T.ry, 0, T.y + T.ry, '#8a4f2a', '#5c2e14'); c.fill('evenodd'); c.lineWidth = 2.4; c.strokeStyle = OUT; c.stroke(); shine(c, T.x - 16, T.y - 14, 8, 3, -.3, .4); return; }
    c.beginPath(); const n = 7; for (let i = 0; i <= n; i++) { const a = Math.PI + (i / n) * Math.PI, x = T.x + Math.cos(a) * T.rx * 1.05, y = T.y + Math.sin(a) * T.ry * 1.25; i ? c.lineTo(x, y) : c.moveTo(x, y); }
    for (let i = n; i >= 0; i--) { const x = T.x - T.rx * 1.05 + (i / n) * T.rx * 2.1, y = T.y + T.ry * .45 + (i % 2 ? 7 : 2); c.lineTo(x, y); }
    c.closePath(); c.fillStyle = grad(c, 0, T.y - T.ry, 0, T.y + T.ry, '#8d522c', '#5c2e14'); c.fill(); c.lineWidth = 2.2; c.strokeStyle = OUT; c.stroke(); shine(c, T.x - T.rx * .4, T.y - T.ry * .4, T.rx * .25, 2.5, -.2, .45);
  },
  sprinkles(c, T) { sprinkleCols(c, T, 16, ['#ff6b9a', '#ffd43b', '#4dabf7', '#69db7c', '#ffffff', '#b197fc'], 7, 7); },
  coconut(c, T) { const r = rnd(3); for (let i = 0; i < 12; i++) { const a = r() * 6.28, d = T.ring ? .72 + r() * .26 : Math.sqrt(r()) * .85; c.save(); c.translate(T.x + Math.cos(a) * T.rx * d, T.y + Math.sin(a) * T.ry * d); c.rotate(r() * 3); c.beginPath(); c.moveTo(-4, 0); c.lineTo(0, -2.2); c.lineTo(4, .5); c.lineTo(0, 2.2); c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.lineWidth = .9; c.strokeStyle = '#c9b8a3'; c.stroke(); c.restore(); } },
  banana(c, T, x, y) { for (const [dx, dy] of [[-6, 2], [6, 0]]) { ell(c, x + dx, y + dy, 7.5, 6); ink(c, '#fff3bf', 2); ell(c, x + dx, y + dy, 3, 2.4); c.fillStyle = '#e8d38a'; c.fill(); } },
  straw(c, T, x, y) {
    c.beginPath(); c.moveTo(x, y + 12); c.bezierCurveTo(x - 14, y + 2, x - 12, y - 10, x, y - 7); c.bezierCurveTo(x + 12, y - 10, x + 14, y + 2, x, y + 12); ink(c, grad(c, x, y - 8, x, y + 12, '#ff6b6b', '#e03131'), 2.4);
    c.fillStyle = '#ffe066'; for (const [a, b] of [[-5, -2], [0, 1], [5, -2], [-3, 5], [3, 5], [0, -4]]) { ell(c, x + a, y + b, 1, 1.4); c.fill(); }
    c.beginPath(); c.moveTo(x - 7, y - 8); c.lineTo(x, y - 4); c.lineTo(x + 7, y - 8); c.lineTo(x + 3, y - 10); c.lineTo(x, y - 7); c.lineTo(x - 3, y - 10); c.closePath(); ink(c, '#51cf66', 1.6);
  },
  cherry(c, T, x, y) { c.beginPath(); c.moveTo(x, y - 5); c.quadraticCurveTo(x + 2, y - 16, x + 9, y - 19); c.lineWidth = 2.4; c.strokeStyle = '#2b8a3e'; c.stroke(); ell(c, x, y, 8.5, 8); ink(c, rgrad(c, x, y, 10, '#ff8787', '#c92a2a'), 2.2); shine(c, x - 3, y - 3, 2.6, 1.8, -.5, .8); },
};
const OBJ = ['banana', 'straw', 'cherry'], SPOTS = [[0, -.25], [-.5, .05], [.5, .05]];
// draws an item: { b, t: [toppings] }; p is how baked (0 raw to 1 done) or how full a drink is
export function drawItem(c, it, s, p = 1) {
  c.save(); c.scale(s / 100, s / 100);
  if (DRINK[it.b]) { DRINK[it.b](c, p); c.restore(); return; }
  const T = (BASE[it.b] || BASE.cupcake)(c, p); const t = it.t || [];
  if (T) { if (t.includes('choc')) TOP.choc(c, T); for (const k of ['coconut', 'sprinkles']) if (t.includes(k)) TOP[k](c, T);
    const objs = OBJ.filter((k) => t.includes(k)); objs.forEach((k, i) => { const [a, b] = objs.length === 1 ? [0, -.15] : SPOTS[i + (objs.length === 2 ? 1 : 0)]; TOP[k](c, T, T.x + a * T.rx * (T.ring ? 1.25 : 1), T.y + b * T.ry * 2 - 4); }); }
  c.restore();
}
// a topping by itself, as it looks in its bowl in the kitchen
export function drawTopping(c, k, s) {
  c.save(); c.scale(s / 100, s / 100);
  ell(c, 0, 18, 44, 22); ink(c, grad(c, 0, 0, 0, 40, '#ffffff', '#dee2e6'));
  ell(c, 0, 8, 40, 14); c.fillStyle = '#ced4da'; c.fill();
  const T = { x: 0, y: 4, rx: 30, ry: 10 };
  if (k === 'choc') { ell(c, 0, 8, 36, 12); c.fillStyle = grad(c, 0, -4, 0, 16, '#8d522c', '#5c2e14'); c.fill(); shine(c, -10, 4, 10, 3, -.2, .4); }
  else if (k === 'sprinkles') { ell(c, 0, 6, 36, 12); c.fillStyle = '#fff0f6'; c.fill(); sprinkleCols(c, { ...T, rx: 32, ry: 9 }, 26, ['#ff6b9a', '#ffd43b', '#4dabf7', '#69db7c', '#b197fc'], 8, 11); }
  else if (k === 'coconut') { ell(c, 0, 6, 36, 12); c.fillStyle = '#f8f9fa'; c.fill(); TOP.coconut(c, { ...T, rx: 32, ry: 9 }); TOP.coconut(c, { ...T, x: 4, rx: 30, ry: 8 }); }
  else for (const [x, y] of [[-18, 4], [16, 4], [0, -2], [-6, 10], [10, 11]]) TOP[k](c, T, x, y);
  c.restore();
}

// ── customers: the faces from bake.js (FACES) become our own cartoon people and animals
const SKIN = ['#ffdbb5', '#f1c08f', '#d9a066', '#a86b3c', '#7a4a26'], SHIRT = ['#4dabf7', '#ff922b', '#69db7c', '#f06595', '#9775fa', '#ffd43b', '#20c997', '#ff6b6b'];
const HUMAN = { '🧑': ['short', '#5a3b22'], '👩': ['long', '#3b2415'], '👨': ['short', '#24160d'], '👧': ['pigtails', '#6b4423'], '👦': ['cap', '#4a2f1a'], '👵': ['bun', '#d0d4d8', 1], '👴': ['bald', '#d6d9dc', 1], '🧔': ['beard', '#4a2f1a'], '👱‍♀️': ['long', '#f4c95d'], '👩‍🦰': ['long', '#d9480f'], '👨‍🦱': ['curly', '#2b1a10'], '🧑‍🦳': ['short', '#eceff1', 1] };
// animals: [fur, inside of the ears / muzzle, ears]
const ANIMAL = { '🐻': ['#a0703f', '#e9c79c', 'round'], '🐰': ['#f8f9fa', '#ffc9de', 'long'], '🦊': ['#f08c3a', '#fff4e6', 'point'], '🐼': ['#f8f9fa', '#343a40', 'panda'], '🐸': ['#69c750', '#c0eb75', 'frog'], '🐨': ['#adb5bd', '#e9ecef', 'fluffy'], '🐷': ['#ffb3c7', '#ff8fab', 'pig'], '🐵': ['#9c6b3c', '#f3d2a8', 'monkey'], '🦁': ['#f2b544', '#fff0c2', 'lion'], '🐯': ['#ff9a3c', '#fff4e6', 'tiger'], '🐮': ['#f8f9fa', '#ffc9de', 'cow'], '🐹': ['#e8b878', '#fff4e6', 'round'] };
export function person(face, n) { return { face, skin: SKIN[n % SKIN.length], shirt: SHIRT[(n * 3 + 1) % SHIRT.length] }; }
function eyes(c, mood, blink, dx = 11, y = -30, col = '#2b1a10') {
  c.lineCap = 'round';
  for (const s of [-1, 1]) { const x = s * dx;
    if (mood === 'joy' || blink) { c.beginPath(); if (mood === 'joy') c.arc(x, y + 2, 5, Math.PI * 1.1, Math.PI * 1.9); else { c.moveTo(x - 5, y); c.lineTo(x + 5, y); } c.lineWidth = 2.6; c.strokeStyle = col; c.stroke(); continue; }
    ell(c, x, y, 4.6, 6); c.fillStyle = col; c.fill(); ell(c, x - 1.4, y - 2.2, 1.7, 2); c.fillStyle = '#fff'; c.fill();
    if (mood === 'mad') { c.beginPath(); c.moveTo(x - 7 * s, y - 12); c.lineTo(x + 5 * s, y - 8); c.lineWidth = 3; c.strokeStyle = col; c.stroke(); }
    if (mood === 'meh') { c.beginPath(); c.moveTo(x - 6, y - 10); c.lineTo(x + 6, y - 11 + s); c.lineWidth = 2.4; c.strokeStyle = col; c.stroke(); } }
}
function mouth(c, mood, y = -14, col = '#7a2e1a') {
  c.lineCap = 'round'; c.lineWidth = 2.6; c.strokeStyle = col; c.beginPath();
  if (mood === 'joy') { c.moveTo(-8, y - 2); c.quadraticCurveTo(0, y + 12, 8, y - 2); c.closePath(); c.fillStyle = '#7a2e1a'; c.fill(); ell(c, 0, y + 4, 4, 2.4); c.fillStyle = '#ff8fab'; c.fill(); return; }
  if (mood === 'happy') c.arc(0, y - 4, 7, Math.PI * .2, Math.PI * .8); else if (mood === 'meh') { c.moveTo(-5, y); c.lineTo(5, y + 1); } else c.arc(0, y + 6, 7, Math.PI * 1.2, Math.PI * 1.8);
  c.stroke();
}
function cheeks(c, mood, dx = 19, y = -20) { const a = mood === 'mad' ? .55 : .35; for (const s of [-1, 1]) { ell(c, s * dx, y, 5, 3.2); c.fillStyle = `rgba(255,107,107,${a})`; c.fill(); } }
function ears(c, kind, fur, inner) {
  const pair = (fn) => [-1, 1].forEach(fn);
  if (kind === 'round' || kind === 'panda') pair((s) => { ell(c, s * 24, -54, 10, 10); ink(c, kind === 'panda' ? '#343a40' : fur); if (kind !== 'panda') { ell(c, s * 24, -54, 5, 5); c.fillStyle = inner; c.fill(); } });
  if (kind === 'long') pair((s) => { ell(c, s * 12, -74, 8, 22, s * .12); ink(c, fur); ell(c, s * 12, -72, 4, 15, s * .12); c.fillStyle = inner; c.fill(); });
  if (kind === 'point' || kind === 'tiger') pair((s) => { c.beginPath(); c.moveTo(s * 10, -54); c.lineTo(s * 26, -76); c.lineTo(s * 30, -46); c.closePath(); ink(c, fur); c.beginPath(); c.moveTo(s * 15, -54); c.lineTo(s * 25, -68); c.lineTo(s * 27, -51); c.closePath(); c.fillStyle = kind === 'tiger' ? '#fff4e6' : '#3b2415'; c.fill(); });
  if (kind === 'fluffy') pair((s) => { ell(c, s * 30, -48, 15, 14); ink(c, fur); ell(c, s * 30, -47, 8, 8); c.fillStyle = inner; c.fill(); });
  if (kind === 'pig') pair((s) => { c.beginPath(); c.moveTo(s * 12, -56); c.lineTo(s * 26, -66); c.lineTo(s * 28, -48); c.closePath(); ink(c, fur); });
  if (kind === 'monkey') pair((s) => { ell(c, s * 31, -30, 9, 10); ink(c, fur); ell(c, s * 31, -30, 5, 6); c.fillStyle = inner; c.fill(); });
  if (kind === 'cow') pair((s) => { c.beginPath(); c.moveTo(s * 14, -56); c.quadraticCurveTo(s * 22, -70, s * 18, -76); c.lineTo(s * 24, -74); c.quadraticCurveTo(s * 28, -64, s * 20, -54); c.closePath(); ink(c, '#fff3bf', 2); ell(c, s * 31, -42, 11, 6, s * .4); ink(c, fur); });
}
// draws a customer, (0, 0) at the neck, about 100 tall: mood is 'happy', 'meh', 'mad' or 'joy'
export function drawPerson(c, P, mood = 'happy', blink = false, s = 100) {
  c.save(); c.scale(s / 100, s / 100);
  // shirt and shoulders
  c.beginPath(); c.moveTo(-30, 50); c.bezierCurveTo(-32, 10, -24, -2, 0, -2); c.bezierCurveTo(24, -2, 32, 10, 30, 50); c.closePath(); ink(c, grad(c, -30, 0, 30, 0, shade(P.shirt, .15), P.shirt, shade(P.shirt, -.15)));
  c.beginPath(); c.moveTo(-10, -2); c.lineTo(0, 10); c.lineTo(10, -2); c.lineWidth = 2.4; c.strokeStyle = shade(P.shirt, -.35); c.stroke();
  const A = ANIMAL[P.face], H = HUMAN[P.face] || (!A && ['short', '#4a2f1a']);
  if (A) {
    const [fur, inner, kind] = A;
    if (kind === 'lion') { ell(c, 0, -30, 44, 42); ink(c, grad(c, 0, -70, 0, 10, '#d9822b', '#b35a12')); }
    ears(c, kind, fur, inner);
    if (kind === 'frog') { [-1, 1].forEach((s) => { ell(c, s * 16, -54, 12, 11); ink(c, fur); }); }
    ell(c, 0, -30, 33, 30); ink(c, rgrad(c, 0, -32, 40, shade(fur, .18), fur));
    if (kind === 'tiger') { c.strokeStyle = '#5c2e14'; c.lineWidth = 3; for (const [x, y, a] of [[-8, -58, .2], [0, -60, 0], [8, -58, -.2], [-30, -34, 0], [30, -34, 0]]) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.lineTo(x ? 0 : 0, 9); c.stroke(); c.restore(); } }
    if (kind === 'panda') [-1, 1].forEach((s) => { ell(c, s * 12, -30, 9, 11, s * -.5); c.fillStyle = '#343a40'; c.fill(); });
    if (kind === 'cow') { ell(c, -16, -46, 9, 7, .3); c.fillStyle = '#495057'; c.fill(); }
    if (kind === 'monkey') { ell(c, 0, -22, 22, 16); c.fillStyle = inner; c.fill(); ell(c, -10, -36, 11, 10); c.fill(); ell(c, 10, -36, 11, 10); c.fill(); }
    const snout = { pig: 1, cow: 1 }[kind]; if (snout) { ell(c, 0, -16, 13, 9); ink(c, inner, 2.2); [-1, 1].forEach((s) => { ell(c, s * 5, -16, 2.2, 3); c.fillStyle = shade(inner, -.4); c.fill(); }); }
    else if (kind === 'frog') {} else if (kind !== 'monkey') { ell(c, 0, -18, 14, 10); c.fillStyle = inner === '#343a40' ? '#ffffff' : inner; c.fill(); }
    if (!snout && kind !== 'frog') { ell(c, 0, -23, 5, 3.6); c.fillStyle = '#2b1a10'; c.fill(); }
    if (kind === 'frog') { eyes(c, mood, blink, 16, -54); cheeks(c, mood, 20, -22); mouth(c, mood, -16, '#2b5a1a'); }
    else { eyes(c, mood, blink, 12, -34, kind === 'panda' ? '#ffffff' : '#2b1a10'); if (kind === 'panda' && !blink && mood !== 'joy') [-1, 1].forEach((s) => { ell(c, s * 12, -34, 2.6, 3.4); c.fillStyle = '#111'; c.fill(); }); cheeks(c, mood, 22, -20); mouth(c, mood, snout ? -6 : -12); }
  } else {
    const [hair, hc, old] = H;
    if (hair === 'long') { rr(c, -36, -58, 72, 62, 30); ink(c, hc); }
    if (hair === 'pigtails') [-1, 1].forEach((s) => { ell(c, s * 34, -28, 10, 14); ink(c, hc); });
    if (hair === 'bun') { ell(c, 0, -64, 13, 11); ink(c, hc); }
    [-1, 1].forEach((s) => { ell(c, s * 31, -28, 6, 8); ink(c, P.skin, 2.4); });
    ell(c, 0, -30, 30, 31); ink(c, rgrad(c, 0, -34, 40, shade(P.skin, .14), P.skin));
    c.save(); ell(c, 0, -30, 30, 31); c.clip();
    if (hair === 'bald') { [-1, 1].forEach((s) => { ell(c, s * 30, -36, 10, 12); c.fillStyle = hc; c.fill(); }); }
    else if (hair === 'curly') { for (let i = -3; i <= 3; i++) { ell(c, i * 9, -60 + Math.abs(i) * 2, 10, 10); c.fillStyle = hc; c.fill(); } }
    else if (hair === 'cap') { c.fillStyle = '#e03131'; c.fillRect(-34, -70, 68, 22); }
    else { c.beginPath(); c.moveTo(-32, -34); c.bezierCurveTo(-32, -70, 32, -70, 32, -34); c.bezierCurveTo(20, -50, -6, -52, -32, -34); c.fillStyle = hc; c.fill(); }
    c.restore();
    if (hair === 'cap') { rr(c, -8, -52, 44, 7, 3); ink(c, '#c92a2a', 2.2); c.beginPath(); c.moveTo(-31, -50); c.bezierCurveTo(-30, -72, 30, -72, 31, -50); c.closePath(); c.lineWidth = 2.4; c.strokeStyle = OUT; c.stroke(); }
    if (hair === 'beard') { c.beginPath(); c.moveTo(-28, -26); c.bezierCurveTo(-26, 6, 26, 6, 28, -26); c.bezierCurveTo(16, -12, -16, -12, -28, -26); ink(c, hc, 2.2); }
    eyes(c, mood, blink, 11, -32); cheeks(c, mood, 18, -20); mouth(c, mood, hair === 'beard' ? -12 : -14, hair === 'beard' ? '#f8f9fa' : '#7a2e1a');
    if (old) [-1, 1].forEach((s) => { c.beginPath(); c.arc(s * 11, -32, 8, 0, Math.PI * 2); c.lineWidth = 2; c.strokeStyle = '#495057'; c.stroke(); });
  }
  if (mood === 'mad') { c.save(); c.translate(24, -58); c.strokeStyle = '#e03131'; c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(2, 2); c.quadraticCurveTo(5, 5, 8, 2); c.stroke(); } c.restore(); }
  c.restore();
}
// a shiny gold coin for the coin count and the coins that fly to it
export function drawCoin(c, s, squeeze = 1) {
  c.save(); c.scale(s / 100 * squeeze, s / 100); ell(c, 0, 0, 46, 46); ink(c, rgrad(c, 0, 0, 52, '#fff3bf', '#fcc419', '#e8a10a'), 5); ell(c, 0, 0, 34, 34); c.lineWidth = 4; c.strokeStyle = 'rgba(160,100,10,.55)'; c.stroke();
  c.fillStyle = '#e8a10a'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 20; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); shine(c, -16, -18, 10, 5, -.7, .7); c.restore();
}
export function drawStar(c, s, on = true) {
  c.save(); c.scale(s / 100, s / 100); c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 22 : 48; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath();
  ink(c, on ? rgrad(c, 0, 0, 50, '#fff3bf', '#ffd43b', '#f59f00') : 'rgba(255,255,255,.55)', 6); c.restore();
}
export function drawHeart(c, s, col = '#ff6b9a') {
  c.save(); c.scale(s / 100, s / 100); c.beginPath(); c.moveTo(0, 40); c.bezierCurveTo(-60, 0, -40, -50, 0, -18); c.bezierCurveTo(40, -50, 60, 0, 0, 40); ink(c, col, 6); shine(c, -20, -16, 9, 5, -.6, .6); c.restore();
}
