// Plays many random games of Germ Patrol with the rules engine to check nothing breaks.
// Run: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as GP from '../engine.js';

const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
function count(S) {
  const onMap = [0, 1, 2, 3].map((c) => S.germs.reduce((a, g) => a + g[c], 0));
  return onMap.map((x, c) => x + S.supply[c]);
}
function allCards(S) {
  return [...S.deck, ...S.discard, ...S.players.flatMap((p) => p.hand)].filter((c) => !GP.isBurst(c)).sort((a, b) => a - b);
}

test('setup', () => {
  for (const n of [2, 3, 4]) {
    const S = GP.newGame(people(n), { level: 'medium', seed: n });
    assert.equal(S.players.length, n);
    assert.ok(S.players.every((p) => p.hand.length === GP.DEAL[n] && p.at === GP.HQ));
    assert.equal(S.deck.filter(GP.isBurst).length, 5);
    assert.equal(S.germs.reduce((a, g) => a + g.reduce((x, y) => x + y, 0), 0), 18);
    assert.deepEqual(count(S), [24, 24, 24, 24]);
    assert.equal(new Set(S.players.map((p) => p.role)).size, n);
  }
});

test('the map is one piece and roads go both ways', () => {
  for (let i = 0; i < GP.N; i++) assert.ok(GP.path(0, i), 'reach ' + i);
  for (const [a, b] of GP.ROADS) { assert.ok(GP.NEXT[a].includes(b)); assert.ok(GP.NEXT[b].includes(a)); }
});

test('walking, cleaning and building', () => {
  const S = GP.newGame(people(2), { seed: 3, roles: ['brainiac', 'messenger'] });
  const nb = GP.NEXT[GP.HQ][0];
  assert.equal(GP.apply(S, 1, { t: 'move', to: nb, how: 'walk' }), 'It’s P0’s turn.');
  assert.equal(GP.apply(S, 0, { t: 'move', to: nb, how: 'walk' }), null);
  assert.equal(S.players[0].at, nb); assert.equal(S.actionsLeft, 3);
  S.germs[nb][1] = 2; S.supply[1] -= 2;
  assert.equal(GP.apply(S, 0, { t: 'clean', col: 1 }), null);
  assert.equal(S.germs[nb][1], 1);
  S.players[0].hand.push(nb);
  assert.equal(GP.apply(S, 0, { t: 'build' }), null);
  assert.ok(S.labs.includes(nb));
  assert.equal(S.actionsLeft, 1);
});

test('a cure, and winning', () => {
  const S = GP.newGame(people(2), { seed: 4, roles: ['brainiac', 'guard'] });
  S.cured = [1, 1, 1, 0];
  const purple = Array.from({ length: GP.N }, (_, i) => i).filter((i) => GP.landOf(i) === 3).slice(0, 4);
  S.players[0].hand = purple;
  assert.deepEqual(GP.cureColors(S, 0), [3]);
  assert.equal(GP.apply(S, 0, { t: 'cure', col: 3 }), null);
  assert.equal(S.phase, 'won');
});

test('pops spread next door', () => {
  const S = GP.newGame(people(2), { seed: 5, roles: ['brainiac', 'messenger'] });
  S.germs = S.germs.map(() => [0, 0, 0, 0]); S.supply = [24, 24, 24, 24];
  const p = 0; S.germs[p][0] = 3; S.supply[0] -= 3;
  S.germDeck.push(p); // next spread card
  S.deck.push(10, 11); // no bursts on this draw
  GP.apply(S, 0, { t: 'end' });
  assert.equal(S.pops >= 1, true);
  for (const nb of GP.NEXT[p]) assert.ok(S.germs[nb][0] >= 1);
});

test('random games never break the rules', () => {
  for (let g = 0; g < 300; g++) {
    const n = 2 + (g % 3);
    const S = GP.newGame(people(n), { level: ['easy', 'medium', 'hard'][g % 3], seed: g });
    const cards0 = allCards(S);
    let r = g * 7919 + 1;
    const rnd = (k) => { r = (r * 48271) % 2147483647; return r % k; };
    for (let step = 0; step < 3000 && !['won', 'lost'].includes(S.phase); step++) {
      if (S.phase === 'discard') { assert.equal(GP.apply(S, S.discardSeat, { t: 'discard', cards: GP.autoDiscard(S, S.discardSeat) }), null); continue; }
      const me = S.cur, P = S.players[me];
      const acts = [];
      for (const to of GP.NEXT[P.at]) acts.push({ t: 'move', to, how: 'walk' });
      for (let k = 0; k < 4; k++) { const to = rnd(GP.N); for (const o of GP.moveOptions(S, me, me, to)) if (o.how !== 'builderJump') acts.push({ t: 'move', to, how: o.how }); }
      for (const col of GP.cleanColors(S, me)) acts.push({ t: 'clean', col }, { t: 'clean', col });
      if (GP.canBuild(S, me)) acts.push({ t: 'build', remove: S.labs[0] });
      for (const col of GP.cureColors(S, me)) for (let k = 0; k < 10; k++) acts.push({ t: 'cure', col });
      for (const o of GP.shareOptions(S, me)) acts.push({ t: 'share', ...o });
      if (rnd(20) === 0) acts.push({ t: 'end' });
      const a = acts[rnd(acts.length)];
      const err = GP.apply(S, me, a);
      assert.equal(err, null, JSON.stringify(a) + ' ' + err);
      assert.ok(S.players.every((p) => p.hand.length <= 7 || ['discard', 'lost', 'won'].includes(S.phase)));
      assert.ok(S.labs.length <= 6);
      assert.deepEqual(count(S), [24, 24, 24, 24]);
      assert.ok(S.germs.every((x) => x.every((v) => v >= 0 && v <= 3)));
    }
    assert.ok(['won', 'lost'].includes(S.phase), 'game ' + g + ' ended');
    // supply may go to 0, but cards are never lost or made up
    if (S.phase !== 'lost' || S.result.why !== 'deck') assert.deepEqual(allCards(S), cards0);
  }
});
