// Run: node brain-wager/test/questions.test.mjs
// Checks the library for repeats, in a set and across Everyone and Kids:
// - no question asked twice, word for word;
// - no two questions alike enough to be the same question in other words (most of their words shared);
// - no two questions with the same answer that share a fair part of their words, which is how most
//   "same fact, other words" repeats look ("What is the biggest ocean?" / "What is the largest ocean on Earth?").
// Pairs that share an answer and some words but ask different things were checked by hand and are in DIFFERENT.
// When this fails on a new question, rewrite or replace it; add a pair to DIFFERENT only after checking that the
// two really ask different things.
import assert from 'node:assert/strict';
import { ADULT, KIDS } from '../questions.js';

const STOP = new Set(('the a an of in on is to what which who how many does do did you your this that for and or it its was ' +
  'are with from at by be called name word has have most first one can would when where we kind').split(' '));
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
// Words that often say the same thing, so "biggest ocean on Earth" and "largest ocean in the world" match.
const SAME = { biggest: 'largest', big: 'large', huge: 'large', giant: 'large', earth: 'world', little: 'small', tiny: 'small',
  quickest: 'fastest', usa: 'us', america: 'us', united: 'us', kid: 'child', children: 'child' };
const words = (s) => new Set(norm(s).split(' ').filter((w) => w && !STOP.has(w)).map((w) => SAME[w] || w).map((w) => w.replace(/(es|s)$/, '')));

// Checked by hand: same answer, some shared words, but different questions.
const DIFFERENT = new Set(`
  a0001/a0981 a0004/a0879 a0056/a0959 a0088/a0969 a0088/a0995 a0090/a0996 a0096/a0665 a0105/a1002 a0620/k0220
  a0878/k0473 a0885/a0921 a0965/a1025 a0991/a0994 a0995/a1023 a1171/k0295 a1205/k0010 a1229/k0550 a1249/k0959
  a1279/k0224 a1317/k0318 a1453/k0034 a1486/k0529 a1508/a1890 a1541/k0163 a1570/k0882 a1580/k0375 a1775/k0936
  a1779/k0206 a1804/k0393 a1919/k0702 k0004/k0756 k0008/k0803 k0021/k0509 k0028/k0255 k0029/k0553 k0033/k0521
  k0039/k0529 k0101/k0876 k0213/k0480 k0251/k0491 k0346/k0694 k0421/k0505 k0451/k0794 a0026/k0226 a1373/k0232
`.trim().split(/\s+/));

const all = [...ADULT, ...KIDS].map(([id, , , q, a]) => ({ id, q, w: words(q), a: new Set(a.map(norm)) }));

const seen = new Map();
for (const x of all) {
  const k = norm(x.q);
  assert.ok(!seen.has(k), `${x.id} asks the same question as ${seen.get(k)}: ${x.q}`);
  seen.set(k, x.id);
}

const bad = [];
for (let i = 0; i < all.length; i++) {
  for (let j = i + 1; j < all.length; j++) {
    const x = all[i], y = all[j];
    let both = 0;
    for (const w of x.w) if (y.w.has(w)) both++;
    const alike = both / (x.w.size + y.w.size - both || 1);
    const sameAnswer = [...x.a].some((a) => y.a.has(a));
    if (alike >= 0.85 || (sameAnswer && alike >= 0.25 && !DIFFERENT.has(`${x.id}/${y.id}`))) {
      bad.push(`${x.id} / ${y.id}: ${x.q} | ${y.q}`);
    }
  }
}
assert.deepEqual(bad, [], 'questions that ask the same thing');
console.log('questions ok:', ADULT.length, 'Everyone and', KIDS.length, 'Kids, no repeats');
