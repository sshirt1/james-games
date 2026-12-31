// ✏️ Take-turns challenges' rules (pinochle/js/turns.js), with no page code. Test: node pinochle/test/turns.test.mjs
export const total = (S) => 2 * (+S.o.rounds || 3);
// What happens next: { kind: 'guess' | 'give', seat } or null when it's over
export function next(S) {
  const r = S.r[S.r.length - 1];
  if (!r) return { kind: 'give', seat: 0 };
  if (r.a == null) return { kind: 'guess', seat: 1 - r.by };
  return S.r.length < total(S) ? { kind: 'give', seat: 1 - r.by } : null;
}
export function score(S) { const s = [0, 0]; for (const r of S.r) if (r.p) { s[0] += +r.p[0] || 0; s[1] += +r.p[1] || 0; } return s; }
export const made = (S, k) => S.r.filter((r) => r.by === k).length;
// Add what seat k made. Returns the seat whose move it is now.
export function give(S, k, d) { S.r.push({ by: k, d, a: null, p: null }); return 1 - k; }
// Seat k guesses the last one. pts: [giver, guesser]. Returns { turn, done, winners } (seats).
export function guess(S, k, a, pts) {
  const r = S.r[S.r.length - 1]; r.a = a; r.p = [0, 0]; r.p[r.by] = +pts[0] || 0; r.p[k] = +pts[1] || 0;
  if (S.r.length < total(S)) return { turn: k, done: false };
  const s = score(S); return { turn: null, done: true, winners: s[0] === s[1] ? [0, 1] : [s[0] > s[1] ? 0 : 1] };
}

