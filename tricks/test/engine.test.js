// node tricks/test/engine.test.js
const assert = require('node:assert/strict');
const E = require('../engine.js');
const C = (r, s) => E.card(r, E[s]);
function rng(seed) { let a = seed; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; }
const people = (lv) => [0, 1, 2, 3].map((k) => ({ name: 'P' + k, ai: true, level: lv }));

// whole games by computers, at every level and with every option
let games = 0, moons = 0, nils = 0;
for (const game of ['spades', 'hearts']) for (const level of ['easy', 'medium', 'hard']) for (let i = 0; i < 150; i++) {
  const rand = rng(i * 7 + 1);
  const opts = game === 'spades' ? { end: [200, 300, 500][i % 3], nil: i % 2 === 0, bags: i % 5 !== 0 } : { end: [50, 75, 100][i % 3], pass: i % 4 !== 0, jack: i % 2 === 0 };
  const S = E.newGame(game, people(level), opts, { rand });
  let steps = 0;
  while (S.phase !== 'over') {
    assert.ok(++steps < 6000, 'game ends ' + game);
    if (S.phase === 'roundEnd') {
      const r = S.result;
      if (game === 'hearts') {
        const total = r.add.reduce((a, b) => a + b, 0);
        assert.equal(total, (r.moon == null ? 26 : 78) - (S.opts.jack ? 10 : 0), 'hearts round total');
        if (r.moon != null) moons++;
      } else {
        assert.equal(r.taken.reduce((a, b) => a + b, 0), 13);
        nils += r.teams.reduce((a, t) => a + t.nils.length, 0);
      }
      assert.equal(E.apply(S, 0, { t: 'next' }, rand), null);
      continue;
    }
    const k = S.phase === 'pass' ? S.players.findIndex((p) => !p.pass) : S.cur;
    const m = E.choose(S, k, level, rand);
    assert.equal(E.apply(S, k, m, rand), null, `${game} ${S.phase} ${JSON.stringify(m)}`);
    if (S.phase === 'play') assert.equal(new Set([...S.played, ...S.players.flatMap((p) => p.hand)]).size, 52);
  }
  assert.ok(S.winners.length >= 1);
  games++;
}

// follow suit, breaking, first trick
const deal = (h) => { const used = new Set(h.flat()); const rest = [...Array(52).keys()].filter((c) => !used.has(c)); return h.map((x) => [...x, ...rest.splice(0, 13 - x.length)]); };
{
  const hands = deal([[C(2, 'CLUBS'), C('A', 'HEARTS')], [C('Q', 'SPADES'), C(3, 'CLUBS')], [C(4, 'CLUBS')], [C(5, 'CLUBS')]]);
  const S = E.newGame('hearts', people(), { pass: false }, { hands });
  assert.equal(S.cur, 0);
  assert.deepEqual(E.legal(S, 0), [C(2, 'CLUBS')], '2 of clubs leads');
  assert.match(E.apply(S, 0, { t: 'play', card: C('A', 'HEARTS') }), /2♣/);
  assert.equal(E.apply(S, 0, { t: 'play', card: C(2, 'CLUBS') }), null);
  assert.match(E.apply(S, 1, { t: 'play', card: C('Q', 'SPADES') }), /follow suit/);
}
{ // spades trump
  assert.equal(E.winnerIndex('spades', [{ card: C('A', 'CLUBS') }, { card: C(2, 'SPADES') }, { card: C('K', 'CLUBS') }]), 1);
  assert.equal(E.winnerIndex('hearts', [{ card: C('A', 'CLUBS') }, { card: C('A', 'HEARTS') }]), 0);
}
function scoreRound(bids, taken, start) {
  const S = E.newGame('spades', people(), {}, { dealer: 3 });
  if (start) start(S);
  S.phase = 'play'; S.trickNo = 12; S.trick = []; S.cur = 0; S.broken = true;
  S.players.forEach((p, k) => { p.bid = bids[k]; p.taken = taken[k]; });
  // last trick: seat 0 leads the highest card and wins it
  S.players[0].hand = [C('A', 'SPADES')]; S.players[1].hand = [C(2, 'CLUBS')]; S.players[2].hand = [C(3, 'CLUBS')]; S.players[3].hand = [C(4, 'CLUBS')];
  S.players[0].taken--;
  for (let k = 0; k < 4; k++) assert.equal(E.apply(S, k, { t: 'play', card: S.players[k].hand[0] }), null);
  return S;
}
{
  let S = scoreRound([4, 3, 3, 2], [5, 2, 3, 3]);
  assert.deepEqual(S.teams.map((t) => t.score), [71, 50]);
  assert.deepEqual(S.teams.map((t) => t.bags), [1, 0]);
  S = scoreRound([0, 4, 4, 4], [1, 4, 4, 4]);       // failed nil: −100, its trick is a bag
  assert.deepEqual(S.teams[0].score, 40 - 100 + 1);
  S = scoreRound([4, 4, 0, 4], [8, 3, 0, 2]);       // made nil +100; other team set
  assert.deepEqual(S.teams.map((t) => t.score), [40 + 100 + 4, -80]);
  S = scoreRound([4, 4, 3, 2], [7, 2, 3, 1], (s) => { s.teams[0].bags = 8; });
  assert.equal(S.teams[0].score, 70 + 3 - 100); assert.equal(S.teams[0].bags, 1);
}
// Whiz: every bid is Nil or the number of spades
for (let i = 0; i < 150; i++) {
  const S = E.newGame('spades', people('medium'), { end: 200, nil: false, whiz: true });
  assert(S.opts.nil, 'Whiz always allows Nil');
  const level = ['easy', 'medium', 'hard'][i % 3];
  while (S.phase !== 'over') {
    if (S.phase === 'roundEnd') { E.apply(S, 0, { t: 'next' }); continue; }
    const k = S.cur;
    if (S.phase === 'bid') {
      const sp = E.whizBid(S, k);
      assert(E.apply(S, k, { t: 'bid', n: sp === 13 ? 12 : sp + 1 }), 'a wrong Whiz bid is refused');
      const a = E.choose(S, k, level);
      assert(a.n === 0 || a.n === sp, 'computers bid Nil or their spades');
    }
    assert(!E.apply(S, k, E.choose(S, k, level)));
  }
}
console.log('ok', games, 'games', { moons, nils });
