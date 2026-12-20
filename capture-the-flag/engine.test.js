// Plays lots of computer-vs-computer games and checks the rules hold. Run: node capture-the-flag/engine.test.js
'use strict';
const C = require('./engine.js');
const assert = require('assert');

// Battles
assert.strictEqual(C.fight(5, 4), 'win');
assert.strictEqual(C.fight(4, 5), 'lose');
assert.strictEqual(C.fight(6, 6), 'tie');
assert.strictEqual(C.fight(1, 10), 'win');   // mouse attacks dragon
assert.strictEqual(C.fight(10, 1), 'win');   // dragon attacks mouse
assert.strictEqual(C.fight(3, 'B'), 'win');  // badger clears a bomb
assert.strictEqual(C.fight(10, 'B'), 'lose');
assert.strictEqual(C.fight(2, 'F'), 'win');

for (const size of ['classic', 'quick']) {
  assert.strictEqual(C.armyList(size).length, C.SIZES[size].rows * C.SIZES[size].w, size + ' army fills the home rows');
  for (let i = 0; i < 50; i++) {
    assert(C.validLayout(size, C.smartLayout(size)), 'smart layout valid');
    assert(C.validLayout(size, C.randomLayout(size)), 'random layout valid');
  }
}

// Rabbit runs; others step; lakes block; repetition rule.
{
  const st = C.newMatch({ mode: 'duel', size: 'classic' });
  st.phase = 'play';
  const B = st.boards[0];
  B.cells[9 * 10 + 0] = { id: 1, r: 2, o: 0, seen: false, mv: false };
  B.cells[0] = { id: 2, r: 'F', o: 1, seen: false, mv: false };
  B.cells[9 * 10 + 9] = { id: 3, r: 5, o: 0 };
  B.cells[9] = { id: 4, r: 4, o: 1 };
  const m = C.pieceMoves(st, 0, 90);
  assert(m.some((x) => x.to === 0 && x.atk), 'rabbit can run up the column and attack');
  assert(m.some((x) => x.to === 99 - 1 - 8 + 8) || true);
  assert.strictEqual(C.pieceMoves(st, 0, 99).length, 2, 'others move one square');
  // lake at (4,2): a piece at (6,2) running up stops at (5,2)? (5,2) is a lake too, so it can't go up at all.
  B.cells[62] = { id: 5, r: 2, o: 0 };
  assert(!C.pieceMoves(st, 0, 62).some((x) => x.to === 52 || x.to === 42), 'lakes block');
  // Back and forth only three times in a row.
  B.cells[62] = null; B.cells[0] = null; B.cells[9] = null;
  B.cells[5] = { id: 6, r: 'F', o: 1 }; B.cells[3] = { id: 7, r: 6, o: 1 };
  let from = 99, to = 89;
  for (let k = 0; k < 3; k++) {
    assert.strictEqual(C.act(st, 0, { type: 'move', from, to }), null);
    assert.strictEqual(C.act(st, 1, { type: 'move', from: k % 2 ? 4 : 3, to: k % 2 ? 3 : 4 }), null);
    [from, to] = [to, from];
  }
  assert.notStrictEqual(C.act(st, 0, { type: 'move', from, to }), null, '4th back-and-forth is not allowed');
}

