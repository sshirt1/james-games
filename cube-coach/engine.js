// 🧩 Cube Coach: the rules and the solving (no page code, so it can be tested in Node: test/engine.test.js).
//
// The idea: nobody has to type in all 54 squares. The coach asks about ONE piece at a time ("where is the white and
// green piece?", one tap), works out the turns that bring it home, and follows along, so it never has to ask again.
//
// The cube is 54 squares. Each has a place: which little cube it's on (x, y, z = -1, 0 or 1; x right, y up, z toward
// you) and which way it faces (n). `col[i]` is the color at place i: one of the six sides 'U','F','R','B','L','D'
// (named for where that color's middle was at the start: U = white on top, F = green in front), or null = not known.
// Whole-cube spins (y, z2) move the middles too, so `col` always shows the cube just as the player holds it.

export const FACES = ['U', 'F', 'R', 'B', 'L', 'D'];
const NORMAL = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };

export const PLACES = [];
for (const f of FACES) {
  const n = NORMAL[f];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const p = n[0] ? [n[0], a, b] : n[1] ? [a, n[1], b] : [a, b, n[2]];
    PLACES.push({ f, p, n, kind: ['center', 'edge', 'corner'][Math.abs(a) + Math.abs(b)] });
  }
}
const keyOf = (p, n) => p.join() + '|' + n.join();
const INDEX = new Map(PLACES.map((q, i) => [keyOf(q.p, q.n), i]));
// The square at little cube (x, y, z) facing side f.
export const at = (x, y, z, f) => INDEX.get(keyOf([x, y, z], NORMAL[f]));
export const CENTER = Object.fromEntries(FACES.map((f) => [f, at(...NORMAL[f], f)]));
// The other squares on the same little cube.
export const MATES = PLACES.map((q, i) => PLACES.map((r, j) => j).filter((j) => j !== i && PLACES[j].p.join() === q.p.join()));

// ---- turns ----
// quarter = one clockwise quarter turn, looking straight at that side
export function rotate(v, axis, quarters) {
  let [x, y, z] = v;
  for (let k = ((quarters % 4) + 4) % 4; k > 0; k--) {
    if (axis === 0) [y, z] = [-z, y]; else if (axis === 1) [z, x] = [-x, z]; else [x, y] = [-y, x];
  }
  return [x, y, z].map((q) => q + 0);
}
// axis, which layer (null = the whole cube), and counter-clockwise quarters about + axis for one turn
const TURN = { U: [1, 1, -1], D: [1, -1, 1], R: [0, 1, -1], L: [0, -1, 1], F: [2, 1, -1], B: [2, -1, 1], x: [0, null, -1], y: [1, null, -1], z: [2, null, -1] };
export function parse(m) {
  const [axis, layer, dir] = TURN[m[0]], times = m[1] === '2' ? 2 : 1, sign = m[1] === "'" ? -1 : 1;
  return { axis, layer, quarters: dir * sign * times, times, whole: layer === null };
}
const permCache = new Map();
// to[i] = where the square at place i goes
export function permOf(m) {
  if (!permCache.has(m)) {
    const t = parse(m);
    permCache.set(m, PLACES.map((q, i) => (t.whole || q.p[t.axis] === t.layer ? INDEX.get(keyOf(rotate(q.p, t.axis, t.quarters), rotate(q.n, t.axis, t.quarters))) : i)));
  }
  return permCache.get(m);
}
export function turn(col, m) { const to = permOf(m), out = new Array(54); for (let i = 0; i < 54; i++) out[to[i]] = col[i]; return out; }
export const turnAll = (col, moves) => moves.reduce(turn, col);
export const seq = (s) => s.split(' ').filter(Boolean);
export const inverse = (moves) => moves.slice().reverse().map((m) => (m[1] === '2' ? m : m[1] === "'" ? m[0] : m + "'"));
export const SOLVED = PLACES.map((q) => q.f);
const seqPerm = (moves) => { let r = PLACES.map((_, i) => i); for (const m of moves) { const to = permOf(m); r = r.map((i) => to[i]); } return r; };

