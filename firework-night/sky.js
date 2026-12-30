// 🎆 Firework Night's sky: the sparks, smoke, glow, water and sounds. fire([t, x, y, kind, color, size]) sets one off.
// Sparks fly like real ones: shot out fast, slowed by the air, then falling. They're drawn into two see-through layers
// that fade by themselves, one fast (short streaks) and one slowly (the long gold tails of a willow), then blurred for glow.
import { K, L0, isLetter, isFinale, LETTERS, KINDS, COLORS, RAINBOW, PICTURES, finale, wordLines, letterKind } from './engine.js';
import { paintScene } from './places.js';
import { loud } from '../pinochle/js/loud.js';
const TAU = Math.PI * 2, R = Math.random, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), GOLD = '#ffb347', WHITE = '#fff6e6';
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---- letters as points: write one big and take dots from it ----
const letterCache = {};
function letterPoints(ch) {
  if (letterCache[ch]) return letterCache[ch]; const c = cv(120, 120), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 118px Fredoka,ui-rounded,system-ui,sans-serif'; x.fillText(ch, 60, 66);
  const d = x.getImageData(0, 0, 120, 120).data, on = (a, b) => a >= 0 && b >= 0 && a < 120 && b < 120 && d[(b * 120 + a) * 4 + 3] > 110, P = [];
  for (let b = 3; b < 120; b += 7) for (let a = 3; a < 120; a += 7) if (on(a, b)) P.push([(a - 60) / 46, (b - 60) / 46, on(a - 7, b) && on(a + 7, b) && on(a, b - 7) && on(a, b + 7) ? 1 : 0]);
  return (letterCache[ch] = P);
}
const picCache = {}, picture = (k) => (isLetter(k) ? letterPoints(LETTERS[k - L0]) : (picCache[k] ||= PICTURES[KINDS[k][0]]()));

// ---- sounds: everything is made here, no sound files ----
export class Sound {
  constructor() { this.on = true; this.mix = false; this.last = []; this.recent = {}; }
  // at most n sounds of one kind in ms: in a huge finale the rest would only cost the device and add nothing you can hear
  room(key, n, ms) { const now = performance.now(), l = (this.recent[key] ||= []); while (l.length && now - l[0] > ms) l.shift(); if (l.length >= n) return false; l.push(now); return true; }
  wake() {
    loud(this.mix); try {
      if (!this.ac) {
        const a = this.ac = new (window.AudioContext || window.webkitAudioContext)(), sr = a.sampleRate; this.out = a.createDynamicsCompressor(); this.out.threshold.value = -16; this.out.ratio.value = 8; this.vol = a.createGain(); this.vol.gain.value = .9; this.out.connect(this.vol).connect(a.destination);
        this.noise = a.createBuffer(1, sr * 2, sr); const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = R() * 2 - 1;
        const len = sr * 2.4, ir = a.createBuffer(2, len, sr); for (const ch of [0, 1]) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const u = i / len; lp += (R() * 2 - 1 - lp) * (.32 - .28 * u); d[i] = lp * (1 - u) ** 3 * (i < sr * .05 ? .2 : 1); } }   // the echo off the hills
        this.hall = a.createConvolver(); this.hall.buffer = ir; const g = a.createGain(); g.gain.value = .75; this.hall.connect(g).connect(this.out);
      }
      if (this.ac.state !== 'running') this.ac.resume().catch(() => {});
    } catch (e) { /* no sound here */ }
  }
  hush(on) { this.on = on; if (this.vol) this.vol.gain.setTargetAtTime(on ? .9 : 0, this.ac.currentTime, .02); }
  stop() { if (this.vol) { this.vol.gain.cancelScheduledValues(0); this.vol.gain.setValueAtTime(0, this.ac.currentTime); if (this.on) this.vol.gain.setTargetAtTime(.9, this.ac.currentTime + .25, .1); } }
  hiss({ at = 0, d, v, type = 'lowpass', f0, f1 = f0, q = .7, pan = 0, wet = .4, attack = .002 }) {
    const a = this.ac; if (!a || !this.on || a.state !== 'running') return; const t = a.currentTime + at, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), p = a.createStereoPanner?.() || a.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + d); if (p.pan) p.pan.value = pan; s.connect(f).connect(g).connect(p); p.connect(this.out);
    if (wet) { const w = a.createGain(); w.gain.value = wet; p.connect(w).connect(this.hall); } s.start(t, R() * 1.5); s.stop(t + d + .05);
  }
  tone({ at = 0, d, v, f0, f1, type = 'sine', attack = .004 }) { const a = this.ac; if (!a || !this.on || a.state !== 'running') return; const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(this.out); o.start(t); o.stop(t + d + .05); }
  lift(pan, whistle) { if (!this.room('lift', 6, 500)) return; this.hiss({ d: .22, v: .3, f0: 420, f1: 120, pan, wet: .25 }); this.hiss({ d: .9, v: .035, type: 'bandpass', f0: 900, f1: 2600, q: 2, pan, attack: .2, wet: .1 }); if (whistle) this.tone({ d: 1, v: .035, f0: 700, f1: 2300, attack: .15 }); }
  boom(size, pan) {
    if (!this.room('boom', 9, 700)) return; const now = performance.now(); this.last = this.last.filter((t) => now - t < 700); this.last.push(now); const v = [.5, .75, 1][size] / (1 + this.last.length * .12), at = .1 + size * .03;
    this.hiss({ at, d: .05, v: v * .5, type: 'highpass', f0: 1400, pan, wet: .2 }); this.hiss({ at, d: .5 + size * .28, v: v * 1.25, f0: 1500 - size * 250, f1: 70, pan, wet: .8 }); this.tone({ at, d: .35 + size * .2, v: v * .85, f0: 125 - size * 18, f1: 34 });
  }
  crackle(n, over, pan, v = .16) { if (!this.room('crackle', 4, 900)) return; for (let i = 0; i < n; i++) this.hiss({ at: .12 + (R() + R()) * over / 2, d: .012 + R() * .03, v: v * (.4 + R()), type: 'bandpass', f0: 2200 + R() * 4200, q: 1, pan, wet: .12 }); }
}

