// Made the first 120 levels once (5 groups of 24). NEVER run it again: saves hold level numbers, so levels are only ever added
// at the end, by make-more.mjs. Kept to show how they were made.
throw new Error('Levels are live: use make-more.mjs to add groups at the end.');
import { writeFileSync } from 'node:fs'; import { BANDS, makePuzzle } from './engine.js';
let seed = 20261226; const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const all = BANDS.slice(0, 5).map((b, k) => { const got = []; while (got.length < 72) { const p = makePuzzle(k, rnd); if (p) got.push(p); } got.sort((a, c) => a.work - c.work); return got.filter((_, i) => i % 3 === 1); });
writeFileSync(new URL('./levels.js', import.meta.url), `// Made by make-levels.mjs. Each level: its clues, as in engine.js. The answer is worked out from them.\nexport const LEVELS = [\n${all.flat().map((p) => JSON.stringify(p.clues)).join(',\n')}\n];\n`);
all.forEach((g, k) => console.log(BANDS[k].name, 'effort', g[0].work, '→', g[23].work, 'clues', (g.reduce((n, p) => n + p.clues.length, 0) / 24).toFixed(1)));