// Tidy a list: join turns of the same side (U U → U2), drop ones that cancel.
export function tidy(moves) {
  const out = [];
  for (const m of moves) {
    const q = (x) => (x[1] === '2' ? 2 : x[1] === "'" ? 3 : 1), last = out[out.length - 1];
    if (last && last[0] === m[0]) { out.pop(); const n = (q(last) + q(m)) % 4; if (n) out.push(m[0] + ['', '', '2', "'"][n]); } else out.push(m);
  }
  return out;
}

// ---- where things are ----
// Which color's middle is on side f now
export const middle = (col, f) => col[CENTER[f]];
// Place of the square that color c of the piece with colors `cs` must be on when it's home (cs includes c)
export function homeOf(col, cs, c) {
  const sideOf = {}; for (const f of FACES) sideOf[col[CENTER[f]]] = f;
  const p = [0, 0, 0]; for (const x of cs) { const n = NORMAL[sideOf[x]]; for (let k = 0; k < 3; k++) p[k] += n[k]; }
  return INDEX.get(keyOf(p, NORMAL[sideOf[c]]));
}
// Is the piece with these colors home, for sure?
export function isHome(col, cs) { return cs.every((c) => col[homeOf(col, cs, c)] === c); }
// Turning around a piece, its other colors sit in a fixed order: put the whole piece on the cube from one square.
// (An edge has one other square. A corner's other two follow the solved cube's order.)
export function placePiece(col, cs, c, place) {
  const out = col.slice(); out[place] = c;
  if (cs.length === 2) { out[MATES[place][0]] = cs.find((x) => x !== c); return out; }
  const h = homeOf(col, cs, c), clock = (i) => MATES[i].slice().sort((a, b) => triple(PLACES[i].n, PLACES[a].n, PLACES[b].n));
  const from = clock(h), to = clock(place);
  from.forEach((x, k) => { out[to[k]] = col[CENTER[PLACES[x].f]]; });
  return out;
}
const triple = (a, b, c) => -(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]));

// ---- finding the turns ----
// Shortest way (by cost) from `start` (places of a few squares) until `done(places)`.
// gens: [{ moves, cost, ok?(places) }]
function search(start, gens, done, limit = 400000) {
  const enc = (a) => String.fromCharCode(...a);
  const best = new Map([[enc(start), { cost: 0, prev: null, gen: null, at: start }]]), buckets = [[enc(start)]];
  for (const g of gens) { g.to ||= seqPerm(g.moves); }
  for (let c = 0; c < buckets.length; c++) {
    for (let k = 0; k < (buckets[c]?.length || 0); k++) {
      const key = buckets[c][k], e = best.get(key);
      if (e.cost !== c || e.shut) continue;
      e.shut = true;
      if (done(e.at)) { const out = []; for (let x = e; x.gen; x = best.get(x.prev)) out.unshift(...x.gen.moves); return tidy(out); }
      if (best.size > limit) return null;
      for (const g of gens) {
        if (g.ok && !g.ok(e.at)) continue;
        const nx = e.at.map((i) => g.to[i]), nk = enc(nx), cost = c + g.cost, old = best.get(nk);
        if (old && old.cost <= cost) continue;
        best.set(nk, { cost, prev: key, gen: g, at: nx }); (buckets[cost] ||= []).push(nk);
      }
    }
  }
  return null;
}
const gen = (s, cost) => { const moves = seq(s); return { moves, cost: cost ?? moves.reduce((n, m) => n + (m[1] === '2' ? 3 : 2), 0) }; };
const SPINS = [gen('y', 2), gen("y'", 2), gen('y2', 3)];
const TOP = [gen('U'), gen("U'"), gen('U2')], BOTTOM = [gen('D'), gen("D'"), gen('D2')];
// No turns of the back side anywhere: it's the one side you can't see.
const CROSS = ['U', 'D', 'F', 'R', 'L'].flatMap((f) => [gen(f), gen(f + "'"), gen(f + '2')]);
// White corners, white on top: bring one down, slide it under, bring it back up. `slot` = the top corner it changes.
const CORNER = [];
for (const [a, b, slot] of [["R'", 'R', [1, 1, 1]], ['F', "F'", [1, 1, 1]], ['L', "L'", [-1, 1, 1]], ["F'", 'F', [-1, 1, 1]]]) {
  for (const d of ['D', "D'", 'D2']) CORNER.push({ ...gen(`${a} ${d} ${b}`), slot });
}
// Middle row, white on the bottom: the two famous tricks. `slot` = the middle-row corner post it changes.
export const TRICK = {
  right: "U R U' R' U' F' U F", left: "U' L' U L U F U' F'",
  cross: "F R U R' U' F'", crossL: "F U R U' R' F'",
  sune: "R U R' U R U2 R'", suneBack: "R U2 R' U' R U' R'", lsune: "L' U' L U' L' U2 L", lsuneBack: "L' U2 L U L' U L",
  swap: "U R U' L' U R' U' L", lswap: "U' L' U R U' L U R'",
};
const MIDDLE = [{ ...gen(TRICK.right), slot: [1, 0, 1] }, { ...gen(TRICK.left), slot: [-1, 0, 1] }];
const LAST = ['sune', 'suneBack', 'lsune', 'lsuneBack', 'swap', 'lswap'].map((k) => gen(TRICK[k]));

