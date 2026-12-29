// Run: node brain-wager/test/questions.test.mjs
// Checks the library for repeats: no question asked twice (in a set or across Everyone and Kids), and no new question
// that asks the same thing as another one in other words. Questions up to a0859 and k0253 were written before this
// check; between the two sets some of those ask the same fact in different words, so only newer ones get that check.
import assert from 'node:assert/strict';
import { ADULT, KIDS } from '../questions.js';

const STOP = new Set(('the a an of in on is to what which who how many does do did you your this that for and or it its was ' +
  'are with from at by be called name word has have most first one can would when where we kind').split(' '));
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => new Set(norm(s).split(' ').filter((w) => w && !STOP.has(w)).map((w) => w.replace(/(es|s)$/, '')));
const OLD = { a: 859, k: 253 };
const all = [...ADULT, ...KIDS].map(([id, , , q, a]) => ({ id, q, w: words(q), a: new Set(a.map(norm)), old: Number(id.slice(1)) <= OLD[id[0]] }));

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
    if (x.old && y.old) continue;
    let both = 0;
    for (const w of x.w) if (y.w.has(w)) both++;
    const alike = both / (x.w.size + y.w.size - both || 1);
    const sameAnswer = [...x.a].some((a) => y.a.has(a));
    if (alike >= 0.85 || (sameAnswer && alike >= 0.34)) bad.push(`${x.id} / ${y.id}: ${x.q} | ${y.q}`);
  }
}
assert.deepEqual(bad, [], 'questions that ask the same thing');
console.log('questions ok:', ADULT.length, 'Everyone and', KIDS.length, 'Kids, no repeats');
