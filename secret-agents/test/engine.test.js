// Rules checks for Secret Agents: node secret-agents/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
let n = 0;
const t = (name, f) => { f(); n++; console.log('✔', name); };
const eq = assert.strictEqual;
// seats 0 and 1 give clues (Red, Blue); 2 and 4 guess for Red, 3 and 5 for Blue. Red starts.
const game = (cfg = {}, players = 6) => {
  const S = E.newGame({ players: Array.from({ length: players }, (_, i) => ({ name: 'P' + i, team: i % 2, giver: i < 2 })), cfg, first: 0 });
  E.startTurn(S, 0);
  return S;
};
const at = (S, kind, k = 0) => S.key.map((x, i) => (x === kind && !S.open[i] ? i : -1)).filter((i) => i >= 0)[k];
const clue = (S, n2 = 2, by = S.team) => eq(E.giveClue(S, by, 'QWXYZ', n2, 0), null);

t('words: plenty, single words, no repeats in a pack', () => {
  for (const [k, min] of [['EASY', 230], ['REGULAR', 300]]) {
    assert(E.WORDS[k].length >= min, `${k} ${E.WORDS[k].length}`);
    eq(new Set(E.WORDS[k]).size, E.WORDS[k].length, k + ' ' + E.WORDS[k].filter((w, i, a) => a.indexOf(w) !== i));
    for (const w of E.WORDS[k]) assert(/^[A-Z]{3,12}$/.test(w), w);
  }
});
t('a board: 25 different words that are not too alike, and the right agents', () => {
  for (const pack of ['easy', 'regular', 'mix']) for (let r = 0; r < 60; r++) {
    const w = E.deal(pack);
    eq(new Set(w).size, 25);
    w.forEach((a, i) => w.slice(i + 1).forEach((b) => assert(!E.tooClose(a, b), a + b)));
  }
  const c = (S, k) => S.key.filter((x) => x === k).length;
  const S = game(); assert.deepStrictEqual([0, 1, 'n', 'x'].map((k) => c(S, k)), [9, 8, 7, 1]);
  const T = game({ mode: 'coop' }, 2); assert.deepStrictEqual([0, 1, 'n', 'x'].map((k) => c(T, k)), [15, 0, 7, 3]); eq(T.cfg.turns, 9);
  const first = E.deal('easy'), next = E.deal('easy', first);
  assert(!next.some((x) => first.includes(x)));
});
t('clues: one word, not on the board or too close to it', () => {
  const S = game(); S.words[0] = 'SNOW'; S.words[1] = 'BOAT'; S.words[2] = 'BEAR'; S.words[3] = 'CHERRY';
  for (const w of ['snow', 'Snowman', 'snowy', 'boats', 'BOATING', 'cherries', '', 'two words', 'r2d2']) assert(E.clueProblem(S, w), w);
  S.words = S.words.map((w, i) => (i < 4 ? w : 'ZZZ' + i));
  for (const w of ['beard', 'winter', "o'clock", 'T-shirt', 'café']) eq(E.clueProblem(S, w), null, w);
  S.open[0] = { by: 2 }; eq(E.clueProblem(S, 'snow'), null);
  assert(E.giveClue(S, 1, 'winter', 2)); assert(E.giveClue(S, 2, 'winter', 2)); assert(E.giveClue(S, 0, 'winter', 0));
  eq(E.giveClue(S, 0, ' winter ', 2), null); eq(S.clue.w, 'WINTER');
});
t('guessing: the number plus one, then the turn passes', () => {
  const S = game(); assert(E.lockIn(S, 2, 0)); clue(S, 2);
  assert(E.lockIn(S, 3, at(S, 0))); assert(E.lockIn(S, 0, at(S, 0))); assert(E.stop(S, 2));
  for (let i = 0; i < 2; i++) { eq(E.lockIn(S, 2, at(S, 0)), null); eq(S.ask, true); assert(E.lockIn(S, 4, at(S, 0))); E.answerAgain(S, 4, true, i + 1); eq(S.ask, false); }
  eq(S.phase, 'guess'); eq(S.left, 1); eq(E.lockIn(S, 4, at(S, 0)), null);
  eq(S.phase, 'clue'); eq(S.team, 1); eq(E.remaining(S, 0), 6);
});
t('a bystander or the other team’s agent ends the turn; stopping works after one card', () => {
  const S = game(); clue(S); E.lockIn(S, 2, at(S, 'n')); eq(S.team, 1);
  clue(S); E.lockIn(S, 3, at(S, 0)); eq(S.team, 0); eq(E.remaining(S, 0), 8);
  clue(S); E.lockIn(S, 2, at(S, 0)); eq(E.stop(S, 2), null); eq(S.team, 1);
});
t('guess again? one teammate answers for the team, and late taps do nothing', () => {
  const S = game(); clue(S, 3); E.lockIn(S, 2, at(S, 0)); eq(S.ask, true);
  E.answerAgain(S, 3, false, 1); E.answerAgain(S, 0, false, 1); eq(S.ask, true);   // Blue and the clue giver have no say
  E.answerAgain(S, 4, true, 1); E.answerAgain(S, 2, false, 1); eq(S.team, 0); eq(S.phase, 'guess');
  E.lockIn(S, 4, at(S, 0)); E.answerAgain(S, 2, true, 1); eq(S.ask, true); E.answerAgain(S, 2, false, 2); eq(S.team, 1); eq(S.ask, false);
  E.answerAgain(S, 4, true, 2); eq(S.phase, 'clue');
});
t('the clue history: own, other team, misses and cards still open', () => {
  const S = game(); clue(S, 3); E.lockIn(S, 2, at(S, 0)); E.answerAgain(S, 2, true, 1); E.lockIn(S, 2, at(S, 1));
  clue(S, 1); E.lockIn(S, 3, at(S, 'n')); E.skip(S); clue(S, 1);
  const L = E.clueLog(S); eq(L.length, 3);
  assert.deepStrictEqual(L.map((x) => [x.team, x.own, x.other, x.miss, x.open, x.now]), [[0, 1, 1, 0, 2, false], [1, 0, 0, 1, 1, false], [1, 0, 0, 0, 1, true]]);
});
t('stars: secret from everyone until the game is over, only own hidden agents, no effect on guessing', () => {
  const S = game(), a = at(S, 0), b = at(S, 0, 1), c = at(S, 0, 2);
  eq(E.giveClue(S, 0, 'QWXYZ', 2, 0, [a, b, b, at(S, 1), at(S, 'x'), 99, 'q']), null); assert.deepStrictEqual(S.history[0].stars, [a, b]);
  eq(E.lockIn(S, 2, c), null); eq(S.ask, true); eq(S.right, 1);   // an agent nobody starred counts the same
  for (const k of [0, 1, 2, 3, -1]) assert(!JSON.stringify(E.hide(S, k)).includes('stars'), k);
  E.answerAgain(S, 2, true, 1); E.lockIn(S, 2, at(S, 'x')); for (const k of [2, 3, -1]) assert.deepStrictEqual(E.hide(S, k).history[0].stars, [a, b]);
  const T = game(); eq(E.giveClue(T, 0, 'QWXYZ', 1, 0, 'junk'), null); assert.deepStrictEqual(T.history[0].stars, []);
});
t('winning: all your agents (even when the other team finds the last one), or their double agent', () => {
  let S = game(); while (E.remaining(S, 0) > 1) S.open[at(S, 0)] = { by: 2 };
  clue(S); E.lockIn(S, 2, at(S, 0)); eq(S.phase, 'over'); assert.deepStrictEqual(S.winners, [0, 2, 4]);
  S = game(); while (E.remaining(S, 1) > 1) S.open[at(S, 1)] = { by: 3 };
  clue(S); E.lockIn(S, 2, at(S, 1)); eq(S.winTeam, 1); eq(S.why, 'all');
  S = game(); clue(S); E.lockIn(S, 2, at(S, 'x')); eq(S.winTeam, 1); eq(S.why, 'double'); assert.deepStrictEqual(S.winners, [1, 3, 5]);
});
t('together: like the board game: 15 agents, 3 double agents, 11, 9 or 7 clues, then a last chance', () => {
  eq(E.fixCfg({ mode: 'coop', turns: 6 }).turns, 9); eq(E.fixCfg({ mode: 'coop', turns: 7 }).turns, 7);
  let S = game({ mode: 'coop', turns: 7 }, 3); assert.deepStrictEqual(S.players.map((p) => p.giver), [true, false, false]);
  for (let i = 0; i < 7; i++) { eq(S.phase, 'clue'); clue(S, 1, 0); E.lockIn(S, 1, at(S, i % 2 ? 'n' : 0)); if (S.phase === 'guess' && !S.sudden) E.stop(S, 1); }
  // ⚡ out of clues: guessing with no clue, no stopping, and an agent keeps it going
  eq(S.phase, 'guess'); eq(S.sudden, true); eq(S.clue.sudden, true); eq(S.ask, false); assert(E.stop(S, 1)); assert(E.giveClue(S, 0, 'NOPE', 1));
  E.lockIn(S, 1, at(S, 0)); eq(S.phase, 'guess'); eq(S.ask, false);
  E.lockIn(S, 2, at(S, 'n')); eq(S.phase, 'over'); eq(S.why, 'sudden'); assert.deepStrictEqual(S.winners, []);
  // the clock (or the host) ends a last chance: lost
  S = game({ mode: 'coop', turns: 7 }, 2); for (let i = 0; i < 7; i++) { clue(S, 1, 0); E.lockIn(S, 1, at(S, 'n')); } eq(S.sudden, true); E.skip(S, 'time'); eq(S.why, 'turns');
  // finding them all on the last chance wins
  S = game({ mode: 'coop', turns: 7 }, 2); for (let i = 0; i < 7; i++) { clue(S, 1, 0); E.lockIn(S, 1, at(S, 'n')); }
  while (S.phase !== 'over') E.lockIn(S, 1, at(S, 0)); eq(S.why, 'all'); assert.deepStrictEqual(S.winners, [0, 1]);
  S = game({ mode: 'coop' }, 2); clue(S, 9, 0); for (let i = 0; i < 10; i++) { E.lockIn(S, 1, at(S, 0)); E.answerAgain(S, 1, true, i + 1); } eq(S.phase, 'clue'); eq(E.remaining(S, 0), 5);
  S = game({ mode: 'coop' }, 2); clue(S, 1, 0); E.lockIn(S, 1, at(S, 'x')); eq(S.winTeam, null); eq(S.why, 'double');
  S = game({ mode: 'coop' }, 2); clue(S, 1, 0); assert(!E.canObject(S, 1));
});
t('objecting: only the other clue giver, before the first card; change it or vote; a tie keeps it', () => {
  let S = game(); clue(S); assert(E.objectTo(S, 3)); assert(E.objectTo(S, 0));
  eq(E.objectTo(S, 1, 0), null); eq(S.phase, 'object'); assert(E.lockIn(S, 2, 0)); assert(E.answerObject(S, 1, true, []));
  E.answerObject(S, 0, true, [], 0); eq(S.phase, 'clue'); eq(S.team, 0); eq(S.history.length, 0);
  clue(S); E.objectTo(S, 1, 0); E.answerObject(S, 0, false, [], 0); assert.deepStrictEqual(E.voters(S, []), [2, 3, 4, 5]);
  assert(E.castVote(S, 0, true)); [true, false, true, false].forEach((v, i) => E.castVote(S, i + 2, v)); assert(E.allVoted(S, []));
  E.endVote(S, 0); eq(S.phase, 'guess'); eq(S.clue.w, 'QWXYZ'); assert(!E.canObject(S, 1)); eq(S.endsAt, 120000);
  S = game(); clue(S); E.objectTo(S, 1, 0); E.toVote(S, [4, 5], 0); E.castVote(S, 2, false); E.castVote(S, 3, false); assert(E.allVoted(S, [4, 5]));
  E.endVote(S, 0); eq(S.phase, 'clue'); eq(S.team, 0);
  S = game(); clue(S); E.lockIn(S, 2, at(S, 0)); assert(E.objectTo(S, 1));
  S = game(); clue(S); E.objectTo(S, 1, 0); E.toVote(S, [2, 3, 4, 5], 0); eq(S.phase, 'guess');
});
t('the clock and the host can end a turn; adding time', () => {
  const S = game(); E.skip(S, 'time', 0); eq(S.team, 1); eq(S.history[0].w, null); clue(S); E.addTime(S, 30000, 0); eq(S.endsAt, 150000);
  E.skip(S, 'skip', 0); eq(S.team, 0); assert(E.addTime(game({ clueTime: 0 }), 1));
});
t('the secret map only goes to clue givers until the end', () => {
  const S = game(); clue(S); E.lockIn(S, 2, at(S, 0)); E.answerAgain(S, 2, true, 1);
  for (const k of [2, 3, 4, 5, -1]) { const v = E.hide(S, k); assert(!v.sees); eq(v.key.filter((x) => x != null).length, 1); }
  for (const k of [0, 1]) assert.deepStrictEqual(E.hide(S, k).key, S.key);
  S.players[0].out = true; assert(!E.hide(S, 0).sees); S.players[0].out = false;
  E.lockIn(S, 2, at(S, 'x')); assert(E.hide(S, -1).sees);
});
t('when a clue giver goes, a teammate takes over and can’t guess any more', () => {
  const S = game(); S.players[0].out = true; assert.deepStrictEqual(E.patch(S, []), [2]);
  assert(S.players[2].giver); clue(S, 1, 2); assert(E.lockIn(S, 2, at(S, 0))); eq(E.lockIn(S, 4, at(S, 0)), null);
  assert(E.moveTeam(S, 2)); eq(E.moveTeam(S, 5), null); eq(S.players[5].team, 0);
  S.players[4].out = true; S.players[2].out = true; assert.deepStrictEqual(E.patch(S, []), []); eq(E.missing(S, 0, []), 'giver');
});
t('teams in the waiting room: one clue giver each, balance, mix, pass the job on', () => {
  const L = Array.from({ length: 6 }, () => ({ team: 0 })); E.balance(L);
  eq(L.filter((p) => p.team).length, 3); eq(L.filter((p) => p.giver).length, 2);
  const g = L.findIndex((p) => p.team === 0 && p.giver); E.passJob(L, 'teams'); assert(!L[g].giver); eq(L.filter((p) => p.giver).length, 2);
  for (let i = 0; i < 20; i++) { E.mix(L, 'teams'); eq(L.filter((p) => p.team).length, 3); assert([0, 1].every((x) => L.filter((p) => p.team === x && p.giver).length === 1)); }
  E.fixGivers(L, 'coop'); eq(L.filter((p) => p.giver).length, 1);
  assert(E.teamsProblem(L.slice(0, 3), 'teams')); eq(E.teamsProblem(L.slice(0, 2), 'coop'), null);
});
t('stats: agents found, clues given, wins', () => {
  const S = game(); clue(S); E.lockIn(S, 2, at(S, 0)); E.answerAgain(S, 2, true, 1); E.lockIn(S, 4, at(S, 0)); E.answerAgain(S, 2, false, 2); clue(S); E.lockIn(S, 3, at(S, 'x'));
  assert.deepStrictEqual(E.totals(S, 0), { team: 0, giver: true, won: true, found: 0, clues: 1, clueAgents: 2 }); eq(E.totals(S, 2).found, 1); eq(E.totals(S, 3).won, false);
});
console.log(`${n} checks passed.`);
