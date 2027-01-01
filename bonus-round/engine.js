// 🎁 Bonus Round: the rules. No screens here, so test/engine.test.mjs can run it in Node. The puzzles are in puzzles.js.
//  - You see the category and every R, S, T, L, N and E. Then you pick 3 more consonants and 1 more vowel.
//  - Those letters show too, the clock starts, and you type the rest. Try as many answers as you like until time runs out.
import { joinFirst } from '../pinochle/js/leveltimes.js';
import { LEVELS, MORE } from './puzzles.js';
export const GIVEN = 'RSTLNE', VOWELS = 'AEIOU', NEED = { c: 3, v: 1 }, SIZE = 50, COUNT = LEVELS.length;
export const CLOCKS = [20, 30, 45], REVEAL_MS = 1500, PICK_MS = 30000;   // PICK: always the same time to look at the board and pick 4 letters
// Puzzles hold a category's number: only add at the end.
export const CATS = [['Phrase', '💬'], ['Food & Drink', '🍕'], ['Around the House', '🏠'], ['What Are You Doing?', '🏃'], ['Place', '📍'], ['Living Things', '🐾'], ['People', '🧑'], ['Things', '📦'], ['Event', '🎉'], ['Fun & Games', '🎲'], ['Rhyme Time', '🎵'], ['On the Map', '🗺️'], ['Out in Nature', '🌳'], ['At School', '🎒'], ['Things to Wear', '👕']];
export const GROUPS = [['Warm-Up', '🐣'], ['Contestant', '🙋'], ['Quick Thinker', '💡'], ['Letter Catcher', '🧲'], ['Crowd Favorite', '👏'], ['Smooth Talker', '😎'], ['Puzzle Pro', '🧩'], ['Lightning Round', '⚡'], ['Big Winner', '💰'], ['Champion', '👑']];
export const isLetter = (c) => c >= 'A' && c <= 'Z', isVowel = (c) => VOWELS.includes(c);
// '4:TRAIN STATION' → { cat, text, words: lists of { a: letter, i: place } or { p: punctuation }, cells: every letter in order }
export function puzzle(line) {
  const k = line.indexOf(':'), cat = +line.slice(0, k), text = line.slice(k + 1), cells = [];
  const words = text.split(/ |(?<=-)/).map((w) => [...w].map((a) => { if (!isLetter(a)) return { p: a }; cells.push(a); return { a, i: cells.length - 1 }; }));
  return { cat, text, words, cells };
}
export const catName = (c) => `${CATS[c][1]} ${CATS[c][0]}`;
export const level = (n) => LEVELS[n - 1].split('|').map(puzzle);
export const more = (q) => puzzle(MORE[q]);

// ---- picking letters. picks: a string like 'CDMA'
export const count = (picks, vowel) => [...picks].filter((c) => isVowel(c) === vowel).length;
export const canPick = (picks, l) => isLetter(l) && !GIVEN.includes(l) && !picks.includes(l) && count(picks, isVowel(l)) < (isVowel(l) ? NEED.v : NEED.c);
export const allPicked = (picks) => picks.length === NEED.c + NEED.v;
export const cleanPicks = (s) => [...String(s ?? '').slice(0, 20)].reduce((o, l) => (canPick(o, l) ? o + l : o), '');
export const autoPick = (picks) => cleanPicks(cleanPicks(picks) + 'CDMA');   // when time runs out, the usual ones
export const shown = (picks) => new Set(GIVEN + picks);
export const blanks = (p, picks) => { const s = shown(picks); return p.cells.map((a, i) => i).filter((i) => !s.has(p.cells[i])); };

// ---- typing. g: { place: letter }
export const solved = (p, picks, g) => blanks(p, picks).every((i) => g[i] === p.cells[i]);
export const full = (p, picks, g) => blanks(p, picks).every((i) => g[i]);
// The next space to type in after `at`: the next empty one, or once they're all full, simply the next one
export function nextBlank(p, picks, g, at) {
  const b = blanks(p, picks), after = [...b.filter((i) => i > at), ...b.filter((i) => i <= at)];
  return after.find((i) => !g[i]) ?? after[0] ?? -1;
}
// How hard a puzzle is: how much is still hidden after R S T L N E, and after a sensible pick, short ones give less to go on,
// and long words and place names are harder to spell.
export function hardness(p) {
  const hid = (s) => p.cells.filter((a) => !s.includes(a)).length / p.cells.length;
  return hid(GIVEN) * .5 + hid(GIVEN + 'CDMA') + Math.max(0, 16 - p.cells.length) * .025 + (p.words.length === 1 ? .1 : 0)
    + Math.max(0, Math.max(...p.words.map((w) => w.length)) - 8) * .06 + (p.cat === 11 ? .12 : 0);
}
// Enough hidden letters that 3 consonants and a vowel can never fill in the whole thing
export const playable = (p) => { const h = new Set(p.cells.filter((a) => !GIVEN.includes(a))); return [...h].filter((a) => !isVowel(a)).length > NEED.c || [...h].filter(isVowel).length > NEED.v; };

