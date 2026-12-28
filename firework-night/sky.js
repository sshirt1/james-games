// 🎆 Firework Night's sky: the sparks, smoke, glow, water and sounds. fire([t, x, y, kind, color, size]) sets one off.
// Sparks fly like real ones: shot out fast, slowed by the air, then falling. They're drawn into two see-through layers
// that fade by themselves, one fast (short streaks) and one slowly (the long gold tails of a willow), then blurred for glow.
import { K, L0, LETTERS, KINDS, COLORS, RAINBOW, PICTURES, finale, rng } from './engine.js';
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
const picCache = {}, picture = (k) => (k >= L0 ? letterPoints(LETTERS[k - L0]) : (picCache[k] ||= PICTURES[KINDS[k][0]]()));

// ---- sounds: everything is made here, no sound files ----
export class Sound {
  constructor() { this.on = true; this.last = []; }
  wake() {
    try {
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
  lift(pan, whistle) { this.hiss({ d: .22, v: .3, f0: 420, f1: 120, pan, wet: .25 }); this.hiss({ d: .9, v: .035, type: 'bandpass', f0: 900, f1: 2600, q: 2, pan, attack: .2, wet: .1 }); if (whistle) this.tone({ d: 1, v: .035, f0: 700, f1: 2300, attack: .15 }); }
  boom(size, pan) {
    const now = performance.now(); this.last = this.last.filter((t) => now - t < 700); this.last.push(now); const v = [.5, .75, 1][size] / (1 + this.last.length * .12), at = .1 + size * .03;
    this.hiss({ at, d: .05, v: v * .5, type: 'highpass', f0: 1400, pan, wet: .2 }); this.hiss({ at, d: .5 + size * .28, v: v * 1.25, f0: 1500 - size * 250, f1: 70, pan, wet: .8 }); this.tone({ at, d: .35 + size * .2, v: v * .85, f0: 125 - size * 18, f1: 34 });
  }
  crackle(n, over, pan, v = .16) { for (let i = 0; i < n; i++) this.hiss({ at: .12 + (R() + R()) * over / 2, d: .012 + R() * .03, v: v * (.4 + R()), type: 'bandpass', f0: 2200 + R() * 4200, q: 1, pan, wet: .12 }); }
}

// ---- the places ----
function paintScene(k, W, H, ground, seed = 3) {
  const back = cv(W, H), front = cv(W, H), b = back.getContext('2d'), f = front.getContext('2d'), r = rng(seed + k), u = Math.min(W, H);
  const sky = b.createLinearGradient(0, 0, 0, ground); sky.addColorStop(0, '#03040f'); sky.addColorStop(.55, '#0a1030'); sky.addColorStop(1, ['#23305c', '#3a2c55', '#2d2757'][k]); b.fillStyle = sky; b.fillRect(0, 0, W, ground);
  for (let i = 0; i < W * ground / 4200; i++) { b.globalAlpha = .2 + r() * .7; b.fillStyle = ['#fff', '#cfe0ff', '#ffe9cf'][Math.floor(r() * 3)]; const s = r() ** 5 * 1.6 + .5; b.beginPath(); b.arc(r() * W, r() ** 1.3 * ground, s, 0, TAU); b.fill(); } b.globalAlpha = 1;
  const wat = b.createLinearGradient(0, ground, 0, H); wat.addColorStop(0, '#1a2447'); wat.addColorStop(1, '#050816'); b.fillStyle = wat; b.fillRect(0, ground, W, H - ground);
  const hill = (base, amp, col, n) => { f.fillStyle = col; f.beginPath(); f.moveTo(0, ground + 1); const p = [r() * 9, r() * 9, r() * 9]; for (let x = 0; x <= W + 8; x += 8) { const a = (x / W) * n; f.lineTo(x, ground - base - amp * (.5 + .3 * Math.sin(a + p[0]) + .2 * Math.sin(a * 2.7 + p[1]) + .08 * Math.sin(a * 7 + p[2]))); } f.lineTo(W, ground + 1); f.fill(); };
  const lamp = (x, y, c, s = 1.6) => { f.fillStyle = c; f.fillRect(x - s / 2, y - s / 2, s, s); b.globalAlpha = .2; b.fillStyle = c; b.fillRect(x - s / 2, ground + 2, s, (H - ground) * (.2 + r() * .35)); b.globalAlpha = 1; };
  if (k === 0) {
    hill(u * .02, u * .11, '#0e1530', 5); hill(0, u * .06, '#080d20', 9);
    for (let x = 0; x < W; x += u * .012 + r() * u * .035) { const h = u * (.02 + r() * .05), w = h * .42; f.fillStyle = '#04070f'; for (let j = 0; j < 3; j++) { const y = ground - h * (.12 + j * .28); f.beginPath(); f.moveTo(x - w * (.6 - j * .14), y); f.lineTo(x, y - h * .42); f.lineTo(x + w * (.6 - j * .14), y); f.fill(); } f.fillRect(x - 1, ground - h * .15, 2, h * .15); }
    for (let i = 0; i < 5; i++) lamp(W * (.1 + r() * .8), ground - 4 - r() * u * .02, '#ffcf7a', 2);
  } else if (k === 1) {
    for (const [col, lo, hi, lit] of [['#141a38', .05, .17, .12], ['#080b1a', .02, .11, .3]]) for (let x = -10; x < W;) {
      const w = u * (.03 + r() * .06), h = u * (lo + r() ** 1.6 * hi), y = ground - h; f.fillStyle = col; f.fillRect(x, y, w, h + 1); if (r() < .25) f.fillRect(x + w / 2 - 1, y - u * .03, 2, u * .03); if (r() < .2) { f.beginPath(); f.moveTo(x, y); f.lineTo(x + w / 2, y - w * .5); f.lineTo(x + w, y); f.fill(); }
      const s = Math.max(1.6, u * .0032); for (let a = x + s * 2; a < x + w - s * 2; a += s * 3) for (let c = y + s * 2.5; c < ground - s * 3; c += s * 3.6) if (r() < lit) { f.globalAlpha = .35 + r() * .5; f.fillStyle = r() < .8 ? '#ffd98a' : '#bcd8ff'; f.fillRect(a, c, s, s * 1.3); } f.globalAlpha = 1; x += w + (r() < .3 ? u * .012 : 1); }
    for (let i = 0; i < 16; i++) lamp(W * r(), ground - 3, ['#ffcf7a', '#ff9f6b', '#bcd8ff'][i % 3], 2);
  } else {
    hill(0, u * .035, '#090c1e', 7); const cx = W * .78, rr = u * .13, cy = ground - rr * 1.2; f.strokeStyle = '#1a1f3d'; f.lineWidth = Math.max(1.5, u * .003); for (const s of [-1, 1]) { f.beginPath(); f.moveTo(cx, cy); f.lineTo(cx + s * rr * .55, ground); f.stroke(); }
    f.beginPath(); f.arc(cx, cy, rr, 0, TAU); f.stroke(); f.beginPath(); f.arc(cx, cy, rr * .9, 0, TAU); f.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a); f.beginPath(); f.moveTo(cx, cy); f.lineTo(x, y); f.stroke(); f.fillStyle = '#0b0f22'; f.beginPath(); f.arc(x, y + rr * .07, rr * .075, 0, TAU); f.fill(); for (let j = 1; j < 6; j++) { f.fillStyle = COLORS[(i + j) % 8][1]; f.globalAlpha = .75; f.fillRect(cx + (x - cx) * j / 5 - 1, cy + (y - cy) * j / 5 - 1, 2.4, 2.4); } f.globalAlpha = 1; }
    for (let i = 0, x = W * .03; x < W * .6; i++) { const w = u * (.09 + r() * .05), h = u * (.05 + r() * .025); for (let j = 0; j < 6; j++) { f.fillStyle = j % 2 ? '#141735' : ['#3a1730', '#173a35', '#33270f'][i % 3]; f.beginPath(); f.moveTo(x + w * j / 6, ground); f.lineTo(x + w * (j + 1) / 6, ground); f.lineTo(x + w * (.5 + (j + 1 - 3) * .1), ground - h * .55); f.lineTo(x + w / 2, ground - h); f.lineTo(x + w * (.5 + (j - 3) * .1), ground - h * .55); f.fill(); } for (let j = 0; j < 7; j++) lamp(x + w * j / 6, ground - h * .5 + Math.sin(j / 6 * Math.PI) * h * .1, COLORS[(i + j) % 8][1], 2); x += w + u * (.02 + r() * .05); }
  }
  const mist = f.createLinearGradient(0, ground - u * .02, 0, ground + u * .012); mist.addColorStop(0, 'rgba(120,140,200,0)'); mist.addColorStop(.7, 'rgba(120,140,200,.16)'); mist.addColorStop(1, 'rgba(120,140,200,0)'); f.fillStyle = mist; f.fillRect(0, ground - u * .02, W, u * .032);
  return { back, front };
}

