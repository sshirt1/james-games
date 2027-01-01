// 🔐 Cryptograms: the rules. No screens here, so test/engine.test.mjs can run it in Node. The quotes are in levels.js.
import { joinFirst } from '../pinochle/js/leveltimes.js';
import { LEVELS } from './levels.js';
export const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', COUNT = LEVELS.length, SIZE = 50;
export const GROUPS = [['Easy Start', '🐣'], ['Warming Up', '☀️'], ['Clue Finder', '🔎'], ['Word Sleuth', '🎩'], ['Code Breaker', '🗝️'], ['Secret Keeper', '🤫'], ['Night Owl', '🦉'], ['Deep Cipher', '🧭'], ['Genius', '🧠'], ['Master', '👑']];
export const isLetter = (c) => c >= 'A' && c <= 'Z';
function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// The secret alphabet for a level: always the same one, and no letter ever stands for itself. { real letter: code letter }
export function cipher(n) {
  const r = rng(n * 7919 + 17); let a;
  do { a = [...AZ]; for (let i = 25; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } } while (a.some((c, i) => c === AZ[i]));
  return Object.fromEntries([...AZ].map((c, i) => [c, a[i]]));
}
// A puzzle ready to play. words: lists of { c: code letter, a: the answer, i: place } or { p: punctuation }
export function puzzle(quote, given, key) {
  const answer = {}, count = {}, order = [];
  const words = quote.toUpperCase().split(/ |(?<=-)/).map((w) => [...w].map((a) => {
    if (!isLetter(a)) return { p: a };
    const c = key[a]; answer[c] = a; count[c] = (count[c] || 0) + 1; order.push(c); return { c, a, i: order.length - 1 };
  }));
  return { quote, words, answer, count, order, given: Object.fromEntries([...given].map((a) => [key[a], a])) };
}
export function level(n) { const [q, by, from, given] = LEVELS[n - 1]; return { n, by, from, ...puzzle(q, given, cipher(n)) }; }
export const groupOf = (n) => Math.min(GROUPS.length - 1, Math.floor((n - 1) / SIZE));
// guess: { code letter: what the player thinks it is }
export const solved = (p, guess) => Object.entries(p.answer).every(([c, a]) => guess[c] === a);
export const full = (p, guess) => Object.keys(p.answer).every((c) => guess[c]);
export const wrong = (p, guess) => Object.keys(p.answer).filter((c) => guess[c] && guess[c] !== p.answer[c]);
export const stars = (help) => (help === 0 ? 3 : help <= 3 ? 2 : 1);

// ---- the save ----
// done: { level: { s: stars, t: best seconds, f: first time, for good (with PEN added for help; none on levels solved before 2027), u: when } }   part: { level: { g: guesses, k: hinted codes, h: help used, t: seconds, u: when } }
// set: { nums: numbers for the code, mute }, st: when set last changed
// race: the Cryptogram Race quotes this player has had, one bit each, as hex (../cryptograms-race/)
export const PEN = { hint: 30, check: 15 };   // seconds a 💡 or 🔍 adds, in levels and challenges
export const KEEP = 8;   // boards left in the middle
export const empty = () => ({ done: {}, part: {}, set: { nums: 0, mute: 0 }, st: 0, race: '' });
// Both players' (or devices') seen quotes together
export function joinSeen(a, b) { const ok = (h) => (typeof h === 'string' && /^[0-9a-f]{0,1000}$/.test(h) ? h : ''); a = ok(a); b = ok(b); let o = ''; for (let i = 0; i < Math.max(a.length, b.length); i++) o += ((parseInt(a[i] || 0, 16) | parseInt(b[i] || 0, 16)) >>> 0).toString(16); return o; }
export const hasSeen = (h, q) => !!(parseInt(h[q >> 2] || 0, 16) & (1 << (q & 3)));
export function addSeen(h, q) { const a = [...h.padEnd((q >> 2) + 1, '0')]; a[q >> 2] = (parseInt(a[q >> 2], 16) | (1 << (q & 3))).toString(16); return a.join(''); }
const int = (v, hi) => Math.min(hi, Math.max(0, Math.floor(+v) || 0)), when = (v) => int(v, 9e15), lvl = (k) => /^\d{1,4}$/.test(k) && +k >= 1 && +k <= COUNT, AL = /^[A-Z]$/;
function tidy(x) {
  if (!x || typeof x !== 'object') return null;
  return { g: Object.fromEntries(Object.entries(x.g || {}).filter(([c, a]) => AL.test(c) && AL.test(a))), k: [...new Set(Array.isArray(x.k) ? x.k : [])].filter((c) => AL.test(c)), h: int(x.h, 99), t: int(x.t, 86400), u: when(x.u) };
}
export function merge(a, b) {
  const o = empty();
  for (const x of [a, b]) {
    if (!x) continue;
    for (const [k, v] of Object.entries(x.done || {})) if (lvl(k) && v) { const d = o.done[k]; o.done[k] = { s: Math.max(d?.s || 1, int(v.s, 3)), t: Math.min(d?.t || 86400, int(v.t, 86400) || 86400), u: Math.max(d?.u || 0, when(v.u)), ...joinFirst(d?.f, v.f, 999999) }; }
    for (const [k, v] of Object.entries(x.part || {})) { const p = lvl(k) && tidy(v); if (p && !(o.part[k]?.u > p.u)) o.part[k] = p; }
    o.race = joinSeen(o.race, x.race);
    if ((+x.st || 0) >= o.st) { o.st = when(x.st); o.set = { nums: x.set?.nums ? 1 : 0, mute: x.set?.mute ? 1 : 0 }; }
  }
  for (const k of Object.keys(o.part)) if (o.done[k]?.u >= o.part[k].u) delete o.part[k];   // finished since
  for (const k of Object.keys(o.part).sort((p, q) => o.part[q].u - o.part[p].u).slice(KEEP)) delete o.part[k];
  return o;
}
// One level at a time, so friends can compare how far they are: only the first unsolved one is open, plus all the solved ones.
export const nextUp = (done) => { for (let n = 1; n <= COUNT; n++) if (!done[n]) return n; return 0; };
export const opened = (done) => new Set([...Object.keys(done).map(Number), nextUp(done)].filter((n) => n >= 1 && n <= COUNT));
