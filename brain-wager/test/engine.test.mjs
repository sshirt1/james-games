// Run: node brain-wager/test/engine.test.mjs
import assert from 'node:assert/strict';
import E, { isRight, norm, pickQuestions, standings } from '../engine.js';
import { ADULT, KIDS } from '../questions.js';

const yes = [
  ['paris', ['Paris']], ['The Pacific', ['Pacific']], ['pacfic', ['Pacific']], ['Tchaikovksy', ['Tchaikovsky']],
  ['seven', ['7']], ['twenty-four', ['24']], ['one hundred', ['100']], ['5,280', ['5280']], ['Washington D.C.', ['Washington, D.C.']],
  ['bats', ['Bat']], ['Champs Élysées', ['Champs-Elysees']], ['tic tac toe', ['Tic-tac-toe']], ['rubiks cube', ["Rubik's Cube"]],
  ['Mjolnir', ['Mjölnir']], ['15:00', ['1500']], ['heards', ['herds']],
];
const no = [
  ['1946', ['1945']], ['mark', ['Mars']], ['iowa', ['Ohio']], ['', ['x']], ['six', ['7']], ['australia', ['Austria']],
  ['jupiter', ['Saturn']], ['paris london', ['Paris']],
];
for (const [a, acc] of yes) assert.ok(isRight(a, acc), `should accept ${a} for ${acc}`);
for (const [a, acc] of no) assert.ok(!isRight(a, acc), `should refuse ${a} for ${acc}`);
assert.equal(norm('The  Eiffel Tower!'), 'eiffel tower');

// every question: well formed, unique id, and each accepted answer counts
const ids = new Set();
for (const row of [...ADULT, ...KIDS]) {
  const [id, cat, d, q, a] = row;
  assert.ok(/^[ak]\d{4}$/.test(id) && !ids.has(id), `id ${id}`); ids.add(id);
  assert.ok(E.CATS[cat], `cat ${cat}`); assert.ok([1, 2, 3].includes(d)); assert.ok(q.length > 8 && Array.isArray(a) && a.length);
  for (const x of a) assert.ok(isRight(x, a), `${id} ${x}`);
}

// picking: right count, no repeats, prefers unseen, difficulty mix
const p = pickQuestions(ADULT, 15, { seed: 7 });
assert.equal(p.length, 15); assert.equal(new Set(p.map((q) => q.id)).size, 15);
const d = [1, 2, 3].map((k) => p.filter((q) => q.d === k).length);
assert.deepEqual(d, [6, 6, 3]);
const seen = new Map(ADULT.slice(0, ADULT.length - 5).map((r, i) => [r[0], i]));
const p2 = pickQuestions(ADULT, 10, { seen, seed: 3 });
assert.equal(p2.filter((q) => !seen.has(q.id)).length, 5, 'uses all 5 fresh ones first');
assert.ok(p2.filter((q) => seen.has(q.id)).every((q) => seen.get(q.id) < 20), 'then the longest-ago');

// a short live game
const qs = pickQuestions(KIDS, 3, { seed: 1 });
const S = E.newGame({ players: [{ name: 'A' }, { name: 'B' }], cfg: { n: 3, secs: 30, rounds: 2, champ: 'total' }, rounds: [qs, pickQuestions(KIDS, 3, { seed: 2 })] });
E.startQuestion(S, 0);
assert.equal(E.setDraft(S, 0, qs[0].a[0], 3, true), null);
assert.equal(E.setDraft(S, 1, 'nope', null), null);
E.closeQuestion(S, 1);
assert.equal(S.rounds[0].res[0][0].pts, 3); assert.equal(S.rounds[0].res[1][0].c, 1); // ran out: smallest number
assert.equal(E.challenge(S, 1, 0, 0), null); assert.equal(E.judge(S, 1, 0, 0, true), null);
assert.equal(S.rounds[0].res[1][0].pts, 1);
E.next(S, 2); assert.equal(S.phase, 'q'); assert.equal(E.setDraft(S, 0, 'x', 3), 'You already used that number.');
E.closeQuestion(S, 3); E.next(S, 4); E.closeQuestion(S, 5); E.next(S, 6);
assert.equal(S.phase, 'roundEnd');
E.next(S, 7); assert.equal(S.round, 1);
for (let i = 0; i < 3; i++) { E.closeQuestion(S, 8); E.next(S, 9); }
assert.equal(S.phase, 'over');

// standings: total, tiebreak by rounds won, dropping the lowest round
const st = standings([[10, 0, 5], [5, 5, 5], [0, 15, 0]], { champ: 'total' });
assert.deepEqual(st.map((x) => [x.seat, x.place]), [[0, 1], [1, 2], [2, 2]]);   // all 15: seat 0 won 2 rounds
const st2 = standings([[10, 0, 5], [5, 5, 5], [0, 15, 0]], { champ: 'drop' });
assert.deepEqual(st2.map((x) => [x.seat, x.counted]), [[0, 15], [2, 15], [1, 10]]);
console.log('engine ok:', ADULT.length, 'adult and', KIDS.length, 'kids questions');
