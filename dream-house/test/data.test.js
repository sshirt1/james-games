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
  const S = r.things.filter((t) => !D.isWall(t.k) && !D.isFlat(t.k) && !D.canStand(t.k));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const [a, b] = [S[i], S[j]], tuck = ['chair', 'stool', 'deskchair', 'umbrella', 'sofa']; if (tuck.includes(a.k) || tuck.includes(b.k)) continue; const [aw, ad] = D.reach(a.k, a.r), [bw, bd] = D.reach(b.k, b.r), ox = aw + bw - Math.abs(a.x - b.x), oz = ad + bd - Math.abs(a.z - b.z); assert(ox < 0.25 || oz < 0.25, `${type}/${theme}: ${a.k} in ${b.k}`); }
  assert.deepEqual(D.clean(JSON.parse(JSON.stringify({ ...D.newHouse(), rooms: [r] }))).rooms[0].things.length, r.things.length);
  for (const k of Object.keys(D.THINGS)) { const s = D.isWall(k) ? D.freeWall(r, k) : D.freeSpot(r, k); assert(Number.isFinite(s.x)); }
}
const bed = D.makeRoom(0, 'bedroom', 'cozy'); assert.equal(D.standing(bed, bed.things.find((t) => t.k === 'lamp')), 0.55);
const bad = D.clean({ rooms: [{ at: 1, type: 'constructor' }, { at: 1, type: 'living', wall: ['<img>', 99], floor: 'x', things: [{ k: 'sofa', x: 1e9, z: NaN, r: 3, c: -1, say: 'hello' }, { k: '__proto__' }] }, { at: 1, type: 'yard' }], name: ['x'], note: 'hi' });
assert.equal(bad.rooms.length, 1); assert(!JSON.stringify(bad).includes('hello') && !JSON.stringify(bad).includes('hi"')); assert(bad.rooms[0].things[0].x < 3); assert.equal(D.clean(null), null);
console.log(`ok: ${n} starter rooms, ${Object.keys(D.THINGS).length} things`);
