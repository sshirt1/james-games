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

// 🧭 find my spot: climbs while they're right, then asks every stop where they land, and checks off only stops answered right
const G = (id) => E.topic(id).g;
const run = (start, knows, slips = []) => { const s = E.checkStart(start); let i = 0; for (let t = E.checkNext(s); t != null; t = E.checkNext(s)) E.checkAnswer(s, knows(t) && !slips.includes(i++)); return s; };
const play = (start, knows, slips) => { const s = run(start, knows, slips), r = E.checkResult(s), d = { ...E.empty(), ...r }; return { ...r, n: s.n, next: E.nextStop(d), d }; };
// all right reaches the top from any grade; only what was asked is ✔️
for (const g of [0, 3, 6, 8]) { const r = play(g, () => true); assert.equal(r.placed, 8); assert.equal(r.pf, ''); assert.equal(r.next, null, `all right from ${g}`); assert.ok(r.n <= 11); assert.ok(r.pk.includes('negmul') && r.pk.includes('powers')); if (g > 0) assert.ok(!E.known(r.d, 'count')); }
// a slip while doing well gets another problem and doesn't count against them
assert.equal(play(3, () => true, [4]).next, null);
// knows through 5th grade: every 6th and 5th grade stop is asked, all of 5th is ✔️, and they start on 6th
{ const r = play(3, (id) => G(id) <= 5); assert.equal(r.placed, 6); assert.equal(r.next, 'divdec'); for (const x of ['decadd', 'dec10', 'decmul', 'decdiv']) assert.ok(r.pk.includes(x)); assert.ok(r.n <= 12); }
// a gap inside a grade they know: that one stop is where they start
{ const r = play(3, (id) => G(id) <= 5 && id !== 'dec10'); assert.equal(r.placed, 5); assert.equal(r.next, 'dec10'); assert.ok(!r.pk.includes('dec10') && r.pk.includes('decdiv')); }
// a gap in a grade the climb went through quickly isn't asked: it stays open (no ✔️) and doesn't hold them back
{ const r = play(2, (id) => G(id) <= 7 && id !== 'mulbig'); assert.equal(r.next, 'powers'); assert.ok(!E.known(r.d, 'mulbig') && r.pk.includes('longdiv')); }
// the lowest stop missed is the first stop, even in the grade below where they landed
{ const r = play(3, (id) => G(id) <= 5 && id !== 'decadd'); assert.equal(r.next, 'decadd'); }
// struggling: down a grade at a time, then every stop of the grade they know and the one above it
{ const r = play(5, (id) => G(id) <= 2); assert.equal(r.placed, 3); assert.equal(r.next, 'groups'); assert.deepEqual(r.pk, ['add100', 'sub100']); assert.ok(r.n <= 10); }
{ const r = play(3, () => false); assert.equal(r.placed, 0); assert.equal(r.next, 'count'); assert.deepEqual(r.pk, []); assert.ok(r.n <= 8); }
// for every kid who knows up to some grade, with or without one gap: never more than 15 problems, the first stop is a missed
// one at the right place, a stop is ✔️ only if it was answered right, and every stop in the grade they land in and the one below was asked
for (let top = -1; top <= 8; top++) for (const gap of [null, ...E.TOPICS.map((x) => x.id)]) for (let start = 0; start <= 8; start++) {
  const knows = (id) => G(id) <= top && id !== gap, s = run(start, knows), r = E.checkResult(s), d = { ...E.empty(), ...r }, at = `top ${top}, gap ${gap}, from ${start}`;
  assert.ok(s.n <= 15, at);
  for (const id of r.pk) assert.equal(E.checkStatus(s, id), 'yes', at);
  for (const x of E.TOPICS) if (E.known(d, x.id)) assert.ok(knows(x.id), at);
  const first = E.TOPICS.find((x) => !knows(x.id) && E.checkStatus(s, x.id)), nx = E.nextStop(d);
  if (s.n < 15) { assert.equal(nx || '', first ? first.id : '', at);
    for (const x of E.TOPICS) if (x.g === r.placed || x.g === r.placed - 1) assert.ok(E.checkStatus(s, x.id), `${at}: ${x.id} asked`); }
}
// "I don't know" counts as a miss with no second try
{ const s = E.checkStart(7); E.checkNext(s); E.checkAnswer(s, true); E.checkNext(s); E.checkAnswer(s, false, true); assert.equal(E.checkStatus(s, 'negmul'), 'no'); }
// the check hides helping pictures but keeps any a question is about: those questions have no numbers (game.js noHelp())
for (const x of E.TOPICS) for (let i = 0; i < 40; i++) { const p = E.make(x.id, 2, R); if (!/\d/.test(p.q)) assert.ok(p.pic, `${x.id}: "${p.q}" needs its picture`); }
assert.equal(E.CHECK.length, 9); for (const [g, id] of E.CHECK.entries()) assert.equal(E.topic(id).g, g);

// the save
const a = E.empty(), b = E.empty(); a.tp.decmul = { p: 40, tr: 2, r: 3, l: 1 }; b.tp.decmul = { p: 70, tr: 1, r: 1, m: 5 }; b.tp.nope = { p: 9 }; a.days['2026-12-30'] = 4; b.days['2026-12-31'] = 5; a.placed = 5; b.grade = 4;
const m = E.merge(a, b); assert.deepEqual(m.tp.decmul, { p: 70, tr: 2, r: 3, m: 5, l: 1 }); assert.equal(m.tp.nope, undefined); assert.equal(m.placed, 5); assert.equal(m.grade, 4); assert.equal(Object.keys(m.days).length, 2);
assert.deepEqual(E.merge(m, null), m); assert.deepEqual(E.merge(E.empty(), E.empty()), E.empty());
// the stops Find my spot found go with placed: the newer check wins both, so old ones don't come back
{ const x = E.empty(), y = E.empty(); x.placed = 5; x.pk = ['decmul', 'nope']; x.pt = 1; y.placed = 3; y.pt = 2; const z = E.merge(x, y); assert.equal(z.placed, 3); assert.deepEqual(z.pk, []); const z2 = E.merge(y, { ...x, pt: 3 }); assert.deepEqual(z2.pk, ['decmul']); assert.ok(E.known(z2, 'decmul')); assert.ok(!E.known(z2, 'decadd'));
  // a newer check keeps only what it asked: an older one (no pf) counted every stop below placed
  const o = { ...E.empty(), placed: 5, pt: 1 }, n = { ...E.empty(), placed: 5, pk: ['decmul'], pf: 'decadd', pt: 2 }; assert.ok(E.known(E.merge(o, null), 'times')); const z3 = E.merge(o, n); assert.equal(z3.pf, 'decadd'); assert.ok(!E.known(z3, 'times')); assert.equal(E.nextStop(z3), 'decadd'); }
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
