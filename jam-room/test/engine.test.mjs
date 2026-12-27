// node jam-room/test/engine.test.mjs
import assert from 'node:assert';
import { encode, decode, merge, list, TUNES, STRUMS, LOOPS, lessons, fromSong, CHORDS, BEATS, okSound, MAX_NOTES, MAX_SONGS } from '../engine.js';
const song = [[0, 0], [250, 24], [250, 90], [1000, 45], [13000, 85], [20010, 32]];
assert.deepEqual(decode(encode(song)), [[0, 0], [250, 24], [250, 90], [1000, 45], [13000, 85], [20010, 32]]);
for (const bad of ['', 'a', 'a00', 'b0000', 'a00zz', 'a<b>c', null, 'a' + '000'.repeat(4)]) if (bad !== 'a' + '000'.repeat(4)) assert.equal(decode(bad), null, String(bad));
const long = encode(Array.from({ length: 900 }, (_, i) => [i * 50, i % 25])); assert.equal(decode(long).length, MAX_NOTES); assert(long.length < 2500);
for (const [, name, t] of TUNES) assert(t.length >= 12 && t.every((k) => Number.isInteger(k) && k >= 0 && k <= 16), name);
for (const [, name, t] of [...STRUMS, ...LOOPS]) assert(t.length >= 8 && t.every(okSound), name);
assert(lessons('bells').length >= 18, `bells ${lessons('bells').length}`); for (const k of ['bells', 'guitar', 'drums']) for (const [, , t] of lessons(k)) assert(t.every(okSound));
assert.deepEqual(fromSong([[0, 3], [5, 41], [9, 60], [12, 7]], 'piano'), [3, 7]); assert.deepEqual(fromSong([[0, 3], [5, 41], [9, 60]], 'guitar'), [41]);
for (const [, s] of CHORDS) assert.equal(s.length, 6);
for (const b of Object.values(BEATS)) if (b) assert(b.steps.length === 8 && b.steps.flat().every(okSound));
const A = { songs: { aaaa: { n: 1, s: 'a0000', t: 1 }, bbbb: { n: 2, s: 'a0001', t: 2 } } }, B = { songs: { aaaa: { x: 5 }, cccc: { n: 3, s: 'nope', t: 3 } } };
for (const m of [merge(A, B), merge(B, A)]) assert.deepEqual(list(m).map(([k]) => k), ['bbbb']);   // thrown away stays thrown away
const many = { songs: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['s' + (1000 + i), { n: i, s: long, t: i + 1 }])) }, M = merge(null, many);
assert.equal(list(M).length, MAX_SONGS); assert(JSON.stringify(M).length < 60000, 'fits the save limit');
console.log('Jam Room: all OK');
