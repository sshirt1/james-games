// Word Garden rules engine: the board, the tiles, scoring, checking words, and finding moves (for 💡 hints
// and the computer players). No DOM, so `node word-garden/test/engine.test.js` can test it.
//
// A game's whole state is one plain object (it is saved as JSON, on the device for games against the
// computer and in Supabase for online games), and every move makes a new state:
//   { v, layout, n, board, bag, players:[{id,name,bot}], racks:[..], scores:[..], turn, passes, moves:[..], out:[..], over }
// board: a string of n×n characters, row by row: '.' empty, 'A'–'Z' a tile, 'a'–'z' a blank tile used as that letter.
// bag and racks: strings of 'A'–'Z' and '?' (a blank tile). The bag is drawn from its end.
(function (root) {
  'use strict';

  const RACK = 7;            // tiles in a full rack
  const BINGO = 35;          // bonus for using all 7 tiles in one move ("Full Bloom")
  const VALUES = { A: 1, B: 4, C: 4, D: 2, E: 1, F: 4, G: 3, H: 3, I: 1, J: 9, K: 5, L: 2, M: 3, N: 1, O: 1, P: 4, Q: 10, R: 1,
    S: 1, T: 1, U: 2, V: 5, W: 4, X: 8, Y: 3, Z: 10, '?': 0 };

  // Bonus squares: 1 = 2× letter 🌼, 2 = 3× letter 🌻, 3 = 2× word 🍀, 4 = 3× word 🌈, 5 = the start ⭐ (no bonus).
  // Each layout lists one corner's squares; they are copied to all 8 matching spots.
  const BONUS = { DL: 1, TL: 2, DW: 3, TW: 4, START: 5 };
  const LAYOUTS = {
    small: {
      n: 11, label: '🌱 Small garden', short: 'Small',
      squares: { TW: [[0, 2]], TL: [[1, 5], [3, 3]], DW: [[1, 1], [3, 5]], DL: [[0, 5], [2, 4], [4, 4]] },
      tiles: { A: 5, B: 1, C: 1, D: 2, E: 7, F: 1, G: 2, H: 2, I: 5, J: 1, K: 1, L: 2, M: 1, N: 4, O: 5, P: 1, Q: 1, R: 4, S: 3, T: 4,
        U: 2, V: 1, W: 1, X: 1, Y: 1, Z: 1, '?': 1 },
    },
    big: {
      n: 15, label: '🌳 Big garden', short: 'Big',
      squares: { TW: [[0, 3]], TL: [[0, 6], [3, 3], [5, 5]], DW: [[1, 1], [2, 5], [3, 7]], DL: [[0, 0], [1, 4], [2, 2], [4, 6], [6, 6], [6, 3]] },
      tiles: { A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 3, I: 8, J: 1, K: 1, L: 4, M: 2, N: 6, O: 8, P: 2, Q: 1, R: 6, S: 5, T: 6,
        U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, '?': 2 },
    },
  };
  const bonusCache = {};
  function bonusMap(layout) {
    if (bonusCache[layout]) return bonusCache[layout];
    const L = LAYOUTS[layout], n = L.n, m = n - 1, map = new Uint8Array(n * n);
    for (const [k, cells] of Object.entries(L.squares)) {
      for (const [r, c] of cells) {
        for (const [a, b] of [[r, c], [c, r]]) for (const [x, y] of [[a, b], [m - a, b], [a, m - b], [m - a, m - b]]) map[x * n + y] = BONUS[k];
      }
    }
    map[(n >> 1) * n + (n >> 1)] = BONUS.START;
    return (bonusCache[layout] = map);
  }

  // ── random numbers: Math.random, or a seeded one for tests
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
  function shuffle(arr, rand = Math.random) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }
  const clone = (s) => JSON.parse(JSON.stringify(s));
  const tileValue = (ch) => (ch >= 'a' && ch <= 'z' ? 0 : VALUES[ch] || 0);
  const rackValue = (rack) => [...rack].reduce((t, ch) => t + VALUES[ch], 0);

  // Which words count: 'all' (every word in words.txt, odd ones like QI and ZA too) or
  // 'everyday' (words people really know, everyday.txt). The person who starts the game picks.
  // In Everyday games the computer players only use the simplest ones (COMMON_FILE, common.txt).
  const COMMON_FILE = 'common.txt';
  const WORD_LISTS = {
    all: { file: 'words.txt', label: '📚 All words', sub: 'Every word in the word list, even odd ones like QI, ZA and XU.' },
    everyday: { file: 'everyday.txt', label: '🗣️ Everyday words', sub: 'Words people really know, like CAT, JUMP and ZIT.' },
  };

  // ── a new game. players: [{ id, name, bot? }] in turn order (the first one moves first).
  // hints: 💡 hints each player gets (null = as many as they like).
  function newGame({ layout = 'small', words = 'everyday', players, hints = null, id = null, rand = Math.random }) {
    const L = LAYOUTS[layout];
    if (!L) throw new Error('Unknown board');
    if (!players || players.length < 2 || players.length > 4) throw new Error('2 to 4 players');
    let bag = [];
    for (const [ch, k] of Object.entries(L.tiles)) for (let i = 0; i < k; i++) bag.push(ch);
    bag = shuffle(bag, rand);
    const racks = players.map(() => bag.splice(bag.length - RACK, RACK).join(''));
    return {
      v: 1, id: id || Math.floor(rand() * 2 ** 48).toString(36) + Date.now().toString(36), layout, words: WORD_LISTS[words] ? words : 'everyday',
      n: L.n, board: '.'.repeat(L.n * L.n), bag: bag.join(''), startedAt: Date.now(),
      hints: hints === null ? null : players.map(() => hints),
      players: players.map((p) => ({ id: p.id, name: p.name, ...(p.bot ? { bot: p.bot } : {}) })),
      racks, scores: players.map(() => 0), turn: 0, passes: 0, moves: [], out: players.map(() => false), over: null,
    };
  }

  const isEmptyBoard = (s) => !/[A-Za-z]/.test(s.board);
  const letterAt = (s, i) => s.board[i];

  // ── check a move. placed: [{ i, ch }] (i = square index; ch 'A'–'Z', or 'a'–'z' for a blank used as that letter).
  // dict: a Set of lowercase words, or null to skip checking words (the move finder only makes real words).
  // Returns { ok, error, words: [{ w, pts, cells }], bad: [words not in the list], score, bingo, dir }.
  function evaluate(s, placed, dict) {
    const n = s.n, fail = (error) => ({ ok: false, error, words: [], bad: [], score: 0 });
    if (!placed || !placed.length) return fail('Put some tiles in the garden first.');
    const seen = new Set();
    for (const p of placed) {
      if (p.i < 0 || p.i >= n * n || seen.has(p.i)) return fail('Two tiles can’t share a square.');
      if (s.board[p.i] !== '.') return fail('That square already has a tile.');
      if (!/^[A-Za-z]$/.test(p.ch)) return fail('Pick a letter for the blank tile.');
      seen.add(p.i);
    }
    const g = s.board.split('');
    for (const p of placed) g[p.i] = p.ch;
    const rows = new Set(placed.map((p) => Math.floor(p.i / n))), cols = new Set(placed.map((p) => p.i % n));
    if (rows.size > 1 && cols.size > 1) return fail('Tiles must go in one straight line.');
    const filled = (r, c) => r >= 0 && c >= 0 && r < n && c < n && g[r * n + c] !== '.';
    // which way the main word runs
    let dir;
    if (placed.length > 1) dir = rows.size === 1 ? 'h' : 'v';
    else {
      const r = Math.floor(placed[0].i / n), c = placed[0].i % n;
      dir = filled(r, c - 1) || filled(r, c + 1) ? 'h' : 'v';
    }
    const step = dir === 'h' ? [0, 1] : [1, 0];
    // no gaps between the first and last new tile
    const rcs = placed.map((p) => [Math.floor(p.i / n), p.i % n]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let r = rcs[0][0], c = rcs[0][1]; r <= rcs[rcs.length - 1][0] && c <= rcs[rcs.length - 1][1]; r += step[0], c += step[1]) {
      if (!filled(r, c)) return fail('Leave no gaps: the tiles must make one word.');
    }
    // touching the garden (or the ⭐ on the first move)
    if (isEmptyBoard(s)) {
      const mid = (n >> 1) * n + (n >> 1);
      if (!seen.has(mid)) return fail('The first word must cover the ⭐ in the middle.');
    } else {
      const touches = placed.some((p) => {
        const r = Math.floor(p.i / n), c = p.i % n;
        return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].some(([a, b]) => filled(a, b) && s.board[a * n + b] !== '.');
      });
      if (!touches) return fail('Your word must touch a word already in the garden.');
    }
    const bon = bonusMap(s.layout);
    const wordFrom = (r, c, [dr, dc]) => {
      while (filled(r - dr, c - dc)) { r -= dr; c -= dc; }
      const cells = [];
      while (filled(r, c)) { cells.push(r * n + c); r += dr; c += dc; }
      return cells;
    };
    const score = (cells) => {
      let sum = 0, mult = 1;
      for (const i of cells) {
        let v = tileValue(g[i]);
        if (seen.has(i)) {
          if (bon[i] === BONUS.DL) v *= 2; else if (bon[i] === BONUS.TL) v *= 3;
          else if (bon[i] === BONUS.DW) mult *= 2; else if (bon[i] === BONUS.TW) mult *= 3;
        }
        sum += v;
      }
      return sum * mult;
    };
    const words = [];
    const main = wordFrom(rcs[0][0], rcs[0][1], step);
    if (main.length > 1) words.push(main);
    const cross = dir === 'h' ? [1, 0] : [0, 1];
    for (const [r, c] of rcs) { const w = wordFrom(r, c, cross); if (w.length > 1) words.push(w); }
    if (!words.length) return fail('Words need 2 or more letters.');
    const out = words.map((cells) => ({ w: cells.map((i) => g[i]).join('').toUpperCase(), pts: score(cells), cells }));
    const bad = dict ? out.filter((x) => !dict.has(x.w.toLowerCase())).map((x) => x.w) : [];
    const bingo = placed.length >= RACK;
    const total = out.reduce((t, x) => t + x.pts, 0) + (bingo ? BINGO : 0);
    return { ok: bad.length === 0, error: bad.length ? (bad.length === 1 ? `${bad[0]} isn’t in the word list.` : `${bad.join(', ')} aren’t in the word list.`) : null,
      words: out, bad, score: total, bingo, dir };
  }

  // Take tiles out of a rack: a lowercase letter uses a blank (?). Returns the new rack, or null if they aren't there.
  function takeFromRack(rack, chs) {
    const r = rack.split('');
    for (const ch of chs) {
      const k = r.indexOf(ch >= 'a' && ch <= 'z' ? '?' : ch);
      if (k < 0) return null;
      r.splice(k, 1);
    }
    return r.join('');
  }

  const activeCount = (s) => s.out.filter((o) => !o).length;
  function nextTurn(s) {
    let t = s.turn;
    for (let k = 0; k < s.players.length; k++) { t = (t + 1) % s.players.length; if (!s.out[t]) return t; }
    return s.turn;
  }
  function finish(s, reason) {
    const adj = s.players.map(() => 0);
    if (reason === 'out') {
      const p = s.turn;
      for (let k = 0; k < s.players.length; k++) {
        if (k === p || s.out[k]) continue;
        const v = rackValue(s.racks[k]);
        adj[k] -= v; adj[p] += v;
      }
    } else if (reason === 'passes') {
      for (let k = 0; k < s.players.length; k++) if (!s.out[k]) adj[k] -= rackValue(s.racks[k]);
    }
    s.scores = s.scores.map((x, k) => x + adj[k]);
    const live = s.players.map((_, k) => k).filter((k) => !s.out[k]);
    const best = Math.max(...live.map((k) => s.scores[k]));
    s.over = { reason, adj, winners: live.filter((k) => s.scores[k] === best), at: Date.now() };
    s.stats = gameStats(s);
  }
  // Each player's best word, words played and Full Blooms, for the end screen and the family stats.
  function gameStats(s) {
    return s.players.map((_, k) => {
      const mine = s.moves.filter((m) => m.p === k && m.kind === 'play');
      const best = mine.reduce((b, m) => (m.pts > (b?.pts ?? -1) ? m : b), null);
      return { plays: mine.length, words: mine.reduce((t, m) => t + m.words.length, 0), bingos: mine.filter((m) => m.bingo).length,
        best: best ? { w: best.words[0], pts: best.pts } : null };
    });
  }

  function guard(s, p) {
    if (s.over) throw new Error('The game is over.');
    if (p !== s.turn) throw new Error('It isn’t your turn.');
  }

  // ── the moves. Each returns a new state; the old one is left alone.
  function play(s0, p, placed, dict) {
    guard(s0, p);
    const res = evaluate(s0, placed, dict);
    if (!res.ok) throw new Error(res.error);
    const rack = takeFromRack(s0.racks[p], placed.map((x) => x.ch));
    if (rack === null) throw new Error('Those tiles aren’t in your rack.');
    const s = clone(s0), g = s.board.split('');
    for (const x of placed) g[x.i] = x.ch;
    s.board = g.join('');
    const k = Math.min(RACK - rack.length, s.bag.length);
    s.racks[p] = rack + s.bag.slice(s.bag.length - k);
    s.bag = s.bag.slice(0, s.bag.length - k);
    s.scores[p] += res.score;
    s.passes = 0;
    s.moves.push({ p, kind: 'play', words: res.words.map((w) => w.w), pts: res.score, tiles: placed.map((x) => [x.i, x.ch]), bingo: res.bingo || undefined, at: Date.now() });
    if (!s.racks[p].length && !s.bag.length) finish(s, 'out');
    else s.turn = nextTurn(s);
    return s;
  }
  function pass(s0, p) {
    guard(s0, p);
    const s = clone(s0);
    s.moves.push({ p, kind: 'pass', pts: 0, at: Date.now() });
    return scoreless(s);
  }
  function scoreless(s) {
    s.passes++;
    if (s.passes >= 3 * activeCount(s)) finish(s, 'passes');
    else s.turn = nextTurn(s);
    return s;
  }
  // Swap tiles with the bag (only while the bag has a full rack's worth). letters: e.g. 'QX?'
  function swap(s0, p, letters, rand = Math.random) {
    guard(s0, p);
    if (s0.bag.length < RACK) throw new Error(`You can only swap while the bag has ${RACK} or more tiles.`);
    const rack = takeFromRack(s0.racks[p], [...letters]);
    if (!letters.length || rack === null) throw new Error('Pick tiles to swap.');
    const s = clone(s0);
    const k = letters.length;
    const drawn = s.bag.slice(s.bag.length - k);
    s.bag = shuffle([...s.bag.slice(0, s.bag.length - k), ...letters], rand).join('');
    s.racks[p] = rack + drawn;
    s.moves.push({ p, kind: 'swap', n: k, pts: 0, at: Date.now() });
    return scoreless(s);
  }
  // A player gives up (any time, even when it isn't their turn). With one player left, they win.
  function resign(s0, p) {
    if (s0.over) throw new Error('The game is over.');
    const s = clone(s0);
    s.out[p] = true;
    s.moves.push({ p, kind: 'out', pts: 0, at: Date.now() });
    if (activeCount(s) <= 1) {
      s.turn = s.out.indexOf(false);
      finish(s, 'resign');
      s.over.winners = [s.out.indexOf(false)];
    } else if (s.turn === p) s.turn = nextTurn(s);
    return s;
  }

  // ── the word list
  function loadWords(text) {
    const set = new Set();
    for (const w of text.split('\n')) if (w) set.add(w.trim());
    return set;
  }

  // A compact trie of the word list in typed arrays (for finding moves). Built from a sorted list.
  function buildTrie(words) {
    let cap = 1 << 19, size = 2;
    let first = new Int32Array(cap), next = new Int32Array(cap), lastc = new Int32Array(cap), ch = new Uint8Array(cap), end = new Uint8Array(cap);
    const grow = () => {
      cap *= 2;
      const f = new Int32Array(cap), x = new Int32Array(cap), l = new Int32Array(cap), c = new Uint8Array(cap), e = new Uint8Array(cap);
      f.set(first); x.set(next); l.set(lastc); c.set(ch); e.set(end);
      first = f; next = x; lastc = l; ch = c; end = e;
    };
    const ROOT = 1, stack = [ROOT];
    let prev = '';
    const list = [...words].sort();
    for (const w of list) {
      let k = 0;
      while (k < prev.length && k < w.length && prev[k] === w[k]) k++;
      for (let d = k; d < w.length; d++) {
        if (size >= cap) grow();
        const node = size++, parent = stack[d];
        ch[node] = w.charCodeAt(d) - 97;
        if (lastc[parent]) next[lastc[parent]] = node; else first[parent] = node;
        lastc[parent] = node;
        stack[d + 1] = node;
      }
      end[stack[w.length]] = 1;
      prev = w;
    }
    return { first, next, ch, end, ROOT };
  }
  function child(T, node, code) {
    for (let c = T.first[node]; c; c = T.next[c]) { if (T.ch[c] === code) return c; if (T.ch[c] > code) return 0; }
    return 0;
  }
  function walk(T, node, str) {
    for (let k = 0; k < str.length && node; k++) node = child(T, node, str.charCodeAt(k) - 97);
    return node;
  }

  // ── find every move a rack can make (Appel & Jacobson's method), with scores, best first.
  // Returns [{ placed: [{i,ch}], score, words }]. opts.limit stops early after that many raw moves (for slow devices).
  function findMoves(s, rack, T, opts = {}) {
    const n = s.n, empty = isEmptyBoard(s), mid = (n >> 1) * n + (n >> 1);
    const counts = new Array(27).fill(0);
    for (const c of rack) counts[c === '?' ? 26 : c.charCodeAt(0) - 65]++;
    const found = new Map();
    const limit = opts.limit || 60000;
    for (const horiz of [true, false]) {
      // cell(r, c) in this orientation; for columns the board is read sideways.
      const idx = (r, c) => (horiz ? r * n + c : c * n + r);
      const at = (r, c) => s.board[idx(r, c)];
      const has = (r, c) => r >= 0 && c >= 0 && r < n && c < n && at(r, c) !== '.';
      // cross checks: which letters can go in each empty square (making a real word across the other way)
      const ALL = (1 << 26) - 1, cross = new Int32Array(n * n);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (at(r, c) !== '.') continue;
          if (!has(r - 1, c) && !has(r + 1, c)) { cross[r * n + c] = ALL; continue; }
          let up = '', a = r - 1; while (has(a, c)) { up = at(a, c).toLowerCase() + up; a--; }
          let down = '', b = r + 1; while (has(b, c)) { down += at(b, c).toLowerCase(); b++; }
          const node = walk(T, T.ROOT, up);
          let mask = 0;
          if (node) {
            for (let ch = T.first[node]; ch; ch = T.next[ch]) {
              const e = walk(T, ch, down);
              if (e && T.end[e]) mask |= 1 << T.ch[ch];
            }
          }
          cross[r * n + c] = mask;
        }
      }
      const isAnchor = (r, c) => at(r, c) === '.' && (empty ? idx(r, c) === mid : has(r - 1, c) || has(r + 1, c) || has(r, c - 1) || has(r, c + 1));
      for (let r = 0; r < n; r++) {
        const placedCols = []; // [col, char]
        const record = () => {
          const placed = placedCols.map(([c, ch]) => ({ i: idx(r, c), ch }));
          const key = placed.map((p) => p.i + p.ch).sort().join(',');
          if (!found.has(key)) found.set(key, placed);
        };
        const extendRight = (node, c, anchor) => {
          if (found.size >= limit) return;
          if (c >= n || at(r, c) === '.') {
            if (T.end[node] && c > anchor && placedCols.length) record();
            if (c >= n) return;
            const mask = cross[r * n + c];
            for (let ch = T.first[node]; ch; ch = T.next[ch]) {
              const code = T.ch[ch];
              if (!(mask & (1 << code))) continue;
              if (counts[code]) { counts[code]--; placedCols.push([c, String.fromCharCode(65 + code)]); extendRight(ch, c + 1, anchor); placedCols.pop(); counts[code]++; }
              if (counts[26]) { counts[26]--; placedCols.push([c, String.fromCharCode(97 + code)]); extendRight(ch, c + 1, anchor); placedCols.pop(); counts[26]++; }
            }
          } else {
            const ch = child(T, node, at(r, c).toLowerCase().charCodeAt(0) - 97);
            if (ch) extendRight(ch, c + 1, anchor);
          }
        };
        const leftPart = (node, left, limitLeft, anchor) => {
          // left: tiles placed to the left of the anchor, in order; they go just before it.
          const base = placedCols.length;
          for (let k = 0; k < left.length; k++) placedCols.push([anchor - left.length + k, left[k]]);
          extendRight(node, anchor, anchor);
          placedCols.length = base;
          if (limitLeft <= 0) return;
          for (let ch = T.first[node]; ch; ch = T.next[ch]) {
            const code = T.ch[ch];
            if (counts[code]) { counts[code]--; leftPart(ch, left + String.fromCharCode(65 + code), limitLeft - 1, anchor); counts[code]++; }
            if (counts[26]) { counts[26]--; leftPart(ch, left + String.fromCharCode(97 + code), limitLeft - 1, anchor); counts[26]++; }
          }
        };
        for (let c = 0; c < n; c++) {
          if (!isAnchor(r, c)) continue;
          if (has(r, c - 1)) {
            let k = c - 1, pre = '';
            while (has(r, k)) { pre = at(r, k).toLowerCase() + pre; k--; }
            const node = walk(T, T.ROOT, pre);
            if (node) extendRight(node, c, c);
          } else {
            let lim = 0, k = c - 1;
            while (k >= 0 && at(r, k) === '.' && !isAnchor(r, k) && lim < RACK - 1) { lim++; k--; }
            leftPart(T.ROOT, '', lim, c);
          }
        }
      }
    }
    const out = [];
    for (const placed of found.values()) {
      const res = evaluate(s, placed, null);
      if (res.words.length) out.push({ placed, score: res.score, words: res.words.map((w) => w.w), bingo: res.bingo });
    }
    out.sort((a, b) => b.score - a.score || b.placed.length - a.placed.length);
    return out;
  }

  // ── the computer's turn: { kind: 'play', placed } / { kind: 'swap', letters } / { kind: 'pass' }
  // 'easy' plays shorter, smaller words (somewhere in the lower half of what it could score); 'smart' plays its best.
  function botMove(s, p, T, level = 'easy', rand = Math.random) {
    const rack = s.racks[p];
    const moves = findMoves(s, rack, T, { limit: level === 'easy' ? 8000 : 60000 });
    if (moves.length) {
      if (level === 'smart') {
        // keep a blank for later unless using it is worth it
        const best = moves[0], noBlank = moves.find((m) => !m.placed.some((x) => x.ch >= 'a'));
        const pick = noBlank && best.placed.some((x) => x.ch >= 'a') && best.score - noBlank.score < 12 ? noBlank : best;
        return { kind: 'play', placed: pick.placed };
      }
      const short = moves.filter((m) => m.words[0].length <= 5 && !m.placed.some((x) => x.ch >= 'a'));
      const pool = short.length ? short : moves;
      const lo = Math.floor(pool.length * 0.1), hi = Math.max(lo + 1, Math.floor(pool.length * 0.55));
      return { kind: 'play', placed: pool[lo + Math.floor(rand() * (hi - lo))].placed };
    }
    if (s.bag.length >= RACK) {
      // swap the awkward tiles
      const keep = new Set(['E', 'A', 'I', 'S', 'R', 'T', 'N', '?']);
      let letters = [...rack].filter((c) => !keep.has(c)).join('');
      if (!letters) letters = rack;
      return { kind: 'swap', letters };
    }
    return { kind: 'pass' };
  }

  const api = { RACK, BINGO, VALUES, BONUS, LAYOUTS, WORD_LISTS, bonusMap, rng, shuffle, tileValue, rackValue, newGame, evaluate, takeFromRack, play, pass,
    swap, resign, nextTurn, gameStats, loadWords, buildTrie, walk, findMoves, botMove, isEmptyBoard, COMMON_FILE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WordGarden = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