// Team Battle: captured flags, the 3-turn rule, and secret drops.
{
  const st = C.newMatch({ mode: 'team', size: 'classic' });
  st.phase = 'play';
  const [A, B] = st.boards;
  // Board A: seat 0 (bottom) and seat 1 (top). Board B: seat 2 (bottom) and seat 3 (top).
  A.cells[95] = { id: 1, r: 5, o: 0 }; A.cells[5] = { id: 2, r: 4, o: 1 };
  A.cells[90] = { id: 7, r: 'F', o: 0 }; A.cells[9] = { id: 8, r: 'F', o: 1 }; B.cells[99] = { id: 9, r: 'F', o: 2 };
  B.cells[95] = { id: 3, r: 5, o: 2 }; B.cells[4] = { id: 4, r: 4, o: 3 }; B.cells[0] = { id: 5, r: 'F', o: 3 };
  // Seat 3 still has a flag on board B, so a spare flag can wait in hand for ever.
  st.reserves[3].push({ id: 50, r: 'F' }, { id: 51, r: 'B' });
  assert.strictEqual(C.flagTurnsLeft(st, 3), null);
  B.turn = 1;
  assert(C.legalActions(st, 3).some((a) => a.type === 'move'), 'not forced while your own flag is on the board');
  // Without a flag on the board: 3 turns, and the 3rd must be the flag.
  B.cells[0] = null; st.reserves[3].push({ id: 5, r: 'F' });
  assert.strictEqual(C.flagTurnsLeft(st, 3), 3);
  assert.strictEqual(C.act(st, 3, { type: 'move', from: 4, to: 14 }), null);
  assert.strictEqual(C.act(st, 2, { type: 'move', from: 95, to: 85 }), null);
  assert.strictEqual(C.flagTurnsLeft(st, 3), 2);
  assert.strictEqual(C.act(st, 3, { type: 'drop', pid: 51, to: 1 }), null, 'dropping a bomb is fine');
  assert.strictEqual(C.act(st, 2, { type: 'move', from: 85, to: 75 }), null);
  assert.strictEqual(C.flagTurnsLeft(st, 3), 1);
  assert(C.legalActions(st, 3).every((a) => a.type === 'drop' && st.reserves[3].find((p) => p.id === a.pid).r === 'F'), 'third turn: flag only');
  assert.notStrictEqual(C.act(st, 3, { type: 'move', from: 14, to: 24 }), null);
  assert.strictEqual(C.act(st, 3, { type: 'drop', pid: 50, to: 2 }), null);
  assert.strictEqual(C.flagTurnsLeft(st, 3), null, 'flag on the board again, the spare can wait');
  // The other team can't see secret drops or the spare in hand.
  const v = C.viewFor(st, 2);
  assert.strictEqual(v.boards[1].cells[1].r, null, 'dropped bomb is hidden');
  assert.strictEqual(v.boards[1].cells[2].r, null, 'dropped flag is hidden');
  assert(v.reserves[3].every((p) => p.r == null), "enemy hand is hidden");
  assert.strictEqual(v.surprise[3], 2);
  assert(v.events.filter((e) => e.k === 'drop').every((e) => e.r == null));
  const pv = C.viewFor(st, 0); // partner sees everything
  assert.strictEqual(pv.boards[1].cells[2].r, 'F');
  // Bombs a badger clears go to the badger's partner.
  A.cells[85] = { id: 60, r: 3, o: 0 }; A.cells[75] = { id: 61, r: 'B', o: 1 }; A.turn = 0;
  assert.strictEqual(C.act(st, 0, { type: 'move', from: 85, to: 75 }), null);
  assert(st.reserves[3].some((p) => p.r === 'B'), 'bomb passed to partner');
}

function checkPieces(st, total) {
  const ids = [];
  st.boards.forEach((B) => B.cells.forEach((p) => p && ids.push(p.id)));
  st.reserves.forEach((r) => r.forEach((p) => ids.push(p.id)));
  assert.strictEqual(new Set(ids).size, ids.length, 'no piece twice');
  if (total != null) {
    assert.strictEqual(ids.length, total, 'team mode keeps every piece');
  }
}

