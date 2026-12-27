// Draws the 3D cube on a plain 2D canvas (no library needed). A cube with one layer turning is just two boxes, so the
// farther box is drawn first and only sides facing the viewer are drawn.
import { PLACES, CENTER, FACES, parse } from './engine.js';

const NORMALS = PLACES.map((q) => q.n);
export const HOME_VIEW = { yaw: -0.6, pitch: 0.5 };
const DIST = 11;
const spin = (v, axis, a) => {
  const c = Math.cos(a), s = Math.sin(a), [x, y, z] = v;
  return axis === 0 ? [x, y * c - z * s, y * s + z * c] : axis === 1 ? [x * c + z * s, y, -x * s + z * c] : [x * c - y * s, x * s + y * c, z];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, v * k))).join()})`; };

export class CubeView {
  constructor(canvas, view = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.view = { ...HOME_VIEW, ...view }; this.zoom = view.zoom || 1;
    this.quads = [];
  }
  fit() {
    const r = this.cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width || this.cv.width; this.h = r.height || this.cv.height; this.d = r.width ? d : 1;
    const W = Math.round(this.w * this.d), H = Math.round(this.h * this.d);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    this.k = Math.min(this.w, this.h) / 5.75 * this.zoom * DIST;
  }
  // to the viewer's axes
  see(v) { return spin(spin(v, 1, this.view.yaw), 0, this.view.pitch); }
  flat(v) { const [x, y, z] = this.see(v), k = this.k / (DIST - z); return [this.w / 2 + x * k, this.h / 2 - y * k]; }
  // Is a flat side at point p, facing n, turned toward the viewer?
  faces(p, n) { const a = this.see(p), b = this.see(n); return dot([-a[0], -a[1], DIST - a[2]], b) > 0.001; }

  // o: { col, paint: {U: '#fff'…}, names: {U: 'W'…} or null, turn: { m, t } or null, arrow: m or null, marks: Map(place → 'spot'|'ask'|'ring'), time }
  draw(o) {
    this.fit();
    const g = this.ctx; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, this.h); g.lineJoin = 'round';
    this.quads = [];
    // soft shadow on the table
    if (this.view.pitch > 0) { const [sx, sy] = this.flat([0, -2.2, 0]), r = this.k / DIST * 2.1; const gr = g.createRadialGradient(sx, sy, 0, sx, sy, r); gr.addColorStop(0, 'rgba(20,10,60,.28)'); gr.addColorStop(1, 'rgba(20,10,60,0)'); g.save(); g.translate(0, sy * (1 - .4)); g.scale(1, .4); g.fillStyle = gr; g.fillRect(sx - r, sy - r, 2 * r, 2 * r); g.restore(); }
    const t = o.turn ? parse(o.turn.m) : null, ang = t ? t.quarters * Math.PI / 2 * o.turn.t : 0;
    const full = [[-1.5, 1.5], [-1.5, 1.5], [-1.5, 1.5]];
    if (!t || t.whole) this.box(o, full, PLACES.map((_, i) => i), t ? (v) => spin(v, t.axis, ang) : (v) => v);
    else {
      const slab = full.map((x) => x.slice()), rest = full.map((x) => x.slice());
      slab[t.axis] = t.layer > 0 ? [0.5, 1.5] : [-1.5, -0.5]; rest[t.axis] = t.layer > 0 ? [-1.5, 0.5] : [-0.5, 1.5];
      const inSlab = (i) => PLACES[i].p[t.axis] === t.layer, all = PLACES.map((_, i) => i);
      const n = [0, 0, 0]; n[t.axis] = t.layer; const slabNear = this.faces(n.map((x) => x * 0.5), n);
      const parts = [() => this.box(o, rest, all.filter((i) => !inSlab(i)), (v) => v), () => this.box(o, slab, all.filter(inSlab), (v) => spin(v, t.axis, ang))];
      if (!slabNear) parts.reverse(); parts.forEach((f) => f());
    }
    if (o.arrow) this.arrow(o.arrow, o.time || 0);
  }
  box(o, b, places, move) {
    const g = this.ctx, light = [-0.25, 0.8, 0.55];
    for (const f of FACES) {
      const n = NORMALS[CENTER[f]], ax = n.findIndex((x) => x), c = b.map(([lo, hi]) => (lo + hi) / 2); c[ax] = n[ax] > 0 ? b[ax][1] : b[ax][0];
      const nn = move(n); if (!this.faces(move(c), nn)) continue;
      const [u, v] = [0, 1, 2].filter((k) => k !== ax);
      const pts = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p = c.slice(); p[u] = b[u][i]; p[v] = b[v][j]; return this.flat(move(p)); });
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath();
      g.fillStyle = '#17151f'; g.strokeStyle = '#17151f'; g.lineWidth = this.k / DIST * 0.09; g.fill(); g.stroke();
      const lit = 0.8 + 0.26 * Math.max(0, dot(this.see(nn), light));
      for (const i of places) if (PLACES[i].f === f) this.sticker(o, i, move, u, v, lit);
    }
  }
  sticker(o, i, move, u, v, lit) {
    const g = this.ctx, { p, n } = PLACES[i], mid = add(p, n, 0.5), mark = o.marks?.get(i);
    const P = (a, b, h = 0) => { const q = add(mid, n, h); q[u] += a; q[v] += b; return this.flat(move(q)); };
    const path = (s, r) => {
      g.beginPath(); g.moveTo(...P(-s + r, -s));
      for (const [ax, ay, bx, by] of [[s, -s, s, -s + r], [s, s, s - r, s], [-s, s, -s, s - r], [-s, -s, -s + r, -s]]) {
        const lx = ax === bx ? ax - Math.sign(ax) * r : ax, ly = ay === by ? ay - Math.sign(ay) * r : ay;
        g.lineTo(...P(lx, ly)); g.quadraticCurveTo(...P(ax, ay), ...P(bx, by));
      }
      g.closePath();
    };
    const c = o.col[i], pulse = 0.5 + 0.5 * Math.sin((o.time || 0) / 260);
    path(0.43, 0.12); g.fillStyle = c ? shade(o.paint[c], lit) : shade('#a3a0b2', lit * 0.92); g.fill();
    if (c) { // a little shine
      const a = P(-0.43, 0.43), b = P(0.43, -0.43), gr = g.createLinearGradient(...a, ...b); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fill();
    }
    const size = this.k / DIST;
    if (mark === 'spot') { path(0.3, 0.12); g.fillStyle = `rgba(255,255,255,${0.35 + 0.4 * pulse})`; g.fill(); }
    if (mark === 'ask') { path(0.43, 0.12); g.fillStyle = `rgba(255,255,255,${0.75 + 0.25 * pulse})`; g.fill(); }
    if (mark === 'ask' || mark === 'ring') { path(0.45, 0.12); g.strokeStyle = mark === 'ask' ? '#7048e8' : '#ff2fa0'; g.lineWidth = size * (0.1 + 0.05 * pulse); g.stroke(); }
    const text = mark === 'ask' ? '?' : o.names && c ? o.names[c] : '';
    if (text) {
      // letters lie flat on the square
      const O = P(0, 0), flip = PLACES[i].f, right = { U: [1, 0, 0], D: [1, 0, 0], F: [1, 0, 0], B: [-1, 0, 0], R: [0, 0, -1], L: [0, 0, 1] }[flip], up = { U: [0, 0, -1], D: [0, 0, 1] }[flip] || [0, 1, 0];
      const X = this.flat(move(add(mid, right, 0.4))), Y = this.flat(move(add(mid, up, -0.4)));
      g.save(); g.transform((X[0] - O[0]) / 40, (X[1] - O[1]) / 40, (Y[0] - O[0]) / 40, (Y[1] - O[1]) / 40, O[0], O[1]);
      g.font = `800 ${mark === 'ask' ? 66 : 46}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = mark === 'ask' ? '#5f3dc4' : o.ink?.[c] || 'rgba(0,0,0,.65)'; g.fillText(text, 0, 4); g.restore();
    }
    // remember where it is, for taps
    this.quads.push({ i, pts: [P(-.5, -.5), P(.5, -.5), P(.5, .5), P(-.5, .5)] });
  }
  // A big curved arrow around the part that turns
  arrow(m, time) {
    const t = parse(m), g = this.ctx, dir = Math.sign(t.quarters), flatFace = !t.whole && t.axis === 2;
    const r = flatFace ? 1.05 : t.whole ? 2.3 : 2.1, off = t.whole ? 0 : flatFace ? t.layer * 1.62 : t.layer;
    const pt = (a, rr = r) => { const v = [0, 0, 0], [u, w] = [(t.axis + 1) % 3, (t.axis + 2) % 3]; v[t.axis] = off; v[u] = Math.cos(a) * rr; v[w] = Math.sin(a) * rr; return v; };
    // the middle of the arrow is the part closest to the viewer
    let mid = Math.PI / 2, best = -99;
    for (let a = 0; a < 6.283; a += 0.05) { const s = this.see(pt(a)), z = s[2] + (flatFace ? s[1] : 0); if (z > best) { best = z; mid = a; } }
    const len = flatFace ? 2.1 : 0.85, wob = Math.sin(time / 300) * 0.06, a0 = mid - dir * len + dir * wob, a1 = mid + dir * (len - 0.28) + dir * wob;
    const line = []; for (let k = 0; k <= 30; k++) line.push(this.flat(pt(a0 + (a1 - a0) * k / 30)));
    const tip = this.flat(pt(a1 + dir * (flatFace ? 0.62 : 0.34))), end = line[30], w = this.k / DIST;
    const dx = tip[0] - end[0], dy = tip[1] - end[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * w * 0.42, ny = dx / L * w * 0.42;
    const go = () => { g.beginPath(); line.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); g.beginPath(); g.moveTo(...tip); g.lineTo(end[0] + nx, end[1] + ny); g.lineTo(end[0] - nx, end[1] - ny); g.closePath(); g.stroke(); g.fill(); };
    g.lineCap = 'round';
    g.strokeStyle = g.fillStyle = '#2b2140'; g.lineWidth = w * 0.42; go();
    g.strokeStyle = g.fillStyle = '#ff4fb0'; g.lineWidth = w * 0.24; go();
  }
  hit(x, y, only) {
    let near = null, far = 1e9;
    for (const q of this.quads) {
      if (only && !only.includes(q.i)) continue;
      let inside = false; for (let a = 0, b = 3; a < 4; b = a++) { const [x1, y1] = q.pts[a], [x2, y2] = q.pts[b]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside; }
      if (inside) return q.i;
      const cx = q.pts.reduce((s, p) => s + p[0], 0) / 4, cy = q.pts.reduce((s, p) => s + p[1], 0) / 4, d = Math.hypot(cx - x, cy - y);
      if (d < far) { far = d; near = q.i; }
    }
    return far < this.k / DIST * 0.62 ? near : null;   // a finger just beside a spot still counts
  }
  boxOf(i) { const q = this.quads.find((x) => x.i === i); if (!q) return null; const xs = q.pts.map((p) => p[0]), ys = q.pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
}
