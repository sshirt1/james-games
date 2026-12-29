// 🖐️ Daily Five: the rules (no screens here, so Node can test them: test/engine.test.mjs).
import { ANSWERS } from './words.js';
import { MORE } from './guesses.js';
import { START, MISS, dayNumber } from './day.js';
export { START, MISS, dayNumber, ANSWERS };
export const TRIES = 6, LEN = 5, ROUNDS = 5, RANKED = 10;   // RANKED: daily words before an average is ranked
export const DOTS = ['⚪', '🟠', '🟣'];                       // not in the word, wrong spot, right spot
const OK = new Set([...ANSWERS, ...MORE]);
export const isWord = (w) => OK.has(w);
export const dateOf = (n) => new Date(START[0], START[1], START[2] + n - 1);
export const answer = (n) => ANSWERS[(n - 1) % ANSWERS.length];
// Random words for free play and challenges, all different, leaving out the daily words around today so they give nothing away
export function pick(count = 1, today = dayNumber(), rnd = Math.random) {
  const near = new Set(Array.from({ length: 15 }, (_, i) => answer(Math.max(1, today - 7 + i)))), out = [];
  while (out.length < count) { const w = ANSWERS[Math.floor(rnd() * ANSWERS.length)]; if (!near.has(w) && !out.includes(w)) out.push(w); }
  return out;
}
// 2 right spot, 1 wrong spot, 0 not in it. A letter is marked only as many times as the answer has it, right spots first.
export function marks(guess, word) {
  const out = Array(LEN).fill(0), left = {};
  for (let i = 0; i < LEN; i++) if (guess[i] === word[i]) out[i] = 2; else left[word[i]] = (left[word[i]] || 0) + 1;
  for (let i = 0; i < LEN; i++) if (!out[i] && left[guess[i]]) { out[i] = 1; left[guess[i]]--; }
  return out;
}
export function look(tries, word) { const won = tries[tries.length - 1] === word; return { won, over: won || tries.length >= TRIES, n: won ? tries.length : MISS }; }
// The best thing known about each letter, for the keyboard
export function known(tries, word) { const k = {}; for (const t of tries) marks(t, word).forEach((m, i) => { k[t[i]] = Math.max(k[t[i]] ?? 0, m); }); return k; }
// Are these guesses ones the game would have taken?
export const goodTries = (t, word) => Array.isArray(t) && t.length <= TRIES && t.every((w, i) => typeof w === 'string' && isWord(w) && (w !== word || i === t.length - 1));
// days: { number: guesses 1 to 6, or 7 for a miss }, words finished on their own day. One not played yet today doesn't end the streak.
export function stats(days, today) {
  const v = Object.values(days), won = (n) => days[n] < MISS; let now = 0, best = 0, run = 0;
  for (let n = days[today] ? today : today - 1; won(n); n--) now++;
  for (let n = 1; n <= today; n++) { run = won(n) ? run + 1 : 0; best = Math.max(best, run); }
  return { now, best, games: v.length, won: v.filter((x) => x < MISS).length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, spread: Array.from({ length: MISS }, (_, i) => v.filter((x) => x === i + 1).length) };
}
export function shareText(n, tries, word, streak, url) {
  const s = look(tries, word);
  return [`James Games Daily Five #${n}: ${s.won ? `${s.n} of ${TRIES}` : 'not this time'}${streak > 1 ? ` · 🔥 ${streak}` : ''}`, ...tries.map((t) => marks(t, word).map((m) => DOTS[m]).join('')), url].join('\n');
}
// A finished challenge: r is a list of rounds, each [{ n, t }, { n, t }] (guesses, a miss is 7; milliseconds)
export function totals(r) { return [0, 1].map((k) => ({ n: r.reduce((a, x) => a + x[k].n, 0), t: r.reduce((a, x) => a + x[k].t, 0) })); }
export function winner(r) { const [a, b] = totals(r); return a.n !== b.n ? (a.n < b.n ? 0 : 1) : a.t === b.t ? -1 : a.t < b.t ? 0 : 1; }
