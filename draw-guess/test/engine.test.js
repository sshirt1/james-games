// Rules checks: node draw-guess/test/engine.test.js
const E = require('../engine.js');
const WORDS = require('../words.js');
const assert = require('assert');
const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
let ok = 0; const t = (name, f) => { f(); ok++; console.log('✓', name); };
const opts = (o) => ({ words: WORDS, timers: { pick: 20, draw: 90, next: 15 }, hints: { length: 0, letters: 30 }, ...o });

t('needs 2 players; teams need 2 each', () => {
  assert.throws(() => E.newGame(opts({ players: P(1) })), /2 players/);
  assert.throws(() => E.newGame(opts({ players: P(3), mode: 'teams', teams: [[0, 1], [2]] })), /at least 2 players/);
});

t('word lists are clean', () => {
  for (const l of ['easy', 'medium', 'hard']) {
    assert.ok(WORDS[l].length > 60, l);
    for (const w of WORDS[l]) assert.match(w, /^[a-z]+( [a-z]+)*$/, w);
  }
});

t('guess checking: spelling counts, case and spaces don’t', () => {
  assert.equal(E.checkGuess('ice cream', 'Ice Cream'), 'right');
  assert.equal(E.checkGuess('ice cream', 'icecream'), 'right');
  assert.equal(E.checkGuess('ice cream', 'ice-cream!'), 'right');
  assert.equal(E.checkGuess('elephant', 'elefant'), 'wrong');     // 2 off
  assert.equal(E.checkGuess('elephant', 'elephnat'), 'close');    // swapped
  assert.equal(E.checkGuess('elephant', 'elephan'), 'close');     // missing one
  assert.equal(E.checkGuess('elephant', 'elephants'), 'close');   // one extra
  assert.equal(E.checkGuess('elephant', 'elaphant'), 'close');    // one changed
  assert.equal(E.checkGuess('cat', 'bat'), 'wrong');              // short words are never "close"
  assert.equal(E.checkGuess('cat', ''), 'wrong');
});

t('first to guess: drawer picks, first right guess wins the round', () => {
  const S = E.newGame(opts({ players: P(4), turns: 2 }), 7);
  assert.equal(S.nRounds, 8);
  assert.equal(S.phase, 'pick');
  const d = S.drawers[0];
  assert.equal(S.choices.length, 3);
  assert.match(E.pickWord(S, (d + 1) % 4, 0), /not your turn/);
  assert.equal(E.pickWord(S, d, 2), null);
  assert.equal(S.phase, 'draw');
  const word = S.word;
  const [a, b] = E.guessers(S);
  assert.ok(!E.guessers(S).includes(d));
  assert.match(E.guess(S, d, word).err, /drawing/);
  assert.equal(E.guess(S, a, 'zzzzzz').result, 'wrong');
  assert.deepEqual(S.feed.at(-1), { seat: a, text: 'zzzzzz' });
  assert.equal(E.guess(S, b, word.toUpperCase()).result, 'right');
  assert.equal(S.phase, 'reveal');
  assert.equal(S.players[b].score, 1);
  assert.equal(S.players[d].score, 1);
  assert.equal(S.players[a].score, 0);
  assert.equal(S.last.word, word);
  assert.deepEqual(S.last.got, [b]);
  assert.deepEqual(S.last.gains, { [b]: 1, [d]: 1 });
  assert.equal(E.nextRound(S), null);
  assert.equal(S.phase, 'pick');
  assert.notEqual(S.drawers[0], d);
  assert.ok(!S.choices.includes(word));
});

