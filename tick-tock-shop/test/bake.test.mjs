// node tick-tock-shop/test/bake.test.mjs: the bakery's rules, one level's play, and a computer player that checks the difficulty
import assert from 'node:assert';
import { plan, kitchen, stars, UPGRADES, BASES, TOPS, DRINKS, same, upCost, freeToday, bakeEmpty, bakeMerge, owned } from '../bake.js';
import { Shift } from '../shift.js';
import { merge, empty, purse } from '../engine.js';
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const k of [BASES, TOPS, DRINKS, UPGRADES]) assert.equal(new Set(k.map((x) => x[0])).size, k.length, 'keys are unique');
for (const kid of [true, false]) for (let lv = 1; lv <= 80; lv++) for (let i = 0; i < 20; i++) {
  const p = plan(lv, kid, rnd); assert(p.people.length >= 4 && p.seats >= 2 && p.seats <= 4); assert(p.goal[0] < p.goal[1] && p.goal[1] < p.goal[2]);
  for (const c of p.people) { assert(c.wait > 10); for (const it of c.order) { assert(it.t.length <= 3 && new Set(it.t).size === it.t.length); } }
  if (lv <= 2) assert(p.people.every((c) => c.order.length === 1 && c.order[0].t.length <= 1), 'early levels are simple');
}
assert(same({ b: 'cupcake', t: ['choc', 'straw'] }, { b: 'cupcake', t: ['straw', 'choc'] })); assert(!same({ b: 'cupcake', t: ['choc'] }, { b: 'cupcake', t: [] }));
assert(UPGRADES.some((u) => u[0] === freeToday('2027-01-05')));
// saves: upgrades and levels only go up, and spending comes out of the coins
{ const a = { ...empty(), earned: 500, up: { ovens: 1 }, lv: { kid: 4, pro: 1 }, st: { k3: 2 }, daily: '2026-12-30' }, b = { ...empty(), earned: 300, up: { bake: 2, ovens: 9 }, lv: { kid: 2, pro: 6 }, st: { k3: 3, p5: 1, bad: 3 }, lq: 3 };
  const m = merge(a, b); assert.deepEqual(m.up, { ovens: 3, bake: 2 }); assert.deepEqual(m.lv, { kid: 4, pro: 6 }); assert.deepEqual(m.st, { k3: 3, p5: 1 }); assert.equal(m.lq, 3); assert.equal(m.daily, '2026-12-30');
  assert.equal(purse(m), Math.max(0, 500 - upCost(m.up))); assert.deepEqual(merge(null, { clock: 2, t: 1, earned: 9, own: {} }).lv, { kid: 1, pro: 1 }, 'old Tick Tock Shop saves load'); assert.equal(owned({ ovens: 99 }, 'ovens'), 3); }
// one level by hand
{ const p = { seats: 1, people: [{ at: 0, order: [{ b: 'cupcake', t: ['choc'] }, { b: 'cocoa', t: [] }], wait: 30, face: '🐻' }], total: 16, goal: [5, 10, 16] }, g = new Shift(p, kitchen({}, false, 'x'));
  g.tick(.1); assert(g.seats[0]); assert(g.bake('cupcake')); assert(g.bake('cocoa')); assert(!g.bake('cocoa'), 'one drink machine'); g.tick(5); assert(g.plates[0] && g.plates[1]);
  const cup = g.plates.findIndex((x) => x?.b === 'cupcake'), dr = 1 - cup; assert.equal(g.fits(0, cup), -1); assert(g.top(cup, 'choc')); assert(!g.top(cup, 'choc')); assert(!g.top(dr, 'choc'), 'no toppings on drinks');
  assert(g.serve(0, cup)); assert(g.seats[0]); assert(g.serve(0, dr)); assert(!g.seats[0]); assert(g.coins >= 16); g.tick(.1); assert(g.done); }
// a computer player (one tap every `react` seconds): early levels are easy without upgrades, later ones need them
function play(lv, kid, up, react, sd) {
  seed = sd; const p = plan(lv, kid, rnd), g = new Shift(p, kitchen(up, kid, 'x')); let cd = 0;
  while (!g.done && g.t < 3000) {
    g.tick(.1); if ((cd -= .1) > 0) continue;
    const act = () => {
      for (let s = 0; s < g.seats.length; s++) for (let i = 0; i < g.plates.length; i++) if (g.fits(s, i) >= 0) return g.serve(s, i);
      const needs = []; g.seats.forEach((c) => c && c.order.forEach((it, j) => !c.got[j] && needs.push(it))); const used = new Set();
      for (const it of needs) { const i = g.plates.findIndex((x, j) => x && !used.has(j) && x.b === it.b && x.t.every((y) => it.t.includes(y))); if (i >= 0) { used.add(i); const miss = it.t.find((y) => !g.plates[i].t.includes(y)); if (miss) return g.top(i, miss); } }
      const want = {}, have = {}; for (const it of needs) want[it.b] = (want[it.b] || 0) + 1; g.plates.forEach((x, j) => { if (x && used.has(j)) want[x.b]--; else if (x) have[x.b] = (have[x.b] || 0) + 1; }); for (const o of [...g.ovens, ...g.machines]) if (o) have[o.b] = (have[o.b] || 0) + 1;
      for (const [b, n] of Object.entries(want)) if (n > (have[b] || 0) && g.bake(b)) return true;
      const junk = g.plates.findIndex((x, j) => x && !used.has(j) && !needs.some((it) => it.b === x.b)); if (junk >= 0 && g.plates.every(Boolean)) return g.toss(junk); return false;
    };
    if (act()) cd = react;
  }
  return stars(p, g.coins);
}
const avg = (lv, kid, up, react) => { let t = 0; for (let s = 1; s <= 8; s++) t += play(lv, kid, up, react, s * 7919); return t / 8; };
const full = Object.fromEntries(UPGRADES.map((u) => [u[0], u[4].length])), rows = [];
for (const lv of [1, 5, 10, 20, 30]) rows.push(`${lv}: kid ${avg(lv, true, {}, 3).toFixed(1)}  pro ${avg(lv, false, {}, 1.4).toFixed(1)}  pro, all upgrades ${avg(lv, false, full, 1.4).toFixed(1)}`);
console.log('stars (computer player):\n  ' + rows.join('\n  '));
assert(avg(1, true, {}, 3) === 3 && avg(5, true, {}, 3) === 3, 'kids mode starts easy'); assert(avg(3, false, {}, 1.4) === 3, 'Head Baker starts easy');
assert(avg(30, false, {}, 1.4) < 1, 'later levels need upgrades'); assert(avg(30, false, full, 1.4) >= 1.5, 'and upgrades make them winnable');
console.log('Order Up Bakery: all OK');
