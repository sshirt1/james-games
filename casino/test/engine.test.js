// Run: node casino/test/engine.test.js
const E = require('../engine.js');
const assert = require('assert');
const C = (id) => ({ r: id.slice(0, -1), s: id.slice(-1), id });
const card = (st, id) => ({ kind: 'card', id: 't' + id, card: C(id) });

// shapes
assert(E.canPartition([5, 3, 4, 4], 8));
assert(!E.canPartition([5, 4], 8));
assert(E.captureOK(C('8H'), [card(0, '5S'), card(0, '3D')]));
assert(E.captureOK(C('8H'), [card(0, '5S'), card(0, '3D'), card(0, '8C')]));
assert(!E.captureOK(C('8H'), [card(0, '5S'), card(0, '4D')]));
assert(E.captureOK(C('QH'), [card(0, 'QS')]));
assert(!E.captureOK(C('QH'), [card(0, 'QS'), card(0, 'QD')]));
// build 3 on 5 = 8 holding an 8
assert.deepStrictEqual(E.buildOptions(C('3H'), [card(0, '5S')], [C('3H'), C('8C')]).map((o) => o.value), [8]);
// no 8 in hand
assert.deepStrictEqual(E.buildOptions(C('3H'), [card(0, '5S')], [C('3H'), C('9C')]), []);
// double build: 3 on 5 plus a loose 8
const o = E.buildOptions(C('3H'), [card(0, '5S'), card(0, '8D')], [C('3H'), C('8C')]);
assert(o[0].value === 8 && o[0].multi);
// 4 on 4 holding another 4 => double build of 4
assert(E.buildOptions(C('4H'), [card(0, '4S')], [C('4H'), C('4C')])[0].value === 4);
// raise a build of 6 with a 2 to 8
const b6 = { kind: 'build', id: 'b1', cards: [C('2C'), C('4C')], value: 6, multi: false, owner: 1 };
assert(E.buildOptions(C('2H'), [b6], [C('2H'), C('8C')])[0].value === 8);
// can't raise a double build
assert.deepStrictEqual(E.buildOptions(C('2H'), [{ ...b6, multi: true }], [C('2H'), C('8C')]), []);

// full random games, all levels, 2–4 players: cards are never lost and games end
let rngSeed = 1; const rng = () => ((rngSeed = (rngSeed * 16807) % 2147483647) / 2147483647);
const wins = {};
for (let g = 0; g < 120; g++) {
  const n = 2 + (g % 3);
  const lv = ['easy', 'medium', 'hard'];
  const players = Array.from({ length: n }, (_, k) => ({ name: 'P' + k, ai: lv[(k + g) % 3] }));
  const st = E.newGame({ players, target: 21, rng });
  let turns = 0;
  while (st.phase !== 'over') {
    if (st.phase === 'handover') { E.nextHand(st, rng); continue; }
    const p = st.turn;
    const mv = E.chooseMove(st, p, st.players[p].ai, rng);
    E.apply(st, p, mv);
    const total = st.deck.length + st.hands.flat().length + st.table.flatMap(E.itemCards).length + st.piles.flat().length;
    if (st.phase === 'play') assert.strictEqual(total, 52, 'cards lost');
    assert(++turns < 5000);
  }
  if (n === 2) { const w = st.players[st.winner].ai; wins[w] = (wins[w] || 0) + 1; }
  assert(st.history.every((h) => h.reduce((a, b) => a + b, 0) <= 11));
}
console.log('ok, 2-player wins by level:', wins);
