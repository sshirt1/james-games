// node color-corner/test/engine.test.mjs
import assert from 'node:assert/strict';
import { pack, unpack, clean, thin, regions, flood, outline, SIZE } from '../engine.js';
const pts = [10, 20, 12, 25, -50, 850, 800, 0, 799, 1, 400, 400]; assert.deepEqual(unpack(pack(pts)), pts); assert.equal(JSON.stringify(pack(pts)).length, pack(pts).length + 2);
let x = 400, y = 400; const walk = []; for (let i = 0; i < 4000; i++) { x = Math.max(-50, Math.min(850, x + Math.round(Math.sin(i * 1.7) * 60))); y = Math.max(-50, Math.min(850, y + Math.round(Math.cos(i * 2.3) * 60))); walk.push(x, y); } assert.deepEqual(unpack(pack(walk)), walk);
for (const bad of ['', 'x', '~', '~((', null, 5, '~((((~', pack([10, 10]) + '"<', pack([850, 850]) + '||']) assert.equal(unpack(bad), null, String(bad));
const ok = clean({ p: 'cat', o: [['s', 1, 14, 0, 1, pack([1, 2])], ['f', 1, 5, 5], ['a', 2, [pack(pts)]], ['e', 40, 0, pack([1, 2])], ['s', 999, 14, 0, 1, pack([1, 2])], ['f', 1, 5.5, 5], ['f', 1, 900, 5], ['s', 1, 1e9, 0, 0, pack([1, 2])], ['z'], null, ['a', 2, ['<b>']], ['s', 1, 14, 9, 0, pack([1, 2])]], evil: 1 }, (k) => k === 'cat', (n) => n < 90);
assert.equal(ok.o.length, 4); assert.deepEqual(Object.keys(ok), ['p', 'o']); for (const bad of [null, {}, { p: 'dog', o: [] }, { p: 'cat', o: {} }]) assert.equal(clean(bad, (k) => k === 'cat', () => true), null);
assert.deepEqual(thin([0, 0, 5, 0, 10, 0, 10, 10]), [0, 0, 10, 0, 10, 10]);
// a box with a smaller box inside: three places; filling the ring keeps the middle empty
const n = 60, w = new Uint8Array(n * n), box = (a, b) => { for (let i = a; i <= b; i++) for (const [p, q] of [[i, a], [i, b], [a, i], [b, i]]) w[q * n + p] = 1; }; box(5, 54); box(20, 40);
assert.equal(regions(w, n).count, 3); const m = flood(w, n, 10, 10); assert.equal(m[30 * n + 30], 0); assert.equal(m[0], 0); assert.equal(flood(w, n, 5, 5), null);
const loops = outline(m, n).map(unpackless); assert.equal(loops.length, 2); function unpackless(l) { return [Math.min(...l), Math.max(...l)]; } assert(loops[0][0] < 100 && loops[0][1] > 700); assert(loops[1][0] > 250 && loops[1][1] < SIZE - 230); assert.equal(outline(m, n, 30, 1e6).length, 1);
console.log('ok: Color Corner engine');
