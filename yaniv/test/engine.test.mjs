// Yaniv engine tests: node yaniv/test/engine.test.mjs
// Mostly about when the computer players call Yaniv. Their choices use random guesses about
// the other hands, so each situation is tried several times and must come out the same.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Y = createRequire(import.meta.url)('../engine.js');

const C = (r, s) => s * 13 + r - 1;   // rank 1 (A) to 13 (K), suit 0 ♠ 1 ♥ 2 ♦ 3 ♣
const K = 13, A = 1;
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('✓', name); }

// A round in the middle: everyone has played, it's the last seat's turn.
function state({ hands, last, known, scores, opts, turns = 10, cur }) {
  const S = Y.newGame(hands.map((h, i) => ({ name: 'P' + i, ai: true, level: 'hard' })), { limit: 7, assaf: 30, ...opts });
  S.players.forEach((p, i) => { p.hand = Y.sortHand(hands[i]); p.score = scores ? scores[i] : 0; });
  const used = new Set([...hands.flat(), ...last]);
  S.last = last.slice(); S.pile = [];
  S.deck = [...Array(54).keys()].filter((c) => !used.has(c));
  S.known = known || hands.map(() => []);
  S.turns = turns; S.cur = cur == null ? hands.length - 1 : cur; S.phase = 'play'; S.lastMove = { seat: 0 };
  return S;
}
function calls(S, level, tries = 8) {
  let n = 0;
  for (let i = 0; i < tries; i++) if (Y.chooseMove(S, S.cur, level).t === 'yaniv') n++;
  return n / tries;
}

test('the rules: a tie is an Assaf, the lowest catches, ties go to the left of the caller', () => {
  assert.equal(Y.findAssaf([10, 10], 1), 0);
  assert.equal(Y.findAssaf([11, 10], 1), null);
  assert.equal(Y.findAssaf([5, 3, 3, null], 0), 1);
  assert.equal(Y.findAssaf([5, 4, 3, 3], 0), 2);
  assert.equal(Y.findAssaf([5, 4, null, 3], 1), 3);
});

// James's game: he had one card (a King), Bolt had a 10, the limit was 10, and James had just
// thrown an Ace. Calling can't win (any single card is 10 or less), and taking the Ace makes
// Bolt's hand 1 for next turn.
const shot = (known) => state({ hands: [[C(K, 3)], [C(10, 1)]], last: [C(A, 2)], known, opts: { limit: 10 } });

test('screenshot: Hard and Medium don\'t call 10 against one card, and take the Ace', () => {
  for (const level of ['hard', 'medium']) {
    for (const known of [undefined, [[C(K, 3)], []]]) {
      const S = shot(known);
      assert.equal(calls(S, level), 0, level);
      const m = Y.chooseMove(S, 1, level);
      assert.deepEqual(m.cards, [C(10, 1)]);
      assert.equal(m.take, C(A, 2));
    }
  }
});

test('a sure Assaf is never called, even with nothing good to pick up', () => {
  const S = state({ hands: [[C(K, 3)], [C(10, 1)]], last: [C(9, 2)], opts: { limit: 10 } });
  assert.equal(calls(S, 'hard'), 0);
  assert.equal(calls(S, 'medium'), 0);
});

test('Hard won\'t call when it saw the other player pick up lower cards', () => {
  // P0 took the A♥ and 2♦ from the pile: 3 points. Bolt has 5.
  const S = state({ hands: [[C(A, 1), C(2, 2)], [C(2, 0), C(3, 1)]], last: [C(9, 2)], known: [[C(A, 1), C(2, 2)], []] });
  assert.equal(calls(S, 'hard'), 0);
});

test('a hand nobody can beat is called', () => {
  const S = state({ hands: [[C(5, 0), C(8, 1), C(12, 2), C(3, 3), C(9, 0)], [C(A, 1)]], last: [C(K, 2)] });
  assert.equal(calls(S, 'hard'), 1);
  assert.equal(calls(S, 'medium'), 1);
});

test('a low hand against big hands is called', () => {
  const S = state({
    hands: [[C(5, 0), C(8, 1), C(12, 2), C(3, 3), C(9, 0)], [C(6, 0), C(7, 2), C(11, 3), C(2, 2), C(10, 0)], [C(3, 1), C(4, 2)]],
    last: [C(K, 2)],
  });
  assert.equal(calls(S, 'hard'), 1);
});

test('Hard is more careful when an Assaf would put it out of the game', () => {
  const at = (score) => state({ hands: [[C(5, 0), C(8, 1), C(4, 3)], [C(3, 0), C(3, 1)]], last: [C(K, 2)], scores: [0, score], opts: { out: 100 } });
  const safe = Y.callOdds(at(0), 1, 'hard', 600), risky = Y.callOdds(at(90), 1, 'hard', 600);
  assert.ok(risky.now < safe.now - 5, `${risky.now} vs ${safe.now}`);
  assert.equal(calls(at(90), 'hard'), 0);
});

test('Easy still calls whenever it can (so it can be caught)', () => {
  assert.equal(calls(shot(), 'easy'), 1);
});

test('online stand-ins and timed-out turns (Medium) make legal moves for a whole game', () => {
  for (let g = 0; g < 5; g++) {
    const S = Y.newGame([0, 1, 2].map((i) => ({ name: 'P' + i, ai: true, level: ['easy', 'medium', 'hard'][i] })), {});
    for (let i = 0; i < 5000 && S.phase !== 'over'; i++) {
      if (S.phase === 'roundEnd') { Y.apply(S, 0, { t: 'next' }); continue; }
      const err = Y.apply(S, S.cur, Y.chooseMove(S, S.cur, S.players[S.cur].level));
      assert.equal(err, null, err);
    }
    assert.equal(S.phase, 'over');
  }
});

console.log(`\n${passed} tests passed`);