export class Sky {
  constructor(canvas, sound) { this.c = canvas; this.x = canvas.getContext('2d', { alpha: false }); this.snd = sound; this.t = 0; this.P = []; this.S = []; this.smoke = []; this.flash = []; this.em = []; this.queue = []; this.todo = []; this.q = 1; this.slow = 0; this.scene = 0; this.puffs = {}; this.cap = 5200; this.pool = []; this.size(); }
  size() {
    const d = Math.min(devicePixelRatio || 1, 1.5), w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight; this.d = d; this.W = this.c.width = Math.round(w * d); this.H = this.c.height = Math.round(h * d);
    this.u = Math.min(this.W, this.H * 1.15); this.ground = Math.round(this.H * .77); this.fast = cv(this.W, this.ground); this.long = cv(this.W, this.ground); this.mid = cv(this.W / 2.4, this.ground / 2.4); this.mx = this.mid.getContext('2d', { alpha: false }); this.small = cv(this.W / 5.5, this.ground / 5.5); this.tiny = cv(this.W / 16, this.ground / 16);
    this.fx = this.fast.getContext('2d', { alpha: false }); this.lx = this.long.getContext('2d', { alpha: false }); this.sx = this.small.getContext('2d'); this.tx = this.tiny.getContext('2d'); for (const x of [this.fx, this.lx]) x.lineCap = 'round'; this.setScene(this.scene);
  }
  setScene(k) { this.scene = k; Object.assign(this, paintScene(k, this.W, this.H, this.ground)); }
  get busy() { return this.queue.length || this.todo.length || this.S.length || this.P.length || this.em.length; }
  clear() { this.queue = []; this.todo = []; this.S = []; this.em = []; this.P = []; this.snd.stop(); }
  at(ms, ev) { this.queue.push([this.t + ms, ev]); this.queue.sort((a, b) => a[0] - b[0]); }

  later(ms, f) { this.todo.push([this.t + ms, f]); }

