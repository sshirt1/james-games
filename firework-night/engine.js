// 🎆 Firework Night: the kinds of firework, shows (record, link, save) and the ready-made shows. No DOM
// (test: node firework-night/test/engine.test.mjs). How they fly and sound is in sky.js, the screens in game.js.
//
// A show is { sc: scene number, ev: [[t, x, y, kind, color, size], …] }: t in ms, x and y from 0 to 1 across the sky.
// Kinds, colors and scenes are saved in links by their number, so only add at the end and never reorder.
export const KINDS = [
  ['ball', '🎆', 'Ball'], ['flower', '🌼', 'Flower'], ['willow', '🌿', 'Willow'], ['palm', '🌴', 'Palm'], ['ring', '⭕', 'Ring'], ['heart', '❤️', 'Heart'], ['star', '⭐', 'Star'], ['smile', '😀', 'Smiley'],
  ['crackle', '✨', 'Crackle'], ['split', '❇️', 'Splitter'], ['twinkle', '💫', 'Twinkle'], ['planet', '🪐', 'Planet'], ['jelly', '🪼', 'Jellyfish'], ['butterfly', '🦋', 'Butterfly'], ['swirl', '🌀', 'Swirl'], ['cat', '🐱', 'Kitty'],
  ['bees', '🐝', 'Bees'], ['double', '🎇', 'Double'], ['fountain', '⛲', 'Fountain'], ['comets', '☄️', 'Comets'], ['finale', '💥', 'Grand finale'], ['fish', '🐟', 'Fish'], ['flag', '🌈', 'Rainbow'],
];
export const K = Object.fromEntries(KINDS.map(([k], i) => [k, i]));
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?', L0 = 26;   // letter fireworks are kinds 26 to 63
export const letterKind = (c) => { const i = LETTERS.indexOf(String(c).toUpperCase()); return i < 0 ? -1 : L0 + i; };
export const kindOk = (k) => (k >= 0 && k < KINDS.length) || (k >= L0 && k < L0 + LETTERS.length);
export const nameOf = (k) => (k >= L0 ? LETTERS[k - L0] : KINDS[k][2]);
// [name, main, second]: a burst opens in the first color and many turn to the second
export const COLORS = [['Gold', '#ffc24a', '#ff8a1f'], ['Red', '#ff3b30', '#ff9a5c'], ['Orange', '#ff8c1a', '#ffd34d'], ['Green', '#38f06a', '#d6ff8a'], ['Aqua', '#2fe6e0', '#b8fffb'], ['Blue', '#3d7bff', '#9cc7ff'], ['Purple', '#a855ff', '#e3b3ff'], ['Pink', '#ff4fb0', '#ffc1e6'], ['White', '#fff4e0', '#cfe3ff'], ['Rainbow', '#ff4fb0', '#2fe6e0']];
export const RAINBOW = 9;
export const SCENES = [['lake', '🏞️', 'Lake'], ['city', '🏙️', 'City'], ['fair', '🎡', 'Fair']];
export const MAX = 300, MAX_MS = 5 * 60000, MAX_SHOWS = 12, FINALE_MS = 15000;

// Always the same "random" numbers for the same seed, so a finale looks the same every time it's played
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- a show as text for its link: 'a', the scene, then 6 characters a firework ----
const A64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', TICK = 20;
const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function clean(sh) {
  const ev = (Array.isArray(sh?.ev) ? sh.ev : []).filter((e) => Array.isArray(e) && e.every(Number.isFinite) && kindOk(e[3]) && e[0] >= 0 && e[0] <= MAX_MS)
    .map(([t, x, y, k, c, s]) => [Math.round(t / TICK) * TICK, cl(x, 0, 1), cl(y, 0, 1), k, cl(Math.floor(c), 0, COLORS.length - 1), cl(Math.floor(s), 0, 2)]).sort((a, b) => a[0] - b[0]).slice(0, MAX);
  return { sc: SCENES[sh?.sc] ? +sh.sc : 0, ev };
}
export function encode(sh) {
  const { sc, ev } = clean(sh); let at = 0, s = 'a' + A64[sc];
  for (const [t, x, y, k, c, z] of ev) { const d = cl(Math.round((t - at) / TICK), 0, 4095); at += d * TICK; s += A64[d >> 6] + A64[d & 63] + A64[Math.round(x * 63)] + A64[Math.round(y * 63)] + A64[k] + A64[c * 3 + z]; }
  return s;
}
export function decode(s) {
  if (typeof s !== 'string' || !/^a[\w-]([\w-]{6}){1,300}$/.test(s)) return null;
  const n = [...s.slice(1)].map((c) => A64.indexOf(c)), ev = []; let at = 0; if (!SCENES[n[0]]) return null;
  for (let i = 1; i < n.length; i += 6) { at += (n[i] * 64 + n[i + 1]) * TICK; const c = Math.floor(n[i + 5] / 3); if (!kindOk(n[i + 4]) || c >= COLORS.length || at > MAX_MS + 1e5) return null; ev.push([at, n[i + 2] / 63, n[i + 3] / 63, n[i + 4], c, n[i + 5] % 3]); }
  return { sc: n[0], ev };
}
export const lengthOf = (ev) => (ev.length ? Math.max(...ev.map((e) => e[0] + (e[3] === K.finale ? FINALE_MS : e[3] === K.fountain ? 4500 : 3500))) : 0);

