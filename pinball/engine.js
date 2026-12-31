// 🕹️ Pinball: the table, the ball physics and the rules. No drawing and no page here (game.js does that), so the tests can play it.
// The table is W × H units with y going down. The physics runs in small fixed steps (STEP), so a fast ball never jumps through a wall:
// at the top speed (VMAX) a ball moves about 3 units a step, much less than its radius.
export const W = 400, H = 740, R = 10;
export const STEP = 1 / 720, GRAVITY = 1050, VMAX = 2300;
export const BALLS = 3, SAVE_SECS = 8;
export const LANE_X = 352, PLUNGER_Y = 726, PULL = 34;               // the launch lane is right of LANE_X; the plunger rests at PLUNGER_Y
export const POINTS = { bumper: 100, sling: 20, lane: 300, lanes: 1000, target: 250, word: 5000, hole: 1500, loop: 1000 };

// ---------------------------------------------------------------- the table
const seg = (ax, ay, bx, by, k = 'wall', o = {}) => ({ ax, ay, bx, by, r: 0, e: .45, k, ...o });
function build() {
  const walls = [];
  walls.push(seg(12, H + 40, 12, 200));                               // left side
  const N = 56;                                                       // the top: a half circle from the left wall to the right wall
  for (let i = 0; i < N; i++) {
    const a1 = Math.PI + (i / N) * Math.PI, a2 = Math.PI + ((i + 1) / N) * Math.PI;
    walls.push(seg(200 + 188 * Math.cos(a1), 200 + 188 * Math.sin(a1), 200 + 188 * Math.cos(a2), 200 + 188 * Math.sin(a2), 'wall', { e: .35 }));
  }
  walls.push(seg(388, 200, 388, H + 40));                             // right side
  walls.push(seg(LANE_X, H + 40, LANE_X, 252, 'wall', { r: 3 }));     // the launch lane's inside wall
  { // a one-way gate at the top of the lane: the ball goes out into the table, and can't fall back in
    const g = seg(LANE_X, 252, 388, 214, 'gate', { r: 2, e: .3 }); const dx = g.bx - g.ax, dy = g.by - g.ay, L = Math.hypot(dx, dy);
    g.nx = dy / L; g.ny = -dx / L; if (g.nx > 0) { g.nx = -g.nx; g.ny = -g.ny; } walls.push(g);
  }
  walls.push(seg(12, 540, 90, 622, 'wall', { r: 3 }), seg(LANE_X, 540, 274, 622, 'wall', { r: 3 }));   // the guides down to the flippers
  // the slingshots: a triangle above each flipper; its long side kicks
  const sl = (A, B, C, side) => { walls.push(seg(...A, ...B, 'wall', { r: 3 }), seg(...B, ...C, 'wall', { r: 3 }), seg(...A, ...C, 'sling', { r: 3, e: .6, side })); };
  sl([48, 450], [48, 534], [86, 574], 0); sl([316, 450], [316, 534], [278, 574], 1);
  // the top lanes: 4 little posts make 3 lanes
  for (const x of [112, 160, 208, 256]) walls.push(seg(x, 64, x, 104, 'post', { r: 4, e: .5 }));
  // the letter targets: 3 down the left side and 3 down the right
  const targets = [];
  for (const [i, y] of [292, 340, 388].entries()) targets.push(seg(25, y, 25, y + 30, 'target', { r: 5, e: .5, i }));
  for (const [i, y] of [292, 340, 388].entries()) targets.push(seg(339, y, 339, y + 30, 'target', { r: 5, e: .5, i: i + 3 }));
  const bumpers = [{ x: 128, y: 236, r: 24, i: 0 }, { x: 236, y: 236, r: 24, i: 1 }, { x: 182, y: 318, r: 24, i: 2 }];
  const lanes = [136, 184, 232].map((x, i) => ({ x, y: 86, r: 14, i }));
  const hole = { x: 300, y: 168, r: 16 };
  const flippers = [
    { side: 0, px: 100, py: 636, len: 66, r: 8, rest: .52, up: -.5 },
    { side: 1, px: 264, py: 636, len: 66, r: 8, rest: Math.PI - .52, up: Math.PI + .5 },
  ];
  for (const f of flippers) { f.a = f.rest; f.w = 0; f.on = false; }
  return { walls, targets, bumpers, lanes, hole, flippers };
}
export const TABLE = build();   // the shapes, for drawing (game.js); each game gets its own copy to play on

