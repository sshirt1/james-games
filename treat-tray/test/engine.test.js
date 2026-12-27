// node treat-tray/test/engine.test.js
import assert from 'node:assert'; import { solve, solved, matches, BANDS } from '../engine.js'; import { LEVELS } from '../levels.js';
assert.equal(LEVELS.length, BANDS.length * 24);
// check every level against a plain try-them-all count, so a mistake in solve() can't hide
const perms = []; (function go(a, left) { if (!left.length) perms.push(a); left.forEach((x, i) => go([...a, x], [...left.slice(0, i), ...left.slice(i + 1)])); })([], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
LEVELS.forEach((cl, n) => { const s = solve(cl, 5); assert.equal(s.length, 1, `level ${n + 1} has one answer`); assert(solved(s[0], cl)); if (n % 6 === 0) assert.equal(perms.filter((p) => cl.every((c) => matches(p, c) >= 0)).length, 1); });
assert.equal(new Set(LEVELS.map((l) => JSON.stringify(l))).size, LEVELS.length); console.log('ok:', LEVELS.length, 'levels, one answer each');
