// node daily-five/test/engine.test.mjs
import assert from 'node:assert/strict'; import * as E from '../engine.js'; import { MORE } from '../guesses.js';
const m = (g, w) => E.marks(g, w).join('');
assert.equal(m('train', 'plant'), '10201'); assert.equal(m('giant', 'plant'), '00222'); assert.equal(m('eerie', 'there'), '10102');
assert.equal(m('allay', 'llama'), '12110'); assert.equal(m('sassy', 'glass'), '11020'); assert.equal(m('speed', 'abide'), '00101'); assert.equal(m('geese', 'eject'), '01200');
assert.equal(m('level', 'lemon'), '22000'); assert.equal(m('eject', 'geese'), '10200');
for (let i = 0; i < 5000; i++) { const [g, w] = [0, 0].map(() => E.ANSWERS[Math.floor(Math.random() * E.ANSWERS.length)]), k = E.marks(g, w); for (const c of new Set(g)) { const has = [...w].filter((x) => x === c).length, said = [...g].filter((x, j) => x === c && k[j]).length; assert.equal(said, Math.min(has, [...g].filter((x) => x === c).length)); } for (let j = 0; j < 5; j++) assert.equal(k[j] === 2, g[j] === w[j]); }
assert.equal(new Set(E.ANSWERS).size, E.ANSWERS.length); assert.ok([...E.ANSWERS, ...MORE].every((w) => /^[a-z]{5}$/.test(w))); assert.ok(!MORE.some((w) => E.ANSWERS.includes(w)));
assert.equal(E.dayNumber(new Date(2026, 11, 28, 23, 59)), 1); assert.equal(E.dayNumber(new Date(2026, 11, 29)), 2); assert.equal(E.dayNumber(new Date(2027, 2, 15)), 78);
for (let i = 0; i < 300; i++) { const p = E.pick(5, 100); assert.equal(new Set(p).size, 5); for (let n = 93; n <= 107; n++) assert.ok(!p.includes(E.answer(n))); }
assert.deepEqual(E.stats({ 1: 3, 2: 7, 3: 4, 4: 2 }, 5), { now: 2, best: 2, games: 4, won: 3, avg: 4, spread: [0, 1, 1, 1, 0, 0, 1] }); assert.equal(E.stats({ 4: 2, 5: 7 }, 5).now, 0); assert.equal(E.stats({}, 5).avg, null);
assert.deepEqual(E.look(['train', 'plant'], 'plant'), { won: true, over: true, n: 2 }); assert.equal(E.look(Array(6).fill('train'), 'plant').n, 7);
assert.ok(E.goodTries(['train', 'plant'], 'plant')); assert.ok(!E.goodTries(['plant', 'train'], 'plant')); assert.ok(!E.goodTries(['zzzzz'], 'plant'));
const R = (n, t) => ({ n, t }); assert.equal(E.winner([[R(3, 9), R(4, 1)]]), 0); assert.equal(E.winner([[R(4, 9), R(4, 1)]]), 1); assert.equal(E.winner([[R(4, 1), R(4, 1)]]), -1);
const t = E.shareText(3, ['train', 'plant'], 'plant', 4, 'u'); assert.ok(!/plant|train/i.test(t)); assert.match(t, /2 of 6 · 🔥 4\n🟠⚪🟣⚪🟠\n🟣🟣🟣🟣🟣\nu$/);
console.log(`ok: ${E.ANSWERS.length} daily words, the last on ${E.dateOf(E.ANSWERS.length).toDateString()}`);
