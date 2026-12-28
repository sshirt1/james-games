// node calc-quest-race/test/rules.test.mjs
import assert from 'node:assert/strict';
import * as R from '../rules.js';
import { solve, rng } from '../../calc-quest/engine.js';
assert.deepEqual(R.cleanCfg({ diff: 'x', rounds: 5, time: 0, n: 2 }), { ...R.DEFAULT_CFG, rounds: 5, time: 0 });
const rnd = rng(4), S = R.newGame({ players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], cfg: { rounds: 3, hints: 1, time: 180, n: 3 }, now: 1000 });
R.startRound(S, 1000, rnd); let t = S.goAt, all = () => S.puz.list.map((p) => solve(p)); assert.equal(S.puz.list.length, 3); assert.equal(S.endsAt, t + 180000);
assert.ok(!R.progress(S, 0, { g: all(), v: 1 }, t - 1), 'nothing counts before Go');
assert.ok(R.progress(S, 0, { g: [all()[0], [0]], m: [99], v: 2, h: 9 }, t + 5)); assert.equal(S.prog[0].g.length, 1, 'a wrong answer doesn’t count'); assert.deepEqual(S.prog[0].m, []); assert.equal(S.prog[0].h, 1);
assert.ok(!R.progress(S, 0, { g: all(), v: 1 }, t + 6), 'an old message changes nothing'); assert.ok(!R.progress(S, 0, { g: [], v: 3 }, t + 6), 'nothing finished is lost');
assert.ok(R.progress(S, 1, { g: all(), v: 1 }, t + 9000)); assert.equal(S.prog[1].doneMs, 9000); assert.ok(!R.shouldEnd(S, t + 9001, [0, 1, 2]));
assert.ok(R.progress(S, 0, { g: all(), v: 4 }, t + 9500)); assert.ok(R.progress(S, 2, { quit: true }, t + 9600)); assert.ok(R.shouldEnd(S, t + 9601, [0, 1, 2]));
R.endRound(S, t + 9601); assert.deepEqual(S.players.map((q) => q.pts), [2, 3, 0]); assert.equal(S.phase, 'results');
R.startRound(S, 50000, rnd); t = S.goAt; assert.ok(R.canJoin(S)); assert.equal(R.addPlayer(S, { name: 'D' }), 3);
for (const s of [0, 1, 3]) R.progress(S, s, { g: all(), v: 1 }, t + 100 * (s + 1)); S.players[2].away = true;
assert.ok(!R.shouldEnd(S, t + 500, [0, 1, 3])); assert.equal(S.waitAway, t + 500 + R.AWAY_WAIT_MS); assert.ok(R.shouldEnd(S, S.waitAway, [0, 1, 3]));
R.shiftClocks(S, 10); assert.equal(S.goAt, t + 10); R.endRound(S, t + 1000); assert.deepEqual(S.players.map((q) => q.pts), [5, 5, 0, 1]);
R.startRound(S, 90000, rnd); assert.ok(R.shouldEnd(S, S.endsAt, [0])); R.endRound(S, S.endsAt, 'time'); assert.equal(S.phase, 'over'); assert.deepEqual(S.winners, [0, 1]); assert.ok(!R.canJoin(S));
console.log('OK');
