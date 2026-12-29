// node dragon-speller/test/engine.test.mjs
import assert from 'node:assert';
import { GRADES, rightSoFar, readWords, choose, answer, empty, merge, lists, due, kindFor, extras, okWord, strength, eggs, DRAGONS, reorder, sortNames, label, round, packLists, cleanPack, known, toLearn, nextList } from '../engine.js';
import { NAMES, dragon } from '../dragon.js';
const all = GRADES.flatMap(([, w]) => w); assert.equal(new Set(all).size, all.length); assert.equal(all.length, 180);
for (const w of all) { const l = w.toLowerCase(); assert(okWord(l), w); assert(extras(l, 3).every((c) => !l.includes(c))); }
assert.deepEqual(readWords('Spelling Words\nName: Sam\n1. Because\n2) friend\n3 - people,  school\n• don’t\n12\nbecause'), ['because', 'friend', 'people', 'school', "don't"]);
assert.deepEqual(readWords('cat dog'), ['cat', 'dog']);
const d = empty(); for (let i = 0; i < 9; i++) answer(d, 'cat', true, 1000); assert.equal(strength(d, 'cat'), 5); answer(d, 'cat', false, 2000); assert.equal(strength(d, 'cat'), 4);
assert.equal(due(d, 3000).length, 0); assert.equal(due(d, 3000 + 8 * 864e5).length, 1);
assert.equal(choose(d, all).length, 8); assert.equal(choose(d, ['cat']).length, 1); for (let s = 0; s < 6; s++) assert.equal(kindFor(s, 0), 'type', 'no hints unless tiles are on'); assert.equal(kindFor(0, 1), 'tiles'); assert.equal(kindFor(4, 1), 'type');
assert.equal(rightSoFar('believe', 'beleive'), 3); assert.equal(rightSoFar('money', 'mony'), 3); assert.equal(rightSoFar('cat', 'cats'), 3);
assert.equal(empty().g, null); assert.equal(merge(null, { warm: 5, t: 0 }).g, null); assert.equal(merge({ g: 3, help: 1, zap: 4, t: 5 }, { zap: 9 }).zap, 9);
const m = merge({ words: { cat: [1, 5] }, lists: { labc: { n: 'A', w: ['cat', '<b>'], t: 1 } }, warm: 10 }, { words: { cat: [3, 9] }, lists: { labc: { x: 4 }, lxyz: { n: 'B', w: ['dog'], t: 2 } }, warm: 30, g: 4, t: 5 });
assert.deepEqual(m.words.cat, [3, 9]); assert.deepEqual(lists(m).map(([k]) => k), ['lxyz']); assert.equal(m.g, 4); assert.equal(eggs(m), 2);
const big = { words: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['w' + [...i.toString(26)].map((c) => String.fromCharCode(97 + parseInt(c, 26))).join('') + 'abcdef', [5, 1798329514000 + i]])), lists: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['l' + (1000 + i), { n: 'x', w: all.slice(0, 40).map((w) => w.toLowerCase()), t: i + 1 }])) };
assert(JSON.stringify(merge(null, big)).length < 60000, 'fits the save limit'); assert.equal(NAMES.length, DRAGONS); assert(dragon(23).includes('svg'));
// order: made first comes first, ↕️ wins, new lists go last; the newest change wins between devices, whichever side it's on
const o = empty(); [['l20aa', '20', 1], ['l14aa', '14', 2], ['l15aa', '15', 3], ['l9aaa', '9', 4]].forEach(([k, n, t], i) => { o.lists[k] = { n, w: ['cat', 'dog', 'sun'].slice(0, i + 1), t }; });
const ids = (x) => lists(x).map(([, l]) => l.n).join(); assert.equal(ids(o), '20,14,15,9'); const old = structuredClone(o); reorder(o, sortNames(o, Object.keys(o.lists)), 5000); assert.equal(ids(o), '9,14,15,20'); o.lists.lnew = { n: 'New', w: ['a'], t: 1798504659860 }; assert.equal(ids(o), '9,14,15,20,New');
for (const x of [merge(o, old), merge(old, o)]) assert.equal(ids(x), '9,14,15,20,New'); assert.equal(label('14'), 'List 14'); assert.equal(label('Week 2'), 'Week 2');
// a round: the whole list, plus earlier words that aren't in it already
const r1 = round(empty(), ['aa', 'bb'], ['bb', 'cc', 'dd', 'cc', 'ee'], 5); assert.deepEqual(r1.slice(0, 2), ['aa', 'bb']); assert.deepEqual(r1.slice(2).sort(), ['cc', 'dd', 'ee']); assert.equal(round(empty(), ['aa'], all.map((w) => w.toLowerCase()), 5).length, 6); assert.equal(round(empty(), ['aa'], ['bb'], 0).length, 1);
// learned: right twice, or once on a test; a miss on a test takes it back
const e = empty(); answer(e, 'cat', true, 1); assert(!known(e, 'cat')); answer(e, 'cat', true, 2); assert(known(e, 'cat')); answer(e, 'dog', true, 1, true); assert(known(e, 'dog')); for (let i = 0; i < 5; i++) answer(e, 'sun', true, i); answer(e, 'sun', false, 9, true); assert(!known(e, 'sun')); answer(e, 'hat', false, 1, true); assert.equal(strength(e, 'hat'), 0);
assert.deepEqual(toLearn(e, ['cat', 'dog', 'sun']), ['sun']); const S = [['cat'], ['dog'], ['sun'], ['pig']]; assert.equal(nextList(e, S, 0), 2); assert.equal(nextList(e, S, 3), 3); assert.equal(nextList(e, [['pig'], ['cat']], 1), 0); assert.equal(nextList(e, [['cat'], ['dog']], 0), -1);
// links
assert.deepEqual(packLists(o, ['l20aa', 'l14aa', 'lgone']).map((x) => x[1]), ['14', '20']); assert.equal(cleanPack({ n: 'x', l: [['bad id', 'n', ['cat']]] }), null); assert.deepEqual(cleanPack({ n: 'x', l: [['labc', 'n', ['cat', '<b>', 3]]] }), { n: 'x', l: [['labc', 'n', ['cat']]] });
const c = '0123456789', pk = (p) => ({ packs: { [c]: p } }); assert.equal(merge(pk({ n: 'A', t: 1 }), pk({ x: 1, t: 2 })).packs[c].x, 1); assert.equal(merge(pk({ x: 1, t: 2 }), pk({ n: 'A', t: 3, own: 1, l: ['labc', '<'], d: 1 })).packs[c].l.length, 1); assert.deepEqual(merge(null, { packs: { bad: { n: 'A', t: 1 } } }).packs, {});
// 💬 sentences: each has its word once, and the blank hides it
const { SENTENCES, blank } = await import('../sentences.js'), { existsSync, readdirSync, readFileSync } = await import('node:fs'), V = new URL('../voice/', import.meta.url);
for (const [w, q] of Object.entries(SENTENCES)) { assert(okWord(w), w); assert.equal(q.match(new RegExp(`\\b${w}\\b`, 'gi'))?.length, 1, w); assert(!new RegExp(`\\b${w}\\b`, 'i').test(blank(w)), w); assert(existsSync(new URL(w + '.bin', V)), `no recording: ${w}`); }
for (const [, ws] of GRADES) for (const w of ws) assert(SENTENCES[w], `no sentence: ${w}`);
for (const f of readdirSync(V)) { const b = readFileSync(new URL(f, V)), n = [0, 2, 4].map((i) => b.readUInt16LE(i)); assert.equal(6 + n[0] + n[1] + n[2], b.length, f); assert(n[0] && n[1] >= n[0], f); assert.equal(!!n[2], f.slice(0, -4) in SENTENCES, f); }
console.log('Dragon Speller: all OK');