  // ---- setting one off
  fire([, x, y, k, c, s, w]) {
    if (k === K.word) { this.word(x, y, c, s, w); return; }
    if (isFinale(k)) { for (const e of finale(x, y, c, k)) this.at(e[0], e); return; }
    const X = x * this.W, G = this.ground, pan = x * 1.6 - .8;
    if (k === K.fountain) { this.em.push({ x: X, t: 0, life: 4.2, s, c, n: 0 }); this.snd.hiss({ d: 4.2, v: .06, type: 'highpass', f0: 2500, f1: 3500, pan, attack: .4, wet: .1 }); return; }
    if (k === K.comets) { for (let i = -2; i <= 2; i++) { const up = this.H * (.42 + s * .1) * (1 - Math.abs(i) * .06); this.shell(X, G, X + i * this.u * .11, G - up, .85, { comet: 1, c: c === RAINBOW ? i + 3 : c, s }); } this.snd.lift(pan); return; }
    const pick = (i) => (c === RAINBOW ? ((i % 8) + 8) % 8 : c);
    if (k === K.mine) { this.flash.push({ x: X, y: G, c: this.col(c)[1], r: this.u * .3, t: 0, v: .5 }); const up = this.H * [.24, .36, .48][s]; for (let i = 0; i < [60, 95, 140][s] * this.q; i++) { const q = this.col(c), a = (R() + R() - 1) * .42, v = up * (.45 + R() * .75); this.spark(X, G - 2, Math.sin(a) * v, -Math.cos(a) * v, { c: q[1], c2: i % 3 ? q[2] : WHITE, w: 1.7, k: 2.1, g: .3, life: 1.5 + R() * .9, tw: .35, long: i % 2, hot: .12 }); } this.snd.boom(s, pan); this.later(900, () => this.snd.crackle(18, .7, pan, .1)); return; }
    if (k === K.candle) { this.em.push({ x: X, t: 0, life: 5.2, s: 0, c: 0, n: 0, q: .45 }); for (let i = 0; i < 8; i++) this.later(200 + i * 620, () => { this.shell(X, G, X + (R() - .5) * this.u * .08, G - this.H * ([.3, .4, .5][s] + R() * .08), .7, { k: 'mini', c: pick(i), s: 0, ball: 1 }); this.snd.hiss({ d: .18, v: .22, f0: 600, f1: 140, pan, wet: .3 }); }); return; }
    if (k === K.rapid) { const n = 9 + s * 3; for (let i = 0; i < n; i++) this.later(i * 120, () => { const a = (i / (n - 1) - .5) * 1.25, L = this.H * [.36, .46, .56][s]; this.shell(X, G, X + Math.sin(a) * L * .75, G - Math.cos(a) * L, .62, { k: 'mini', c: pick(i), s: 0, ball: 1 }); this.snd.hiss({ d: .13, v: .2, f0: 900, f1: 160, pan, wet: .3 }); }); return; }
    if (k === K.waterfall) { const w = this.u * [.22, .34, .46][s], top = Math.min(Math.max(.16, y) * this.H, G - this.H * .24); this.em.push({ type: 'fall', x: X, y: top, w, t: 0, life: 5.6, s, c, n: 0 }); this.snd.hiss({ d: 5.6, v: .085, type: 'highpass', f0: 1800, f1: 2600, pan, attack: .8, wet: .25 }); return; }
    if (k === K.pinwheel) { const top = Math.min(Math.max(.2, y) * this.H, G - this.u * .12); this.em.push({ type: 'wheel', x: X, y: top, t: 0, life: 5, s, c, n: 0, a: 0 }); this.snd.hiss({ d: 5, v: .07, type: 'bandpass', f0: 1200, f1: 2600, q: 2, pan, attack: .5, wet: .2 }); return; }
    if (k === K.whistle) { const n = 5 + s; for (let i = 0; i < n; i++) this.later(i * 330, () => { this.shell(X + (R() - .5) * 8, G, X + (R() - .5) * this.u * .5, G - this.H * ([.34, .44, .54][s] + R() * .1), 1.05, { k: 'pop', c: pick(i), s: 0, ball: 1 }); this.snd.tone({ d: 1.05, v: .045, f0: 1300 + R() * 600, f1: 3300 + R() * 900, attack: .05 }); }); return; }
    if (k === K.screw) { for (let i = 0; i < 3; i++) this.later(i * 450, () => this.em.push({ type: 'screw', x: X + (i - 1) * this.u * .07, y: G, top: G - this.H * ([.38, .48, .58][s] + R() * .05), t: 0, life: 2.1, s, c: pick(i), n: 0, ph: R() * TAU, dir: i % 2 ? 1 : -1 })); this.snd.hiss({ d: 3.2, v: .08, type: 'bandpass', f0: 900, f1: 3000, q: 3, pan, attack: .3, wet: .2 }); return; }
    const Y = Math.max(Math.min(y * this.H, G - this.H * .11), isLetter(k) || PICTURES[KINDS[k]?.[0]] ? this.u * [.125, .19, .285][s] * .95 : 0), dist = (G - Y) / this.H; this.shell(X + (R() - .5) * this.u * .12, G, X, Y, .62 + dist * .55, { k, c, s }); this.snd.lift(pan, k === K.bees || k === K.swirl);
  }
  // 🔤 a word: one letter firework each, spaced out and launched left to right, sized so the longest line fits the sky
  word(x, y, c, s, text) {
    const lines = wordLines(text || ''), n = Math.max(1, ...lines.map((l) => l.length)), G = this.ground, step = Math.min(this.u * [.08, .105, .135][s], this.W * .92 / n), S = step / 1.55, lh = S * 2.5;
    const cx = Math.min(Math.max(x * this.W, n * step / 2 + this.W * .04), this.W * .96 - n * step / 2), cy = Math.min(Math.max(y * this.H, S * 1.6 + this.H * .06), G - this.H * .14 - (lines.length - 1) * lh);
    let q = 0; lines.forEach((line, j) => [...line].forEach((ch, i) => { const k = letterKind(ch); if (k < 0) return; const lx = cx + (i - (line.length - 1) / 2) * step, ly = cy + j * lh, col = c === RAINBOW ? (q + j * 3) % 8 : c;
      this.later(q++ * 55, () => this.shell(lx + (R() - .5) * this.u * .03, G, lx, ly, .62 + (G - ly) / this.H * .55, { k, c: col, s, sc: S })); }));
    this.snd.lift(cx / this.W * 1.6 - .8);
  }
  shell(x0, y0, x1, y1, T, o) { this.S.push({ x0, y0, x1, y1, T, t: 0, x: x0, y: y0, ...o }); }
  col(c, i = R()) { return c === RAINBOW ? COLORS[Math.floor(i * 8) % 8] : COLORS[c]; }
  add(p) { if (this.P.length < this.cap) this.P.push(p); }
  // how much room is left in the sky: a burst in a crowded sky (a mega finale) gets fewer sparks instead of none
  crowd() { return Math.min(1, Math.max(.22, 1.15 - this.P.length / this.cap)); }
  // one spark: a direction and speed (vx, vy as how far it gets, in pixels), k: how fast the air slows it, g: how hard it falls
  // (sparks that burn out are kept in a pool and used again, so a sky full of them makes no garbage to clear)
  spark(x, y, vx, vy, o) {
    if (this.P.length >= this.cap) return; const k = o.k || 2.3, p = this.pool.pop() || {};
    p.x = p.px = x; p.y = p.py = y; p.vx = vx * k; p.vy = vy * k; p.k = k; p.g = (o.g ?? .16) * this.u; p.age = -(o.wait || 0); p.life = o.life || 1.8; p.c = o.c; p.c2 = o.c2 || o.c; p.w = (o.w || 1.5) * this.d; p.long = o.long; p.tw = o.tw || 0; p.hot = o.hot ?? .22; p.end = o.end; p.curl = o.curl; p.wig = o.wig; p.blink = o.blink; this.P.push(p);
  }
  ball(x, y, rad, n, o, shell = .78) { n = Math.round(n * this.q * this.crowd()); for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + .5) / n, a = i * 2.39996 + R() * .3, q = Math.sqrt(1 - z * z), s = rad * (shell + R() * (1.04 - shell)), v = typeof o === 'function' ? o(i, n) : o; this.spark(x, y, q * Math.cos(a) * s, (q * Math.sin(a) * .97 + z * .12) * s, { ...v, life: (v.life || 1.8) * (.8 + R() * .35) }); } }
  mini(x, y, c, rad, n = 26) { const C = this.col(c); this.ball(x, y, rad, n, { c: C[1], c2: C[2], w: 1.7, life: 1 }); this.flash.push({ x, y, c: C[1], r: rad * 3, t: 0, v: .2 }); this.snd.hiss({ at: .05, d: .22, v: .16, f0: 2200, f1: 200, pan: x / this.W * 1.6 - .8, wet: .5 }); }
  burst(x, y, k, c, s, sc) {
    if (k === 'mini') { this.mini(x, y, c, this.u * .055); return; }
    if (k === 'pop') { const C = this.col(c); this.ball(x, y, this.u * .05, 22, { c: C[1], c2: GOLD, w: 1.5, life: .7, end: 'pop' }); this.flash.push({ x, y, c: C[1], r: this.u * .12, t: 0, v: .2 }); this.snd.crackle(10, .5, x / this.W * 1.6 - .8, .12); return; }
    const rad = this.u * [.125, .19, .285][s], n = [.62, 1, 1.6][s], C = this.col(c), pan = x / this.W * 1.6 - .8, life = [.85, 1, 1.25][s]; let crack = 0;
    this.flash.push({ x, y, c: C[1], r: sc ? sc * 4 : rad * 3.4, t: 0, v: sc ? .25 : [.3, .42, .6][s] }); for (let i = 0; i < (sc ? 1 : 3 + s); i++) this.smoke.push({ x: x + (R() - .5) * rad, y: y + (R() - .5) * rad, r: rad * (.35 + R() * .3), t: 0, life: 3.5 + R() * 2, c: C[1] }); if (this.smoke.length > 46) this.smoke.splice(0, this.smoke.length - 46);
    const name = KINDS[k]?.[0], two = () => { const q = this.col(c); return { c: q[1], c2: R() < .5 ? q[2] : q[1] }; };
    if (isLetter(k) || PICTURES[name]) {
      const pts = picture(k), tilt = (R() - .5) * (sc ? .1 : .22), ca = Math.cos(tilt), sa = Math.sin(tilt), S = sc || rad * (isLetter(k) ? .82 : 1.02), w = sc ? Math.max(1.8, [2.8, 3.8, 5][s] * Math.min(1, sc / (rad * .82)) * 1.15) : [2.8, 3.8, 5][s];
      const keep = Math.max(.55, this.crowd()); for (const [a, b, q] of pts) { if (keep < 1 && R() > keep) continue; const j = 1 + (R() - .5) * .03, col = typeof q === 'string' ? q : c === RAINBOW ? COLORS[Math.floor((Math.atan2(b, a) / TAU + .5) * 8) % 8][1] : isLetter(k) ? C[1] : C[1 + q]; this.spark(x, y, (a * ca - b * sa) * S * j, (a * sa + b * ca) * S * j, { c: col, w, k: 3, g: .045, life: 2.5 * life * (.94 + R() * .1), hot: .1, tw: R() < .25 ? .5 : 0 }); }
      this.ball(x, y, sc ? sc * .3 : rad * .25, sc ? 6 : 14, { c: WHITE, life: .5, w: 1 });
    } else if (name === 'ball') this.ball(x, y, rad, 120 * n, () => ({ ...two(), w: 1.9 }));
    else if (name === 'flower') { this.ball(x, y, rad * 1.08, 110 * n, () => ({ ...two(), long: 1, w: 1.25, life: 2.1 * life })); this.ball(x, y, rad * .4, 34 * n, { c: C[2], life: 1.3, w: 1.8 }, .5); }
    else if (name === 'willow') this.ball(x, y, rad * 1.15, 105 * n, () => ({ c: c ? C[1] : GOLD, c2: c ? C[2] : '#ff8a2a', long: 1, w: 1.15, life: 3.7 * life, k: 1.9, g: .3, tw: .35, hot: .06 }), .55);
    else if (name === 'palm') { const m = 9 + s * 3; for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + (i / (m - 1) - .5) * Math.PI * 1.55, v = rad * (1 + R() * .16); for (let j = 0; j < 5; j++) this.spark(x, y, Math.cos(a + (R() - .5) * .07) * v * (1 - j * .09), Math.sin(a + (R() - .5) * .07) * v * (1 - j * .09), { c: C[1], c2: C[2], long: 1, w: 1.7 - j * .15, life: 2.5 * life, k: 1.8, g: .34, hot: .1 }); } this.ball(x, y, rad * .3, 20, { c: C[2], life: 1 }); }
    else if (name === 'ring' || name === 'planet') { const a = (R() - .5) * 1.2, sq = name === 'planet' ? .3 : .55 + R() * .45, m = 58 * n; for (let i = 0; i < m; i++) { const q = i / m * TAU, X = Math.cos(q) * rad * (name === 'planet' ? 1.3 : 1.05), Y = Math.sin(q) * rad * sq; const o = c === RAINBOW ? COLORS[Math.floor(i / m * 8) % 8] : C; this.spark(x, y, X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a), { c: name === 'planet' ? o[2] : o[1], w: 3.2, k: 2.8, g: .07, life: 2.1 * life }); } this.ball(x, y, rad * (name === 'planet' ? .62 : .3), (name === 'planet' ? 80 : 26) * n, () => ({ ...two(), w: 1.8, k: 2.8, g: .07, life: 2 * life }), name === 'planet' ? .8 : .4); }
    else if (name === 'crackle') { this.ball(x, y, rad, 85 * n, () => ({ c: C[1], c2: GOLD, w: 1.4, life: 1.25 * life, end: 'pop' })); crack = 34 + s * 16; }
    else if (name === 'split') { const m = Math.round(15 * n); this.ball(x, y, rad * .72, m / this.q, () => { const q = this.col(c); return { c: q[1], long: 1, w: 2.6, k: 2.4, life: .82, end: 'cross', g: .06 }; }, .9); crack = 8; }
    else if (name === 'twinkle') this.ball(x, y, rad * 1.05, 110 * n, () => ({ c: two().c, c2: WHITE, w: 2.1, life: 3 * life, tw: 1, g: .1, k: 2.6 }), .35);
    else if (name === 'jelly') { this.ball(x, y, rad, 100 * n, () => ({ ...two(), w: 1.9, g: .06, k: 2.8, life: 2.3 * life }), .92); const lo = this.P.length; for (let i = this.P.length - 1; i >= Math.max(0, lo - 100 * n * this.q); i--) if (this.P[i].vy > 0) this.P[i].vy *= .12; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) this.spark(x, y, (i - 4) / 4 * rad * .72 + Math.sin(j * .9 + i) * rad * .05, rad * (.1 + j * .15), { c: C[2], w: 2.3, k: 2.8, g: .1, life: (1.9 + j * .1) * life, tw: .4 }); }
    else if (name === 'swirl') { for (let j = 0; j < 3; j++) { const q = c === RAINBOW ? COLORS[[1, 4, 6][j]] : j === 1 ? [0, C[2], C[1]] : C; for (let i = 0; i < 34 * n; i++) { const v = i / (34 * n), a = j / 3 * TAU + v * 4.6; this.spark(x, y, Math.cos(a) * rad * 1.15 * v, Math.sin(a) * rad * 1.15 * v, { c: q[1], c2: q[2], w: 3.2, k: 2.8, g: .05, life: (1.7 + v * .7) * life }); } } }
    else if (name === 'bees') { this.ball(x, y, rad * .85, 42 * n, () => ({ ...two(), long: 1, w: 1.5, life: 2.4 * life, k: 1.1, g: .1, curl: (R() < .5 ? -1 : 1) * (2.2 + R() * 3) }), .4); this.snd.hiss({ at: .2, d: 1.7, v: .05, type: 'bandpass', f0: 2600, f1: 1700, q: 6, pan, attack: .3 }); }
    else if (name === 'double') { this.ball(x, y, rad * 1.12, 90 * n, () => ({ ...two(), w: 1.8 })); const e = c === RAINBOW ? COLORS[R() < .5 ? 0 : 8] : COLORS[c === 8 ? 5 : 8], o = this.ball; o.call(this, x, y, rad * .55, 60 * n, () => ({ c: e[1], c2: C[1], wait: .28, w: 2, life: 1.9 * life })); this.later(280, () => this.snd.boom(0, pan)); }
    else if (name === 'spider') this.ball(x, y, rad * 1.5, 34 * n, () => ({ ...two(), long: 1, w: 1.7, k: 5, g: .5, life: 1.9 * life, hot: .35 }), .75);
    else if (name === 'strobe') { this.ball(x, y, rad * 1.05, 75 * n, () => ({ c: c === 0 ? '#ffe9b8' : C[1], c2: WHITE, w: 2.7, k: 3, g: .09, life: 3.6 * life, blink: 1 + R() * 6, hot: 0 }), .3); crack = 26; }
    else if (name === 'horsetail') { for (let i = 0; i < 90 * n * this.q; i++) { const a = -Math.PI / 2 + (R() + R() - 1) * .85, v = rad * (.45 + R() * .55); this.spark(x, y, Math.cos(a) * v * .95, Math.sin(a) * v, { c: C[1], c2: C[2], long: 1, w: 1.3, life: (2.4 + R() * 1.4) * life, k: 1.6, g: .36, tw: .3, hot: .08 }); } }
    else if (name === 'dahlia') this.ball(x, y, rad * 1.2, 46 * n, () => ({ ...two(), w: 3.4, k: 2.1, life: 1.9 * life, hot: .3 }), .94);
    else if (name === 'pistil') { const e = c === RAINBOW ? COLORS[8] : COLORS[c === 0 ? 5 : c === 8 ? 1 : 0], o = c === RAINBOW ? COLORS[Math.floor(R() * 8)] : C; this.ball(x, y, rad * 1.1, 85 * n, { c: o[1], c2: o[2], w: 1.9 }, .92); this.ball(x, y, rad * .66, 40 * n, { c: WHITE, c2: o[2], w: 1.7 }, .9); this.ball(x, y, rad * .32, 34 * n, { c: e[1], w: 2.2 }, .7); }
    else if (name === 'brocade') { this.ball(x, y, rad * 1.3, 130 * n, () => ({ c: c ? C[1] : '#ffd27a', c2: c ? C[2] : GOLD, long: 1, w: 1.3, life: 3 * life, k: 2, g: .17, tw: .7, hot: .05 }), .88); crack = 20; }
    else if (name === 'wiggle') { this.ball(x, y, rad * 1.35, 26 * n, () => ({ ...two(), long: 1, w: 2, life: 2.2 * life, k: 1.2, g: .06, curl: (R() < .5 ? -1 : 1) * 13, wig: 1 }), .6); this.snd.tone({ at: .2, d: 1.2, v: .03, f0: 900, f1: 1900 }); }
    else if (name === 'spinner') { this.ball(x, y, rad * 1.25, 15 * n, () => ({ ...two(), long: 1, w: 2.2, life: 2.1 * life, k: 1.5, g: .05, curl: (R() < .5 ? -1 : 1) * (11 + R() * 5), wig: 2 }), .5); this.snd.hiss({ at: .15, d: 1.6, v: .06, type: 'bandpass', f0: 1500, f1: 3200, q: 5, pan, attack: .3 }); }
    else if (name === 'multi') { const m = 7 + s * 3; for (let i = 0; i < m; i++) { const a = i / m * TAU + R() * .5, v = rad * (.35 + R() * .7), X = x + Math.cos(a) * v, Y = y + Math.sin(a) * v * .9; this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v * .9, { c: GOLD, w: 1.2, k: 5, g: .02, life: .5 }); this.later(350 + i * 85 + R() * 120, () => this.mini(X, Y, c === RAINBOW ? i % 8 : c, rad * .36, 24)); } }
    else if (name === 'atom') { for (let j = 0; j < 3; j++) { const a = j / 3 * Math.PI + .3, o = c === RAINBOW ? COLORS[[1, 4, 6][j]] : j === 1 ? [0, C[2], C[1]] : C, m = Math.round(44 * n * this.q * this.crowd()); for (let i = 0; i < m; i++) { const q = i / m * TAU, X = Math.cos(q) * rad * 1.15, Y = Math.sin(q) * rad * .3; this.spark(x, y, X * Math.cos(a) - Y * Math.sin(a), X * Math.sin(a) + Y * Math.cos(a), { c: o[1], c2: o[2], w: 2.8, k: 2.8, g: .06, life: 2.1 * life }); } } this.ball(x, y, rad * .2, 26 * n, { c: WHITE, c2: C[1], w: 2.4, k: 2.8, g: .06, life: 1.8 * life }, .2); }
    else if (name === 'triple') { const cs = c === RAINBOW ? [1, 3, 5] : [c, c === 8 ? 5 : 8, c === 0 ? 1 : 0]; for (let j = 0; j < 3; j++) this.later(j * 430, () => { const q = COLORS[cs[j]]; this.ball(x, y, rad * (.5 + j * .3), (40 + j * 32) * n, () => ({ c: q[1], c2: R() < .5 ? q[2] : q[1], w: 1.9, life: (1.1 + j * .35) * life })); if (j) { this.flash.push({ x, y, c: q[1], r: rad * (2 + j), t: 0, v: .3 + j * .1 }); this.snd.boom(Math.min(2, j), pan); } }); }
    else if (name === 'chameleon') this.ball(x, y, rad * 1.1, 110 * n, () => { const a = this.col(c), b = c === RAINBOW ? this.col(RAINBOW) : COLORS[(c + 4) % 9]; return { c: a[1], c2: b[1], w: 2, life: 2.4 * life, k: 2.2 }; }, .85);
    else if (name === 'rain') { const G2 = c ? C : [0, '#ffd27a', GOLD], m = Math.round(150 * n * this.q * this.crowd()); for (let i = 0; i < m; i++) { const a = R() * TAU, d = Math.sqrt(R()) * rad * 1.3; this.spark(x + Math.cos(a) * d, y + Math.sin(a) * d * .6, Math.cos(a) * rad * .08, -rad * .05, { c: G2[1], c2: G2[2], long: 1, w: 1.2, k: 1.4, g: .26, life: (2.4 + R() * 1.6) * life, tw: .8, hot: .05, wait: R() * .35 }); } this.ball(x, y, rad * .9, 50 * n, { c: G2[1], w: 1.4, life: .6 }, .6); crack = 24; }
    else if (name === 'shooting') { const m = 5 + s * 2; for (let i = 0; i < m; i++) { const a = (i / m) * TAU + R() * .5, d = rad * (1.5 + R() * .8); this.shell(x, y, x + Math.cos(a) * d * 1.2, y + Math.abs(Math.sin(a)) * d * .5 + rad * .5 * (Math.sin(a) > 0 ? 1 : .2), 1.15, { comet: 1, c: c === RAINBOW ? i % 8 : c, s }); } this.ball(x, y, rad * .3, 30 * n, { c: WHITE, c2: C[1], w: 1.8, life: .9 }); }
    else if (name === 'magic') { this.later(420, () => { const M = Math.round(95 * n * this.q * this.crowd()); for (let i = 0; i < M; i++) { const a = i * 2.39996, z = 1 - 2 * (i + .5) / M, q = Math.sqrt(1 - z * z), px = q * Math.cos(a), py = q * Math.sin(a), o = c === RAINBOW ? COLORS[Math.floor((Math.atan2(py, px) / TAU + .5) * 8) % 8] : i % 3 ? C : COLORS[8]; this.spark(x + px * rad * .85, y + py * rad * .85, px * rad * .35, py * rad * .35, { c: o[1], c2: o[2], w: 2.4, k: 2.4, g: .08, life: 2 * life, tw: .5, hot: .4 }); } this.flash.push({ x, y, c: C[1], r: rad * 3, t: 0, v: .35 }); this.snd.crackle(16, .4, pan, .1); }); }
    else if (name === 'confetti') this.ball(x, y, rad * 1.1, 120 * n, () => { const q = c === RAINBOW || R() < .5 ? COLORS[Math.floor(R() * 8)] : C; return { c: q[1], c2: q[2], w: 2.6, k: 2.6, g: .14, life: 2.6 * life, curl: (R() < .5 ? -1 : 1) * (5 + R() * 6), wig: 1, tw: .3 }; }, .7);
    this.snd.boom(s, pan); if (crack) this.later(name === 'crackle' ? 850 : 650, () => this.snd.crackle(crack, .8, pan));
  }

  // ---- a moment later
  step(dt) {
    this.t += dt * 1000; while (this.queue.length && this.queue[0][0] <= this.t) this.fire(this.queue.shift()[1]);
    if (this.todo.length) { const now = this.todo.filter(([t]) => t <= this.t); if (now.length) { this.todo = this.todo.filter(([t]) => t > this.t); for (const [, f] of now) f(); } }
    for (const s of this.S) {
      s.t += dt; const v = Math.min(1, s.t / s.T), e = 1 - (1 - v) ** 1.9, ox = s.x, oy = s.y; s.x = s.x0 + (s.x1 - s.x0) * e; s.y = s.y0 + (s.y1 - s.y0) * e; const C = s.comet || s.ball ? COLORS[s.c][1] : GOLD;
      this.add({ x: s.x, y: s.y, px: ox, py: oy, vx: 0, vy: 0, k: 1, g: 0, age: 0, life: s.comet ? .12 : .07, c: C, c2: C, w: (s.comet ? 3 : 1.7) * this.d * (1 - v * .4), long: s.comet, tw: 0, hot: 1 });
      for (let i = 0; i < (s.comet ? 3 : 1); i++) if (R() < .7 * this.q) this.spark(ox + (s.x - ox) * R(), oy + (s.y - oy) * R(), (R() - .5) * this.u * .02, R() * this.u * .02, { c: C, c2: '#ff7a2a', life: .25 + R() * (s.comet ? .7 : .35), w: .9, g: .1, hot: 0 });
      if (v >= 1) { s.gone = 1; if (!s.comet) this.burst(s.x, s.y, s.k, s.c, s.s, s.sc); }
    }
    this.S = this.S.filter((s) => !s.gone);
    for (const e of this.em) { e.t += dt; const on = Math.min(1, e.t * 3, (e.life - e.t) * 2);
      if (e.type === 'fall') { e.n += dt * 125 * (.6 + e.s * .4) * this.q * on; while (e.n > 1) { e.n--; const v = R(), C = this.col(e.c, v * .999); this.spark(e.x + (v - .5) * 2 * e.w / 2, e.y + Math.abs(v - .5) * this.u * .012, (R() - .5) * this.u * .02, this.u * .02 * R(), { c: C[1], c2: C[2], w: 1.2, k: .9, g: .34 + R() * .1, life: 1.5 + R() * .9, tw: .5, long: 1, hot: .12 }); } continue; }
      if (e.type === 'screw') { const v = Math.min(1, e.t / e.life), cx = e.x + Math.sin(e.ph + e.dir * e.t * 11) * this.u * .028 * (1 - v * .4), cy = e.y + (e.top - e.y) * (1 - (1 - v) ** 1.6), C = this.col(e.c); e.n += dt * 170 * this.q; while (e.n > 1) { e.n--; this.spark(cx, cy, (R() - .5) * this.u * .03, R() * this.u * .03, { c: C[1], c2: GOLD, w: 1.7, k: 2, g: .2, life: .45 + R() * .5, hot: .45 }); } if (e.t >= e.life) this.mini(cx, cy, e.c, this.u * .075, 40); continue; }
      if (e.type === 'wheel') { const n = 4 + e.s, rr = this.u * [.035, .05, .07][e.s]; e.a += dt * (4 + 7 * on); e.n += dt * 300 * this.q * on; while (e.n > 1) { e.n--; const i = Math.floor(R() * n), a = e.a - R() * dt * 9 + i / n * TAU, C = e.c === RAINBOW ? COLORS[i % 8] : COLORS[e.c], v = this.u * (.1 + e.s * .035) * (.7 + R() * .5); this.spark(e.x + Math.cos(a) * rr, e.y + Math.sin(a) * rr, Math.cos(a - 1.1) * v, Math.sin(a - 1.1) * v, { c: C[1], c2: C[2], w: 1.6, k: 2.6, g: .14, life: .7 + R() * .5, tw: .3, hot: .25 }); } continue; }
      e.n += dt * 110 * (e.q || 1) * this.q * Math.min(1, e.t * 3, (e.life - e.t) * 2); const up = this.H * [.16, .24, .33][e.s]; while (e.n > 1) { e.n--; const C = this.col(e.c); this.spark(e.x + (R() - .5) * 3, this.ground, (R() + R() + R() - 1.5) * up * .3, -up * (.72 + R() * .5), { c: C[1], c2: C[2], w: 1.3, k: 1.7, g: .75, life: .9 + R() * .5, tw: .3, hot: .3 }); } }
    this.em = this.em.filter((e) => e.t < e.life);
    const more = []; let o = 0;
    for (const p of this.P) {
      p.age += dt; if (p.age < 0) { this.P[o++] = p; continue; } p.px = p.x; p.py = p.y; const f = Math.exp(-p.k * dt); p.vx *= f; p.vy = p.vy * f + p.g * dt; if (p.curl) { const a = p.curl * dt * (p.wig === 1 ? Math.cos(p.age * 11) : p.wig ? Math.min(1, p.age / .8) ** 2 : 1), x = p.vx; p.vx = x * Math.cos(a) - p.vy * Math.sin(a); p.vy = x * Math.sin(a) + p.vy * Math.cos(a); }
      p.x += p.vx * dt + 6 * this.d * dt; p.y += p.vy * dt; if (p.age < p.life && p.y < this.ground + 2) this.P[o++] = p; else if (p.end && p.y < this.ground) more.push(p); else if (this.pool.length < 9000) this.pool.push(p);
    }
    this.P.length = o;
    for (const p of more) { if (p.end === 'pop') for (let i = 0; i < 5; i++) { const a = R() * TAU, v = this.u * .022 * (.5 + R()); this.spark(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, { c: '#fff3c8', c2: GOLD, w: 1.5, life: .16 + R() * .3, k: 6, tw: 1, g: .05, hot: .9, wait: R() * .35 }); } else for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .78, v = this.u * .062; for (let j = 0; j < 3; j++) this.spark(p.x, p.y, Math.cos(a) * v * (1 - j * .12), Math.sin(a) * v * (1 - j * .12), { c: p.c, c2: WHITE, w: 2.1 - j * .4, long: 1, life: 1, k: 3, g: .1 }); } }
    for (const s of this.smoke) { s.t += dt; s.x += this.u * .012 * dt; s.y -= this.u * .004 * dt; } this.smoke = this.smoke.filter((s) => s.t < s.life);
    for (const s of this.flash) s.t += dt; this.flash = this.flash.filter((s) => s.t < .45); if (this.flash.length > 26) this.flash.splice(0, this.flash.length - 26);
  }

  // ---- drawing
  lines(dt) {
    const B = new Map(), put = (c, w, a, long, p) => { const q = Math.min(6, Math.ceil(a * 6)); if (q < 1) return; const key = c + (long ? 'L' : 'S') + Math.round(w * 2) + q; let b = B.get(key); if (!b) B.set(key, b = { c, w: Math.round(w * 2) / 2 || .5, a: q / 6, long, p: [] }); b.p.push(p.px, p.py, p.x, p.y); };
    for (const p of this.P) {
      if (p.age < 0) continue; const v = p.age / p.life; let a = v < .55 ? 1 : 1 - (v - .55) / .45; if (p.tw && R() < p.tw * .55 * Math.min(1, v * 2.5)) a *= .12; if (p.blink && (p.age * 5.5 + p.blink) % 1 > .22) continue; const w = p.w * (1 - v * .35), go = Math.hypot(p.x - p.px, p.y - p.py); a *= Math.min(1, (p.long ? .2 : .34) + .7 * go / (w * 1.3));   // a slow spark is drawn over itself, which would turn it white
     
      put(v > .5 ? p.c2 : p.c, w, a, p.long, p); if (v < p.hot) put('#ffffff', w * .75, 1 - v / p.hot * .6, false, p);
    }
    // The layers are black, and get added to the sky. Fading by multiplying never quite reaches black, so a little is taken off too.
    for (const [x, rate] of [[this.fx, 13], [this.lx, 2.4]]) { const v = Math.floor(255 * Math.exp(-rate * dt)); x.globalAlpha = 1; x.globalCompositeOperation = 'multiply'; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, this.W, this.ground); x.globalCompositeOperation = 'color-burn'; x.fillStyle = '#fbfbfb'; x.fillRect(0, 0, this.W, this.ground); x.globalCompositeOperation = 'lighter'; }
    for (const b of B.values()) { const x = b.long ? this.lx : this.fx; x.strokeStyle = b.c; x.lineWidth = b.w; x.globalAlpha = b.a; x.beginPath(); for (let i = 0; i < b.p.length; i += 4) { x.moveTo(b.p[i], b.p[i + 1]); x.lineTo(b.p[i + 2] + .01, b.p[i + 3]); } x.stroke(); }
  }
  puff(c) { if (this.puffs[c]) return this.puffs[c]; const s = cv(128, 128), x = s.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64), [r, q, b] = rgb(mix2(c)); g.addColorStop(0, `rgba(${r},${q},${b},.9)`); g.addColorStop(.5, `rgba(${r},${q},${b},.35)`); g.addColorStop(1, `rgba(${r},${q},${b},0)`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return (this.puffs[c] = s); }
  draw(dt) {
    const x = this.x, { W, H, ground: G } = this; this.lines(dt); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.drawImage(this.back, 0, 0); x.globalCompositeOperation = 'lighter';
    x.save(); x.beginPath(); x.rect(0, 0, W, G); x.clip();
    for (const s of this.smoke) { const v = s.t / s.life, r = s.r * (1 + v * 1.6); x.globalAlpha = .1 * Math.min(1, s.t * 4) * (1 - v) ** 1.5 + .16 * Math.max(0, 1 - s.t * 1.6) * Math.min(1, s.t * 8); x.drawImage(this.puff(s.c), s.x - r, s.y - r, r * 2, r * 2); }
    for (const s of this.flash) { x.globalAlpha = s.v * (calm ? .15 : .5) * (1 - s.t / .45) ** 2; x.drawImage(this.puff(s.c), s.x - s.r, s.y - s.r, s.r * 2, s.r * 2); } x.globalAlpha = 1;
    const m = this.mid, mw = m.width, mh = m.height; this.mx.globalCompositeOperation = 'copy'; this.mx.drawImage(this.long, 0, 0, mw, mh); this.mx.globalCompositeOperation = 'lighter'; this.mx.drawImage(this.fast, 0, 0, mw, mh);   // smaller in steps, or small sparks would flicker in the glow
    this.sx.globalCompositeOperation = 'copy'; this.sx.drawImage(m, 0, 0, this.small.width, this.small.height);
    x.drawImage(this.long, 0, 0); x.drawImage(this.fast, 0, 0);
    if (this.q > .45) { x.globalAlpha = .55; x.drawImage(m, 0, 0, W, G); x.globalAlpha = .85; x.drawImage(this.small, 0, 0, W, G); this.tx.globalCompositeOperation = 'copy'; this.tx.drawImage(this.small, 0, 0, this.tiny.width, this.tiny.height); x.globalAlpha = .8; x.drawImage(this.tiny, 0, 0, W, G); } x.restore();
    // the water: the sky upside down, squashed and wobbly
    x.globalAlpha = 1; const h = H - G, n = 24, sw = mw, sh = mh;
    for (let i = 0; i < n; i++) { const v = i / n, y = G + h * v, wob = Math.sin(this.t / 420 + i * 1.7) * (1 + v * 5) * this.d; x.globalAlpha = 1 - v * .45; x.drawImage(m, 0, Math.max(0, sh * (1 - (v + 1 / n))), sw, sh / n, wob, y, W, h / n + .5); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.drawImage(this.front, 0, 0);
  }
  frame(ms) {
    const dt = Math.min(.05, Math.max(.001, ms / 1000)); this.step(dt); this.draw(dt);
    // a slow device gets fewer sparks
    if (this.P.length > 300) { this.slow += ms > 26 ? 1 : ms < 19 ? -.4 : 0; if (this.slow > 24) { this.q = Math.max(.35, this.q * .8); this.slow = 0; } if (this.slow < -300) { this.q = Math.min(1, this.q * 1.15); this.slow = 0; } this.cap = Math.round(5200 * (.45 + .55 * this.q)); this.slow = Math.max(-301, this.slow); }
  }
}
// smoke lit by a burst: its color, a little gray
function mix2(c) { return '#' + rgb(c).map((v) => Math.round(v * .7 + 40).toString(16).padStart(2, '0')).join(''); }
