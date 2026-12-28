// node jam-room/test/engine.test.mjs
import assert from 'node:assert';
import { BOWS, bowed, bowMidi, isBow, isOff, OFF, VOICES, pitches, encode, decode, merge, list, TUNES, STRUMS, LOOPS, lessons, fromSong, CHORDS, BEATS, okSound, kindOf, chordOn, bpmOf, msOf, MAX_NOTES, MAX_SONGS } from '../engine.js';
const song = [[0, 0], [250, 24], [250, 90], [1000, 45], [13000, 85], [20010, 32]];
assert.deepEqual(decode(encode(song)), [[0, 0], [250, 24], [250, 90], [1000, 45], [13000, 85], [20010, 32]]);
for (const bad of ['', 'a', 'a00', 'b0000', 'a00zz', 'a<b>c', null, 'a' + '000'.repeat(4)]) if (bad !== 'a' + '000'.repeat(4)) assert.equal(decode(bad), null, String(bad));
const long = encode(Array.from({ length: 900 }, (_, i) => [i * 50, i % 25])); assert.equal(decode(long).length, MAX_NOTES); assert(long.length < 2500);
for (const [, name, t] of TUNES) assert(t.length >= 12 && t.every((k) => Number.isInteger(k) && k >= 0 && k <= 16), name);
for (const [, name, t] of [...STRUMS, ...LOOPS]) assert(t.length >= 8 && t.every(okSound), name);
assert(lessons('bells').length >= 18, `bells ${lessons('bells').length}`); for (const k of ['bells', 'guitar', 'drums']) for (const [, , t] of lessons(k)) assert(t.every(okSound));
assert.deepEqual(fromSong([[0, 3], [5, 41], [9, 60], [12, 7]], 'piano'), [3, 7]); assert.deepEqual(fromSong([[0, 3], [5, 41], [9, 60]], 'guitar'), [41]);
for (const [, s] of CHORDS) assert.equal(s.length, 6);
for (const b of Object.values(BEATS)) if (b) assert([6, 8].includes(b.steps.length) && b.steps.flat().every(okSound));
const A = { songs: { aaaa: { n: 1, s: 'a0000', t: 1 }, bbbb: { n: 2, s: 'a0001', t: 2 } } }, B = { songs: { aaaa: { x: 5 }, cccc: { n: 3, s: 'nope', t: 3 } } };
for (const m of [merge(A, B), merge(B, A)]) assert.deepEqual(list(m).map(([k]) => k), ['bbbb']);   // thrown away stays thrown away
const many = { songs: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['s' + (1000 + i), { n: i, s: long, t: i + 1 }])) }, M = merge(null, many);
assert.equal(list(M).length, MAX_SONGS); assert(JSON.stringify(M).length < 60000, 'fits the save limit');
for (const c of [100, 124, 130, 214]) assert(okSound(c) && kindOf(c) === 'piano'); for (const c of [98, 125, 129, 155, 215]) assert(!okSound(c), String(c)); assert.equal(decode('a002s')[0][1], 100);
assert.deepEqual(chordOn(0, 'fit'), { name: 'C', keys: [0, 4, 7] }); assert.equal(chordOn(9, 'fit').name, 'A minor'); assert.equal(chordOn(9, 'happy').name, 'A'); for (let k = 0; k < 25; k++) for (const m of ['fit', 'happy', 'sad']) { const { keys } = chordOn(k, m); assert(keys[0] === k && new Set(keys).size === 3 && keys.every((x) => x >= 0 && x < 25)); }
assert.deepEqual(fromSong([[0, 0], [0, 4], [0, 7], [0, 100], [500, 132]], 'piano'), [0, 2]); assert.equal(bpmOf('Rock'), 115); assert.equal(Math.round(msOf(120)), 250);
// 🎻 strings: every spot has a sound, and the piano's Violin is in tune with its keys
for (let i = 0; i < 4; i++) for (const o of BOWS[i][2]) for (let u = 0; u < 7; u++) { const s = bowed(i, o + u); assert(s.every((c) => isBow(c) && okSound(c) && okSound(c + OFF) && isOff(c + OFF) && kindOf(c) === 'strings')); assert.equal(bowMidi(s[0]), o + u); if (i === 3) assert.deepEqual(s.map(bowMidi), [o + u, o + u - 12, o + u - 24]); }
assert.equal(bowMidi(0 + VOICES.find((v) => v[0] === 'Violin')[2]), 60); for (const [n, , add] of VOICES) for (const k of [0, 24]) assert(okSound(k + add), n); for (const c of [245, 249, 275, 312, 319, 406, 446, 475, 879, 912, 1000]) assert(!okSound(c), String(c));
for (const [, , t] of TUNES) for (const [, add, open, c4] of BOWS) for (const k of t) assert(open.some((o) => k + c4 >= o && k + c4 < o + 7), 'every tune fits on every string instrument');
for (let c = 0; c < 480; c++) if (okSound(c) && !(c >= 90 && c < 100) && !(c >= 100 && c < 275)) assert(pitches(c).length && pitches(c).every((k) => k >= 0 && k <= 24), String(c)); assert.deepEqual(pitches(40), [0, 4, 7]); assert.deepEqual(pitches(95), []);
assert.deepEqual(decode(encode([[0, 290], [500, 890], [500, 292]])), [[0, 290], [500, 890], [500, 292]]); assert.deepEqual(fromSong([[0, 285], [0, 0], [400, 885], [500, 287]], 'strings'), [0, 2]);
for (const c of [400, 405, 410, 445]) assert(okSound(c) && kindOf(c) === 'guitar'); assert.equal(kindOf(450), 'piano'); assert.deepEqual(fromSong([[0, 41], [300, 402], [500, 420]], 'guitar'), [41, 42]); assert.deepEqual(pitches(400), pitches(40));
console.log('Jam Room: all OK');
