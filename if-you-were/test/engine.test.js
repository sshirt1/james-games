// Rules checks for If You Were…: node if-you-were/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const game = (k = 4, cfg = {}) => E.newGame({ players: Array.from({ length: k }, (_, i) => ({ name: 'P' + i })), cfg: { voteTime: 30, laps: 1, ...cfg } });
// Put a given subject (index into S.subjects) up next.
const aboutNext = (S, s) => { S.order = [s, ...S.order.filter((x) => x !== s)]; S.turn = -1; };

t('lots of questions, 6 different choices each, no repeats', () => {
  assert(E.QUESTIONS.length >= 100);
  assert.strictEqual(new Set(E.QUESTIONS.map((q) => q[0].toLowerCase())).size, E.QUESTIONS.length);
  for (const [what, opts] of E.QUESTIONS) {
    assert(/^(a|an|something) /.test(what), what);
    assert.strictEqual(opts.length, 6, what);
    assert.strictEqual(new Set(opts.map((o) => o.toLowerCase())).size, 6, what);
  }
});

t('just players by default: every player once per time around', () => {
  const S = game(3, { laps: 2, extras: ['Rex'] });
  assert.strictEqual(S.cfg.who, 'players');
  assert.deepStrictEqual(S.cfg.extras, []);
  assert.strictEqual(S.total, 6);
  const seen = [];
  for (let i = 0; i < 6; i++) {
    if (i === 0) E.startTurn(S, 0); else { E.reveal(S); E.next(S, 0); }
    seen.push(E.subjectSeat(S));
  }
  assert.deepStrictEqual(seen.slice(0, 3).sort(), [0, 1, 2]);
  assert.deepStrictEqual(seen.slice(3).sort(), [0, 1, 2]);
  E.reveal(S); E.next(S, 0);
  assert.strictEqual(S.phase, 'over');
});

t('more people: extra names are cleaned and added as subjects', () => {
  const S = game(2, { who: 'more', extras: ['  Grandma ', 'grandma', '', 'P0', 'Rex the dog'] });
  assert.deepStrictEqual(S.cfg.extras, ['Grandma', 'Rex the dog']);
  assert.strictEqual(S.subjects.length, 4);
  assert.strictEqual(S.total, 4);
  aboutNext(S, 2); E.startTurn(S, 0);
  assert.strictEqual(E.subjectSeat(S), null);
  assert.strictEqual(E.subjectName(S), 'Grandma');
  assert.match(E.questionText(S, S.q, S.subject, 0), /^If Grandma were (a|an) .+, which would they be\?$/);
  assert.strictEqual(E.cleanExtras(Array.from({ length: 20 }, (_, i) => 'N' + i)).length, E.MAX_EXTRAS);
});

t('the question says "you" to the person it is about', () => {
  const S = game(3);
  aboutNext(S, 1); E.startTurn(S, 0);
  assert.match(E.questionText(S, S.q, S.subject, 1), /^If you were .+, which would you be\?$/);
  assert.match(E.questionText(S, S.q, S.subject, 0), /^If P1 were .+, which would they be\?$/);
});

t('scoring: most popular pick, plus the mind reader bonus', () => {
  const S = game(4);
  aboutNext(S, 0); E.startTurn(S, 0);
  // P0 (the subject) picks 2 for themselves; P1 and P2 pick 2; P3 picks 5.
  assert.strictEqual(E.vote(S, 0, 2), null);
  E.vote(S, 1, 2); E.vote(S, 2, 2); E.vote(S, 3, 5);
  assert(E.allVoted(S));
  E.reveal(S);
  const L = S.last;
  assert.deepStrictEqual(L.popular, [2]);
  assert.strictEqual(L.self, 2);
  assert.deepStrictEqual(L.pts, [1, 2, 2, 0]);   // the subject gets no bonus for matching themselves
  assert.deepStrictEqual(S.scores, [1, 2, 2, 0]);
});

t('a tie: every tied pick is "most popular"', () => {
  const S = game(4);
  aboutNext(S, 3); E.startTurn(S, 0);
  E.vote(S, 0, 1); E.vote(S, 1, 1); E.vote(S, 2, 4); E.vote(S, 3, 4);
  E.reveal(S);
  assert.deepStrictEqual(S.last.popular, [1, 4]);
  assert.deepStrictEqual(S.last.pts, [1, 1, 2, 1]);   // P2 also matched P3's own pick
});

