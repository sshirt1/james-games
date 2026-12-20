// Rules checks: node mind-match/test/engine.test.js
const E = require('../engine.js');
const assert = require('assert');
const bank = Array.from({ length: 120 }, (_, i) => 'c' + i);
const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
let ok = 0; const t = (name, f) => { f(); ok++; console.log('✓', name); };

t('setup checks', () => {
  assert.match(E.checkSetup({ players: P(3), mode: 'teams', teams: [[0, 1]], picks: 5, bank }), /at least 4|even/);
  assert.match(E.checkSetup({ players: P(5), mode: 'teams', teams: [[0, 1], [2, 3]], picks: 5, bank }), /even/);
  assert.match(E.checkSetup({ players: P(4), mode: 'teams', teams: [[0, 1], [1, 3]], picks: 5, bank }), /one team/);
  assert.equal(E.checkSetup({ players: P(4), mode: 'teams', teams: E.defaultTeams(4), picks: 3, bank }), null);
  assert.equal(E.checkSetup({ players: P(3), mode: 'everyone', picks: 5, bank }), null);
  assert.match(E.checkSetup({ players: P(3), mode: 'everyone', picks: 4, bank }), /3 or 5/);
});

t('same 54-card deck, topic set', () => {
  const S = E.newGame({ players: P(3), mode: 'everyone', picks: 5, bank, seed: 7, end: { type: 'rounds', value: 2 } });
  assert.equal(S.deck.length, 54); assert.equal(new Set(S.deck).size, 54);
  assert.ok(S.topic); assert.equal(S.round, 1);
});

t('teams scoring with order bonus', () => {
  const S = E.newGame({ players: P(4), mode: 'teams', teams: [[0, 2], [1, 3]], picks: 3, orderBonus: true, bank, seed: 1, end: { type: 'points', value: 100 } });
  const d = S.deck;
  assert.match(E.lockIn(S, 0, [d[0], d[1]]), /Pick 3/);
  assert.match(E.lockIn(S, 0, [d[0], d[0], d[1]]), /once/);
  assert.match(E.lockIn(S, 0, [d[0], d[1], 'nope']), /not in this game/);
  E.lockIn(S, 0, [d[0], d[1], d[2]]);
  E.lockIn(S, 2, [d[0], d[2], d[1]]);    // 3 shared, 1 same spot -> 4
  E.lockIn(S, 1, [d[5], d[6], d[7]]);
  assert.ok(!E.allIn(S)); assert.deepEqual(E.waitingFor(S), [3]);
  assert.ok(E.allIn(S, [3]));
  E.lockIn(S, 3, [d[8], d[9], d[5]]);    // 1 shared, 0 same -> 1
  E.reveal(S);
  assert.deepEqual(S.scores, [4, 1]);
  assert.equal(S.players[0].stats.perfect, 1);
  assert.equal(S.phase, 'reveal');
  E.nextRound(S, 'Pizza night');
  assert.equal(S.topic, 'Pizza night'); assert.equal(S.round, 2); assert.ok(!S.locked[0]);
});

t('everyone scoring, missing player, rounds end, ties', () => {
  const S = E.newGame({ players: P(3), mode: 'everyone', picks: 3, orderBonus: false, bank, seed: 2, end: { type: 'rounds', value: 1 } });
  const d = S.deck;
  E.lockIn(S, 0, [d[0], d[1], d[2]]);
  E.lockIn(S, 1, [d[2], d[1], d[9]]);   // shares 2 with P0
  E.reveal(S);                          // P2 never locked in
  assert.deepEqual(S.scores, [2, 2, 0]);
  assert.equal(S.phase, 'over'); assert.deepEqual(S.winners, [0, 1]);
  assert.deepEqual(E.places(S), [1, 1, 3]);
});

t('points end and topic change unlocks', () => {
  const S = E.newGame({ players: P(2), mode: 'everyone', picks: 3, orderBonus: true, bank, seed: 3, end: { type: 'points', value: 5 } });
  const d = S.deck;
  E.lockIn(S, 0, [d[0], d[1], d[2]]);
  assert.equal(E.setTopic(S, 'Zoo'), null); assert.ok(!S.locked[0]); assert.equal(S.topic, 'Zoo');
  E.lockIn(S, 0, [d[0], d[1], d[2]]); E.lockIn(S, 1, [d[0], d[1], d[2]]);
  E.reveal(S);
  assert.deepEqual(S.scores, [6, 6]); assert.equal(S.phase, 'over');
});