// ---- 📬 challenges and 🏁 the race: puzzles from MORE
export const DIFFS = ['easy', 'medium', 'hard'], EDGES = [.72, .89];
export const diffOf = (p) => { const h = hardness(p); return h < EDGES[0] ? 'easy' : h < EDGES[1] ? 'medium' : 'hard'; };
let pools = null;
export const pool = (d) => { pools ||= MORE.reduce((o, l, i) => { o[diffOf(puzzle(l))].push(i); return o; }, { easy: [], medium: [], hard: [] }); return pools[d] || MORE.map((_, i) => i); };
// Three puzzles to choose from, each in its own category, that the fewest players have had. seen: what each has had (hex, see addSeen)
export function choices(diff, seen = [], used = [], R = Math.random) {
  const times = (i) => seen.filter((h) => hasSeen(h, i)).length, l = pool(diff).filter((i) => !used.includes(i)).map((i) => [times(i), R(), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), out = [], cats = new Set();
  for (const [, , i] of l) { const c = puzzle(MORE[i]).cat; if (!cats.has(c)) { cats.add(c); out.push(i); if (out.length === 3) break; } }
  return out;
}
export function rng(text) { let a = 7; for (const c of String(text)) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- the save ----
// done: { level: { s: stars, t: best time in tenths of a second, f: the time it was first solved in, for good (none on levels solved before 2027), u: when } }
// tr: { level: '102' } how often each of its 3 puzzles has been tried (the letters were shown), until the level is solved. All 3 count together for the stars
// set: { clock: seconds, mute }, st: when set last changed. race: the MORE puzzles this player has had, one bit each, as hex
export const empty = () => ({ done: {}, tr: {}, set: { clock: 30, mute: 0 }, st: 0, race: '' });
export const stars = (tries) => (tries <= 1 ? 3 : tries === 2 ? 2 : 1);   // level solved on the 1st try, the 2nd, or later
export function joinSeen(a, b) { const ok = (h) => (typeof h === 'string' && /^[0-9a-f]{0,2000}$/.test(h) ? h : ''); a = ok(a); b = ok(b); let o = ''; for (let i = 0; i < Math.max(a.length, b.length); i++) o += ((parseInt(a[i] || 0, 16) | parseInt(b[i] || 0, 16)) >>> 0).toString(16); return o; }
export const hasSeen = (h, q) => !!(parseInt(h?.[q >> 2] || 0, 16) & (1 << (q & 3)));
export function addSeen(h, q) { const a = [...h.padEnd((q >> 2) + 1, '0')]; a[q >> 2] = (parseInt(a[q >> 2], 16) | (1 << (q & 3))).toString(16); return a.join(''); }
const int = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)), when = (v) => int(v, 9e15), lvl = (k) => /^\d{1,4}$/.test(k) && +k >= 1 && +k <= COUNT;
export const tries = (d, n, k) => +(d.tr[n]?.[k] || 0);
export const tried = (d, n) => tries(d, n, 0) + tries(d, n, 1) + tries(d, n, 2);   // tries at the level, whichever category
export function setTries(d, n, k, t) { const a = [...(d.tr[n] || '000')]; a[k] = String(Math.min(9, t)); d.tr[n] = a.join(''); }
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) {
    if (!x) continue;
    for (const [k, v] of Object.entries(x.done || {})) if (lvl(k) && v) { const d = o.done[k]; o.done[k] = { s: Math.max(d?.s || 1, int(v.s, 3)), t: Math.min(d?.t || 999, int(v.t, 999) || 999), u: Math.max(d?.u || 0, when(v.u)), ...joinFirst(d?.f, v.f, 999) }; }
    for (const [k, v] of Object.entries(x.tr || {})) if (lvl(k) && /^\d{3}$/.test(v)) o.tr[k] = [0, 1, 2].map((i) => Math.max(+v[i], +(o.tr[k]?.[i] || 0))).join('');
    o.race = joinSeen(o.race, x.race);
    if ((+x.st || 0) >= o.st) { o.st = when(x.st); o.set = { clock: CLOCKS.includes(x.set?.clock) ? x.set.clock : 30, mute: x.set?.mute ? 1 : 0 }; }
  }
  for (const k of Object.keys(o.tr)) if (o.done[k]) delete o.tr[k];   // the first solve decides the stars
  return o;
}
// One level at a time, like Cryptograms: only the first unsolved one is open, plus all the solved ones.
export const nextUp = (done) => { for (let n = 1; n <= COUNT; n++) if (!done[n]) return n; return 0; };
export const opened = (done) => new Set([...Object.keys(done).map(Number), nextUp(done)].filter((n) => n >= 1 && n <= COUNT));
export const groupOf = (n) => Math.min(GROUPS.length - 1, Math.floor((n - 1) / SIZE));
