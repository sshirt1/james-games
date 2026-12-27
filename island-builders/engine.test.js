// Rules test: node island-builders/engine.test.js
const IB = require('./engine.js');
const assert = require('assert');
const G = IB.geo();
assert.strictEqual(G.hexes.length, 19); assert.strictEqual(G.verts.length, 54); assert.strictEqual(G.edges.length, 72); assert.strictEqual(G.coast.length, 30);

function botGame(seed, n, levels, map, wild) {
  const s = IB.newGame({ seed, map, wild, players: Array.from({ length: n }, (_, i) => ({ name: 'Bot' + i, kind: 'bot', level: levels[i % levels.length] })) });
  // tiles
  const counts = {}; s.tiles.forEach((t) => (counts[t.res] = (counts[t.res] || 0) + 1));
  const SG = IB.geo(s);
  assert.strictEqual(s.tiles.length, SG.hexes.length);
  if (s.map === 'classic') assert.deepStrictEqual(counts, { wood: 4, brick: 3, wheat: 4, wool: 4, stone: 3, desert: 1 });
  assert(s.tiles.every((t) => (t.res === 'desert') === !t.num), 'every land has a number');
  assert(s.tiles[s.robber].res === 'desert');
  if (!wild) assert(!SG.hexes.some((h, i) => [6, 8].includes(s.tiles[i].num) && h.nb.some((j) => [6, 8].includes(s.tiles[j].num))), 'red numbers apart');
  assert(new Set(s.harbors.map((h) => h.edge)).size === s.harbors.length && s.harbors.every((h) => SG.edges[h.edge].hexes.length === 1), 'harbors on the coast');
  let steps = 0;
  while (s.phase !== 'over' && steps < 20000) {
    steps++;
    if (s.phase === 'discard') {
      const p = Number(Object.keys(s.discard)[0]);
      const r = IB.apply(s, { type: 'discard', p, cards: IB.botDiscard(s, p) });
      assert(r.ok, r.err);
      continue;
    }
    const a = IB.botMove(s);
    const r = IB.apply(s, a);
    if (!r.ok) throw new Error(`seed ${seed} step ${steps} ${s.phase} ${JSON.stringify(a)}: ${r.err}`);
    // bank + hands always add up to 19 of each
    for (const res of IB.RES) assert.strictEqual(s.bank[res] + s.players.reduce((t, p) => t + p.hand[res], 0), s.bankSize, 'card count ' + res);
    assert(s.players.every((p) => IB.RES.every((res) => p.hand[res] >= 0)));
    if (s.round > 400) break;
  }
  return s;
}
let wins = 0, rounds = 0;
const N = 150;
for (let i = 1; i <= N; i++) {
  const s = botGame(i, 2 + (i % 3), i % 2 ? ['smart'] : ['smart', 'easy']);
  if (s.phase === 'over') { wins++; rounds += s.round; assert(IB.points(s, s.winner) >= s.target); }
}
console.log(`${wins}/${N} computer games finished, ${(rounds / wins).toFixed(1)} rounds on average`);
assert(wins >= N * 0.95, 'games should finish');

// every kind of island
for (const map of IB.MAP_KEYS) {
  let w = 0, rr = 0; const M = 40;
  for (let i = 1; i <= M; i++) {
    const s = botGame(1000 + i, 2 + (i % 3), i % 2 ? ['smart'] : ['smart', 'easy'], map, i % 4 === 0);
    if (s.phase === 'over') { w++; rr += s.round; }
  }
  console.log(`  ${IB.MAPS[map].emoji} ${map}: ${w}/${M} finished, ${(rr / w).toFixed(1)} rounds`);
  assert(w >= M * 0.9, map + ' games should finish');
}
// an old saved game (no cells) still has the classic island
assert.strictEqual(IB.geo({}).hexes.length, 19);

