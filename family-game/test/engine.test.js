// Rules checks for the Family Game: node family-game/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const cfg = { pickTime: 30, writeTime: 60, voteTime: 30, laps: 1 };
const game = (k = 4, extra = {}) => E.newGame({ players: Array.from({ length: k }, (_, i) => ({ name: 'P' + i })), cfg: { ...cfg, ...extra }, sent: [{ text: 'What do cats dream about?', by: 2 }] });

t('question bank is big and has no repeats', () => {
  assert(E.BANK.length >= 100);
  assert.strictEqual(new Set(E.BANK.map((q) => q.toLowerCase())).size, E.BANK.length);
});

t('turns go around the table, skipping people who are away', () => {
  const S = game(3, { laps: 2 });
  assert.strictEqual(S.total, 6);
  E.startTurn(S, 0); assert.strictEqual(S.picker, 0);
  assert.strictEqual(S.offer.length, 5);
  S.phase = 'reveal'; E.next(S, 0, [1]); assert.strictEqual(S.picker, 2);
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.picker, 0); // the seat after the last picker
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.picker, 1);
});

t('only the picker picks; sent-in questions are used once', () => {
  const S = game();
  E.startTurn(S, 1000);
  assert(E.pick(S, 1, { kind: 'bank', i: S.offer[0] }));
  assert(E.pick(S, 0, { kind: 'bank', i: 99999 }));
  assert.strictEqual(E.pick(S, 0, { kind: 'sent', i: 0 }, 1000), null);
  assert.strictEqual(S.phase, 'write');
  assert.strictEqual(S.q.by, 2);
  assert.strictEqual(S.endsAt, 1000 + 60000);
  S.phase = 'pick'; S.picker = 0;
  assert(E.pick(S, 0, { kind: 'sent', i: 0 }), 'already used');
  assert.strictEqual(E.pick(S, 0, { kind: 'own', text: '  What   is best?  ' }), null);
  assert.strictEqual(S.q.text, 'What is best?');
});

t('auto pick when time runs out', () => {
  const S = game();
  E.startTurn(S, 0);
  E.autoPick(S, 0);
  assert.strictEqual(S.phase, 'write');
  assert(S.q.text.length > 3);
});

t('voting: not for yourself; scoring and penalties', () => {
  const S = game(4);
  E.startTurn(S, 0); E.pick(S, 0, { kind: 'own', text: 'Best snack?' }, 0);
  E.answer(S, 0, 'Popcorn'); E.answer(S, 1, 'Pickles'); E.answer(S, 2, 'Cake');
  // 3 didn't answer
  assert(!E.allAnswered(S));
  E.startVote(S, 0);
  assert.strictEqual(S.phase, 'vote');
  assert.strictEqual(S.shown.length, 3);
  assert(E.vote(S, 0, 0), 'own vote refused');
  assert(E.vote(S, 0, 3), 'no answer from 3');
  assert.strictEqual(E.vote(S, 0, 2), null);
  assert.strictEqual(E.vote(S, 3, 2), null); // no answer but may still vote
  assert.strictEqual(E.vote(S, 2, 1), null);
  assert(!E.votesDone(S)); // 1 hasn't voted
  E.finishVote(S, []);
  // 0: 0 votes; 1: 1 vote, -1 no vote = 0; 2: 2 votes; 3: no answer -1
  assert.deepStrictEqual(S.last.pts, [0, 0, 2, -1]);
  assert.deepStrictEqual(S.scores, [0, 0, 2, -1]);
  assert.deepStrictEqual(S.last.pen[1], ['noVote']);
  assert.deepStrictEqual(S.last.pen[3], ['noAnswer']);
  const cake = S.last.answers.find((a) => a.seat === 2);
  assert.deepStrictEqual(cake.voters.sort(), [0, 3]);
  assert.strictEqual(S.history.length, 1);
});

t('away players are not penalised and do not hold things up', () => {
  const S = game(3);
  E.startTurn(S, 0); E.pick(S, 0, { kind: 'own', text: 'Best pet?' }, 0);
  E.answer(S, 0, 'Dog'); E.answer(S, 1, 'Cat');
  assert(E.allAnswered(S, [2]));
  E.startVote(S, 0);
  E.vote(S, 0, 1); E.vote(S, 1, 0);
  assert(E.votesDone(S, [2]));
  E.finishVote(S, [2]);
  assert.deepStrictEqual(S.last.pts, [1, 1, 0]);
});