t('long random games finish', () => {
  for (let g = 0; g < 50; g++) {
    const n = 2 + (g % 7), teams = g % 2 && n % 2 === 0 && n >= 4;
    const S = E.newGame({ players: P(n), mode: teams ? 'teams' : 'everyone', teams: E.defaultTeams(n), picks: g % 3 ? 5 : 3, orderBonus: !!(g % 2), bank, seed: g + 10, end: { type: g % 4 ? 'points' : 'rounds', value: 12 } });
    const r = E.rng(g);
    let guard = 0;
    while (S.phase !== 'over' && guard++ < 500) {
      S.players.forEach((_, k) => E.lockIn(S, k, E.shuffle(S.deck.slice(0, 12), r).slice(0, S.pickCount)));
      assert.equal(E.reveal(S), null);
      if (S.phase === 'reveal') E.nextRound(S);
    }
    assert.equal(S.phase, 'over'); assert.ok(S.winners.length >= 1);
  }
});
t('duo: 2 players, one team, rounds only', () => {
  assert.match(E.checkSetup({ players: P(3), mode: 'duo', picks: 5, bank }), /exactly 2/);
  const S = E.newGame({ players: P(2), mode: 'duo', picks: 3, orderBonus: true, bank, seed: 5, end: { type: 'points', value: 3 } });
  assert.deepEqual(S.sides, [[0, 1]]); assert.equal(S.end.type, 'rounds');
  assert.equal(E.maxRound(S), 6);
  const d = S.deck;
  E.lockIn(S, 0, [d[0], d[1], d[2]]); E.lockIn(S, 1, [d[0], d[2], d[1]]);
  E.reveal(S);
  assert.deepEqual(S.scores, [4]); assert.equal(S.phase, 'reveal');
  E.nextRound(S); E.nextRound(S);
  E.lockIn(S, 0, [d[0], d[1], d[2]]); E.lockIn(S, 1, [d[5], d[6], d[7]]);
  E.reveal(S); E.nextRound(S);
  E.lockIn(S, 0, [d[0], d[1], d[2]]); E.reveal(S);
  assert.equal(S.phase, 'over'); assert.deepEqual(S.winners, [0]); assert.equal(S.round, 3);
});

t('words fit the deck: every word used has enough fitting pictures', () => {
  global.window = {}; require('vm').runInThisContext(require('fs').readFileSync(__dirname + '/../cards.js', 'utf8'));
  const cards = global.window.MM_CARDS, tags = Object.fromEntries(cards.map((c) => [c.id, c.t.split(' ')]));
  assert.ok(cards.every((c) => c.t), 'every picture has themes');
  const themes = new Set(Object.values(E.TOPIC_THEMES).flatMap((v) => v.split(' ')));
  for (const c of cards) for (const t of c.t.split(' ')) assert.ok(themes.has(t), `${c.id}: unknown theme ${t}`);
  for (let g = 0; g < 30; g++) {
    const S = E.newGame({ players: P(2), mode: 'duo', picks: 3, bank: cards.map((c) => c.id), tags, seed: g, end: { type: 'rounds', value: 12 } });
    assert.ok(S.topicPool.length >= 40, 'plenty of words per game: ' + S.topicPool.length);
    for (const w of S.topicPool) {
      const want = E.TOPIC_THEMES[w].split(' ');
      assert.ok(S.deck.filter((id) => tags[id].some((t) => want.includes(t))).length >= E.MIN_FIT, w);
    }
    assert.ok(S.topicPool.includes(S.topic));
  }
});

t('order bonus counts only from the top, per pair', () => {
  // compare(): same = spots that match from the 1st down, stopping at the first difference
  assert.deepEqual(E.compare(['a', 'b', 'c'], ['a', 'b', 'x']).same, ['a', 'b']);
  assert.deepEqual(E.compare(['a', 'b', 'c'], ['x', 'b', 'c']).same, []);           // 2nd and 3rd match, 1st doesn't: no bonus
  assert.deepEqual(E.compare(['a', 'b', 'c'], ['a', 'x', 'c']).same, ['a']);        // 3rd alone doesn't count
  // Teams: only a 3rd-place match is a plain match (1 point), not double
  const T = E.newGame({ players: P(4), mode: 'teams', teams: [[0, 1], [2, 3]], picks: 3, orderBonus: true, bank, seed: 4, end: { type: 'rounds', value: 5 } });
  let d = T.deck;
  E.lockIn(T, 0, [d[0], d[1], d[2]]); E.lockIn(T, 1, [d[5], d[6], d[2]]);          // match in 3rd only -> 1
  E.lockIn(T, 2, [d[0], d[1], d[9]]); E.lockIn(T, 3, [d[0], d[1], d[8]]);          // 1st and 2nd in order -> 2 + 2 = 4
  E.reveal(T);
  assert.deepEqual(T.scores, [1, 4]);
  // Everyone: I match player 1 on my 1st pick and player 2 on my 2nd pick (but not 2's 1st): only the 1st is double
  const S = E.newGame({ players: P(3), mode: 'everyone', picks: 3, orderBonus: true, bank, seed: 6, end: { type: 'rounds', value: 5 } });
  d = S.deck;
  E.lockIn(S, 0, [d[0], d[1], d[2]]);
  E.lockIn(S, 1, [d[0], d[7], d[8]]);    // with me: d0 in 1st -> 1 + 1 = 2
  E.lockIn(S, 2, [d[9], d[1], d[8]]);    // with me: d1 in 2nd, but 1st differs -> 1; with player 1: d8 in 3rd only -> 1
  E.reveal(S);
  assert.deepEqual(S.scores, [3, 3, 2]);
});
console.log(`${ok} checks passed`);
