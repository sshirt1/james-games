// node mystery-colors/test/engine.test.mjs
import assert from 'node:assert';
import { toHex, fromHex, merge, empty, paints, squareAt } from '../engine.js';
import { PICTURES, COLORS } from '../pictures.js';
for (const p of PICTURES) {
  assert.equal(p.g.length, p.n * p.n, p.name); const c = new Set(p.g);
  assert(c.size >= 4 && c.size <= 16, `${p.name} has ${c.size} colors`); for (const k of c) assert(COLORS[k], p.name + k);
  assert.deepEqual([...paints(p.g, 3)].sort(), [...c].sort());
}
assert.equal(new Set(PICTURES.map((p) => p.name)).size, PICTURES.length);
for (const n of [36, 196, 324, 576, 1024, 2304, 4096]) { const f = Array.from({ length: n }, (_, i) => i % 3 === 0 || i % 7 === 1); assert.deepEqual(fromHex(toHex(f), n), f); }
const a = { done: { 1: 1 }, part: { 2: 'f0', 3: '8' } }, b = { done: { 3: 1 }, part: { 2: '0f' } };
assert.deepEqual(merge(a, b), { done: { 1: 1, 3: 1 }, part: { 2: 'ff' } });
assert.deepEqual(merge(null, { done: { x: 1 }, part: { 1: '<b>' } }), empty());
const big = 'f'.repeat(1024); assert.equal(merge(null, { done: {}, part: { 139: big } }).part[139], big);   // a 64 × 64 picture half done fits
assert.deepEqual([...new Set(PICTURES.map((p) => p.n))].sort((a, b) => a - b), [14, 18, 24, 32, 48, 64]);
const g = 'abba', f = [false, false, false, false];
assert.equal(squareAt(g, 2, f, 'a', .5, .5, 0), 0); assert.equal(squareAt(g, 2, f, 'a', 1.2, .5, .5), 0); assert.equal(squareAt(g, 2, f, 'a', 1.5, .5, .2), -1);
console.log(`Mystery Colors: ${PICTURES.length} pictures OK`);
