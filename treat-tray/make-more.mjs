// node treat-tray/make-more.mjs   Adds levels for the groups in BANDS (engine.js) that levels.js doesn't have yet, 24 each, at the end.
// Saves hold level numbers, so the levels already there are never changed or moved. To add more: add groups at the end of BANDS
// (each with `tries`, how many "what if…?" checks its puzzles need), then run this and node treat-tray/test/engine.test.js.
import { writeFileSync } from 'node:fs'; import { BANDS, makePuzzle, steps } from './engine.js'; import { LEVELS } from './levels.js';
let seed = 20261230; const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const have = new Set(LEVELS.map((l) => JSON.stringify(l))), out = [...LEVELS];
for (let k = LEVELS.length / 24; k < BANDS.length; k++) {
  const B = BANDS[k], got = [];
  while (got.length < 24) {
    const p = makePuzzle(k, rnd); if (!p) continue; const s = steps(p.clues), j = JSON.stringify(p.clues);
    if (s.tries < B.tries[0] || s.tries > B.tries[1] || have.has(j)) continue; have.add(j); got.push({ clues: p.clues, score: s.tries * 10 + s.r });
  }
  got.sort((a, b) => a.score - b.score); out.push(...got.map((g) => g.clues));
  console.log(B.name, 'checks', B.tries.join('–'), 'clues', (got.reduce((n, g) => n + g.clues.length, 0) / 24).toFixed(1));
}
writeFileSync(new URL('./levels.js', import.meta.url), `// Made by make-levels.mjs (1 to 120) and make-more.mjs (from 121). Each level: its clues, as in engine.js. The answer is worked out from them.\n// Only ever add at the end: saves hold level numbers.\nexport const LEVELS = [\n${out.map((c) => JSON.stringify(c)).join(',\n')}\n];\n`);
console.log(out.length, 'levels');
