// 🧩 Daily Fours: the rules (no screens here, so Node can test them: test/engine.test.mjs).
import { PUZZLES } from './puzzles.js';
export const START = [2026, 11, 27];   // puzzle #1's day (month counts from 0). Never change it: saved results use the numbers.
export const LIVES = 4;
export const DOTS = ['🟠', '🟡', '🟢', '🟣'];
// The day's number on this device: 1 on START. Counted in UTC days, so clock changes can't skip or repeat one.
export const dayNumber = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...START)) / 864e5) + 1);
export const dateOf = (n) => new Date(START[0], START[1], START[2] + n - 1);
export const puzzle = (n) => PUZZLES[(n - 1) % PUZZLES.length];
// The same mix of words for everyone on a given day
export function mixed(list, seed) {
  const a = [...list]; let s = (seed * 2654435761) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const newGame = (n) => ({ n, order: mixed(puzzle(n).flatMap((g) => g.words), n), tries: [] });
export const groupOf = (p, w) => p.findIndex((g) => g.words.includes(w));
const same = (a, b) => a.length === b.length && a.every((w) => b.includes(w));
// Everything the screen needs, worked out from the guesses alone
export function look(g, p = puzzle(g.n)) {
  const rows = g.tries.map((t) => t.map((w) => groupOf(p, w)));
  const found = rows.filter((r) => r.every((x) => x === r[0])).map((r) => r[0]), wrong = rows.length - found.length;
  return { rows, found, wrong, lives: LIVES - wrong, won: found.length === p.length, over: found.length === p.length || wrong >= LIVES };
}
// Guess four words: 'yes', 'close' (three of them go together), 'no', 'again' (already tried) or null (not allowed)
export function guess(g, words, p = puzzle(g.n)) {
  const s = look(g, p);
  if (s.over || words.length !== 4 || new Set(words).size !== 4 || words.some((w) => groupOf(p, w) < 0 || s.found.includes(groupOf(p, w)))) return null;
  if (g.tries.some((t) => same(t, words))) return 'again';
  g.tries.push([...words]);
  const n = p.map((_, i) => words.filter((w) => groupOf(p, w) === i).length), m = Math.max(...n);
  return m === 4 ? 'yes' : m === 3 ? 'close' : 'no';
}
// days: { number: mistakes when solved on its own day, or -1 when not solved }. A day not played yet today doesn't end the streak.
export function streaks(days, today) {
  const ok = (n) => days[n] >= 0; let now = 0, best = 0, run = 0;
  for (let n = ok(today) || days[today] === -1 ? today : today - 1; ok(n); n--) now++;
  for (let n = 1; n <= today; n++) { run = ok(n) ? run + 1 : 0; best = Math.max(best, run); }
  return { now, best };
}
export function shareText(g, streak, url) {
  const s = look(g);
  return [`James Games Daily Fours #${g.n}`, ...s.rows.map((r) => r.map((x) => DOTS[x]).join('')),
    (s.won ? (s.wrong ? `Solved with ${s.wrong} mistake${s.wrong > 1 ? 's' : ''}` : 'Solved with no mistakes!') : 'Not this time') + (streak > 1 ? ` · 🔥 ${streak}-day streak` : ''), url].join('\n');
}