// ---- the seven steps ----
export const STAGES = [
  null,
  { id: 1, pic: '➕', name: 'White plus', kind: 'edge' },
  { id: 2, pic: '⬜', name: 'White side', kind: 'corner' },
  { id: 3, pic: '🥪', name: 'Middle row', kind: 'edge' },
  { id: 4, pic: '✖️', name: 'Yellow plus' },
  { id: 5, pic: '🧭', name: 'Match the sides' },
  { id: 6, pic: '🏁', name: 'Last corners' },
];
export const LAST_STAGE = 6;
const SIDE4 = [['F', 'R'], ['R', 'B'], ['B', 'L'], ['L', 'F']];
// Pieces brought home in each step (by color)
export const PIECES = {
  1: ['F', 'R', 'B', 'L'].map((s) => ['U', s]),
  2: SIDE4.map(([a, b]) => ['U', a, b]),
  3: SIDE4.map(([a, b]) => [a, b]),
};
// The cube as far as we know it at the start of a step, held with side color `front` in front.
export function known(stage, front = 'F') {
  let held = SOLVED.slice();
  if (stage >= 4) held = turn(held, 'z2');   // step 3 starts by flipping it over
  for (let k = 0; k < 4 && middle(held, 'F') !== front; k++) held = turn(held, 'y');
  const out = held.map((c, i) => (PLACES[i].kind === 'center' ? c : null));
  const fill = (cs) => { for (const c of cs) out[homeOf(out, cs, c)] = c; };
  for (let s = 1; s < Math.min(stage, 4); s++) PIECES[s].forEach(fill);
  if (stage === 5) for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) out[at(x, 1, z, 'U')] = 'D';
  if (stage >= 6) for (const s of ['F', 'R', 'B', 'L']) fill(['D', s]);
  if (stage > 6) return held;
  return out;
}

