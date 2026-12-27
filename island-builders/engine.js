// Island Builders rules engine: an island of hex tiles, roads, houses and castles.
// Pure functions on a plain JSON state, so the game can be saved, tested in Node,
// and played by computer players. Works as a browser script (window.IB) or a Node module.
(function (root) {
'use strict';

const RES = ['wood', 'brick', 'wheat', 'wool', 'stone'];
const RES_EMOJI = { wood: '🌲', brick: '🧱', wheat: '🌾', wool: '🐑', stone: '🪨' };
const RES_NAME = { wood: 'Wood', brick: 'Brick', wheat: 'Wheat', wool: 'Wool', stone: 'Stone' };
const LAND = { wood: 'Forest', brick: 'Clay hills', wheat: 'Farm', wool: 'Meadow', stone: 'Mountain', desert: 'Desert' };
const COST = {
  road: { wood: 1, brick: 1 },
  house: { wood: 1, brick: 1, wheat: 1, wool: 1 },
  castle: { wheat: 2, stone: 3 },
  card: { wheat: 1, wool: 1, stone: 1 },
};
// Surprise cards: rangers chase the raccoon, the rest are little bonuses.
const CARDS = {
  ranger: { emoji: '🛡️', name: 'Ranger', text: 'Move the raccoon and take a card from someone there.' },
  roads: { emoji: '🛤️', name: 'Road Crew', text: 'Build 2 roads for free.' },
  plenty: { emoji: '🎁', name: 'Gift Box', text: 'Take any 2 cards from the bank.' },
  grab: { emoji: '🧲', name: 'Magnet', text: 'Pick a card type. Everyone gives you all of theirs!' },
  star: { emoji: '⭐', name: 'Gold Star', text: 'Worth 1 point. Keep it secret!' },
};
const CARD_COUNTS = { ranger: 14, roads: 2, plenty: 2, grab: 2, star: 5 };
// 🌈 Little Builders: the easier game for younger kids (s.kids). One die, four kinds of card, a small island,
// no castles, no secrets, and nobody ever loses a card. The starting houses are already placed, and the first to
// 7 houses wins. A 6 moves the raccoon: it blocks a tile, and whoever rolled gets 2 cards from the bank.
// Surprises open right away. Any 2 matching cards swap for 1 at the bank.
const KID_RES = RES.filter((r) => r !== 'stone');
const KID_COST = { road: COST.road, house: COST.house, castle: COST.castle, card: { wheat: 1, wool: 1 } };
const KID_CARDS = { roads: 5, plenty: 8 };
const KID_ART = [' x x x x', 'x x x x x', ' x x x x'], KID_ART4 = ['  x x x', ' x x x x', 'x x x x x', ' x x x x']; // more room for 4 players
const KID_TARGETS = [7, 5], KID_RACCOON = 6;
const costOf = (s) => (s && s.kids ? KID_COST : COST);
const resOf = (s) => (s && s.kids ? KID_RES : RES);
const diceSum = (s) => s.dice.reduce((t, d) => t + d, 0);
const PIECES = { road: 15, house: 5, castle: 4 };
const COLORS = ['#e03131', '#1c7ed6', '#f08c00', '#9c36b5'];

// ── random numbers kept in the state, so saved games carry on the same way ──
function rand(s) {
  let t = (s.rng = (s.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ── board shapes. A game keeps its island as a list of hexes, s.cells = [[q, r], ...] (pointy-top, axial).
// Old saves have no cells: they get the classic island, in the same order as before.
const ART = {
  classic: ['  x x x', ' x x x x', 'x x x x x', ' x x x x', '  x x x'],
  lagoon: ['  x x x', ' x x x x', 'x x ~ x x', ' x x x x', '  x x x'],
  big: ['   x x x', '  x x x x', ' x x x x x', 'x x x x x x', ' x x x x x', '  x x x x', '   x x x'],
  twin: [' x x     x x', 'x x x   x x x', ' x x x   x x x', 'x x x   x x x', ' x x     x x'],
  long: ['x x x x x x x', ' x x x x x x x', 'x x x x x x x'],
  many: [' x x x     x x', 'x x x x   x x x', '', '   x x   x x x x', '  x x x   x x x'],
};
const MAPS = {
  classic: { emoji: '🏝️', name: 'Classic', text: 'One round island.' },
  lagoon: { emoji: '🌊', name: 'Lagoon', text: 'A lake in the middle.' },
  big: { emoji: '🗻', name: 'Big', text: 'A huge island with lots of room.' },
  long: { emoji: '🐊', name: 'Long', text: 'A long, thin island.' },
  twin: { emoji: '👯', name: 'Twins', text: 'Two islands. Roads can’t cross the sea!' },
  many: { emoji: '🐚', name: 'Many', text: 'Lots of little islands.' },
  random: { emoji: '🎲', name: 'Random', text: 'A brand-new shape every game.' },
  shuffle: { emoji: '🔀', name: 'Shuffle', text: 'Any of these, picked by surprise.' },
};
const MAP_KEYS = Object.keys(MAPS);
function classicCells() {
  const c = [];
  for (let q = -2; q <= 2; q++) for (let r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) c.push([q, r]);
  return c;
}
function artCells(rows) {
  const c = [];
  rows.forEach((row, r) => { for (let k = 0; k < row.length; k++) if (row[k] === 'x') c.push([(k - r) / 2, r]); });
  return c;
}
const NB = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
// grow a blob of land from the middle, then maybe dig a lake or cut it in two
function randomCells(s) {
  const size = 18 + Math.floor(rand(s) * 7), land = new Map([['0,0', [0, 0]]]);
  const k = (q, r) => q + ',' + r;
  const around = (q, r) => NB.filter(([a, b]) => land.has(k(q + a, r + b))).length;
  while (land.size < size) {
    const front = new Map();
    for (const [q, r] of land.values()) for (const [a, b] of NB) if (!land.has(k(q + a, r + b))) front.set(k(q + a, r + b), [q + a, r + b]);
    const opts = [...front.values()], w = opts.map(([q, r]) => around(q, r) ** 2.2), tot = w.reduce((t, x) => t + x, 0);
    let x = rand(s) * tot, i = 0;
    while (x > w[i] && i < opts.length - 1) x -= w[i++];
    land.set(k(...opts[i]), opts[i]);
  }
  if (rand(s) < 0.45) {
    const inner = [...land.values()].filter(([q, r]) => around(q, r) === 6 && (q || r));
    if (inner.length) land.delete(k(...inner[Math.floor(rand(s) * inner.length)]));
  }
  return [...land.values()];
}
const GEOS = new Map();
function geo(s) {
  const cells = (s && s.cells) || null, key = cells ? cells.map((c) => c.join(',')).join(';') : 'classic';
  if (GEOS.has(key)) return GEOS.get(key);
  const list = cells || classicCells();
  const S3 = Math.sqrt(3), pos = list.map(([q, r]) => [S3 * (q + r / 2), 1.5 * r]);
  const xs = pos.map((p) => p[0]), ys = pos.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const hexes = [], verts = [], edges = [], vkey = new Map(), ekey = new Map();
  list.forEach(([q, r], n) => {
    const x = pos[n][0] - cx, y = pos[n][1] - cy;
    const h = { q, r, x, y, v: [], e: [], nb: [] };
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      const vx = x + Math.cos(a), vy = y + Math.sin(a);
      const k = Math.round(vx * 100) + ',' + Math.round(vy * 100);
      let id = vkey.get(k);
      if (id == null) { id = verts.length; vkey.set(k, id); verts.push({ x: vx, y: vy, hexes: [], adj: [], edges: [] }); }
      h.v.push(id); verts[id].hexes.push(hexes.length);
    }
    for (let i = 0; i < 6; i++) {
      const a = h.v[i], b = h.v[(i + 1) % 6], k = Math.min(a, b) + '-' + Math.max(a, b);
      let id = ekey.get(k);
      if (id == null) {
        id = edges.length; ekey.set(k, id); edges.push({ a, b, hexes: [] });
        verts[a].adj.push(b); verts[b].adj.push(a); verts[a].edges.push(id); verts[b].edges.push(id);
      }
      h.e.push(id); edges[id].hexes.push(hexes.length);
    }
    hexes.push(h);
  });
  for (const e of edges) if (e.hexes.length === 2) { hexes[e.hexes[0]].nb.push(e.hexes[1]); hexes[e.hexes[1]].nb.push(e.hexes[0]); }
  // coast edges in order around the middle, for placing harbors
  // (not round a lake: a sea hex with land all around it)
  const at = new Set(hexes.map((h) => Math.round(h.x * 10) + ',' + Math.round(h.y * 10)));
  const isLand = (x, y) => at.has(Math.round(x * 10) + ',' + Math.round(y * 10));
  const lake = (i) => {
    const e = edges[i], h = hexes[e.hexes[0]], wx = verts[e.a].x + verts[e.b].x - h.x, wy = verts[e.a].y + verts[e.b].y - h.y;
    return [0, 1, 2, 3, 4, 5].every((k) => isLand(wx + S3 * Math.cos((Math.PI / 3) * k), wy + S3 * Math.sin((Math.PI / 3) * k)));
  };
  const coast = edges.map((e, i) => i).filter((i) => edges[i].hexes.length === 1 && !lake(i));
  const ang = (i) => { const e = edges[i]; return Math.atan2((verts[e.a].y + verts[e.b].y) / 2, (verts[e.a].x + verts[e.b].x) / 2); };
  coast.sort((a, b) => ang(a) - ang(b));
  const box = { x0: Math.min(...hexes.map((h) => h.x)) - 1, x1: Math.max(...hexes.map((h) => h.x)) + 1, y0: Math.min(...hexes.map((h) => h.y)) - 1, y1: Math.max(...hexes.map((h) => h.y)) + 1 };
  const G = { hexes, verts, edges, coast, box };
  if (GEOS.size > 30) GEOS.clear();
  GEOS.set(key, G);
  return G;
}
// the hexes of a fixed island (for pictures), or null for random ones
function mapCells(map) { return map === 'classic' ? classicCells() : ART[map] ? artCells(ART[map]) : null; }
// pick the island for a new game
function makeCells(s, map) {
  if (map === 'shuffle') map = MAP_KEYS.filter((m) => m !== 'shuffle')[Math.floor(rand(s) * (MAP_KEYS.length - 1))];
  s.map = map;
  if (map === 'random') return randomCells(s);
  if (map === 'classic') return classicCells();
  return artCells(ART[map]);
}
// how many of each land for n hexes (19 hexes = 4 forest, 3 clay, 4 farm, 4 meadow, 3 mountain, 1 desert)
function landKinds(n) {
  const deserts = n >= 26 ? 2 : 1, L = n - deserts, base = { wood: 4, brick: 3, wheat: 4, wool: 4, stone: 3 };
  const c = {}; let used = 0;
  for (const r of RES) { c[r] = Math.floor((L * base[r]) / 18); used += c[r]; }
  // the rest go to the biggest leftovers (clay and mountain first on a tie)
  const order = ['brick', 'stone', 'wheat', 'wood', 'wool'].sort((a, b) => ((L * base[b]) % 18) - ((L * base[a]) % 18));
  for (let i = 0; used < L; i++, used++) c[order[i % 5]]++;
  return [...RES.flatMap((r) => rep(r, c[r])), ...rep('desert', deserts)];
}
// number tokens for L land hexes
function numberPool(L) {
  const base = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const out = [];
  while (out.length + 18 <= L) out.push(...base);
  const extra = [5, 9, 4, 10, 6, 8, 3, 11, 2, 12, 5, 9, 4, 10, 6, 8, 3, 11];
  out.push(...extra.slice(0, L - out.length));
  return out;
}
// harbors spread out along the coast, about 3 for every 10 coast edges
function placeHarbors(s, G) {
  const want = Math.max(4, Math.min(Math.round((G.coast.length * 9) / 30), Math.round((G.hexes.length * 9) / 19)));
  const spots = [], near = new Set();
  const mark = (v) => { near.add(v); for (const w of G.verts[v].adj) near.add(w); };
  for (const gap of [true, false]) {
    for (const i of shuffle(s, G.coast.slice())) {
      if (spots.length >= want) break;
      const e = G.edges[i];
      if (spots.includes(i) || (gap ? near.has(e.a) || near.has(e.b) : spots.some((j) => [G.edges[j].a, G.edges[j].b].some((v) => v === e.a || v === e.b)))) continue;
      spots.push(i); mark(e.a); mark(e.b);
    }
  }
  const types = [];
  while (types.length < spots.length) types.push(...shuffle(s, ['any', 'any', 'any', 'any', ...RES]));
  spots.sort((a, b) => a - b).forEach((edge, i) => s.harbors.push({ edge, type: types[i] }));
}
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);
const pipsOf = (s, n) => (s.kids ? (n ? 3 : 0) : pips(n)); // with one die every number is as likely

// ── a new game ──
// opts: { players: [{ name, kind: 'human'|'bot', level: 'easy'|'smart', color? }], target, friendly, map, wild, kids, seed }
function newGame(opts) {
  const s = {
    v: 1, rng: (opts.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0),
    target: opts.target || 10, friendly: opts.friendly !== false,
    mapPick: MAPS[opts.map] ? opts.map : 'classic', map: 'classic', wild: !!opts.wild, cells: null,
    players: opts.players.map((p, i) => ({
      ...p, // extra fields from the screen (account id, online seat info) ride along
      name: p.name || 'Player ' + (i + 1), kind: p.kind || 'human', level: p.level || 'smart', color: p.color || COLORS[i],
      hand: zero(), cards: [], rangers: 0, left: { ...PIECES }, st: { bought: 0, trades: 0 },
    })),
    tiles: [], harbors: [], robber: 0, houses: {}, roads: {},
    bank: null,
    deck: [], phase: 'setupHouse', setup: { order: [], i: 0, last: null },
    turn: 0, round: 0, dice: null, rolled: false, playedCard: false, freeRoads: 0,
    discard: {}, after: null, longest: null, army: null, winner: null, log: [], gains: null,
  };
  if (opts.kids) return kidsIsland(s);
  s.cells = makeCells(s, s.mapPick);
  const G = geo(s), nh = G.hexes.length;
  s.bankSize = nh > 22 ? 24 : 19;
  s.bank = { wood: s.bankSize, brick: s.bankSize, wheat: s.bankSize, wool: s.bankSize, stone: s.bankSize };
  // lands and numbers; unless "wild", 6s and 8s never touch and deserts don't sit together
  const kinds = landKinds(nh), pool = numberPool(kinds.filter((k) => k !== 'desert').length);
  for (let tries = 0; tries < 400; tries++) {
    const ks = shuffle(s, kinds.slice());
    if (!s.wild && tries < 300 && G.hexes.some((h, i) => ks[i] === 'desert' && h.nb.some((j) => ks[j] === 'desert'))) continue;
    const land = ks.map((k, i) => i).filter((i) => ks[i] !== 'desert');
    const num = Array(nh).fill(0), hotN = pool.filter((x) => x === 6 || x === 8), rest = shuffle(s, pool.filter((x) => x !== 6 && x !== 8));
    let ok = true;
    if (s.wild) shuffle(s, pool.slice()).forEach((x, k) => (num[land[k]] = x));
    else {
      // red numbers first, each away from the others; then the rest
      const free = shuffle(s, land.slice()), taken = new Set();
      for (const x of shuffle(s, hotN)) {
        const i = free.find((j) => !taken.has(j) && !G.hexes[j].nb.some((m) => taken.has(m)));
        if (i == null) { ok = false; break; }
        taken.add(i); num[i] = x;
      }
      if (!ok) continue;
      land.filter((i) => !taken.has(i)).forEach((i, k) => (num[i] = rest[k]));
    }
    s.tiles = ks.map((res, i) => ({ res, num: num[i] }));
    break;
  }
  if (!s.tiles.length) { // never seen, but just in case: any order will do
    const nums = shuffle(s, pool.slice());
    s.tiles = kinds.map((res) => ({ res, num: res === 'desert' ? 0 : nums.pop() }));
  }
  s.robber = s.tiles.findIndex((t) => t.res === 'desert');
  placeHarbors(s, G);
  for (const [c, n] of Object.entries(CARD_COUNTS)) for (let i = 0; i < n; i++) s.deck.push(c);
  shuffle(s, s.deck);
  setupOrder(s);
  log(s, `${MAPS[s.map].emoji} New island: ${MAPS[s.map].name}! First to ${s.target} ⭐ wins.`);
  return s;
}
function setupOrder(s) {
  const n = s.players.length;
  for (let i = 0; i < n; i++) s.setup.order.push(i);
  for (let i = n - 1; i >= 0; i--) s.setup.order.push(i);
  s.turn = 0;
}
// the surprises are shuffled again when they run out, so there's always one to open
function kidsDeck(s) {
  for (const [c, k] of Object.entries(KID_CARDS)) s.deck.push(...rep(c, k));
  shuffle(s, s.deck);
}
// 🌈 the small island of Little Builders: 13 tiles (16 for 4 players) numbered 1 to 5, no desert or harbors
function kidsIsland(s) {
  s.kids = true; s.map = 'little';
  s.cells = artCells(s.players.length > 3 ? KID_ART4 : KID_ART); s.robber = -1; s.bankSize = 99;
  if (!KID_TARGETS.includes(s.target)) s.target = KID_TARGETS[0];
  s.bank = zero();
  for (const r of KID_RES) s.bank[r] = s.bankSize;
  const G = geo(s), n = G.hexes.length, fill = (list) => shuffle(s, Array.from({ length: n }, (_, i) => list[i % list.length]));
  // neighbors get different numbers (and different lands when that works out)
  let best = null;
  for (let k = 0; k < 300; k++) {
    const res = fill(KID_RES), num = fill([3, 1, 4, 2, 5]);
    let bad = 0;
    G.hexes.forEach((h, i) => h.nb.forEach((j) => { if (num[i] === num[j]) bad += 5; if (res[i] === res[j]) bad++; }));
    if (!best || bad < best.bad) best = { bad, tiles: res.map((x, i) => ({ res: x, num: num[i] })) };
  }
  s.tiles = best.tiles;
  kidsDeck(s);
  setupOrder(s);
  // everyone's first 2 houses and roads are already on the island, each on a good spot
  const levels = s.players.map((p) => p.level);
  s.players.forEach((p) => { p.level = 'smart'; p.left.house = 12; p.left.castle = 0; });
  while (s.phase !== 'roll') apply(s, botMove(s));
  s.players.forEach((p, i) => { p.level = levels[i]; });
  s.gains = null; s.log = [];
  log(s, `🌈 Little Builders! First to ${s.target} 🏠 wins.`);
  return s;
}
// the raccoon's present: 2 cards from the bank for whoever rolled the 6, of the kinds they have least of
function raccoonGift(s) {
  const pl = s.players[s.turn], g = zero();
  for (let i = 0; i < 2; i++) {
    const r = shuffle(s, KID_RES.filter((x) => s.bank[x] > 0)).sort((a, b) => pl.hand[a] - pl.hand[b])[0];
    if (r) { g[r]++; pl.hand[r]++; s.bank[r]--; }
  }
  log(s, `🎁 ${pl.name} got ${fmt(g)}`);
  return s.players.map((_, i) => (i === s.turn ? g : zero()));
}
// open a surprise right away: a free road or 2 cards
function openSurprise(s, t) {
  const p = s.turn, pl = s.players[p];
  if (!s.deck.length) kidsDeck(s);
  if (t === 'roads' && !(pl.left.road > 0 && roadSpots(s, p).length)) t = 'plenty';
  s.bought = t;
  log(s, `🎁 ${pl.name} opened ${CARDS[t].emoji} ${CARDS[t].name}!`);
  if (t === 'roads') { s.freeRoads = 1; s.phase = 'roads'; }
  else {
    const g = zero();
    for (let i = 0; i < 2; i++) { const o = KID_RES.filter((r) => s.bank[r] > 0), r = o[Math.floor(rand(s) * o.length)]; if (r) { g[r]++; pl.hand[r]++; s.bank[r]--; } }
    s.gains = s.players.map((_, i) => (i === p ? g : zero()));
  }
}
function rep(x, n) { return Array(n).fill(x); }
function zero() { return { wood: 0, brick: 0, wheat: 0, wool: 0, stone: 0 }; }
function count(h) { return RES.reduce((t, r) => t + (h[r] || 0), 0); }
function has(h, cost) { return RES.every((r) => (h[r] || 0) >= (cost[r] || 0)); }
function pay(s, p, cost) { for (const r of RES) { const c = cost[r] || 0; s.players[p].hand[r] -= c; s.bank[r] += c; } }
function log(s, msg) { s.log.push(msg); if (s.log.length > 80) s.log.shift(); }
const nm = (s, p) => s.players[p].name;
const fmt = (h) => RES.filter((r) => h[r]).map((r) => RES_EMOJI[r].repeat(Math.min(h[r], 6)) + (h[r] > 6 ? '×' + h[r] : '')).join(' ');

// ── points ──
function points(s, p, hidden) {
  let v = 0;
  for (const b of Object.values(s.houses)) if (b.p === p) v += b.castle ? 2 : 1;
  if (s.longest === p) v += 2;
  if (s.army === p) v += 2;
  if (hidden !== false) v += s.players[p].cards.filter((c) => c.t === 'star').length;
  return v;
}
// what everyone can see (Gold Stars stay secret until the end)
const shownPoints = (s, p) => points(s, p, !!s.kids);

// ── where things can go ──
function vertexFree(s, v) {
  const G = geo(s);
  if (s.kids && s.phase !== 'setupHouse') return !s.houses[v]; // 🌈 houses may be neighbors
  return !s.houses[v] && G.verts[v].adj.every((a) => !s.houses[a]);
}
function touchesMyRoad(s, p, v) { return geo(s).verts[v].edges.some((e) => s.roads[e] === p); }
function canHouseAt(s, p, v) {
  if (!vertexFree(s, v)) return false;
  if (s.phase === 'setupHouse') return true;
  return touchesMyRoad(s, p, v);
}
function canRoadAt(s, p, e) {
  const G = geo(s);
  if (s.roads[e] != null) return false;
  const ed = G.edges[e];
  if (s.phase === 'setupRoad') return ed.a === s.setup.last || ed.b === s.setup.last;
  for (const v of [ed.a, ed.b]) {
    const b = s.houses[v];
    if (b && b.p === p) return true;
    if (b && b.p !== p && !s.kids) continue; // someone else's house blocks the way through
    if (G.verts[v].edges.some((x) => x !== e && s.roads[x] === p)) return true;
  }
  return false;
}
function houseSpots(s, p) { return geo(s).verts.map((_, i) => i).filter((v) => canHouseAt(s, p, v)); }
function roadSpots(s, p) { return geo(s).edges.map((_, i) => i).filter((e) => canRoadAt(s, p, e)); }
function castleSpots(s, p) { return Object.keys(s.houses).map(Number).filter((v) => s.houses[v].p === p && !s.houses[v].castle); }
function rate(s, p, r) {
  if (s.kids) return 2;
  const G = geo(s);
  let best = 4;
  for (const h of s.harbors) {
    const e = G.edges[h.edge], mine = [e.a, e.b].some((v) => s.houses[v] && s.houses[v].p === p);
    if (!mine) continue;
    if (h.type === r) best = Math.min(best, 2);
    else if (h.type === 'any') best = Math.min(best, 3);
  }
  return best;
}
// hexes the raccoon may go to
function robberSpots(s) {
  const all = s.tiles.map((_, i) => i).filter((i) => i !== s.robber);
  if (!s.friendly || s.kids) return all;
  const ok = all.filter((i) => !geo(s).hexes[i].v.some((v) => s.houses[v] && s.houses[v].p !== s.turn && shownPoints(s, s.houses[v].p) <= 2));
  return ok.length ? ok : all;
}
function victims(s, hex) {
  const out = [];
  for (const v of geo(s).hexes[hex].v) {
    const b = s.houses[v];
    if (b && b.p !== s.turn && !out.includes(b.p) && count(s.players[b.p].hand) > 0) {
      if (s.friendly && shownPoints(s, b.p) <= 2) continue;
      out.push(b.p);
    }
  }
  return out;
}

// ── longest road ──
function roadLength(s, p) {
  const G = geo(s);
  let best = 0;
  const used = new Set();
  const blocked = (v) => s.houses[v] && s.houses[v].p !== p;
  function dfs(v, len) {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of G.verts[v].edges) {
      if (s.roads[e] !== p || used.has(e)) continue;
      used.add(e);
      const ed = G.edges[e];
      dfs(ed.a === v ? ed.b : ed.a, len + 1);
      used.delete(e);
    }
  }
  const starts = new Set();
  for (const [e, o] of Object.entries(s.roads)) if (o === p) { starts.add(G.edges[e].a); starts.add(G.edges[e].b); }
  for (const v of starts) dfs(v, 0);
  return best;
}
function updateLongest(s) {
  if (s.kids) return;
  const L = s.players.map((_, p) => roadLength(s, p));
  const h = s.longest, top = Math.max(...L);
  if (h != null && L[h] >= 5 && L[h] >= top) return;
  const who = L.map((l, p) => (l === top ? p : -1)).filter((p) => p >= 0);
  const next = top >= 5 && who.length === 1 ? who[0] : (h != null && L[h] >= 5 && L[h] === top ? h : null);
  if (next !== h) {
    s.longest = next;
    if (next != null) log(s, `🛤️ ${nm(s, next)} has the Longest Road (${top})! +2 ⭐`);
    else if (h != null) log(s, `🛤️ Nobody has the Longest Road now.`);
  }
}
function updateArmy(s, p) {
  const r = s.players[p].rangers;
  if (r >= 3 && s.army !== p && (s.army == null || r > s.players[s.army].rangers)) {
    s.army = p; log(s, `🛡️ ${nm(s, p)} has the Biggest Ranger Team! +2 ⭐`);
  }
}
function checkWin(s) {
  if (s.phase === 'over') return true;
  const p = s.turn;
  if (points(s, p) >= s.target) {
    s.winner = p; s.phase = 'over';
    log(s, `🏆 ${nm(s, p)} wins with ${points(s, p)} ${s.kids ? '🏠' : '⭐'}!`);
    return true;
  }
  return false;
}

// ── rolling ──
function produce(s, n) {
  const G = geo(s), want = s.players.map(() => zero());
  s.tiles.forEach((t, i) => {
    if (t.num !== n || i === s.robber) return;
    for (const v of G.hexes[i].v) { const b = s.houses[v]; if (b) want[b.p][t.res] += b.castle ? 2 : 1; }
  });
  const gains = s.players.map(() => zero());
  for (const r of RES) {
    const total = want.reduce((t, w) => t + w[r], 0), takers = want.filter((w) => w[r]).length;
    if (!total) continue;
    if (total > s.bank[r] && takers > 1) { log(s, `🏦 The bank is out of ${RES_EMOJI[r]}, so nobody gets any.`); continue; }
    want.forEach((w, p) => { const g = Math.min(w[r], s.bank[r]); if (g) { gains[p][r] += g; s.players[p].hand[r] += g; s.bank[r] -= g; } });
  }
  return gains;
}
function startRobber(s, after) {
  s.after = after;
  s.phase = 'robber';
}
function afterSeven(s) {
  s.discard = {};
  s.players.forEach((pl, p) => { const n = count(pl.hand); if (n > 7) s.discard[p] = Math.floor(n / 2); });
  if (Object.keys(s.discard).length) s.phase = 'discard';
  else startRobber(s, 'main');
}

// ── the one entry point: apply(s, action) → { ok, err } ──
// Actions: setupHouse {v}, setupRoad {e}, roll {dice?}, discard {p, cards}, robber {hex}, steal {target},
// road {e}, house {v}, castle {v}, buyCard, play {card, res?, res2?}, bank {give, get},
// trade {to, give, get}, skipRoads, end
function apply(s, a) {
  const p = s.turn, pl = s.players[p], G = geo(s), COST = costOf(s);
  const err = (m) => ({ ok: false, err: m });
  s.gains = null;
  switch (a.type) {
    case 'setupHouse': {
      if (s.phase !== 'setupHouse') return err('not now');
      if (!canHouseAt(s, p, a.v)) return err('Too close to another house.');
      s.houses[a.v] = { p, castle: false }; pl.left.house--;
      s.setup.last = a.v; s.phase = 'setupRoad';
      log(s, `🏠 ${pl.name} built a house.`);
      if (s.setup.i >= s.players.length) { // second house: collect its tiles
        const g = zero();
        for (const h of G.verts[a.v].hexes) { const t = s.tiles[h]; if (t.res !== 'desert' && s.bank[t.res] > 0) { g[t.res]++; pl.hand[t.res]++; s.bank[t.res]--; } }
        s.gains = s.players.map((_, i) => (i === p ? g : zero()));
        if (count(g)) log(s, `${pl.name} got ${fmt(g)}`);
      }
      return { ok: true };
    }
    case 'setupRoad': {
      if (s.phase !== 'setupRoad') return err('not now');
      if (!canRoadAt(s, p, a.e)) return err('The road must touch your new house.');
      s.roads[a.e] = p; pl.left.road--;
      s.setup.i++;
      if (s.setup.i >= s.setup.order.length) { s.turn = s.setup.order[0]; s.phase = 'roll'; s.round = 1; log(s, `🎲 Let's go! ${nm(s, s.turn)} rolls first.`); }
      else { s.turn = s.setup.order[s.setup.i]; s.phase = 'setupHouse'; }
      return { ok: true };
    }
    case 'roll': {
      if (s.phase !== 'roll') return err('not now');
      const d = a.dice || (s.kids ? [1 + Math.floor(rand(s) * 6)] : null) || [1 + Math.floor(rand(s) * 6), 1 + Math.floor(rand(s) * 6)];
      s.dice = d; s.rolled = true;
      const n = diceSum(s);
      log(s, `🎲 ${pl.name} rolled ${n}.`);
      s.lastGains = null; // what everyone got from the last roll, shown until the next one
      if (n === 7) { log(s, '🦝 A 7! The raccoon wakes up.'); afterSeven(s); return { ok: true }; }
      if (s.kids && n === KID_RACCOON) { log(s, '🦝 A 6! Move the raccoon.'); startRobber(s, 'main'); return { ok: true }; }
      const g = produce(s, n);
      s.gains = g; s.lastGains = g;
      g.forEach((h, i) => { if (count(h)) log(s, `${nm(s, i)} got ${fmt(h)}`); });
      s.phase = 'main';
      return { ok: true };
    }
    case 'discard': {
      if (s.phase !== 'discard') return err('not now');
      const need = s.discard[a.p];
      if (!need) return err('You don’t need to give any back.');
      const c = a.cards, h = s.players[a.p].hand;
      if (count(c) !== need || !has(h, c)) return err(`Pick ${need} cards.`);
      for (const r of RES) { h[r] -= c[r] || 0; s.bank[r] += c[r] || 0; }
      delete s.discard[a.p];
      log(s, `${nm(s, a.p)} gave back ${need} cards.`);
      if (!Object.keys(s.discard).length) startRobber(s, 'main');
      return { ok: true };
    }
    case 'robber': {
      if (s.phase !== 'robber') return err('not now');
      if (!robberSpots(s).includes(a.hex)) return err('The raccoon can’t go there.');
      s.robber = a.hex;
      log(s, `🦝 ${pl.name} moved the raccoon to a ${LAND[s.tiles[a.hex].res]}.`);
      if (s.kids) { s.gains = raccoonGift(s); s.phase = s.after; s.after = null; return { ok: true }; }
      const vs = victims(s, a.hex);
      if (vs.length > 1) { s.phase = 'steal'; return { ok: true }; }
      if (vs.length === 1) steal(s, vs[0]);
      s.phase = s.after; s.after = null;
      return { ok: true };
    }
    case 'steal': {
      if (s.phase !== 'steal') return err('not now');
      if (!victims(s, s.robber).includes(a.target)) return err('Pick someone next to the raccoon.');
      steal(s, a.target);
      s.phase = s.after; s.after = null;
      return { ok: true };
    }
    case 'road': {
      const free = s.phase === 'roads';
      if (s.phase !== 'main' && !free) return err('not now');
      if (pl.left.road <= 0) return err('No roads left.');
      if (!free && !has(pl.hand, COST.road)) return err('You need 🌲 🧱 for a road.');
      if (!canRoadAt(s, p, a.e)) return err('Roads must join your roads or houses.');
      if (!free) pay(s, p, COST.road);
      s.roads[a.e] = p; pl.left.road--;
      log(s, `🛤️ ${pl.name} built a road${free ? ' (free)' : ''}.`);
      if (free && (--s.freeRoads <= 0 || pl.left.road <= 0 || !roadSpots(s, p).length)) { s.freeRoads = 0; s.phase = 'main'; }
      updateLongest(s); checkWin(s);
      return { ok: true };
    }
    case 'skipRoads': {
      if (s.phase !== 'roads') return err('not now');
      s.freeRoads = 0; s.phase = 'main'; return { ok: true };
    }
    case 'house': {
      if (s.phase !== 'main') return err('not now');
      if (pl.left.house <= 0) return err('No houses left. Turn one into a castle!');
      if (!has(pl.hand, COST.house)) return err('You need 🌲 🧱 🌾 🐑 for a house.');
      if (!canHouseAt(s, p, a.v)) return err(s.kids ? 'Houses go on your road.' : 'Houses go on your road, not next to another house.');
      pay(s, p, COST.house);
      s.houses[a.v] = { p, castle: false }; pl.left.house--;
      log(s, `🏠 ${pl.name} built a house.`);
      updateLongest(s); checkWin(s);
      return { ok: true };
    }
    case 'castle': {
      if (s.phase !== 'main') return err('not now');
      if (pl.left.castle <= 0) return err('No castles left.');
      if (!has(pl.hand, COST.castle)) return err(`You need ${fmt(COST.castle)} for a castle.`);
      const b = s.houses[a.v];
      if (!b || b.p !== p || b.castle) return err('Tap one of your houses.');
      pay(s, p, COST.castle);
      b.castle = true; pl.left.castle--; pl.left.house++;
      log(s, `🏰 ${pl.name} built a castle!`);
      checkWin(s);
      return { ok: true };
    }
    case 'buyCard': {
      if (s.phase !== 'main') return err('not now');
      if (!s.deck.length) return err('No surprise cards left.');
      if (!has(pl.hand, COST.card)) return err(`You need ${fmt(COST.card)} for a surprise card.`);
      pay(s, p, COST.card);
      const t = s.deck.pop();
      if (pl.st) pl.st.bought++;
      if (s.kids) { openSurprise(s, t); checkWin(s); return { ok: true }; }
      pl.cards.push({ t, r: s.round });
      log(s, `🎁 ${pl.name} bought a surprise card.`);
      s.bought = t;
      checkWin(s);
      return { ok: true };
    }
    case 'play': {
      if (s.phase !== 'main' && s.phase !== 'roll') return err('not now');
      if (s.playedCard) return err('Only one surprise card each turn.');
      const i = pl.cards.findIndex((c) => c.t === a.card && c.r < s.round);
      if (a.card === 'star') return err('Gold Stars count by themselves.');
      if (i < 0) return err(pl.cards.some((c) => c.t === a.card) ? 'You can play it on your next turn.' : 'You don’t have that card.');
      if (s.phase === 'roll' && a.card !== 'ranger') return err('Roll first.');
      if (a.card === 'plenty' && !(RES.includes(a.res) && RES.includes(a.res2))) return err('Pick 2 cards.');
      if (a.card === 'grab' && !RES.includes(a.res)) return err('Pick a card type.');
      if (a.card === 'roads' && !(pl.left.road > 0 && roadSpots(s, p).length)) return err('There’s nowhere to build a road. Keep your card!');
      pl.cards.splice(i, 1); s.playedCard = true;
      const C = CARDS[a.card];
      log(s, `${C.emoji} ${pl.name} played ${C.name}!`);
      if (a.card === 'ranger') { pl.rangers++; updateArmy(s, p); if (!checkWin(s)) startRobber(s, s.phase); return { ok: true }; }
      if (a.card === 'roads') { s.freeRoads = Math.min(2, pl.left.road); if (s.freeRoads && roadSpots(s, p).length) s.phase = 'roads'; return { ok: true }; }
      if (a.card === 'plenty') {
        const g = zero();
        for (const r of [a.res, a.res2]) if (s.bank[r] > 0) { s.bank[r]--; pl.hand[r]++; g[r]++; }
        log(s, `${pl.name} got ${fmt(g)}`);
        return { ok: true };
      }
      if (a.card === 'grab') {
        let got = 0;
        s.players.forEach((o, j) => { if (j !== p) { got += o.hand[a.res]; o.hand[a.res] = 0; } });
        pl.hand[a.res] += got;
        log(s, `🧲 ${pl.name} pulled in ${got} ${RES_EMOJI[a.res]}!`);
        return { ok: true };
      }
      return err('?');
    }
    case 'bank': {
      if (s.phase !== 'main') return err('not now');
      const { give, get } = a, n = rate(s, p, give);
      if (!resOf(s).includes(give) || !resOf(s).includes(get) || give === get) return err('Pick two different cards.');
      if (pl.hand[give] < n) return err(`You need ${n} ${RES_EMOJI[give]}.`);
      if (s.bank[get] < 1) return err('The bank is out of that.');
      pl.hand[give] -= n; s.bank[give] += n; pl.hand[get]++; s.bank[get]--;
      log(s, `🏦 ${pl.name} traded ${n} ${RES_EMOJI[give]} for 1 ${RES_EMOJI[get]}.`);
      return { ok: true };
    }
    case 'trade': {
      if (s.kids || s.phase !== 'main') return err('not now');
      const o = s.players[a.to];
      if (!o || a.to === p) return err('Pick someone to trade with.');
      if (!count(a.give) || !count(a.get)) return err('Pick cards on both sides.');
      if (!has(pl.hand, a.give)) return err('You don’t have those cards.');
      if (!has(o.hand, a.get)) return err(`${o.name} doesn’t have those cards.`);
      for (const r of RES) { const g = a.give[r] || 0, t = a.get[r] || 0; pl.hand[r] += t - g; o.hand[r] += g - t; }
      if (pl.st) pl.st.trades++;
      if (o.st) o.st.trades++;
      log(s, `🤝 ${pl.name} gave ${o.name} ${fmt(a.give)} for ${fmt(a.get)}.`);
      return { ok: true };
    }
    case 'end': {
      if (s.phase !== 'main') return err(s.phase === 'roll' ? 'Roll the dice first.' : 'not now');
      s.turn = (p + 1) % s.players.length;
      if (s.turn === 0) s.round++;
      s.phase = 'roll'; s.rolled = false; s.dice = null; s.playedCard = false; s.bought = null;
      // a Gold Star can win the game the moment your turn starts
      if (points(s, s.turn) >= s.target) checkWin(s);
      return { ok: true };
    }
  }
  return err('Unknown move');
}
function steal(s, v) {
  const h = s.players[v].hand, pool = [];
  for (const r of RES) for (let i = 0; i < h[r]; i++) pool.push(r);
  if (!pool.length) return;
  const r = pool[Math.floor(rand(s) * pool.length)];
  h[r]--; s.players[s.turn].hand[r]++;
  s.stolen = { from: v, to: s.turn, r };
  log(s, `🦝 ${nm(s, s.turn)} took a card from ${nm(s, v)}.`);
}

// what is the game waiting for, and from whom?
function waitingFor(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'discard') return Object.keys(s.discard).map(Number);
  return [s.turn];
}

// ════════════════════ computer players ════════════════════
function vertexScore(s, p, v, noise) {
  const G = geo(s);
  let sc = 0;
  const kinds = new Set();
  for (const h of G.verts[v].hexes) {
    const t = s.tiles[h];
    if (t.res === 'desert') continue;
    let w = pips(t.num);
    if (h === s.robber) w *= 0.5;
    // early on, brick and wood matter more; stone and wheat later
    if (t.res === 'stone' || t.res === 'wheat') w *= 1.05;
    sc += w; kinds.add(t.res);
  }
  sc += kinds.size * 1.2;
  // resources I don't have yet are worth more
  const mine = new Set();
  for (const [vv, b] of Object.entries(s.houses)) if (b.p === p) for (const h of G.verts[vv].hexes) mine.add(s.tiles[h].res);
  for (const k of kinds) if (!mine.has(k)) sc += 1.3;
  for (const h of s.harbors) {
    const e = G.edges[h.edge];
    if (e.a !== v && e.b !== v) continue;
    if (h.type === 'any') sc += 1.2;
    else {
      const prod = G.verts[v].hexes.reduce((t, x) => t + (s.tiles[x].res === h.type ? pipsOf(s, s.tiles[x].num) : 0), 0)
        + [...Object.entries(s.houses)].filter(([, b]) => b.p === p).reduce((t, [vv]) => t + G.verts[vv].hexes.reduce((u, x) => u + (s.tiles[x].res === h.type ? pipsOf(s, s.tiles[x].num) : 0), 0), 0);
      sc += prod >= 5 ? 2 : 0.4;
    }
  }
  if (noise) sc += rand(s) * noise;
  return sc;
}
const noiseOf = (s, p) => (s.players[p].level === 'easy' ? 7 : 0.3);

// nearest good spot I could reach with new roads, and the first road toward it
function roadPlan(s, p) {
  const G = geo(s);
  const net = new Set();
  for (const [e, o] of Object.entries(s.roads)) if (o === p) { net.add(G.edges[e].a); net.add(G.edges[e].b); }
  for (const [v, b] of Object.entries(s.houses)) if (b.p === p) net.add(Number(v));
  const dist = new Map(), first = new Map(), q = [];
  for (const v of net) {
    if (s.houses[v] && s.houses[v].p !== p && !s.kids) continue;
    dist.set(v, 0); q.push(v);
  }
  while (q.length) {
    const v = q.shift(), d = dist.get(v);
    if (d >= 3) continue;
    if (d > 0 && s.houses[v] && !s.kids) continue;
    for (const e of G.verts[v].edges) {
      if (s.roads[e] != null) continue;
      const ed = G.edges[e], w = ed.a === v ? ed.b : ed.a;
      if (dist.has(w)) continue;
      if (s.houses[w] && s.houses[w].p !== p && !s.kids) continue;
      dist.set(w, d + 1); first.set(w, d === 0 ? e : first.get(v)); q.push(w);
    }
  }
  let best = null;
  for (const [v, d] of dist) {
    if (d === 0 || !vertexFree(s, v)) continue;
    const sc = vertexScore(s, p, v, noiseOf(s, p)) - d * 2.2;
    if (!best || sc > best.sc) best = { v, d, sc, e: first.get(v) };
  }
  return best;
}
function bestRoadAny(s, p) {
  const spots = roadSpots(s, p);
  if (!spots.length) return null;
  const plan = roadPlan(s, p);
  if (plan && spots.includes(plan.e)) return plan.e;
  // otherwise, make the road longer
  let best = null, bl = -1;
  for (const e of spots) { s.roads[e] = p; const l = roadLength(s, p); delete s.roads[e]; if (l > bl) { bl = l; best = e; } }
  return best;
}
function need(hand, cost) { const n = zero(); for (const r of RES) n[r] = Math.max(0, (cost[r] || 0) - hand[r]); return n; }

// what this player is saving up for
function goal(s, p) {
  const pl = s.players[p], COST = costOf(s);
  const spots = pl.left.house > 0 ? houseSpots(s, p) : [];
  const castles = pl.left.castle > 0 ? castleSpots(s, p) : [];
  const hand = pl.hand;
  const opts = [];
  if (spots.length) opts.push('house');
  if (castles.length) opts.push('castle');
  if (!spots.length && pl.left.road > 0 && pl.left.house > 0 && roadPlan(s, p)) opts.push('road');
  if (s.deck.length) opts.push('card');
  if (!opts.length) return null;
  // pick the one with the fewest missing cards, preferring bigger builds
  const pref = { castle: 0.6, house: 0.5, road: 0.3, card: -0.4 };
  let best = null;
  for (const o of opts) {
    const sc = -count(need(hand, COST[o])) + pref[o];
    if (!best || sc > best.sc) best = { o, sc };
  }
  return best.o;
}

// value of a card to a player right now (used for trades and discards)
function cardValue(s, p, r) {
  const g = goal(s, p), h = s.players[p].hand, COST = costOf(s);
  let v = 1;
  if (g && need(h, COST[g])[r]) v += 3;
  if (h[r] === 0) v += 1;
  if (h[r] >= 4) v -= 1.5;
  return v;
}
function botDiscard(s, p) {
  const h = { ...s.players[p].hand }, out = zero();
  let n = s.discard[p];
  while (n-- > 0) {
    let best = null, bv = Infinity;
    for (const r of RES) if (h[r] > 0) { const v = cardValue(s, p, r) - h[r] * 0.6; if (v < bv) { bv = v; best = r; } }
    h[best]--; out[best]++;
  }
  return out;
}
function botRobber(s) {
  const p = s.turn, G = geo(s), lead = s.players.map((_, i) => shownPoints(s, i));
  let best = null, bs = -Infinity;
  for (const i of robberSpots(s)) {
    let sc = 0;
    for (const v of G.hexes[i].v) {
      const b = s.houses[v];
      if (!b) continue;
      const w = pipsOf(s, s.tiles[i].num) * (b.castle ? 2 : 1);
      if (b.p === p) sc -= w * 3;
      else sc += w * (1 + lead[b.p] / 4) + (count(s.players[b.p].hand) ? 1 : 0);
    }
    if (s.players[p].level === 'easy') sc = rand(s) * 5 + sc * 0.3;
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}
function botSteal(s) {
  const vs = victims(s, s.robber);
  return vs.sort((a, b) => shownPoints(s, b) - shownPoints(s, a) || count(s.players[b].hand) - count(s.players[a].hand))[0];
}
// would this computer player say yes to a trade? give = what it gets, get = what it gives away
function botAccepts(s, bot, from, give, get) {
  if (!has(s.players[bot].hand, get)) return false;
  if (shownPoints(s, from) >= s.target - 2) return false; // no help for someone about to win
  let gain = 0, loss = 0;
  for (const r of RES) {
    for (let i = 0; i < (give[r] || 0); i++) gain += cardValue(s, bot, r);
    for (let i = 0; i < (get[r] || 0); i++) loss += cardValue(s, bot, r);
  }
  return gain > loss + (s.players[bot].level === 'easy' ? -0.5 : 0.4);
}

// the next move for the computer player whose turn it is
function botMove(s) {
  const p = s.turn, pl = s.players[p], smart = pl.level !== 'easy', COST = costOf(s);
  const playable = (t) => !s.playedCard && pl.cards.some((c) => c.t === t && c.r < s.round);
  switch (s.phase) {
    case 'setupHouse': {
      let best = null, bs = -Infinity;
      for (const v of houseSpots(s, p)) { const sc = vertexScore(s, p, v, noiseOf(s, p)); if (sc > bs) { bs = sc; best = v; } }
      return { type: 'setupHouse', v: best };
    }
    case 'setupRoad': {
      const G = geo(s), spots = roadSpots(s, p);
      let best = spots[0], bs = -Infinity;
      for (const e of spots) {
        const ed = G.edges[e], w = ed.a === s.setup.last ? ed.b : ed.a;
        let sc = 0;
        for (const x of G.verts[w].adj) if (x !== s.setup.last && vertexFree(s, x)) sc = Math.max(sc, vertexScore(s, p, x, noiseOf(s, p)));
        if (sc > bs) { bs = sc; best = e; }
      }
      return { type: 'setupRoad', e: best };
    }
    case 'roll': {
      if (playable('ranger')) {
        const onMe = geo(s).hexes[s.robber].v.some((v) => s.houses[v] && s.houses[v].p === p);
        if (onMe && s.tiles[s.robber].res !== 'desert') return { type: 'play', card: 'ranger' };
      }
      return { type: 'roll' };
    }
    case 'robber': return { type: 'robber', hex: botRobber(s) };
    case 'steal': return { type: 'steal', target: botSteal(s) };
    case 'roads': { const e = bestRoadAny(s, p); return e != null ? { type: 'road', e } : { type: 'skipRoads' }; }
    case 'main': {
      // surprise cards
      if (playable('ranger') && smart) {
        const onMe = geo(s).hexes[s.robber].v.some((v) => s.houses[v] && s.houses[v].p === p);
        const armyNext = pl.rangers + 1 >= 3 && s.army !== p && (s.army == null || pl.rangers + 1 > s.players[s.army].rangers);
        if (onMe || armyNext) return { type: 'play', card: 'ranger' };
      }
      if (playable('grab')) {
        let best = null, bn = 0;
        for (const r of RES) { const n = s.players.reduce((t, o, j) => t + (j === p ? 0 : o.hand[r]), 0); if (n > bn) { bn = n; best = r; } }
        if (bn >= 3) return { type: 'play', card: 'grab', res: best };
      }
      if (playable('plenty')) {
        const g = goal(s, p) || 'castle', n = need(pl.hand, COST[g]), pick = [];
        for (const r of RES) for (let i = 0; i < n[r]; i++) pick.push(r);
        while (pick.length < 2) pick.push(['stone', 'wheat'][pick.length]);
        if (count(n) <= 2 || !smart) return { type: 'play', card: 'plenty', res: pick[0], res2: pick[1] };
      }
      if (playable('roads') && pl.left.road >= 1 && roadSpots(s, p).length) return { type: 'play', card: 'roads' };
      if (playable('ranger') && !smart) return { type: 'play', card: 'ranger' };
      // building
      if (pl.left.castle > 0 && has(pl.hand, COST.castle)) {
        const cs = castleSpots(s, p);
        if (cs.length) {
          const G = geo(s);
          cs.sort((a, b) => G.verts[b].hexes.reduce((t, h) => t + pipsOf(s, s.tiles[h].num), 0) - G.verts[a].hexes.reduce((t, h) => t + pipsOf(s, s.tiles[h].num), 0));
          return { type: 'castle', v: cs[0] };
        }
      }
      if (pl.left.house > 0 && has(pl.hand, COST.house)) {
        const spots = houseSpots(s, p);
        if (spots.length) {
          let best = null, bs = -Infinity;
          for (const v of spots) { const sc = vertexScore(s, p, v, noiseOf(s, p)); if (sc > bs) { bs = sc; best = v; } }
          return { type: 'house', v: best };
        }
      }
      const g = goal(s, p);
      if (pl.left.road > 0 && has(pl.hand, COST.road) && (g === 'road' || (!houseSpots(s, p).length && pl.left.house > 0) || (smart && count(pl.hand) >= 7 && g !== 'castle'))) {
        const e = bestRoadAny(s, p);
        if (e != null) return { type: 'road', e };
      }
      if (s.deck.length && has(pl.hand, COST.card) && (g === 'card' || count(pl.hand) >= 8 || (g !== 'castle' && pl.hand.stone >= 2 && pl.hand.wheat >= 2))) return { type: 'buyCard' };
      // trade with the bank toward the goal
      if (g && (smart || rand(s) < 0.5)) {
        const n = need(pl.hand, COST[g]);
        const want = RES.filter((r) => n[r] > 0 && s.bank[r] > 0);
        if (want.length) {
          for (const r of RES) {
            const keep = COST[g][r] || 0;
            if (pl.hand[r] - keep >= rate(s, p, r)) return { type: 'bank', give: r, get: want[0] };
          }
        }
      }
      // don't sit on a big pile when a 7 could take half of it
      if (smart && count(pl.hand) > 7) {
        if (pl.left.road > 0 && has(pl.hand, COST.road)) { const e = bestRoadAny(s, p); if (e != null) return { type: 'road', e }; }
        const big = RES.slice().sort((a, b) => pl.hand[b] - pl.hand[a])[0], low = RES.filter((r) => s.bank[r] > 0).sort((a, b) => pl.hand[a] - pl.hand[b])[0];
        if (low && big !== low && pl.hand[big] >= rate(s, p, big)) return { type: 'bank', give: big, get: low };
      }
      return { type: 'end' };
    }
  }
  return null;
}

const api = {
  KID_RES, KID_CARDS, KID_TARGETS, KID_RACCOON, costOf, resOf, diceSum,
  RES, RES_EMOJI, RES_NAME, LAND, COST, CARDS, CARD_COUNTS, PIECES, COLORS, MAPS, MAP_KEYS, mapCells,
  geo, pips, newGame, apply, points, shownPoints, count, has, need, zero, fmt,
  houseSpots, roadSpots, castleSpots, robberSpots, victims, rate, roadLength, waitingFor,
  botMove, botDiscard, botAccepts, goal, rand,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.IB = api;
})(typeof self !== 'undefined' ? self : this);