t('only one answer: its writer has nothing to vote for', () => {
  const S = game(3);
  E.startTurn(S, 0); E.pick(S, 0, { kind: 'own', text: 'Best pet?' }, 0);
  E.answer(S, 1, 'Cat');
  E.startVote(S, 0);
  assert(!E.canVote(S, 1));
  E.vote(S, 0, 1);
  E.finishVote(S, []);
  assert.deepStrictEqual(S.last.pts, [-1, 1, -1]); // 0 voted but sent no answer
});

t('no answers at all skips voting', () => {
  const S = game(3);
  E.startTurn(S, 0); E.autoPick(S, 0);
  E.startVote(S, 0);
  assert.strictEqual(S.phase, 'reveal');
  assert.deepStrictEqual(S.last.pts, [-1, -1, -1]);
});

t('game ends after everyone picks; ties share the win', () => {
  const S = game(2);
  E.startTurn(S, 0);
  for (let i = 0; i < 2; i++) {
    E.autoPick(S, 0); E.answer(S, 0, 'a'); E.answer(S, 1, 'b'); E.startVote(S, 0);
    E.vote(S, 0, 1); E.vote(S, 1, 0); E.finishVote(S, []);
    assert.strictEqual(E.next(S, 0), null);
  }
  assert.strictEqual(S.phase, 'over');
  assert.deepStrictEqual(S.winners, [0, 1]);
  assert.deepStrictEqual(E.places(S), [1, 1]);
});

t('no time limit, adding time, and taken-out players can\'t win', () => {
  const S = game(3, { writeTime: 0 });
  E.startTurn(S, 0);
  assert.strictEqual(S.endsAt, 30000);
  assert.strictEqual(E.addTime(S, 30000, 10000), null);
  assert.strictEqual(S.endsAt, 60000);
  E.autoPick(S, 0);
  assert.strictEqual(S.endsAt, 0);
  assert(E.addTime(S, 30000, 0), 'no clock to add to');
  E.answer(S, 2, 'x'); E.startVote(S, 0); E.vote(S, 0, 2); E.vote(S, 1, 2); E.finishVote(S, []);
  S.players[2].out = true; S.turn = S.total - 1;
  E.next(S, 0);
  assert.deepStrictEqual(S.winners, [0, 1]);
});

t('someone can join in the middle and plays from the next question', () => {
  const S = game(3);
  E.startTurn(S, 0); E.pick(S, 0, { kind: 'own', text: 'Best pet?' }, 0);
  E.answer(S, 0, 'dog'); E.answer(S, 1, 'cat'); E.answer(S, 2, 'fish');
  E.startVote(S, 0); E.vote(S, 0, 1); E.vote(S, 1, 2); E.vote(S, 2, 1); E.finishVote(S);
  E.next(S, 0);                                   // question 2: seat 1 picks
  E.pick(S, 1, { kind: 'own', text: 'Best snack?' }, 0);
  assert.strictEqual(E.addPlayer(S, { name: 'New' }), 3);   // joins while everyone writes
  assert.strictEqual(S.total, 4);
  assert.strictEqual(S.scores[3], 0);
  assert.deepStrictEqual(S.history[0].pts, [0, 2, 1, 0]);
  assert(E.answer(S, 3, 'chips'), 'sits this one out');
  E.answer(S, 0, 'a'); E.answer(S, 1, 'b'); E.answer(S, 2, 'c');
  assert(E.allAnswered(S), 'not waited for');
  E.startVote(S, 0); assert(!E.canVote(S, 3));
  E.vote(S, 0, 1); E.vote(S, 1, 2); E.vote(S, 2, 0);
  assert(E.votesDone(S)); E.finishVote(S);
  assert.strictEqual(S.last.pts[3], 0, 'no penalty');
  E.next(S, 0); assert.strictEqual(S.picker, 2);
  E.pick(S, 2, { kind: 'own', text: 'Best day?' }, 0);
  assert.strictEqual(E.answer(S, 3, 'yes'), null, 'plays now');
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.picker, 3, 'gets a turn to pick');
  S.phase = 'reveal'; E.next(S, 0); assert.strictEqual(S.phase, 'over');
  // joining while the question is being picked: plays this one
  const T = game(2); E.startTurn(T, 0); const k = E.addPlayer(T, { name: 'Z' });
  E.pick(T, 0, { kind: 'own', text: 'Hi?' }, 0); assert.strictEqual(E.answer(T, k, 'hey'), null);
  assert.strictEqual(E.addPlayer({ ...T, phase: 'over' }, { name: 'Late' }), -1);
});

console.log(`\n${n} checks passed`);
