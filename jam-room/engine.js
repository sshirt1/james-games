// 🎹 Jam Room: notes, songs and song links, with no page code (test/engine.test.js).
// A song is a list of [when in ms, sound]. Sounds: 0–24 piano (C4 to C6), 25–34 bells (33 is F#, 34 is Bb), 40–45 a strummed guitar chord,
// 50–85 one guitar string (50 + chord × 6 + string), 90–97 drums.
// The piano keys again with other sounds: 100–124 music box, 130–154 strings, 160–184 organ, 190–214 space keys, 220–244 guitar, 250–274 bells.
// Bowed strings: 280–311 violin (G3 up), 320–359 viola (G2 up), 360–399 cello (G1 up). They ring until the same number + 600 lets go.
// Electric guitar: the guitar's own numbers + 360 (400–405 chords, 410–445 strings), and 450–474 on the piano keys.
// Links hold these numbers: never change what one means.
export const MAX_MS = 90000, MAX_NOTES = 600, MAX_SONGS = 20;
export const BELLS = [72, 74, 76, 77, 79, 81, 83, 84, 78, 82];
export const CHORDS = [['C', [43, 48, 52, 55, 60, 64]], ['G', [43, 47, 50, 55, 59, 67]], ['D', [45, 50, 54, 57, 62, 66]], ['Am', [45, 48, 52, 57, 60, 64]], ['Em', [40, 47, 52, 55, 59, 64]], ['F', [41, 48, 53, 57, 60, 65]]];
export const DRUMS = [['Boom', '🥁'], ['Snap', '🪘'], ['Tss', '🎩'], ['Tshh', '✨'], ['High', '🔵'], ['Low', '🟣'], ['Crash', '💥'], ['Clap', '👏']];
export const ELEC = 360, plain = (c) => (c >= 400 && c <= 445 ? c - ELEC : c);   // the same spot on the regular guitar
export const OFF = 600, isBow = (c) => (c >= 280 && c <= 311) || (c >= 320 && c <= 399), isOff = (c) => isBow(c - OFF);
export const okSound = (c) => Number.isInteger(c) && ((c >= 0 && c <= 34) || (c >= 40 && c <= 45) || (c >= 50 && c <= 85) || (c >= 90 && c <= 97) || (c >= 100 && c <= 274 && (c - 100) % 30 < 25) || isBow(c) || isBow(c - OFF) || (c >= 400 && c <= 405) || (c >= 410 && c <= 445) || (c >= 450 && c <= 474));
// sounds for the piano keys: [name, emoji, what to add to the key's number]
export const VOICES = [['Piano', '🎹', 0], ['Music box', '🎠', 100], ['Strings', '🎼', 130], ['Organ', '⛪', 160], ['Space', '🛸', 190], ['Guitar', '🎸', 220], ['Bells', '🔔', 250], ['Violin', '🎻', 285], ['Electric guitar', '⚡', 450]];
export const keyOf = (c) => (c < 25 ? c : c >= 100 && c < 280 ? (c - 100) % 30 : c >= 285 && c < 310 ? c - 285 : c >= 450 && c < 475 ? c - 450 : null);   // which piano key a sound belongs to
// one key, a whole chord: 'fit' uses only the white keys (always sounds right together), or always happy (major) or sad (minor)
const ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], FIT = { 0: 'M', 2: 'm', 4: 'm', 5: 'M', 7: 'M', 9: 'm', 11: 'd' }, UPS = { M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6] };
export function chordOn(key, mode) { const k = mode === 'happy' ? 'M' : mode === 'sad' ? 'm' : FIT[key % 12] || 'M'; return { name: ROOTS[key % 12] + { M: '', m: ' minor', d: ' dim' }[k], keys: UPS[k].map((u) => (key + u > 24 ? key + u - 12 : key + u)) }; }
// 🎻 the strings section: [name, what to add to a pitch (as in MIDI) for its sound, its open strings from high to low, where a tune's middle C is]
export const BOWS = [['Violin', 225, [76, 69, 62, 55], 60], ['Viola', 277, [69, 62, 55, 48], 48], ['Cello', 329, [57, 50, 43, 36], 36], ['All together', 225, [76, 69, 62, 55], 60]];
export const bowed = (i, m) => (i === 3 ? [m + 225, m - 12 + 277, m - 24 + 329] : [m + BOWS[i][1]]);   // all together: the viola and the cello play it lower
export const bowMidi = (c) => c - (c < 312 ? 225 : c < 360 ? 277 : 329);
// ➕ a second sound on the same notes: the keys (0 = C4, up to 24) that go with a note or a chord of any instrument
const ROOT = [[0, 'M'], [7, 'M'], [2, 'M'], [9, 'm'], [4, 'm'], [5, 'M']];   // the guitar's chords
export function pitches(c) {
  c = plain(c); if (c >= 100 && keyOf(c) != null && !isBow(c)) return [keyOf(c)];
  if (c < 25) return [c]; if (c < 40) return [BELLS[c - 25] - 60]; if (c >= 90 && c < 100) return [];
  if (c < 50) { const [r, k] = ROOT[c - 40]; return UPS[k].map((u) => r + u); }
  let m = c < 90 ? CHORDS[Math.floor((c - 50) / 6)][1][(c - 50) % 6] : bowMidi(c); while (m < 60) m += 12; while (m > 84) m -= 12; return [m - 60];
}
export const kindOf = (c) => (isOff(c) || isBow(c) ? 'strings' : c >= 400 && c <= 445 ? 'guitar' : c < 25 || c >= 100 ? 'piano' : c < 40 ? 'bells' : c < 90 ? 'guitar' : 'drums');
// backing beats: 8 steps (6 for a waltz), each a list of drums. ms: how long a step takes before anyone changes the speed
export const BEATS = { Off: null, Rock: { ms: 260, steps: [[90, 92], [92], [91, 92], [92], [90, 92], [90, 92], [91, 92], [92]] }, Dance: { ms: 230, steps: [[90], [93], [90, 97], [93], [90], [93], [90, 97], [93, 92]] }, March: { ms: 250, steps: [[90], [91], [91], [91], [90], [91], [91, 95], [91]] },
  'Hip hop': { ms: 330, steps: [[90, 92], [92], [91, 92], [90, 92], [92], [90, 92], [91, 92], [92, 93]] }, Waltz: { ms: 230, steps: [[90], [], [92], [], [92], []] }, Tropical: { ms: 240, steps: [[90, 92], [94], [92, 95], [90], [91, 92], [94], [90, 92], [95]] } };
