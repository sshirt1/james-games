// node bonus-round/test/engine.test.mjs   (the rules, and every puzzle)
import assert from 'node:assert/strict';
import * as E from '../engine.js';
import { LEVELS, MORE } from '../puzzles.js';
import { PRACTICE, LESSON_PICK, LESSON_TYPE } from '../board.js';
// the puzzles
const all = [...LEVELS.flatMap((l) => l.split('|')), ...MORE], seen = new Set();
for (const l of all) {
  assert.match(l, /^\d{1,2}:[A-Z][A-Z' ,?!-]+[A-Z?!]$/, l); const p = E.puzzle(l); assert.ok(E.CATS[p.cat], l); assert.ok(E.playable(p), `${l}: 4 picks could fill it all in`);
  assert.ok(p.words.every((w) => w.length <= 14), `${l}: too long a word for a phone`); assert.ok(p.cells.length >= 5 && p.cells.length <= 34, l);
  const k = p.text.replace(/[^A-Z]/g, ''); assert.ok(!seen.has(k), `${l} is there twice`); seen.add(k);
}
LEVELS.forEach((l, i) => { const L = E.level(i + 1); assert.equal(L.length, 3); assert.equal(new Set(L.map((p) => p.cat)).size, 3, `level ${i + 1} needs 3 different categories`); });
assert.ok(E.GROUPS.length * E.SIZE >= LEVELS.length, 'a new group of 50 needs a name in GROUPS');
for (const d of E.DIFFS) assert.ok(E.pool(d).length > 200, d);
// picking
assert.equal(E.cleanPicks('RCCDMGAIO'), 'CDMA'); assert.equal(E.autoPick('B'), 'BCDA'); assert.equal(E.autoPick(''), 'CDMA'); assert.equal(E.autoPick('IGHP'), 'IGHP'); assert.ok(!E.canPick('', 'E')); assert.ok(!E.canPick('A', 'O')); assert.ok(E.allPicked('CDMA'));
// typing: the practice round, all the way through
const p = E.puzzle(PRACTICE), g = {}, picks = LESSON_PICK.map((x) => x[0]).join(''); assert.ok(E.allPicked(E.cleanPicks(picks))); let at = E.nextBlank(p, picks, g, -1);
for (const [l] of LESSON_TYPE) { assert.ok(!E.solved(p, picks, g)); assert.equal(p.cells[at], l); g[at] = l; at = E.nextBlank(p, picks, g, at); } assert.ok(E.solved(p, picks, g));
g[0] = 'X'; assert.ok(E.full(p, picks, g) && !E.solved(p, picks, g));
// choices: 3 categories, new ones first, the same again for the same seed
const c = E.choices('easy', [], [], E.rng('a.0')); assert.equal(c.length, 3); assert.deepEqual(c, E.choices('easy', [], [], E.rng('a.0'))); assert.notDeepEqual(c, E.choices('easy', [], [], E.rng('a.1')));
let h = ''; for (const q of E.pool('hard').slice(5)) h = E.addSeen(h, q); assert.ok(E.choices('hard', [h]).filter((q) => !E.hasSeen(h, q)).length >= 2);
assert.equal(E.choices('mix').length, 3);
// the save
const a = E.empty(), b = E.empty(); E.setTries(a, 1, 0, 1); E.setTries(b, 1, 2, 4); a.done[2] = { s: 2, t: 55, u: 5 }; b.done[2] = { s: 3, t: 80, u: 9 }; E.setTries(a, 2, 1, 2); a.st = 5; a.set.clock = 45; a.race = E.addSeen('', 7); b.race = E.addSeen('', 800);
const m = E.merge(a, b); assert.equal(m.tr[1], '104'); assert.deepEqual(m.done[2], { s: 3, t: 55, u: 9 }); assert.equal(m.tr[2], undefined); assert.equal(E.tried(m, 1), 5); assert.equal(E.tried(m, 9), 0); assert.equal(E.merge({ done: { 4: { s: 1, t: 9, u: 1 } }, tr: { 4: '210' } }).tr[4], undefined); assert.equal(m.set.clock, 45); assert.ok(E.hasSeen(m.race, 7) && E.hasSeen(m.race, 800)); assert.deepEqual(E.merge(m, m), m); assert.deepEqual(E.merge(E.empty(), { set: 1, done: { x: 1, 9999: {} }, tr: { 1: 'zz' } }), E.empty());
const big = E.empty(); for (let n = 1; n <= E.COUNT; n++) { big.done[n] = { s: 2, t: 123, u: Date.now() }; big.tr[n] = '222'; } big.race = 'f'.repeat(220); assert.ok(JSON.stringify(big).length < 58000, 'a full save must fit in 60 KB');
assert.deepEqual([1, 2, 3, 9].map(E.stars), [3, 2, 1, 1]); assert.equal(E.nextUp({ 1: {}, 3: {} }), 2);
console.log(`OK: ${LEVELS.length} levels and ${MORE.length} more puzzles`, E.DIFFS.map((d) => `${d} ${E.pool(d).length}`).join(', '));