// ---------------------------------------------------------------- collisions
// Push the ball out of a rounded line (a "capsule") and bounce it. sv gives the surface's own speed at a point (a moving flipper).
// Returns how hard the ball hit (its speed into the surface), or -1 when it wasn't touching.
function hitSeg(b, s, sv) {
  const dx = s.bx - s.ax, dy = s.by - s.ay, L2 = dx * dx + dy * dy;
  let t = L2 ? ((b.x - s.ax) * dx + (b.y - s.ay) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = s.ax + dx * t, qy = s.ay + dy * t, rr = R + s.r;
  let nx = b.x - qx, ny = b.y - qy; const d2 = nx * nx + ny * ny;
  if (d2 >= rr * rr) return -1;
  let d = Math.sqrt(d2);
  if (d < 1e-6) { const L = Math.sqrt(L2) || 1; nx = -dy / L; ny = dx / L; d = 1; } else { nx /= d; ny /= d; }
  b.x = qx + nx * rr; b.y = qy + ny * rr;
  const [svx, svy] = sv ? sv(qx, qy) : [0, 0];
  let rvx = b.vx - svx, rvy = b.vy - svy; const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  const e = -vn < 30 ? 0 : s.e;                                       // a ball just resting doesn't jiggle
  rvx -= (1 + e) * vn * nx; rvy -= (1 + e) * vn * ny;
  if (-vn > 60) { const tx = -ny, ty = nx, vt = rvx * tx + rvy * ty; rvx -= vt * .06 * tx; rvy -= vt * .06 * ty; }
  b.vx = rvx + svx; b.vy = rvy + svy;
  return -vn;
}
function hitCircle(b, c) {
  let nx = b.x - c.x, ny = b.y - c.y; const rr = R + c.r, d2 = nx * nx + ny * ny;
  if (d2 >= rr * rr) return -1;
  const d = Math.sqrt(d2) || 1e-6; nx /= d; ny /= d; b.x = c.x + nx * rr; b.y = c.y + ny * rr;
  const vn = b.vx * nx + b.vy * ny, out = Math.max(-vn * .6, 0) + 460;  // a pop bumper always kicks back
  b.vx += (out - vn) * nx; b.vy += (out - vn) * ny;
  return Math.max(0, -vn);
}

// ---------------------------------------------------------------- one table with its balls, moving
export class Table {
  constructor() {
    const t = build(); Object.assign(this, t);
    this.balls = []; this.plungerY = PLUNGER_Y; this.t = 0; this.acc = 0; this.ev = []; this.next = 1;
  }
  addBall(x = 370, y = PLUNGER_Y - R) { const b = { id: this.next++, x, y, vx: 0, vy: 0, held: 0, cool: {}, inside: {}, slow: 0 }; this.balls.push(b); return b; }
  flip(side, on) { this.flippers[side].on = on; }
  onPlunger(b) { return b.x > LANE_X && b.y > this.plungerY - R - 4 && Math.abs(b.vy) < 80 && b.y < this.plungerY + 2; }
  launch(power) {   // power 0 to 1; returns the balls that went
    const gone = [];
    for (const b of this.balls) if (b.x > LANE_X && b.y > PLUNGER_Y - R - 60 && b.vy > -80) { b.y = Math.min(b.y, PLUNGER_Y - R); b.vy = -(1180 + 620 * power); b.vx = 0; gone.push(b); }
    this.plungerY = PLUNGER_Y; return gone;
  }
  // run the physics for dt seconds (any amount: it is cut into fixed steps). Returns what happened, as a list of events.
  step(dt) {
    this.acc += Math.min(dt, .05); this.ev = [];
    while (this.acc >= STEP) { this.acc -= STEP; this.tick(STEP); }
    return this.ev;
  }
  emit(k, b, o) { this.ev.push({ k, ball: b, ...o }); }
  cooled(b, key, secs) { if ((b.cool[key] || 0) > this.t) return false; b.cool[key] = this.t + secs; return true; }
  tick(dt) {
    this.t += dt;
    for (const f of this.flippers) {   // flippers swing up fast and fall back a little slower
      const want = f.on ? f.up : f.rest, sp = f.on ? 30 : 17, d = Math.max(-sp * dt, Math.min(sp * dt, want - f.a));
      f.w = d / dt; f.a += d;
    }
    const BS = this.balls;
    for (const b of BS) {
      if (b.held > 0) { b.held -= dt; b.x = this.hole.x; b.y = this.hole.y; b.vx = b.vy = 0;
        if (b.held <= 0) { b.held = 0; b.vx = -250 - Math.random() * 120; b.vy = 330; b.cool.hole = this.t + .8; this.emit('eject', b); } continue; }
      b.vy += GRAVITY * dt;
      const sp = Math.hypot(b.vx, b.vy); if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      // walls, posts and the gate
      for (const s of this.walls) {
        if (s.k === 'gate' && (b.x - s.ax) * s.nx + (b.y - s.ay) * s.ny <= 0) continue;   // coming up the lane: the gate lets it by
        const hit = hitSeg(b, s);
        if (hit > 40 && s.k === 'sling') {   // the slingshot kicks the ball away
          const dx = s.bx - s.ax, dy = s.by - s.ay, L = Math.hypot(dx, dy); let nx = dy / L, ny = -dx / L; if (nx * (182 - s.ax) + ny * (400 - s.ay) < 0) { nx = -nx; ny = -ny; }
          const vn = b.vx * nx + b.vy * ny; if (vn < 520) { b.vx += (520 - vn) * nx; b.vy += (520 - vn) * ny; }
          if (this.cooled(b, 'sl' + s.side, .1)) this.emit('sling', b, { side: s.side });
        } else if (hit > 90 && this.cooled(b, 'w', .05)) this.emit('wall', b, { hit });
      }
      for (const s of this.targets) { const hit = hitSeg(b, s); if (hit > 70 && this.cooled(b, 't' + s.i, .3)) this.emit('target', b, { i: s.i }); }
      // the lane floor: the plunger
      if (b.x > LANE_X - 2) hitSeg(b, { ax: LANE_X, ay: this.plungerY, bx: 388, by: this.plungerY, r: 0, e: .1 });
      // flippers
      for (const f of this.flippers) {
        const s = { ax: f.px, ay: f.py, bx: f.px + f.len * Math.cos(f.a), by: f.py + f.len * Math.sin(f.a), r: f.r, e: .25 };
        const hit = hitSeg(b, s, (qx, qy) => [-f.w * (qy - f.py), f.w * (qx - f.px)]);
        if (hit > 120 && this.cooled(b, 'f' + f.side, .08)) this.emit('flipperHit', b, { side: f.side, hit });
      }
      for (const c of this.bumpers) if (hitCircle(b, c) >= 0 && this.cooled(b, 'b' + c.i, .07)) this.emit('bumper', b, { i: c.i });
      // things the ball rolls over
      for (const l of this.lanes) {
        const inn = Math.hypot(b.x - l.x, b.y - l.y) < l.r; if (inn && !b.inside['l' + l.i]) this.emit('lane', b, { i: l.i }); b.inside['l' + l.i] = inn;
      }
      if (b.x < 64 && b.y > 140 && b.y < 240 && b.vy < -300 && this.cooled(b, 'loop', 1.5)) this.emit('loop', b);
      if (Math.hypot(b.x - this.hole.x, b.y - this.hole.y) < 13 && (b.cool.hole || 0) < this.t) { b.held = 1; b.x = this.hole.x; b.y = this.hole.y; b.vx = b.vy = 0; this.emit('hole', b); }
    }
    // balls bounce off each other (more than one in play: multiball)
    for (let i = 0; i < BS.length; i++) for (let j = i + 1; j < BS.length; j++) {
      const a = BS[i], c = BS[j]; if (a.held || c.held) continue; let nx = c.x - a.x, ny = c.y - a.y; const d = Math.hypot(nx, ny);
      if (d >= 2 * R || d < 1e-6) continue; nx /= d; ny /= d; const p = (2 * R - d) / 2; a.x -= nx * p; a.y -= ny * p; c.x += nx * p; c.y += ny * p;
      const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (vn < 0) { const k = -vn * .95; a.vx -= k * nx; a.vy -= k * ny; c.vx += k * nx; c.vy += k * ny; }
    }
    // gone down the middle, or (should never happen) out of the table
    for (const b of [...BS]) {
      const out = !(b.x > -20 && b.x < W + 20 && b.y > -60) || !Number.isFinite(b.x + b.y + b.vx + b.vy);
      if (b.y > H + 2 * R || out) { this.balls = this.balls.filter((q) => q !== b); this.emit(out ? 'lost' : 'drain', b); }
    }
  }
  // the flipper's tip and base, for drawing
  flipperEnds(f) { return [f.px, f.py, f.px + f.len * Math.cos(f.a), f.py + f.len * Math.sin(f.a)]; }
}

// ---------------------------------------------------------------- the rules
// Missions come in order and get bigger each time round. Each kind of mission has its words in the theme (themes.js).
export const MISSIONS = [['bumper', 8], ['lanes', 1], ['target', 3], ['hole', 1], ['loop', 1], ['word', 1]];
export function mission(n) { const [k, c] = MISSIONS[n % MISSIONS.length], round = Math.floor(n / MISSIONS.length); return { k, n: Math.ceil(c * (1 + round * .5)) }; }

// One game: 3 balls, a score, missions. Events for the page (sounds, words, sparkles) come back from step() as { k, ... }.
export class Pinball {
  constructor({ practice = false, balls = BALLS } = {}) {
    this.T = new Table(); this.practice = practice; this.score = 0; this.ball = 1; this.balls = balls; this.mult = 1;
    this.lanesLit = [false, false, false]; this.letters = [false, false, false, false, false, false];
    this.done = 0; this.m = mission(0); this.prog = 0; this.extraGiven = false; this.over = false;
    this.saveUntil = 0; this.charge = 0; this.plunging = false; this.auto = []; this.out = [];
    this.wasLaunched = false; this.time = 0; this.hits = 0; this.flips = 0; this.newBall();
  }
  get t() { return this.T.t; }
  get ready() { return this.T.balls.some((b) => this.T.onPlunger(b)) && !this.auto.length; }
  get saving() { return this.practice || this.saveUntil > this.t; }
  newBall() { this.T.addBall(); this.wasLaunched = false; }
  say(k, o) { this.out.push({ k, ...o }); }
  add(p, why, b) { const n = p * this.mult; this.score += n; if (b) this.say('points', { n, x: b.x, y: b.y, why }); return n; }
  flip(side, on) {
    if (this.over || this.T.flippers[side].on === on) return; this.T.flip(side, on);
    if (on) { this.flips++; this.say('flip', { side }); if (!this.lanesLit.every(Boolean)) { const L = this.lanesLit; this.lanesLit = side ? [L[2], L[0], L[1]] : [L[1], L[2], L[0]]; } }   // the lit lanes move along, so you can line them up
  }
  plunge(on) {
    if (this.over) return;
    if (on && !this.plunging && this.ready) { this.plunging = true; this.charge = 0; }
    if (!on && this.plunging) { this.plunging = false; this.fire(this.charge); }
  }
  fire(power) {
    const went = this.T.launch(power); this.charge = 0;
    if (went.length) { this.say('launch', { power }); if (!this.wasLaunched) { this.wasLaunched = true; this.saveUntil = Math.max(this.saveUntil, this.t + SAVE_SECS); } }
  }
  progress(k, n = 1) {
    if (this.m.k !== k) return; this.prog += n; this.say('progress');
    if (this.prog < this.m.n) return;
    this.done++; const bonus = 2500 * this.done; this.score += bonus; this.say('mission', { done: this.done, bonus });
    if (this.done === 4 && !this.extraGiven && !this.practice) { this.extraGiven = true; this.balls++; this.say('extra'); }
    if (this.done % 3 === 0) this.multiball(2);
    this.m = mission(this.done); this.prog = 0;
  }
  multiball(n) { this.say('multi'); this.saveUntil = Math.max(this.saveUntil, this.t + 10); for (let i = 0; i < n; i++) this.auto.push(this.t + .4 + i * .9); }
  step(dt) {
    if (this.over) return this.flush();
    this.time += Math.min(dt, .05);
    if (this.plunging) { this.charge = Math.min(1, this.charge + dt / 1.1); this.T.plungerY = PLUNGER_Y + PULL * this.charge; }
    // balls that launch by themselves (a saved ball, multiball)
    if (this.auto.length && this.auto[0] <= this.t) {
      const lane = this.T.balls.find((b) => b.x > LANE_X && b.y > 560);
      if (!lane) this.T.addBall(370, PLUNGER_Y - R);
      else if (this.T.onPlunger(lane)) { this.auto.shift(); const went = this.T.launch(.45 + Math.random() * .4); if (went.length) this.say('launch', { power: .6 }); }
    }
    for (const e of this.T.step(dt)) this.event(e);
    this.unstick(dt);
    return this.flush();
  }
  flush() { const o = this.out; this.out = []; return o; }
  event(e) {
    const b = e.ball;
    switch (e.k) {
      case 'bumper': this.hits++; this.add(POINTS.bumper, 'bumper', b); this.say('bumper', e); this.progress('bumper'); break;
      case 'sling': this.add(POINTS.sling, null, b); this.say('sling', e); break;
      case 'target': this.hits++; this.add(POINTS.target, 'target', b); this.say('target', e); if (!this.letters[e.i]) { this.letters[e.i] = true; this.progress('target'); }
        if (this.letters.every(Boolean)) { this.letters = this.letters.map(() => false); this.add(POINTS.word, 'word', b); this.say('word'); this.progress('word'); } break;
      case 'lane': this.add(POINTS.lane, 'lane', b); this.say('lane', e); this.lanesLit[e.i] = true;
        if (this.lanesLit.every(Boolean)) { this.lanesLit = [false, false, false]; this.add(POINTS.lanes, 'lanes', b); if (this.mult < 5) this.mult++; this.say('mult', { mult: this.mult }); this.progress('lanes'); } break;
      case 'hole': this.hits++; this.add(POINTS.hole, 'hole', b); this.say('hole', e); this.progress('hole'); break;
      case 'eject': this.say('eject', e); break;
      case 'loop': this.add(POINTS.loop, 'loop', b); this.say('loop', e); this.progress('loop'); break;
      case 'wall': this.say('wall', e); break;
      case 'flipperHit': this.say('flipperHit', e); break;
      case 'lost': this.T.addBall(); this.say('lost'); break;   // a bug put a ball outside the table: it comes back to the plunger, free
      case 'drain': this.drained(); break;
    }
  }
  drained() {
    const live = this.T.balls.length + this.auto.length;
    if (this.saving) { this.say('save'); this.auto.push(this.t + .8); return; }
    if (live > 0) { this.say('drain1'); return; }   // still a ball in play (multiball ending)
    this.say('drain'); this.mult = 1;
    if (this.ball >= this.balls) { this.over = true; this.flip(0, false); this.flip(1, false); this.say('over', { score: this.score }); return; }
    this.ball++; this.newBall(); this.say('ball', { ball: this.ball });
  }
  // a ball that has stopped somewhere (it shouldn't, but just in case) gets a little nudge
  unstick(dt) {
    for (const b of this.T.balls) {
      const sp = Math.hypot(b.vx, b.vy), lane = b.x > LANE_X, near = this.T.flippers.some((f) => f.on && Math.hypot(b.x - f.px, b.y - f.py) < f.len + 30);
      if (sp < 15 && !b.held && !lane && !near) b.slow += dt; else b.slow = 0;
      if (b.slow > 2.5) { b.slow = 0; b.vy = -520; b.vx = (Math.random() - .5) * 400; this.say('nudge'); }
    }
  }
}
