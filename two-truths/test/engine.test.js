// Rules checks: node two-truths/test/engine.test.js
const E = require('../engine.js');
const assert = require('assert');
const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
let ok = 0; const t = (name, f) => { f(); ok++; console.log('✓', name); };
const writeAll = (S, who = E.active(S)) => who.forEach((k) => assert.equal(E.submitSet(S, k, [`p${k} a`, `p${k} b`, `p${k} c`], k % 3), null));

t('needs 2 players', () => {
  assert.throws(() => E.newGame({ players: P(1) }), /2 players/);
});

t('writing checks', () => {
  const S = E.newGame({ players: P(3) });
  assert.match(E.submitSet(S, 0, ['one', 'two'], 0), /3 sentences/);
  assert.match(E.submitSet(S, 0, ['one', '', 'three'], 0), /all 3/);
  assert.match(E.submitSet(S, 0, ['one', 'ONE', 'three'], 0), /different/);
  assert.match(E.submitSet(S, 0, ['one', 'two', 'three'], 5), /lie/);
  assert.equal(E.submitSet(S, 0, ['  one  ', 'two', 'x'.repeat(200)], '1'), null);
  assert.deepEqual(S.players[0].sets[0].items.slice(0, 2), ['one', 'two']);
  assert.equal(S.players[0].sets[0].items[2].length, E.MAX_LEN);
  assert.equal(S.players[0].sets[0].lie, 1);
  assert.deepEqual(E.waitingFor(S), [1, 2]);
  assert.equal(E.unsubmit(S, 0), null);
  assert.equal(S.players[0].sets[0], null);
});

t('cannot start until someone has written', () => {
  const S = E.newGame({ players: P(3) });
  assert.equal(E.playMode(S), null);
  assert.match(E.startPlay(S), /Nobody/);
  E.submitSet(S, 1, ['I am one', 'I am two', 'I am six'], 2);
  assert.equal(E.playMode(S), 'classic');
});

t('classic: one round per writer, writer sits out, scoring', () => {
  const S = E.newGame({ players: P(4), mode: 'classic' });
  writeAll(S, [0, 1, 2]);                      // player 3 never writes, but still guesses
  assert.equal(E.startPlay(S, 5), null);
  assert.equal(S.rounds.length, 3);
  assert.deepEqual(S.rounds.map((R) => R.owner).sort(), [0, 1, 2]);
  for (const R of S.rounds) {
    assert.equal(R.items.filter((x) => x.lie).length, 1);
    assert.ok(R.items.every((x) => x.author === R.owner));
  }
  const R = E.current(S), owner = R.owner, lie = R.items.findIndex((x) => x.lie);
  const gs = E.guessers(S);
  assert.ok(!gs.includes(owner) && gs.length === 3);
  assert.match(E.guess(S, owner, 0), /sit this one out/);
  const [a, b, c] = gs;
  E.guess(S, a, lie);                          // right
  E.guess(S, b, (lie + 1) % 3);                // fooled
  assert.deepEqual(E.waitingFor(S), [c]);
  assert.deepEqual(E.waitingFor(S, [c]), []);  // c is away: nobody left to wait for
  assert.equal(E.reveal(S), null);             // c never guessed: no points either way
  assert.equal(S.players[a].score, 1);
  assert.equal(S.players[b].score, 0);
  assert.equal(S.players[c].score, 0);
  assert.equal(S.players[owner].score, 1);
  assert.equal(S.players[owner].stats.fooled, 1);
  assert.equal(S.players[a].stats.right, 1);
  assert.equal(S.players[b].stats.guessed, 1);
  assert.equal(S.phase, 'reveal');
  E.nextRound(S); E.reveal(S); E.nextRound(S); E.reveal(S);
  assert.equal(S.phase, 'over');
  assert.ok(S.winners.length >= 1);
});

t('mixed up: every sentence used once, 3 different writers a round', () => {
  for (let n = 3; n <= 16; n++) {
    for (let seed = 1; seed < 15; seed++) {
      const S = E.newGame({ players: P(n + 1), mode: 'mixed' });
      writeAll(S, Array.from({ length: n }, (_, i) => i));
      assert.equal(E.startPlay(S, seed), null);
      assert.equal(S.mode, 'mixed');
      assert.equal(S.rounds.length, n);
      const used = [];
      for (const R of S.rounds) {
        assert.equal(R.items.filter((x) => x.lie).length, 1);
        assert.equal(new Set(R.items.map((x) => x.author)).size, 3);
        used.push(...R.items.map((x) => x.text));
      }
      const all = S.players.flatMap((p) => E.filled(p).flatMap((x) => x.items));
      assert.deepEqual(used.sort(), all.sort());
      // each lie is shown as the lie
      for (const R of S.rounds) {
        const L = R.items.find((x) => x.lie);
        const set = S.players[L.author].sets[0];
        assert.equal(L.text, set.items[set.lie]);
      }
    }
  }
});

