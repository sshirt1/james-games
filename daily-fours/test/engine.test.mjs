// node daily-fours/test/engine.test.mjs
import assert from 'node:assert/strict';
import { PUZZLES } from '../puzzles.js';
import * as E from '../engine.js';
const lines = new Set();
PUZZLES.forEach((p, i) => {
  const at = `puzzle ${i + 1}`; assert.equal(p.length, 4, at);
  const all = p.flatMap((g) => g.words); assert.equal(all.length, 16, at); assert.equal(new Set(all).size, 16, `${at}: a word is there twice`);
  for (const g of p) { assert.equal(g.words.length, 4, `${at} ${g.name}`); assert(g.name && g.name.length <= 30, g.name); const k = [...g.words].sort().join(); assert(!lines.has(k), `${at}: group used before`); lines.add(k); }
  for (const w of all) assert(/^[A-Z ]{2,10}$/.test(w), `${at}: ${w}`);
  assert.deepEqual([...E.newGame(i + 1).order].sort(), [...all].sort());
});
// days
assert.equal(E.dayNumber(new Date(2026, 11, 27, 0, 1)), 1); assert.equal(E.dayNumber(new Date(2026, 11, 27, 23, 59)), 1); assert.equal(E.dayNumber(new Date(2026, 11, 28)), 2);
for (let n = 1; n < 800; n++) assert.equal(E.dayNumber(E.dateOf(n)), n);
assert.equal(E.puzzle(PUZZLES.length + 1), PUZZLES[0]); assert.equal(E.dayNumber(new Date(2020, 1, 1)), 1);
assert.deepEqual(E.newGame(5).order, E.newGame(5).order);
// playing
const p = E.puzzle(1), g = E.newGame(1), [a, b, c, d] = p.map((x) => x.words);
assert.equal(E.guess(g, a.slice(0, 3)), null); assert.equal(E.guess(g, [a[0], a[0], a[1], a[2]]), null);
assert.equal(E.guess(g, [...a.slice(0, 3), b[0]]), 'close'); assert.equal(E.guess(g, [b[0], ...a.slice(0, 3)]), 'again'); assert.equal(E.look(g).lives, 3);
assert.equal(E.guess(g, [a[0], a[1], b[0], b[1]]), 'no'); assert.equal(E.guess(g, a), 'yes'); assert.equal(E.guess(g, a), null);
for (const x of [b, c, d]) assert.equal(E.guess(g, x), 'yes');
assert(E.look(g).won && E.look(g).wrong === 2); assert.equal(E.guess(g, b), null);
const t = E.shareText(g, 3, 'U'); assert(t.includes('🟠🟠🟠🟡') && t.includes('2 mistakes') && t.includes('3-day')); for (const w of p.flatMap((x) => x.words)) assert(!t.includes(w));
const l = E.newGame(1); for (let i = 0; i < 4; i++) E.guess(l, [a[0], a[1], b[i], c[i]]); assert(E.look(l).over && !E.look(l).won && E.look(l).lives === 0);
// streaks
assert.deepEqual(E.streaks({ 1: 0, 2: 3, 4: 1, 5: 0, 6: 2 }, 6), { now: 3, best: 3 }); assert.deepEqual(E.streaks({ 4: 1, 5: 0 }, 6), { now: 2, best: 2 });
assert.deepEqual(E.streaks({ 4: 1, 5: 0, 6: -1 }, 6), { now: 0, best: 2 }); assert.deepEqual(E.streaks({ 4: 1 }, 6), { now: 0, best: 1 }); assert.deepEqual(E.streaks({}, 1), { now: 0, best: 0 });
console.log(`ok: ${PUZZLES.length} puzzles, last new one ${E.dateOf(PUZZLES.length).toDateString()}`);
