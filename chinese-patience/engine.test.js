// Plays lots of computer-vs-computer games and checks the rules hold. Run: node chinese-patience/engine.test.js
'use strict';
const CP = require('./engine.js');
const assert = require('assert');

function allCards(S) {
  const cards = [];
  for (const p of S.players) cards.push(...p.stock, ...p.waste);
  for (const col of S.tab) cards.push(...col);
  for (let s = 0; s < 4; s++) for (let r = 1; r <= S.found[s]; r++) cards.push(s * 13 + r - 1);
  if (S.up != null) cards.push(S.up);
  return cards.sort((a, b) => a - b);
}
const FULL = [...Array(52).keys()].join();

// Tableau rows always go down in alternating colours.
function rowsOK(S) {
  for (const col of S.tab) for (let i = 1; i < col.length; i++) if (!CP.fitsUnder(col[i], col[i - 1])) return false;
  return true;
}

const OPTS = [
  {}, { equal: true }, { must: 'all' }, { must: 'never' }, { peek: true }, { ownFit: true },
  { equal: true, peek: true, ownFit: true, must: 'all' },
];
const LEVELS = ['easy', 'medium', 'hard'];
let games = 0, timeUps = 0, totalTurns = 0, maxSteps = 0;
for (const opts of OPTS) {
  for (let n = 2; n <= 4; n++) {
    for (let g = 0; g < 40; g++) {
      const cfg = [...Array(n)].map((_, i) => ({ name: 'P' + i, ai: true, level: LEVELS[(g + i) % 3] }));
      const S = CP.newGame(cfg, opts);
      assert.strictEqual(allCards(S).join(), FULL);
      let steps = 0, turnSteps = 0, lastCur = S.cur;
      while (S.phase === 'play') {
        const k = S.cur;
        const m = CP.chooseMove(S, k, S.players[k].level);
        assert.ok(m, 'computer found no move');
        const err = CP.apply(S, k, m);
        assert.strictEqual(err, null, `move refused: ${err} ${JSON.stringify(m)}`);
        assert.strictEqual(allCards(S).join(), FULL, 'cards went missing');
        assert.ok(rowsOK(S), 'a row broke the rules');
        steps++;
        if (S.cur === lastCur) turnSteps++; else { maxSteps = Math.max(maxSteps, turnSteps); turnSteps = 0; lastCur = S.cur; }
        assert.ok(turnSteps < 300, 'a turn never ended');
        assert.ok(steps < 50000, 'game never ended');
      }
      assert.ok(S.winner != null && S.result.places[S.winner] === 1);
      if (!S.result.timeUp) assert.strictEqual(S.result.left[S.winner], 0);
      else timeUps++;
      totalTurns += S.turns;
      games++;
    }
  }
}

// A few rules by hand.
{
  const S = CP.newGame([{ name: 'A' }, { name: 'B' }], {}, 1);
  S.tab = [[CP.RANKS.indexOf('9') - 1 + 13 * 0], [], [], []]; // 9♠
  S.found = [0, 0, 0, 0];
  S.cur = 0; S.up = 1 * 13 + 7; // 8♥ fits under 9♠
  assert.strictEqual(CP.check(S, 0, { t: 'move', from: { z: 'waste' }, to: { z: 'found' } }), 'First put your deck card somewhere.');
  assert.strictEqual(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'tab', i: 0 } }), null);
  S.up = 0; // A♠ must go to its Ace pile
  assert.match(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'tab', i: 1 } }), /Ace pile/);
  assert.strictEqual(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'found' } }), null);
  // Loading someone's pile: same suit, one up or down.
  S.players[1].waste = [13 + 4]; // 5♥
  S.up = 13 + 5; // 6♥
  assert.strictEqual(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'opp', p: 1 } }), null);
  S.up = 26 + 4; // 5♦: same number, only with the "equal" rule
  assert.ok(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'opp', p: 1 } }));
  S.opts.equal = true;
  assert.strictEqual(CP.check(S, 0, { t: 'move', from: { z: 'up' }, to: { z: 'opp', p: 1 } }), null);
  // Turning your pile over keeps its order: the first card you put down comes up first.
  S.up = null; S.players[0].stock = []; S.players[0].waste = [10, 11, 12];
  assert.strictEqual(CP.apply(S, 0, { t: 'draw' }), null);
  assert.strictEqual(S.up, 10);
}

console.log(`ok: ${games} games, ${timeUps} hit the turn limit, ${Math.round(totalTurns / games)} turns on average, longest turn ${maxSteps} steps`);