t('about an extra name: no bonus, just the popular pick', () => {
  const S = game(3, { who: 'more', extras: ['Rex'] });
  aboutNext(S, 3); E.startTurn(S, 0);
  E.vote(S, 0, 0); E.vote(S, 1, 0); E.vote(S, 2, 3);
  E.reveal(S);
  assert.strictEqual(S.last.self, null);
  assert.deepStrictEqual(S.last.pts, [1, 1, 0]);
});

t('picks can change, be taken back, and bad picks are refused', () => {
  const S = game(2);
  E.startTurn(S, 0);
  E.vote(S, 0, 1); E.vote(S, 0, 3);
  assert.strictEqual(S.votes[0], 3);
  E.vote(S, 0, null);
  assert.strictEqual(S.votes[0], undefined);
  assert(E.vote(S, 0, 6));
  assert(E.vote(S, 0, -1));
  assert(E.vote(S, 9, 1));
});

t('away and taken-out players are not waited for; rounds about taken-out players are skipped', () => {
  const S = game(3, { laps: 1 });
  S.order = [0, 1, 2];
  S.players[1].out = true;
  E.startTurn(S, 0);
  assert.strictEqual(E.subjectSeat(S), 0);
  E.vote(S, 0, 1);
  assert(!E.allVoted(S));
  assert(E.allVoted(S, [2]));            // P2 is away, P1 is out
  assert(E.vote(S, 1, 1));               // the taken-out player can't pick
  E.reveal(S, [2]); E.next(S, 0);
  assert.strictEqual(E.subjectSeat(S), 2); // P1's round was skipped
  E.reveal(S); E.next(S, 0);
  assert.strictEqual(S.phase, 'over');
  assert.deepStrictEqual(S.winners, [0]);
});

t('host tools: new question clears the picks, add time, nobody picked', () => {
  const S = game(2, { voteTime: 30 });
  E.startTurn(S, 1000);
  assert.strictEqual(S.endsAt, 31000);
  E.vote(S, 0, 2);
  const before = S.q.i;
  assert.strictEqual(E.newQuestion(S, 5000), null);
  assert.notStrictEqual(S.q.i, before);
  assert.deepStrictEqual(S.votes, {});
  assert.strictEqual(S.endsAt, 35000);
  E.addTime(S, 30000, 6000);
  assert.strictEqual(S.endsAt, 65000);
  E.reveal(S);
  assert.deepStrictEqual(S.last.popular, []);
  assert.deepStrictEqual(S.last.pts, [0, 0]);
  const N = game(2, { voteTime: 0 });
  E.startTurn(N, 1000);
  assert.strictEqual(N.endsAt, 0);
  assert(E.addTime(N, 30000));
});

t('questions don’t repeat in a game', () => {
  const S = game(2, { who: 'more', extras: Array.from({ length: 10 }, (_, i) => 'X' + i), laps: 3 });
  const seen = new Set();
  E.startTurn(S, 0); seen.add(S.q.i); S.used.push(S.q.i);
  while (S.phase !== 'over') { E.reveal(S); E.next(S, 0); if (S.phase === 'vote') { assert(!seen.has(S.q.i)); seen.add(S.q.i); S.used.push(S.q.i); } }
  assert.strictEqual(seen.size, S.total);
});

t('totals for the report and stats', () => {
  const S = game(3);
  aboutNext(S, 0); E.startTurn(S, 0);
  E.vote(S, 0, 2); E.vote(S, 1, 2); E.vote(S, 2, 1);
  E.reveal(S);
  assert.deepStrictEqual(E.totals(S, 0), { picks: 1, matches: 1, reads: 0, about: 1, knewSelf: 1 });
  assert.deepStrictEqual(E.totals(S, 1), { picks: 1, matches: 1, reads: 1, about: 0, knewSelf: 0 });
  assert.deepStrictEqual(E.totals(S, 2), { picks: 1, matches: 0, reads: 0, about: 0, knewSelf: 0 });
  assert.deepStrictEqual(E.places(S), [2, 1, 3]);
});

console.log(`\n${n} checks passed`);
