// 🍬 Treat Tray: the rules (no page code; test/engine.test.js).
// Nine treats, one of each shape and color, go in a 3×3 tray. A treat is a number: shape * 3 + color.
// A clue is a piece of the tray seen through a paper cut-out: { w, h, c: [[x, y, shape or -1, color or -1], …] }.
// (-1 = "not told"). A cut-out can sit anywhere it fits in the tray, never turned. If `w` and `h` are 3 it can only sit one way.
export const SHAPES = ['cookie', 'heart', 'star'], COLORS = ['pink', 'mint', 'lemon'];
export const shapeOf = (t) => Math.floor(t / 3), colorOf = (t) => t % 3;

// Every spot a clue could sit, as lists of [cell, set of treats that fit there (bits)]
export function sits(clue) {
  const out = [];
  for (let oy = 0; oy + clue.h <= 3; oy++) for (let ox = 0; ox + clue.w <= 3; ox++) {
    out.push(clue.c.map(([x, y, s, k]) => { let m = 0; for (let t = 0; t < 9; t++) if ((s < 0 || shapeOf(t) === s) && (k < 0 || colorOf(t) === k)) m |= 1 << t; return [(y + oy) * 3 + x + ox, m]; }));
  }
  return out;
}
// Does a tray (list of 9, null = empty) match the clue? Returns where it sits (first cell number) or -1.
export function matches(tray, clue) {
  const i = sits(clue).findIndex((s) => s.every(([c, m]) => tray[c] != null && (m >> tray[c]) & 1));
  if (i < 0) return -1; const across = 4 - clue.w; return Math.floor(i / across) * 3 + (i % across);
}
export const solved = (tray, clues) => tray.every((t) => t != null) && clues.every((c) => matches(tray, c) >= 0);

// All trays that fit the clues (stops at `max`). Clues are placed first, the tightest first, then empty cells are filled.
export function solve(clues, max = 2) {
  const lists = clues.map(sits).sort((a, b) => a.length - b.length || b[0].length - a[0].length), found = new Set(), FULL = 511;
  const fill = (cells) => {
    if (found.size >= max) return;
    // a cell with one choice uses that treat up
    let best = -1, n = 10; const done = [];
    for (let i = 0; i < 9; i++) { let c = 0; for (let m = cells[i]; m; m &= m - 1) c++; if (!c) return; if (c === 1) done.push(i); else if (c < n) { n = c; best = i; } }
    let used = 0; for (const i of done) { if (used & cells[i]) return; used |= cells[i]; }
    let changed = false; const next = cells.map((m) => { let c = m & (m - 1) ? m & ~used : m; if (c !== m) changed = true; return c; });
    if (changed) return void fill(next);
    if (best < 0) { found.add(cells.map((m) => Math.log2(m)).join('')); return; }
    for (let m = cells[best]; m; m &= m - 1) { const c = cells.slice(); c[best] = m & -m; fill(c); }
  };
  const place = (k, cells) => {
    if (found.size >= max) return;
    if (k === lists.length) return void fill(cells);
    for (const s of lists[k]) { const c = cells.slice(); let ok = true; for (const [i, m] of s) if (!(c[i] &= m)) { ok = false; break; } if (ok) place(k + 1, c); }
  };
  place(0, Array(9).fill(FULL)); return [...found].map((s) => [...s].map(Number));
}