// ---- 💥 the grand finale: faster and faster, bigger and bigger, then a wall of gold ----
// The seed comes from where and in which color it was set off, so nothing more has to go in the link.
export function finale(x, y, color) {
  const r = rng(Math.round(x * 63) * 4096 + Math.round(y * 63) * 64 + color + 7), ev = [], add = (t, a, b, k, c, s) => ev.push([Math.round(t), a, b, k, c, s]), P = (a) => a[Math.floor(r() * a.length)];
  const col = () => (color === RAINBOW ? Math.floor(r() * 8) : r() < .6 ? color : P([0, 8, color]));
  for (let k = 0; k < 6; k++) { add(k * 130, .08 + k * .168, .55, K.comets, col(), 0); add(k * 90 + 200, .1 + k * .16, 1, K.fountain, 0, 1); }
  let t = 1100, gap = 430;
  while (t < 9300) { const big = t / 9300; add(t, .08 + r() * .84, .1 + r() * .45, P([K.ball, K.ball, K.flower, K.flower, K.ring, K.crackle, K.twinkle, K.double, K.split, K.palm]), col(), r() < big * .7 ? 2 : 1); t += gap * (.6 + r() * .8); gap = Math.max(115, gap * .955); }
  for (const [a, b, d] of [[.5, .2, 0], [.2, .27, 160], [.8, .27, 230], [.35, .12, 480], [.65, .12, 540]]) add(9900 + d, a, b, K.crackle, 8, 2);
  for (const [a, b, d] of [[.5, .16, 0], [.24, .22, 170], [.76, .22, 240], [.08, .3, 400], [.92, .3, 460], [.5, .32, 620]]) add(11100 + d, a, b, K.willow, 0, 2);
  return ev.sort((a, b) => a[0] - b[0]);
}
// ---- 🎇 a ready-made show, a new one every time (about a minute) ----
export function readyMade(seed) {
  const r = rng(seed), ev = [], P = (a) => a[Math.floor(r() * a.length)], add = (t, x, y, k, c, s = 1) => ev.push([t, x, y, k, c, s]); let t = 300;
  const shapes = [K.heart, K.star, K.smile, K.butterfly, K.cat, K.fish, K.planet, K.jelly].sort(() => r() - .5);
  const acts = [
    () => { const c = P([1, 3, 5, 6, 7]); for (const x of [.5, .28, .72, .14, .86]) { add(t, x, .3 + Math.abs(x - .5) * .3, P([K.ball, K.flower]), c, x === .5 ? 2 : 1); t += 420; } t += 1500; },
    () => { for (let k = 0; k < 5; k++) add(t + k * 120, .15 + k * .175, 1, K.fountain, 0, 1); for (let k = 0; k < 6; k++) add(t + 700 + k * 480, k % 2 ? .75 : .25, .25 + r() * .15, K.twinkle, Math.floor(r() * 8), 1); t += 4800; },
    () => { for (const [k, x] of [[0, .5], [1, .27], [2, .73]]) { add(t, x, k ? .32 : .24, shapes[k], [7, 0, 4][k], 2); t += 1300; } t += 1100; },
    () => { const c = P([1, 5, 6]); for (let k = 0; k < 9; k++) { add(t, .1 + k * .1, .2 + .18 * Math.abs(4 - k) / 4, K.ring, k % 2 ? c : 8, 0); t += 210; } t += 1600; },
    () => { for (const x of [.3, .7, .5]) { add(t, x, .24, K.palm, 0, 2); add(t + 200, 1 - x, .4, K.crackle, 8, 1); t += 1000; } t += 1500; },
    () => { for (const [k, x] of [[3, .3], [4, .7], [5, .5]]) { add(t, x, .28, shapes[k], [2, 6, 3][k - 3], 2); t += 1400; } t += 800; },
    () => { for (const [k, x] of [[K.bees, .3], [K.swirl, .7], [K.split, .5], [K.double, .25], [K.double, .75]]) { add(t, x, .28 + r() * .1, k, Math.floor(r() * 8), 2); t += 850; } t += 1500; },
    () => { for (const x of [.5, .22, .78]) { add(t, x, .2, K.willow, 0, 2); t += 700; } t += 2600; }];
  for (const a of acts) a(); add(t, r(), r(), K.finale, RAINBOW, 2); return { sc: Math.floor(r() * SCENES.length), ev };
}

