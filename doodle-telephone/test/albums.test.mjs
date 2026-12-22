// A saved game comes back the same, and the 🔺 shapes. Run: node doodle-telephone/test/albums.test.mjs
import assert from 'node:assert/strict';
import { albumOf, isWhole, pack, unpack } from '../albums.js';
import { BRUSHES, COLORS, cleanStrokes, cleanOp, applyOp } from '../pad.js';
import { SHAPES, shapePoints, bucketAt, paintAll } from '../../pinochle/js/shapes.js';

const pen = (c, w, p, more = {}) => ({ c, w, ...more, p });
const strokes = [pen(COLORS[1], 12, [1, 2, 3, 4]), { clear: true }, ...COLORS.map((c, i) => pen(c, 5, [i, 0, 799, 600, 0, 7])),
  ...[...BRUSHES.map(([b]) => b), 'fancy'].filter((b) => b !== 'pen').map((b) => pen('#212529', 28, [5, 5, 9, 9], { b })), pen('#e03131', 5, [1, 1, 50, 1, 20, 40, 1, 1], { f: 1 }), pen('#ffffff', 40, [400, 300])];
strokes.push({ fill: 2, c: COLORS[10] }, { fill: -1, c: COLORS[12] });
const V = { id: 'abc-12345678', players: [{ name: 'Ann', userId: 'u1' }, { name: 'Zoë 🦄' }], chains: [{ owner: 1, res: { match: { 2: true }, favs: { 1: 2 }, perfect: true, home: false, gains: {} },
  pages: [{ kind: 'word', seat: 1, text: 'cat', skip: false, pic: null }, { kind: 'draw', seat: 0, text: null, skip: false, pic: '0.1' }, { kind: 'guess', seat: 1, text: 'חתול "x"', skip: false, pic: null }] }] };
const a = albumOf(V, { '0.1': strokes, '9.9': [] }, 0);
assert.ok(isWhole(a)); assert.ok(!isWhole(albumOf(V, {}, 0))); assert.deepEqual(Object.keys(a.pics), ['0.1']);
const b = unpack(pack(a), a);
const moved = (list, by) => list.map((s) => (s.fill > -1 ? { ...s, fill: s.fill - by } : s));
assert.deepEqual(b.pics['0.1'], moved(strokes.slice(2), 2), 'the drawing is the same (without what was wiped)');
assert.deepEqual({ ...b, pics: 0 }, { ...a, pics: 0 });
assert.throws(() => unpack('{"v":2}', a)); assert.throws(() => unpack('nope', a));
const bad = unpack(JSON.stringify({ v: 1, players: [{ name: '<b>'.repeat(50) }], chains: [{ owner: 'x', pages: [{ kind: 'zzz', seat: -4, text: 5, pic: '"><img>' }] }], pics: { '0.1': ['9999,5,0,0,1,1', '1,1e9,77,0,1,1,nan,3'], evil: [] } }), a);
assert.equal(bad.chains[0].pages[0].pic, null); assert.equal(bad.players[0].name.length, 24); assert.ok(bad.pics['0.1'].every((s) => COLORS.includes(s.c) && s.w <= 60)); assert.ok(!bad.pics.evil);

for (const [k] of SHAPES) for (const [from, to] of [[[100, 100], [300, 400]], [[790, 590], [300, 20]], [[-60, -60], [900, 700]], [[5, 5], [6, 6]]]) {
  const p = shapePoints(k, from, to);
  if (!p) { assert.equal(k, 'line'); continue; }
  assert.ok(p.length % 2 === 0 && p.length <= 200 && p.every((n, i) => Number.isInteger(n) && n >= 0 && n <= (i % 2 ? 600 : 800)), k);
  if (k !== 'line') assert.deepEqual(p.slice(0, 2), p.slice(-2), `${k} is closed`);
  assert.deepEqual(cleanStrokes([{ c: COLORS[0], w: 5, f: 1, p }])[0].p, p); assert.deepEqual(cleanOp({ k: 's', c: COLORS[0], w: 5, f: 1, p }), { k: 's', c: COLORS[0], w: 5, f: 1, p });
}
const box = shapePoints('box', [100, 100], [300, 310]); assert.deepEqual(box, [100, 100, 310, 100, 310, 310, 100, 310, 100, 100], 'nearly square snaps to square');
assert.deepEqual(shapePoints('line', [10, 10], [400, 25]), [10, 10, 400, 10], 'nearly level snaps to level');
for (const k of ['star', 'heart', 'tri', 'oval']) { const p = shapePoints(k, [100, 100], [300, 250]), xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2); for (const [g, w] of [[Math.min(...xs), 100], [Math.max(...xs), 300], [Math.min(...ys), 100], [Math.max(...ys), 250]]) assert.ok(Math.abs(g - w) <= 6, `${k} fills what was dragged: ${g} ${w}`); }

