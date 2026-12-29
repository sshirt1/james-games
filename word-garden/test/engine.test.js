// Word Garden engine tests: node word-garden/test/engine.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const W = require('../engine.js');

const words = fs.readFileSync(path.join(__dirname, '..', 'words.txt'), 'utf8');
const everyday = fs.readFileSync(path.join(__dirname, '..', 'everyday.txt'), 'utf8');
const common = fs.readFileSync(path.join(__dirname, '..', W.COMMON_FILE), 'utf8');
const ALL = W.loadWords(words), EVERY = W.loadWords(everyday), COMMON = W.loadWords(common);
const P2 = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }];

// ── word lists: odd words only in All words, no rude words anywhere, everyday ⊂ all
assert.ok(ALL.has('qi') && ALL.has('za') && ALL.has('xu'), 'All words has QI, ZA, XU');
assert.ok(!EVERY.has('qi') && !EVERY.has('za') && !EVERY.has('xu'), 'Everyday words has no QI, ZA, XU');
for (const w of ['cat', 'garden', 'happy', 'jump', 'hello']) assert.ok(EVERY.has(w) && ALL.has(w), w);
for (const w of ['damn', 'crap', 'hell', 'sexy']) assert.ok(!ALL.has(w) && !EVERY.has(w), `${w} is out`);
for (const w of ['class', 'assist', 'hello', 'cocoon', 'title', 'condominium']) assert.ok(ALL.has(w), `${w} stays in`);
for (const w of EVERY) assert.ok(ALL.has(w), `${w} is in both lists`);

// words people know for tricky letters count; spelled-out letters and word-game-only words don't
for (const w of 'java aqua zit zits zen axe zap zapped yum jazzy oats quid lynx wifi emoji'.split(' ')) assert.ok(EVERY.has(w), `${w} is an everyday word`);
for (const w of 'qat aitch cee ess zed eff em mu cs xu qi za cwm vug zax suq'.split(' ')) assert.ok(!EVERY.has(w), `${w} is not an everyday word`);
for (const w of COMMON) assert.ok(EVERY.has(w), `${w} (common) is in Everyday words`);

// ── bonus squares are symmetric and the start is in the middle
for (const L of ['small', 'big']) {
  const n = W.LAYOUTS[L].n, m = W.bonusMap(L);
  assert.strictEqual(m[(n >> 1) * n + (n >> 1)], W.BONUS.START);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    assert.strictEqual(m[r * n + c], m[c * n + r], 'mirror');
    assert.strictEqual(m[r * n + c], m[(n - 1 - r) * n + c], 'flip');
  }
}

// ── a new game deals 7 tiles each and keeps the rest in the bag
const s0 = W.newGame({ layout: 'small', words: 'all', players: P2, rand: W.rng(1) });
const total = Object.values(W.LAYOUTS.small.tiles).reduce((a, b) => a + b, 0);
assert.strictEqual(s0.racks[0].length, 7);
assert.strictEqual(s0.bag.length + 14, total);
assert.strictEqual(s0.words, 'all');

// ── checking moves
const n = s0.n, mid = 5 * n + 5;
const at = (r, c) => r * n + c;
const word = (r, c, w, dir = 'h') => [...w].map((ch, k) => ({ i: dir === 'h' ? at(r, c + k) : at(r + k, c), ch }));
let e = W.evaluate(s0, word(5, 0, 'CAT'), ALL);
assert.ok(!e.ok && /⭐/.test(e.error), 'first word must cover the start');
e = W.evaluate(s0, word(5, 4, 'CAT'), ALL);
assert.ok(e.ok, e.error);
assert.strictEqual(e.words[0].w, 'CAT');
// C(4)+A(1, on 2L at (5,4)? no) + T: work it out from the map
const bon = W.bonusMap('small');
const val = (i, ch) => W.VALUES[ch] * (bon[i] === 1 ? 2 : bon[i] === 2 ? 3 : 1);
let mult = 1; for (const p of word(5, 4, 'CAT')) mult *= bon[p.i] === 3 ? 2 : bon[p.i] === 4 ? 3 : 1;
assert.strictEqual(e.score, word(5, 4, 'CAT').reduce((t, p) => t + val(p.i, p.ch), 0) * mult);
assert.ok(!W.evaluate(s0, word(5, 4, 'CXT'), ALL).ok, 'not a word');
assert.ok(!W.evaluate(s0, [{ i: at(5, 5), ch: 'A' }, { i: at(6, 6), ch: 'T' }], ALL).ok, 'one line');
assert.ok(!W.evaluate(s0, [{ i: at(5, 4), ch: 'A' }, { i: at(5, 6), ch: 'T' }], ALL).ok, 'no gaps');
assert.ok(W.evaluate(s0, word(5, 5, 'QI'), ALL).ok && !W.evaluate(s0, word(5, 5, 'QI'), EVERY).ok, 'QI only in All words');

