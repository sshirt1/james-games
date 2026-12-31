// Sudogku puzzle engine: makes and solves the puzzles. No DOM, so `node dogdoku/test/engine.test.js` can test it.
//
// The puzzle: an n×n yard split into n colored pens. Hide n dogs so that every row, every column and
// every pen has exactly one dog, and no two dogs touch (not even at the corners).
//
// Levels are made from a seed, so Level 37 is the same puzzle on every device. Changing the generator
// below changes every level's puzzle (saved progress is only a level number, so that is safe, but a
// level someone is halfway through would come back different).
(function (root) {
  'use strict';

  // ── seeded random numbers (mulberry32)
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, R) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // One column per row, no two in the same column, and rows next to each other at least 2 columns apart.
  function randomSolution(n, R) {
    const cols = [], used = new Array(n).fill(false);
    (function bt(r) {
      if (r === n) return true;
      for (const c of shuffle(range(n), R)) {
        if (used[c] || (r > 0 && Math.abs(cols[r - 1] - c) < 2)) continue;
        used[c] = true; cols[r] = c;
        if (bt(r + 1)) return true;
        used[c] = false;
      }
      return false;
    })(0);
    return cols;
  }

  // Grow the n pens outward from the n dogs, at random speeds, so pens come in different sizes.
  function growRegions(n, sol, R, even = false) {
    const reg = new Array(n * n).fill(-1);
    const label = shuffle(range(n), R); // so pen colors don't follow the rows
    for (let r = 0; r < n; r++) reg[r * n + sol[r]] = label[r];
    // uneven speeds make some tiny pens (easier); `even` keeps pens closer in size (harder)
    const w = range(n).map(() => (even ? 0.7 + R() : 0.15 + R() * R() * 4));
    let left = n * n - n;
    while (left > 0) {
      const opts = []; let tot = 0;
      for (let i = 0; i < n * n; i++) {
        if (reg[i] !== -1) continue;
        const r = (i / n) | 0, c = i % n;
        const seen = new Set();
        if (r > 0 && reg[i - n] >= 0) seen.add(reg[i - n]);
        if (r < n - 1 && reg[i + n] >= 0) seen.add(reg[i + n]);
        if (c > 0 && reg[i - 1] >= 0) seen.add(reg[i - 1]);
        if (c < n - 1 && reg[i + 1] >= 0) seen.add(reg[i + 1]);
        for (const g of seen) { opts.push([i, g]); tot += w[g]; }
      }
      let x = R() * tot, pick = opts[opts.length - 1];
      for (const o of opts) { x -= w[o[1]]; if (x <= 0) { pick = o; break; } }
      reg[pick[0]] = pick[1]; left--;
    }
    return reg;
  }

  // How many ways to hide the dogs (stops counting at `limit`).
  function countSolutions(n, reg, limit = 2) {
    let count = 0;
    const colUsed = new Array(n).fill(false), regUsed = new Array(n).fill(false);
    (function bt(r, prev) {
      if (count >= limit) return;
      if (r === n) { count++; return; }
      for (let c = 0; c < n; c++) {
        const g = reg[r * n + c];
        if (colUsed[c] || regUsed[g] || (r > 0 && Math.abs(prev - c) < 2)) continue;
        colUsed[c] = regUsed[g] = true;
        bt(r + 1, c);
        colUsed[c] = regUsed[g] = false;
      }
    })(0, -9);
    return count;
  }

  // Some answer other than `sol`, or null if `sol` is the only one.
  function otherSolution(n, reg, sol) {
    const cols = [], colUsed = new Array(n).fill(false), regUsed = new Array(n).fill(false);
    let found = null;
    (function bt(r) {
      if (found) return;
      if (r === n) { if (cols.some((c, i) => c !== sol[i])) found = cols.slice(); return; }
      for (let c = 0; c < n && !found; c++) {
        const g = reg[r * n + c];
        if (colUsed[c] || regUsed[g] || (r > 0 && Math.abs(cols[r - 1] - c) < 2)) continue;
        colUsed[c] = regUsed[g] = true; cols[r] = c;
        bt(r + 1);
        colUsed[c] = regUsed[g] = false;
      }
    })(0);
    return found;
  }
  // Is pen g still one piece without cell `skip`?
  function connectedWithout(n, reg, g, skip) {
    const cells = [];
    for (let i = 0; i < n * n; i++) if (reg[i] === g && i !== skip) cells.push(i);
    if (!cells.length) return false;
    const seen = new Set([cells[0]]), st = [cells[0]];
    while (st.length) {
      const i = st.pop(), r = (i / n) | 0, c = i % n;
      for (const j of [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1]) {
        if (j >= 0 && j !== skip && reg[j] === g && !seen.has(j)) { seen.add(j); st.push(j); }
      }
    }
    return seen.size === cells.length;
  }
  // Make `sol` the only answer: while there is another one, hand one of its dog squares to a
  // neighboring pen, which breaks that answer (that pen now has two of its dogs, the old pen none).
  function makeUnique(n, reg, sol, R, minPen) {
    const isDog = new Set(sol.map((c, r) => r * n + c));
    for (let iter = 0; iter < 80; iter++) {
      const alt = otherSolution(n, reg, sol);
      if (!alt) return true;
      const size = new Array(n).fill(0);
      for (const g of reg) size[g]++;
      const moves = [];
      for (let r = 0; r < n; r++) {
        const i = r * n + alt[r];
        if (isDog.has(i) || size[reg[i]] <= minPen || !connectedWithout(n, reg, reg[i], i)) continue;
        const c = alt[r];
        for (const j of [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1]) {
          if (j >= 0 && reg[j] !== reg[i]) moves.push([i, reg[j]]);
        }
      }
      if (!moves.length) return false;
      const [i, g] = moves[Math.floor(R() * moves.length)];
      reg[i] = g;
    }
    return false;
  }

  // ── a solver that only uses steps a person could spot (no guessing)
  // tier 0 (easy): a row, column or pen with one spot left; a pen that sits in one row/column (or a row in one pen).
  // tier 1 (medium): also two pens in two rows (and so on), and "a dog here would block a whole pen".
  // tier 2 (hard): also three pens in three rows.
  const TIERS = [{ k: 1, block: false }, { k: 2, block: true }, { k: 3, block: true }];

  function makeState(n, reg) {
    const units = { row: range(n).map(() => []), col: range(n).map(() => []), reg: range(n).map(() => []) };
    for (let i = 0; i < n * n; i++) {
      units.row[(i / n) | 0].push(i); units.col[i % n].push(i); units.reg[reg[i]].push(i);
    }
    return { n, reg, units, cand: new Array(n * n).fill(true), dog: new Array(n * n).fill(false), done: { row: new Array(n).fill(false), col: new Array(n).fill(false), reg: new Array(n).fill(false) } };
  }
  const unitOf = (S, type, i) => (type === 'row' ? (i / S.n) | 0 : type === 'col' ? i % S.n : S.reg[i]);

  // Every cell a dog at i rules out: its row, column, pen and the 8 cells around it.
  function blocked(S, i) {
    const n = S.n, r = (i / n) | 0, c = i % n, out = new Set();
    for (const j of S.units.row[r]) out.add(j);
    for (const j of S.units.col[c]) out.add(j);
    for (const j of S.units.reg[S.reg[i]]) out.add(j);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) out.add(rr * n + cc);
    }
    out.delete(i);
    return out;
  }
  function place(S, i) {
    S.dog[i] = true; S.cand[i] = false;
    for (const j of blocked(S, i)) S.cand[j] = false;
    for (const t of ['row', 'col', 'reg']) S.done[t][unitOf(S, t, i)] = true;
  }
  const candsOf = (S, type, u) => S.units[type][u].filter((i) => S.cand[i]);

  function* combos(arr, k, start = 0, pre = []) {
    if (pre.length === k) { yield pre; return; }
    for (let i = start; i < arr.length; i++) yield* combos(arr, k, i + 1, [...pre, arr[i]]);
  }

  // The next step, or null if stuck. { place: cell } or { elim: [cells] }.
  function nextStep(S, tier) {
    const T = TIERS[tier], n = S.n;
    // 1. a row, column or pen with only one spot left
    for (const type of ['reg', 'row', 'col']) {
      for (let u = 0; u < n; u++) {
        if (S.done[type][u]) continue;
        const c = candsOf(S, type, u);
        if (c.length === 1) return { place: c[0], why: type };
      }
    }
    // 2. k pens squeezed into k rows (or k rows into k pens…): the rest of those rows can't have a dog
    for (let k = 1; k <= T.k; k++) {
      for (const [A, B] of [['reg', 'row'], ['reg', 'col'], ['row', 'reg'], ['col', 'reg'], ['row', 'col'], ['col', 'row']]) {
        const open = range(n).filter((u) => !S.done[A][u]);
        if (open.length <= k) continue;
        for (const set of combos(open, k)) {
          const inSet = new Set(set), bs = new Set();
          for (const u of set) for (const i of candsOf(S, A, u)) bs.add(unitOf(S, B, i));
          if (bs.size !== k) continue;
          const elim = [];
          for (const b of bs) for (const i of candsOf(S, B, b)) if (!inSet.has(unitOf(S, A, i))) elim.push(i);
          if (elim.length) return { elim, why: `${A}-${B}-${k}` };
        }
      }
    }
    // 3. a dog here would leave some row, column or pen with nowhere to go
    if (T.block) {
      for (let i = 0; i < n * n; i++) {
        if (!S.cand[i]) continue;
        const b = blocked(S, i);
        for (const type of ['reg', 'row', 'col']) {
          let hit = false;
          for (let u = 0; u < n && !hit; u++) {
            if (S.done[type][u] || u === unitOf(S, type, i)) continue;
            const c = candsOf(S, type, u);
            if (c.length && c.every((j) => b.has(j))) hit = true;
          }
          if (hit) return { elim: [i], why: 'block' };
        }
      }
    }
    return null;
  }

  // Solve as far as the tier allows. Returns { solved, steps, hardest } (hardest: the hardest kind of step needed).
  function solveLogic(n, reg, tier, dogs = []) {
    const S = makeState(n, reg);
    for (const i of dogs) place(S, i);
    let steps = 0, hardest = 0, free = 0, thought = false;
    for (;;) {
      if (S.done.row.every(Boolean)) return { solved: true, steps, hardest, free, S };
      const st = nextStep(S, tier);
      if (!st) return { solved: false, steps, hardest, free, S };
      steps++;
      if (st.place != null) { place(S, st.place); if (!thought) free++; } // free: dogs found before any thinking
      else {
        thought = true;
        for (const i of st.elim) S.cand[i] = false;
        const lv = st.why === 'block' ? 1 : +st.why.split('-')[2] - 1;
        hardest = Math.max(hardest, lv);
      }
    }
  }

  // The most obvious dog to find next, given the dogs already found (for the 💡 sniff hint).
  function hintCell(puz, foundCells) {
    const S = makeState(puz.n, puz.reg);
    for (const i of foundCells) place(S, i);
    for (let guard = 0; guard < 500; guard++) {
      const st = nextStep(S, 2);
      if (!st) break;
      if (st.place != null) return st.place;
      for (const i of st.elim) S.cand[i] = false;
    }
    const got = new Set(foundCells);
    return puz.dogs.find((i) => !got.has(i));
  }

  // ── making a puzzle
  // tier: the hardest steps allowed. With `stretch`, it tries for a puzzle that really needs that tier.
  // rules (to keep puzzles from being giveaways):
  //   minPen: the smallest pen allowed (2 = no one-square pens)
  //   maxSmall: how many pens of 2 squares or fewer are allowed
  //   maxFree: how many dogs can be found before you have to think (a pen, row or column with one spot left)
  //   even: grow pens closer in size
  //   repair: fix boards with more than one answer instead of starting over (needed for big boards)
  function generate(n, tier, seed, stretch = false, rules = {}) {
    const R = rng(seed);
    const { minPen = 1, maxSmall = n, maxFree = n, even = false } = rules;
    let fallback = null;
    for (let attempt = 0; attempt < 4000; attempt++) {
      const sol = randomSolution(n, R);
      const reg = growRegions(n, sol, R, even);
      if (rules.repair && !makeUnique(n, reg, sol, R, minPen)) continue;
      if (minPen > 1 || maxSmall < n) {
        const size = new Array(n).fill(0);
        for (const g of reg) size[g]++;
        if (Math.min(...size) < minPen || size.filter((s) => s <= 2).length > maxSmall) continue;
      }
      if (countSolutions(n, reg) !== 1) continue;
      const res = solveLogic(n, reg, tier);
      if (!res.solved || res.free > maxFree) continue;
      const puz = { n, reg, sol, dogs: sol.map((c, r) => r * n + c), tier, seed };
      if (!stretch || tier === 0 || res.hardest >= tier || attempt > 300) return puz;
      fallback = fallback || puz;
    }
    return fallback;
  }

  // ── the Dog Path: what each level is
  // Kept on the easy side: small yards first, and only the gentler kinds of thinking for a long time.
  // From level 20 on, RULES keep out the giveaways: one-square pens (whose dog is found with no
  // thinking, and which cross out a big part of the board) and, later, two-square pens too.
  // Levels 1–19 have no rules, so they stay exactly as they were.
  const RULES = {
    some: { minPen: 2, maxSmall: 2, repair: true },               // no 1-square pens, at most two 2-square pens
    few: { minPen: 2, maxSmall: 1, even: true, repair: true },     // also pens closer in size
    none: { minPen: 3, maxSmall: 0, even: true, repair: true },    // every pen has 3 squares or more
  };
  function levelSpec(L) {
    if (L <= 5) return { n: 5, tier: 0 };
    if (L <= 15) return { n: 6, tier: 0 };
    if (L <= 19) return { n: 7, tier: 0 };
    if (L <= 30) return { n: 7, tier: L % 2 === 0 ? 1 : 0, rules: RULES.some };
    if (L <= 60) return { n: 7, tier: 1, rules: L <= 45 ? RULES.few : RULES.none };
    if (L <= 100) return { n: 8, tier: L % 4 === 0 ? 2 : 1, rules: RULES.none };
    // past 100 the yard keeps growing (smaller squares): 9×9, then 10×10 from 151 on
    // (10×10 stays at tier 1: tier 2 takes too long to make on an iPad)
    if (L <= 150) return { n: 9, tier: L % 5 === 0 ? 2 : 1, rules: RULES.none };
    if (L <= 220) return { n: 10, tier: 1, rules: RULES.none };
    // 11×11 and 12×12 take too long to make on a phone, so those levels are ready-made (big.js, made by
    // tools/make-puzzles.js): 11×11 from 221 (every 4th with the hardest thinking), 12×12 from 301 on
    if (L <= 300) return { n: 11, ready: 'b11', first: 221 };
    return { n: 12, ready: 'b12', first: 301 };
  }
  const levelSeed = (L) => (Math.imul(L, 2654435761) ^ 0x5eed0d06) >>> 0;
  function levelPuzzle(L) {
    const sp = levelSpec(L);
    const p = sp.ready ? readyPuzzle(sp.ready, L - sp.first) : generate(sp.n, sp.tier, levelSeed(L), L > 30, sp.rules);
    p.seed = levelSeed(L);
    p.level = L;
    return p;
  }

  // ── ready-made puzzles (big.js: 'b11', 'b12'; daily.js: 'daily'), one string each: a character per square for its pen,
  // then the dog's column in each row. Number k past the end of the list starts it over, turned or flipped
  // (8 ways) and with the pens' colors swapped, so it looks new; the answer is still the only one.
  const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  function readyList(name) {
    const src = name === 'daily' ? root.SudogkuDaily : root.SudogkuBig;
    if (src && src[name]) return src[name];
    if (typeof require === 'function') { try { return require(name === 'daily' ? './daily.js' : './big.js')[name]; } catch (e) { /* */ } }
    throw new Error('Sudogku: ready-made puzzles missing (' + name + ')');
  }
  function readyPuzzle(name, k) {
    const list = readyList(name), len = list.length;
    k = Math.max(0, Math.floor(k));
    const row = list[k % len], s = row.p, n = row.n, pass = Math.floor(k / len);
    let reg = Array.from(s.slice(0, n * n), (ch) => B36.indexOf(ch));
    let sol = Array.from(s.slice(n * n), (ch) => B36.indexOf(ch));
    if (pass > 0) {
      const R = rng((pass * 7919 + (k % len) * 104729) >>> 0);
      const sym = pass % 8, perm = shuffle(range(n), R);
      const at = (r, c) => { // where (r, c) goes
        let [a, b] = sym & 4 ? [c, r] : [r, c];
        if (sym & 1) a = n - 1 - a;
        if (sym & 2) b = n - 1 - b;
        return [a, b];
      };
      const reg2 = new Array(n * n), sol2 = new Array(n);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const [a, b] = at(r, c); reg2[a * n + b] = perm[reg[r * n + c]]; }
      for (let r = 0; r < n; r++) { const [a, b] = at(r, sol[r]); sol2[a] = b; }
      reg = reg2; sol = sol2;
    }
    return { n, reg, sol, dogs: sol.map((c, r) => r * n + c), tier: row.t, seed: k, ready: name };
  }
  const readyCount = (name) => readyList(name).length;

  // ── 📅 Daily Sudogku: everyone gets the same puzzle each day (daily.js), 10×10 with the hardest thinking.
  // Day 1 is Dec 30, 2026 (the server's dogdoku_daily_today() agrees). Never change DAILY_START: results use the numbers.
  const DAILY_START = [2026, 11, 30];
  const dailyDay = (d = new Date()) => Math.max(1, Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(...DAILY_START)) / 864e5) + 1);
  const DAILY_PENALTY = 30;   // seconds added for each ❤️ lost and each 👃 sniff
  function dailyPuzzle(day) {
    const p = readyPuzzle('daily', day - 1);
    p.day = day; p.seed = (Math.imul(day, 2654435761) ^ 0xda11d06) >>> 0;
    return p;
  }

  // Practice puzzles for anyone (signed in or not).
  const PRACTICE = {
    easy: { n: 5, tier: 0, label: 'Easy' },
    medium: { n: 7, tier: 1, label: 'Medium', rules: RULES.few },
    hard: { n: 8, tier: 2, label: 'Hard', rules: RULES.none },
    ultra: { n: 10, tier: 1, label: 'Ultra', rules: RULES.none },   // as the Dog Path is from level 151 to 220
    giant: { n: 12, tier: 1, label: 'Giant', ready: 'b12' },        // as the Dog Path is from level 301 on (ready-made)
  };
  function practicePuzzle(diff, seed) {
    const sp = PRACTICE[diff] || PRACTICE.easy;
    // a ready-made one: the seed picks which (and how it's turned), so a race's players all get the same one
    const p = sp.ready ? readyPuzzle(sp.ready, (seed >>> 0) % (readyCount(sp.ready) * 8)) : generate(sp.n, sp.tier, seed >>> 0, true, sp.rules);
    p.seed = seed >>> 0;
    p.diff = diff;
    return p;
  }

  // ── which dog breeds live in a level
  // Breeds are numbered in the order they are met (see dogs.js). The first STARTER are there from the start;
  // after that a new breed joins every UNLOCK_EVERY levels, and shows up in the level where it joins.
  const STARTER = 9, UNLOCK_EVERY = 6;
  const unlockedAt = (L, total) => Math.min(total, STARTER + Math.floor((L - 1) / UNLOCK_EVERY));
  const debutLevel = (b) => (b < STARTER ? 1 : 1 + (b - STARTER + 1) * UNLOCK_EVERY);
  function levelBreeds(seed, n, unlocked, debut = -1) {
    const R = rng((seed ^ 0xd06d06) >>> 0);
    const pool = shuffle(range(unlocked).filter((b) => b !== debut), R);
    const out = pool.slice(0, debut >= 0 ? n - 1 : n);
    if (debut >= 0) out.splice(Math.floor(R() * n), 0, debut);
    return out;
  }
  function breedsForLevel(L, total) {
    const u = unlockedAt(L, total), prev = unlockedAt(L - 1, total);
    return levelBreeds(levelSeed(L), levelSpec(L).n, u, L > 1 && u > prev ? u - 1 : -1);
  }

  // ── Dog Path progress (the server's dogdoku_report() in supabase/dogdoku.sql does the same sums)
  function newProgress() {
    return { level: 1, plays: 0, wins: 0, losses: 0, perfects: 0, streak: 0, bestStreak: 0, perfectStreak: 0, bestPerfect: 0, stars: '', dogs: {} };
  }
  // r = { level, won, livesLost, hints, dogs: [breed ids found] }. Only the level you are on counts.
  // A perfect win: no ❤️ lost and no 👃 sniffs used.
  function applyResult(p0, r) {
    const p = { ...newProgress(), ...p0, dogs: { ...(p0 && p0.dogs) } };
    if (r.level !== p.level) return p;
    const lost = Math.max(0, Math.min(3, r.livesLost | 0));
    const won = !!r.won && lost < 3;
    p.plays++;
    if (won) {
      p.level++; p.wins++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak);
      p.stars += String(3 - lost);
      if (lost === 0 && !((r.hints | 0) > 0)) { p.perfects++; p.perfectStreak++; p.bestPerfect = Math.max(p.bestPerfect, p.perfectStreak); } else p.perfectStreak = 0;
    } else { p.losses++; p.streak = 0; p.perfectStreak = 0; }
    for (const b of (r.dogs || []).slice(0, 12)) if (/^[a-z]{2,16}$/.test(b)) p.dogs[b] = (p.dogs[b] || 0) + 1;
    return p;
  }

  // ── badges, worked out from the progress numbers (so they never need saving)
  const BADGES = [
    ...[[3, 'Good Pup'], [5, 'Fetch Fan'], [10, 'Top Dog'], [15, 'Pack Leader'], [20, 'Super Sniffer'], [30, 'Best in Show'], [40, 'Hot Dog'], [50, 'Dog Star'], [75, 'Howling Hero'], [100, 'Legend of the Leash']]
      .map(([v, name]) => ({ id: 'streak' + v, kind: 'streak', v, name, ico: '🔥', need: `Win ${v} levels in a row without running out of ❤️`, has: (p) => p.bestStreak >= v })),
    ...[[1, 'Clean Paws'], [3, 'Tidy Tails'], [5, 'Pawfect'], [10, 'Golden Bone'], [15, 'Shiny Coat'], [20, 'Crystal Collar'], [30, 'Royal Kennel'], [50, 'Diamond Dog']]
      .map(([v, name]) => ({ id: 'perfect' + v, kind: 'perfect', v, name, ico: '⭐', need: v === 1 ? 'Win a level without losing a ❤️ or sniffing' : `Win ${v} levels in a row without losing a ❤️ or sniffing`, has: (p) => p.bestPerfect >= v })),
    ...[[1, 'First Fetch'], [10, 'Puppy School'], [25, 'Sit! Stay!'], [50, 'Good Dog Graduate'], [100, 'Century Sniffer'], [150, 'Dog Park Mayor'], [200, 'Top of the Tail'], [300, 'Sudogku Master']]
      .map(([v, name]) => ({ id: 'levels' + v, kind: 'levels', v, name, ico: '🏅', need: `Beat ${v} level${v > 1 ? 's' : ''}`, has: (p) => p.wins >= v })),
    ...[[12, 'Dog Friend'], [24, 'Dog Whisperer'], [40, 'Dog Expert'], [60, 'Every Dog in Town']]
      .map(([v, name]) => ({ id: 'breeds' + v, kind: 'breeds', v, name, ico: '🐕', need: `Meet ${v} different breeds`, has: (p) => Object.keys(p.dogs || {}).length >= v })),
  ];
  const earnedBadges = (p) => BADGES.filter((b) => b.has(p || newProgress()));

  const api = {
    rng, generate, countSolutions, solveLogic, hintCell, levelSpec, levelPuzzle, levelSeed, practicePuzzle, PRACTICE,
    readyPuzzle, readyCount, dailyPuzzle, dailyDay, DAILY_START, DAILY_PENALTY,
    STARTER, UNLOCK_EVERY, unlockedAt, debutLevel, levelBreeds, breedsForLevel, newProgress, applyResult, BADGES, earnedBadges,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sudogku = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