// ---- saved shows: { shows: { <id>: { n: number, s: text, t: when } or { x: when } once thrown away } } ----
export const empty = () => ({ shows: {} });
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) for (const [k, v] of Object.entries(x?.shows || {})) {
    if (!/^[a-z0-9]{4,16}$/.test(k) || !v) continue;
    if (v.x) o.shows[k] = { x: +v.x || 1 }; else if (!o.shows[k]?.x && decode(v.s)) o.shows[k] = { n: Math.floor(+v.n) || 1, s: v.s, t: +v.t || 0 };
  }
  for (const [k] of list(o).slice(MAX_SHOWS)) delete o.shows[k];
  for (const k of Object.keys(o.shows).filter((i) => o.shows[i].x).sort((p, q) => o.shows[q].x - o.shows[p].x).slice(60)) delete o.shows[k];
  return o;
}
export const list = (d) => Object.entries(d.shows).filter(([, v]) => v.s).sort((a, b) => b[1].t - a[1].t);

// ---- the pictures, as points from -1 to 1 (y down): [x, y, which color: 0 the picked one, 1 the second, or a color name] ----
const line = (f, n, c = 0) => Array.from({ length: n }, (_, i) => [...f(i / n), c]), TAU = Math.PI * 2;
const circ = (cx, cy, rx, n, c, ry = rx) => line((u) => [cx + rx * Math.cos(u * TAU), cy + ry * Math.sin(u * TAU)], n, c);
const poly = (pts, n, c = 0, shut = true) => { const P = shut ? [...pts, pts[0]] : pts, len = P.slice(1).map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])), all = len.reduce((a, b) => a + b, 0), out = []; for (let k = 0; k < n; k++) { let d = (k / (shut ? n : n - 1)) * all, i = 0; while (i < len.length - 1 && d > len[i]) d -= len[i++]; const u = Math.min(1, d / len[i]); out.push([P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u, c]); } return out; };
export const PICTURES = {
  heart: () => line((u) => { const t = u * TAU; return [Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16.5]; }, 64),
  star: () => poly(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU - Math.PI / 2, r = i % 2 ? .42 : 1; return [r * Math.cos(a), r * Math.sin(a)]; }), 70),
  smile: () => [...circ(0, 0, 1, 58, 0), ...circ(-.36, -.28, .1, 7, 1, .16), ...circ(.36, -.28, .1, 7, 1, .16), ...line((u) => { const a = Math.PI * (.13 + .74 * u); return [.6 * Math.cos(a), .02 + .6 * Math.sin(a)]; }, 21, 1)],
  cat: () => [...line((u) => { const a = -.2 + u * (Math.PI + .4); return [.86 * Math.cos(a), .12 + .74 * Math.sin(a)]; }, 38), ...poly([[-.86, -.02], [-.8, -.86], [-.34, -.52], [.34, -.52], [.8, -.86], [.86, -.02]], 40, 0, false), ...circ(-.35, .02, .09, 7, 1, .15), ...circ(.35, .02, .09, 7, 1, .15), ...circ(0, .3, .06, 5, '#ff4fb0'),
    ...poly([[-.24, .5], [-.1, .56], [0, .42], [.1, .56], [.24, .5]], 10, 1, false), ...[-1, 1].flatMap((s) => [...poly([[s * .5, .32], [s * 1.12, .2]], 6, 1, false), ...poly([[s * .5, .44], [s * 1.12, .5]], 6, 1, false)])],
  butterfly: () => [...line((u) => { const t = u * TAU, r = (Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) + Math.sin(t / 12) ** 5) / 3.1; return [Math.sin(t) * r * 1.05, -Math.cos(t) * r * .9 + .12]; }, 110), ...poly([[0, -.3], [0, .5]], 9, 1, false)],
  fish: () => [...line((u) => { const a = .42 + u * (TAU - .84); return [-.18 + .74 * Math.cos(a), .5 * Math.sin(a)]; }, 46), ...poly([[.5, -.2], [1, -.56], [.86, 0], [1, .56], [.5, .2]], 26, 1, false), ...circ(-.56, -.12, .07, 6, 1), ...line((u) => { const a = -1 + 2 * u; return [-.36 + .26 * Math.cos(a), .32 * Math.sin(a)]; }, 9, 1)],
  flag: () => ['#ff3b30', '#ff8c1a', '#ffd43b', '#38f06a', '#3d7bff', '#a855ff'].flatMap((c, i) => line((u) => { const a = Math.PI * (1 + u * 1.02), r = 1 - i * .11; return [r * Math.cos(a), .45 + r * Math.sin(a)]; }, 34 - i * 3, c)),
};
