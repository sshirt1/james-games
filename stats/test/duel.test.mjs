// node stats/test/duel.test.mjs   (the rules in pinochle/js/duel.js)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// only the rules: the rest needs a browser
const src = readFileSync(new URL('../../pinochle/js/duel.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').split('const CSS')[0];
const { roundWinner, score, newRound, afterFinish, clock, starter, counted, headStart } = await import(`data:text/javascript,${encodeURIComponent(src)}`);
assert.equal(roundWinner({ t: [5, null] }), null); assert.equal(roundWinner({ t: [5, 9] }), 0); assert.equal(roundWinner({ t: [-1, 9] }), 1); assert.equal(roundWinner({ t: [5, -1] }), 0); assert.equal(roundWinner({ t: [-1, -1] }), -1); assert.equal(roundWinner({ t: [7, 7] }), -1);
// a whole challenge: whose turn it is, all the way through
const S = { o: { rounds: 3 }, r: [] }, turns = []; let turn = 0;
const go = (ms) => { const r = S.r.at(-1); if (!r || r.t.every((x) => x != null)) { assert.equal(turn, starter(S.r.length)); newRound(S, {}); } const c = S.r.at(-1); assert.equal(c.t[turn], null); c.t[turn] = ms; const a = afterFinish(S); turns.push(turn); if (a.done) return a; turn = a.turn; return a; };
go(10); go(20); assert.deepEqual(score(S), [1, 0]); assert.equal(turn, 1); go(30); assert.equal(turn, 0); go(40); assert.deepEqual(score(S), [1, 1]); assert.equal(turn, 0); go(5); const end = go(9);
assert.deepEqual(turns, [0, 1, 1, 0, 0, 1]); assert.deepEqual(end, { turn: null, done: true, winners: [0] });
// it stops early once nobody can catch up, and a tie has two winners
const T = { o: { rounds: 3 }, r: [{ t: [1, 2] }, { t: [1, 2] }] }; assert.deepEqual(afterFinish(T).winners, [0]); assert.deepEqual(afterFinish({ o: { rounds: 1 }, r: [{ t: [-1, -1] }] }).winners, [0, 1]);
assert.equal(clock(-1), '🏳️ gave up'); assert.equal(clock(9500), '9.5 sec'); assert.equal(clock(125000), '2:05'); assert.equal(clock(3.7e6), '1 hr 1 min');
// ⚖️ a head start: seat 1's time counts 30 seconds quicker; giving up stays giving up; nothing below 0
const H = { hs: 30, hb: 1 };
assert.equal(roundWinner({ t: [60000, 80000] }, H), 1); assert.equal(roundWinner({ t: [60000, 90000] }, H), -1); assert.equal(roundWinner({ t: [50000, 90000] }, H), 0);
assert.equal(roundWinner({ t: [5000, -1] }, H), 0); assert.equal(counted({ t: [0, 10000] }, 1, H), 0); assert.equal(counted({ t: [0, 10000] }, 0, H), 0);
assert.equal(headStart({ hs: 0, hb: 1 }), null); assert.equal(headStart({ rounds: 3 }), null); assert.equal(headStart({ hs: 15, hb: 2 }), null);
assert.deepEqual(score({ o: { rounds: 3, ...H }, r: [{ t: [60000, 80000] }, { t: [60000, 95000] }] }), [1, 1]);
assert.deepEqual(afterFinish({ o: { rounds: 1, hs: 60, hb: 0 }, r: [{ t: [100000, 50000] }] }).winners, [0]);
console.log('OK');
