// Word Shake rules: the letter grid, finding words in it, rounds, scoring and computer players.
// No screen code, so it also runs in Node for the tests (test/engine.test.js).
// Everyone gets the same grid of letters. Find words by joining letters that touch (across, up, down or
// corner to corner), using each letter square once per word. When time's up, a word that more than one
// player found is crossed out, so the points come from words that only you found.
(function (root) {
  'use strict';

  const WORD_LISTS = {
    everyday: { file: '../word-garden/everyday.txt', label: '🗣️ Everyday words', sub: 'Words people really know, like CAT, JUMP and ZIT.' },
    all: { file: '../word-garden/words.txt', label: '📚 All words', sub: 'Every word in the big list, odd ones like QI, ZA and XU too.' },
  };

  // ───────── random numbers (seeded, so one seed always makes the same grid)
  function rng(seed) {
    let h = 1779033703 ^ String(seed).length;
    for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
    let a = h >>> 0;
    return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const newId = (rand = Math.random) => Math.floor(rand() * 2 ** 40).toString(36) + Date.now().toString(36);

  // ───────── word lists
  // A sorted list of lowercase words: has(word) and hasPrefix(start) by binary search.
  // The simplest everyday words: for making grids and for the computer players.
  const COMMON_FILE = '../word-garden/common.txt';
  class Dict {
    constructor(text) {
      this.w = Array.isArray(text) ? text.slice() : String(text).split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter((s) => /^[a-z]+$/.test(s));
      this.w.sort();
    }
    low(p) { let lo = 0, hi = this.w.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.w[m] < p) lo = m + 1; else hi = m; } return lo; }
    has(word) { const i = this.low(word); return this.w[i] === word; }
    hasPrefix(p) { const i = this.low(p); return i < this.w.length && this.w[i].startsWith(p); }
    get size() { return this.w.length; }
  }

  // ───────── the grid
  // Letters come out about as often as they do in English words; QU is one square.
  const WEIGHTS = { e: 12, a: 9, i: 8, o: 8, t: 8, r: 7, n: 7, s: 7, l: 5, u: 4, d: 4, g: 3, c: 3, m: 3, p: 3, h: 3, b: 2, f: 2, y: 2, w: 2, k: 1.5, v: 1.2, x: 0.6, z: 0.6, j: 0.5, qu: 0.6 };
  const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
  const HARD = new Set(['j', 'k', 'qu', 'v', 'x', 'z']);
  const BAG = Object.entries(WEIGHTS);
  const BAG_TOTAL = BAG.reduce((s, [, w]) => s + w, 0);
  function pickLetter(rand) { let r = rand() * BAG_TOTAL; for (const [l, w] of BAG) { r -= w; if (r < 0) return l; } return 'e'; }

  // One try: size×size squares with a sensible number of vowels and few hard letters, no letter more than 3 times.
  function rollGrid(size, rand) {
    const n = size * size;
    for (;;) {
      const g = [];
      const count = {};
      let hard = 0;
      while (g.length < n) {
        const l = pickLetter(rand);
        if ((count[l] || 0) >= (VOWELS.has(l) || l === 's' ? 3 : 2) + (size > 4 ? 1 : 0)) continue;
        if (HARD.has(l) && hard >= (size > 4 ? 2 : 1)) continue;
        count[l] = (count[l] || 0) + 1;
        if (HARD.has(l)) hard++;
        g.push(l);
      }
      const v = g.filter((l) => VOWELS.has(l) || l === 'qu').length;
      if (v >= Math.round(n * 0.3) && v <= Math.round(n * 0.45)) return g;
    }
  }
  // A grid with plenty of words to find (counted in `dict`, usually the common list).
  function makeGrid(size, dict, { seed, minLen = 3, rand } = {}) {
    const r = rand || rng(seed ?? Math.random());
    const want = size >= 5 ? 70 : 30;
    let best = null;
    for (let i = 0; i < 40; i++) {
      const g = rollGrid(size, r);
      if (!dict) return g;
      const n = solve(g, size, dict, minLen).size;
      if (!best || n > best.n) best = { g, n };
      if (n >= want) break;
    }
    return best.g;
  }
  const neighbors = (i, size) => {
    const r = Math.floor(i / size), c = i % size, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && cc >= 0 && rr < size && cc < size) out.push(rr * size + cc);
    }
    return out;
  };
  const adjacent = (a, b, size) => a !== b && Math.abs(Math.floor(a / size) - Math.floor(b / size)) <= 1 && Math.abs((a % size) - (b % size)) <= 1;
  const wordOf = (grid, path) => path.map((i) => grid[i]).join('');
  // Is `path` a real path: squares that touch, each used once?
  function validPath(grid, size, path) {
    if (!Array.isArray(path) || !path.length) return false;
    const seen = new Set();
    for (let k = 0; k < path.length; k++) {
      const i = path[k];
      if (!Number.isInteger(i) || i < 0 || i >= grid.length || seen.has(i)) return false;
      if (k && !adjacent(path[k - 1], i, size)) return false;
      seen.add(i);
    }
    return true;
  }
  // Every word in the grid: Map word -> one path that makes it.
  function solve(grid, size, dict, minLen = 3) {
    const found = new Map();
    const used = new Array(grid.length).fill(false);
    const nb = grid.map((_, i) => neighbors(i, size));
    const path = [];
    const go = (i, s) => {
      s += grid[i];
      if (s.length > 16 || !dict.hasPrefix(s)) return;
      used[i] = true; path.push(i);
      if (s.length >= minLen && !found.has(s) && dict.has(s)) found.set(s, path.slice());
      for (const j of nb[i]) if (!used[j]) go(j, s);
      used[i] = false; path.pop();
    };
    for (let i = 0; i < grid.length; i++) go(i, '');
    return found;
  }
  // A path that spells `word` in the grid (typing on a keyboard), or null.
  function findPath(grid, size, word) {
    word = String(word || '').toLowerCase();
    if (!word) return null;
    const used = new Array(grid.length).fill(false);
    const path = [];
    const go = (i, at) => {
      const l = grid[i];
      if (word.substr(at, l.length) !== l) return false;
      used[i] = true; path.push(i);
      const next = at + l.length;
      if (next === word.length) return true;
      for (const j of neighbors(i, size)) if (!used[j] && go(j, next)) return true;
      used[i] = false; path.pop();
      return false;
    };
    for (let i = 0; i < grid.length; i++) if (go(i, 0)) return path;
    // A typed Q alone can still mean the QU square (QUIT typed as QIT is not a word anyway, so no harm).
    return null;
  }

  // ───────── points: 3 letters = 1, 4 letters = 2, 5 letters = 3, and so on
  const points = (w) => Math.max(0, String(w).length - 2);

  // ───────── a game
  // same: what happens to a word more than one player found.
  //  'cross'  = crossed out, nobody scores it;
  //  'both'   = everyone who found it scores it;
  //  'double' = everyone who found it scores it, and words only one player found score double.
  const SAME = ['cross', 'both', 'double'];
  const DEFAULT_CFG = { size: 4, time: 120, rounds: 3, minLen: 3, words: 'everyday', same: 'cross' };
  const MIN_LENS = [3, 4, 5, 6]; // the shortest word that counts
  // Older saves and rooms only have `cancel` (true = crossed out).
  const sameOf = (c) => (SAME.includes(c?.same) ? c.same : c?.cancel === false ? 'both' : 'cross');
  function cleanCfg(c) {
    const same = sameOf(c);
    c = Object.assign({}, DEFAULT_CFG, c || {});
    return {
      size: [4, 5, 6].includes(+c.size) ? +c.size : 4,
      time: [60, 90, 120, 180].includes(+c.time) ? +c.time : 120,
      rounds: [1, 3, 5].includes(+c.rounds) ? +c.rounds : 3,
      minLen: MIN_LENS.includes(+c.minLen) ? +c.minLen : 3,
      words: WORD_LISTS[c.words] ? c.words : 'everyday',
      same, cancel: same === 'cross',
      checkTime: c.checkTime, nextTime: c.nextTime,
    };
  }
  function newGame({ players, cfg, id }) {
    if (!players || players.length < 2 || players.length > 8) throw new Error('2 to 8 players.');
    const c = cleanCfg(cfg);
    return {
      v: 1, id: id || newId(), cfg: c, round: 0, phase: 'play', startedAt: Date.now(),
      players: players.map((p) => ({ name: String(p.name || 'Player').slice(0, 16), kind: p.kind === 'bot' ? 'bot' : 'human', level: p.level || null,
        stats: { words: 0, unique: 0, longest: '', best: 0 } })),
      scores: players.map(() => 0),
      grid: [], found: players.map(() => []), done: players.map(() => false), last: null, winners: [], history: [],
    };
  }
  // A new round: a fresh grid. `dicts` = { list: the game's word list, common: the simplest words, for the grid and the computers }.
  // Start of writing is `goAt` (a short countdown first), end `endsAt`.
  function startRound(S, dicts, now = Date.now(), seed) {
    S.round++;
    S.phase = 'play';
    S.seed = seed ?? newId();
    S.grid = makeGrid(S.cfg.size, dicts.common || dicts.list, { seed: S.seed, minLen: S.cfg.minLen });
    S.found = S.players.map(() => []);
    S.done = S.players.map(() => false);
    S.goAt = now + 3500;
    S.endsAt = S.goAt + S.cfg.time * 1000;
    S.last = null;
    planBots(S, dicts);
  }
  // Check a word someone found. Returns null (good) or why not: 'short' | 'grid' | 'word' | 'again'.
  function check(S, seat, word, dict) {
    word = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (word.length < S.cfg.minLen) return 'short';
    if (!findPath(S.grid, S.cfg.size, word)) return 'grid';
    if (dict && !dict.has(word)) return 'word';
    if (seat != null && S.found[seat]?.includes(word)) return 'again';
    return null;
  }
  function addWord(S, seat, word, dict) {
    if (S.phase !== 'play') return 'late';
    word = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    const err = check(S, seat, word, dict);
    if (err) return err;
    S.found[seat].push(word);
    return null;
  }
  const allDone = (S, away = []) => S.players.every((p, k) => p.kind === 'bot' || away.includes(k) || S.done[k]);

  // ───────── computer players
  // Each computer gets a list of words to "find" at set times. Easy ones find a few short words,
  // hard ones lots of words, long ones too, and
  // ultra ones about 30% more than hard. They only use the simplest words (common.txt), so they often pick
  // the same words as people (and get crossed out!).
  const BOT = { easy: { share: 0.12, max: 6, len: 4 }, medium: { share: 0.25, max: 14, len: 5 }, hard: { share: 0.45, max: 30, len: 9 }, ultra: { share: 0.585, max: 39, len: 9 } };
  function planBots(S, dicts) {
    S.plan = {};
    const d = dicts.common || dicts.list;
    if (!d) return;
    const all = [...solve(S.grid, S.cfg.size, d, S.cfg.minLen).keys()];
    const total = S.endsAt - S.goAt;
    S.players.forEach((p, k) => {
      if (p.kind !== 'bot') return;
      const b = BOT[p.level] || BOT.medium;
      // With a long shortest word, even easy computers need to reach a bit past it.
      const pool = all.filter((w) => w.length <= Math.max(b.len, S.cfg.minLen + (p.level === 'easy' ? 0 : 1)));
      // Shorter words come first in the bag (people find those first too).
      const bag = pool.map((w) => ({ w, r: Math.random() * (1 + (w.length - 3) * (p.level === 'hard' || p.level === 'ultra' ? 0.3 : 0.9)) })).sort((a, c) => a.r - c.r).map((x) => x.w);
      const n = Math.min(b.max, Math.max(1, Math.round(pool.length * b.share * (0.8 + Math.random() * 0.4))));
      S.plan[k] = bag.slice(0, n).map((w) => ({ w, at: S.goAt + 2000 + Math.random() * (total - 4000) })).sort((a, c) => a.at - c.at);
    });
  }
  // Computers "find" the words whose time has come. Returns true if anything changed.
  function botTick(S, now = Date.now()) {
    if (S.phase !== 'play' || !S.plan) return false;
    let ch = false;
    for (const k of Object.keys(S.plan)) {
      const list = S.plan[k];
      while (list.length && list[0].at <= now) {
        const { w } = list.shift();
        if (!S.found[k].includes(w)) { S.found[k].push(w); ch = true; }
      }
    }
    return ch;
  }

  // ───────── the end of a round
  // Each word: who found it; crossed out if more than one did (unless the host chose "both score").
  // `dict` (the game's list) is used for the words nobody found.
  function score(S, dict) {
    botTick(S, Infinity);
    const who = new Map();
    S.found.forEach((list, k) => list.forEach((w) => { if (!who.has(w)) who.set(w, []); who.get(w).push(k); }));
    const words = S.found.map((list, k) => list.map((w) => {
      const by = who.get(w).filter((j) => j !== k);
      const shared = by.length > 0;
      const same = sameOf(S.cfg);
      if (shared) return { w, by, pts: same === 'cross' ? 0 : points(w) };
      return same === 'double' ? { w, by, pts: points(w) * 2, double: true } : { w, by, pts: points(w) };
    }).sort((a, b) => b.pts - a.pts || b.w.length - a.w.length || (a.w < b.w ? -1 : 1)));
    const roundPts = words.map((l) => l.reduce((s, x) => s + x.pts, 0));
    roundPts.forEach((p, k) => { S.scores[k] += p; });
    // the longest words nobody found
    let missed = [];
    if (dict) {
      missed = [...solve(S.grid, S.cfg.size, dict, S.cfg.minLen).keys()].filter((w) => !who.has(w))
        .sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 12);
    }
    S.players.forEach((p, k) => {
      const st = p.stats;
      st.words += words[k].length;
      st.unique += words[k].filter((x) => !x.by.length).length;
      for (const x of words[k]) if (x.w.length > st.longest.length) st.longest = x.w;
      st.best = Math.max(st.best, roundPts[k]);
    });
    S.last = { words, roundPts, missed };
    S.history.push({ grid: S.grid.slice(), roundPts });
    S.phase = 'reveal';
    delete S.plan;
    if (S.round >= S.cfg.rounds) finish(S);
  }
  function finish(S) {
    S.phase = 'over';
    const top = Math.max(...S.scores);
    S.winners = S.players.map((_, k) => k).filter((k) => S.scores[k] === top);
    S.endedAt = Date.now();
  }
  // Places: 1 = first (ties share).
  const places = (S) => S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  const isLastRound = (S) => S.round >= S.cfg.rounds;

  // 📬 A finished challenge played again from its saved words (duel.js): one scored game for each round, up to that round.
  // st: { cfg, grids, r: [[words, words], …] }. me: the seat to put first (0 keeps them as they are).
  function replay(st, names, me = 0) {
    const order = me ? [1, 0] : [0, 1], out = [];
    const S = newGame({ players: order.map((k) => ({ name: names[k] })), cfg: { ...st.cfg, rounds: st.grids.length }, id: 'replay' });
    st.grids.forEach((grid, i) => {
      Object.assign(S, { round: i + 1, phase: 'play', grid: grid.slice(), found: order.map((k) => st.r[i][k].slice()) });
      score(S, null);
      out.push(JSON.parse(JSON.stringify(S)));
    });
    return out;
  }

  const api = { WORD_LISTS, COMMON_FILE, DEFAULT_CFG, SAME, sameOf, Dict, rng, newId, rollGrid, makeGrid, neighbors, adjacent, wordOf, validPath, solve, findPath, points,
    cleanCfg, newGame, startRound, check, addWord, allDone, planBots, botTick, score, finish, places, isLastRound, replay };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WordShakeEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
