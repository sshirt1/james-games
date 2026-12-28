// node dream-house/test/data.test.js
import assert from 'node:assert'; import * as D from '../data.js';
let n = 0;
for (const type of Object.keys(D.ROOMS)) for (const theme of Object.keys(D.THEMES)) {
  const r = D.makeRoom(4, type, theme); n++;
  for (const t of r.things) {
    assert(D.THINGS[t.k], t.k); assert(D.COLORS[t.c], `${type} ${theme} ${t.k} color`);
    const b = { ...t }; D.settle(b); assert(Math.abs(b.x - t.x) < 0.06 && Math.abs((b.z ?? 0) - (t.z ?? 0)) < 0.06, `${type}: ${t.k} is inside the room (${t.x},${t.z}) → (${b.x},${b.z})`);
  }
  // nothing solid stands inside something else (chairs may tuck under tables)
  const S = r.things.filter((t) => !D.isWall(t.k) && !D.isFlat(t.k) && !D.canStand(t.k) && !D.isHung(t.k));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const [a, b] = [S[i], S[j]], tuck = ['chair', 'stool', 'deskchair', 'umbrella', 'sofa', 'donutchair', 'poof']; if (tuck.includes(a.k) || tuck.includes(b.k)) continue; const [aw, ad] = D.reach(a.k, a.r), [bw, bd] = D.reach(b.k, b.r), ox = aw + bw - Math.abs(a.x - b.x), oz = ad + bd - Math.abs(a.z - b.z); assert(ox < 0.25 || oz < 0.25, `${type}/${theme}: ${a.k} in ${b.k}`); }
  assert.deepEqual(D.clean(JSON.parse(JSON.stringify({ ...D.newHouse(), rooms: [r] }))).rooms[0].things.length, r.things.length);
  for (const k of Object.keys(D.THINGS)) { const s = D.isWall(k) ? D.freeWall(r, k) : D.freeSpot(r, k); assert(Number.isFinite(s.x)); }
}
const bed = D.makeRoom(0, 'bedroom', 'cozy'); assert.equal(D.standing(bed, bed.things.find((t) => t.k === 'lamp')), 0.55);
const bad = D.clean({ rooms: [{ at: 1, type: 'constructor' }, { at: 1, type: 'living', wall: ['<img>', 99], floor: 'x', things: [{ k: 'sofa', x: 1e9, z: NaN, r: 3, c: -1, say: 'hello' }, { k: '__proto__' }] }, { at: 1, type: 'yard' }], name: ['x'], note: 'hi' });
assert.equal(bad.rooms.length, 1); assert(!JSON.stringify(bad).includes('hello') && !JSON.stringify(bad).includes('hi"')); assert(bad.rooms[0].things[0].x < 3); assert.equal(D.clean(null), null);
assert.deepEqual(D.COLORS.slice(0, 14).map((c) => c[0]), ['Cream', 'White', 'Gray', 'Black', 'Navy', 'Sky', 'Teal', 'Green', 'Yellow', 'Coral', 'Pink', 'Purple', 'Wood', 'Red'], 'old saves keep their colors'); assert.equal(D.FLOORS[13][0], 'space'); assert.equal(D.WALLS[7], 'leaves');
for (const [k, t] of Object.entries(D.THINGS)) { assert(t[5] >= 0 && D.COLORS[t[5]], k + ' color'); assert(D.GROUPS.some(([g]) => g === t[1]), k + ' group'); }
for (const T of Object.values(D.THEMES)) assert(D.COLORS[T.a] && D.COLORS[T.b] && D.COLORS[T.c] && D.FLOORS[T.floor] && D.WALLS.includes(T.wall[0]) && D.COLORS[T.wall[1]], T.name);
const big = { ...D.newHouse(), rooms: Array.from({ length: D.MAX_ROOMS }, (_, i) => i).map((at) => ({ ...D.emptyRoom(at, 'living', 'cozy'), things: Array(D.MAX_THINGS).fill({ k: 'icecreamlamp', x: -2.45, z: -2.45, r: 7, c: 55 }) })) }; assert(JSON.stringify(big).length * 1.15 < 80000, 'a full house still fits in the database: ' + JSON.stringify(big).length);
{ const h = { ...D.newHouse(), rooms: [D.emptyRoom(0, 'living', 'cozy'), D.emptyRoom(1, 'yard', 'cozy')] }; assert(D.canBuild(h, 9) && !D.canBuild(h, 10) && !D.canBuild(h, 11) && !D.canBuild(h, 0) && D.canBuild(h, 2), 'upstairs goes on top of a room with walls'); h.rooms.push(D.emptyRoom(9, 'yard', 'cozy')); assert(D.holdsUp(h, 0) && !D.holdsUp(h, 1) && D.hasUpstairs(h) && D.clean(h).rooms.length === 3 && !D.canBuild(h, 9)); assert.strictEqual(D.clean({ ...h, rooms: [{ ...h.rooms[0], at: 18 }] }).rooms.length, 0); }
console.log(`ok: ${n} starter rooms, ${Object.keys(D.THINGS).length} things`);
