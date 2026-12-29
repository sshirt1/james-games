// node calc-quest/test/engine.test.mjs   (also solves every level)
import assert from 'node:assert/strict';
import * as E from '../engine.js';
const P = (v, k, up) => E.press(v, k, up);
assert.equal(P(12, ['d', 5]), 125); assert.equal(P(0, ['d', 5]), 5); assert.equal(P(-3, ['d', 5]), -35); assert.equal(P(12, ['d', 34]), 1234); assert.equal(P(7, ['/', 2]), null); assert.equal(P(-8, ['/', 2]), -4); assert.equal(P(999999, ['+', 1]), null); assert.equal(P(123456, ['d', 1]), null);
assert.equal(P(123, ['<']), 12); assert.equal(P(5, ['<']), 0); assert.equal(P(0, ['<']), null); assert.equal(P(-12, ['<']), -1); assert.equal(P(-1, ['<']), 0); assert.ok(!Object.is(P(-1, ['<']), -0)); assert.equal(P(1010, ['s', 10, 3]), 33); assert.equal(P(55, ['s', 10, 3]), null); assert.equal(P(120, ['r']), 21); assert.equal(P(121, ['r']), null);
assert.equal(P(5, ['n']), -5); assert.equal(P(0, ['n']), null); assert.equal(P(-123, ['a']), -6); assert.equal(P(123, ['l']), 231); assert.equal(P(123, ['e']), 312); assert.equal(P(12, ['m']), 1221); assert.equal(P(1234, ['m']), null); assert.equal(P(312, ['o']), 123); assert.equal(P(1551, ['p', 5]), 11); assert.equal(P(55, ['p', 5]), 0); assert.equal(P(4, ['x', 2], 1), 12);
assert.deepEqual(E.after({ v: 4, up: 0 }, ['b', 2]), { v: 4, up: 2 }); assert.deepEqual(E.after({ v: 4, up: 2 }, ['+', 1]), { v: 7, up: 2 });
assert.equal(E.COUNT, E.GROUPS.length * E.SIZE); const seen = new Set(); let most = 0;
for (let n = 1; n <= E.COUNT; n++) {
  const p = E.level(n), id = JSON.stringify(p), s = E.solve(p); assert.ok(E.okPuzzle(p), `level ${n}`); assert.ok(!seen.has(id), `level ${n} twice`); seen.add(id); assert.ok(s, `level ${n} can't be solved`); assert.equal(s.length, p[2], `level ${n} is quicker than it says`); assert.ok(E.solves(p, s)); most = Math.max(most, p[3].length);
  assert.equal(new Set(p[3].map(String)).size, p[3].length); assert.ok(p[3].every((k) => k.every((x) => x !== null)));
}
for (const d of ['easy', 'medium', 'hard', 'mix']) { const t = Date.now(), L = E.makeSet(d, 40, E.rng(9)); console.log(d, Math.round((Date.now() - t) / 40), 'ms each'); for (const p of L) { assert.equal(E.solve(p).length, p[2]); assert.ok(E.okPuzzle(p)); } }
const full = E.empty(); for (let n = 1; n <= E.COUNT; n++) full.done[n] = { s: 3, t: 86399, u: 1.7e12 }; assert.ok(JSON.stringify(full).length < 30000); assert.deepEqual(E.merge(full, E.empty()).done, full.done);
assert.deepEqual(E.merge({ done: { 1: { s: 2, t: 9, u: 1 } }, saw: 'd+' }, { done: { 1: { s: 3, t: 20, u: 5 }, 9999: { s: 3 } }, hl: 7, saw: '+zx' }), { ...E.empty(), done: { 1: { s: 3, t: 9, u: 5 } }, hl: 7, saw: 'd+x' });
// ✅ (3) or 💡 (1): the first solve settles it, and leaving a level doesn't undo a hint
{ const d = E.empty(); assert.equal(E.mark(d, 1, 0), 3); assert.equal(E.mark(d, 1, 1), 1); d.hl = 1; assert.equal(E.mark(d, 1, 0), 1); assert.equal(E.mark(d, 2, 0), 3); d.done[1] = { s: 1 }; assert.equal(E.mark(d, 1, 0), 1); d.done[2] = { s: 3 }; assert.equal(E.mark(d, 2, 2), 3); }
console.log('OK', E.COUNT, 'levels, up to', most, 'keys');