t('speed points: sooner is worth more, letters cost points, drawer gets the average', () => {
  const S = E.newGame(opts({ players: P(4), mode: 'points', timers: { pick: 20, draw: 100, next: 15 }, hints: { length: 0, letters: 40 } }), 7);
  assert.equal(S.mode, 'points');
  const d = S.drawers[0];
  E.pickWord(S, d, 0);
  S.word = 'rocket'; S.reveal = [0, 1, 2, 3, 4, 5];
  const [a, b, c] = E.guessers(S);
  S.elapsed = 0; assert.equal(E.worth(S), 10);
  assert.equal(E.guess(S, a, 'rocket').result, 'right');
  assert.equal(S.players[a].score, 10);
  assert.equal(S.phase, 'draw');                     // the others can still get it
  assert.match(E.guess(S, a, 'rocket').err, /already/);
  S.elapsed = 50;                                     // half the time gone, 1 letter showing: 2 + 4 - 1
  assert.equal(E.hintKey(S), 'r_____');
  assert.equal(E.worth(S), 5);
  assert.equal(E.guess(S, b, 'Rocket').result, 'right');
  assert.equal(S.players[b].score, 5);
  S.elapsed = 1000; assert.equal(E.worth(S), 1);      // never less than 1
  assert.deepEqual(E.waitingFor(S), [c]);
  assert.equal(E.endRound(S), null);                  // time's up: c gets nothing
  assert.equal(S.players[c].score, 0);
  assert.equal(S.players[d].score, 5);                // (10 + 5 + 0) / 3
  assert.deepEqual(S.last.gains, { [a]: 10, [b]: 5, [d]: 5 });
  assert.equal(S.players[d].stats.drawGot, 2);
});

t('speed points: round ends when everyone has it; no time limit still counts down', () => {
  const S = E.newGame(opts({ players: P(3), mode: 'points', timers: { pick: 0, draw: 0, next: 0 }, hints: { length: -1, letters: -1 } }), 3);
  E.pickWord(S, S.drawers[0], 0);
  S.elapsed = 60; assert.equal(E.worth(S), 6);        // half of 120 s
  const [a, b] = E.guessers(S);
  E.guess(S, a, S.word); E.markGot(S, S.drawers[0], b);
  assert.equal(S.phase, 'reveal');
  assert.equal(S.players[S.drawers[0]].score, 6);
});

t('every player draws "turns" times', () => {
  const S = E.newGame(opts({ players: P(3), turns: 2 }), 3);
  const drew = [0, 0, 0];
  while (S.phase !== 'over') {
    if (S.phase === 'pick') { drew[S.drawers[0]]++; E.pickWord(S, S.drawers[0], 0); }
    else E.skip(S);
  }
  assert.deepEqual(drew, [2, 2, 2]);
  assert.deepEqual(S.players.map((p) => p.stats.drew), [2, 2, 2]);
});

t('close guesses are private; drawer can mark who said it', () => {
  const S = E.newGame(opts({ players: P(3) }), 11);
  E.pickWord(S, S.drawers[0], 0);
  S.word = 'elephant';
  const [a, b] = E.guessers(S), d = S.drawers[0];
  assert.equal(E.guess(S, a, 'elephnt').result, 'close');
  assert.equal(S.close[a], 'elephnt');
  assert.equal(S.feed.length, 0);
  assert.match(E.markGot(S, a, b), /Only the drawer/);
  assert.equal(E.markGot(S, d, b), null);
  assert.equal(S.players[b].score, 1);
  assert.equal(S.phase, 'reveal');
});

t('hints: length, then letters one at a time, never more than half', () => {
  const S = E.newGame(opts({ players: P(2), hints: { length: 10, letters: 30 } }), 5);
  E.pickWord(S, S.drawers[0], 0);
  S.word = 'ice cream'; S.reveal = [0, 1, 2, 4, 5, 6, 7, 8];
  S.elapsed = 5; assert.equal(E.hint(S), null);
  S.elapsed = 10; assert.equal(E.hintKey(S), '___ _____');
  S.elapsed = 30; assert.equal(E.hintKey(S), 'i__ _____');
  S.elapsed = 45; assert.equal(E.hintKey(S), 'ic_ _____');
  S.elapsed = 1000; assert.equal(E.hint(S).filter((c) => c && c !== ' ').length, 4);
  S.hints = { length: -1, letters: -1 }; assert.equal(E.hint(S), null);
  S.hints = { length: -1, letters: 0 }; S.elapsed = 0; assert.equal(E.hintKey(S), 'i__ _____');
});

