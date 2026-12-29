// Rules checks: node word-shake/test/engine.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const E = require('../engine.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'word-garden', f), 'utf8');
let t0 = Date.now();
const everyday = new E.Dict(read('everyday.txt'));
const common = new E.Dict(read('common.txt'));
const all = new E.Dict(read('words.txt'));
console.log(`word lists: ${everyday.size} everyday, ${all.size} all (${Date.now() - t0} ms)`);

// dictionary
assert(everyday.has('cat') && !everyday.has('catz') && everyday.hasPrefix('ca') && !everyday.hasPrefix('qzx'));
assert(all.has('qi') && !everyday.has('qi'));

// a known grid
//  c a t s
//  o d o g
//  qu i e n
//  r u n s
const g = ['c', 'a', 't', 's', 'o', 'd', 'o', 'g', 'qu', 'i', 'e', 'n', 'r', 'u', 'n', 's'];
assert.deepStrictEqual(E.findPath(g, 4, 'cat'), [0, 1, 2]);
assert.deepStrictEqual(E.findPath(g, 4, 'cats'), [0, 1, 2, 3]);
assert.strictEqual(E.findPath(g, 4, 'cast'), null);   // s isn't next to the a
assert.strictEqual(E.findPath(g, 4, 'tat'), null);    // only one t (a square once per word)
assert(E.findPath(g, 4, 'quid'));                     // QU is one square
assert(E.validPath(g, 4, [0, 1, 2]) && !E.validPath(g, 4, [0, 2]) && !E.validPath(g, 4, [0, 1, 0]));
const sol = E.solve(g, 4, everyday, 3);
assert(sol.has('cat') && sol.has('cats') && sol.has('dog') && !sol.has('at'));
for (const [w, p] of sol) assert.strictEqual(E.wordOf(g, p), w, w);
assert.strictEqual(E.points('cat'), 1); assert.strictEqual(E.points('cats'), 2); assert.strictEqual(E.points('happen'), 4);

// random grids have plenty of words, and are quick to make
for (const size of [4, 5, 6]) {
  t0 = Date.now();
  let min = 1e9;
  for (let i = 0; i < 20; i++) { const gr = E.makeGrid(size, common, { seed: 'x' + size + i }); assert.strictEqual(gr.length, size * size); min = Math.min(min, E.solve(gr, size, everyday).size); }
  console.log(`${size}x${size}: fewest everyday words in 20 grids ${min}, ${((Date.now() - t0) / 20).toFixed(0)} ms per grid`);
  assert(min >= (size === 4 ? 15 : 40));
}
assert.deepStrictEqual(E.makeGrid(4, everyday, { seed: 'same' }), E.makeGrid(4, everyday, { seed: 'same' }));

// a whole game: 2 people and a computer
const S = E.newGame({ players: [{ name: 'Ann' }, { name: 'Ben' }, { name: 'Robo', kind: 'bot', level: 'hard' }], cfg: { rounds: 3 } });
for (let r = 1; r <= 3; r++) {
  E.startRound(S, { list: everyday, common }, 1000);
  assert.strictEqual(S.phase, 'play');
  const words = [...E.solve(S.grid, 4, everyday).keys()];
  assert(words.length > 5);
  assert.strictEqual(E.addWord(S, 0, words[0], everyday), null);
  assert.strictEqual(E.addWord(S, 0, words[0], everyday), 'again');
  assert.strictEqual(E.addWord(S, 1, words[0], everyday), null);   // both found it: crossed out
  assert.strictEqual(E.addWord(S, 1, words[1], everyday), null);   // only Ben
  assert.strictEqual(E.addWord(S, 1, 'zz', everyday), 'short');
  assert.strictEqual(E.addWord(S, 1, 'qqqq', everyday), 'grid');
  E.botTick(S, S.goAt + 5000);
  E.score(S, everyday);
  const L = S.last;
  const a = L.words[0].find((x) => x.w === words[0]);
  assert.strictEqual(a.pts, 0); assert.deepStrictEqual(a.by.includes(1), true);
  const b = L.words[1].find((x) => x.w === words[1]);
  if (!S.found[2].includes(words[1])) assert.strictEqual(b.pts, E.points(words[1]));
  assert(S.found[2].length > 0, 'the computer found words');
  assert(L.missed.length > 0);
  assert.strictEqual(L.roundPts.reduce((s, x) => s + x, 0), L.words.flat().reduce((s, x) => s + x.pts, 0));
}
assert.strictEqual(S.phase, 'over');
assert(S.winners.length >= 1);
assert.deepStrictEqual(E.places({ scores: [5, 9, 5] }), [2, 1, 2]);

// "both score"
const S2 = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { cancel: false, rounds: 1 } });
E.startRound(S2, { list: everyday }, 0);
const w2 = [...E.solve(S2.grid, 4, everyday).keys()][0];
E.addWord(S2, 0, w2, everyday); E.addWord(S2, 1, w2, everyday);
E.score(S2, everyday);
assert.strictEqual(S2.last.roundPts[0], E.points(w2));
assert.strictEqual(S2.phase, 'over');
// "only-you ×2": shared words score normally, words only one player found score double
const S3 = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { same: 'double', rounds: 1 } });
assert.strictEqual(S3.cfg.same, 'double'); assert.strictEqual(S3.cfg.cancel, false);
E.startRound(S3, { list: everyday }, 0);
const w3 = [...E.solve(S3.grid, 4, everyday).keys()];
E.addWord(S3, 0, w3[0], everyday); E.addWord(S3, 1, w3[0], everyday); E.addWord(S3, 0, w3[1], everyday);
E.score(S3, everyday);
assert.strictEqual(S3.last.roundPts[0], E.points(w3[0]) + 2 * E.points(w3[1]));
assert.strictEqual(S3.last.roundPts[1], E.points(w3[0]));
assert(S3.last.words[0].find((x) => x.w === w3[1]).double);
// older settings with only `cancel`
assert.strictEqual(E.cleanCfg({ cancel: false }).same, 'both');
assert.strictEqual(E.cleanCfg({ cancel: true }).same, 'cross');
assert.strictEqual(E.cleanCfg({ same: 'nope' }).same, 'cross');
console.log('All Word Shake rules checks passed ✅');
