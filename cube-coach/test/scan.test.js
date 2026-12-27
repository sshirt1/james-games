// node cube-coach/test/scan.test.js   Photos read one side at a time, asking about squares it isn't sure of.
// Harsh on purpose: the camera changes its colors and brightness for every picture, some squares shine, and the white middle has a logo.
import assert from 'node:assert'; import * as E from '../engine.js'; import { readCube } from '../quick.js';
import { measure, readSide, repair, suspects, toCube, VIEW, ORDER } from '../scan.js';
let seed = 5; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), r = (a, b) => a + (b - a) * rnd();
const USUAL = { U: 'white', F: 'green', R: 'red', B: 'blue', L: 'orange', D: 'yellow' }, PAINT = { U: '#fbfbff', F: '#12b24a', R: '#d8142f', B: '#1f62e6', L: '#ff8a1f', D: '#ffd60a' };
const STICK = { U: [225, 228, 226], D: [222, 205, 45], F: [25, 150, 78], B: [28, 80, 184], R: [182, 34, 44], L: [235, 104, 42] };
const S = 180, clamp = (v) => Math.max(0, Math.min(255, v));
function photo(cols, stick, lamp, o = {}) {
  const wb = [r(0.93, 1.07), 1, r(0.92, 1.08)], lit = o.lit || r(0.6, 1.08), gx = r(-0.15, 0.15), data = new Uint8ClampedArray(S * S * 4), q = 40, b = 30 + (o.off || 0);
  const shine = cols.map(() => (rnd() < 0.15 ? r(0.05, 0.25) : 0.02));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = x - b, Y = y - b, c = Math.floor(X / q), w = Math.floor(Y / q), inn = c >= 0 && c < 3 && w >= 0 && w < 3 && X % q > 2 && X % q < 38 && Y % q > 2 && Y % q < 38, k = w * 3 + c;
    let v = inn ? stick[cols[k]] : c >= 0 && c < 3 && w >= 0 && w < 3 ? [20, 20, 22] : [120, 105, 90]; if (inn && k === 4 && cols[4] === 'U' && Math.abs(X % q - 20) + Math.abs(Y % q - 20) < 8) v = [40, 60, 160];
    const sh = inn ? shine[k] : 0; for (let n = 0; n < 3; n++) data[(y * S + x) * 4 + n] = clamp((v[n] * (1 - sh) + 255 * sh) * lit * (1 + gx * (c - 1)) * lamp[n] * wb[n] + r(-8, 8)); }
  return measure({ data, width: S, height: S }, [30, 30, 120]);
}
const M = +process.argv[2] || 300; let asked = 0, wrong = 0, clean = 0, saved = 0, tips = 0, stuck = 0, others = 0; const by = {};
for (let g = 0; g < M; g++) {
  const real = E.turnAll(E.SOLVED, E.scramble(rnd)), lamp = [r(1, 1.15), 1, r(0.72, 1)], stick = Object.fromEntries(Object.entries(STICK).map(([k, v]) => [k, v.map((x) => clamp(x + r(-14, 14)))])), shots = {}, sides = {}; let bad = 0;
  for (const f of ORDER) { const truth = VIEW[f].map((p) => real[p]), m = photo(truth, stick, lamp), a = readSide(f, m, USUAL, shots, sides); if (m.tip) tips++; if (a.other) others++;
    asked += a.ask.length; for (const i of a.ask) a.got[i] = truth[i]; a.got.forEach((c, i) => { if (c !== truth[i]) { bad++; wrong++; by[truth[i] + '>' + c] = (by[truth[i] + '>' + c] || 0) + 1; } }); shots[f] = m.px; sides[f] = a.got; }   // the pretend person answers what it asks, and misses its mistakes
  if (!bad) { clean++; continue; } const fix = readCube(toCube(sides)).bad ? repair(sides, shots, PAINT) : { sides }; if (fix && toCube(fix.sides).every((c, i) => c === real[i])) saved++; else if (!fix) { stuck++; suspects(sides, shots, PAINT); } else console.log('wrong fix'); 
}
console.log(`asks about ${(asked / M).toFixed(1)} of 48 squares; wrong without asking ${(wrong / M).toFixed(2)} a cube`, by, `\ncubes: ${clean} right, ${saved} put right by itself, ${stuck} sent to Fix the colors, of ${M}; false tips ${tips}, wrong-side warnings ${others}`);
assert(asked / M < 8); assert((clean + saved) / M > 0.95); assert.equal(others, 0); assert(tips < M * 0.1);
// pictures that should get a tip, and the wrong side
const plain = VIEW.F.map((p) => E.SOLVED[p]), mixd = ['F', 'R', 'U', 'D', 'F', 'B', 'L', 'U', 'R'], L1 = [1, 1, 1]; assert.equal(photo(mixd, STICK, L1, { lit: 0.14 }).tip, 'dark'); assert.equal(photo(mixd, STICK, L1, { lit: 0.9, off: 16 }).tip, 'line');
assert.equal(readSide('F', photo(VIEW.B.map((p) => E.SOLVED[p]), STICK, L1, { lit: 0.9 }), USUAL).other, 'B');
// one side turned, or red and orange mixed up on one square: it works out which
let t1 = 0, t2 = 0; for (let g = 0; g < 100; g++) { const c = E.turnAll(E.SOLVED, E.scramble(rnd)), s = Object.fromEntries(ORDER.map((f) => [f, VIEW[f].map((p) => c[p])])), eq = (x) => x && toCube(x.sides).every((v, i) => v === c[i]);
  const f = ORDER[g % 6]; if (eq(repair({ ...s, [f]: [6, 3, 0, 7, 4, 1, 8, 5, 2].map((i) => s[f][i]) }, null, PAINT))) t1++;
  const all = ORDER.flatMap((k) => s[k].map((v, i) => [k, i, v])).filter(([, i, v]) => i !== 4 && (v === 'R' || v === 'L')), [k, i, v] = all[g % all.length]; if (eq(repair({ ...s, [k]: s[k].map((x, n) => (n === i ? (v === 'R' ? 'L' : 'R') : x)) }, null, PAINT))) t2++; }