// Places the searched-for square could be: right kind of piece, both/all squares still unknown.
export function spotsFor(col, stage) {
  const kind = STAGES[stage].kind;
  return PLACES.map((q, i) => i).filter((i) => PLACES[i].kind === kind && col[i] === null && MATES[i].every((j) => col[j] === null));
}
// Which piece to do next: the empty home nearest the front right (or in front, for the plus).
export function nextPiece(col, stage) {
  const slots = stage === 1 ? [[0, 1, 1], [1, 1, 0], [-1, 1, 0], [0, 1, -1]]
    : (stage === 2 ? 1 : 0) === 1 ? [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]] : [[1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1]];
  for (const p of slots) {
    const cs = PIECES[stage].find((c) => PLACES[homeOf(col, c, c[0])].p.join() === p.join());
    if (cs && !isHome(col, cs)) return cs;
  }
  return null;
}
// The square to ask for: white if the piece has it, otherwise its first color.
export const askColor = (cs) => cs[0];

// Turns that bring piece cs home (it's already on `col`), keeping every finished piece of this step finished.
export function solvePiece(col, stage, cs) {
  const c = askColor(cs), find = (x) => { const o = PLACES.findIndex((q, i) => col[i] === x[0] && MATES[i].length === x.length - 1 && MATES[i].every((j) => x.includes(col[j]))); return o; };
  const start = find(cs);
  if (stage === 1) {
    // follow the finished plus pieces too: they may move, as long as they come back
    const mine = [cs, ...PIECES[1].filter((x) => x !== cs && isHome(col, x))];
    // first bring this piece's side to the front, where it's easy to see
    const pre = spinTo(col, cs[1]), col2 = turnAll(col, pre), to = seqPerm(pre);
    const places = mine.map((x) => to[find(x)]), goal = mine.map((x) => homeOf(col2, x, x[0]));
    return tidy([...pre, ...search(places, CROSS, (a) => a.every((v, k) => v === goal[k]))]);
  }
  // Here spins are allowed, so follow the piece and the middle of its sides (a middle tells how the cube is held).
  const front = PLACES.findIndex((q, i) => q.kind === 'center' && col[i] === (stage === 2 ? cs[1] : cs[0]));
  const doneSlots = PIECES[stage].filter((x) => x !== cs && isHome(col, x)).map((x) => PLACES[homeOf(col, x, x[0])].p);
  const turnsFrom = (now) => { for (let k = 0, f = front; k < 4; k++) { if (f === now) return k; f = permOf('y')[f]; } return 0; };
  const free = (slot) => (a) => { const k = turnsFrom(a[1]); return !doneSlots.some((p) => rotate(p, 1, -k).join() === slot.join()); };
  const gens = [...(stage === 2 ? BOTTOM : TOP), ...SPINS, ...(stage === 2 ? CORNER : MIDDLE).map((g) => ({ ...g, ok: free(g.slot) }))];
  const homes = [0, 1, 2, 3].map((k) => homeOf(turnAll(col, Array(k).fill('y')), cs, c));
  return search([start, front], gens, (a) => a[0] === homes[turnsFrom(a[1])]);
}
// Spins that put color s in front
export function spinTo(col, s) {
  for (const m of [[], ['y'], ["y'"], ['y2']]) if (middle(turnAll(col, m), 'F') === s) return m;
  return [];
}

// ---- step 4: the yellow plus ----
// Shapes of the yellow squares on top (edges only), as held: 'dot', 'corner' (back and left), 'line' (left and right), 'plus'
export const SHAPES = {
  dot: { on: [], moves: tidy([...seq(TRICK.cross), 'U2', ...seq(TRICK.crossL)]) },
  corner: { on: [[0, -1], [-1, 0]], moves: seq(TRICK.crossL) },
  line: { on: [[-1, 0], [1, 0]], moves: seq(TRICK.cross) },
  plus: { on: [[0, 1], [1, 0], [0, -1], [-1, 0]], moves: [] },
};
export function shapeCols(col, shape) {
  const out = col.slice();
  for (const [x, z] of SHAPES.plus.on) { const on = SHAPES[shape].on.some(([a, b]) => a === x && b === z); out[at(x, 1, z, 'U')] = on ? 'D' : null; }
  return out;
}

