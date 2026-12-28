// Made the levels once: node calc-quest/test/make-levels.mjs > calc-quest/levels.js
// Saves use the level numbers, so never run it again over levels that are already on the site: only add new ones at the end.
import { make, rng, SIZE } from '../engine.js';
const P = ['d', 'd', '+', '+', '-'], T = [...P, 'x', 'x', '/'], C = [...T, '<', '<'], S = [...C, 's', 's'], B = [...S, 'r'], N = [...B, 'n'], A = [...N, 'a'], L = [...A, 'l', 'e'], M = [...L, 'm'], O = [...M, 'o', 'p'], U = [...O, 'b'];
// for each group: the new kinds (one of them is in every level), the others, [keys, presses] at the start, middle and end, the biggest goal
const G = [[['d', '+', '-'], P, [[2, 2], [2, 3], [3, 3], [3, 4]], 200], [['x', '/'], T, [[2, 2], [3, 3], [3, 4], [4, 4]], 600], [['<'], C, [[2, 3], [3, 3], [3, 4], [4, 4]], 999], [['s'], S, [[2, 2], [3, 3], [4, 4], [4, 5]], 2000], [['r'], B, [[2, 3], [3, 3], [4, 4], [4, 5]], 2000], [['n'], N, [[3, 3], [3, 4], [4, 4], [4, 5]], 2000, true],
  [['a'], A, [[3, 3], [4, 4], [4, 5], [5, 5]], 3000], [['l', 'e'], L, [[3, 3], [4, 4], [4, 5], [5, 5]], 9999], [['m'], M, [[3, 3], [4, 4], [4, 5], [5, 5]], 9999], [['o', 'p'], O, [[3, 3], [4, 4], [5, 5], [5, 5]], 9999], [['b'], O, [[3, 3], [4, 4], [4, 5], [5, 5]], 9999], [[], U.filter((k) => k !== '+' && k !== 'd').concat('+', 'd', 'b', 'm', 'a'), [[5, 5], [5, 5], [6, 5], [6, 6], [7, 6]], 99999, true]];
const R = rng(20261227), seen = new Set(), out = [];
G.forEach(([fresh, from, steps, most, neg], g) => {
  const L = [];
  for (let i = 0; i < SIZE; i++) { const [keys, par] = steps[Math.min(steps.length - 1, Math.floor(i / SIZE * steps.length))], must = fresh.length ? [fresh[g === 0 && i < 6 ? 1 : i % fresh.length]] : [];
    for (;;) { const q = [0, 1, 2].map(() => make({ must, from, keys, par, most: i < 6 && g < 4 ? 99 : most, neg, extra: g > 6 && keys > 4 ? 1 : keys > 2 ? 1 : 0 }, R)).filter(Boolean).sort((a, b) => b.hard - a.hard)[g === 0 && i < 8 ? 0 : 0]; const k = JSON.stringify(q?.p); if (!q || seen.has(k)) continue; seen.add(k); L.push([keys * 100 + par * 10 + q.hard, q.p]); break; } }
  const block = Math.ceil(SIZE / steps.length); for (let i = 0; i < SIZE; i += block) out.push(...L.slice(i, i + block).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
});
// the very first ones, by hand
out.splice(0, 6, [0, 6, 2, [['+', 2], ['+', 4]]], [3, 10, 3, [['+', 2], ['+', 3]]], [0, 12, 2, [['d', 1], ['d', 2]]], [4, 51, 2, [['d', 1], ['+', 1]]], [8, 21, 2, [['d', 1], ['-', 6]]], [0, 20, 3, [['d', 0], ['+', 1]]]);
console.log(`// 🧮 Calc Quest's levels, one a line: [start, goal, presses, keys] (see engine.js). Saves use the level numbers: only add at the end, never reorder.\nexport const LEVELS = [\n${out.map((p) => JSON.stringify(p)).join(',\n')},\n];`);
