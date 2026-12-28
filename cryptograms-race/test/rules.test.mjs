// node cryptograms-race/test/rules.test.mjs
import assert from 'node:assert/strict';
import * as R from '../rules.js';
import { QUOTES } from '../quotes.js';
import { addSeen, hasSeen, joinSeen } from '../../cryptograms/engine.js';
import { LEVELS } from '../../cryptograms/levels.js';
const solo = new Set(LEVELS.map((l) => l[0])), seen = new Set();
assert.ok(QUOTES.length >= 500);
QUOTES.forEach(([q, by, from, ...given], i) => {
  assert.ok(!solo.has(q) && !seen.has(q), `${q} is there twice`); seen.add(q); assert.ok(by && from); assert.match(q, /^[A-Za-z .,;:!?’-]+$/); assert.equal(given.length, 3);
  R.DIFFS.forEach((diff, k) => { const p = R.puzzleOf({ diff, q: i, seed: 987654321 }); assert.equal(Object.keys(p.given).length, given[k].length); assert.ok(R.letters(p).length >= 4, q); assert.ok(Math.max(...p.words.map((w) => w.length)) <= 15, q); });
});
for (const d of R.DIFFS) assert.ok(R.pool(d).length >= 300, `${d}: ${R.pool(d).length}`);
assert.deepEqual(R.cleanCfg({ diff: 'x', rounds: 5, time: 0 }), { ...R.DEFAULT_CFG, rounds: 5, time: 0 });
let x = .3; const rnd = () => (x = (x * 9301 + .49297) % 1);
const S = R.newGame({ players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], cfg: { rounds: 3, hints: 1, time: 180 }, now: 1000 });
R.startRound(S, 1000, rnd); let p = R.puzzleOf(S.puz), t = S.goAt; const all = (q) => Object.fromEntries(R.letters(q).map((c) => [c, q.answer[c]]));
assert.equal(S.endsAt, t + 180000); assert.deepEqual(p, R.puzzleOf(S.puz));
assert.ok(!R.progress(S, 0, { g: all(p), v: 1 }, t - 1, p), 'nothing counts before Go');
const [c1, c2] = R.letters(p); const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((a) => !Object.values(p.answer).includes(a));
assert.ok(R.progress(S, 0, { g: { [c1]: free, [c2]: free, zz: 'A', [Object.keys(p.given)[0]]: free }, v: 2, h: 9 }, t + 5, p));
assert.deepEqual(S.prog[0].g, { [c1]: free }, 'one letter once, never a given one'); assert.equal(S.prog[0].h, 1, 'hints stay within the limit');
assert.ok(!R.progress(S, 0, { g: {}, v: 1 }, t + 6, p), 'an old message changes nothing');
assert.ok(R.progress(S, 1, { g: all(p), v: 1 }, t + 9000, p)); assert.equal(S.prog[1].doneMs, 9000); assert.ok(!R.shouldEnd(S, t + 9001, [0, 1, 2]));
assert.ok(R.progress(S, 0, { g: all(p), v: 3 }, t + 9500, p)); assert.ok(R.progress(S, 2, { quit: true }, t + 9600, p)); assert.ok(R.shouldEnd(S, t + 9601, [0, 1, 2]));
R.endRound(S, t + 9601, p); assert.deepEqual(S.players.map((q) => q.pts), [2, 3, 0]); assert.equal(S.phase, 'results');
// joining in the middle, and waiting for someone who dropped out
R.startRound(S, 50000, rnd); assert.equal(new Set(S.used).size, 2); p = R.puzzleOf(S.puz); t = S.goAt; assert.ok(R.canJoin(S)); const k = R.addPlayer(S, { name: 'D' }); assert.equal(k, 3);
for (const s of [0, 1, 3]) R.progress(S, s, { g: all(p), v: 1 }, t + 100 * (s + 1), p); S.players[2].away = true;
assert.ok(!R.shouldEnd(S, t + 500, [0, 1, 3])); assert.equal(S.waitAway, t + 500 + R.AWAY_WAIT_MS); assert.ok(R.shouldEnd(S, S.waitAway, [0, 1, 3]));
R.shiftClocks(S, 10); assert.equal(S.goAt, t + 10); R.endRound(S, t + 1000, p); assert.deepEqual(S.players.map((q) => q.pts), [5, 5, 0, 1]);
R.startRound(S, 90000, rnd); p = R.puzzleOf(S.puz); assert.ok(R.shouldEnd(S, S.endsAt, [0])); R.endRound(S, S.endsAt, p, 'time'); assert.equal(S.phase, 'over'); assert.deepEqual(S.winners, [0, 1]); assert.ok(!R.canJoin(S));
// new quotes first: with three players who have each had some, everything nobody has had comes up before any repeat
let h = ['', '', '']; for (let i = 0; i < 90; i++) h[i % 3] = addSeen(h[i % 3], R.pool('hard')[i]);
const L = R.newGame({ players: [{}, {}], cfg: { diff: 'hard' } }), left = R.pool('hard').length - 90, had = new Set();
for (let i = 0; i < left; i++) { R.startRound(L, 1, rnd, h); assert.ok(!had.has(L.puz.q) && h.every((x) => !hasSeen(x, L.puz.q))); had.add(L.puz.q); h = h.map((x) => addSeen(x, L.puz.q)); }
R.startRound(L, 1, rnd, h); assert.ok(h.some((x) => !hasSeen(x, L.puz.q)));
assert.equal(joinSeen('8', '01'), '81'); assert.equal(joinSeen('<x>', '3'), '3');
console.log('OK');
