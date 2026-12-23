// Run: node echo-cave/test/engine.test.js
const assert = require('assert');
const E = require('../engine.js');
const names = (n) => Array.from({ length: n }, (_, i) => ({ name: `P${i}` }));
const start = (n = 4, cfg = {}, word = 'castle') => { const S = E.newGame({ players: names(n), cfg }); E.startTurn(S, 0); assert.equal(E.pick(S, 0, 'easy', 0), null); S.word = word; return S; };
let n = 0; const test = (t, f) => { f(); n++; console.log('ok', t); };

test('words: enough, single, no repeats', () => {
  const all = Object.values(E.WORDS).flat();
  assert.equal(new Set(all).size, all.length, all.filter((w, i) => all.indexOf(w) !== i).join());
  for (const w of all) assert.match(w, /^[a-z]+$/);
  for (const l of Object.values(E.WORDS)) assert.ok(l.length > 140, l.length);
});
test('needs 3 players', () => assert.throws(() => E.newGame({ players: names(2) })));
test('stems and guesses', () => {
  for (const [a, b] of [['berry', 'berries'], ['Run', 'running'], ['box', 'boxes'], ['bake', 'baked'], ['café', 'cafe'], ['horse', 'horses'], ['swim', 'swimming']]) assert.equal(E.stem(a), E.stem(b), `${a} ${b}`);
  for (const [a, b] of [['house', 'horse'], ['king', 'kin'], ['bed', 'b'], ['bus', 'bu'], ['red', 'r']]) assert.notEqual(E.stem(a), E.stem(b), `${a} ${b}`);
  assert.ok(E.isRight('Elephants', 'elephant')); assert.ok(E.isRight('elephnat', 'elephant')); assert.ok(!E.isRight('mouse', 'house')); assert.ok(!E.isRight('', 'house'));
});
test('clue rules', () => {
  const S = start();
  assert.ok(E.giveClues(S, 0, ['king'])); assert.ok(E.giveClues(S, 1, ['castles'])); assert.ok(E.giveClues(S, 1, ['two words'])); assert.ok(E.giveClues(S, 1, ['sandcastle'])); assert.ok(E.giveClues(S, 1, ['  ']));
  assert.equal(E.giveClues(S, 1, ['king']), null);
});
test('matches echo, others are heard, torch brings one back', () => {
  const S = start(5);
  E.giveClues(S, 1, ['Knight']); E.giveClues(S, 2, ['knights']); E.giveClues(S, 3, ['moat']); assert.ok(!E.allClued(S)); assert.ok(E.allClued(S, [4]));
  E.giveClues(S, 4, ['king']); assert.ok(E.allClued(S)); E.toCheck(S, 0);
  assert.deepEqual(S.cards.map((c) => c.group), [1, 1, 0, 0]);
  assert.equal(E.link(S, 1, 2, 3), null); assert.equal(E.darkGroups(S).length, 2); assert.equal(E.unlink(S, 1, 3), null); assert.equal(E.darkGroups(S).length, 1);
  assert.ok(E.link(S, 0, 2, 3));
  E.agree(S, 2, true); assert.ok(!E.allReady(S, 1)); E.agree(S, 1, true); assert.ok(E.allReady(S, 1));
  assert.equal(E.checker(S, 3), 3); assert.equal(E.checker(S, 0), 1); assert.equal(E.checker(S, 0, [1]), 2); assert.equal(E.checker(S, 0, [1, 2, 3, 4]), -1); E.toGuess(S, 0);
  assert.deepEqual(E.heard(S).map((c) => c.text), ['moat', 'king']);
  assert.ok(E.torch(S, 1)); assert.equal(E.torch(S, 0), null); assert.equal(E.heard(S).length, 3); assert.equal(S.torches, 1); assert.ok(E.torch(S, 0));
  assert.equal(E.guess(S, 0, 'CASTLE'), null); assert.equal(S.gems, 2); assert.equal(S.last.bonus, 0);
  assert.deepEqual(E.totals(S, 1), { explored: 0, found: 0, clues: 1, heard: 1, helped: 1 }); assert.equal(E.totals(S, 2).helped, 0); assert.equal(E.totals(S, 0).found, 1);
});
test('clear-cave bonus, wrong guess, count it', () => {
  const S = start(4); S.gems = 5;
  E.giveClues(S, 1, ['king']); E.giveClues(S, 2, ['moat']); E.giveClues(S, 3, ['stone']); E.toCheck(S, 0); E.toGuess(S, 0);
  E.guess(S, 0, 'fortress'); assert.equal(S.gems, 4); assert.ok(E.judgeGuess(S, 0, false)); assert.equal(E.judgeGuess(S, 0, true), null); assert.equal(S.gems, 8); assert.ok(E.judgeGuess(S, 0, true));
  assert.equal(E.judgeGuess(S, 0, false), null); assert.equal(S.gems, 4); assert.equal(S.last.how, 'wrong'); assert.equal(S.last.bonus, 0);
});
test('gems never go under 0', () => { const S = start(); E.giveClues(S, 1, ['king']); E.toCheck(S, 0); E.toGuess(S, 0); E.guess(S, 0, 'nope'); assert.equal(S.gems, 0); });
test('3 players shout 2 clues each', () => {
  const S = start(3); assert.equal(S.slots, 2); assert.ok(E.giveClues(S, 1, ['king', 'kings'])); assert.equal(E.giveClues(S, 1, ['king', 'moat']), null); E.giveClues(S, 2, ['king', 'tower']); E.toCheck(S, 0); assert.equal(E.darkGroups(S).length, 1);
});
test('no clues skips the round; away explorers are passed over', () => {
  const S = start(); E.toCheck(S, 0); assert.equal(S.last.how, 'skipped'); E.next(S, 0, [1]); assert.equal(S.explorer, 2); assert.equal(S.phase, 'pick');
});
test('three misspelled clues become one echo', () => {
  const S = start(4); E.giveClues(S, 1, ['nite']); E.giveClues(S, 2, ['nyght']); E.giveClues(S, 3, ['knigt']); E.toCheck(S, 0);
  assert.equal(E.link(S, 1, 0, 1), null); assert.equal(E.link(S, 1, 0, 2), null);
  assert.equal(new Set(S.cards.map((c) => c.group)).size, 1); assert.ok(S.cards[0].group); assert.equal(E.darkGroups(S).length, 1);
});
test('joining in the middle: a turn every trip, everyone explores in order', () => {
  const S = E.newGame({ players: names(5), cfg: { laps: 3 } }); E.startTurn(S);
  const order = [S.explorer]; let k = -1;
  while (S.phase !== 'over') { if (S.turn === 1 && k < 0) { k = E.addPlayer(S, { name: 'New' }); assert.equal(k, 5); assert.equal(S.total, 18); assert.equal(S.goal, 36); } E.skipTurn(S); E.next(S); if (S.phase === 'pick') order.push(S.explorer); }
  assert.equal(order.join(''), '012345'.repeat(3));
  const T = start(3); E.addPlayer(T, { name: 'New' }); assert.equal(E.giveClues(T, 3, ['king', 'moat']), null); assert.ok(!E.allClued(T));
  const L = E.newGame({ players: names(3) }); E.startTurn(L); L.turn = 2; E.addPlayer(L, {}); assert.equal(L.total, 3);
});
test('random full games always end', () => {
  for (let i = 0; i < 400; i++) {
    const p = 3 + (i % 8), S = E.newGame({ players: names(p), cfg: { laps: 1 + (i % 3) } }); E.startTurn(S);
    let guard = 0;
    while (S.phase !== 'over' && guard++ < 1000) {
      if (S.phase === 'pick') E.pick(S, S.explorer, ['easy', 'tricky', 'deep'][Math.floor(Math.random() * 3)]);
      else if (S.phase === 'clue') { for (const k of E.crew(S)) E.giveClues(S, k, [`zz${Math.floor(Math.random() * 5)}`, `qq${Math.floor(Math.random() * 5)}`]); E.toCheck(S); }
      else if (S.phase === 'check') E.toGuess(S);
      else if (S.phase === 'guess') { if (Math.random() < 0.4) E.torch(S, S.explorer); if (Math.random() < 0.7) E.guess(S, S.explorer, S.word); else E.guess(S, S.explorer, 'xx'); }
      else E.next(S);
      assert.ok(S.gems >= 0 && S.torches >= 0);
    }
    assert.equal(S.phase, 'over'); assert.equal(S.history.length, S.total); assert.equal(S.won, S.gems >= S.goal);
  }
});
console.log(`${n} tests passed`);
