// node firework-night/test/engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../engine.js';
const sh = E.readyMade(5), s = E.encode(sh), d = E.decode(s);
assert.equal(d.sc, sh.sc); assert.equal(d.ev.length, sh.ev.length); assert.equal(E.encode(d), s);
d.ev.forEach((e, i) => { assert.ok(Math.abs(e[0] - sh.ev.slice().sort((a, b) => a[0] - b[0])[i][0]) <= 20); assert.ok(E.kindOk(e[3])); });
for (const bad of ['', 'a', 'aA', 'aAabc', 'bAAAAAAA', 'aAAAAAXA', null, 'a_AAAAAA', 'aA' + 'AAAAAA'.repeat(301), 'aAAAAAA_']) assert.equal(E.decode(bad), null, String(bad));
assert.equal(E.encode({ sc: 1, ev: Array(900).fill([0, .5, .5, 0, 0, 1]) }).length, 2 + 300 * 6);
assert.deepEqual(E.finale(.5, .5, 9), E.finale(.5, .5, 9)); const f = E.finale(.5, .5, 9); assert.ok(f.length > 45 && f.length < 90); assert.ok(f.every((e) => e[0] < E.FINALE_MS && e[3] !== E.K.finale));
{ const e = E.decode(E.encode({ sc: 0, ev: [[0, .31, .77, E.K.finale, 9, 2]] })).ev[0]; assert.deepEqual(E.finale(e[1], e[2], 9), E.finale(.31, .77, 9)); }   // the same after going through a link
assert.equal(E.nameOf(E.letterKind('q')), 'Q'); assert.equal(E.letterKind('?'), 63); assert.equal(E.letterKind('é'), -1); assert.ok(E.KINDS.length <= E.L0);
for (const [k, f] of Object.entries(E.PICTURES)) { const p = f(); assert.ok(p.length > 40 && p.length < 180, k); assert.ok(p.every(([x, y]) => Math.abs(x) <= 1.4 && Math.abs(y) <= 1.4), k); }
const A = E.merge({ shows: { aaaa: { n: 1, s, t: 5 } } }, { shows: { aaaa: { x: 9 }, bbbb: { n: 2, s, t: 6 }, cccc: { n: 3, s: 'junk' } } }); assert.deepEqual(E.list(A).map(([k]) => k), ['bbbb']);
assert.ok(12 * (2 + 1800) + 60 * 30 < 60000);
console.log('OK', 'finale', f.length, 'ready-made', sh.ev.length, E.lengthOf(sh.ev) / 1000, 's, link', s.length);