export const SLOW = 50, FAST = 200, bpmOf = (b) => Math.round(30000 / BEATS[b].ms), msOf = (bpm) => 30000 / bpm;   // beats a minute: two steps are one beat
// Follow-along tunes: only old ones that belong to everyone (written before 1929, or declared public domain like Happy Birthday).
// Notes only, never lyrics. Piano keys: 0 = C4; # and b are black keys; c d e are the high ones. Easiest first.
const KEY = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, Bb: 10, B: 11, c: 12, 'c#': 13, d: 14, 'd#': 15, e: 16 };
const T = (s) => s.trim().split(/\s+/).map((k) => KEY[k]);
export const TUNES = [
  ['🥐', 'Hot Cross Buns', T('E D C E D C C C C C D D D D E D C')],
  ['⭐', 'Twinkle Twinkle', T('C C G G A A G F F E E D D C G G F F E E D G G F F E E D C C G G A A G F F E E D D C')],
  ['🎂', 'Happy Birthday', T('C C D C F E C C D C G F C C c A F E D Bb Bb A F G F')],
  ['🐑', 'Mary’s Lamb', T('E D C D E E E D D D E G G E D C D E E E E D D E D C')],
  ['🐏', 'Baa Baa Black Sheep', T('C C G G A B c A G F F E E D D C')],
  ['🚣', 'Row Your Boat', T('C C C D E E D E F G c c c G G G E E E C C C G F E D C')],
  ['🛎️', 'Brother John', T('C D E C C D E C E F G E F G G A G F E C G A G F E C C G C C G C')],
  ['🌉', 'London Bridge', T('G A G F E F G D E F E F G G A G F E F G D G E C')],
  ['🚜', 'Old MacDonald', T('F F F C D D C A A G G F C F F F C D D C A A G G F')],
  ['🕷️', 'Itsy Bitsy Spider', T('C F F F G A A A G F G A F A A Bb c c Bb A Bb c A F F G A A G F G A F C F F F G A A A G F G A F')],
  ['👯', 'Skip to My Lou', T('A A F F A A A c G G E E G G G Bb A A F F A A A c G A Bb A G F F')],
  ['🐿️', 'Pop Goes the Weasel', T('C C D D E G E C C C D D E C C C D D E G E C A D F E C')],
  ['🎩', 'Yankee Doodle', T('F F G A F A G F F G A F E F F G A Bb A G F E C D E F F')],
  ['🪕', 'Oh! Susanna', T('C D E G G A G E C D E E D C D C D E G G A G E C D E E D D C F F A A A G G E C D C D E G G A G E C D E E D D C')],
  ['🎺', 'When the Saints', T('C E F G C E F G C E F G E C E D E E D C C E G G F E F G E C D C')],
  ['🔔', 'Jingle Bells', T('E E E E E E E G C D E F F F F F E E E E D D E D G')],
  ['🎄', 'Merry Christmas Wish', T('C F F G F E D D D G G A G F E C C A A Bb A G F D C C D G E F')],
  ['🕊️', 'Amazing Grace', T('C F A F A G F D C C F A F A G c A c A F A G F D C C F A F A G F')],
  ['🥂', 'Auld Lang Syne', T('C F F F A G F G A F F A c d d c A A F G F G A F D D C F')],
  ['🎉', 'Ode to Joy', T('E E F G G F E D C C D E E D D E E F G G F E D C C D E D C C')],
  ['🌙', 'Brahms’ Lullaby', T('E E G E E G E G c B A A G D E F D D E F D F B A G B c C C c A F G E C F G A G C C c A F G E C F E D C')],
  ['🌄', 'Morning Mood', T('G E D C D E G E D C D E D E G E G A E A G E D C')],
  ['🌎', 'New World', T('E G G E D C D E G E D E G G E D C D E D C C')],
  ['💃', 'Can-Can', T('C D F E D G G G A E F D D D F E D C c B A G F E D C')],
  ['🎹', 'Für Elise', T('e d# e d# e B d c A C E A B E G# B c E e d# e d# e B d c A C E A B E c B A')],
];
// guitar: one strum at a time (C G D A = Am, E = Em, F), simple versions with the six chords here
const S = (s) => s.trim().split(/\s+/).map((k) => 40 + ['C', 'G', 'D', 'Am', 'Em', 'F'].indexOf(k));
export const STRUMS = [
  ['🐑', 'Mary’s Lamb', S('C C G C C C G C')], ['🚣', 'Row Your Boat', S('C C C C C C G C')], ['👯', 'Skip to My Lou', S('C C G G C C G C')], ['🌉', 'London Bridge', S('C C G C C C G C')],
  ['🎂', 'Happy Birthday', S('C C G G G G C C C C F F C G C')], ['⭐', 'Twinkle Twinkle', S('C C F C F C G C C F C G C F C G C C F C F C G C')], ['🚜', 'Old MacDonald', S('G C G D G G C G D G G G G G G C G D G')], ['🕷️', 'Itsy Bitsy Spider', S('G D G G D G D G D G G D G')],
  ['🪕', 'Oh! Susanna', S('C C C G C C G C F F C G C C G C')], ['🎺', 'When the Saints', S('C C C C C G C C F F C G C')], ['🔔', 'Jingle Bells', S('C C C C F C D G C C C C F C G C')], ['🕊️', 'Amazing Grace', S('G G C G G G D D G G C G G D G G')],
];
const beatOf = (b, n = 4) => Array.from({ length: n }, () => BEATS[b].steps.map((x) => x.at(-1) === 92 && x.length > 1 ? x[0] : x[0])).flat();
export const LOOPS = [['🎸', 'Rock beat', beatOf('Rock')], ['🪩', 'Dance beat', beatOf('Dance')], ['🥁', 'March', beatOf('March')]];
// bells: the eight colored ones, plus F# and Bb when a tune needs them
const BELL = new Map([[0, 25], [2, 26], [4, 27], [5, 28], [6, 33], [7, 29], [9, 30], [10, 34], [11, 31], [12, 32]]);
export const toBells = (notes) => (notes.every((n) => BELL.has(n)) ? notes.map((n) => BELL.get(n)) : null);
// what each instrument can learn: [emoji, name, the sounds to play in order]
export const lessons = (kind) => (kind === 'piano' || kind === 'strings' ? TUNES : kind === 'bells' ? TUNES.map(([e, n, t]) => [e, n, toBells(t)]).filter((x) => x[2]) : kind === 'guitar' ? STRUMS : LOOPS);
// your own song as a lesson: the notes of this instrument, in order
export function fromSong(song, kind) {
  const key = (c) => (kind === 'strings' ? bowMidi(c) - 60 + (c >= 360 ? 24 : c >= 320 ? 12 : 0) : keyOf(c));
  const out = []; let last = -1;   // of notes played by one tap (chords, two sounds at once), only the first counts
  for (const [t, c0] of song) { const c = plain(c0); if (!isOff(c) && kindOf(c) === kind && !(c >= 50 && c <= 85) && t !== last) { out.push(kind === 'piano' || kind === 'strings' ? key(c) : c); last = t; } }
  return out.slice(0, 200);
}
export function clean(song) {
  return (Array.isArray(song) ? song : []).filter((n) => Array.isArray(n) && okSound(n[1]) && n[0] >= 0 && n[0] <= MAX_MS).map(([t, c]) => [Math.round(t / 10) * 10, c]).sort((a, b) => a[0] - b[0]).slice(0, MAX_NOTES);
}
// a song as short text for a link: 4 characters a note (time since the last one, then the sound)
export function encode(song) { let at = 0, s = 'a'; for (const [t, c] of clean(song)) { const d = Math.min(1295, Math.round((t - at) / 10)); at += d * 10; s += d.toString(36).padStart(2, '0') + c.toString(36).padStart(2, '0'); } return s; }
export function decode(s) {
  if (typeof s !== 'string' || !/^a([0-9a-z]{4}){1,600}$/.test(s)) return null;
  const out = []; let at = 0;
  for (let i = 1; i < s.length; i += 4) { at += parseInt(s.slice(i, i + 2), 36) * 10; const c = parseInt(s.slice(i + 2, i + 4), 36); if (!okSound(c) || at > MAX_MS) return null; out.push([at, c]); }
  return out;
}
// saved songs: { songs: { <id>: { n: number, s: text, t: when } or { x: when } once thrown away } }
export const empty = () => ({ songs: {} });
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) for (const [k, v] of Object.entries(x?.songs || {})) {
    if (!/^[a-z0-9]{4,16}$/.test(k) || !v) continue;
    if (v.x) o.songs[k] = { x: +v.x || 1 }; else if (!o.songs[k]?.x && decode(v.s)) o.songs[k] = { n: Math.floor(+v.n) || 1, s: v.s, t: +v.t || 0 };
  }
  const live = list(o); for (const [k] of live.slice(MAX_SONGS)) delete o.songs[k];
  const gone = Object.keys(o.songs).filter((k) => o.songs[k].x).sort((p, q) => o.songs[q].x - o.songs[p].x); for (const k of gone.slice(60)) delete o.songs[k];
  return o;
}
export const list = (d) => Object.entries(d.songs).filter(([, v]) => v.s).sort((a, b) => b[1].t - a[1].t);