// ---- steps 5 and 6: "what color is this square?" ----
// Every way the top edges (step 5) or top corners (step 6) could be, as full `col` lists that fit what's known.
const perms = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
const EVEN = perms([0, 1, 2, 3]).filter((p) => { let n = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) n++; return n % 2 === 0; });
export function ways(col, stage) {
  const out = [], fits = (c) => col.every((x, i) => x === null || x === c[i]);
  if (stage === 5) {
    const spots = ['F', 'R', 'B', 'L'].map((f) => { const n = NORMAL[f]; return [at(n[0], 1, n[2], 'U'), at(n[0], 1, n[2], f)]; });
    for (const p of perms(['F', 'R', 'B', 'L'])) { const c = col.slice(); p.forEach((s, k) => { c[spots[k][0]] = 'D'; c[spots[k][1]] = s; }); if (fits(c)) out.push(c); }
    return out;
  }
  const homes = SIDE4.map(([a, b]) => ['D', a, b]);
  const slot = homes.map((cs) => homeOf(col, cs, 'D'));
  for (const p of EVEN) for (let t = 0; t < 27; t++) {
    const tw = [t % 3, Math.floor(t / 3) % 3, Math.floor(t / 9)]; tw.push((9 - tw[0] - tw[1] - tw[2]) % 3);
    let c = col;
    for (let k = 0; k < 4; k++) {
      // slot k holds piece p[k]; twist: its yellow is on the top square, or the next one round
      const top = slot[k], round = [top, ...MATES[top].slice().sort((a, b) => triple(PLACES[top].n, PLACES[a].n, PLACES[b].n))];
      c = placePiece(c, homes[p[k]], 'D', round[tw[k]]);
    }
    if (fits(c)) out.push(c);
  }
  return out;
}
// The squares asked about are always the same ones, right in front; the player spins the cube between questions.
const ASK = { 5: [at(0, 1, 1, 'F')], 6: [at(1, 1, 1, 'F'), at(1, 1, 1, 'R')] };
// What to do next in steps 5 and 6: { place, options } to ask, { spin: 'y' } to spin first, or { col } when all is known.
export function nextAsk(col, stage) {
  const all = ways(col, stage);
  if (!all.length) return { stuck: true };
  if (all.length === 1) return { col: all[0] };
  for (const place of ASK[stage]) {
    if (col[place] !== null) continue;
    const options = [...new Set(all.map((c) => c[place]))];
    if (options.length > 1) return { place, options };
  }
  return { spin: 'y' };
}
// The turns that finish step 5 (top edges match) or 6 (the whole cube)
export function solveTop(col, stage) {
  const pieces = stage === 5 ? ['F', 'R', 'B', 'L'].map((s) => ['D', s]) : [...['F', 'R', 'B', 'L'].map((s) => ['D', s]), ...SIDE4.map(([a, b]) => ['D', a, b])];
  const find = (cs) => PLACES.findIndex((q, i) => col[i] === 'D' && MATES[i].length === cs.length - 1 && MATES[i].every((j) => cs.includes(col[j])));
  const front = CENTER.F, starts = [...pieces.map(find), front];
  const goals = [0, 1, 2, 3].map((k) => { const h = turnAll(col, Array(k).fill('y')); return pieces.map((cs) => homeOf(h, cs, 'D')); });
  const kOf = (m) => { let f = front; for (let k = 0; k < 4; k++) { if (f === m) return k; f = permOf('y')[f]; } return 0; };
  return search(starts, [...TOP, ...SPINS, ...LAST], (a) => { const g = goals[kOf(a[a.length - 1])]; return g.every((v, i) => v === a[i]); });
}

// ---- mixing (for practice and tests) ----
export function scramble(rnd = Math.random, n = 25) {
  const out = []; while (out.length < n) { const f = 'UDFBRL'[Math.floor(rnd() * 6)]; if (out.length && out[out.length - 1][0] === f) continue; out.push(f + ['', "'", '2'][Math.floor(rnd() * 3)]); }
  return out;
}
