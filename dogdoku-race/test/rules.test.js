// Tests for the Sudogku Race rules: node dogdoku-race/test/rules.test.js
const assert = require('assert');
const R = require('../rules.js');
const D = require('../../dogdoku/engine.js');

let seq = 0.1;
const rnd = () => { seq = (seq * 9301 + 0.49297) % 1; return seq; };
const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i, userId: null }));

// settings are cleaned
assert.deepStrictEqual(R.cleanCfg({ diff: 'nope', rounds: 4, sniffs: 2, wrong: 'any', time: 0 }), { ...R.DEFAULT_CFG, sniffs: 2, wrong: 'any', time: 0 });

// a puzzle everyone shares, made again from its seed
let S = R.newGame({ players: people(3), cfg: { diff: 'easy', rounds: 3, wrong: 'hearts', sniffs: 1, time: 120 }, now: 1000 });
S.cfg.rounds = 2;
R.startRound(S, 1000, rnd);
assert.strictEqual(S.phase, 'play');
assert.strictEqual(S.goAt, 1000 + R.COUNTDOWN_MS);
assert.strictEqual(S.endsAt, S.goAt + 120000);
const puz = D.practicePuzzle(S.puz.diff, S.puz.seed);
const again = D.practicePuzzle(S.puz.diff, S.puz.seed);
assert.deepStrictEqual(puz.reg, again.reg, 'same seed, same puzzle');
const t = S.goAt;
const notDog = [...Array(puz.n * puz.n).keys()].filter((i) => !puz.dogs.includes(i));

// nothing counts before Go
assert.strictEqual(R.progress(S, 0, { found: [puz.dogs[0]] }, t - 1, puz), false);
// a fake dog doesn't count, a real one does
assert.strictEqual(R.progress(S, 0, { found: [notDog[0]] }, t + 10, puz), false);
assert.strictEqual(R.progress(S, 0, { found: [puz.dogs[0]] }, t + 10, puz), true);
// a late message missing a dog never takes it away
R.progress(S, 0, { found: [] }, t + 20, puz);
assert.deepStrictEqual(S.prog[0].found, [puz.dogs[0]]);
// sniffs are capped by the host's setting
R.progress(S, 0, { hints: 5 }, t + 30, puz);
assert.strictEqual(S.prog[0].hints, 1);

// ✖ marks are copied (so finished players can follow along), without spots that have a dog found or are off the board
assert.strictEqual(R.progress(S, 0, { marks: [notDog[1], notDog[1], puz.dogs[0], 999, -1] }, t + 40, puz), true);
assert.deepStrictEqual(S.prog[0].marks, [notDog[1]]);
assert.strictEqual(R.progress(S, 0, { marks: [notDog[1]] }, t + 41, puz), false, 'same marks: no change');
assert.strictEqual(R.progress(S, 0, { marks: [] }, t + 42, puz), true);
assert.deepStrictEqual(S.prog[0].marks, []);

// player 1 finishes first, player 0 second, player 2 runs out of hearts
R.progress(S, 1, { found: puz.dogs }, t + 5000, puz);
assert.strictEqual(S.prog[1].doneMs, 5000);
assert.strictEqual(R.shouldEnd(S, t + 5001, [0, 1, 2]), false);
R.progress(S, 2, { bad: notDog.slice(0, 2) }, t + 6000, puz);
assert.strictEqual(S.prog[2].outMs, null, '2 wrong taps: still in');
R.progress(S, 2, { bad: notDog.slice(0, 3) }, t + 6500, puz);
assert.strictEqual(S.prog[2].outMs, 6500, '3 wrong taps: out');
R.progress(S, 0, { found: puz.dogs }, t + 7000, puz);
assert.strictEqual(R.shouldEnd(S, t + 7001, [0, 1, 2]), true);
// nobody waits for someone who left
assert.strictEqual(R.shouldEnd(S, t + 7001, [0, 1]), true);
R.endRound(S, t + 7001, puz.n);
assert.strictEqual(S.phase, 'results');
assert.deepStrictEqual(S.last.results.map((r) => [r.seat, r.bones]), [[1, 3], [0, 2], [2, 0]]);
assert.strictEqual(S.players[1].firsts, 1);
assert.strictEqual(S.players[1].best, 5000);

