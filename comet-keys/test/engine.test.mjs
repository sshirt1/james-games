// node comet-keys/test/engine.test.mjs
import assert from 'node:assert';
import { WORLDS, keysOf, wordsFor, makeLevel, starsFor, newPace, merge, empty, total, open, SHIPS, testText, wpm, percentile, compare, WHO, ADULT } from '../engine.js';
for (let w = 0; w < WORLDS.length; w++) { assert(wordsFor(w, 2, 5).length >= 12, `world ${w} short ${wordsFor(w, 2, 5).length}`); assert(wordsFor(w, 4, 9).length >= 8, `world ${w} long`); }
assert.equal(new Set(keysOf(3)).size, 26);
for (let id = 0; id < 30; id++) for (let k = 0; k < 20; k++) { const L = makeLevel(id, { a: 9 }), ok = new Set(keysOf(L.w)); assert(L.items.length >= 6, id); for (const x of L.items) assert(x && [...x].every((c) => ok.has(c)), `${id} ${x}`); }
assert.equal(starsFor(1, 5, 5), 3); assert.equal(starsFor(.5, 1, 5), 1); assert(newPace(1, true, 5) > 1 && newPace(1, false, 0) < 1 && newPace(2.2, true, 5) <= 2.2);
const m = merge({ lv: { 0: { s: 2, b: 50 } }, pace: 1.5, t: 5 }, { lv: { 0: { s: 1, b: 90 }, 99: { s: 3 } }, pace: .8, t: 3, miss: { q: 4 } });
assert.deepEqual(m.lv, { 0: { s: 2, b: 90 } }); assert.equal(m.pace, 1.5); assert.equal(m.miss.q, 4); assert.deepEqual(merge(null, empty()), empty());
assert(open(m, 1) && !open(m, 5) && !open(m, 3) && open({ lv: { 7: { s: 1 } } }, 7)); assert.equal(total(m), 2); assert(SHIPS.at(-1)[1] <= 90);
assert(testText().length > 1500 && /^[a-z ,.]+$/.test(testText())); assert.equal(wpm(200, 60), 40); assert.equal(wpm(100, 30), 40);
assert.equal(percentile(52), 50); assert(Math.abs(percentile(72) - 84) <= 1 && Math.abs(percentile(32) - 16) <= 1); assert.equal(percentile(300), 99);
for (let w = 0; w < WHO.length; w++) for (const x of [0, 3, 8, 25, 60, 150]) { const c = compare(w, x); assert(c.text && !/undefined|NaN/.test(c.text)); assert.equal(c.p != null, w === ADULT, 'no made-up percentiles for grades'); }
assert.deepEqual(merge({ tests: [[5, 30, 90]] }, { tests: [[5, 30, 90], [2, 20, 80]], who: 3, t: 1 }).tests, [[2, 20, 80], [5, 30, 90]]);
console.log('Comet Keys: all OK');
// 📬 challenges: passages only use the test's keys, two different lines, and mistakes left at the end cost 2 seconds each
{ const { racePassage, raceTime, PENALTY } = await import('../engine.js');
  for (const len of ['short', 'long']) for (let k = 0; k < 50; k++) { const t = racePassage(len); assert(/^[a-z ,.]+$/.test(t), t); const [a, b] = t.split('. '); assert(a !== b?.replace(/\.$/, ''), t); }
  assert.deepEqual(raceTime('ab c', [...'ab c'], 5000), { wrong: 0, ms: 5000 }); assert.deepEqual(raceTime('ab c', [...'xb d'], 5000), { wrong: 2, ms: 5000 + 2 * PENALTY });
  console.log('Comet Keys challenges: OK'); }
