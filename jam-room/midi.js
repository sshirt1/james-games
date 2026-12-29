// ➕ Jam Room: songs added from a MIDI file, with no page code (test/midi.test.mjs).
// readMidi(bytes) → { parts } → lineOf(part) → fitKeys(line) → packTune() for the save.
// Only the notes of the one part that was picked are kept: never the file, its words or its other parts.
export const MAX_FILE = 3e6, MAX_TUNES = 20, MAX_LINE = 600, MAX_GAP = 3000, NAME_LEN = 40;
const FAMILY = ['Piano', 'Bells', 'Organ', 'Guitar', 'Bass', 'Strings', 'Strings', 'Brass', 'Sax or reed', 'Flute', 'Synth', 'Synth', 'Effects', 'World', 'Drums', 'Effects'];

// what a file really is, for a helpful message when it isn't MIDI
export function sniff(b) {
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith('MThd') || (s.startsWith('RIFF') && s.slice(8) === 'RMID')) return 'midi';
  if (s.startsWith('%PDF') || s.startsWith('\x89PNG') || s.startsWith('\xff\xd8\xff') || s.slice(4, 8) === 'ftyp' && /hei|mif1/.test(s.slice(8))) return 'picture';
  if (s.startsWith('PK') || /^(\xef\xbb\xbf)?\s*<\?xml/.test(s) || s.startsWith('<score')) return 'xml';
  if (s.startsWith('ID3') || s.startsWith('OggS') || s.startsWith('fLaC') || s.startsWith('RIFF') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) || s.slice(4, 8) === 'ftyp') return 'sound';
  return 'other';
}

