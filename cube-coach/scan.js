// 📷 Reading a side of the cube from a camera picture. Everything happens on the device; no picture is kept or sent.
import { at } from './engine.js';
import { readCube } from './quick.js';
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
const mid = (a) => [0, 1, 2].map((n) => a.map((c) => c[n]).sort((x, y) => x - y)[a.length >> 1]);
// The color in the middle of each of the nine squares, and how good the picture is. `box` = [x, y, size] of the side in it.
// mix: how much of each square isn't its main color (a line, a finger, a logo or a shiny spot runs through it).
// tip: 'dark', 'shiny' or 'line' (the squares don't line up) when the picture won't read well.
export function measure(img, box, [dx, dy, w, h, lean] = [0, 0, 1, 1, 1], N = 13) {
  const px = [], mix = [], at = [], [bx, by, size] = box; let shiny = 0;
  // where a point of the side (0 to 1 each way) is in the picture; lean: how much narrower the bottom looks than the top
  const spot = (u, v) => { const wide = w * (1 + (lean - 1) * (v - 0.5)); return [bx + size * (0.5 + dx + (u - 0.5) * wide), by + size * (0.5 + dy + (v - 0.5) * h)]; };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const a = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const [X, Y] = spot((c + 0.24 + 0.52 * i / (N - 1)) / 3, (r + 0.24 + 0.52 * j / (N - 1)) / 3), x = Math.max(0, Math.min(img.width - 1, Math.round(X))), y = Math.max(0, Math.min(img.height - 1, Math.round(Y))), k = (y * img.width + x) * 4; a.push([img.data[k], img.data[k + 1], img.data[k + 2]]); }
    const blown = a.filter((v) => Math.min(...v) > 238), rest = blown.length && blown.length < a.length * 0.75 ? a.filter((v) => Math.min(...v) <= 238) : a, m = mid(rest);   // read around a shiny spot
    const M = lab(m); if (blown.length > a.length * 0.12 && blown.length < a.length * 0.9 && Math.min(...m) < 190) shiny++;
    px.push(m); at.push(spot((c + 0.5) / 3, (r + 0.5) / 3)); mix.push(a.filter((v) => { const L = lab(v); return Math.hypot((L[0] - M[0]) * 0.6, L[1] - M[1], L[2] - M[2]) > 14; }).length / a.length);
  }
  const light = px.map((v) => Math.max(...v)).sort((a, b) => a - b)[4], off = mix.filter((m, i) => i !== 4 && m > 0.3).length;
  return { px, mix, at, light, tip: light < 45 ? 'dark' : shiny >= 2 ? 'shiny' : off >= 3 ? 'line' : null };
}
// Nobody lines the cube up perfectly. Nudge the nine squares around until each one sits on a single color.
export function find(img, box) {
  const start = [0, 0, 1, 1, 1], room = [0.16, 0.16, 0.2, 0.2, 0.3], cost = (g) => { const m = measure(img, box, g, 6); return m.mix.reduce((a, v, i) => a + (i === 4 ? Math.max(0, v - 0.4) : v), 0) + 0.7 * g.reduce((a, v, i) => a + ((v - start[i]) / room[i]) ** 2, 0) / 5; };
  let best = start, low = cost(best); if (low < 0.12) return measure(img, box, best);
  for (const x of [-0.1, 0, 0.1]) for (const y of [-0.1, 0, 0.1]) for (const z of [0.86, 1, 1.12]) { const g = [x, y, z, z, 1], c = cost(g); if (c < low) { low = c; best = g; } }
  for (let step = 0.05; step > 0.01; step /= 2) for (let go = true, n = 0; go && n < 8; n++) { go = false; for (let i = 0; i < 5; i++) for (const s of [-step, step]) { const g = best.slice(); g[i] += s * (i === 4 ? 2 : 1); if (Math.abs(g[i] - start[i]) > room[i]) continue; const c = cost(g); if (c < low - 1e-6) { low = c; best = g; go = true; } } }
  return measure(img, box, best);
}
// What a camera usually makes of each color (screens show purer ones)
const CAM = { white: [222, 224, 222], yellow: [214, 200, 50], green: [30, 150, 80], blue: [30, 85, 180], red: [180, 38, 45], orange: [235, 110, 48], pink: [235, 125, 180], purple: [120, 70, 190], black: [45, 45, 52], silver: [165, 170, 178] };
const even = (c) => { const m = Math.max(...c, 1), k = (200 / m) ** 0.75; return lab(c.map((v) => v * k)); };
// Read one side right after its picture. shots and sides: the pictures so far and the colors people said yes to, so every
// answer teaches it what the colors look like on this cube in this light. Returns the colors and which squares to ask about.
export function readSide(f, m, scheme, shots = {}, sides = {}) {
  const got = Array(9).fill(f), ask = [], known = {}, V = m.px.map(even);
  for (const g in sides) if (g !== f && shots[g]) sides[g].forEach((c, i) => { if (!(i === 4 && g === 'U')) (known[c] ||= []).push(even(shots[g][i])); });
  if (m.mix[4] < 0.3) (known[f] ||= []).push(...Array(Math.max(1, Math.ceil(known[f].length / 2))).fill(V[4]));   // its own middle is in the very same light
  const keys = Object.keys(scheme), top = (v) => Math.max(...v);
  // A side in the shade is far darker than usual (orange looks brown, red nearly black), so darken what we expect to match:
  // go by squares we already know, or by the brightest one here
  const dim = [m.mix[4] < 0.3 && top(m.px[4]) / top(CAM[scheme[f]])]; for (const g in sides) if (g !== f && shots[g]) sides[g].forEach((c, i) => { if (i !== 4) dim.push(top(shots[g][i]) / top(CAM[scheme[c]])); });
  const lit = dim.filter(Boolean).sort((a, b) => a - b), by = lit.length ? lit[lit.length >> 1] : top(m.px.map(top)) / 222;
  const model = keys.map((k) => (known[k] ? mid(known[k]) : even(CAM[scheme[k]].map((v) => v * by))));
  const near = (v) => { const d = keys.map((k, i) => [far(v, model[i]), k]).sort((a, b) => a[0] - b[0]), new_ = !known[d[0][1]] || !known[d[1][1]]; return { k: d[0][1], d: d[0][0], sure: d[0][0] < (new_ ? 30 : 34) && d[0][0] / d[1][0] < (new_ ? 0.42 : 0.55) }; };
  V.forEach((v, i) => { if (i === 4) return; const n = near(v); got[i] = n.k; if (!n.sure || m.mix[i] > 0.42) ask.push(i); });
  // is it even the side we asked for? Only say so when it's plain (never for two colors that look alike)
  const bright = top(m.px[4]), c = keys.map((k) => { const t = CAM[scheme[k]]; return [far(V[4], even(t.map((v) => v * bright / top(t)))), k]; }).sort((a, b) => a[0] - b[0]), other = c[0][1] !== f && m.mix[4] < 0.3 && c[0][0] < 28 && c.find((x) => x[1] === f)[0] > 60 ? c[0][1] : null;
  return { got, ask, other };
}
const same = (a, b) => a.every((c, i) => c === b[i]), turned = (a, n) => { for (; n > 0; n--) a = [6, 3, 0, 7, 4, 1, 8, 5, 2].map((i) => a[i]); return a; };
// The six sides can't be a real cube: find the one mix-up that explains it. Returns { sides, why: 'turned' | 'colors', shots (turned the same way) } or null.
export function repair(sides, shots, paints) {
  const ok = (s) => !readCube(toCube(s)).bad, one = (list) => { const l = list.filter((s, i) => list.findIndex((t) => ORDER.every((f) => same(s[f], t[f]))) === i); return l.length === 1 ? l[0] : null; };
  const all = ORDER.every((f) => shots?.[f]) ? guess(shots, paints, sides) : null; if (all && ok(all)) return { sides: all, why: 'colors' };
  for (const s of all ? [sides, all] : [sides]) {   // a picture taken with the cube turned (up to two of them)
    const found = [], two = []; ORDER.forEach((f, i) => { for (let n = 1; n < 4; n++) { const t = { ...s, [f]: turned(s[f], n) }; if (ok(t)) found.push(t); for (const g of ORDER.slice(i + 1)) for (let k = 1; k < 4; k++) { const u = { ...t, [g]: turned(s[g], k) }; if (ok(u)) two.push(u); } } });
    const t = one(found) || (!found.length && one(two)); if (t) return { sides: t, why: 'turned', shots: shots && Object.fromEntries(ORDER.map((f) => [f, [0, 1, 2, 3].map((n) => [turned(s[f], n), n]).filter(([q]) => same(q, t[f])).map(([, n]) => shots[f] && turned(shots[f], n))[0]])) };
  }
  const col = toCube(sides), n = {}, put = []; for (const c of col) n[c] = (n[c] || 0) + 1;
  const mids = new Set(ORDER.map((f) => VIEW[f][4])), more = ORDER.filter((f) => (n[f] || 0) > 9), less = ORDER.filter((f) => (n[f] || 0) < 9), add = (ch) => { const c = col.slice(); for (const [i, v] of ch) c[i] = v; if (!readCube(c).bad) put.push(fromCube(c)); };
  if (more.length === 1 && less.length === 1 && n[more[0]] === 10) col.forEach((c, i) => { if (c === more[0] && !mids.has(i)) add([[i, less[0]]]); });
  else if (!more.length) for (let i = 0; i < 54; i++) for (let j = i + 1; j < 54; j++) if (col[i] !== col[j] && !mids.has(i) && !mids.has(j)) add([[i, col[j]], [j, col[i]]]);
  const p = one(put); return p ? { sides: p, why: 'colors' } : null;
}
// Which squares to look at again, as 'F0' and so on
export function suspects(sides, shots, paints) {
  const out = new Set(), at = new Set(readCube(toCube(sides)).at || []), all = ORDER.every((f) => shots?.[f]) ? guess(shots, paints, sides) : null;
  for (const f of ORDER) VIEW[f].forEach((p, i) => { if (i !== 4 && (at.has(p) || (all && all[f][i] !== sides[f][i]))) out.add(f + i); }); return out.size > 14 ? new Set() : out;
}
// seen: { F: [9 rgb], … } for the sides pictured so far. Middles tell what each color looks like in this light.
// `sides` (if given) are the colors people said yes to: they show the lamp and the colors better than six middles can.
export function guess(seen, paints, sides) {
  const said = sides && Object.keys(sides).length === 6 ? (k, from) => { const a = []; for (const f in from) from[f].forEach((c, i) => { if (sides[f][i] === k && !(f === 'U' && i === 4)) a.push(c); }); return a.length > 2 ? mid(a) : null; } : () => null;
  // white squares show the color of the lamp: take that out first (the white middle often has a logo on it, so it's the last choice)
  if (seen.U) { const w = said('U', seen) || seen.U[4], m = Math.max(...w, 1), k = w.map((v) => Math.min(1.7, m / Math.max(v, 1))); seen = Object.fromEntries(Object.entries(seen).map(([f, a]) => [f, a.map((c) => c.map((v, n) => v * k[n]))])); }
  // even out the brightness (a side in the shade is the same colors, only darker), but keep a hint of it
  seen = Object.fromEntries(Object.entries(seen).map(([f, a]) => [f, a.map((c) => { const m = Math.max(...c, 1), k = (200 / m) ** 0.75; return c.map((v) => v * k); })]));
  const model = {}; for (const f in paints) { const n = parseInt(paints[f].slice(1), 16), p = lab([n >> 16, (n >> 8) & 255, n & 255]); model[f] = said(f, seen) ? lab(said(f, seen)) : seen[f] ? lab(seen[f][4]) : p; }
  const all = []; for (const f in seen) seen[f].forEach((rgb, i) => { if (i !== 4) all.push({ f, i, v: lab(rgb) }); }); const keys = Object.keys(model), out = {}; for (const f in seen) { out[f] = Array(9).fill(null); out[f][4] = f; }
  const done = Object.keys(seen).length === 6;
  for (let round = 0; round < 4; round++) {
    for (const s of all) s.d = keys.map((k) => far(s.v, model[k]));
    if (done) { // every color is there 8 more times: share them out so the total distance is smallest
      const left = keys.map(() => 8); for (const s of [...all].sort((a, b) => { const g = (x) => { const t = [...x.d].sort((m, n) => m - n); return t[1] - t[0]; }; return g(b) - g(a); })) { let b = -1; s.d.forEach((d, k) => { if (left[k] && (b < 0 || d < s.d[b])) b = k; }); s.k = b; left[b]--; }
      for (let again = true, n = 0; again && n < 30; n++) { again = false; for (const a of all) for (const b of all) if (a.k !== b.k && a.d[b.k] + b.d[a.k] < a.d[a.k] + b.d[b.k] - 1e-6) { [a.k, b.k] = [b.k, a.k]; again = true; } }
    } else for (const s of all) s.k = s.d.indexOf(Math.min(...s.d));
    keys.forEach((k, j) => { const m = all.filter((s) => s.k === j).map((s) => s.v); if (seen[k] && !(k === 'U' && sides)) m.push(lab(seen[k][4]), lab(seen[k][4])); if (m.length > 2) model[k] = [0, 1, 2].map((n) => m.reduce((a, v) => a + v[n], 0) / m.length); });
  }
  for (const s of all) out[s.f][s.i] = keys[s.k]; return out;
}
export function toCube(sides) { const col = Array(54).fill(null); for (const f in sides) VIEW[f].forEach((p, i) => { col[p] = sides[f][i]; }); return col; }
export const fromCube = (col) => Object.fromEntries(ORDER.map((f) => [f, VIEW[f].map((p) => col[p])]));
