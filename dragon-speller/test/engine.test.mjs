// node dragon-speller/test/engine.test.mjs
import assert from 'node:assert';
import { GRADES, wrongs, readWords, choose, answer, empty, merge, lists, due, kindFor, gapsOf, extras, okWord, strength, eggs, DRAGONS } from '../engine.js';
import { NAMES, dragon } from '../dragon.js';
const all = GRADES.flatMap(([, w]) => w); assert.equal(new Set(all).size, all.length); assert.equal(all.length, 180);
for (const w of all) { const l = w.toLowerCase(); assert(okWord(l), w); for (let k = 0; k < 5; k++) { const x = wrongs(l); assert.equal(new Set(x).size, 3, w); assert(!x.includes(l)); } const g = gapsOf(l); assert(g.length >= 2 && g.every((i) => l[i])); assert(extras(l, 3).every((c) => !l.includes(c))); }
assert.deepEqual(readWords('Spelling Words\nName: Sam\n1. Because\n2) friend\n3 - people,  school\n• don’t\n12\nbecause'), ['because', 'friend', 'people', 'school', "don't"]);
assert.deepEqual(readWords('cat dog'), ['cat', 'dog']);
const d = empty(); for (let i = 0; i < 9; i++) answer(d, 'cat', true, 1000); assert.equal(strength(d, 'cat'), 5); answer(d, 'cat', false, 2000); assert.equal(strength(d, 'cat'), 4);
assert.equal(due(d, 3000).length, 0); assert.equal(due(d, 3000 + 8 * 864e5).length, 1);
assert.equal(choose(d, all).length, 8); assert.equal(choose(d, ['cat']).length, 1); for (let s = 0; s < 6; s++) assert(kindFor(s, 'cat'));
const m = merge({ words: { cat: [1, 5] }, lists: { labc: { n: 'A', w: ['cat', '<b>'], t: 1 } }, warm: 10 }, { words: { cat: [3, 9] }, lists: { labc: { x: 4 }, lxyz: { n: 'B', w: ['dog'], t: 2 } }, warm: 30, g: 4, t: 5 });
assert.deepEqual(m.words.cat, [3, 9]); assert.deepEqual(lists(m).map(([k]) => k), ['lxyz']); assert.equal(m.g, 4); assert.equal(eggs(m), 2);
const big = { words: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['w' + [...i.toString(26)].map((c) => String.fromCharCode(97 + parseInt(c, 26))).join('') + 'abcdef', [5, 1798329514000 + i]])), lists: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['l' + (1000 + i), { n: 'x', w: all.slice(0, 40).map((w) => w.toLowerCase()), t: i + 1 }])) };
assert(JSON.stringify(merge(null, big)).length < 60000, 'fits the save limit'); assert.equal(NAMES.length, DRAGONS); assert(dragon(23).includes('svg'));
console.log('Dragon Speller: all OK');