// every part (one track's notes on one channel, no drums) with its notes as [start ms, length ms, pitch]
export function readMidi(b) {
  let p = 0; const kind = sniff(b); if (kind !== 'midi') throw new Error(kind);
  const u16 = (i) => (b[i] << 8) | b[i + 1], u32 = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, tag = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  if (tag(0) === 'RIFF') p = 20;
  if (tag(p) !== 'MThd' || p + 14 > b.length) throw new Error('broken');
  const format = u16(p + 8), div = u16(p + 12); p += 8 + u32(p + 4); if (!div) throw new Error('broken');
  const tempos = [], raw = []; let t2 = 0, tn = 0;
  while (p + 8 <= b.length) {
    const id = tag(p), end = Math.min(b.length, p + 8 + u32(p + 4)); let i = p + 8; p = end; if (id !== 'MTrk') continue;
    let at = format === 2 ? t2 : 0, run = 0, name = ''; const chans = new Map(), T = tn++;
    const vlq = () => { let v = 0; for (let k = 0; k < 4; k++) { const x = b[i++] ?? 0; v = v * 128 + (x & 127); if (!(x & 128)) break; } return v; };
    const chan = (c) => { if (!chans.has(c)) chans.set(c, { track: T, ch: c, program: null, on: new Map(), notes: [] }); return chans.get(c); };
    const off = (C, n) => { const q = C.on.get(n); if (q?.length) { const x = q.shift(); x[1] = at - x[0]; } };
    while (i < end) {
      at += vlq(); if (i >= end) break; let s = b[i];
      if (s & 128) i++; else s = run; if (!(s & 128)) break;   // not a real event: keep what was read so far
      if (s === 0xff) { const k = b[i++], n = vlq(); if (k === 3 && !name) name = new TextDecoder().decode(b.slice(i, Math.min(end, i + Math.min(n, 60)))); if (k === 0x51 && n === 3) tempos.push([at, (b[i] << 16) | u16(i + 1)]); i += n; if (k === 0x2f) break; continue; }
      if (s === 0xf0 || s === 0xf7) { const n = vlq(); i += n; continue; }
      if (s > 0xf0) continue;
      run = s; const c = s & 15, k = s >> 4, d1 = b[i++] & 127, d2 = k === 12 || k === 13 ? 0 : b[i++] & 127; if (i > end) break; const C = chan(c);
      if (k === 9 && d2) { const x = [at, 0, d1]; C.notes.push(x); if (!C.on.has(d1)) C.on.set(d1, []); C.on.get(d1).push(x); }
      else if (k === 8 || k === 9) off(C, d1);
      else if (k === 12 && C.program == null) C.program = d1;
    }
    for (const C of chans.values()) { for (const [n, q] of C.on) while (q.length) off(C, n); if (C.notes.length) raw.push({ ...C, name }); }
    t2 = Math.max(t2, at);
  }
  // ticks to ms, through every change of speed
  let ms;
  if (div & 0x8000) { const fps = 256 - (div >> 8), sub = (div & 255) || 1; ms = (t) => (t * 1000) / ((fps === 29 ? 29.97 : fps) * sub); }
  else {
    const map = [[0, 0, 500000]]; for (const [t, us] of tempos.sort((x, y) => x[0] - y[0])) { const L = map.at(-1), m = L[1] + ((t - L[0]) * L[2]) / div / 1000; if (us) t === L[0] ? (L[2] = us) : map.push([t, m, us]); }
    ms = (t) => { let lo = 0, hi = map.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (map[m][0] <= t) lo = m; else hi = m - 1; } const L = map[lo]; return L[1] + ((t - L[0]) * L[2]) / div / 1000; };
  }
  const parts = raw.filter((x) => x.ch !== 9).map((x) => ({ name: tidy(x.name), sound: x.program == null ? '' : FAMILY[x.program >> 3], ch: x.ch, notes: x.notes.map(([s, d, n]) => { const a = ms(s); return [a, ms(s + d) - a, n]; }).sort((a, c) => a[0] - c[0] || c[2] - a[2]) }));
  if (!parts.length) throw new Error('empty');
  for (const x of parts) x.score = score(x);
  parts.sort((a, c) => c.score - a.score);
  return { parts };
}
const tidy = (s) => String(s || '').replace(/[^\p{L}\p{N} .'’&()+-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 24);
// how likely a part is to be the tune
function score(x) {
  const L = lineOf(x), N = x.name.toLowerCase(), n = L.length; if (n < 4) return -100;
  const mid = [...L].map((v) => v[1]).sort((a, b) => a - b)[n >> 1], kinds = new Set(L.map((v) => v[1])).size; let s = 0;
  if (/melod|vocal|voice|vox|sing|lead|tune|right/.test(N)) s += 60; if (/bass|drum|perc|chord|pad|rhythm|left|back|harm/.test(N)) s -= 40; if (x.sound === 'Bass') s -= 40;
  s += mid >= 58 && mid <= 86 ? 20 : -20; s += Math.min(20, kinds * 2); s += n >= 30 ? 10 : 0; s -= Math.min(25, (x.notes.length / n - 1) * 8);
  if (kinds < 4) s -= 40; return s;
}
// one note at a time: the top note of each chord, without the low notes under a longer high one. [when, pitch]
export function lineOf(part) {
  const out = []; let top = null;
  for (const [t, d, n] of part.notes) {
    if (out.length && t - out.at(-1)[0] < 35) { if (n > out.at(-1)[1]) { out.at(-1)[1] = n; top = [t, t + d, n]; } continue; }
    if (top && n <= top[2] - 7 && top[1] >= t + Math.max(60, d * .5)) continue;
    out.push([t, n]); if (!top || n >= top[2] || t + d > top[1] || t >= top[1]) top = [t, t + d, n];
  }
  return out;
}
const BLACK = new Set([1, 3, 6, 8, 10]);
// onto Jam Room's two octaves (0 to 24), starting at 0 with long waits shortened. easy: moved to the key with the fewest black keys.
export function fitKeys(line, easy = false) {
  const L = line.slice(0, MAX_LINE); if (!L.length) return []; let by = 0;
  if (easy) { let best = 1e9; for (const u of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]) { const k = L.filter(([, n]) => BLACK.has((((n + u) % 12) + 12) % 12)).length; if (k < best) { best = k; by = u; } } }
  // the lowest octave that holds the most notes: low ones need the fewest keys on a phone
  let base = 0, most = -1; for (let o = 0; o <= 108; o += 12) { const k = L.filter(([, n]) => n + by >= o && n + by <= o + 24).length; if (k >= most) { most = k; base = o; } }
  let at = 0, last = L[0][0]; const out = [];
  for (const [t, n0] of L) { let k = n0 + by - base; while (k < 0) k += 12; while (k > 24) k -= 12; at += Math.min(MAX_GAP, Math.max(0, t - last)); last = t; out.push([Math.round(at / 10) * 10, k]); }
  return out;
}
export const blacks = (tune) => tune.filter(([, k]) => BLACK.has(k % 12)).length;
// short parts to practice, cut where the tune takes a breath: the place each one starts
export function partsOf(tune) {
  const n = tune.length, gap = (i) => tune[i][0] - tune[i - 1][0], g = tune.slice(1).map((_, i) => gap(i + 1)).sort((a, b) => a - b), breath = Math.max(450, (g[g.length >> 1] || 0) * 1.9), out = [0];
  for (let i = 1; i < n; i++) {
    const from = out.at(-1), len = i - from; if (n - i < 6) break;
    if (len >= 8 && gap(i) >= breath) out.push(i);
    else if (len >= 26) { let cut = i; for (let j = from + 10; j <= i; j++) if (gap(j) > gap(cut)) cut = j; out.push(cut); i = cut; }
  }
  return out;
}
// 3 characters a note: hundredths of a second since the last one, then the key
export function packTune(tune) { let at = 0, s = 'm'; for (const [t, k] of tune.slice(0, MAX_LINE)) { const d = Math.min(1295, Math.max(0, Math.round((t - at) / 10))); at += d * 10; s += d.toString(36).padStart(2, '0') + k.toString(36); } return s; }
export function openTune(s) { if (typeof s !== 'string' || !/^m([0-9a-z]{2}[0-9a-o]){4,600}$/.test(s)) return null; const out = []; let at = 0; for (let i = 1; i < s.length; i += 3) { at += parseInt(s.slice(i, i + 2), 36) * 10; out.push([at, parseInt(s[i + 2], 36)]); } return out; }
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_LEN);
export const nameOf = (file) => cleanName(String(file || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/\(\d+\)$/, '').replace(/[_-]+/g, ' ')) || 'My new song';
// the save: { tunes: { <id>: { n: name, s: notes, t: when } or { x: when } once thrown away } }, its own row on the account (jam_room_songs)
export const emptyTunes = () => ({ tunes: {} });
export const listTunes = (d) => Object.entries(d.tunes).filter(([, v]) => v.s).sort((a, b) => b[1].t - a[1].t || (a[0] < b[0] ? 1 : -1));
export function mergeTunes(a, b) {
  const o = emptyTunes();
  for (const x of [a, b]) for (const [k, v] of Object.entries(x?.tunes || {})) {
    if (!/^[a-z0-9]{4,16}$/.test(k) || !v) continue;
    if (v.x) o.tunes[k] = { x: +v.x || 1 }; else if (!o.tunes[k]?.x && openTune(v.s)) o.tunes[k] = { n: cleanName(v.n) || 'My new song', s: v.s, t: +v.t || 0 };
  }
  for (const [k] of listTunes(o).slice(MAX_TUNES)) delete o.tunes[k];
  const gone = Object.keys(o.tunes).filter((k) => o.tunes[k].x).sort((p, q) => o.tunes[q].x - o.tunes[p].x); for (const k of gone.slice(60)) delete o.tunes[k];
  return o;
}
