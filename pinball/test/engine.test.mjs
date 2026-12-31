// node pinball/test/engine.test.mjs: the table works (every launch reaches the table, a flip sends the ball up high, no ball ever
// leaves the table, games end) and every theme has all its words. Takes about half a minute.
import assert from 'node:assert/strict';
import { Table, Pinball, LANE_X, MISSIONS, mission } from '../engine.js';
import { THEMES } from '../themes.js';

// 1. every launch, soft or hard, gets out of the lane and into the table
for (let p = 0; p <= 1.001; p += .1) {
  const T = new Table(), b = T.addBall(); for (let i = 0; i < 60; i++) T.step(1 / 60);
  assert.equal(T.launch(p).length, 1, 'the ball sits on the plunger');
  let out = false; for (let i = 0; i < 180 && !out; i++) { T.step(1 / 60); out = b.x < LANE_X - 15; }
  assert.ok(out, `a launch at ${p.toFixed(1)} reaches the table`);
}
// 2. a ball falling onto a flipper, flipped at the right moment, goes up past the bumpers
for (const side of [0, 1]) {
  const tops = [];
  for (let k = 0; k < 40; k++) {
    const T = new Table(), f = T.flippers[side], b = T.addBall(f.px + (side ? -42 : 42), f.py - 90); for (let i = 0; i < k; i++) T.step(1 / 60);
    T.flip(side, true); let top = 999; for (let i = 0; i < 120; i++) { T.step(1 / 60); top = Math.min(top, b.y); } tops.push(top);
  }
  const good = tops.filter((y) => y < 330).length;
  assert.ok(good >= 5, `a well-timed flip sends the ball up the table (side ${side}: ${good} of 40 timings, best ${Math.round(Math.min(...tops))})`);
}
// 3. whole games by a computer player: nothing leaves the table, nothing gets stuck for long, every game ends
let lost = 0, nudges = 0, games = 0, missions = 0;
for (const skill of [0, .5, .8]) for (let g = 0; g < 3; g++) {
  const P = new Pinball(), held = [0, 0], cd = [0, 0]; let t = 0;
  while (!P.over && t < 600) {
    if (P.ready) { P.plunge(true); for (let i = 0; i < 10 + 40 * Math.random(); i++) P.step(1 / 60); P.plunge(false); }
    for (const side of [0, 1]) {
      const f = P.T.flippers[side]; cd[side] -= 1 / 60;
      const near = P.T.balls.some((b) => { const dx = b.x - f.px, dy = b.y - f.py; return b.vy > 20 && dy > -40 && dy < 30 && (side ? dx < 10 && dx > -80 : dx > -10 && dx < 80); });
      if (near && cd[side] <= 0 && Math.random() < skill) { held[side] = .18; cd[side] = .45; }
      held[side] -= 1 / 60; P.flip(side, held[side] > 0);
    }
    for (const e of P.step(1 / 60)) { if (e.k === 'lost') lost++; if (e.k === 'nudge') nudges++; }
    t += 1 / 60;
  }
  if (!skill) assert.ok(P.over, 'a game with no flips ends'); games++; missions += P.done;
  for (const b of P.T.balls) assert.ok(b.x > 0 && b.x < 400 && b.y < 760, 'balls stay on the table');
}
assert.equal(lost, 0, 'no ball ever left the table');
assert.ok(nudges <= games, `balls almost never stop (${nudges} nudges in ${games} games)`);
assert.ok(missions > 0, 'missions get done');
// 4. every theme has every word, picture and sound it needs
const KINDS = new Set(MISSIONS.map(([k]) => k));
for (const th of THEMES) {
  for (const k of KINDS) assert.equal(typeof th.missions[k](1), 'string', `${th.id} mission ${k}`);
  for (const k of ['launch', 'save', 'multi', 'extra', 'word', 'hole', 'loop', 'drain', 'nudge']) assert.ok(th.say[k], `${th.id} says ${k}`);
  assert.ok(th.say.mult(2) && th.say.ball(2)); assert.equal(th.word.length, 6, `${th.id}: a 6-letter word`); assert.equal(th.bumpers.length, 3);
  assert.equal(th.snd.notes.length, 6); assert.ok(th.ranks.length >= 6);
}
assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length, 'theme ids are different');
assert.ok(mission(6).n > mission(0).n, 'missions get bigger the second time round');
console.log(`ok: ${games} test games, ${missions} missions, ${nudges} nudges`);
