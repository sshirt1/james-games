// node pinochle/test/turns.test.mjs — the rules of ✏️ take-turns challenges (pinochle/js/turns-rules.js)
import assert from 'node:assert/strict';
import { total, next, score, made, give, guess, together, misses, MISSES, CAP } from '../js/turns-rules.js';
// 2 each: Ann (seat 0) makes, Ben guesses and makes, Ann guesses and makes, Ben guesses and makes, Ann guesses: the end
const S = { o: { rounds: 2 }, r: [] };
assert.equal(total(S), 4); assert.deepEqual(next(S), { kind: 'give', seat: 0 });
assert.equal(give(S, 0, 'a1'), 1); assert.deepEqual(next(S), { kind: 'guess', seat: 1 });
assert.deepEqual(guess(S, 1, 'x', [0, 3]), { turn: 1, done: false }); assert.deepEqual(next(S), { kind: 'give', seat: 1 }); assert.deepEqual(S.r[0].p, [0, 3]);
give(S, 1, 'b1'); guess(S, 0, 'x', [1, 2]); assert.deepEqual(S.r[1].p, [2, 1], 'points go to the right seats');
give(S, 0, 'a2'); guess(S, 1, 'x', [1, 0]); give(S, 1, 'b2'); assert.equal(made(S, 0), 2); assert.equal(made(S, 1), 2);
const end = guess(S, 0, 'x', [0, 1]); assert.equal(next(S), null);
assert.deepEqual(score(S), [2 + 1 + 1, 3 + 1]); assert.deepEqual(end, { turn: null, done: true, winners: [0, 1] });
// one point more wins
const T = { o: { rounds: 1 }, r: [] }; give(T, 0, 1); guess(T, 1, 1, [1, 1]); give(T, 1, 1); assert.deepEqual(guess(T, 0, 1, [0, 1]).winners, [0]);
// a 🔗 link starts with seat 1's: seat 0 (whoever takes it) guesses first
const L = { o: { rounds: 3 }, r: [] }; give(L, 1, 'c'); assert.deepEqual(next(L), { kind: 'guess', seat: 0 });
// 🤝 a team game, 10 turns: both score together, nobody wins, it ends after 5 each
const ten = { m: 'ten', o: { rounds: 5 }, r: [] };
for (let i = 0; i < 10; i++) { const k = i % 2; give(ten, k, i); const w = guess(ten, 1 - k, 0, [4, 4]); assert.equal(w.done, i === 9); if (i === 9) assert.deepEqual(w.winners, []); else assert.equal(w.turn, 1 - k); }
assert.equal(together(ten), 40); assert.equal(next(ten), null); assert.deepEqual(ten.r[0].p, [4, 4]);
// 💔 keep going: misses (0 points) end it at the third, however long it ran
const run = { m: 'miss', o: { rounds: 5 }, r: [] }; const pts = [3, 0, 4, 2, 0, 3, 3, 4, 0];
pts.forEach((p, i) => { assert(next(run), 'still going'); give(run, i % 2, i); const w = guess(run, 1 - (i % 2), 0, [p, p]); assert.equal(w.done, i === 8, `turn ${i}`); });
assert.equal(misses(run), MISSES); assert.equal(together(run), 19); assert.equal(next(run), null); assert.equal(total(run), CAP);
console.log('turns: all OK');