// 🪣 the paint bucket
const O = (x, y, r, c = '#212529') => pen(c, 5, shapePoints('oval', [x - r, y - r], [x + r, y + r]));
const face = [pen('#74c0fc', 5, shapePoints('box', [0, 0], [800, 600]), { f: 1 }), O(350, 260, 20), O(450, 260, 20), O(400, 300, 150)];   // sky, eyes, then the face
assert.equal(bucketAt(face, [400, 300]), 3); assert.equal(bucketAt(face, [350, 260]), 1, 'the smallest thing around the tap'); assert.equal(bucketAt(face, [20, 20]), 0); assert.equal(bucketAt(face.slice(1), [20, 20]), -1, 'nothing there: the paper');
assert.equal(bucketAt([pen('#212529', 5, [100, 100, 300, 90, 310, 300, 110, 310, 95, 125])], [200, 200]), 0, 'drawn by hand, nearly closed');
assert.equal(bucketAt([pen('#212529', 5, [100, 100, 300, 90, 310, 300])], [250, 150]), -1, 'an open line');
const seen = (list) => { const log = []; let path = []; paintAll({ beginPath() { path = []; }, moveTo(x, y) { path.push(x, y); }, lineTo(x, y) { path.push(x, y); }, closePath() {}, fill() { log.push('fill ' + this.fillStyle); }, fillRect() { log.push('paper ' + this.fillStyle); } }, list, (s) => log.push(list.indexOf(s))); return log; };
const done = face.map((s) => s); assert.equal(applyOp(done, { k: 'f', i: 3, c: '#fcc419' }), 'all');
assert.deepEqual(seen(done), [0, 'fill #fcc419', 1, 2, 3], 'over the sky, under the eyes');
applyOp(done, { k: 'f', i: -1, c: '#a9e34b' }); assert.deepEqual(seen(done)[0], 'paper #a9e34b');
applyOp(done, { k: 'u' }); applyOp(done, { k: 'u' }); assert.deepEqual(done, face, 'undo');
assert.equal(applyOp([...face, { clear: true }], { k: 'f', i: 1, c: '#fcc419' }), null, 'wiped away');
assert.equal(cleanOp({ k: 'f', i: 2.5, c: COLORS[0] }), null); assert.equal(cleanOp({ k: 'f', i: 1, c: 'red' }), null); assert.deepEqual(cleanOp({ k: 'f', i: -1, c: COLORS[19], x: 1 }), { k: 'f', i: -1, c: COLORS[19] });
assert.deepEqual(cleanStrokes([{ c: 'x', w: 5, p: ['bad'] }, face[1], { fill: 1, c: COLORS[1] }, { fill: 0, c: COLORS[1] }, { fill: 9, c: COLORS[1] }]), [face[1], { fill: 0, c: COLORS[1] }], 'numbers follow when a bad stroke is dropped');
assert.equal(COLORS.length, 20); assert.equal(new Set(COLORS).size, 20);

// about how big: a busy 2-minute drawing
const busy = []; let x = 400, y = 300; const r = (() => { let q = 7; return () => (q = (q * 16807) % 2147483647) / 2147483647; })();
for (let i = 0; i < 40; i++) { const p = []; for (let j = 0; j < 40; j++) { x = Math.max(0, Math.min(800, Math.round(x + (r() - 0.5) * 16))); y = Math.max(0, Math.min(600, Math.round(y + (r() - 0.5) * 16))); p.push(x, y); } busy.push(pen(COLORS[i % 10], 12, p)); }
console.log('a busy drawing:', Math.round(pack({ ...a, pics: { '0.1': busy } }).length / 1024 * 10) / 10, 'KB (as JSON:', Math.round(JSON.stringify(busy).length / 102.4) / 10, 'KB)');
console.log('album checks passed');
