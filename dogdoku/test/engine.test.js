// Dogdoku engine tests: node dogdoku/test/engine.test.js
const assert = require('assert');
const D = require('../engine.js');

const nonTouching = (p) => p.sol.every((c, r) => r === 0 || Math.abs(c - p.sol[r - 1]) >= 2);
function checkPuzzle(p, n) {
  assert.strictEqual(p.n, n);
  assert.strictEqual(new Set(p.sol).size, n, 'one dog per column');
  assert.ok(nonTouching(p), 'dogs never touch');
  assert.strictEqual(new Set(p.dogs.map((i) => p.reg[i])).size, n, 'one dog per pen');
  assert.strictEqual(D.countSolutions(n, p.reg), 1, 'only one answer');
  // every pen is one connected piece
  for (let g = 0; g < n; g++) {
    const cells = p.reg.map((x, i) => (x === g ? i : -1)).filter((i) => i >= 0), seen = new Set([cells[0]]), st = [cells[0]];
    while (st.length) {
      const i = st.pop(), r = (i / n) | 0, c = i % n;
      for (const j of [r > 0 && i - n, r < n - 1 && i + n, c > 0 && i - 1, c < n - 1 && i + 1]) if (j !== false && p.reg[j] === g && !seen.has(j)) { seen.add(j); st.push(j); }
    }
    assert.strictEqual(seen.size, cells.length, 'pen is connected');
  }
}

// Dog Path: the same puzzle every time, solvable without guessing, for the first 150 levels.
const t0 = Date.now();
for (const L of [...Array(150).keys()].map((i) => i + 1).concat([151, 152, 155, 175, 200, 250, 500])) {
  const p = D.levelPuzzle(L), sp = D.levelSpec(L);
  checkPuzzle(p, sp.n);
  assert.ok(D.solveLogic(p.n, p.reg, sp.tier).solved, `level ${L} solvable by logic`);
  if (sp.rules) { // no giveaway pens from level 20 on
    const size = Array(p.n).fill(0); p.reg.forEach((g) => size[g]++);
    assert.ok(Math.min(...size) >= sp.rules.minPen, `level ${L}: smallest pen ${Math.min(...size)}`);
    assert.ok(size.filter((s) => s <= 2).length <= sp.rules.maxSmall, `level ${L}: too many small pens`);
  }
  if (L <= 20) assert.deepStrictEqual(D.levelPuzzle(L).reg, p.reg, 'levels are repeatable');
  const br = D.breedsForLevel(L, 24);
  assert.strictEqual(br.length, p.n); assert.strictEqual(new Set(br).size, p.n);
  assert.ok(br.every((b) => b < D.unlockedAt(L, 24)), 'only unlocked breeds');
}
console.log(`157 levels ok in ${Date.now() - t0} ms`);
// a new breed shows up in the level it joins
for (let b = D.STARTER; b < 24; b++) assert.ok(D.breedsForLevel(D.debutLevel(b), 24).includes(b), `breed ${b} debuts`);
// practice puzzles
for (const diff of Object.keys(D.PRACTICE)) for (let s = 1; s <= 10; s++) checkPuzzle(D.practicePuzzle(diff, s * 1013), D.PRACTICE[diff].n);
// hint gives a real dog spot, with any dogs already found
{ const p = D.levelPuzzle(40); for (let k = 0; k < p.n; k++) assert.ok(p.dogs.includes(D.hintCell(p, p.dogs.slice(0, k)))); }

// progress sums (the same as dogdoku_report() in supabase/dogdoku.sql)
let p = D.newProgress();
p = D.applyResult(p, { level: 1, won: true, livesLost: 0, dogs: ['beagle', 'pug'] });
p = D.applyResult(p, { level: 2, won: true, livesLost: 1, dogs: ['beagle'] });
p = D.applyResult(p, { level: 2, won: true, livesLost: 0 }); // not the current level: ignored
assert.deepStrictEqual([p.level, p.wins, p.streak, p.perfectStreak, p.bestPerfect, p.stars], [3, 2, 2, 0, 1, '32']);
p = D.applyResult(p, { level: 3, won: false, livesLost: 3 });
assert.deepStrictEqual([p.level, p.plays, p.losses, p.streak, p.bestStreak], [3, 3, 1, 0, 2]);
assert.deepStrictEqual(p.dogs, { beagle: 2, pug: 1 });
// a sniff spoils a perfect (but not the win streak)
{ let q = D.applyResult(D.newProgress(), { level: 1, won: true, livesLost: 0, hints: 0 });
  q = D.applyResult(q, { level: 2, won: true, livesLost: 0, hints: 1 });
  assert.deepStrictEqual([q.perfects, q.perfectStreak, q.bestPerfect, q.streak], [1, 0, 1, 2]); }
for (let L = 3; L < 13; L++) p = D.applyResult(p, { level: L, won: true, livesLost: 0 });
assert.deepStrictEqual(D.earnedBadges(p).map((b) => b.id).sort(), ['levels1', 'levels10', 'perfect1', 'perfect10', 'perfect3', 'perfect5', 'streak10', 'streak3', 'streak5'].sort());
console.log('all Dogdoku engine tests passed');
