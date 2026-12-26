// node cube-coach/test/engine.test.js   Plays whole cubes: a pretend player with a really mixed cube answers the
// coach's questions by looking at it and does the turns. Every cube must end up solved.
import assert from 'node:assert';
import * as E from '../engine.js';
const { at, turn, turnAll, seq, SOLVED, PLACES, MATES, middle } = E;
const same = (a, b) => a.every((x, i) => x === b[i]);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// turns
for (const m of 'UDFBRLxyz') { assert(same(turnAll(SOLVED, [m, m, m, m]), SOLVED)); assert(same(turnAll(SOLVED, [m, m + "'"]), SOLVED)); assert(same(turnAll(SOLVED, [m, m]), turn(SOLVED, m + '2'))); }
assert.equal(turn(SOLVED, 'U')[at(-1, 1, 1, 'L')], 'F', 'U sends the front row to the left');
assert.equal(turn(SOLVED, 'R')[at(1, 1, 0, 'U')], 'F', 'R sends the front up');
assert.equal(turn(SOLVED, 'F')[at(1, 0, 1, 'R')], 'U', 'F sends the top to the right');
let six = SOLVED; for (let i = 0; i < 6; i++) six = turnAll(six, seq("R U R' U'")); assert(same(six, SOLVED), 'six times the famous trick');
assert(!six.some((c) => c === undefined));

const fits = (col, real) => col.every((c, i) => c === null || c === real[i]);
const stat = {};
const note = (k, v) => { (stat[k] ||= []).push(v); };
const N = +process.argv[2] || 1500;
for (let g = 0; g < N; g++) {
  let real = turnAll(SOLVED, E.scramble(rnd)), col = E.known(1), taps = 0, total = 0;
  const go = (moves) => { assert(moves, 'found a way'); for (const m of moves) { assert(m[0] !== 'B', 'never turns the hidden back'); real = turn(real, m); col = turn(col, m); } total += moves.length; assert(fits(col, real), 'the picture matches the real cube'); };
  for (let s = 1; s <= 3; s++) {
    if (s === 3) go(['z2']);
    for (let cs; (cs = E.nextPiece(col, s));) {
      const c = E.askColor(cs), spots = E.spotsFor(col, s);
      const where = spots.filter((i) => real[i] === c && MATES[i].every((j) => cs.includes(real[j])));
      assert.equal(where.length, 1, 'the piece is at exactly one of the spots offered');
      taps++; col = E.placePiece(col, cs, c, where[0]); assert(fits(col, real), 'one tap fills in the whole piece');
      const moves = E.solvePiece(col, s, cs); go(moves); note('piece' + s, moves.length); assert(E.isHome(col, cs));
    }
    assert(fits(E.known(s + 1, middle(col, 'F')).map((c, i) => (s === 2 ? null : c)), real));
  }
  // yellow plus
  const lit = () => ['0,1', '1,0', '0,-1', '-1,0'].filter((k) => { const [x, z] = k.split(',').map(Number); return real[at(x, 1, z, 'U')] === 'D'; });
  assert(lit().length % 2 === 0); taps++;
  let shape = lit().length === 0 ? 'dot' : lit().length === 4 ? 'plus' : (lit().includes('0,1') === lit().includes('0,-1')) ? 'line' : 'corner';
  let spins = 0; while (!E.SHAPES[shape].on.every((p) => lit().includes(p.join()))) { real = turn(real, 'y'); col = turn(col, 'y'); assert(++spins < 4); }
  go(E.SHAPES[shape].moves); assert.equal(lit().length, 4, shape + ' makes the plus');
  // sides, then corners
  for (const s of [5, 6]) {
    col = E.known(s, middle(col, 'F')); assert(fits(col, real));
    for (;;) {
      const q = E.nextAsk(col, s); assert(!q.stuck);
      if (q.col) { col = q.col; break; }
      if (q.spin) { go([q.spin]); continue; }
      assert(q.options.includes(real[q.place])); taps++; col = col.slice(); col[q.place] = real[q.place];
    }
    assert(fits(col, real), 'worked out the rest right');
    const t = Date.now(), moves = E.solveTop(col, s); note('ms' + s, Date.now() - t); go(moves); note('top' + s, moves.length);
  }
  assert(PLACES.every((q, i) => real[i] === middle(real, q.f)), 'solved!');
  note('taps', taps); note('moves', total);
}
for (const [k, v] of Object.entries(stat)) console.log(k.padEnd(8), 'average', (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1), 'most', Math.max(...v));
// a corner twisted by hand can't be right: the picker never offers it, and the leftovers still add up
assert.equal(E.ways(E.known(5), 5).length, 24); assert.equal(E.ways(E.known(6), 6).length, 324);
console.log(`ok: ${N} mixed-up cubes solved`);
