// 📷 Reading a side of the cube from a camera picture. Everything happens on the device; no picture is kept or sent.
import { at } from './engine.js';
// The nine squares of each side as the camera sees them, left to right and top to bottom. White stays on top for the four
// sides; for the white side green is at the bottom, for the yellow side green is at the top.
const R3 = [-1, 0, 1];
export const VIEW = {
  F: [1, 0, -1].flatMap((y) => R3.map((x) => at(x, y, 1, 'F'))), R: [1, 0, -1].flatMap((y) => R3.map((z) => at(1, y, -z, 'R'))), B: [1, 0, -1].flatMap((y) => R3.map((x) => at(-x, y, -1, 'B'))), L: [1, 0, -1].flatMap((y) => R3.map((z) => at(-1, y, z, 'L'))),
  U: R3.flatMap((z) => R3.map((x) => at(x, 1, z, 'U'))), D: R3.flatMap((z) => R3.map((x) => at(x, -1, -z, 'D'))),
};
export const ORDER = ['F', 'R', 'B', 'L', 'U', 'D'];
export function lab([r, g, b]) {
  const l = (v) => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }, R = l(r), G = l(g), B = l(b), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
// Color matters most, brightness a little (light falls differently on every side)
const far = (a, b) => Math.hypot((a[0] - b[0]) * 0.35, a[1] - b[1], a[2] - b[2]);
// Average color of the middle of each of the nine squares. `box` = [x, y, size] of the side in the picture.
export function sample(img, [bx, by, size]) {
  const out = [], q = size / 3; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const px = [[], [], []]; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const x = Math.round(bx + q * (c + 0.3 + 0.4 * i / 8)), y = Math.round(by + q * (r + 0.3 + 0.4 * j / 8)), k = (y * img.width + x) * 4; for (let n = 0; n < 3; n++) px[n].push(img.data[k + n]); } out.push(px.map((a) => a.sort((m, n) => m - n)[40])); } return out;
}
// seen: { F: [9 rgb], … } for the sides pictured so far. Middles tell what each color looks like in this light.
export function guess(seen, paints) {
  // the white middle shows the color of the lamp: take that out first
  if (seen.U) { const w = seen.U[4], m = Math.max(...w, 1), k = w.map((v) => Math.min(1.7, m / Math.max(v, 1))); seen = Object.fromEntries(Object.entries(seen).map(([f, a]) => [f, a.map((c) => c.map((v, n) => v * k[n]))])); }
  // even out the brightness (a side in the shade is the same colors, only darker), but keep a hint of it
  seen = Object.fromEntries(Object.entries(seen).map(([f, a]) => [f, a.map((c) => { const m = Math.max(...c, 1), k = (200 / m) ** 0.75; return c.map((v) => v * k); })]));
  const model = {}; for (const f in paints) { const n = parseInt(paints[f].slice(1), 16), p = lab([n >> 16, (n >> 8) & 255, n & 255]); model[f] = seen[f] ? lab(seen[f][4]) : p; }
  const all = []; for (const f in seen) seen[f].forEach((rgb, i) => { if (i !== 4) all.push({ f, i, v: lab(rgb) }); }); const keys = Object.keys(model), out = {}; for (const f in seen) { out[f] = Array(9).fill(null); out[f][4] = f; }
  const done = Object.keys(seen).length === 6;
  for (let round = 0; round < 4; round++) {
    for (const s of all) s.d = keys.map((k) => far(s.v, model[k]));
    if (done) { // every color is there 8 more times: share them out so the total distance is smallest
      const left = keys.map(() => 8); for (const s of [...all].sort((a, b) => { const g = (x) => { const t = [...x.d].sort((m, n) => m - n); return t[1] - t[0]; }; return g(b) - g(a); })) { let b = -1; s.d.forEach((d, k) => { if (left[k] && (b < 0 || d < s.d[b])) b = k; }); s.k = b; left[b]--; }
      for (let again = true, n = 0; again && n < 30; n++) { again = false; for (const a of all) for (const b of all) if (a.k !== b.k && a.d[b.k] + b.d[a.k] < a.d[a.k] + b.d[b.k] - 1e-6) { [a.k, b.k] = [b.k, a.k]; again = true; } }
    } else for (const s of all) s.k = s.d.indexOf(Math.min(...s.d));
    keys.forEach((k, j) => { const m = all.filter((s) => s.k === j).map((s) => s.v); if (seen[k]) m.push(lab(seen[k][4]), lab(seen[k][4])); if (m.length > 2) model[k] = [0, 1, 2].map((n) => m.reduce((a, v) => a + v[n], 0) / m.length); });
  }
  for (const s of all) out[s.f][s.i] = keys[s.k]; return out;
}
export function toCube(sides) { const col = Array(54).fill(null); for (const f in sides) VIEW[f].forEach((p, i) => { col[p] = sides[f][i]; }); return col; }
export const fromCube = (col) => Object.fromEntries(ORDER.map((f) => [f, VIEW[f].map((p) => col[p])]));
