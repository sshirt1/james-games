// 🎹 Jam Room: notes, songs and song links, with no page code (test/engine.test.js).
// A song is a list of [when in ms, sound]. Sounds: 0–24 piano (C4 to C6), 25–32 bells, 40–45 a strummed guitar chord,
// 50–85 one guitar string (50 + chord × 6 + string), 90–97 drums. Links hold these numbers: never change what one means.
export const MAX_MS = 90000, MAX_NOTES = 600, MAX_SONGS = 20;
export const BELLS = [72, 74, 76, 77, 79, 81, 83, 84];
export const CHORDS = [['C', [43, 48, 52, 55, 60, 64]], ['G', [43, 47, 50, 55, 59, 67]], ['D', [45, 50, 54, 57, 62, 66]], ['Am', [45, 48, 52, 57, 60, 64]], ['Em', [40, 47, 52, 55, 59, 64]], ['F', [41, 48, 53, 57, 60, 65]]];
export const DRUMS = [['Boom', '🥁'], ['Snap', '🪘'], ['Tss', '🎩'], ['Tshh', '✨'], ['High', '🔵'], ['Low', '🟣'], ['Crash', '💥'], ['Clap', '👏']];
export const okSound = (c) => Number.isInteger(c) && ((c >= 0 && c <= 32) || (c >= 40 && c <= 45) || (c >= 50 && c <= 85) || (c >= 90 && c <= 97));
export const kindOf = (c) => (c < 25 ? 'piano' : c < 40 ? 'bells' : c < 90 ? 'guitar' : 'drums');
// backing beats: 8 steps, each a list of drums
export const BEATS = { Off: null, Rock: { ms: 260, steps: [[90, 92], [92], [91, 92], [92], [90, 92], [90, 92], [91, 92], [92]] }, Dance: { ms: 230, steps: [[90], [93], [90, 97], [93], [90], [93], [90, 97], [93, 92]] }, March: { ms: 250, steps: [[90], [91], [91], [91], [90], [91], [91, 95], [91]] } };
// follow-along tunes: all old traditional ones that belong to everyone (piano keys, 0 = C4)
const T = (s) => s.split(' ').map((k) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, c: 12 }[k]));
export const TUNES = [
  ['⭐', 'Twinkle Twinkle', T('C C G G A A G F F E E D D C G G F F E E D G G F F E E D C C G G A A G F F E E D D C')],
  ['🐑', 'Mary’s Lamb', T('E D C D E E E D D D E G G E D C D E E E E D D E D C')],
  ['🚣', 'Row Your Boat', T('C C C D E E D E F G c c c G G G E E E C C C G F E D C')],
  ['🎉', 'Ode to Joy', T('E E F G G F E D C C D E E D D E E F G G F E D C C D E D C C')],
  ['🔔', 'Jingle Bells', T('E E E E E E E G C D E F F F F F E E E E D D E D G')],
  ['🌉', 'London Bridge', T('G A G F E F G D E F E F G G A G F E F G D G E C')],
  ['🛎️', 'Brother John', T('C D E C C D E C E F G E F G G A G F E C G A G F E C C G C C G C')],
];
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