export class Sky {
  constructor(canvas, sound) { this.c = canvas; this.x = canvas.getContext('2d', { alpha: false }); this.snd = sound; this.t = 0; this.P = []; this.S = []; this.smoke = []; this.flash = []; this.em = []; this.queue = []; this.q = 1; this.slow = 0; this.scene = 0; this.puffs = {}; this.size(); }
  size() {
    const d = Math.min(devicePixelRatio || 1, 1.5), w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight; this.d = d; this.W = this.c.width = Math.round(w * d); this.H = this.c.height = Math.round(h * d);
    this.u = Math.min(this.W, this.H * 1.15); this.ground = Math.round(this.H * .85); this.fast = cv(this.W, this.ground); this.long = cv(this.W, this.ground); this.mid = cv(this.W / 2.4, this.ground / 2.4); this.mx = this.mid.getContext('2d', { alpha: false }); this.small = cv(this.W / 5.5, this.ground / 5.5); this.tiny = cv(this.W / 16, this.ground / 16);
    this.fx = this.fast.getContext('2d', { alpha: false }); this.lx = this.long.getContext('2d', { alpha: false }); this.sx = this.small.getContext('2d'); this.tx = this.tiny.getContext('2d'); for (const x of [this.fx, this.lx]) x.lineCap = 'round'; this.setScene(this.scene);
  }
  setScene(k) { this.scene = k; Object.assign(this, paintScene(k, this.W, this.H, this.ground)); }
  get busy() { return this.queue.length || this.S.length || this.P.length || this.em.length; }
  clear() { this.queue = []; this.S = []; this.em = []; this.P = []; this.snd.stop(); }
  at(ms, ev) { this.queue.push([this.t + ms, ev]); this.queue.sort((a, b) => a[0] - b[0]); }