// puzzle 2: time runs out; nobody finishes, so nobody scores
R.startRound(S, t + 20000, rnd);
const puz2 = D.practicePuzzle(S.puz.diff, S.puz.seed);
R.progress(S, 2, { found: puz2.dogs.slice(0, 3) }, S.goAt + 10, puz2);
assert.strictEqual(R.shouldEnd(S, S.endsAt - 1, [0, 1, 2]), false);
assert.strictEqual(R.shouldEnd(S, S.endsAt, [0, 1, 2]), true);
R.endRound(S, S.endsAt, puz2.n);
assert.strictEqual(S.phase, 'over');
assert.strictEqual(S.last.results[0].seat, 2, 'most dogs comes first when nobody finishes');
assert.ok(S.last.results.every((r) => r.bones === 0));
assert.deepStrictEqual(S.winners, [1]);
assert.deepStrictEqual(R.standings(S).map((x) => [x.seat, x.place]), [[1, 1], [0, 2], [2, 3]]);

// one wrong tap = out, when wrong taps aren't allowed
S = R.newGame({ players: people(2), cfg: { wrong: 'out' }, now: 0 });
R.startRound(S, 0, rnd);
const p3 = D.practicePuzzle(S.puz.diff, S.puz.seed);
const nd3 = [...Array(p3.n * p3.n).keys()].find((i) => !p3.dogs.includes(i));
R.progress(S, 0, { bad: [nd3] }, S.goAt + 1, p3);
assert.ok(R.finished(S.prog[0]));
assert.strictEqual(R.livesLeft({ wrong: 'any' }, 99), Infinity);

// ties share the win; mixed picks a real size
S = R.newGame({ players: people(2), cfg: { diff: 'mix', rounds: 1 }, now: 0 });
R.startRound(S, 0, rnd);
assert.ok(R.DIFFS.includes(S.puz.diff));
R.endRound(S, S.goAt + 1, 5);
assert.deepStrictEqual(S.winners, [0, 1]);

// clocks move on after a pause
S = R.newGame({ players: people(2), cfg: {}, now: 0 });
R.startRound(S, 0, rnd);
const g0 = S.goAt, e0 = S.endsAt;
R.shiftClocks(S, 5000);
assert.strictEqual(S.goAt, g0 + 5000); assert.strictEqual(S.endsAt, e0 + 5000);

console.log('Sudogku Race rules: all tests passed');

// 💤 someone drops out mid-puzzle (phone locked): when everyone here is done, wait up to a minute for them
{
  const S = R.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { diff: 'easy', time: 0 } });
  const t0 = 1e6; R.startRound(S, t0, () => 0.3);
  const pz = D.practicePuzzle(S.puz.diff, S.puz.seed);
  R.progress(S, 1, { found: pz.dogs.slice(0, 2) }, S.goAt + 10, pz);
  S.players[1].away = true;
  R.progress(S, 0, { found: pz.dogs }, S.goAt + 1000, pz);
  assert.strictEqual(R.shouldEnd(S, S.goAt + 1001, [0]), false, 'waits for the racer who dropped out');
  assert.strictEqual(S.waitAway, S.goAt + 1001 + R.AWAY_WAIT_MS);
  assert.strictEqual(R.shouldEnd(S, S.goAt + 30000, [0]), false);
  S.players[1].away = false;   // back: keeps racing, no waiting clock
  assert.strictEqual(R.shouldEnd(S, S.goAt + 31000, [0, 1]), false);
  assert.strictEqual(S.waitAway, 0);
  R.progress(S, 1, { found: pz.dogs }, S.goAt + 40000, pz);
  assert.strictEqual(R.shouldEnd(S, S.goAt + 40001, [0, 1]), true, 'both finished');
  R.endRound(S, S.goAt + 40001, pz.n);
  assert.deepStrictEqual(S.last.results.map((r) => [r.seat, r.bones]), [[0, 3], [1, 2]], 'the late finisher still scores');
  // they never come back: the puzzle ends after the wait, and they're marked as lost connection
  R.startRound(S, t0 + 1e5, () => 0.6);
  const pz2 = D.practicePuzzle(S.puz.diff, S.puz.seed);
  S.players[1].away = true;
  R.progress(S, 0, { found: pz2.dogs }, S.goAt + 1000, pz2);
  assert.strictEqual(R.shouldEnd(S, S.goAt + 1001, [0]), false);
  assert.strictEqual(R.shouldEnd(S, S.goAt + 1001 + R.AWAY_WAIT_MS, [0]), true);
  R.endRound(S, S.goAt + 1001 + R.AWAY_WAIT_MS, pz2.n);
  assert.strictEqual(S.last.results[1].away, true);
}
console.log('away-wait tests passed');
