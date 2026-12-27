// node cube-coach/test/quick.test.js   The quickest way, and reading colors in all sorts of light.
import assert from 'node:assert'; import * as E from '../engine.js'; import { quickest, readCube } from '../quick.js'; import { guess, toCube, fromCube, VIEW, ORDER } from '../scan.js';
let seed = 9; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647), N = +process.argv[2] || 60;
assert.equal(new Set(ORDER.flatMap((f) => VIEW[f])).size, 54); let t0 = Date.now(); quickest(E.SOLVED); console.log('tables', Date.now() - t0, 'ms');
let turns = 0, spins = 0, most = 0, slow = 0;
for (let i = 0; i < N; i++) { const c = E.turnAll(E.SOLVED, E.scramble(rnd)); assert.deepEqual(toCube(fromCube(c)), c); const t = Date.now(), w = quickest(c); slow = Math.max(slow, Date.now() - t); const end = E.turnAll(c, w); assert(E.PLACES.every((q, k) => end[k] === E.middle(end, q.f)), 'solved'); assert(!w.some((m) => m[0] === 'B')); const s = w.filter((m) => m[0] === 'y').length; turns += w.length - s; spins += s; most = Math.max(most, w.length - s); }
console.log('turns', (turns / N).toFixed(1), 'most', most, 'whole-cube spins', (spins / N).toFixed(1), 'slowest', slow, 'ms');
const tw = E.SOLVED.slice(); [tw[E.at(1, 1, 1, 'U')], tw[E.at(1, 1, 1, 'R')], tw[E.at(1, 1, 1, 'F')]] = ['F', 'U', 'R']; assert(readCube(tw).bad); const n2 = E.SOLVED.slice(); n2[0] = 'F'; assert.equal(readCube(n2).bad, 'count');
// pretend photos: warm or cool lamp, each side lit differently, a gradient across it, and noise
const P = { U: '#e9ebe8', D: '#e8d02a', F: '#13904a', B: '#1c4fb8', R: '#b3202c', L: '#e8641c' }, G = { U: '#fbfbff', F: '#12b24a', R: '#d8142f', B: '#1f62e6', L: '#ff8a1f', D: '#ffd60a' };
let right = 0; const M = 400; for (let i = 0; i < M; i++) { const c = E.turnAll(E.SOLVED, E.scramble(rnd)), warm = [1 + rnd() * 0.18, 1, 1 - rnd() * 0.3], seen = {}; for (const f of ORDER) { const lit = 0.55 + rnd() * 0.5, gx = (rnd() - 0.5) * 0.3; seen[f] = VIEW[f].map((p, k) => { const n = parseInt(P[c[p]].slice(1), 16), l = lit * (1 + gx * ((k % 3) - 1)); return [n >> 16, (n >> 8) & 255, n & 255].map((v, j) => Math.max(0, Math.min(255, (v * 0.94 + 9) * l * warm[j] + (rnd() - 0.5) * 14))); }); } if (toCube(guess(seen, G)).every((x, k) => x === c[k])) right++; }
console.log(`colors: ${right} of ${M} pretend cubes read perfectly`); assert(right / M > 0.9); console.log('ok');