t('mixed up scoring: liar and the fooling truth both score', () => {
  const S = E.newGame({ players: P(6), mode: 'mixed' });
  writeAll(S);
  E.startPlay(S, 3);
  const R = E.current(S);
  const lie = R.items.findIndex((x) => x.lie), liar = R.items[lie].author;
  const truthIdx = (lie + 1) % 3, tAuthor = R.items[truthIdx].author;
  const gs = E.guessers(S);
  assert.equal(gs.length, 3);
  assert.deepEqual(E.sittingOut(S).sort(), R.items.map((x) => x.author).sort());
  E.guess(S, gs[0], lie);
  E.guess(S, gs[1], truthIdx);
  E.guess(S, gs[2], truthIdx);
  E.reveal(S);
  assert.equal(S.players[gs[0]].score, 1);
  assert.equal(S.players[liar].score, 2);
  assert.equal(S.players[tAuthor].score, 2);
  assert.deepEqual(S.last.gains, { [gs[0]]: 1, [liar]: 2, [tAuthor]: 2 });
});

t('mixed up falls back to classic without enough writers or players', () => {
  let S = E.newGame({ players: P(5), mode: 'mixed' });
  writeAll(S, [0, 1]);
  E.startPlay(S, 1);
  assert.equal(S.mode, 'classic'); assert.ok(S.fellBack);
  S = E.newGame({ players: P(3), mode: 'mixed' });   // 3 writers but nobody left to guess
  writeAll(S);
  E.startPlay(S, 1);
  assert.equal(S.mode, 'classic'); assert.ok(S.fellBack);
  S = E.newGame({ players: P(4), mode: 'mixed' });
  writeAll(S, [0, 1, 2]);
  E.startPlay(S, 1);
  assert.equal(S.mode, 'mixed'); assert.ok(!S.fellBack);
});

t('host removes a player while writing and while guessing', () => {
  let S = E.newGame({ players: P(3) });
  writeAll(S, [0, 1]);
  assert.deepEqual(E.waitingFor(S), [2]);
  E.removePlayer(S, 2);
  assert.deepEqual(E.waitingFor(S), []);
  E.startPlay(S, 2);
  assert.equal(S.rounds.length, 2);
  assert.ok(!E.guessers(S).includes(2));

  // classic: removing the player whose round it is skips their round(s)
  S = E.newGame({ players: P(4) });
  writeAll(S);
  E.startPlay(S, 9);
  const owner = E.current(S).owner;
  E.guess(S, E.guessers(S)[0], 0);
  E.removePlayer(S, owner);
  assert.equal(S.rounds.length, 3);
  assert.ok(S.rounds.every((R) => R.owner !== owner));
  assert.deepEqual(S.guesses, {});
  assert.equal(S.phase, 'guess');
  // a guesser removed: no longer waited for
  const g = E.guessers(S)[0];
  E.removePlayer(S, g);
  assert.ok(!E.waitingFor(S).includes(g));
  assert.equal(E.places(S)[g], null);
  assert.equal(E.bringBack(S, g), null);
  assert.ok(E.waitingFor(S).includes(g));
});

t('removing the last round\'s writer ends the game; too few players ends it', () => {
  let S = E.newGame({ players: P(3) });
  writeAll(S, [0]);
  E.startPlay(S, 1);
  E.removePlayer(S, 0);
  assert.equal(S.phase, 'over');
  S = E.newGame({ players: P(2) });
  writeAll(S);
  E.startPlay(S, 1);
  E.removePlayer(S, 1);
  assert.equal(S.phase, 'over');
  assert.deepEqual(S.winners, [0]);
});

t('late joiner guesses', () => {
  const S = E.newGame({ players: P(2) });
  writeAll(S);
  E.startPlay(S, 4);
  const k = E.addPlayer(S, { name: 'Late' });
  assert.ok(E.guessers(S).includes(k));
  assert.equal(E.guess(S, k, 1), null);
});

t('places share ties', () => {
  const S = E.newGame({ players: P(4) });
  S.players.forEach((p, i) => { p.score = [3, 5, 3, 1][i]; });
  assert.deepEqual(E.places(S), [2, 1, 2, 4]);
});

