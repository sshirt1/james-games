// node bonus-round-race/test/rules.test.mjs
import assert from 'node:assert/strict';
import * as R from '../rules.js';
import { more, blanks } from '../../bonus-round/engine.js';
const S = R.newGame({ players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], cfg: { rounds: 3, clock: 20, pick: 20, diff: 'nope' }, now: 0 });
assert.deepEqual(S.cfg, { diff: 'easy', rounds: 3, clock: 20, pick: 20 });
const right = (k) => { const p = more(S.puz.q); return Object.fromEntries(blanks(p, S.prog[k].picks).map((i) => [i, p.cells[i]])); };
// round 1: A picks, everyone locks, two solve it
R.startRound(S, 1000); assert.equal(S.phase, 'cat'); assert.equal(S.picker, 0); assert.equal(S.puz.opts.length, 3); assert.equal(R.due(S, 2000), ''); assert.equal(R.due(S, 21000), 'cat');
assert.ok(!R.pickCat(S, 5)); assert.ok(R.pickCat(S, 1, 2000)); assert.equal(S.phase, 'letters'); assert.equal(S.endsAt, 32000);
{ const N = R.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { pick: 0 }, now: 0 }); R.startRound(N, 0); assert.equal(N.endsAt, 0); R.pickCat(N, 0, 0); assert.equal(N.endsAt, 30000); }   // letters are never unlimited
assert.ok(!R.lockLetters(S, 0, 'CD')); assert.ok(R.lockLetters(S, 0, 'GHPO')); assert.ok(!R.lockLetters(S, 0, 'CDMA')); assert.ok(R.lockLetters(S, 1, 'B', true)); assert.equal(S.prog[1].picks, 'BCDA'); assert.equal(R.due(S, 3000), '');
S.players[2].away = true; assert.equal(R.due(S, 3000), 'letters', 'nobody waits for a player who is gone'); S.players[2].away = false; assert.equal(R.due(S, 32000), ''); assert.equal(R.due(S, 33600), 'letters');
R.startSolving(S, 10000); assert.equal(S.prog[2].picks, 'CDMA'); const go = S.goAt; assert.equal(go, 10000 + R.COUNTDOWN_MS); assert.equal(S.endsAt, go + 20000);
assert.ok(!R.answer(S, 1, { g: right(1) }, go - 1)); assert.ok(!R.answer(S, 1, { g: {} }, go + 10)); assert.ok(R.answer(S, 1, { g: right(1), ms: 5000 }, go + 5400)); assert.equal(S.prog[1].doneMs, 5000);
assert.ok(R.answer(S, 0, { g: right(0), ms: 10 }, go + 9000)); assert.equal(S.prog[0].doneMs, 6500, 'nobody can claim a time that doesn’t fit'); assert.equal(R.due(S, go + 20500), '');
assert.ok(!R.answer(S, 2, { g: right(2), ms: 19000 }, go + 22000)); assert.equal(R.due(S, go + 21500), 'play'); R.endRound(S, go + 21500);
assert.deepEqual(S.players.map((p) => p.pts), [2, 3, 0]); assert.equal(S.phase, 'results'); assert.deepEqual(S.last.results.map((r) => r.seat), [1, 0, 2]);
// an answer typed on the last second still counts when it lands a moment late
R.startRound(S, 0); assert.equal(S.picker, 1); assert.ok(!S.puz.opts.includes(S.used[0])); S.players[1].out = true; assert.equal(R.due(S, 1), 'cat'); S.players[1].out = false; R.pickCat(S, 0, 0); R.startSolving(S, 0); assert.ok(R.answer(S, 0, { g: right(0), ms: 19900 }, S.endsAt + 900)); assert.equal(S.prog[0].doneMs, 19900);
// someone joins while the others are solving
const seat = R.addPlayer(S, { name: 'D' }); assert.ok(R.answer(S, seat, { g: right(seat), ms: 19950 }, S.endsAt + 1000)); R.endRound(S, S.endsAt + 1600); assert.equal(S.players[seat].pts, 2);
R.startRound(S, 0); assert.equal(S.picker, 2); R.pickCat(S, 2, 0); R.startSolving(S, 0); R.shiftClocks(S, 1000); assert.equal(S.goAt, R.COUNTDOWN_MS + 1000); R.endRound(S, S.endsAt + 1600); assert.equal(S.phase, 'over'); assert.deepEqual(S.winners, [0]); assert.ok(!R.canJoin(S));
console.log('OK');
