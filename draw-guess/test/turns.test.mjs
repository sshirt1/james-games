// Checks the take-turns rules (turns.js): node draw-guess/test/turns.test.mjs
import assert from 'node:assert/strict';
import * as T from '../turns.js';
import { createRequire } from 'node:module';
const words = createRequire(import.meta.url)('../words.js');
const COLORS = ['#212529', '#e03131', '#f76707', '#fcc419', '#2f9e44', '#1c7ed6', '#7048e8', '#e64980', '#8d5524', '#ffffff', '#868e96'];
let n = 0; const ok = (name, f) => { f(); n++; console.log('✓', name); };

ok('the word is scrambled and comes back', () => {
  for (const w of ['cat', 'ice cream', 'hide and seek', 'brain freeze']) { const x = T.hide(w, 'k3y9'); assert.notEqual(x, w); assert.equal(T.show(x, 'k3y9'), w); }
  const S = T.sendDrawing(T.fresh('easy'), 0, 'rainbow', [[0, 12, 1, 2, 3, 4]]);
  assert.ok(!JSON.stringify(S).includes('rainbow')); assert.equal(T.wordOf(S), 'rainbow');
});

ok('pack keeps only what shows after the last clear, with fills pointing at the right stroke', () => {
  const st = [{ c: COLORS[1], w: 12, p: [0, 0, 10, 10] }, { clear: true }, { c: COLORS[2], w: 5, p: [5, 5, 50, 5, 100, 5, 100, 100] }, { fill: 2, c: COLORS[3] }, { fill: -1, c: COLORS[4] }];
  const p = T.pack(st, COLORS), back = T.unpack(p, COLORS);
  assert.equal(back.length, 3); assert.equal(back[0].c, COLORS[2]); assert.deepEqual(back[1], { fill: 0, c: COLORS[3] }); assert.deepEqual(back[2], { fill: -1, c: COLORS[4] });
  assert.ok(T.blank(T.pack([{ c: COLORS[0], w: 5, p: [1, 1, 2, 2] }, { clear: true }], COLORS)));
  assert.ok(!T.blank(p));
});

ok('simplify drops points on a straight line and keeps corners', () => {
  const line = []; for (let i = 0; i <= 100; i++) line.push(i * 5, 100);
  assert.deepEqual(T.simplify(line, 1.2), [0, 100, 500, 100]);
  const corner = [0, 0, 50, 0, 100, 0, 100, 50, 100, 100];
  assert.deepEqual(T.simplify(corner, 1.2), [0, 0, 100, 0, 100, 100]);
});

ok('a huge drawing is squeezed under the limit', () => {
  const p = []; for (let i = 0; i < 20000; i++) p.push(400 + Math.round(300 * Math.sin(i / 3)), 300 + Math.round(250 * Math.cos(i / 7)));
  const packed = T.pack([{ c: COLORS[0], w: 12, p }], COLORS);
  assert.ok(T.pointsIn(packed) <= 7000, `points: ${T.pointsIn(packed)}`);
  assert.ok(JSON.stringify(packed).length < 120000);
});

ok('a whole back and forth: guess, streak, points, misses', () => {
  let S = T.fresh('medium'); assert.equal(T.step(S, 0, true), 'draw');
  S = T.sendDrawing(S, 0, 'lighthouse', [[0, 12, 1, 1, 9, 9]]);
  assert.equal(T.step(S, 1, true), 'guess'); assert.equal(T.step(S, 0, false), 'wait');
  S = T.startGuess(S, 1000); assert.equal(S.d.t0, 1000); assert.equal(T.used(S, 13000), 12000);
  assert.equal(T.startGuess(S, 5000).d.t0, 1000, 'the clock never restarts');
  S = T.finishGuess(S, true, 12000);
  assert.equal(S.d, undefined); assert.equal(S.st, 1); assert.equal(S.best, 1); assert.equal(S.ok, 1); assert.equal(S.tr, 1); assert.equal(S.pts, T.worth(12000));
  assert.equal(S.last.w, 'lighthouse'); assert.equal(S.last.by, 0); assert.deepEqual(S.u, ['lighthouse']);
  assert.equal(T.step(S, 1, true), 'draw', 'after guessing, the guesser draws');
  S = T.finishGuess(T.sendDrawing(S, 1, 'mermaid', [[0, 5, 1, 1]]), true, 3000); assert.equal(S.st, 2); assert.equal(S.best, 2);
  S = T.finishGuess(T.sendDrawing(S, 0, 'rocket', [[0, 5, 1, 1]]), false, 60000); assert.equal(S.st, 0); assert.equal(S.best, 2); assert.equal(S.tr, 3); assert.equal(S.ok, 2);
  assert.equal(S.h.length, 3); assert.equal(S.h[2].ok, false);
});

ok('points go from 10 down to 2 over the minute', () => {
  assert.equal(T.worth(0), 10); assert.equal(T.worth(4000), 10); assert.equal(T.worth(59999), 3); assert.ok(T.worth(60000) >= 2);
  for (let t = 0; t < 60000; t += 500) assert.ok(T.worth(t) >= T.worth(t + 500));
});

ok('hints: blanks first, then at most half the letters', () => {
  assert.deepEqual(T.blanksAt('ice cream', 0), [null, null, null, ' ', null, null, null, null, null]);
  assert.equal(T.blanksAt('cat', 50000).filter((x) => x && x !== ' ').length, 1);
  assert.equal(T.blanksAt('lighthouse', 31000).filter((x) => x && x !== ' ').length, 1);
  assert.equal(T.blanksAt('lighthouse', 46000).filter((x) => x && x !== ' ').length, 2);
  assert.equal(T.blanksAt('ox', 59000).filter((x) => x && x !== ' ').length, 1);
});

ok('guesses: spelling, spaces and capitals, so close', () => {
  assert.equal(T.checkGuess('ice cream', 'Ice-Cream'), 'right'); assert.equal(T.checkGuess('ice cream', 'icecream'), 'right');
  assert.equal(T.checkGuess('rainbow', 'rainbo'), 'close'); assert.equal(T.checkGuess('rainbow', 'rianbow'), 'close');
  assert.equal(T.checkGuess('cat', 'bat'), 'wrong'); assert.equal(T.checkGuess('rainbow', 'sun'), 'wrong'); assert.equal(T.checkGuess('cat', ''), 'wrong');
});

ok('word choices skip words already drawn', () => {
  const used = words.easy.slice(0, words.easy.length - 3);
  for (let i = 0; i < 20; i++) { const c = T.choices(words, 'easy', used); assert.equal(c.length, 3); for (const w of c) assert.ok(!used.includes(w)); }
  assert.equal(new Set(T.choices(words, 'mix', [])).size, 3);
  assert.equal(T.choices(words, 'easy', words.easy).length, 3, 'all used: starts over');
});

ok('a saved game stays small', () => {
  const p = []; for (let i = 0; i < 3000; i++) p.push(i % 800, (i * 7) % 600);
  let S = T.fresh('easy');
  for (let i = 0; i < 40; i++) { S = T.sendDrawing(S, i % 2, words.easy[i], T.pack([{ c: COLORS[0], w: 12, p }], COLORS)); S = T.finishGuess(S, i % 3 > 0, 9000); }
  S = T.sendDrawing(S, 0, 'cat', T.pack([{ c: COLORS[0], w: 12, p }], COLORS));
  assert.ok(JSON.stringify(S).length < 200000, `${JSON.stringify(S).length} bytes`); assert.ok(S.h.length <= 12);
});
console.log(`${n} checks passed`);
