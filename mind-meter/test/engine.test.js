// Rules checks for Mind Meter: node mind-meter/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const cfg = { mode: 'solo', clueTime: 60, guessTime: 30, laps: 1 };
const game = (k = 4, extra = {}) => E.newGame({ players: Array.from({ length: k }, (_, i) => ({ name: 'P' + i })), cfg: { ...cfg, ...extra } });

t('lots of cards, no repeats, ends are different', () => {
  assert(E.CARDS.length >= 150);
  const key = (c) => c.map((x) => x.toLowerCase()).join('|');
  assert.strictEqual(new Set(E.CARDS.map(key)).size, E.CARDS.length);
  for (const c of E.CARDS) { assert.strictEqual(c.length, 2); assert.notStrictEqual(c[0].toLowerCase(), c[1].toLowerCase()); }
});

t('points by distance', () => {
  assert.strictEqual(E.pointsFor(50, 50), 4);
  assert.strictEqual(E.pointsFor(54, 50), 4);
  assert.strictEqual(E.pointsFor(45, 50), 3);
  assert.strictEqual(E.pointsFor(67, 50), 2);
  assert.strictEqual(E.pointsFor(25, 50), 1);
  assert.strictEqual(E.pointsFor(24, 50), 0);
});

t('clue givers take turns, skipping people who are away', () => {
  const S = game(3, { laps: 2 });
  assert.strictEqual(S.total, 6);
  E.startTurn(S, 0); assert.strictEqual(S.giver, 0);
  assert(S.target >= 5 && S.target <= 95);
  assert(S.card.left && S.card.right);
  S.phase = 'reveal'; E.next(S, 0, [1]); assert.strictEqual(S.giver, 2);
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.giver, 2);
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.giver, 0);
});

t('only the clue giver changes the card and gives the clue', () => {
  const S = game();
  E.startTurn(S, 1000);
  assert(E.newCard(S, 1));
  const before = S.card.i;
  assert.strictEqual(E.newCard(S, 0), null);
  assert.notStrictEqual(S.card.i, before);
  assert(E.ownCard(S, 0, 'Cats', ' cats '), 'ends must differ');
  assert.strictEqual(E.ownCard(S, 0, '  Grandma  ', 'Rock star'), null);
  assert.deepStrictEqual([S.card.left, S.card.right, S.card.own], ['Grandma', 'Rock star', true]);
  assert(E.giveClue(S, 1, 'hi'));
  assert(E.giveClue(S, 0, '   '));
  assert.strictEqual(E.giveClue(S, 0, '  a  karaoke   night ', 1000), null);
  assert.strictEqual(S.clue, 'a karaoke night');
  assert.strictEqual(S.phase, 'guess');
  assert.strictEqual(S.endsAt, 1000 + 30000);
});

t('solo: each guesser scores, the clue giver gets the average', () => {
  const S = game(4);
  E.startTurn(S, 0); S.target = 50; E.giveClue(S, 0, 'warm', 0);
  assert(E.guess(S, 0, 50), 'clue giver can’t guess');
  assert(E.move(S, 1, 50), 'no shared needle in solo');
  E.guess(S, 1, 52); E.guess(S, 2, 62); E.guess(S, 3, 150);
  assert.strictEqual(S.guesses[3], 100);
  assert(E.allGuessed(S));
  E.guess(S, 3, null);
  assert(!E.allGuessed(S));
  assert(E.allGuessed(S, [3]));
  E.reveal(S, []);
  // 1: 4, 2: 2 (12 away), 3: no guess 0; giver: round((4+2)/2) = 3
  assert.deepStrictEqual(S.last.pts, [3, 4, 2, 0]);
  assert.deepStrictEqual(S.scores, [3, 4, 2, 0]);
  assert.strictEqual(S.phase, 'reveal');
  assert.strictEqual(S.history.length, 1);
});

t('solo: no guesses means no clue points', () => {
  const S = game(3);
  E.startTurn(S, 0); E.giveClue(S, 0, 'x', 0); E.reveal(S, []);
  assert.deepStrictEqual(S.last.pts, [0, 0, 0]);
});

t('team: one shared needle, moving it resets agreement, everyone gets the points', () => {
  const S = game(3, { mode: 'team' });
  E.startTurn(S, 0); S.target = 30; E.giveClue(S, 0, 'cool', 0);
  assert(E.move(S, 0, 30), 'clue giver can’t move it');
  assert(E.guess(S, 1, 30), 'no own needles in team mode');
  E.move(S, 1, 40);
  E.agree(S, 1, true); E.agree(S, 2, true);
  assert(E.allGuessed(S));
  E.move(S, 2, 36);
  assert(!E.allGuessed(S));
  E.agree(S, 1, true);
  assert(E.allGuessed(S, [2]));
  E.agree(S, 2, true);
  E.reveal(S, []);
  assert.strictEqual(S.last.teamPts, 3);
  assert.deepStrictEqual(S.scores, [3, 3, 3]);
});

t('skipped round: no points, and it still counts as a round', () => {
  const S = game(2);
  E.startTurn(S, 0); E.skipTurn(S, []);
  assert.strictEqual(S.phase, 'reveal');
  assert(S.last.skipped);
  assert.deepStrictEqual(S.scores, [0, 0]);
  assert.strictEqual(E.next(S, 0), null);
  assert.strictEqual(S.giver, 1);
});

t('game ends after everyone gives a clue; ties share the win; team all win', () => {
  const S = game(2);
  E.startTurn(S, 0);
  for (let i = 0; i < 2; i++) {
    S.target = 50; E.giveClue(S, S.giver, 'c', 0); E.guess(S, 1 - S.giver, 50); E.reveal(S, []);
    assert.strictEqual(E.next(S, 0), null);
  }
  assert.strictEqual(S.phase, 'over');
  assert.deepStrictEqual(S.scores, [8, 8]);
  assert.deepStrictEqual(S.winners, [0, 1]);
  const T = game(3, { mode: 'team' });
  E.startTurn(T, 0); E.skipTurn(T); T.turn = T.total - 1; T.players[2].out = true;
  E.next(T, 0);
  assert.deepStrictEqual(T.winners, [0, 1]);
  assert.strictEqual(E.teamRating(T).avg, 0);
});

t('no time limit and adding time', () => {
  const S = game(3, { guessTime: 0 });
  E.startTurn(S, 0);
  assert.strictEqual(S.endsAt, 60000);
  assert.strictEqual(E.addTime(S, 30000, 10000), null);
  assert.strictEqual(S.endsAt, 90000);
  E.giveClue(S, 0, 'x', 0);
  assert.strictEqual(S.endsAt, 0);
  assert(E.addTime(S, 30000, 0));
});

console.log(`\n${n} checks passed`);
