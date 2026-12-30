// 🎬 The bakery while a level is played: one canvas, drawn 60 times a second. Customers walk up to the counter with
// their orders in a bubble, the ovens bake, treats fly to the plates and to the customers, coins burst into the coin
// count. The rules stay in shift.js (the scene only calls its actions and plays its events); the pictures are in art.js.
import { BASES, TOPS, DRINKS, isDrink, emoji, label, same } from './bake.js';
import { rr, grad, rgrad, mix, shade, drawItem, drawTopping, drawPerson, person, drawCoin, drawStar, drawHeart } from './art.js';

const NOW = () => performance.now(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => 1 - (1 - t) ** 3;
const pop = (t) => (t >= 1 ? 1 : 1 + Math.sin(t * Math.PI) * .28 * (1 - t));          // squash and stretch after a tap: 1 → bigger → 1
const FONT = (px, w = 700) => `${w} ${Math.round(px)}px Fredoka, "Trebuchet MS", system-ui, sans-serif`;
const OVEN = [['#dee2e6', '#adb5bd'], ['#a5d8ff', '#4dabf7'], ['#ffc9c9', '#ff6b6b'], ['#ffd8a8', '#e8590c'], ['#fff3bf', '#f59f00'], ['#d0bfff', '#7950f2']];
const what = (w) => (/s$|milk|juice|cocoa/.test(label(w.b)) ? '' : 'a ') + label(w.b) + (w.t.length ? ' with ' + w.t.map(label).join(' and ') : '');
const CHAIR = ['#c98f4e', '#ff8787', '#74c0fc', '#b197fc', '#ffd43b', '#63e6be'];

export class Scene {
  // o: { S (the Shift), mode, lv, fixed (practice), up (upgrade levels), sound: { note, good, oops, tada }, say(text), onEnd(stars), onStep(), allowed(x) }
  constructor(host, o) {
    Object.assign(this, o); this.host = host; host.scene = this; this.cv = document.createElement('canvas'); this.cv.className = 'scene'; host.append(this.cv); this.c = this.cv.getContext('2d');
    this.cache = new Map(); this.fx = []; this.parts = []; this.texts = []; this.bumps = {}; this.cs = []; this.leavers = []; this.hide = {}; this.who = 0;
    this.shown = 0; this.combo = 0; this.lastPaid = -1e9; this.starsLit = 0; this.share = {}; this.sel = -1; this.paused = false; this.t0 = NOW(); this.shake = 0; this.lastAct = NOW(); this.g = {};
    this.bases = BASES.filter((b) => (this.fixed ? b[0] === 'cupcake' : b[5] <= this.lv)); this.drinks = DRINKS.filter((x) => !this.fixed && x[5] <= this.lv);
    this.tops = TOPS.filter((x) => (this.fixed ? x[0] === 'choc' : x[3] <= (this.mode === 'kid' ? Math.ceil(this.lv * .8) : this.lv)));
    this.resize(); this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.cv.addEventListener('pointerdown', (e) => this.onDown(e)); this.cv.addEventListener('pointermove', (e) => this.onMove(e)); this.cv.addEventListener('pointerup', (e) => this.onUp(e)); this.cv.addEventListener('pointercancel', () => this.drag = null);
    this.last = NOW(); this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.cv.remove(); this.dead = true; }

  // ── where everything goes, worked out from the size of the screen
  resize() {
    const r = this.host.getBoundingClientRect(), W = Math.max(300, Math.round(r.width)), H = Math.max(360, Math.round(r.height)); this.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (W === this.W && H === this.H) return; this.W = W; this.H = H; this.cv.width = W * this.dpr; this.cv.height = H * this.dpr; this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
    const S = this.S, wide = W / H > 1.15, side = Math.max(8, (W - Math.min(W, 1100)) / 2), L = side, R = W - side, IW = R - L;
    const hudH = clamp(H * .065, 34, 48), cY = Math.round(H * (wide ? .43 : .4)), cH = clamp(H * .12, 64, 104), kY = cY + cH;
    this.L = { W, H, L, R, IW, hudH, cY, cH, kY, wide };
    // seats
    const n = S.p.seats, sw = Math.min(250, IW / n); this.seat = Array.from({ length: n }, (_, i) => ({ x: L + IW / 2 + (i - (n - 1) / 2) * sw, w: sw }));
    const ch = clamp(Math.min(sw * 1.05, (cY - hudH) * .62), 60, 190); this.ch = ch; this.bubble = { y: hudH + 8, h: clamp(sw * .42, 48, 84) };
    this.headY = cY - ch * .42;   // where the neck sits: shoulders down behind the counter
    if (this.headY - ch * .62 < this.bubble.y + this.bubble.h + 18) { const s = (cY - this.bubble.y - this.bubble.h - 18) / 1.04; this.ch = Math.max(56, s); this.headY = cY - this.ch * .42; }
    // plates and the bin along the counter
    const np = S.plates.length + 1, pw = Math.min(cH * 1.15, (IW - 10) / np - 8); this.plate = Array.from({ length: np - 1 }, (_, i) => ({ x: L + IW / 2 + (i - (np - 1) / 2) * (pw + 8), y: cY + cH * .52, w: pw }));
    this.bin = { x: L + IW / 2 + ((np - 1) / 2) * (pw + 8), y: cY + cH * .52, w: pw * .82 };
    // ovens and drink machines
    const st = S.ovens.length + (this.drinks.length ? S.machines.length : 0), rest = H - kY, sH = clamp(rest * .44, 92, 200), sw2 = Math.min(sH * .95, 170, (IW - 8) / st - 10);
    this.stations = []; for (let i = 0; i < st; i++) { const m = i >= S.ovens.length; this.stations.push({ x: L + IW / 2 + (i - (st - 1) / 2) * (sw2 + 10) + (m ? 8 : 0), y: kY + 10, w: sw2, h: sH - 18, m, i: m ? i - S.ovens.length : i }); }
    // the pantry: treats, drinks, toppings, in two or three rows
    const A = this.bases.map((b) => ({ k: 'bake', key: b[0] })), B = this.drinks.map((x) => ({ k: 'bake', key: x[0], drink: 1 })), C = this.tops.map((x) => ({ k: 'top', key: x[0] }));
    const cap = Math.max(4, Math.floor(IW / 66)); let rows = A.length + B.length <= cap && C.length <= cap ? [[...A, ...B], C] : A.length <= cap && B.length + C.length <= cap ? [A, [...B, ...C]] : [A, B, C].filter((x) => x.length);
    rows = rows.filter((x) => x.length); const pY = kY + sH, pH = H - pY - 8, most = Math.max(...rows.map((x) => x.length)), bs = Math.min(96, (pH - (rows.length - 1) * 8) / rows.length, (IW - 8) / most - 8);
    this.btns = []; rows.forEach((row, j) => { const y = pY + (pH - rows.length * bs - (rows.length - 1) * 8) / 2 + j * (bs + 8); row.forEach((b, i) => this.btns.push({ ...b, x: L + IW / 2 + (i - (row.length - 1) / 2) * (bs + 8), y: y + bs / 2, w: bs })); });
    this.bg = null; this.fg = null; this.cache.clear();
  }
  // ── a picture, drawn once and then copied: key names it, w × h is its size, draw paints it around the middle
  sprite(key, w, h, draw) {
    let s = this.cache.get(key); if (s) return s; if (this.cache.size > 500) this.cache.clear();
    s = document.createElement('canvas'); s.width = Math.ceil(w * this.dpr); s.height = Math.ceil(h * this.dpr); const c = s.getContext('2d'); c.scale(this.dpr, this.dpr); c.translate(w / 2, h / 2); draw(c); s.w = w; s.h = h; this.cache.set(key, s); return s;
  }
  blit(s, x, y, k = 1, rot = 0, a = 1) { const c = this.c; if (k === 1 && !rot && a === 1) return c.drawImage(s, x - s.w / 2, y - s.h / 2, s.w, s.h); c.save(); c.globalAlpha *= a; c.translate(x, y); if (rot) c.rotate(rot); c.scale(k, k); c.drawImage(s, -s.w / 2, -s.h / 2, s.w, s.h); c.restore(); }
  item(it, size, p = 1) { const z = Math.round(size), q = Math.round(p * 12) / 12; return this.sprite(`i|${it.b}|${(it.t || []).join(',')}|${q}|${z}`, z * 1.25, z * 1.25, (c) => drawItem(c, it, z, q)); }

  // ── the room: wall, window and shelves behind the customers (bg); the counter and kitchen in front of them (fg)
  paintBack() {
    const { W, cY } = this.L, c = document.createElement('canvas'); c.width = W * this.dpr; c.height = cY * this.dpr; const x = c.getContext('2d'); x.scale(this.dpr, this.dpr);
    x.fillStyle = grad(x, 0, 0, 0, cY, '#ffe8f0', '#ffd6e4'); x.fillRect(0, 0, W, cY);
    x.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < W; i += 46) x.fillRect(i, 0, 22, cY);
    x.fillStyle = 'rgba(230,73,128,.18)'; for (let i = 23; i < W; i += 46) for (let y = 24; y < cY; y += 46) { x.beginPath(); x.arc(i + 11, y, 3, 0, 7); x.fill(); }
    // two windows with sky, a cloud and curtains
    for (const fx of [.14, .86]) { const ww = Math.min(170, W * .17), wh = cY * .42, wx = W * fx - ww / 2, wy = cY * .2;
      rr(x, wx - 6, wy - 6, ww + 12, wh + 12, 14); x.fillStyle = '#fff'; x.fill(); rr(x, wx, wy, ww, wh, 10); x.fillStyle = grad(x, 0, wy, 0, wy + wh, '#a5d8ff', '#e7f5ff'); x.fill();
      x.fillStyle = '#fff'; for (const [a, b, r] of [[.3, .35, .12], [.42, .3, .15], [.55, .37, .11]]) { x.beginPath(); x.arc(wx + ww * a, wy + wh * b, ww * r, 0, 7); x.fill(); }
      x.fillStyle = '#8ce99a'; x.beginPath(); x.ellipse(wx + ww * .5, wy + wh, ww * .7, wh * .28, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#ff8fab'; for (const s of [0, 1]) { x.beginPath(); const cx = s ? wx + ww + 4 : wx - 4; x.moveTo(cx, wy - 8); x.quadraticCurveTo(cx + (s ? -ww * .3 : ww * .3), wy + wh * .5, cx, wy + wh + 6); x.lineTo(cx + (s ? 10 : -10), wy + wh + 6); x.lineTo(cx + (s ? 10 : -10), wy - 8); x.fill(); }
      rr(x, wx - 14, wy - 14, ww + 28, 10, 5); x.fillStyle = '#c2255c'; x.fill(); }
    // a shelf of jars in the middle, under the sign
    const sx = W / 2, sw = Math.min(W * .4, 360), sy = cY * .52; x.fillStyle = '#b97a3d'; rr(x, sx - sw / 2, sy, sw, 9, 4); x.fill();
    const J = ['#ffc9de', '#ffe066', '#b2f2bb', '#a5d8ff', '#d0bfff', '#ffd8a8']; for (let i = 0; i < 6; i++) { const jx = sx - sw / 2 + sw * (i + .5) / 6, jh = 22 + (i % 3) * 6; rr(x, jx - 11, sy - jh, 22, jh, 6); x.fillStyle = J[i]; x.fill(); x.lineWidth = 2; x.strokeStyle = 'rgba(90,53,36,.5)'; x.stroke(); rr(x, jx - 12, sy - jh - 5, 24, 6, 3); x.fillStyle = '#e8590c'; x.fill(); }
    // the awning along the top
    const ah = 18; for (let i = 0; i < W; i += 40) { x.fillStyle = (i / 40) % 2 ? '#fff' : '#f06595'; x.fillRect(i, 0, 40, ah); x.beginPath(); x.arc(i + 20, ah, 20, 0, Math.PI); x.fill(); }
    x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, ah + 18, W, 4);
    return c;
  }
  paintFront() {
    const { W, H, cY, cH, kY } = this.L, c = document.createElement('canvas'); c.width = W * this.dpr; c.height = (H - cY) * this.dpr; const x = c.getContext('2d'); x.scale(this.dpr, this.dpr); x.translate(0, -cY);
    // kitchen: tiles and floor
    x.fillStyle = '#fff9db'; x.fillRect(0, kY, W, H - kY); const t = 34; for (let yy = kY; yy < H; yy += t) for (let xx = ((yy - kY) / t % 2) * t; xx < W; xx += t * 2) { x.fillStyle = 'rgba(255,212,59,.22)'; x.fillRect(xx, yy, t, t); }
    x.fillStyle = grad(x, 0, kY, 0, kY + 14, 'rgba(0,0,0,.16)', 'rgba(0,0,0,0)'); x.fillRect(0, kY, W, 14);
    // the counter: a wooden top and a front panel
    x.fillStyle = grad(x, 0, cY, 0, cY + cH, '#e7b27a', '#c98f4e', '#a86b32'); x.fillRect(0, cY, W, cH);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, cY, W, 5); x.fillStyle = 'rgba(90,53,36,.35)'; x.fillRect(0, cY + cH - 5, W, 5);
    x.strokeStyle = 'rgba(90,53,36,.12)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, cY + 14 + i * cH / 4.5); x.bezierCurveTo(W * .3, cY + 8 + i * cH / 4.5, W * .6, cY + 20 + i * cH / 4.5, W, cY + 12 + i * cH / 4.5); x.stroke(); }
    // kitchen things in the space beside the ovens: a fridge on the left, flour sacks and a plant on the right
    const sx0 = Math.min(...this.stations.map((o) => o.x - o.w / 2)), sx1 = Math.max(...this.stations.map((o) => o.x + o.w / 2)), sy = this.stations[0].y, sh = this.stations[0].h;
    if (sx0 - this.L.L > 120) { const fw = Math.min(110, (sx0 - this.L.L) * .6), fh = sh * 1.05, fx = sx0 - 24 - fw, fy = sy + sh - fh;
      rr(x, fx, fy + 6, fw, fh, 14); x.fillStyle = 'rgba(90,53,36,.2)'; x.fill(); rr(x, fx, fy, fw, fh, 14); x.fillStyle = grad(x, fx, 0, fx + fw, 0, '#e7f5ff', '#a5d8ff'); x.fill(); x.lineWidth = 3; x.strokeStyle = '#5a3524'; x.stroke();
      x.beginPath(); x.moveTo(fx, fy + fh * .38); x.lineTo(fx + fw, fy + fh * .38); x.stroke(); for (const yy of [fy + fh * .12, fy + fh * .48]) { rr(x, fx + fw * .78, yy, 6, fh * .18, 3); x.fillStyle = '#868e96'; x.fill(); }
      for (const [a, b, col] of [[.2, .2, '#ff8787'], [.45, .26, '#ffd43b'], [.3, .6, '#69db7c'], [.55, .7, '#b197fc']]) { x.beginPath(); x.arc(fx + fw * a, fy + fh * b, fw * .07, 0, 7); x.fillStyle = col; x.fill(); } }
    if (this.L.R - sx1 > 120) { const bw = Math.min(70, (this.L.R - sx1) * .32), base = sy + sh;
      for (const [dx, dy, k] of [[0, 0, 1], [bw * .95, 0, 1], [bw * .48, -bw * .8, .9]]) { const bx = sx1 + 28 + dx, by = base + dy, w = bw * k, h = bw * 1.05 * k; rr(x, bx, by - h, w, h, w * .3); x.fillStyle = grad(x, bx, 0, bx + w, 0, '#fff9db', '#ffe8a1'); x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#5a3524'; x.stroke(); x.font = FONT(w * .22); x.textAlign = 'center'; x.fillStyle = '#c2255c'; x.fillText('FLOUR', bx + w / 2, by - h * .4); }
      const px = sx1 + 28 + bw * 2.4, py = base; if (px + 30 < this.L.R) { rr(x, px - 18, py - 34, 36, 34, 8); x.fillStyle = '#e8590c'; x.fill(); x.stroke(); x.fillStyle = '#40c057'; for (const [a, l] of [[-.5, 40], [0, 52], [.5, 40], [-.9, 30], [.9, 30]]) { x.save(); x.translate(px, py - 30); x.rotate(a); x.beginPath(); x.ellipse(0, -l / 2, 8, l / 2, 0, 0, 7); x.fill(); x.restore(); } } }
    return c;
  }

  // ── the game clock: tick the rules, play their events, move everything, draw
  frame(t) {
    if (this.dead) return; this.raf = requestAnimationFrame((u) => this.frame(u)); const dt = Math.min(.1, (t - this.last) / 1000); this.last = t;
    if (!this.paused && !document.hidden && !this.S.done) { this.S.tick(dt); const ev = this.S.ev.splice(0); for (const e of ev) this.on(e); }
    else if (this.S.done && this.S.ev.length) for (const e of this.S.ev.splice(0)) this.on(e);
    this.shown += (this.S.coins - this.shown) * Math.min(1, dt * 8); if (Math.abs(this.S.coins - this.shown) < .5) this.shown = this.S.coins;
    for (const p of this.parts) { p.life -= dt; p.vy += (p.g ?? 300) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + (p.vr || 0) * dt; }
    this.parts = this.parts.filter((p) => p.life > 0); this.texts = this.texts.filter((x) => t - x.t0 < x.ms); this.shake = Math.max(0, this.shake - dt * 30);
    this.draw(t);
  }
  on(e) {
    const t = NOW(), s = this.sound;
    if (e.k === 'arrive') { const n = this.seat.length, from = this.seat[e.i].x < this.W / 2 ? -1 : 1; this.cs[e.i] = { P: person(this.S.seats[e.i].face, this.who++ * 7 + e.i), t0: t, from, blink: t + 1500 + Math.random() * 2500, ph: Math.random() * 6 }; s.note(880, .06); s.note(1175, .08, .08); }
    if (e.k === 'ready') { const o = this.where(e.from); if (o) { this.burst(o.x, o.y - o.h * .1, 8, 'spark'); s.note(1320, .08, 0, 'sine'); } }
    if (e.k === 'plate') { const o = this.where(e.from), p = this.plate[e.i]; if (this.sel < 0 && !isDrink(e.b)) this.sel = e.i; if (o && p) { this.hide[e.i] = t + 420; this.fly({ it: { b: e.b, t: [] }, x0: o.x, y0: o.y, x1: p.x, y1: p.y - p.w * .08, s0: o.w * .5, s1: p.w * .78, ms: 420, arc: 70, done: () => { this.bump('pl' + e.i); this.burst(p.x, p.y, 5, 'crumb'); s.note(660, .05); } }); } }
    if (e.k === 'leave') { const c = this.cs[e.i]; if (c) this.leavers.push({ P: c.P, x: this.seat[e.i].x, t0: t, mood: 'mad', dir: c.from }); this.cs[e.i] = null; s.oops(); this.combo = 0; this.shake = 8; this.puff(this.seat[e.i].x, this.headY - this.ch * .3); this.say('😠 A customer got tired of waiting'); }
    if (e.k === 'got') { s.good(); this.bump('s' + e.i); this.burst(this.seat[e.i].x, this.headY - this.ch * .5, 4, 'heart'); }
    if (e.k === 'paid') {
      const c = this.cs[e.i], x = this.seat[e.i].x, y = this.headY - this.ch * .4; s.good(); s.note(1568, .1, .1);
      if (c) this.leavers.push({ P: c.P, x, t0: t, mood: 'joy', dir: -c.from }); this.cs[e.i] = null;
      this.combo = t - this.lastPaid < 9000 ? this.combo + 1 : 1; this.lastPaid = t;
      this.text(`+${e.m}`, x, y - this.ch * .3, '#f59f00', 34); this.burst(x, y, 10, 'heart'); this.coins(x, y, Math.min(8, 3 + Math.round(e.m / 8)));
      const q = this.share[e.i]; if (q > .72) this.text(['Super fast!', 'Perfect!', 'Wow!'][this.who % 3], x, y - this.ch * .75, '#7048e8', 26, 300);
      if (this.combo >= 2) { this.text(`Combo ×${this.combo}!`, this.W / 2, this.L.cY - 20, '#e64980', 40, 450); this.burst(this.W / 2, this.L.cY - 30, 14, 'spark'); s.note(1047, .08, .2); s.note(1319, .1, .3); }
    }
    if (e.k === 'end') { this.closed = t; setTimeout(() => !this.dead && this.onEnd(e.stars), 1300); }
    this.onStep?.();
  }
  where(id) { if (!id) return null; const m = id[0] === 'm', i = +id.slice(1); return this.stations.find((s) => s.m === m && s.i === i); }
  bump(k) { this.bumps[k] = NOW(); }
  text(s, x, y, col, size, delay = 0) { this.texts.push({ s, x, y, col, size, t0: NOW() + delay, ms: 1200 + delay }); }
  burst(x, y, n, type) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 160; this.parts.push({ type, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: type === 'heart' ? -40 : 380, life: .6 + Math.random() * .5, max: 1.1, size: type === 'crumb' ? 5 : type === 'heart' ? 16 : 12, col: ['#ffd43b', '#ff8787', '#74c0fc', '#8ce99a', '#da77f2'][i % 5], vr: (Math.random() - .5) * 8 }); } }
  puff(x, y) { for (let i = 0; i < 8; i++) this.parts.push({ type: 'puff', x: x + (Math.random() - .5) * 40, y, vx: (Math.random() - .5) * 60, vy: -40 - Math.random() * 40, g: -20, life: .9, max: .9, size: 14 + Math.random() * 12 }); }
  steam(x, y) { this.parts.push({ type: 'steam', x: x + (Math.random() - .5) * 14, y, vx: (Math.random() - .5) * 10, vy: -30, g: -10, life: 1.2, max: 1.2, size: 6 + Math.random() * 6 }); }
  coins(x, y, n) {
    const hx = this.L.L + 8 + this.L.hudH * .42, hy = this.L.hudH / 2 + 4;
    for (let k = 0; k < n; k++) this.fx.push({ coin: 1, x0: x + (Math.random() - .5) * 40, y0: y, x1: hx, y1: hy, s0: 26, s1: 20, t0: NOW() + 120 + k * 80, ms: 620, arc: 90 + Math.random() * 40, done: () => { this.bump('hud'); this.sound.note(1800 + k * 110, .04, 0, 'sine', .06); } });
  }
  fly(o) { this.fx.push({ t0: NOW(), ...o }); }
  say(t) { this.sayFn?.(t); }

  // ── taps and drags
  pt(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  hit({ x, y }) {
    const inC = (o, k = .5) => Math.abs(x - o.x) <= o.w * k && Math.abs(y - o.y) <= o.w * k;
    for (const b of this.btns) if (inC(b, .54)) return b.k === 'bake' ? { bake: b.key, b } : { top: b.key, b };
    for (let i = 0; i < this.plate.length; i++) if (inC(this.plate[i], .55)) return { pl: String(i) };
    if (inC(this.bin, .6)) return { a: 'toss' };
    for (let i = 0; i < this.seat.length; i++) { const s = this.seat[i]; if (this.S.seats[i] && Math.abs(x - s.x) < s.w / 2 && y > this.bubble.y - 6 && y < this.L.cY + 10) return { s: String(i) }; }
    for (const o of this.stations) if (Math.abs(x - o.x) < o.w / 2 && y > o.y && y < o.y + o.h) return { st: o };
    return null;
  }
  // a tap acts on what was pressed (a finger that slides a little still counts); a drag moves a treat from a plate to a
  // customer or the bin, a topping from the pantry onto a treat, or a treat from the pantry into an oven
  onDown(e) { e.preventDefault?.(); const p = this.pt(e), h = this.hit(p); this.press = { p, h, t: NOW() }; try { this.cv.setPointerCapture?.(e.pointerId); } catch {} }
  onMove(e) {
    const q = this.press; if (!q || !q.h) return; const p = this.pt(e), h = q.h;
    if (!this.drag && Math.hypot(p.x - q.p.x, p.y - q.p.y) > 14 && !this.S.done && !this.paused) {
      if (h.pl != null && this.S.plates[+h.pl] && (!this.fixed || this.allowed({ pl: h.pl }))) this.drag = { i: +h.pl };
      else if (h.bake || h.top) this.drag = { btn: h };
    }
    if (this.drag) { this.drag.x = p.x; this.drag.y = p.y; }
  }
  onUp(e) {
    const q = this.press; this.press = null; if (!q) return; const p = this.pt(e);
    if (this.drag) { const d = this.drag; this.drag = null; const h = this.hit(p);
      if (d.btn) { if (d.btn.top && h?.pl != null && this.S.plates[+h.pl]) this.sel = +h.pl; if (!(h?.bake || h?.top) || h.b === d.btn.b) this.act(d.btn, p); return; }
      if (h?.s != null) { this.sel = d.i; this.act({ s: h.s }, p); } else if (h?.a === 'toss') { this.sel = d.i; this.act({ a: 'toss' }, p); } else this.fly({ it: this.S.plates[d.i], x0: p.x, y0: p.y, x1: this.plate[d.i].x, y1: this.plate[d.i].y, s0: this.plate[d.i].w * .78, s1: this.plate[d.i].w * .78, ms: 200, arc: 0, done: () => this.bump('pl' + d.i) }); this.hide[d.i] = NOW() + 200; return; }
    const key = (h) => h && JSON.stringify([h.pl, h.bake, h.top, h.s, h.a, h.st?.m, h.st?.i]), h = this.hit(p);
    if (h && key(h) === key(q.h)) this.act(h, p); else if (q.h) this.act(q.h, p);
  }
  // what a tap does (x looks like the old buttons' data: bake, top, pl, s or a)
  act(x, p) {
    const S = this.S, s = this.sound; if (S.done || this.paused) return; if (this.fixed && !this.allowed(x)) return; this.lastAct = NOW();
    const nope = (k, t) => { s.oops(); if (k) this.bump(k); if (t) this.say(t); };
    if (x.bake) { const b = x.b, where = S.bake(x.bake); this.bump('b' + x.bake);
      if (where) { const o = this.where(where); s.note(520, .06); this.burst(b.x, b.y, 4, 'crumb'); this.fly({ it: { b: x.bake, t: [] }, p: 0, x0: b.x, y0: b.y, x1: o.x, y1: o.y + o.h * .52, s0: b.w * .7, s1: o.w * .5, ms: 340, arc: 60, done: () => { this.bump('o' + where); s.note(400, .05, 0, 'sine'); } }); }
      else nope('b' + x.bake, isDrink(x.bake) ? 'The drink machine is busy.' : 'All the ovens are busy.'); }
    if (x.pl != null) { const i = +x.pl; if (!S.plates[i]) return; this.sel = this.sel === i ? -1 : i; this.bump('pl' + i); s.note(700, .04); }
    if (x.top) { let i = this.sel >= 0 && S.plates[this.sel] && !isDrink(S.plates[this.sel].b) ? this.sel : -1;
      if (i < 0) { const can = S.plates.map((q, j) => (q && !isDrink(q.b) ? j : -1)).filter((j) => j >= 0); if (can.length === 1) i = this.sel = can[0]; }
      this.bump('t' + x.top);
      if (i < 0) nope('t' + x.top, S.plates.some(Boolean) ? 'Tap a treat on the counter first.' : 'Bake something first!');
      else if (S.top(i, x.top)) { const b = x.b, pl = this.plate[i]; s.note(990, .05); this.hide['t' + i] = { k: x.top, until: NOW() + 300 };
        this.fly({ top: x.top, x0: b.x, y0: b.y, x1: pl.x, y1: pl.y - pl.w * .2, s0: b.w * .5, s1: pl.w * .4, ms: 300, arc: 80, done: () => { this.bump('pl' + i); this.burst(pl.x, pl.y - pl.w * .2, 6, x.top === 'sprinkles' ? 'spark' : 'crumb'); s.note(1180, .05); } }); }
      else nope('t' + x.top, S.plates[i].t.includes(x.top) ? `It already has ${label(x.top)}.` : 'That’s enough toppings!'); }
    if (x.s != null) { const si = +x.s; let i = this.sel >= 0 && S.fits(si, this.sel) >= 0 ? this.sel : S.plates.findIndex((_, j) => S.fits(si, j) >= 0); this.bump('s' + si);
      if (i >= 0) { const it = S.plates[i], pl = this.plate[i], c = S.seats[si]; this.share[si] = c.left / c.wait; S.serve(si, i); this.sel = -1;
        this.fly({ it, x0: pl.x, y0: pl.y, x1: this.seat[si].x, y1: this.bubble.y + this.bubble.h / 2, s0: pl.w * .78, s1: this.bubble.h * .7, ms: 340, arc: 90, done: () => s.note(880, .05, 0, 'sine') }); }
      else { let miss; const c = S.seats[si], w = c?.order.find((_, j) => !c.got[j]), sel = this.sel >= 0 && S.plates[this.sel];
        nope('s' + si, sel ? 'That’s not what they ordered.' : !w ? '' : (S.ovens.concat(S.machines)).some((o) => o?.b === w.b) ? (!S.plates.includes(null) && (S.ovens.concat(S.machines)).some((o) => o?.b === w.b && o.t <= 0) ? 'It’s done, but the plates are full. Tap a plate, then ♻️.' : 'It’s in the oven. It goes on a plate by itself when it’s done.') : (miss = S.plates.some((p) => p && p.b === w.b) && w.t.filter((t) => !S.plates.find((p) => p && p.b === w.b).t.includes(t))) ? (miss.length ? `Add ${miss.map(label).join(' and ')} from the bottom first.` : 'That’s not what they ordered.') : `Make ${what(w)} first: tap it at the bottom.`); } }
    if (x.st) { const o = x.st, it = (o.m ? S.machines : S.ovens)[o.i]; this.bump((o.m ? 'm' : 'o') + o.i);
      if (!it) nope(null, o.m ? 'Tap a drink at the bottom to pour it.' : 'Tap a treat at the bottom to bake it.');
      else if (it.t > 0) { s.note(500, .04); this.say('Almost done! It goes on a plate by itself.'); }
      else nope(null, 'All the plates are full! Tap a plate, then ♻️, to make room.'); }
    if (x.a === 'toss') { if (this.sel < 0 || !S.plates[this.sel]) return nope('bin', S.plates.some(Boolean) ? 'Tap a treat first, then the bin.' : ''); const pl = this.plate[this.sel], it = S.plates[this.sel];
      this.fly({ it, x0: pl.x, y0: pl.y, x1: this.bin.x, y1: this.bin.y - this.bin.w * .2, s0: pl.w * .7, s1: pl.w * .3, ms: 260, arc: 50, done: () => { this.bump('bin'); this.puff(this.bin.x, this.bin.y - this.bin.w * .4); } }); S.toss(this.sel); this.sel = -1; s.note(300, .08); }
    for (const v of S.ev.splice(0)) this.on(v); this.onStep?.();
  }
  // where something is on the screen, for the coach's 👆 (in page coordinates)
  spot(x) {
    const r = this.cv.getBoundingClientRect(), box = (o, h) => ({ left: r.left + o.x - o.w / 2, top: r.top + o.y - (h ?? o.w) / 2, width: o.w, height: h ?? o.w });
    if (x.bake || x.top) { const b = this.btns.find((q) => q.key === (x.bake || x.top)); return b && box(b); }
    if (x.s != null) { const s = this.seat[+x.s]; return { left: r.left + s.x - s.w * .35, top: r.top + this.bubble.y, width: s.w * .7, height: this.L.cY - this.bubble.y }; }
    if (x.oven) { const o = this.stations[0]; return { left: r.left + o.x - o.w / 2, top: r.top + o.y, width: o.w, height: o.h }; }
    return null;
  }

  // ── drawing
  draw(t) {
    const c = this.c, { W, H, L, R, cY, cH, kY, hudH } = this.L, S = this.S;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); if (this.shake) c.translate((Math.random() - .5) * this.shake, 0);
    this.g = this.fixed || S.done ? {} : this.guide(); const ready = new Set((this.g.serve || []).map((x) => x.pl)), want = new Set((this.g.serve || []).map((x) => x.si));
    this.bg ||= this.paintBack(); this.fg ||= this.paintFront(); c.drawImage(this.bg, 0, 0, W, cY);
    // chairs (the comfy chairs upgrade) behind each seat
    const cl = this.up.chairs || 0; if (cl) for (const s of this.seat) { const w = Math.min(s.w * .74, this.ch * .92), h = this.ch * .78, x0 = s.x - w / 2, y0 = cY - h, col = CHAIR[cl % CHAIR.length];
      c.beginPath(); c.moveTo(x0, cY); c.lineTo(x0, y0 + w * .42); c.quadraticCurveTo(x0, y0, s.x, y0); c.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + w * .42); c.lineTo(x0 + w, cY); c.closePath(); c.fillStyle = '#a0622d'; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(90,53,36,.7)'; c.stroke();
      const i = w * .1; c.beginPath(); c.moveTo(x0 + i, cY); c.lineTo(x0 + i, y0 + w * .44); c.quadraticCurveTo(x0 + i, y0 + i, s.x, y0 + i); c.quadraticCurveTo(x0 + w - i, y0 + i, x0 + w - i, y0 + w * .44); c.lineTo(x0 + w - i, cY); c.closePath(); c.fillStyle = grad(c, x0, 0, x0 + w, 0, shade(col, .2), col, shade(col, -.15)); c.fill();
      c.fillStyle = 'rgba(90,53,36,.35)'; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) { const bx = x0 + w * (.3 + q * .2) + (r % 2 ? w * .1 : 0), by = y0 + h * (.28 + r * .2); if (bx < x0 + w * .8) { c.beginPath(); c.arc(bx, by, w * .025, 0, 7); c.fill(); } } }
    // customers walking out, then the ones at the counter
    this.leavers = this.leavers.filter((v) => t - v.t0 < 1100);
    for (const v of this.leavers) { const k = (t - v.t0) / 1100, x = v.x + v.dir * ease(k) * this.W * .6, hop = Math.abs(Math.sin(k * Math.PI * (v.mood === 'joy' ? 3 : 5))) * (v.mood === 'joy' ? 26 : 10); this.person(v.P, x, this.headY - hop, v.mood, false, 1, 1 - k * .3); }
    this.seat.forEach((s, i) => { const cu = S.seats[i], v = this.cs[i]; if (!cu || !v) return; const k = clamp((t - v.t0) / 650, 0, 1), x = s.x + (1 - ease(k)) * v.from * (this.W * .55), hop = k < 1 ? Math.abs(Math.sin(k * Math.PI * 4)) * 18 : 0;
      const f = cu.left / cu.wait, mood = f < .25 ? 'mad' : f < .5 ? 'meh' : 'happy', shake = mood === 'mad' ? Math.sin(t / 40) * 2 : 0, bob = Math.sin(t / 420 + v.ph) * 2.5; if (t > v.blink + 130) v.blink = t + 1800 + Math.random() * 3000;
      const b = this.bumps['s' + i] ? pop((t - this.bumps['s' + i]) / 300) : 1; this.person(v.P, x + shake, this.headY + bob - hop, mood, t > v.blink, b); });
    c.drawImage(this.fg, 0, cY, W, H - cY);
    // hands resting on the counter
    this.seat.forEach((s, i) => { const v = this.cs[i]; if (!S.seats[i] || !v || t - v.t0 < 600) return; for (const d of [-1, 1]) { c.beginPath(); c.ellipse(s.x + d * this.ch * .26, cY + 5, this.ch * .075, this.ch * .055, 0, 0, 7); c.fillStyle = /🐻|🦁|🐯|🦊|🐵|🐹/.test(v.P.face) ? '#c78b52' : /🐸/.test(v.P.face) ? '#69c750' : v.P.skin; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(90,53,36,.7)'; c.stroke(); } });
    // the tip jar
    const tl = this.up.tips || 0; if (tl) { const jx = L + 24, jy = cY + 4, jw = 30, jh = 38; rr(c, jx - jw / 2, jy - jh, jw, jh, 8); c.fillStyle = 'rgba(214,240,255,.7)'; c.fill(); c.save(); c.clip(); for (let k = 0; k < tl * 3; k++) { c.save(); c.translate(jx - 9 + (k % 3) * 9, jy - 6 - Math.floor(k / 3) * 6); drawCoin(c, 11, .6); c.restore(); } c.restore(); c.lineWidth = 2.5; c.strokeStyle = '#5a3524'; c.stroke(); rr(c, jx - jw / 2 - 2, jy - jh - 4, jw + 4, 6, 3); c.fillStyle = '#e8590c'; c.fill(); }
    // plates and the bin
    this.plate.forEach((p, i) => { const it = S.plates[i], sel = this.sel === i && it, k = this.bumps['pl' + i] ? pop((t - this.bumps['pl' + i]) / 280) : 1, lift = sel ? -6 + Math.sin(t / 160) * 2 : 0;
      c.save(); c.translate(p.x, p.y + lift); c.scale(k, k);
      if (sel || ready.has(i)) { c.beginPath(); c.ellipse(0, p.w * .1, p.w * .62, p.w * .32, 0, 0, 7); c.fillStyle = ready.has(i) ? `rgba(64,192,87,${.5 + Math.sin(t / 150) * .25})` : `rgba(255,212,59,${.55 + Math.sin(t / 150) * .2})`; c.fill(); }
      c.beginPath(); c.ellipse(0, p.w * .14, p.w * .48, p.w * .2, 0, 0, 7); c.fillStyle = 'rgba(90,53,36,.22)'; c.fill();
      c.beginPath(); c.ellipse(0, p.w * .1, p.w * .48, p.w * .2, 0, 0, 7); c.fillStyle = it ? '#ffffff' : 'rgba(255,255,255,.7)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(90,53,36,.35)'; c.stroke();
      c.beginPath(); c.ellipse(0, p.w * .1, p.w * .32, p.w * .12, 0, 0, 7); c.strokeStyle = 'rgba(173,181,189,.6)'; c.stroke(); c.restore();
      const hide = this.hide[i] && t < this.hide[i], ht = this.hide['t' + i]; if (it && !hide && !(this.drag?.i === i)) { const shown = ht && t < ht.until ? { ...it, t: it.t.filter((q) => q !== ht.k) } : it; this.blit(this.item(shown, p.w * .78), p.x, p.y - p.w * .16 + lift, k); } });
    { const b = this.bin, open = this.sel >= 0 && S.plates[this.sel], k = this.bumps.bin ? pop((t - this.bumps.bin) / 300) : 1; c.save(); c.translate(b.x, b.y); c.scale(k, k); rr(c, -b.w * .32, -b.w * .28, b.w * .64, b.w * .62, 6); c.fillStyle = grad(c, -b.w / 2, 0, b.w / 2, 0, '#8ce99a', '#40c057'); c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#2b8a3e'; c.stroke();
      c.save(); c.translate(-b.w * .36, -b.w * .3); c.rotate(open ? -.5 : 0); rr(c, 0, -6, b.w * .72, 8, 4); c.fillStyle = '#2f9e44'; c.fill(); c.restore(); c.fillStyle = 'rgba(255,255,255,.7)'; c.font = FONT(b.w * .3); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♻', 0, b.w * .05); c.restore(); }
    // ovens and drink machines
    for (const o of this.stations) this.station(o, t);
    // the pantry buttons
    const G = this.g, hint = this.mode === 'kid' && G.do ? { [G.do.bake || G.do.top]: 1 } : {};
    for (const b of this.btns) if (hint[b.key]) { c.save(); c.translate(b.x, b.y); const a = .45 + Math.sin(t / 180) * .3; rr(c, -b.w / 2 - 6, -b.w / 2 - 6, b.w + 12, b.w + 12, b.w * .28); c.fillStyle = `rgba(255,212,59,${a})`; c.fill(); c.restore(); }
    for (const b of this.btns) { const k = this.bumps[(b.k === 'bake' ? 'b' : 't') + b.key] ? pop((t - this.bumps[(b.k === 'bake' ? 'b' : 't') + b.key]) / 260) : 1;
      const spr = this.sprite(`btn|${b.k}|${b.key}|${Math.round(b.w)}`, b.w + 8, b.w + 8, (x) => { const w = b.w, col = b.k === 'top' ? ['#fff', '#ffe3ec'] : b.drink ? ['#e7f5ff', '#a5d8ff'] : ['#fff4e6', '#ffd8a8'];
        rr(x, -w / 2, -w / 2 + 4, w, w, w * .22); x.fillStyle = 'rgba(90,53,36,.25)'; x.fill(); rr(x, -w / 2, -w / 2, w, w, w * .22); x.fillStyle = grad(x, 0, -w / 2, 0, w / 2, col[0], col[1]); x.fill(); x.lineWidth = 2.5; x.strokeStyle = 'rgba(90,53,36,.35)'; x.stroke();
        x.save(); x.translate(0, -w * .02); if (b.k === 'top') drawTopping(x, b.key, w * .82); else drawItem(x, { b: b.key, t: [] }, w * .74, 1); x.restore(); });
      this.blit(spr, b.x, b.y, k); }
    // customers' order bubbles and how patient they are
    this.seat.forEach((s, i) => { const cu = S.seats[i], v = this.cs[i]; if (!cu || !v || t - v.t0 < 500) return; const a = clamp((t - v.t0 - 500) / 200, 0, 1), f = cu.left / cu.wait, n = cu.order.length, bh = this.bubble.h, bw = Math.min(s.w * .92, bh * (n === 1 ? 1.25 : 2.1)), bx = s.x - bw / 2, by = this.bubble.y, wob = f < .25 ? Math.sin(t / 50) * 1.5 : 0;
      const k = (this.bumps['s' + i] ? pop((t - this.bumps['s' + i]) / 300) : 1) * (.6 + .4 * a);
      c.save(); c.translate(s.x + wob, by + bh / 2); c.scale(k, k); c.translate(-s.x, -(by + bh / 2)); c.globalAlpha = a;
      if (want.has(i)) { rr(c, bx - 6, by - 6, bw + 12, bh + 12, 21); c.fillStyle = `rgba(64,192,87,${.55 + Math.sin(t / 150) * .3})`; c.fill(); }
      rr(c, bx, by + 3, bw, bh, 16); c.fillStyle = 'rgba(90,53,36,.18)'; c.fill(); rr(c, bx, by, bw, bh, 16); c.fillStyle = '#fff'; c.fill();
      c.beginPath(); c.moveTo(s.x - 9, by + bh - 1); c.lineTo(s.x, by + bh + 11); c.lineTo(s.x + 9, by + bh - 1); c.fill();
      cu.order.forEach((it, j) => { const ix = bx + bw * (n === 1 ? .5 : j ? .74 : .3), iy = by + bh * .46; this.blit(this.item(it, bh * .72), ix, iy, 1, 0, cu.got[j] ? .35 : 1);
        if (cu.got[j]) { c.beginPath(); c.arc(ix + bh * .22, iy + bh * .18, bh * .16, 0, 7); c.fillStyle = '#40c057'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(ix + bh * .15, iy + bh * .18); c.lineTo(ix + bh * .2, iy + bh * .24); c.lineTo(ix + bh * .3, iy + bh * .12); c.stroke(); } });
      const py = by + bh + 16, pw = bw * .8; rr(c, s.x - pw / 2, py, pw, 9, 5); c.fillStyle = 'rgba(255,255,255,.85)'; c.fill(); rr(c, s.x - pw / 2, py, pw * clamp(f, 0, 1), 9, 5); c.fillStyle = f < .25 ? '#fa5252' : f < .5 ? '#fab005' : '#40c057'; c.fill();
      c.restore(); });
    // flying things
    this.fx = this.fx.filter((f) => { const k = (t - f.t0) / f.ms; if (k < 0) return true; if (k >= 1) { f.done?.(); return false; }
      const e = ease(k), x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(k * Math.PI) * f.arc, sz = f.s0 + (f.s1 - f.s0) * e, sq = 1 + Math.sin(k * Math.PI) * .12;
      if (f.coin) { c.save(); c.translate(x, y); drawCoin(c, sz, Math.abs(Math.cos(k * 9))); c.restore(); }
      else if (f.top) this.blit(this.sprite(`tp|${f.top}|${Math.round(sz)}`, sz * 1.2, sz * 1.2, (q) => drawTopping(q, f.top, sz)), x, y, sq, k * 2);
      else this.blit(this.item(f.it, sz, f.p ?? 1), x, y, sq);
      return true; });
    // what's being dragged
    if (this.drag?.btn) { const b = this.drag.btn.b, it = this.drag.btn.top; this.blit(it ? this.sprite(`tp|${it}|${Math.round(b.w * .8)}`, b.w, b.w, (q) => drawTopping(q, it, b.w * .8)) : this.item({ b: this.drag.btn.bake, t: [] }, b.w * .8), this.drag.x, this.drag.y - 24, 1.08); }
    if (this.drag && this.S.plates[this.drag.i]) { const p = this.plate[this.drag.i]; this.blit(this.item(this.S.plates[this.drag.i], p.w * .9), this.drag.x, this.drag.y - 20, 1.08); }
    // sparkles, hearts, steam and crumbs
    for (const p of this.parts) { const a = clamp(p.life / p.max, 0, 1); c.save(); c.globalAlpha = a; c.translate(p.x, p.y); c.rotate(p.rot || 0);
      if (p.type === 'spark') { c.save(); drawStar(c, p.size * (1.4 - a * .4)); c.restore(); }
      else if (p.type === 'heart') drawHeart(c, p.size);
      else if (p.type === 'crumb') { c.fillStyle = p.col; c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * .6); }
      else { c.beginPath(); c.arc(0, 0, p.size * (1.6 - a * .6), 0, 7); c.fillStyle = p.type === 'puff' ? 'rgba(134,142,150,.55)' : 'rgba(255,255,255,.75)'; c.fill(); }
      c.restore(); }
    // words that float up
    for (const x of this.texts) { if (t < x.t0) continue; const u = clamp((t - x.t0) / 1200, 0, 1), sc = u < .15 ? .5 + u / .15 * .7 : 1.2 - Math.min(.2, (u - .15));
      c.save(); c.globalAlpha = 1 - Math.max(0, u - .7) / .3; c.translate(x.x, x.y - u * 50); c.scale(sc, sc); c.font = FONT(x.size); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 7; c.strokeStyle = '#fff'; c.lineJoin = 'round'; c.strokeText(x.s, 0, 0); c.fillStyle = x.col; c.fillText(x.s, 0, 0); c.restore(); }
    // the 👆 on level 1, in kids mode's first levels, and for anyone who hasn't tapped anything useful for a while
    if (this.g.do && !this.drag && t - this.t0 > 1900 && (this.lv <= 1 || (this.mode === 'kid' && this.lv <= 2) || t - this.lastAct > 7000)) { const h = this.handAt(this.g.do); if (h) this.hand(h.x, h.y, t); }
    this.hud(t);
    // the sign at the start and when the last customer is done
    const st = (t - this.t0) / 1900; if (st < 1) this.sign(this.title, 'Open for business!', st);
    if (this.closed) this.sign('🎉 All done!', `${this.S.happy} happy customers`, Math.min(.5, (t - this.closed) / 2600));
  }
  // what to do next, for the 👆 and the glows: the plates that fill an order (and whose order), and the one next step
  // (serve, topping, make room, bake) for the customers who have waited longest
  guide() {
    const S = this.S, P = S.plates, used = new Set(), g = { serve: [] }, want = [];
    const making = [...S.ovens.map((o, i) => o && { ...o, id: 'o' + i }), ...S.machines.map((o, i) => o && { ...o, id: 'm' + i })].filter(Boolean);
    S.seats.map((c, i) => c && this.cs[i] && { c, i }).filter(Boolean).sort((a, b) => a.c.left / a.c.wait - b.c.left / b.c.wait)
      .forEach(({ c, i }) => c.order.forEach((w, j) => !c.got[j] && want.push({ w, si: i })));
    for (const x of want) { const k = P.findIndex((p, k) => p && !used.has(k) && same(x.w, p)); if (k >= 0) { used.add(k); x.ok = 1; g.serve.push({ pl: k, si: x.si }); } }
    if (g.serve.length) g.do = { s: g.serve[0].si };
    for (const x of want) { if (x.ok) continue; const k = P.findIndex((p, k) => p && !used.has(k) && p.b === x.w.b && p.t.every((t) => x.w.t.includes(t))); if (k < 0) continue; used.add(k); x.ok = 1;
      const miss = x.w.t.find((t) => !P[k].t.includes(t)), only = P.filter((p) => p && !isDrink(p.b)).length === 1; g.do ||= this.sel === k || only ? { top: miss } : { pl: k }; }
    for (const x of want) { if (x.ok) continue; const m = making.find((o) => !o.used && o.b === x.w.b); if (m) { m.used = 1; x.ok = 1; g.wait ||= m.id; } }
    if (!g.do && making.some((o) => o.t <= 0) && !P.includes(null)) { const k = P.findIndex((p, k) => p && !used.has(k)); if (k >= 0) g.do = this.sel === k ? { a: 'toss' } : { pl: k }; }
    for (const x of want) { if (x.ok) continue; if ((isDrink(x.w.b) ? S.machines : S.ovens).includes(null)) { g.do ||= { bake: x.w.b }; break; } }
    return g;
  }
  // the 👆: bobbing next to what to tap, with a ring that keeps spreading out from it
  hand(x, y, t) {
    const c = this.c, u = (t / 700) % 1, up = y + 70 < this.H, b = Math.sin(t / 200) * 7;
    c.save(); c.beginPath(); c.arc(x, y, 16 + u * 30, 0, 7); c.strokeStyle = `rgba(255,255,255,${.95 - u * .95})`; c.lineWidth = 9; c.stroke(); c.strokeStyle = `rgba(231,73,128,${.9 - u * .9})`; c.lineWidth = 4.5; c.stroke();
    const spr = this.sprite('hand', 64, 80, (x) => {   // a cartoon glove with its finger pointing up (drawn, not an emoji, so every phone shows it)
      x.translate(0, -2); x.lineJoin = 'round'; x.lineWidth = 3.5; x.strokeStyle = '#5a3524'; x.fillStyle = '#fff';
      x.beginPath(); rr(x, -7, -36, 14, 40, 7); x.fill(); x.stroke();                                         // the finger
      for (const [dx, h] of [[10, 16], [21, 13]]) { x.beginPath(); rr(x, dx - 6, -8, 12, h + 8, 6); x.fill(); x.stroke(); }   // two curled fingers
      x.beginPath(); rr(x, -16, -2, 40, 34, 14); x.fill(); x.stroke();                                         // the palm
      x.beginPath(); x.ellipse(-17, 8, 7, 12, -.5, 0, 7); x.fill(); x.stroke();                              // the thumb
      x.beginPath(); rr(x, -7, -36, 14, 30, 7); x.fill(); x.beginPath(); rr(x, -16, 2, 40, 28, 12); x.fill();  // cover the joins
      x.strokeStyle = 'rgba(90,53,36,.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(-14, 26); x.lineTo(20, 26); x.stroke(); });
    c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 6; c.shadowOffsetY = 3; const bob = Math.abs(b);
    if (up) this.blit(spr, x + 6, y + 40 + bob, 1, -.2); else this.blit(spr, x + 6, y - 40 - bob, 1, Math.PI + .2); c.restore();
  }
  // where the 👆 goes for a step
  handAt(d) {
    if (d.s != null) return { x: this.seat[+d.s].x, y: this.bubble.y + this.bubble.h * .55 };
    if (d.pl != null) { const p = this.plate[+d.pl]; return { x: p.x, y: p.y - p.w * .12 }; }
    if (d.a) return { x: this.bin.x, y: this.bin.y };
    const b = this.btns.find((q) => q.key === (d.bake || d.top)); return b && { x: b.x, y: b.y };
  }
  person(P, x, y, mood, blink, k = 1, a = 1) {
    const ch = this.ch, spr = this.sprite(`p|${P.face}|${P.skin}|${P.shirt}|${mood}|${blink ? 1 : 0}|${Math.round(ch)}`, ch * 1.3, ch * 1.45, (c) => { c.translate(0, ch * .14); drawPerson(c, P, mood, blink, ch); });
    const c = this.c; c.save(); c.globalAlpha = a; c.translate(x, y); c.scale(k, 2 - k); c.drawImage(spr, -spr.w / 2, -spr.h / 2, spr.w, spr.h); c.restore();
  }
  station(o, t) {
    const c = this.c, S = this.S, list = o.m ? S.machines : S.ovens, it = list[o.i], k = this.bumps[(o.m ? 'm' : 'o') + o.i] ? pop((t - this.bumps[(o.m ? 'm' : 'o') + o.i]) / 300) : 1, lv = o.m ? (this.up.drink || 0) : (this.up.bake || 0);
    const p = it ? clamp(1 - it.t / it.of, 0, 1) : 0, ready = it && it.t <= 0, { x, y, w, h } = o;
    c.save(); c.translate(x, y + h); c.scale(k, 2 - k); c.translate(-x, -(y + h));
    if (!o.m) {
      const [lt, dk] = OVEN[Math.min(lv, OVEN.length - 1)];
      rr(c, x - w / 2, y + 5, w, h, 14); c.fillStyle = 'rgba(90,53,36,.25)'; c.fill(); rr(c, x - w / 2, y, w, h, 14); c.fillStyle = grad(c, x - w / 2, 0, x + w / 2, 0, shade(lt, .3), lt, dk); c.fill(); c.lineWidth = 3; c.strokeStyle = '#5a3524'; c.stroke();
      for (let d = 0; d < 3; d++) { c.beginPath(); c.arc(x - w * .28 + d * w * .28, y + h * .11, w * .055, 0, 7); c.fillStyle = '#495057'; c.fill(); }
      for (let s = 0; s < Math.min(lv, 5); s++) { c.save(); c.translate(x + w * .36 - s * w * .1, y + h * .11); drawStar(c, w * .09); c.restore(); }
      const gx = x - w * .38, gy = y + h * .24, gw = w * .76, gh = h * .66; rr(c, gx, gy, gw, gh, 10); c.fillStyle = it ? grad(c, 0, gy, 0, gy + gh, '#5c2a14', `rgb(${200 + Math.sin(t / 200) * 30},${90 + Math.sin(t / 160) * 20},30)`) : '#343a40'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#212529'; c.stroke();
      c.save(); rr(c, gx, gy, gw, gh, 10); c.clip(); if (it) { const wig = ready ? Math.sin(t / 90) * .12 : 0; this.blit(this.item({ b: it.b, t: [] }, gw * .8, p), x, gy + gh * .55, ready ? 1 + Math.sin(t / 120) * .05 : 1, wig); if (Math.random() < .08) this.steam(x, gy + 6); }
      c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + gw * .4, gy); c.lineTo(gx, gy + gh * .6); c.fill(); c.restore();
      rr(c, x - w * .3, y + h * .2, w * .6, h * .04, 3); c.fillStyle = '#868e96'; c.fill();
    } else {
      const col = ['#74c0fc', '#4dabf7', '#339af0', '#7950f2', '#f06595'][Math.min(lv, 4)];
      rr(c, x - w * .4, y + 5, w * .8, h, 16); c.fillStyle = 'rgba(90,53,36,.25)'; c.fill(); rr(c, x - w * .4, y, w * .8, h, 16); c.fillStyle = grad(c, x - w * .4, 0, x + w * .4, 0, shade(col, .35), col, shade(col, -.25)); c.fill(); c.lineWidth = 3; c.strokeStyle = '#5a3524'; c.stroke();
      rr(c, x - w * .28, y + h * .1, w * .56, h * .2, 8); c.fillStyle = '#e7f5ff'; c.fill(); c.font = FONT(h * .13); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#1864ab'; c.fillText(it ? '…' : '☕', x, y + h * .2);
      rr(c, x - w * .3, y + h * .38, w * .6, h * .5, 8); c.fillStyle = '#212529'; c.fill(); rr(c, x - w * .08, y + h * .36, w * .16, h * .08, 3); c.fillStyle = '#adb5bd'; c.fill();
      if (it) { if (!ready) { c.fillStyle = it.b === 'cocoa' ? '#7a4321' : it.b === 'milk' ? '#ffffff' : '#ff922b'; c.fillRect(x - 2.5, y + h * .44, 5, h * .2); } this.blit(this.item({ b: it.b, t: [] }, h * .4, p), x, y + h * .7, ready ? 1 + Math.sin(t / 120) * .05 : 1); }
    }
    if (it && !ready) { const r = Math.min(w, h) * .12, cx = x + w * .38, cy = y - 2; c.beginPath(); c.arc(cx, cy, r + 3, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); c.closePath(); c.fillStyle = '#fab005'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#5a3524'; c.beginPath(); c.arc(cx, cy, r + 3, 0, 7); c.stroke(); }
    if (ready) { c.font = FONT(Math.min(w, h) * .22); c.textAlign = 'center'; c.textBaseline = 'middle'; const by = y - 8 + Math.sin(t / 150) * 3; rr(c, x - w * .26, by - h * .1, w * .52, h * .2, 10); c.fillStyle = '#ffd43b'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#5a3524'; c.stroke(); c.fillStyle = '#5a3524'; c.fillText(S.plates.includes(null) ? '✓' : '⏳', x, by + 1); }
    c.restore();
  }
  hud(t) {
    const c = this.c, { L, R, hudH, IW } = this.L, S = this.S, p = S.p, top = p.goal[2] * 1.12, y = hudH / 2 + 4, k = this.bumps.hud ? pop((t - this.bumps.hud) / 220) : 1;
    // coins
    const pw = clamp(IW * .26, 86, 126), lw = 64, gx0 = L + 8 + pw + 18, gx1 = R - lw - 12;
    c.save(); c.translate(L + 8 + hudH * .42, y); c.scale(k, k); rr(c, -hudH * .42, -hudH * .42, pw, hudH * .84, hudH * .42); c.fillStyle = 'rgba(255,255,255,.92)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(90,53,36,.3)'; c.stroke(); drawCoin(c, hudH * .78);
    c.font = FONT(hudH * .52); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#5a3524'; c.fillText(String(Math.round(this.shown)), hudH * .5, 2); c.restore();
    // the goal bar with its three stars
    const gw = Math.min(gx1 - gx0 - hudH * .35, 380), gx = (gx0 + gx1) / 2 - gw / 2, gh = hudH * .34; rr(c, gx, y - gh / 2, gw, gh, gh / 2); c.fillStyle = 'rgba(255,255,255,.9)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(90,53,36,.3)'; c.stroke();
    rr(c, gx, y - gh / 2, gw * clamp(this.shown / top, 0, 1), gh, gh / 2); c.fillStyle = grad(c, gx, 0, gx + gw, 0, '#ffe066', '#fab005'); c.fill();
    let lit = 0; p.goal.forEach((g, i) => { const on = this.shown >= g; if (on) lit++; const sx = gx + gw * g / top, b = this.bumps['star' + i] ? pop((t - this.bumps['star' + i]) / 400) * 1.2 : 1; c.save(); c.translate(sx, y); c.scale(b, b); drawStar(c, hudH * (gw < 200 ? .56 : .7), on); c.restore(); });
    if (lit > this.starsLit) { for (let i = this.starsLit; i < lit; i++) { this.bump('star' + i); this.burst(gx + gw * p.goal[i] / top, y, 10, 'spark'); this.sound.note(1319 + i * 220, .12, 0, 'sine'); } } this.starsLit = lit;
    // customers still to come
    const left = p.people.length - S.next + S.seats.filter(Boolean).length; c.save(); c.translate(R - 38, y); rr(c, -26, -hudH * .42, 64, hudH * .84, hudH * .42); c.fillStyle = 'rgba(255,255,255,.92)'; c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(90,53,36,.3)'; c.stroke();
    c.beginPath(); c.arc(-10, -4, hudH * .14, 0, 7); c.fillStyle = '#f06595'; c.fill(); c.beginPath(); c.ellipse(-10, hudH * .2, hudH * .2, hudH * .14, 0, Math.PI, 0); c.fill();
    c.font = FONT(hudH * .48); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#5a3524'; c.fillText(String(left), 6, 2); c.restore();
  }
  sign(a, b, u) {
    const c = this.c, { W, cY } = this.L, drop = u < .25 ? ease(u / .25) : u > .8 ? 1 - ease((u - .8) / .2) : 1, sw = Math.min(W * .8, 420), sh = 96, y = -sh + drop * (cY * .45 + sh), swing = Math.sin(u * 18) * .06 * (1 - u);
    c.save(); c.translate(W / 2, y); c.rotate(swing); c.strokeStyle = '#5a3524'; c.lineWidth = 3; c.beginPath(); c.moveTo(-sw * .3, -sh / 2); c.lineTo(-sw * .3, -y - sh); c.moveTo(sw * .3, -sh / 2); c.lineTo(sw * .3, -y - sh); c.stroke();
    rr(c, -sw / 2, -sh / 2 + 5, sw, sh, 20); c.fillStyle = 'rgba(90,53,36,.3)'; c.fill(); rr(c, -sw / 2, -sh / 2, sw, sh, 20); c.fillStyle = grad(c, 0, -sh / 2, 0, sh / 2, '#fff0f6', '#ffdeeb'); c.fill(); c.lineWidth = 5; c.strokeStyle = '#e64980'; c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#c2255c'; c.font = FONT(34); c.fillText(a, 0, -14); c.fillStyle = '#5a3524'; c.font = FONT(22, 600); c.fillText(b, 0, 24); c.restore();
  }
}
