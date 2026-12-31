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
// 📏 Rules for free play and challenges, o: { s, c } (the daily word has none).
//   s 🔒 Possible words only: every guess has to be a word that could still be the answer, after the guesses before it.
//   c 🎯 Close counts: a guess one letter off is solved, if it could still have been the answer when it was guessed.
// The database checks both the same way for challenges (daily_five_fits() and daily_five_close() in supabase/daily_five.sql).
export const RULES = { s: ['🔒', 'Possible words only'], c: ['🎯', 'Close counts'] };
export const rules = (o) => ({ s: !!o?.s, c: !!o?.c });
export const fits = (g, prev, word) => prev.every((t) => marks(t, g).join() === marks(t, word).join());
export const close = (g, prev, word) => g !== word && [...g].filter((c, i) => c !== word[i]).length === 1 && fits(g, prev, word);
const hit = (t, i, tries, word, o) => t === word || (!!o?.c && close(t, tries.slice(0, i), word));
// Why a guess can't be the word, in kid words (null when it can)
export function why(g, prev, word) {
  if (fits(g, prev, word)) return null; const U = (c) => c.toUpperCase(), cnt = (w, c) => [...w].filter((x) => x === c).length;
  for (const t of prev) {
    const m = marks(t, word);
    for (let i = 0; i < LEN; i++) if (m[i] === 2 && g[i] !== t[i]) return `${U(t[i])} has to stay in spot ${i + 1}.`;
    for (const c of new Set(t)) {
      const need = [...t].filter((x, i) => x === c && m[i]).length, all = [...t].some((x, i) => x === c && !m[i]);
      if (all && !need && g.includes(c)) return `${U(c)} isn’t in the word.`;
      if (cnt(g, c) < need) return need > 1 ? `The word has ${need} ${U(c)}s. Use them all!` : `Use the ${U(c)}. It’s in the word!`;
      if (all && cnt(g, c) > need) return `The word has only ${need === 1 ? 'one' : need} ${U(c)}${need > 1 ? 's' : ''}.`;
    }
    for (let i = 0; i < LEN; i++) if (m[i] < 2 && g[i] === t[i]) return `${U(t[i])} can’t go in spot ${i + 1}.`;
  }
  return 'That can’t be the word, from what you know.';
}
// near: solved by 🎯 Close counts, one letter off
export function look(tries, word, o) {
  const k = tries.length - 1, won = k >= 0 && hit(tries[k], k, tries, word, o);
  return { won, over: won || tries.length >= TRIES, n: won ? tries.length : MISS, near: won && tries[k] !== word };
}
// The best thing known about each letter, for the keyboard
export function known(tries, word) { const k = {}; for (const t of tries) marks(t, word).forEach((m, i) => { k[t[i]] = Math.max(k[t[i]] ?? 0, m); }); return k; }
// Are these guesses ones the game would have taken?
export const goodTries = (t, word, o) => Array.isArray(t) && t.length <= TRIES && t.every((w, i) => typeof w === 'string' && isWord(w) && (!hit(w, i, t, word, o) || i === t.length - 1) && (!o?.s || fits(w, t.slice(0, i), word)));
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
