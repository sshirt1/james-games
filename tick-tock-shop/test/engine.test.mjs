// node tick-tock-shop/test/engine.test.mjs
import assert from 'node:assert';
import { question, say, usd, change, record, finished, summary, medals, span, ROOMS, TOP, merge, empty, purse, guests, THINGS, GUESTS } from '../engine.js';
const sum = (a) => a.reduce((x, y) => x + y, 0), seen = new Set();
for (const topic of ['clock', 'money']) for (let lv = 0; lv <= TOP; lv++) for (let i = 0; i < 3000; i++) {
  const q = question(topic, lv); seen.add(topic + lv + q.kind); assert(!/undefined|NaN/.test(q.text), q.text);
  if (q.opts) { assert.equal(q.opts.length, 4); assert.equal(new Set(q.opts).size, 4); assert(q.opts.includes(q.ans)); assert(q.opts.every((x) => x >= 0)); }
  if (q.kind === 'between') assert.equal((q.t + q.ans) % 720, q.t2); else if (topic === 'clock') { assert(q.ans >= 0 && q.ans < 720 && q.t >= 0 && q.t < 720); if (q.kind === 'set') { assert.notEqual(q.t, q.ans); assert.equal((q.t - q.ans) % q.step, 0); } if (lv === 0) assert.equal(q.ans % 60, 0); if (lv === 1) assert.equal(q.ans % 30, 0); }
  else if (q.kind === 'count') assert.equal(sum(q.coins), q.ans); else { assert(q.ans > 0); const c = change(q.ans, q.kinds); assert.equal(sum(c), q.ans, 'can be made'); if (q.kind === 'change') assert.equal(q.price + q.ans, q.paid); }
}
console.log([...seen].join(' '));
assert.equal(say(0), '12:00'); assert.equal(say(725), '12:05'); assert.equal(usd(5), '5¢'); assert.equal(usd(105), '$1.05');
assert.equal(span(125), '2 hours and 5 minutes'); assert.equal(span(60), '1 hour'); assert.equal(THINGS.length, ROOMS.length * 12); assert.equal(new Set(THINGS.map((x) => x[0] + x[1])).size, THINGS.length);
{ const d = empty(), q = { topic: 'clock', kind: 'read' }; let r; for (let i = 0; i < 4; i++) r = record(d, q, true, 5, i); assert(r.up && r.medal === 2); assert.equal(d.clock, 1); assert.equal(d.done.clock0, 2);
  for (let i = 0; i < 10; i++) r = record(d, q, true, 60, i); assert(r.up && r.medal === 1, 'right but slow still moves on'); assert.equal(d.clock, 2); record(d, q, false, 5, 1); r = record(d, q, false, 5, 2); assert(r.down); assert.equal(d.clock, 1); assert.equal(finished(d, 'clock'), 0);
  for (let i = 0; i <= TOP; i++) d.done['clock' + i] = 2; assert.equal(finished(d, 'clock'), 2); assert.equal(medals(d, 'money').length, TOP + 1); assert.equal(summary(d, 'clock', 0).right, 100);
  const x = merge(d, JSON.parse(JSON.stringify(d))); assert.deepEqual(x.done, d.done); assert.equal(merge(null, { clock: 3, t: 1, earned: 5 }).clock, 3, 'older saves still load'); }
const m = merge({ earned: 100, own: { 0: 1 }, clock: 3, t: 5 }, { earned: 80, own: { 1: 1, 99: 1 }, clock: 1, t: 2 }); assert.equal(purse(m), 100 - THINGS[0][2] - THINGS[1][2]); assert.equal(m.clock, 3); assert.deepEqual(merge(null, null), empty()); assert.equal(guests({ own: Object.fromEntries(THINGS.map((_, i) => [i, 1])) }).length, GUESTS.length);
{ const { coinSVG, coinSrc, SIZE } = await import('../coins.js'); const { existsSync, statSync } = await import('node:fs'); const here = new URL('../', import.meta.url);
  for (const v of [1, 5, 10, 25]) for (const s of [0, 1]) { const f = new URL(coinSrc(v, s), here); assert(existsSync(f), 'a photo for each side'); assert(statSync(f).size < 20000, 'coin photos stay small'); assert(coinSVG(v, s).startsWith('<img')); }
  assert(SIZE[10] < SIZE[1] && SIZE[1] < SIZE[5] && SIZE[5] < SIZE[25], 'sizes in the real order'); }
console.log('Clock and money questions: all OK');