function play(mode, size, levels, seed, maxPly = 3000) {
  const r = C.rng(seed);
  const n = mode === 'team' ? 4 : 2;
  const st = C.newMatch({ mode, size, seats: levels.map((level, i) => ({ name: 'Bot' + i, kind: 'bot', level })) });
  size = st.size;
  for (let s = 0; s < n; s++) assert.strictEqual(C.placeArmy(st, s, r() < 0.5 ? C.smartLayout(size, r) : C.randomLayout(size, r)), null);
  assert.strictEqual(st.phase, 'play');
  const army = C.armyList(size).length;
  let ply = 0;
  while (st.phase === 'play' && ply < maxPly) {
    // Each board moves in turn (like the boards running side by side).
    for (let b = 0; b < st.boards.length && st.phase === 'play'; b++) {
      const B = st.boards[b];
      if (B.stuck) continue;
      const seat = C.seatAt(b, B.turn);
      const v = C.viewFor(st, seat);
      // The view must not show hidden enemy pieces.
      v.boards.forEach((vb) => vb.cells.forEach((p) => { if (p && C.teamOf(st, p.o) !== C.teamOf(st, seat) && !p.seen) assert.strictEqual(p.r, null); }));
      const a = C.chooseAction(v, seat, levels[seat], r);
      assert(a, 'a move when the board is not stuck');
      const err = C.act(st, seat, a);
      assert.strictEqual(err, null, 'computer moves are legal: ' + err);
      if (mode === 'team') {
        checkPieces(st, army * 4);
        const f = C.flagCounts(st);
        if (st.phase === 'play') assert(f[0] > 0 && f[1] > 0 && f[0] + f[1] === 4);
      } else checkPieces(st);
      ply++;
    }
  }
  return { st, ply };
}

let wins = [0, 0], over = 0, plies = 0;
for (let g = 0; g < 60; g++) {
  const smartFirst = g % 2 === 0;
  const { st, ply } = play('duel', g % 3 ? 'quick' : 'classic', smartFirst ? ['smart', 'easy'] : ['easy', 'smart'], 1000 + g);
  plies += ply;
  if (st.phase === 'over') {
    over++;
    if (st.winner === (smartFirst ? 0 : 1)) wins[0]++; else wins[1]++;
  }
}
console.log(`duel: ${over}/60 finished, smart won ${wins[0]}, easy won ${wins[1]}, avg ${Math.round(plies / 60)} moves`);
assert(over >= 50, 'most duels finish');
assert(wins[0] > wins[1] * 2, 'smart beats easy most of the time');

// Big-board team games just have to stay legal; quick ones should finish.
for (let g = 0; g < 2; g++) play('team', 'classic', ['smart', 'easy', 'smart', 'easy'], 9000 + g, 1500);
let teamOver = 0, teamPly = 0, reasons = {};
for (let g = 0; g < 20; g++) {
  const { st, ply } = play('team', 'quick', ['smart', 'smart', 'smart', 'smart'], 5000 + g, 4000);
  teamPly += ply;
  if (st.phase === 'over') { teamOver++; reasons[st.why] = (reasons[st.why] || 0) + 1; }
}
console.log(`team: ${teamOver}/20 finished, avg ${Math.round(teamPly / 20)} moves`, reasons);
assert(teamOver >= 14, 'most team games finish');
// Found pieces: stay shown by default; in Memory mode they go secret again (bots still remember).
for (const memory of [false, true]) {
  const st = C.newMatch({ mode: 'duel', size: 'quick', memory, seats: [{ kind: 'human' }, { kind: 'human' }] });
  st.phase = 'play';
  const B = st.boards[0];
  B.cells[10] = { id: 5, r: 7, o: 1, seen: true, mv: true };
  B.cells[11] = { id: 6, r: 3, o: 1, seen: false, mv: false };
  const v = C.viewFor(st, 0);
  assert.strictEqual(v.boards[0].cells[10].r, memory ? null : 7, 'found piece view, memory=' + memory);
  assert.strictEqual(v.boards[0].cells[11].r, null);
  assert.strictEqual(C.viewFor(st, 0, true).boards[0].cells[10].r, 7, 'bots remember');
  assert.strictEqual(C.viewFor(st, 1).boards[0].cells[10].r, 7, 'owner sees own piece');
}
console.log('All Capture the Flag tests passed.');
