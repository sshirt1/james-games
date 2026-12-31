// Puts what tools/make-puzzles.js printed into dogdoku/big.js and dogdoku/daily.js:
//   node dogdoku/tools/pack-puzzles.js big out1.jsonl out2.jsonl…    (or daily …)
// Saves, levels and daily results use each puzzle's place in its list, so the list only grows at the end:
// puzzles already in the file stay where they are, and new ones (checked again here) go after them.
'use strict';
const fs = require('fs'), path = require('path');
const D = require('../engine.js');
const [kind, ...files] = process.argv.slice(2);
const out = path.join(__dirname, '..', kind === 'daily' ? 'daily.js' : 'big.js');
let have = {};
try { have = require(out); } catch (e) { /* first time */ }
const lists = {};
for (const [k, v] of Object.entries(have)) lists[k] = v.slice();
const seen = new Set(Object.values(lists).flat().map((x) => x.p));
const rows = files.flatMap((f) => fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.n - b.n || a.i - b.i);
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
for (const r of rows) {
  const name = kind === 'daily' ? 'daily' : 'b' + r.n;
  if (seen.has(r.p)) continue;
  const n = r.n, reg = Array.from(r.p.slice(0, n * n), (c) => B36.indexOf(c));
  const size = Array(n).fill(0); reg.forEach((g) => size[g]++);
  if (Math.max(...size) > 3.3 * n) continue;   // leave out yards where one pen takes up a third of the board
  if (r.p.length !== n * n + n || D.countSolutions(n, reg) !== 1 || !D.solveLogic(n, reg, r.t).solved) throw new Error('bad puzzle ' + JSON.stringify(r));
  (lists[name] = lists[name] || []).push({ n, t: r.t, p: r.p });
  seen.add(r.p);
}
const name = kind === 'daily' ? 'SudogkuDaily' : 'SudogkuBig';
const body = Object.entries(lists).map(([k, v]) => `  ${k}: [\n${v.map((x) => `    { n: ${x.n}, t: ${x.t}, p: '${x.p}' },`).join('\n')}\n  ],`).join('\n');
fs.writeFileSync(out, `// Ready-made Sudogku puzzles (${kind === 'daily' ? '📅 Daily Sudogku, one a day from Dec 30, 2026' : '11×11 and 12×12, too slow to make on a phone'}).
// Made by tools/make-puzzles.js and tools/pack-puzzles.js. Only add at the end, never reorder or change one:
// ${kind === 'daily' ? 'daily results use the day numbers' : 'Dog Path levels and saved games use their places'}. n: size, t: hardest thinking, p: pens then dogs.
(function (root) {
  'use strict';
  const ${name} = {
${body}
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ${name};
  else root.${name} = ${name};
})(typeof globalThis !== 'undefined' ? globalThis : this);
`);
console.log(out, Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length])));
