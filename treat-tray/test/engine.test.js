// node treat-tray/test/engine.test.js
import assert from 'node:assert'; import { solve, solved, matches, BANDS, steps, makeChallenge, okClues, CHALLENGE } from '../engine.js'; import { LEVELS } from '../levels.js';
assert.equal(LEVELS.length, BANDS.length * 24);
// check every level against a plain try-them-all count, so a mistake in solve() can't hide
const perms = []; (function go(a, left) { if (!left.length) perms.push(a); left.forEach((x, i) => go([...a, x], [...left.slice(0, i), ...left.slice(i + 1)])); })([], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
LEVELS.forEach((cl, n) => { const s = solve(cl, 5); assert.equal(s.length, 1, `level ${n + 1} has one answer`); assert(solved(s[0], cl)); if (n % 6 === 0) assert.equal(perms.filter((p) => cl.every((c) => matches(p, c) >= 0)).length, 1); });
assert.equal(new Set(LEVELS.map((l) => JSON.stringify(l))).size, LEVELS.length);
// the groups added later are as hard as they say, and every level can be read back as a challenge puzzle would be
BANDS.forEach((b, k) => { if (b.tries) for (let i = k * 24; i < k * 24 + 24; i++) { const t = steps(LEVELS[i]).tries; assert(t >= b.tries[0] && t <= b.tries[1], `level ${i + 1} needs ${t} checks`); } });
LEVELS.forEach((l, n) => assert(okClues(l), `level ${n + 1} reads back`));
// 📬 challenge puzzles: one answer, as hard as picked, and a broken one is turned away
let seed = 9; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const d of Object.keys(CHALLENGE)) for (let i = 0; i < 25; i++) { const c = makeChallenge(d, R), t = steps(c).tries; assert(okClues(c)); assert(t >= CHALLENGE[d][1][0] && t <= CHALLENGE[d][1][1], `${d}: ${t}`); }
assert(!okClues([LEVELS[0][0]]) || solve([LEVELS[0][0]], 2).length === 1); assert(!okClues('x')); assert(!okClues([{ w: 3, h: 3, c: [[5, 0, 1, 1]] }])); console.log('ok:', LEVELS.length, 'levels, one answer each');