// ---------------------------------------------------------------- several rounds (sets) each
const writeSets = (S, who = E.active(S)) => who.forEach((k) => {
  for (let i = 0; i < S.sets; i++) assert.equal(E.submitSet(S, k, [`p${k} s${i} a`, `p${k} s${i} b`, `p${k} s${i} c`], (k + i) % 3, i), null);
});

t('rounds: everyone writes one set per round, and waits until all are in', () => {
  const S = E.newGame({ players: P(3), sets: 3 });
  assert.equal(S.sets, 3);
  assert.equal(S.players[0].sets.length, 3);
  assert.equal(E.submitSet(S, 0, ['a one', 'a two', 'a three'], 0, 0), null);
  assert.deepEqual(E.waitingFor(S), [0, 1, 2]);       // set 1 of 3 isn't done
  assert.match(E.submitSet(S, 0, ['a one', 'b two', 'b three'], 0, 1), /another set/);
  assert.equal(E.submitSet(S, 0, ['b one', 'b two', 'b three'], 1), null);   // no index: the next empty one
  assert.equal(S.players[0].sets[1].lie, 1);
  assert.equal(E.unsubmit(S, 0, 1), null);
  assert.equal(S.players[0].sets[1], null);
  assert.equal(E.okSets(9), E.MAX_SETS);
  assert.equal(E.okSets('x'), 1);
});

t('rounds: classic goes around once per set, each set kept together', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const S = E.newGame({ players: P(4), sets: 3 });
    writeSets(S);
    assert.deepEqual(E.waitingFor(S), []);
    assert.equal(E.startPlay(S, seed), null);
    assert.equal(S.rounds.length, 12);
    for (let L = 0; L < 3; L++) {
      const lap = S.rounds.slice(L * 4, L * 4 + 4);
      assert.ok(lap.every((R) => R.lap === L));
      assert.deepEqual(lap.map((R) => R.owner).sort(), [0, 1, 2, 3]);
      for (const R of lap) {
        const set = S.players[R.owner].sets[L];
        assert.deepEqual(R.items.map((x) => x.text).sort(), set.items.slice().sort());
        assert.equal(R.items.find((x) => x.lie).text, set.items[set.lie]);
      }
    }
    for (let i = 1; i < S.rounds.length; i++) assert.notEqual(S.rounds[i].owner, S.rounds[i - 1].owner);
  }
});

t('rounds: mixed up uses every sentence once, lap by lap', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const S = E.newGame({ players: P(5), mode: 'mixed', sets: 2 });
    writeSets(S);
    E.startPlay(S, seed);
    assert.equal(S.mode, 'mixed');
    assert.equal(S.rounds.length, 10);
    const used = S.rounds.flatMap((R) => R.items.map((x) => x.text)).sort();
    const all = S.players.flatMap((p) => E.filled(p).flatMap((x) => x.items)).sort();
    assert.deepEqual(used, all);
    for (const R of S.rounds) {
      assert.equal(new Set(R.items.map((x) => x.author)).size, 3);
      const L = R.items.find((x) => x.lie);
      assert.equal(L.text, S.players[L.author].sets[R.lap].items[S.players[L.author].sets[R.lap].lie]);
    }
  }
});

t('rounds: someone who wrote fewer sets is only in the first laps; the game plays to the end', () => {
  const S = E.newGame({ players: P(3), sets: 3 });
  writeSets(S, [0, 1]);
  E.submitSet(S, 2, ['c one', 'c two', 'c three'], 2, 0);
  assert.equal(E.startPlay(S, 3), null);
  assert.equal(S.rounds.length, 7);
  assert.ok(S.rounds.filter((R) => R.owner === 2).every((R) => R.lap === 0));
  let n = 0;
  while (S.phase !== 'over') {
    for (const k of E.guessers(S)) E.guess(S, k, 0);
    E.reveal(S); n++;
    if (S.phase === 'reveal') E.nextRound(S);
  }
  assert.equal(n, 7);
  // Classic scoring: a liar gets 1 per fooled person (no truth-writer points in a Classic round).
  assert.ok(S.players.every((p) => p.score >= 0));
});

t('rounds: a saved one-set game from before still loads', () => {
  const S = E.newGame({ players: P(2) });
  S.players.forEach((p) => { p.set = { items: ['a a', 'b b', 'c c'], lie: 0 }; delete p.sets; });
  delete S.sets;
  E.upgrade(S);
  assert.equal(S.sets, 1);
  assert.equal(S.players[1].sets[0].lie, 0);
  assert.equal(E.startPlay(S, 1), null);
  assert.equal(S.rounds.length, 2);
});

console.log(`\n${ok} checks passed`);
