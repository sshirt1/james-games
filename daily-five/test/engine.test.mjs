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
assert.deepEqual(E.look(['train', 'plant'], 'plant'), { won: true, over: true, n: 2, near: false }); assert.equal(E.look(Array(6).fill('train'), 'plant').n, 7);
assert.ok(E.goodTries(['train', 'plant'], 'plant')); assert.ok(!E.goodTries(['plant', 'train'], 'plant')); assert.ok(!E.goodTries(['zzzzz'], 'plant'));
// 📏 the rules: 🔒 possible words only, 🎯 close counts (James's own example: the word was HAIRY)
assert.equal(E.isWord('hairy') && E.isWord('fairy') && E.isWord('dairy'), true);
assert.deepEqual(E.look(['fairy'], 'hairy', { c: 1 }), { won: true, over: true, n: 1, near: true }); assert.equal(E.look(['fairy'], 'hairy').over, false); assert.equal(E.look(['fairy'], 'hairy', { s: 1 }).over, false);
assert.ok(!E.look(['fudge', 'fairy'], 'hairy', { c: 1 }).won);   // F was already gray: FAIRY couldn't have been the word
assert.ok(E.look(['train', 'fairy'], 'hairy', { c: 1 }).won); assert.ok(E.look(['dairy', 'fairy'], 'hairy', { c: 1 }).won);   // after DAIRY, the first letter could still be F
assert.ok(E.look(['plank'], 'plant', { c: 1 }).near); assert.ok(!E.look(['crane'], 'plant', { c: 1 }).won); assert.ok(!E.look(['plant', 'plank'].slice(1), 'plane', { c: 0 }).won);
assert.ok(E.goodTries(['fairy'], 'hairy', { c: 1 })); assert.ok(!E.goodTries(['fairy', 'dairy'], 'hairy', { c: 1 })); assert.ok(E.goodTries(['fairy', 'dairy'], 'hairy'));
assert.ok(E.goodTries(['train', 'slant'], 'plant', { s: 1 })); assert.ok(!E.goodTries(['train', 'giant'], 'plant', { s: 1 })); assert.ok(!E.goodTries(['train', 'stone'], 'plant', { s: 1 }));
const W = (g, p, w) => E.why(g, p, w);
assert.equal(W('slant', ['train'], 'plant'), null); assert.equal(W('giant', ['train'], 'plant'), 'I isn’t in the word.'); assert.equal(W('stone', ['train'], 'plant'), 'A has to stay in spot 3.'); assert.equal(W('chaos', ['train'], 'plant'), 'Use the T. It’s in the word!'); assert.equal(W('slart', ['train'], 'plant'), 'R isn’t in the word.');
assert.equal(W('peach', ['train'], 'plant'), 'Use the T. It’s in the word!'); assert.equal(W('tease', ['tiger'], 'eject'), 'T can’t go in spot 1.');
assert.equal(W('eager', ['eerie'], 'there'), 'E has to stay in spot 5.');
// fits() agrees with why(), and the answer always fits; close() is only ever one letter off
for (let i = 0; i < 3000; i++) {
  const any = () => E.ANSWERS[Math.floor(Math.random() * E.ANSWERS.length)], w = any(), p = [any(), any()], g = any();
  assert.equal(E.fits(g, p, w), E.why(g, p, w) === null); assert.ok(E.fits(w, p, w)); assert.equal(E.why(w, p, w), null);
  if (E.why(g, p, w)) assert.notEqual(E.why(g, p, w), 'That can’t be the word, from what you know.', `${g} ${p} ${w}`);
  if (E.close(g, p, w)) assert.equal([...g].filter((c, j) => c !== w[j]).length, 1);
}
const R = (n, t) => ({ n, t }); assert.equal(E.winner([[R(3, 9), R(4, 1)]]), 0); assert.equal(E.winner([[R(4, 9), R(4, 1)]]), 1); assert.equal(E.winner([[R(4, 1), R(4, 1)]]), -1);
const t = E.shareText(3, ['train', 'plant'], 'plant', 4, 'u'); assert.ok(!/plant|train/i.test(t)); assert.match(t, /2 of 6 · 🔥 4\n🟠⚪🟣⚪🟠\n🟣🟣🟣🟣🟣\nu$/);
console.log(`ok: ${E.ANSWERS.length} daily words, the last on ${E.dateOf(E.ANSWERS.length).toDateString()}`);