  // ---- setting one off
  fire([, x, y, k, c, s]) {
    if (k === K.finale) { for (const e of finale(x, y, c)) this.at(e[0], e); return; }
    const X = x * this.W, G = this.ground, pan = x * 1.6 - .8;
    if (k === K.fountain) { this.em.push({ x: X, t: 0, life: 4.2, s, c, n: 0 }); this.snd.hiss({ d: 4.2, v: .06, type: 'highpass', f0: 2500, f1: 3500, pan, attack: .4, wet: .1 }); return; }
    if (k === K.comets) { for (let i = -2; i <= 2; i++) { const up = this.H * (.42 + s * .1) * (1 - Math.abs(i) * .06); this.shell(X, G, X + i * this.u * .11, G - up, .85, { comet: 1, c: c === RAINBOW ? i + 3 : c, s }); } this.snd.lift(pan); return; }
    const Y = Math.max(Math.min(y, .74) * this.H, k >= L0 || PICTURES[KINDS[k]?.[0]] ? this.u * [.125, .19, .285][s] * .95 : 0), dist = (G - Y) / this.H; this.shell(X + (R() - .5) * this.u * .12, G, X, Y, .62 + dist * .55, { k, c, s }); this.snd.lift(pan, k === K.bees || k === K.swirl);
  }
  shell(x0, y0, x1, y1, T, o) { this.S.push({ x0, y0, x1, y1, T, t: 0, x: x0, y: y0, ...o }); }
  col(c, i = R()) { return c === RAINBOW ? COLORS[Math.floor(i * 8) % 8] : COLORS[c]; }
  add(p) { if (this.P.length < 5200) this.P.push(p); }
  // one spark: a direction and speed (vx, vy as how far it gets, in pixels), k: how fast the air slows it, g: how hard it falls
  spark(x, y, vx, vy, o) { const k = o.k || 2.3; this.add({ x, y, px: x, py: y, vx: vx * k, vy: vy * k, k, g: (o.g ?? .16) * this.u, age: -(o.wait || 0), life: o.life || 1.8, c: o.c, c2: o.c2 || o.c, w: (o.w || 1.5) * this.d, long: o.long, tw: o.tw || 0, hot: o.hot ?? .22, end: o.end, curl: o.curl }); }
  ball(x, y, rad, n, o, shell = .78) { n = Math.round(n * this.q); for (let i = 0; i < n; i++) { const z = 1 - 2 * (i + .5) / n, a = i * 2.39996 + R() * .3, q = Math.sqrt(1 - z * z), s = rad * (shell + R() * (1.04 - shell)), v = typeof o === 'function' ? o(i, n) : o; this.spark(x, y, q * Math.cos(a) * s, (q * Math.sin(a) * .97 + z * .12) * s, { ...v, life: (v.life || 1.8) * (.8 + R() * .35) }); } }
  burst(x, y, k, c, s) {
    const rad = this.u * [.125, .19, .285][s], n = [.62, 1, 1.6][s], C = this.col(c), pan = x / this.W * 1.6 - .8, life = [.85, 1, 1.25][s]; let crack = 0;
    this.flash.push({ x, y, c: C[1], r: rad * 3.4, t: 0, v: [.3, .42, .6][s] }); for (let i = 0; i < 3 + s; i++) this.smoke.push({ x: x + (R() - .5) * rad, y: y + (R() - .5) * rad, r: rad * (.35 + R() * .3), t: 0, life: 3.5 + R() * 2, c: C[1] }); if (this.smoke.length > 46) this.smoke.splice(0, this.smoke.length - 46);
    const name = KINDS[k]?.[0], two = () => { const q = this.col(c); return { c: q[1], c2: R() < .5 ? q[2] : q[1] }; };
    if (k >= L0 || PICTURES[name]) {
      const pts = picture(k), tilt = (R() - .5) * .22, ca = Math.cos(tilt), sa = Math.sin(tilt), S = rad * (k >= L0 ? .82 : 1.02), w = [2.8, 3.8, 5][s];
      for (const [a, b, q] of pts) { const j = 1 + (R() - .5) * .03, col = typeof q === 'string' ? q : c === RAINBOW ? COLORS[Math.floor((Math.atan2(b, a) / TAU + .5) * 8) % 8][1] : k >= L0 ? C[1] : C[1 + q]; this.spark(x, y, (a * ca - b * sa) * S * j, (a * sa + b * ca) * S * j, { c: col, w, k: 3, g: .045, life: 2.5 * life * (.94 + R() * .1), hot: .1, tw: R() < .25 ? .5 : 0 }); }
      this.ball(x, y, rad * .25, 14, { c: WHITE, life: .5, w: 1 });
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
    else if (name === 'double') { this.ball(x, y, rad * 1.12, 90 * n, () => ({ ...two(), w: 1.8 })); const e = c === RAINBOW ? COLORS[R() < .5 ? 0 : 8] : COLORS[c === 8 ? 5 : 8], o = this.ball; o.call(this, x, y, rad * .55, 60 * n, () => ({ c: e[1], c2: C[1], wait: .28, w: 2, life: 1.9 * life })); setTimeout(() => this.snd.boom(0, pan), 280); }
    this.snd.boom(s, pan); if (crack) setTimeout(() => this.snd.crackle(crack, .8, pan), name === 'crackle' ? 850 : 650);
  }

  // ---- a moment later
  step(dt) {
    this.t += dt * 1000; while (this.queue.length && this.queue[0][0] <= this.t) this.fire(this.queue.shift()[1]);
    for (const s of this.S) {
      s.t += dt; const v = Math.min(1, s.t / s.T), e = 1 - (1 - v) ** 1.9, ox = s.x, oy = s.y; s.x = s.x0 + (s.x1 - s.x0) * e; s.y = s.y0 + (s.y1 - s.y0) * e; const C = s.comet ? COLORS[s.c][1] : GOLD;
      this.add({ x: s.x, y: s.y, px: ox, py: oy, vx: 0, vy: 0, k: 1, g: 0, age: 0, life: s.comet ? .12 : .07, c: C, c2: C, w: (s.comet ? 3 : 1.7) * this.d * (1 - v * .4), long: s.comet, tw: 0, hot: 1 });
      for (let i = 0; i < (s.comet ? 3 : 1); i++) if (R() < .7 * this.q) this.spark(ox + (s.x - ox) * R(), oy + (s.y - oy) * R(), (R() - .5) * this.u * .02, R() * this.u * .02, { c: C, c2: '#ff7a2a', life: .25 + R() * (s.comet ? .7 : .35), w: .9, g: .1, hot: 0 });
      if (v >= 1) { s.gone = 1; if (!s.comet) this.burst(s.x, s.y, s.k, s.c, s.s); }
    }
    this.S = this.S.filter((s) => !s.gone);
    for (const e of this.em) { e.t += dt; e.n += dt * 110 * this.q * Math.min(1, e.t * 3, (e.life - e.t) * 2); const up = this.H * [.16, .24, .33][e.s]; while (e.n > 1) { e.n--; const C = this.col(e.c); this.spark(e.x + (R() - .5) * 3, this.ground, (R() + R() + R() - 1.5) * up * .3, -up * (.72 + R() * .5), { c: C[1], c2: C[2], w: 1.3, k: 1.7, g: .75, life: .9 + R() * .5, tw: .3, hot: .3 }); } }
    this.em = this.em.filter((e) => e.t < e.life);
    const more = []; let o = 0;
    for (const p of this.P) {
      p.age += dt; if (p.age < 0) { this.P[o++] = p; continue; } p.px = p.x; p.py = p.y; const f = Math.exp(-p.k * dt); p.vx *= f; p.vy = p.vy * f + p.g * dt; if (p.curl) { const a = p.curl * dt, x = p.vx; p.vx = x * Math.cos(a) - p.vy * Math.sin(a); p.vy = x * Math.sin(a) + p.vy * Math.cos(a); }
      p.x += p.vx * dt + 6 * this.d * dt; p.y += p.vy * dt; if (p.age < p.life && p.y < this.ground + 2) this.P[o++] = p; else if (p.end && p.y < this.ground) more.push(p);
    }
    this.P.length = o;
    for (const p of more) { if (p.end === 'pop') for (let i = 0; i < 5; i++) { const a = R() * TAU, v = this.u * .022 * (.5 + R()); this.spark(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, { c: '#fff3c8', c2: GOLD, w: 1.5, life: .16 + R() * .3, k: 6, tw: 1, g: .05, hot: .9, wait: R() * .35 }); } else for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + .78, v = this.u * .062; for (let j = 0; j < 3; j++) this.spark(p.x, p.y, Math.cos(a) * v * (1 - j * .12), Math.sin(a) * v * (1 - j * .12), { c: p.c, c2: WHITE, w: 2.1 - j * .4, long: 1, life: 1, k: 3, g: .1 }); } }
    for (const s of this.smoke) { s.t += dt; s.x += this.u * .012 * dt; s.y -= this.u * .004 * dt; } this.smoke = this.smoke.filter((s) => s.t < s.life);
    for (const s of this.flash) s.t += dt; this.flash = this.flash.filter((s) => s.t < .45);
  }

