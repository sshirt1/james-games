// node math-mountain/test/engine.test.mjs: the problem makers, answers, learning a topic, Find my spot and the save.
import assert from 'node:assert/strict';
import * as E from '../engine.js';
import { LESSONS } from '../lessons.js';

// exact decimals
assert.equal(E.add('0.1', '0.2'), '0.3'); assert.equal(E.mul('0.3', '0.4'), '0.12'); assert.equal(E.mul('2.5', '3.2'), '8'); assert.equal(E.div('1.44', '0.12'), '12');
assert.equal(E.div('7', '2'), '3.5'); assert.equal(E.div('1', '3'), null); assert.equal(E.sub('-3', '-8'), '5'); assert.equal(E.sub('2', '6'), '-4'); assert.equal(E.add('3.4', '1.25'), '4.65');
// what someone types
for (const [a, b] of [['.50', '0.5'], ['007', '7'], ['−3', '-3'], ['7 r 2', '7R2'], ['1.', '1'], ['-0', '0'], ['0.120', '0.12'], ['abc', null], ['1.2.3', null], ['', null], ['5R', null]]) assert.equal(E.clean(a), b, a);

// every topic, every tier: real problems, right answers, words to help
const R = E.rng(3), ids = new Set();
for (const t of E.TOPICS) {
  assert.ok(!ids.has(t.id), t.id); ids.add(t.id); assert.ok(LESSONS[t.id]?.length >= 3, `a lesson for ${t.id}`); assert.ok(t.g >= 0 && t.g <= 8);
  for (let tier = 1; tier <= 3; tier++) {
    const qs = new Set();
    for (let i = 0; i < 400; i++) {
      const p = E.make(t.id, tier, R); qs.add(`${p.a} ${p.op} ${p.b}`);
      assert.equal(p.t, t.id === 'decmix' ? 'decmix' : t.id); assert.equal(p.tier, tier);
      assert.equal(p.ans, E.answer(p.op, p.a, p.b), JSON.stringify(p)); assert.ok(E.right(p, p.ans)); assert.ok(!E.right(p, E.add(p.ans.split('R')[0], '1')));
      assert.ok(p.how.length && p.how.every((h) => !/undefined|NaN|null/.test(h)), JSON.stringify(p.how)); assert.ok(!/undefined|NaN|null/.test(p.q));
      if (p.ch) { assert.equal(p.ch.length, 4); assert.ok(p.ch.includes(p.ans)); assert.equal(new Set(p.ch).size, 4); }
      // only the keys the topic has are ever needed
      const k = E.keysFor(t.id); if (String(p.ans).includes('.')) assert.ok(k.includes('.'), t.id); if (String(p.ans).startsWith('-')) assert.ok(k.includes('-'), t.id); if (String(p.ans).includes('R')) assert.ok(k.includes('R'), t.id);
      if (['decmul', 'decdiv', 'decadd', 'tenths'].includes(t.id)) assert.ok([p.a, p.b, p.ans].some((x) => String(x).includes('.')), `a decimal in ${t.id}: ${JSON.stringify(p)}`);
    }
    assert.ok(qs.size >= (['count', 'tens', 'tenths', 'groups', 'powers'].includes(t.id) ? 4 : 8), `${t.id} ${tier}: only ${qs.size} problems`);
  }
}
// harder tiers really are harder: bigger numbers or more places, on average
const size = (id, tier) => { let s = 0; for (let i = 0; i < 300; i++) { const p = E.make(id, tier, R); s += String(p.a).length + String(p.b).length + String(p.ans).length; } return s; };
for (const id of ['add100', 'mulbig', 'longdiv', 'decmul', 'divdec', 'negadd']) assert.ok(size(id, 3) > size(id, 1), id);
// lessons' own questions are right
for (const [id, L] of Object.entries(LESSONS)) for (const s of L) if (s.try) assert.ok(s.try.ch.includes(s.try.ans), `${id}: ${s.try.q}`);
assert.equal(E.mul('0.6', '0.7'), '0.42'); assert.equal(E.div('6.3', '3'), '2.1'); assert.equal(E.div('9', '4'), '2.25'); assert.equal(E.div('3.6', '0.4'), '9'); assert.equal(E.mul('0.9', '0.5'), '0.45');