// ---- making puzzles (used by make-levels.mjs; the finished ones are in levels.js) ----
// band 1: mostly whole-tray clues with full pictures … band 5: small cut-outs with only a shape or only a color
export const BANDS = [
  { name: 'First bites', icon: '🍪', whole: 1, full: 0.8, size: [2, 4], max: 4 },
  { name: 'Sweet start', icon: '🍬', whole: 0.35, full: 0.65, size: [3, 5], max: 5 },
  { name: 'Baker', icon: '🧁', whole: 0.1, full: 0.45, size: [3, 5], max: 6 },
  { name: 'Pastry chef', icon: '🎂', whole: 0, full: 0.28, size: [3, 5], max: 7 },
  { name: 'Master', icon: '👑', whole: 0, full: 0.08, size: [3, 5], max: 7 },
];
export function makePuzzle(band, rnd) {
  const B = BANDS[band], pick = (a) => a[Math.floor(rnd() * a.length)];
  const answer = [0, 1, 2, 3, 4, 5, 6, 7, 8]; for (let i = 8; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [answer[i], answer[j]] = [answer[j], answer[i]]; }
  const cut = () => {
    const whole = rnd() < B.whole, n = B.size[0] + Math.floor(rnd() * (B.size[1] - B.size[0] + 1)); let cells = [pick([0, 1, 2, 3, 4, 5, 6, 7, 8])];
    while (cells.length < n) { const c = pick(cells), [dx, dy] = pick([[1, 0], [-1, 0], [0, 1], [0, -1], ...(rnd() < 0.3 ? [[1, 1], [-1, 1]] : [])]), x = (c % 3) + dx, y = Math.floor(c / 3) + dy; if (x < 0 || x > 2 || y < 0 || y > 2 || cells.includes(y * 3 + x)) continue; cells.push(y * 3 + x); }
    const xs = cells.map((c) => c % 3), ys = cells.map((c) => Math.floor(c / 3)), ox = whole ? 0 : Math.min(...xs), oy = whole ? 0 : Math.min(...ys);
    const w = whole ? 3 : Math.max(...xs) - ox + 1, h = whole ? 3 : Math.max(...ys) - oy + 1;
    return { w, h, c: cells.sort((a, b) => a - b).map((c) => { const t = answer[c], r = rnd(); return [(c % 3) - ox, Math.floor(c / 3) - oy, r < B.full || r > (1 + B.full) / 2 ? shapeOf(t) : -1, r <= (1 + B.full) / 2 ? colorOf(t) : -1]; }) };
  };
  let clues = [], n = 99; for (let k = 0; k < 60 && n !== 1; k++) { const c = cut(), m = solve([...clues, c], 60).length; if (m < n || (n >= 60 && clues.length < 4)) { clues.push(c); n = m; } if (clues.length > B.max + 3) return null; }
  if (n !== 1) return null;
  // drop clues, then single squares, that aren't needed
  for (let i = clues.length - 1; i >= 0; i--) { const t = clues.filter((_, j) => j !== i); if (solve(t).length === 1) clues = t; }
  if (band > 0) for (let i = 0; i < clues.length; i++) for (let j = clues[i].c.length - 1; j >= 0; j--) {
    if (clues[i].c.length < 3) break; const q = trim({ ...clues[i], c: clues[i].c.filter((_, x) => x !== j) }), t = clues.map((c, x) => (x === i ? q : c)); if (rnd() < 0.6 && solve(t).length === 1) clues = t;
  }
  if (clues.length < 2 || clues.length > B.max) return null;
  return { clues, answer, work: effort(clues) };
}
function trim(c) { if (c.w === 3 && c.h === 3) return c; const ox = Math.min(...c.c.map((q) => q[0])), oy = Math.min(...c.c.map((q) => q[1])); return { w: Math.max(...c.c.map((q) => q[0])) - ox + 1, h: Math.max(...c.c.map((q) => q[1])) - oy + 1, c: c.c.map(([x, y, s, k]) => [x - ox, y - oy, s, k]) }; }
// How hard for a person: how many ways the cut-outs could be laid out before they start to clash, plus how little they tell.
export function effort(clues) {
  const ways = clues.reduce((n, c) => n + Math.log2(sits(c).length), 0), told = clues.reduce((n, c) => n + c.c.reduce((a, [, , s, k]) => a + (s >= 0 && k >= 0 ? 2 : 1), 0), 0);
  return Math.round((ways * 6 + Math.max(0, 22 - told) * 1.2 + clues.length * 2) * 10) / 10;
}