  // ---- drawing
  lines(dt) {
    const B = new Map(), put = (c, w, a, long, p) => { const q = Math.min(6, Math.ceil(a * 6)); if (q < 1) return; const key = c + (long ? 'L' : 'S') + Math.round(w * 2) + q; let b = B.get(key); if (!b) B.set(key, b = { c, w: Math.round(w * 2) / 2 || .5, a: q / 6, long, p: [] }); b.p.push(p.px, p.py, p.x, p.y); };
    for (const p of this.P) {
      if (p.age < 0) continue; const v = p.age / p.life; let a = v < .55 ? 1 : 1 - (v - .55) / .45; if (p.tw && R() < p.tw * .55 * Math.min(1, v * 2.5)) a *= .12; const w = p.w * (1 - v * .35), go = Math.hypot(p.x - p.px, p.y - p.py); a *= Math.min(1, (p.long ? .2 : .34) + .7 * go / (w * 1.3));   // a slow spark is drawn over itself, which would turn it white
     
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
    if (this.P.length > 300) { this.slow += ms > 26 ? 1 : ms < 19 ? -.4 : 0; if (this.slow > 24) { this.q = Math.max(.35, this.q * .8); this.slow = 0; } if (this.slow < -300) { this.q = Math.min(1, this.q * 1.15); this.slow = 0; } this.slow = Math.max(-301, this.slow); }
  }
}
// smoke lit by a burst: its color, a little gray
function mix2(c) { return '#' + rgb(c).map((v) => Math.round(v * .7 + 40).toString(16).padStart(2, '0')).join(''); }
