// node dream-house/test/prices.test.mjs
import assert from 'node:assert/strict'; import * as D from '../data.js'; import * as M from '../prices.js';
assert.deepEqual([M.unlisted(), M.unknown()], [[], []], 'every thing has a price'); for (const [k, n] of M.ITEMS) assert.ok(Number.isInteger(n) && n >= 0, k); assert.equal(M.ROOM_PRICES.length, D.MAX_ROOMS);
for (const t of Object.keys(M.STARTERS)) { const r = M.starterRoom(4, t, D.wallY), m = M.missing(r, M.noStuff(), null); assert.ok(!Object.keys(m.items).some((k) => k.includes(':')), `${t} uses only free paint`); assert.equal(r.things.length, 5); for (const x of r.things) { const b = { ...x }; D.settle(b); assert.ok(Math.abs(b.x - x.x) < .06 && Math.abs((b.z ?? 0) - (x.z ?? 0)) < .06, `${t}: ${x.k} is inside`); } assert.ok(D.clean({ ...D.newHouse(), rooms: [r] })); }
let own = M.gain(M.noStuff(), { sofa: 2, room: 1, 'color:31': 1 }); assert.deepEqual([own.things.sofa, own.rooms, own.paints], [2, 2, ['color:31']]);
const h = { rooms: [{ at: 0, type: 'living', wall: ['plain', 0], floor: 0, things: [{ k: 'sofa', c: 6 }] }] }; assert.deepEqual(M.stored(own, h), { sofa: 1 }); const m = M.missing({ ...h.rooms[0], things: [{ k: 'sofa', c: 31 }, { k: 'sofa', c: 32 }] }, own, h); assert.deepEqual(m.items, { sofa: 1, 'color:32': 1 }); assert.equal(m.cost, 140 + 60);
assert.ok(M.colorOk(M.noStuff(), 'unicorn', D.THINGS.unicorn[5]), 'a thing can keep the color it came in');
console.log('OK', M.ITEMS.reduce((a, [, n]) => a + n, 0), 'Bricks for one of everything');