t('team race: same word, own canvas, first team wins the round', () => {
  const S = E.newGame(opts({ players: P(5), mode: 'teams', teams: [[0, 1, 2], [3, 4]], turns: 1 }), 9);
  assert.equal(S.nRounds, 3);
  assert.equal(S.phase, 'draw');
  assert.ok(S.word);
  assert.deepEqual(S.drawers, [0, 3]);
  assert.equal(E.canvasFor(S, 1), 0);
  assert.equal(E.canvasFor(S, 4), 3);
  assert.deepEqual(E.guessers(S), [1, 2, 4]);
  assert.equal(E.guess(S, 1, 'nope nope').result, 'wrong');
  assert.equal(E.guess(S, 4, S.word).result, 'right');
  assert.equal(S.phase, 'reveal');
  assert.equal(S.teams[1].score, 1);
  assert.equal(S.teams[0].score, 0);
  assert.equal(S.last.team, 1);
  assert.equal(S.players[3].stats.drawGot, 1);
  E.nextRound(S);
  assert.deepEqual(S.drawers, [1, 4]);       // drawers take turns in each team
  assert.equal(E.markGot(S, 1, 2), null);    // said out loud
  assert.equal(S.teams[0].score, 1);
  E.nextRound(S);
  assert.deepEqual(S.drawers, [2, 3]);       // the small team goes around again
  E.skip(S);                                  // nobody got it
  assert.equal(S.phase, 'over');
  assert.deepEqual(S.winTeams, [0, 1]);
  assert.deepEqual(E.places(S), [1, 1, 1, 1, 1]);
});

t('team race: teams can be split automatically', () => {
  const S = E.newGame(opts({ players: P(7), mode: 'teams', nTeams: 3 }), 2);
  assert.deepEqual(S.teams.map((T) => T.members.length).sort(), [2, 2, 3]);
  assert.ok(S.players.every((p) => p.team != null));
});

t('late joiners guess (and join the smallest team)', () => {
  const S = E.newGame(opts({ players: P(2) }), 4);
  E.pickWord(S, S.drawers[0], 0);
  const k = E.addPlayer(S, { name: 'Late' });
  assert.ok(E.guessers(S).includes(k));
  const T = E.newGame(opts({ players: P(5), mode: 'teams', teams: [[0, 1, 2], [3, 4]] }), 4);
  const j = E.addPlayer(T, { name: 'Late' });
  assert.equal(T.players[j].team, 1);
  assert.equal(E.canvasFor(T, j), 3);
});

t('taking out: drawer’s round ends and their turns go; back in', () => {
  const S = E.newGame(opts({ players: P(3), turns: 2 }), 6);
  const d = S.drawers[0];
  E.pickWord(S, d, 0);
  assert.equal(E.removePlayer(S, d), null);
  assert.equal(S.phase, 'reveal');
  assert.equal(S.nRounds, 5);
  assert.equal(S.order.slice(1).filter((k) => k === d).length, 0);
  assert.equal(E.bringBack(S, d), null);
  // A drawer taken out while picking: that turn is skipped.
  E.nextRound(S);
  const d2 = S.drawers[0];
  E.removePlayer(S, d2);
  assert.equal(S.phase, 'pick');
  assert.notEqual(S.drawers[0], d2);
  // Only one left: the game ends.
  const T = E.newGame(opts({ players: P(2) }), 6);
  E.removePlayer(T, 1);
  assert.equal(T.phase, 'over');
});

t('taking out a team drawer: that team sits out, the race goes on', () => {
  const S = E.newGame(opts({ players: P(6), mode: 'teams', teams: [[0, 1, 2], [3, 4, 5]] }), 1);
  assert.deepEqual(S.drawers, [0, 3]);
  E.removePlayer(S, 0);
  assert.equal(S.phase, 'draw');
  assert.deepEqual(S.drawers, [3]);
  assert.equal(E.canvasFor(S, 1), null);
  assert.deepEqual(E.guessers(S), [4, 5]);
  E.removePlayer(S, 3);
  assert.equal(S.phase, 'reveal');
});

t('host tools: new word, skip, pass a turn', () => {
  const S = E.newGame(opts({ players: P(3) }), 8);
  const c1 = S.choices.slice();
  E.newWord(S);
  assert.notDeepEqual(S.choices, c1);
  assert.equal(E.skip(S), null);        // picks for the drawer
  assert.equal(S.phase, 'draw');
  const w = S.word;
  assert.equal(E.newWord(S), null);
  assert.notEqual(S.word, w);
  E.skip(S);
  assert.equal(S.phase, 'reveal');
  E.skip(S);
  assert.equal(S.phase, 'pick');
  const r = S.round;
  assert.equal(E.passTurn(S), null);
  assert.equal(S.round, r + 1);
});

console.log(`\n${ok} checks passed`);
