// node jam-room/test/midi.test.mjs [a.mid]   (with a file: shows what Jam Room would make of it)
import assert from 'node:assert'; import fs from 'node:fs';
import { sniff, readMidi, lineOf, fitKeys, blacks, partsOf, packTune, openTune, nameOf, cleanName, emptyTunes, mergeTunes, listTunes, MAX_TUNES, MAX_LINE, MAX_GAP } from '../midi.js';
if (process.argv[2]) {
  const m = readMidi(new Uint8Array(fs.readFileSync(process.argv[2])));
  for (const p of m.parts) console.log(Math.round(p.score), p.name || '(no name)', '·', p.sound, p.notes.length, '→', lineOf(p).length);
  for (const easy of [false, true]) { const t = fitKeys(lineOf(m.parts[0]), easy), P = partsOf(t); console.log(easy ? 'easier' : 'as written', t.length, 'notes, keys', Math.min(...t.map((x) => x[1])), 'to', Math.max(...t.map((x) => x[1])), 'black', blacks(t), 'seconds', t.at(-1)[0] / 1000, 'parts', P.map((x, i) => (P[i + 1] ?? t.length) - x).join(' '), 'save', packTune(t).length); }
  process.exit();
}
const v = (n) => { const o = [n & 127]; while ((n >>= 7)) o.unshift((n & 127) | 128); return o; }, str = (s) => [...s].map((c) => c.charCodeAt(0)), n32 = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const track = (ev) => { const d = [...ev.flat(), 0, 0xff, 0x2f, 0]; return [...str('MTrk'), ...n32(d.length), ...d]; };
const file = (tracks, div = [0, 96], fmt = 1) => new Uint8Array([...str('MThd'), 0, 0, 0, 6, 0, fmt, 0, tracks.length, ...div, ...tracks.flatMap(track)]);
const name = (s) => [0, 0xff, 3, s.length, ...str(s)], tempo = (d, us) => [...v(d), 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255];
const notes = (ch, ks, len = 96) => ks.map((k) => [0, 0x90 | ch, k, 90, ...v(len), 0x80 | ch, k, 0]);
// speed changes, part names, drums left out, best guess first
const f = file([[tempo(0, 500000), tempo(192, 1000000)], [name('BASS'), [0, 0xc1, 33], ...notes(1, [36, 38, 40, 41, 43])], [name('MELODY'), ...notes(0, [72, 74, 76, 77])], [name('DRUMS'), ...notes(9, [36, 38, 36, 38])]]), m = readMidi(f);
assert.deepEqual(m.parts.map((p) => p.name), ['MELODY', 'BASS']); assert.equal(m.parts[1].sound, 'Bass');
assert.deepEqual(m.parts[0].notes, [[0, 500, 72], [500, 500, 74], [1000, 1000, 76], [2000, 1000, 77]]);
// running status, note-on with no loudness as a stop, words and system messages skipped, one-track files with several channels
const r = readMidi(file([[[0, 0xf0, 2, 1, 0xf7], [0, 0xff, 5, 3, ...str('la ')], [0, 0x90, 60, 90], [96, 60, 0], [0, 62, 90], [96, 62, 0], [0, 0x92, 48, 90], [96, 48, 0]]], [0, 96], 0));
assert.deepEqual(r.parts.map((p) => [p.ch, p.notes.length]).sort(), [[0, 2], [2, 1]]); assert(!JSON.stringify(r).includes('la '));
assert.deepEqual(readMidi(file([notes(0, [60], 40)], [0x100 - 25, 40])).parts[0].notes, [[0, 40, 60]]);   // film timing
// broken and other files say what they are, and never hang
for (const [b, w] of [['%PDF-1.7 aaaaaa', 'picture'], ['PK\x03\x04aaaaaaaaaa', 'xml'], ['<?xml version="1.0"?>', 'xml'], ['ID3aaaaaaaaaaaa', 'sound'], ['hello there you', 'other']]) { const u = Uint8Array.from(str(b)); assert.equal(sniff(u), w); assert.throws(() => readMidi(u), new RegExp(w)); }
assert.throws(() => readMidi(new Uint8Array(0)), /other/); assert.throws(() => readMidi(f.slice(0, 10)), /broken/); assert.throws(() => readMidi(file([[]])), /empty/);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647); for (let k = 0; k < 4000; k++) { const g = f.slice(0, k % 3 ? f.length : 14 + (rnd() % (f.length - 14))); for (let j = 0; j < 4; j++) g[14 + (rnd() % (g.length - 14 || 1))] = rnd() & 255; try { for (const p of readMidi(g).parts) { const t = fitKeys(lineOf(p)); assert(t.every(([a, c]) => Number.isFinite(a) && c >= 0 && c <= 24)); } } catch (e) { assert(/^(broken|empty|other)$/.test(e.message), e.stack); } }
// one note at a time
assert.deepEqual(lineOf({ notes: [[0, 400, 72], [0, 400, 60], [10, 400, 76], [500, 900, 79], [700, 200, 60], [1500, 200, 62]] }), [[0, 76], [500, 79], [1500, 62]]);
// keys: C minor is all white three steps down; huge ranges fold in; long waits shrink
const cm = [75, 77, 79, 80, 82, 84].map((k, i) => [i * 300, k]); assert.deepEqual(fitKeys(cm).map((x) => x[1]), [3, 5, 7, 8, 10, 12]); assert.equal(blacks(fitKeys(cm)), 3); assert.equal(blacks(fitKeys(cm, true)), 0);
const wide = fitKeys(Array.from({ length: 700 }, (_, i) => [5000 + i * 9000, i % 128])); assert(wide.length === MAX_LINE && wide.every(([, k]) => k >= 0 && k <= 24) && wide[0][0] === 0 && wide[1][0] === MAX_GAP);
for (const t of [wide, fitKeys(cm)]) { assert.deepEqual(openTune(packTune(t)), t); const P = partsOf(t); assert(P[0] === 0 && P.every((x, i) => !i || x > P[i - 1]) && P.every((x, i) => (P[i + 1] ?? t.length) - x <= 33)); }
for (const bad of ['', 'm', 'm00z00z00z00z', null, 'a0000', 'm00<00100200']) assert.equal(openTune(bad), null);
// names and the save
assert.equal(nameOf('Some-Song_From-A-Film (1).mid'), 'Some Song From A Film'); assert.equal(nameOf('.mid'), 'My new song'); assert.equal(cleanName(' <img src=x>\n a '), 'img src=x a');
const S = packTune(wide), A = { tunes: { aaaa: { n: 'One', s: S, t: 1 }, bbbb: { n: '<b>', s: S, t: 2 } } }, B = { tunes: { aaaa: { x: 5 }, cccc: { n: 'Bad', s: 'nope', t: 3 } } };
for (const q of [mergeTunes(A, B), mergeTunes(B, A)]) assert.deepEqual(listTunes(q).map(([k]) => k), ['bbbb']); assert.deepEqual(mergeTunes(null, null), emptyTunes());
const M = mergeTunes(null, { tunes: Object.fromEntries(Array.from({ length: 90 }, (_, i) => ['s' + (1000 + i), i < 30 ? { n: 'é'.repeat(40), s: S, t: i + 1 } : { x: i }])) }); assert.equal(listTunes(M).length, MAX_TUNES); assert(JSON.stringify(M).length < 60000, 'fits the save limit');
console.log('Jam Room, added songs: all OK');
