// node tick-tock-shop/test/engine.test.mjs
import assert from 'node:assert';
import { question, say, usd, change, adjust, merge, empty, purse, guests, THINGS, GUESTS } from '../engine.js';
const sum = (a) => a.reduce((x, y) => x + y, 0), seen = new Set();
for (const topic of ['clock', 'money']) for (let lv = 0; lv < 6; lv++) for (let i = 0; i < 3000; i++) {
  const q = question(topic, lv); seen.add(topic + lv + q.kind); assert(!/undefined|NaN/.test(q.text), q.text);
  if (q.opts) { assert.equal(q.opts.length, 4); assert.equal(new Set(q.opts).size, 4); assert(q.opts.includes(q.ans)); assert(q.opts.every((x) => x >= 0)); }
  if (topic === 'clock') { assert(q.ans >= 0 && q.ans < 720 && q.t >= 0 && q.t < 720); if (q.kind === 'set') { assert.notEqual(q.t, q.ans); assert.equal((q.t - q.ans) % q.step, 0); } if (lv === 0) assert.equal(q.ans % 60, 0); if (lv === 1) assert.equal(q.ans % 30, 0); }
  else if (q.kind === 'count') assert.equal(sum(q.coins), q.ans); else { assert(q.ans > 0); const c = change(q.ans, q.kinds); assert.equal(sum(c), q.ans, 'can be made'); if (q.kind === 'change') assert.equal(q.price + q.ans, q.paid); }
}
console.log([...seen].join(' '));
assert.equal(say(0), '12:00'); assert.equal(say(725), '12:05'); assert.equal(usd(5), '5¢'); assert.equal(usd(105), '$1.05');
assert.deepEqual(adjust(2, 1, true), [0, 2]); assert.deepEqual(adjust(-1, 1, false), [0, 0]); assert.deepEqual(adjust(2, 5, true), [3, 5]); assert.deepEqual(adjust(2, 1, false), [-1, 1]);
const m = merge({ earned: 100, own: { 0: 1 }, clock: 3, t: 5 }, { earned: 80, own: { 1: 1, 99: 1 }, clock: 1, t: 2 }); assert.equal(purse(m), 100 - THINGS[0][2] - THINGS[1][2]); assert.equal(m.clock, 3); assert.deepEqual(merge(null, null), empty()); assert.equal(guests({ own: Object.fromEntries(THINGS.map((_, i) => [i, 1])) }).length, GUESTS.length);
console.log('Tick Tock Shop: all OK');