// ── playing: a board with CAT, then a word that must touch
const s1 = { ...s0, racks: ['CATSXYZ', 'HOUSE?E'] };
const s2 = W.play(s1, 0, word(5, 4, 'CAT'), ALL);
assert.strictEqual(s2.turn, 1);
assert.strictEqual(s2.racks[0].length, 7);
assert.ok(s2.board.includes('CAT'));
assert.ok(!W.evaluate(s2, word(1, 1, 'HOUSE'), ALL).ok, 'must touch');
// a blank used as S (lowercase) scores 0 for that letter
const e2 = W.evaluate(s2, [{ i: at(5, 7), ch: 's' }], ALL);
assert.ok(e2.ok && e2.words[0].w === 'CATS');
assert.throws(() => W.play(s2, 0, [{ i: at(5, 7), ch: 'S' }], ALL), /turn/);

// ── using all 7 tiles is a Full Bloom (+35)
const s3 = { ...s0, racks: ['GARDENS', 'AAAAAAA'] };
const e3 = W.evaluate(s3, word(5, 2, 'GARDENS'), ALL);
assert.ok(e3.ok && e3.bingo && e3.score > W.BINGO);

// ── swap, pass, resign and the end of the game
let s = W.swap(s0, 0, s0.racks[0].slice(0, 3), W.rng(2));
assert.strictEqual(s.racks[0].length, 7);
assert.strictEqual(s.bag.length, s0.bag.length);
s = W.pass(s, 1);
for (let k = 0; k < 4; k++) s = W.pass(s, s.turn);
assert.ok(s.over && s.over.reason === 'passes', 'six scoreless turns end a 2-player game');
const r = W.resign(s0, 1);
assert.deepStrictEqual(r.over.winners, [0]);

// ── going out: the bag is empty and a player uses their last tile
const end = { ...s2, bag: '', racks: ['S', 'QZ'], turn: 0 };
const fin = W.play(end, 0, [{ i: at(5, 7), ch: 'S' }], ALL);
assert.strictEqual(fin.over.reason, 'out');
assert.strictEqual(fin.over.adj[1], -(W.VALUES.Q + W.VALUES.Z));
assert.strictEqual(fin.over.adj[0], W.VALUES.Q + W.VALUES.Z);
assert.ok(fin.stats[0].plays >= 1);

// ── the move finder only finds real moves, and the computer finishes whole games
const T = W.buildTrie(common.split('\n').filter(Boolean));
const moves = W.findMoves(s2, s2.racks[1], T);
assert.ok(moves.length > 0);
for (const m of moves.slice(0, 200)) assert.ok(W.evaluate(s2, m.placed, EVERY).ok, m.words.join('/'));
for (const [layout, level] of [['small', 'easy'], ['big', 'smart']]) {
  const rand = W.rng(layout.length);
  let g = W.newGame({ layout, words: 'everyday', players: [{ id: 'x', name: 'X', bot: level }, { id: 'y', name: 'Y', bot: 'smart' }], rand });
  let turns = 0;
  while (!g.over && turns++ < 300) {
    const p = g.turn, mv = W.botMove(g, p, T, g.players[p].bot, rand);
    g = mv.kind === 'play' ? W.play(g, p, mv.placed, EVERY) : mv.kind === 'swap' ? W.swap(g, p, mv.letters, rand) : W.pass(g, p);
  }
  assert.ok(g.over, `${layout} game ends`);
  assert.ok(Math.max(...g.scores) > 50, 'someone scored');
}
console.log('Word Garden engine: all tests passed');