console.log(`turned picture put right ${t1} of 100, one red/orange mix-up ${t2} of 100`); assert(t1 > 90); assert(t2 > 80); 
// James's real cube, photographed on a bed at night with each side in the shade (just the colors measured from the six pictures, one taken upside down)
const REAL = { F: '87/40/9 63/18/11 18/27/49 17/27/50 16/48/25 100/98/100 87/39/12 58/17/12 21/49/34', R: '98/83/5 96/40/11 103/90/10 13/21/47 71/9/9 75/18/15 114/107/107 106/44/7 113/98/15', B: '67/16/18 94/41/18 17/25/51 24/50/28 11/19/47 101/86/2 78/21/21 103/44/6 28/54/32', L: '99/93/95 17/47/25 101/96/97 14/23/51 102/40/0 76/17/18 107/94/10 23/52/30 112/105/105', U: '88/35/12 95/81/0 22/47/26 15/23/49 84/79/76 107/92/0 27/56/35 114/107/105 79/23/21', D: '14/20/45 99/92/94 65/17/19 101/95/96 102/87/0 18/48/26 102/47/16 106/93/0 19/29/53' };
const TRUE = { F: 'LRBBFULRF', R: 'DLDBRRULD', B: 'RLBFBDRLF', L: 'UFUBLRDFU', U: 'LDFBUDFUR', D: 'BURUDFLDB' }, rs = {}, rt = {}; let q = 0;
for (const f of ORDER) { const px = REAL[f].split(' ').map((v) => v.split('/').map(Number)), a = readSide(f, { px, mix: Array(9).fill(0) }, USUAL, rs, rt); TRUE[f].split('').forEach((c, i) => { if (a.ask.includes(i)) q++; else assert.equal(a.got[i], c, f + i); }); assert.equal(a.other, null); rs[f] = px; rt[f] = [...TRUE[f]]; }
const up = repair(rt, rs, PAINT); assert.equal(up.why, 'turned'); assert.equal(up.sides.U.join(''), 'RUFDUBFDL'); console.log(`the real cube reads right, asking about ${q} squares`); assert(q < 5); console.log('ok');