// learning a topic: right answers climb, misses slip, 🏅 only on tier 3
let p = 0; for (let i = 0; i < 40; i++) p = E.score(p, 2, true); assert.equal(p, 70, 'tier 2 stops at 70');
assert.equal(E.score(p, 3, true), 80); assert.equal(E.score(0, 1, false), 0); assert.equal(E.score(50, 1, false), 47);
p = 70; let n = 0; while (p < 100) { p = E.score(p, 3, true); n++; } assert.equal(n, 3); assert.equal(E.stars(100), 3); assert.equal(E.stars(69), 1); assert.equal(E.stars(34), 0);
assert.deepEqual(E.nextTier(1, 2), [2, 0]); assert.deepEqual(E.nextTier(3, 5), [3, 5]); assert.deepEqual(E.nextTier(2, -2), [1, 0]); assert.deepEqual(E.nextTier(1, -3), [1, -3]);
// a round of 8 all right from tier 1 reaches tier 3
{ let tier = 1, run = 0; for (let i = 0; i < 8; i++) { run++; [tier, run] = E.nextTier(tier, run); } assert.equal(tier, 3); }

// 🧭 find my spot: they start at the highest grade they get right (two in a row), so a 5th grader still gets 5th grade decimals
const play = (start, knows) => { const s = { g: start, n: 0, ok: {}, c: {} }; for (let g = E.checkNext(s); g != null; g = E.checkNext(s)) { s.g = g; E.checkAnswer(s, g <= knows); } return [E.checkResult(s), s.n]; };
assert.deepEqual(play(5, 5), [5, 3]); assert.deepEqual(play(3, 5), [5, 7]); assert.deepEqual(play(8, 5), [5, 5]); assert.deepEqual(play(2, -1), [0, 3]); assert.deepEqual(play(4, 8), [8, 10]); assert.deepEqual(play(0, 0), [0, 3]);
assert.equal(E.CHECK.length, 9); for (const [g, id] of E.CHECK.entries()) assert.equal(E.topic(id).g, g);

// the save
const a = E.empty(), b = E.empty(); a.tp.decmul = { p: 40, tr: 2, r: 3, l: 1 }; b.tp.decmul = { p: 70, tr: 1, r: 1, m: 5 }; b.tp.nope = { p: 9 }; a.days['2026-12-30'] = 4; b.days['2026-12-31'] = 5; a.placed = 5; b.grade = 4;
const m = E.merge(a, b); assert.deepEqual(m.tp.decmul, { p: 70, tr: 2, r: 3, m: 5, l: 1 }); assert.equal(m.tp.nope, undefined); assert.equal(m.placed, 5); assert.equal(m.grade, 4); assert.equal(Object.keys(m.days).length, 2);
assert.deepEqual(E.merge(m, null), m); assert.deepEqual(E.merge(E.empty(), E.empty()), E.empty());
// 🔥 streak: today, or up to yesterday
const t = new Date(2026, 11, 31, 12).getTime(), d = E.empty(); assert.equal(E.streak(d, t), 0);
d.days['2026-12-30'] = 3; d.days['2026-12-29'] = 5; assert.equal(E.streak(d, t), 2); d.days['2026-12-31'] = 1; assert.equal(E.streak(d, t), 3);
// the next stop, from where they were placed
const s = E.empty(); assert.equal(E.nextStop(s), 'count'); s.placed = 5; assert.equal(E.nextStop(s), 'decadd'); s.tp.decadd = { m: 1 }; assert.equal(E.nextStop(s), 'dec10');
for (const x of E.TOPICS) s.tp[x.id] = { m: 1 }; assert.equal(E.nextStop(s), null); assert.equal(E.frontier(s), 8);
// the warm-up comes from stops they've worked on
const w = E.empty(); w.tp.times = { p: 20, tr: 2 }; w.tp.decmul = { m: 1, p: 100, tr: 3 }; const set = new Set(E.warmup(w, R).map((q) => q.t)); assert.ok([...set].every((x) => ['times', 'decmul', 'count'].includes(x)));
assert.equal(E.warmup(E.empty(), R).length, E.WARM);
console.log(`✅ Math Mountain: ${E.TOPICS.length} stops, every tier checked`);
