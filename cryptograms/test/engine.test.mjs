// node cryptograms/test/engine.test.mjs
import assert from 'node:assert/strict';
import { LEVELS } from '../levels.js';
import * as E from '../engine.js';
assert.ok(LEVELS.length >= 500); assert.equal(new Set(LEVELS.map((l) => l[0])).size, LEVELS.length, 'a quote is there twice');
LEVELS.forEach(([q, by, from, given], i) => {
  const n = i + 1, key = E.cipher(n), p = E.level(n);
  assert.ok(q && by && from, `level ${n} is missing something`);
  assert.equal(new Set(Object.values(key)).size, 26); for (const [a, c] of Object.entries(key)) assert.notEqual(a, c);
  assert.deepEqual(key, E.cipher(n), 'the code must never change');
  assert.match(q, /^[A-Za-z .,;:!?’-]+$/, `level ${n} has a letter or sign the keyboard can't type`);
  assert.ok(Math.max(...p.words.map((w) => w.length)) <= 15, `level ${n} has a word too long for a phone`);
  for (const a of given) assert.ok(q.toUpperCase().includes(a));
  assert.ok(!E.solved(p, p.given), `level ${n} starts solved`);
  const g = { ...p.given }; for (const c of Object.keys(p.answer)) g[c] = p.answer[c];
  assert.ok(E.solved(p, g) && E.full(p, g) && !E.wrong(p, g).length);
  const [x, y] = Object.keys(g); [g[x], g[y]] = [g[y], g[x]]; assert.ok(!E.solved(p, g)); assert.equal(E.wrong(p, g).length, 2);
  assert.equal(p.words.flat().map((t) => t.a || t.p).join(''), q.toUpperCase().replace(/ /g, ''));
});
assert.deepEqual([0, 1, 3, 4].map(E.stars), [3, 2, 2, 1]);
assert.deepEqual([...E.opened({})].slice(0, 5), [1, 2, 3, 51, 52]); assert.equal(E.opened({}).size, 30); assert.ok(E.opened({ 2: {} }).has(4) && !E.opened({ 2: {} }).has(5));
assert.equal(E.GROUPS.length, Math.ceil(E.COUNT / E.SIZE)); assert.equal(E.lastDone({ 3: { u: 5 }, 60: { u: 9 } }), 60);
assert.equal(E.nextUp({ 1: {}, 2: {} }), 3); assert.equal(E.nextUp({ 5: {} }, E.COUNT), 1); assert.equal(E.nextUp(Object.fromEntries(LEVELS.map((_, i) => [i + 1, {}]))), 0);
// saves: nothing is lost, a finished board goes, a newer replay stays
const a = { done: { 1: { s: 2, t: 50, u: 100 } }, part: { 1: { g: { Q: 'E' }, k: [], h: 0, t: 5, u: 90 }, 2: { g: { Q: 'E' }, k: ['Q'], h: 1, t: 5, u: 200 } }, set: { nums: 1 }, st: 5 };
const b = { done: { 1: { s: 3, t: 80, u: 60 }, 3: { s: 1, t: 9, u: 1 }, 9999: { s: 3 }, x: { s: 3 } }, part: { 2: { g: { Q: 'A' }, u: 150 }, 3: { g: { '<': 'A', B: 'C' }, u: 50 } } };
const m = E.merge(a, b); assert.deepEqual(m, E.merge(b, a)); assert.deepEqual(m, E.merge(m, m));
assert.deepEqual(m.done, { 1: { s: 3, t: 50, u: 100 }, 3: { s: 1, t: 9, u: 1 } }); assert.deepEqual(Object.keys(m.part), ['2', '3']); assert.equal(m.part[2].g.Q, 'E'); assert.deepEqual(m.part[3].g, { B: 'C' }); assert.equal(m.set.nums, 1);
const big = E.empty(); big.race = 'f'.repeat(130); for (let n = 1; n <= E.COUNT; n++) { big.done[n] = { s: 3, t: 86400, u: 1798412345678 }; big.part[n] = { g: Object.fromEntries([...E.AZ].map((c) => [c, c])), k: [...E.AZ], h: 9, t: 9, u: 1798412345679 }; }
const all = E.merge(big, null); assert.equal(Object.keys(all.part).length, E.KEEP); assert.ok(JSON.stringify(all).length < 50000, 'the save must stay under 60 KB');
console.log(`save size at most ${JSON.stringify(all).length}`); console.log(`OK: ${LEVELS.length} levels`);
