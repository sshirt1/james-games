// node color-corner/test/lessons.test.mjs: ✏️ Learn to draw's lessons point at real shapes, and every page's lines can be followed.
import assert from 'node:assert/strict';
import { LESSONS, LESSON, shapesOf } from '../lessons.js';
import { PAGES } from '../pages.js';
import { flatten, score, starsFor } from '../guide.js';
assert.equal(Object.keys(LESSON).length, LESSONS.length, 'one lesson a page');
for (const l of LESSONS) {
  const S = PAGES[l.page]?.shapes; assert(S, l.page); const seen = new Set();
  assert(l.steps.length >= 4 && l.steps.length <= 12, `${l.page}: 4 to 12 steps`);
  for (const st of l.steps) {
    assert(st.say && st.say.length < 36 && !/[<>&]/.test(st.say), `${l.page}: "${st.say}" is short plain words`);
    assert(st.shapes.length, `${l.page}: ${st.say} has shapes`); assert(st.shapes.some((i) => S[i].k !== 'x'), `${l.page}: ${st.say} has a line to draw`);
    for (const i of st.shapes) { assert(Number.isInteger(i) && S[i], `${l.page}: shape ${i}`); assert(!seen.has(i), `${l.page}: shape ${i} is in two steps`); seen.add(i); }
  }
  assert.equal(shapesOf(l).length, seen.size);
}
// every path on every page turns into points along its line (the guides use the same reader)
for (const [k, p] of Object.entries(PAGES)) for (const s of p.shapes) { const r = flatten(s.d); assert(r.length, `${k}: ${s.d.slice(0, 30)}`); for (const row of r) assert(row.every(Number.isFinite), k); }
const circle = flatten('M300 400a100 100 0 1 0 200 0a100 100 0 1 0 -200 0Z')[0]; for (let i = 0; i < circle.length; i += 2) assert(Math.abs(Math.hypot(circle[i] - 400, circle[i + 1] - 400) - 100) < 1.5, 'arcs');
const line = flatten('M0 0H100V50h-20v-10')[0]; assert.deepEqual(line.slice(-2), [80, 40]);
// how close a drawing came
const rows = [flatten('M100 100H700')[0]];
assert.equal(starsFor(score(rows, [[100, 104, 700, 98]])), 3); assert.equal(starsFor(score(rows, [[100, 104, 400, 98]])), 1);
assert.equal(starsFor(score(rows, [[100, 100, 700, 100], [100, 500, 700, 500]])), 1, 'a line far away counts against it'); assert.equal(score(rows, [[100, 300, 700, 300]]).got, 0);
console.log(`ok: ${LESSONS.length} Learn to draw lessons`);