// longest road and blocking
{
  const s = IB.newGame({ seed: 7, players: [{ kind: 'bot' }, { kind: 'bot' }] });
  s.phase = 'main';
  const h = G.hexes[9], path = h.e.slice(0, 5); // 5 sides of the middle hex
  path.forEach((e) => (s.roads[e] = 0));
  assert.strictEqual(IB.roadLength(s, 0), 5);
  s.houses[h.v[2]] = { p: 1, castle: false }; // the corner between side 1 and side 2
  assert.strictEqual(IB.roadLength(s, 0), 3);
  s.roads[h.e[5]] = 0; delete s.houses[h.v[2]];
  assert.strictEqual(IB.roadLength(s, 0), 6);
}
// bank trade rate
{
  const s = IB.newGame({ seed: 3, players: [{ kind: 'human' }, { kind: 'bot' }] });
  s.phase = 'main'; s.players[0].hand.wood = 4;
  assert(IB.apply(s, { type: 'bank', give: 'wood', get: 'stone' }).ok);
  assert.strictEqual(s.players[0].hand.wood, 0); assert.strictEqual(s.players[0].hand.stone, 1);
}
// a Road Crew card isn't used up when there's nowhere to build, and a turn can end without paying for anything
{
  const s = IB.newGame({ seed: 3, players: [{ kind: 'human' }, { kind: 'bot' }] });
  s.phase = 'main'; s.round = 3; s.players[0].cards.push({ t: 'roads', r: 1 });
  assert(!IB.apply(s, { type: 'play', card: 'roads' }).ok);
  assert.strictEqual(s.players[0].cards.length, 1); assert(!s.playedCard);
  s.players[0].hand.wood = s.players[0].hand.brick = 1;
  assert(!IB.apply(s, { type: 'road', e: 0 }).ok, 'a road that joins nothing');
  assert(IB.apply(s, { type: 'end' }).ok);
  assert.strictEqual(s.players[0].hand.wood + s.players[0].hand.brick, 2);
}
// the surprise-card pile: 14 rangers, 2 road crews, 2 gift boxes, 2 magnets, 5 stars, well shuffled
{
  const first = {}, M = 5000;
  for (let i = 1; i <= M; i++) {
    const s = IB.newGame({ seed: i * 7919, players: [{}, {}] });
    const c = {}; s.deck.forEach((t) => (c[t] = (c[t] || 0) + 1));
    assert.deepStrictEqual(c, { ranger: 14, roads: 2, plenty: 2, grab: 2, star: 5 });
    const top = s.deck[s.deck.length - 1]; first[top] = (first[top] || 0) + 1;
  }
  // the first card bought should be a ranger about 14/25 of the time, a star about 5/25, and so on
  for (const [k, n] of Object.entries(IB.CARD_COUNTS)) assert(Math.abs(first[k] / M - n / 25) < 0.03, 'first card ' + k + ' ' + first[k] / M);
}
// 🌈 Little Builders: one die, four cards, nothing is ever taken away, and games end quickly
for (const target of IB.KID_TARGETS) for (const n of [2, 3, 4]) {
  let w = 0, rr = 0; const M = 100, by = Array(n).fill(0);
  for (let i = 1; i <= M; i++) {
    const s = IB.newGame({ seed: i * 31, kids: true, target, map: 'big', players: Array.from({ length: n }, (_, k) => ({ kind: 'bot', level: (i + k) % 2 ? 'easy' : 'smart' })) });
    assert.strictEqual(s.tiles.length, n === 4 ? 16 : 13); assert(s.tiles.every((t) => t.num >= 1 && t.num <= 5 && IB.KID_RES.includes(t.res)));
    assert.strictEqual(s.mapPick, 'big', 'the full game keeps its island choice');
    assert.strictEqual(s.phase, 'roll'); for (let p = 0; p < n; p++) assert.strictEqual(IB.points(s, p), 2, 'starting houses are placed');
    for (let k = 0; k < 5000 && s.phase !== 'over'; k++) {
      const a = IB.botMove(s), before = s.players.map((p) => IB.count(p.hand)), turn = s.turn;
      const r = IB.apply(s, a); assert(r.ok, `${s.phase} ${JSON.stringify(a)} ${r.err}`);
      assert(['roll', 'robber', 'main', 'roads', 'over'].includes(s.phase), s.phase);
      s.players.forEach((p, j) => { if (j !== turn) assert(IB.count(p.hand) >= before[j], 'nobody loses cards on someone else’s turn'); assert.strictEqual(p.hand.stone, 0); });
      for (const res of IB.KID_RES) assert.strictEqual(s.bank[res] + s.players.reduce((t, p) => t + p.hand[res], 0), s.bankSize);
      if (a.type === 'roll') { assert.strictEqual(s.dice.length, 1); assert.strictEqual(s.phase === 'robber', s.dice[0] === IB.KID_RACCOON); }
      if (a.type === 'robber') assert.strictEqual(IB.count(s.gains[turn]), 2);
      assert(Object.values(s.houses).every((h) => !h.castle));
    }
    if (s.phase === 'over') { w++; rr += s.round; by[s.winner]++; assert(s.longest == null && s.army == null); }
  }
  console.log(`  🌈 little, ${n} players to ${target}: ${w}/${M} finished, ${(rr / w).toFixed(1)} rounds, wins by seat ${by}`);
  assert(w >= M * 0.98);
}
{
  const s = IB.newGame({ seed: 5, kids: true, players: [{}, {}] });
  s.phase = 'main'; s.players[0].hand.wood = 2; s.players[1].hand.wool = 1;
  assert(!IB.apply(s, { type: 'bank', give: 'wood', get: 'stone' }).ok, 'no stone in this game');
  assert(!IB.apply(s, { type: 'trade', to: 1, give: { wood: 1 }, get: { wool: 1 } }).ok);
  assert(IB.apply(s, { type: 'bank', give: 'wood', get: 'wool' }).ok, '2 for 1');
}
console.log('All Island Builders tests passed.');
