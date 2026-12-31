// ✏️ Take-turns challenges' rules (pinochle/js/turns.js), with no page code. Test: node pinochle/test/turns.test.mjs
// Head to head (S.m unset): each makes S.o.rounds of them, most points wins.
// 🤝 Team games (S.m set): both points go to one score together, nobody wins. S.m is the mode:
//   'ten'   a fixed number of turns (S.o.rounds each)
//   'miss'  keep going until MISSES rounds score 0 (and never past CAP rounds)
export const MISSES = 3, CAP = 200;
export const team = (S) => !!S.m;
export const total = (S) => (S.m === 'miss' ? CAP : 2 * (+S.o.rounds || 3));
// Rounds that scored nothing (a 🤝 team game's misses)
export const misses = (S) => S.r.filter((r) => r.a != null && r.p && !(+r.p[0] || +r.p[1])).length;
const over = (S) => S.r.length >= total(S) || (S.m === 'miss' && misses(S) >= MISSES);
// What happens next: { kind: 'guess' | 'give', seat } or null when it's over
export function next(S) {
  const r = S.r[S.r.length - 1];
  if (!r) return { kind: 'give', seat: S.st != null ? +S.st : 0 };   // 🔁 a match's next round: S.st makes the first one
  if (r.a == null) return { kind: 'guess', seat: 1 - r.by };
  return over(S) ? null : { kind: 'give', seat: 1 - r.by };
}
export function score(S) { const s = [0, 0]; for (const r of S.r) if (r.p) { s[0] += +r.p[0] || 0; s[1] += +r.p[1] || 0; } return s; }
// A 🤝 team game's score together: what each guess scored
export const together = (S) => S.r.reduce((t, r) => t + (r.p ? +r.p[0] || 0 : 0), 0);
export const made = (S, k) => S.r.filter((r) => r.by === k).length;
// Add what seat k made. Returns the seat whose move it is now.
export function give(S, k, d) { S.r.push({ by: k, d, a: null, p: null }); return 1 - k; }
// Seat k guesses the last one. pts: [giver, guesser] (a 🤝 team game: the points together). Returns { turn, done, winners } (seats).
export function guess(S, k, a, pts) {
  const r = S.r[S.r.length - 1]; r.a = a;
  if (team(S)) { const p = Math.max(0, +(Array.isArray(pts) ? pts[1] : pts) || 0); r.p = [p, p]; return over(S) ? { turn: null, done: true, winners: [] } : { turn: k, done: false }; }
  r.p = [0, 0]; r.p[r.by] = +pts[0] || 0; r.p[k] = +pts[1] || 0;
  if (!over(S)) return { turn: k, done: false };
  const s = score(S); return { turn: null, done: true, winners: s[0] === s[1] ? [0, 1] : [s[0] > s[1] ? 0 : 1] };
}
