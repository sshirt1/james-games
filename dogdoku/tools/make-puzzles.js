// Makes the ready-made Sudogku puzzles that are too slow to make on a phone or iPad:
//   node dogdoku/tools/make-puzzles.js big 11 80 [first]   → 11×11 Dog Path puzzles (levels 221 to 300)
//   node dogdoku/tools/make-puzzles.js big 12 120 [first]  → 12×12 Dog Path puzzles (301 on) and 🦣 Giant quick play
//   node dogdoku/tools/make-puzzles.js daily 10 365 [first]  → 📅 Daily Sudogku (10×10, the hardest kind of thinking)
// Each prints JSON lines { k, i, p } (p: pens as one character per square, then the dog's column in each row).
// tools/pack-puzzles.js puts them into dogdoku/big.js and dogdoku/daily.js.
// Never make new ones over puzzles that are live: saves and results use their numbers. Only add at the end.
'use strict';
const D = require('../engine.js');
const [kind, nArg, countArg, firstArg] = process.argv.slice(2);
const n = +nArg, count = +countArg, first = +(firstArg || 0);
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const TIER2 = n <= 11;   // 12×12 with the hardest thinking takes minutes to make, so 12×12 stays at tier 1
const RULES = { minPen: 3, maxSmall: 0, even: true, repair: true };
const salt = kind === 'daily' ? 0xda11 : 0xb16 + n;
for (let i = first; i < first + count; i++) {
  let seed = (Math.imul(i + 1, 2654435761) ^ Math.imul(salt, 40503)) >>> 0, p = null;
  // big Dog Path levels: every 4th needs the hardest kind of thinking; the daily always does, and gives at most 1 dog away free
  const tier = kind === 'daily' ? 2 : TIER2 && i % 4 === 3 ? 2 : 1;
  for (let tries = 0; tries < 50 && !p; tries++, seed = (seed * 1103515245 + 12345) >>> 0) {
    const q = D.generate(n, tier, seed, true, kind === 'daily' ? { ...RULES, maxFree: 1 } : RULES);
    if (!q) continue;
    const r = D.solveLogic(n, q.reg, tier);
    if (!r.solved || (tier > 0 && r.hardest < tier) || D.countSolutions(n, q.reg) !== 1) continue;
    if (kind === 'daily' && (r.free > 1 || r.steps < 14)) continue;
    p = q;
  }
  if (!p) { console.error('no puzzle for', i); process.exit(1); }
  console.log(JSON.stringify({ k: kind, n, i, t: tier, p: p.reg.map((g) => B36[g]).join('') + p.sol.map((c) => B36[c]).join('') }));
}
