// 🎨 Color Corner's paints: Doodle Telephone's twenty crayons, then every paint from My House, special ones too.
// A saved picture holds a paint's number: 0 to 19 are the crayons, 100 and up are My House's colors (100 + their place in
// dream-house/data.js). Both lists only ever grow at the end, so old pictures keep their colors.
import { COLORS as CRAYONS } from '../doodle-telephone/pad.js';
import { NAMES } from '../pinochle/js/shapes.js';
import { COLORS as HOUSE } from '../dream-house/data.js';
export const PAINTS = new Map([...CRAYONS.map((c, i) => [i, [NAMES[i], c]]), ...HOUSE.map((c, i) => [100 + i, c])]);
export const okPaint = (n) => PAINTS.has(n);
export const special = (n) => PAINTS.get(n)?.[2] || '';
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hsl = (h) => { const [r, g, b] = rgb(h).map((v) => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; return [d < .09 ? -1 : ((M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) % 6) * 60, (M + m) / 2]; };
// the plain ones go round the rainbow, light to dark, after black, gray and white
const order = (n) => { const [h, l] = hsl(PAINTS.get(n)[1]); return h < 0 ? l * 10 - 1000 : Math.floor(((h + 15) % 360) / 30) * 30 + (1 - l) * 20; };
const ids = [...PAINTS.keys()], plain = ids.filter((n) => !special(n)).sort((a, b) => order(a) - order(b));
export const TABS = [['🎨', 'Colors', plain], ['✨', 'Sparkly', ids.filter((n) => /glitter/.test(special(n)))], ['🥇', 'Metal', ids.filter((n) => special(n) === 'metal')],
  ['💡', 'Glowing', ids.filter((n) => special(n) === 'neon')], ['🦄', 'Magic', ids.filter((n) => special(n) && !/glitter|metal|neon/.test(special(n)))]];

// ---- the special ones are little square tiles that repeat without a seam, the same on every device ----
const S = 320, UNIT = 170;   // a tile's pixels, and how big it is on the 800 × 800 paper
const HUES = ['#ff5a6e', '#ff9f43', '#ffe14d', '#5bd66f', '#3fb6ff', '#8a6cff', '#ff6fd0'];
const mix = (h, to, k) => { const a = rgb(h), b = rgb(to); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
const slant = (g, stops) => { const q = g.createLinearGradient(0, 0, S, S); for (const o of [0, .5]) for (const [t, c] of stops) q.addColorStop(o + t / 2, c); g.fillStyle = q; g.fillRect(0, 0, S, S); };
const all = (g, c) => { g.fillStyle = c; g.fillRect(0, 0, S, S); };
// draw something at (x, y), and again on the other side when it hangs over an edge
const wrap = (g, x, y, r, f) => { for (const a of [-S, 0, S]) for (const b of [-S, 0, S]) if (x + a > -r && x + a < S + r && y + b > -r && y + b < S + r) { g.save(); g.translate(x + a, y + b); f(); g.restore(); } };
const blob = (g, r, seed) => { g.beginPath(); for (let a = 0; a < 6.28; a += .5) { const k = r * (.72 + .3 * Math.sin(a * 2 + seed) + .14 * Math.cos(a * 3 + seed * 2)); g.lineTo(Math.cos(a) * k, Math.sin(a) * k); } g.closePath(); g.fill(); };
function flakes(g, rnd) {
  for (let i = 0; i < 900; i++) { g.globalAlpha = .15 + rnd() * .5; g.fillStyle = rnd() < .62 ? '#fff' : '#1a1030'; if (g.fillStyle !== '#ffffff') g.globalAlpha *= .35; const r = 1.5 + rnd() * 3; g.fillRect(rnd() * (S - r), rnd() * (S - r), r, r); }
  g.globalAlpha = 1; g.fillStyle = '#fff';
  for (let i = 0; i < 26; i++) { const r = 5 + rnd() * 9; wrap(g, rnd() * S, rnd() * S, r, () => { g.beginPath(); for (let k = 0; k < 8; k++) { const R = k % 2 ? r * .18 : r, a = k * Math.PI / 4; g.lineTo(Math.cos(a) * R, Math.sin(a) * R); } g.closePath(); g.fill(); }); }
}
const DRAW = {
  metal: (g, c) => slant(g, [[0, mix(c, '#ffffff', .1)], [.16, mix(c, '#ffffff', .72)], [.34, c], [.6, mix(c, '#000000', .3)], [.8, mix(c, '#ffffff', .3)], [1, mix(c, '#ffffff', .1)]]),
  glitter: (g, c, rnd) => { all(g, c); flakes(g, rnd); },
  rainbowglitter: (g, c, rnd) => { slant(g, [...HUES, HUES[0]].map((h, i) => [i / 7, h])); flakes(g, rnd); },
  neon: (g, c) => slant(g, [[0, c], [.5, mix(c, '#ffffff', .5)], [1, c]]),
  rainbow: (g) => HUES.forEach((h, i) => { g.fillStyle = h; g.fillRect(0, i * S / 7, S, S / 7 + 1); }),
  pearl: (g) => slant(g, ['#ffd6f2', '#e7dcff', '#c9f1ff', '#e2ffe9', '#fff0c9', '#ffd6f2'].map((h, i) => [i / 5, h])),
  mermaid: (g) => { all(g, '#126a78'); const n = 5, r = S / n; for (let y = n * 2 + 1; y >= -1; y--) for (let x = -1; x <= n; x++) { const X = x * r + (y & 1 ? r / 2 : 0) + r / 2, Y = y * r / 2, k = (((x + n) % n) * 2 + ((y + n * 2) % (n * 2))) % 3, q = g.createRadialGradient(X, Y, 0, X, Y, r * .55); q.addColorStop(0, ['#b8fff0', '#d7c4ff', '#9fe8ff'][k]); q.addColorStop(.85, ['#2bbfb3', '#8a74e0', '#2f9fd8'][k]); q.addColorStop(1, '#126a78'); g.fillStyle = q; g.beginPath(); g.arc(X, Y, r * .55, 0, 7); g.fill(); } },
  galaxy: (g, c, rnd) => { all(g, '#17123f'); for (let i = 0; i < 12; i++) { const r = 45 + rnd() * 60, h = ['214,60,190', '70,110,255', '130,60,230'][i % 3]; wrap(g, rnd() * S, rnd() * S, r, () => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(${h},.5)`); q.addColorStop(1, `rgba(${h},0)`); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); }); } g.fillStyle = '#fff'; for (let i = 0; i < 90; i++) { g.globalAlpha = .45 + rnd() * .55; const r = rnd() < .15 ? 3.4 : 1.5; wrap(g, rnd() * S, rnd() * S, r, () => { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); }); } },
  hearts: (g) => { all(g, '#ffd3e4'); for (let i = 0; i < 18; i++) { const x = (i % 3) * S / 3 + (Math.floor(i / 3) & 1 ? S / 6 : 0) + 30, y = Math.floor(i / 3) * S / 6 + 26; g.fillStyle = ['#ff3d86', '#ff7eb2', '#e0246d'][i % 3]; wrap(g, x, y, 24, () => { g.beginPath(); g.moveTo(0, 16); g.bezierCurveTo(-30, -6, -14, -25, 0, -9); g.bezierCurveTo(14, -25, 30, -6, 0, 16); g.fill(); }); } },
  leopard: (g, c, rnd) => { all(g, '#e6b567'); for (let i = 0; i < 30; i++) { const x = (i % 5) * 64 + (Math.floor(i / 5) & 1 ? 32 : 0) + rnd() * 22, y = Math.floor(i / 5) * 53 + rnd() * 18, r = 13 + rnd() * 8, a = rnd() * 6; wrap(g, x, y, 28, () => { g.fillStyle = '#b27a35'; g.beginPath(); g.ellipse(0, 0, r, r * .8, a, 0, 7); g.fill(); g.strokeStyle = '#3a2413'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, r, a, a + 2); g.stroke(); g.beginPath(); g.arc(0, 0, r, a + 2.9, a + 4.8); g.stroke(); }); } },
  zebra: (g) => { all(g, '#fafafa'); g.fillStyle = '#1d1d22'; for (let i = -1; i < 7; i++) { const y = i * S / 6, w = (x) => Math.sin(x / S * 6.2832 * 2 + (((i % 2) + 2) % 2) * 1.2) * 13; g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, y + 26 + w(x)); for (let x = S; x >= 0; x -= 8) g.lineTo(x, y + 46 + w(x) + Math.sin(x / S * 6.2832 * 3) * 7); g.fill(); } },
  cow: (g) => { all(g, '#fdfdfd'); g.fillStyle = '#26262c'; [[60, 60, 44], [210, 40, 32], [150, 160, 50], [290, 190, 40], [50, 250, 34], [210, 280, 42]].forEach(([x, y, r], i) => wrap(g, x, y, r * 1.4, () => blob(g, r, i * 1.7))); },
  checks: (g) => { all(g, '#ffffff'); g.fillStyle = '#22242b'; for (let i = 0; i < 64; i++) if ((i + (i >> 3)) & 1) g.fillRect((i % 8) * S / 8, (i >> 3) * S / 8, S / 8, S / 8); },
  confetti: (g, c, rnd) => { all(g, '#ffffff'); for (let i = 0; i < 95; i++) { const a = rnd() * 6; g.fillStyle = HUES[i % 7]; wrap(g, rnd() * S, rnd() * S, 12, () => { g.rotate(a); if (i % 3) g.fillRect(-9, -4, 18, 8); else { g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); } }); } },
  clouds: (g) => { all(g, '#86cbff'); g.fillStyle = '#fff'; for (const [x, y] of [[80, 60], [235, 130], [80, 215], [235, 285]]) wrap(g, x, y, 60, () => { for (const [a, b, r] of [[-26, 6, 17], [-4, -6, 24], [24, 5, 18]]) { g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); } }); },
  camo: (g, c, rnd) => { all(g, '#7c8b4f'); for (let i = 0; i < 24; i++) { g.fillStyle = ['#4d5c34', '#a89f6b', '#3b3a2a'][i % 3]; wrap(g, rnd() * S, rnd() * S, 50, () => blob(g, 20 + (i % 4) * 7, i * 2.1)); } },
};
const tiles = new Map();
// soft: how the 🖍️ marker paints it, washed out
export function tile(n, soft = false) {
  const id = n + (soft ? 's' : ''); if (tiles.has(id)) return tiles.get(id);
  const [, c, f] = PAINTS.get(n), cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = cv.height = S;
  let a = n * 7919 + 17; const rnd = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
  g.save(); DRAW[f](g, c, rnd); g.restore(); if (soft) all(g, 'rgba(255,255,255,.45)'); tiles.set(id, cv); return cv;
}
// what to paint with on this canvas
export function ink(ctx, n, soft = false) {
  if (!special(n)) return PAINTS.get(n)[1];
  const p = ctx.createPattern(tile(n, soft), 'repeat'), k = UNIT / S; p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0])); return p;
}
export function swatch(cv, n) { const g = cv.getContext('2d'), s = cv.width; if (special(n)) { const part = /neon|metal|rainbow|pearl/.test(special(n)) ? S : S * .55; g.drawImage(tile(n), 0, 0, part, part, 0, 0, s, s); } else { g.fillStyle = PAINTS.get(n)[1]; g.fillRect(0, 0, s, s); } }
