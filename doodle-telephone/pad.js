// The drawing: a list of strokes in a fixed 800×600 space, so every screen size shows the same picture.
// A stroke is { c: color, w: width, b?: brush, p: [x0, y0, x1, y1, ...] } (no b = the plain pen); { clear: true } wipes what came before it
// (so Undo can bring a cleared picture back); { fill, c } is a tap with the 🪣 paint bucket (pinochle/js/shapes.js).
//
// (A copy of Draw & Guess's pad.js, plus `locked` for a finished drawing and drawStrokes() for the 📤 picture.)
//
// Changes travel as small "ops" (the drawer's device sends them to the host as they're drawn):
//   { k: 's', c, w, b, p }   start a stroke     { k: 'm', p }   more points for the last stroke
//   { k: 'u' }            undo               { k: 'x' }      clear     { k: 'f', i, c }  🪣 fill
import { dragShape, paintFill, paintAll, bucketAt, canFill, MORE } from '../pinochle/js/shapes.js';
export const W = 800, H = 600;
export const COLORS = ['#212529', '#e03131', '#f76707', '#fcc419', '#2f9e44', '#1c7ed6', '#7048e8', '#e64980', '#8d5524', '#ffffff', ...MORE];
export const SIZES = [5, 12, 28];
export const ERASER = 40;
// The brushes. Each one paints a stroke segment by segment and comes out the same on every device (the "random"
// specks are worked out from the points), so painting a stroke bit by bit looks like painting it all at once.
export const BRUSHES = [['pen', '✏️', 'Pen'], ['marker', '🖍️', 'Marker'], ['crayon', '🪨', 'Chalk'], ['spray', '💨', 'Spray'],
  ['rainbow', '🌈', 'Rainbow']];
const okBrush = (b) => b !== 'pen' && (b === 'fancy' || BRUSHES.some(([id]) => id === b));   // fancy: only in older drawings now

const okNum = (n) => Number.isFinite(n) && n >= -50 && n <= 850;
// Check an op from the network (anyone could send anything).
export function cleanOp(op) {
  if (!op || typeof op !== 'object') return null;
  const pts = (p) => (Array.isArray(p) ? p.slice(0, 400).map((n) => Math.round(Number(n))).filter(okNum) : []);
  if (op.k === 's') {
    const c = COLORS.includes(op.c) ? op.c : COLORS[0];
    const w = Math.max(2, Math.min(60, Number(op.w) || SIZES[0]));
    const p = pts(op.p); if (p.length < 2) return null;
    return { k: 's', c, w, ...(okBrush(op.b) ? { b: op.b } : {}), ...(op.f ? { f: 1 } : {}), p: p.slice(0, p.length - (p.length % 2)) };
  }
  if (op.k === 'm') { const p = pts(op.p); return p.length >= 2 ? { k: 'm', p: p.slice(0, p.length - (p.length % 2)) } : null; }
  if (op.k === 'f') { const i = Number(op.i); return Number.isInteger(i) && i >= -1 && i < 4000 && COLORS.includes(op.c) ? { k: 'f', i, c: op.c } : null; }
  if (op.k === 'u' || op.k === 'x') return { k: op.k };
  return null;
}

// Apply an op to a list of strokes. Returns what changed: 'add' (draw the tail), 'all' (redraw) or null.
export function applyOp(strokes, op) {
  if (op.k === 's') { strokes.push({ c: op.c, w: op.w, ...(op.b ? { b: op.b } : {}), ...(op.f ? { f: 1 } : {}), p: op.p.slice() }); return 'add'; }
  if (op.k === 'm') { const s = strokes[strokes.length - 1]; if (!s?.p) return null; s.p.push(...op.p); return 'add'; }
  if (op.k === 'f') { if (!canFill(strokes, op.i)) return null; strokes.push({ fill: op.i, c: op.c }); return 'all'; }
  if (op.k === 'u') { if (!strokes.length) return null; strokes.pop(); return 'all'; }
  if (op.k === 'x') { if (!strokes.length || strokes[strokes.length - 1].clear) return null; strokes.push({ clear: true }); return 'all'; }
  return null;
}
export const isBlank = (strokes) => !strokes.length || strokes[strokes.length - 1].clear;

// Check a whole drawing from the network: a list of strokes (and clears).
export function cleanStrokes(list) {
  if (!Array.isArray(list)) return [];
  const out = [], now = [];   // now: where each stroke went (one that's no good is left out)
  let pts = 0;
  for (const [n, s] of list.slice(0, 3000).entries()) {
    if (s && s.clear) { out.push({ clear: true }); continue; }
    if (s && s.fill != null) { const i = s.fill === -1 ? -1 : now[s.fill]; if (COLORS.includes(s.c) && canFill(out, i)) out.push({ fill: i, c: s.c }); continue; }
    const op = cleanOp({ k: 's', c: s?.c, w: s?.w, b: s?.b, f: s?.f, p: Array.isArray(s?.p) ? s.p.slice(0, 2) : [] });
    if (!op) continue;
    const p = (Array.isArray(s.p) ? s.p.slice(0, 8000) : []).map((n) => Math.round(Number(n))).filter(okNum);
    if (p.length < 2) continue;
    op.p = p.slice(0, p.length - (p.length % 2));
    pts += op.p.length;
    if (pts > 60000) break;   // far more than any real drawing
    now[n] = out.length;
    out.push({ c: op.c, w: op.w, ...(op.b ? { b: op.b } : {}), ...(op.f ? { f: 1 } : {}), p: op.p });
  }
  return out;
}

// Paint a drawing onto any 2D context, at (x, y), w pixels wide (for the 📤 chain picture).
export function drawStrokes(ctx, strokes, x, y, w) {
  const k = w / W;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, H * k);
  ctx.beginPath(); ctx.rect(x, y, w, H * k); ctx.clip();
  ctx.translate(x, y); ctx.scale(k, k);
  paintAll(ctx, strokes, (s) => paintStroke(ctx, s, 0));
  ctx.restore();
}
// A number from 0 to 1 that's always the same for the same inputs.
const speck = (a, b, n) => { const x = Math.sin(a * 12.9898 + b * 78.233 + n * 37.719) * 43758.5453; return x - Math.floor(x); };
// The color mixed with white (the marker's ink).
const pale = (hex) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.55 + 255 * 0.45)).join(',')})`;
// Chalk and spray: little squares scattered along each segment.
function scatter(c, s, from, { step, count, reach, dot }) {
  const p = s.p;
  c.fillStyle = s.c;
  for (let i = from; i < p.length - 1; i += 2) {
    if (i + 2 >= p.length && p.length > 2) break;
    const x = p[i], y = p[i + 1], dx = (p[i + 2] ?? x) - x, dy = (p[i + 3] ?? y) - y;
    const steps = Math.max(1, Math.min(120, Math.ceil(Math.hypot(dx, dy) / step)));
    for (let t = 0; t < steps; t++) {
      for (let k = 0; k < count; k++) {
        const n = i * 131 + t * 17 + k;
        const a = speck(x, y, n) * Math.PI * 2, r = Math.sqrt(speck(y, x, n + 1)) * reach;
        c.fillRect(x + (dx * t) / steps + Math.cos(a) * r - dot / 2, y + (dy * t) / steps + Math.sin(a) * r - dot / 2, dot, dot);
      }
    }
  }
}
// The fancy pen: a flat nib held at a slant, so lines are thick one way and thin the other.
function nib(c, s, from) {
  const p = s.p, h = s.w * 0.6, nx = h * Math.SQRT1_2, ny = -h * Math.SQRT1_2;
  c.fillStyle = s.c; c.strokeStyle = s.c; c.lineWidth = Math.max(2, s.w * 0.18); c.lineCap = 'round';
  for (let i = from; i < p.length - 1; i += 2) {
    if (i + 2 >= p.length && p.length > 2) break;
    const x = p[i], y = p[i + 1], u = p[i + 2] ?? x, v = p[i + 3] ?? y;
    c.beginPath(); c.moveTo(x - nx, y - ny); c.lineTo(x + nx, y + ny); c.lineTo(u + nx, v + ny); c.lineTo(u - nx, v - ny); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(x - nx, y - ny); c.lineTo(x + nx, y + ny); c.stroke();
    c.beginPath(); c.moveTo(u - nx, v - ny); c.lineTo(u + nx, v + ny); c.stroke();
  }
}
// The rainbow: the color changes as the line goes.
function rainbow(c, s, from) {
  const p = s.p;
  c.lineWidth = s.w; c.lineCap = 'round';
  for (let i = from; i < p.length - 1; i += 2) {
    if (i + 2 >= p.length && p.length > 2) break;
    c.strokeStyle = `hsl(${(i * 4) % 360} 90% 52%)`;
    c.beginPath(); c.moveTo(p[i], p[i + 1]); c.lineTo(p[i + 2] ?? p[i], p[i + 3] ?? p[i + 1]); c.stroke();
  }
}
// (color-corner/ uses this too: there s.c can be a pattern, and then s.pale is the marker's version of it)
export function paintStroke(c, s, from) {
  if (from === 0) paintFill(c, s);
  if (s.b === 'crayon') return scatter(c, s, from, { step: Math.max(2, s.w / 5), count: 7, reach: s.w * 0.6, dot: Math.max(1.6, s.w / 9) });
  if (s.b === 'spray') return scatter(c, s, from, { step: 5, count: 9, reach: s.w * 1.4, dot: 2.4 });
  if (s.b === 'fancy') return nib(c, s, from);
  if (s.b === 'rainbow') return rainbow(c, s, from);
  if (s.b === 'marker') {
    // 'darken' keeps black lines showing through, and going over the same spot doesn't change it.
    c.save(); c.globalCompositeOperation = 'darken';
    paintLine(c, { c: s.pale || pale(s.c), w: s.w * 1.8, p: s.p }, from);
    c.restore();
    return;
  }
  paintLine(c, s, from);
}
function paintLine(c, s, from) {
  const p = s.p;
  c.strokeStyle = s.c; c.fillStyle = s.c; c.lineWidth = s.w; c.lineCap = 'round'; c.lineJoin = 'round';
  if (p.length === 2 || (from === 0 && p.length <= 4 && p[0] === p[2] && p[1] === p[3])) {
    c.beginPath(); c.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); c.fill();
    if (p.length === 2) return;
  }
  c.beginPath();
  c.moveTo(p[from], p[from + 1]);
  for (let i = from + 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
}
export const pointCount = (strokes) => strokes.reduce((n, s) => n + (s.p ? s.p.length / 2 : 0), 0);

// One canvas on the page. mine = this person draws on it (unless locked: their drawing is handed in).
export class Pad {
  constructor(canvas, { mine = false, onOp = null } = {}) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.strokes = []; this.drawn = [0, 0];   // how far the last stroke has been painted: [stroke index, points]
    this.mine = mine; this.onOp = onOp; this.locked = false;
    this.color = COLORS[0]; this.size = SIZES[1]; this.eraser = false; this.shape = null; this.bucket = false; this.brush = 'pen';
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(canvas);
    this.fit();
    if (mine) this.listen();
  }
  destroy() { this.ro.disconnect(); this.dead = true; clearInterval(this.flushTimer); }
  set(strokes) { this.strokes = strokes; this.redraw(); }
  fit() {
    const r = { width: this.cv.clientWidth, height: this.cv.clientHeight }, dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.redraw();
  }
  redraw() {
    const c = this.ctx, k = this.cv.width / W;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#fff'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(k, 0, 0, k, 0, 0);
    paintAll(c, this.strokes, (s) => this.paint(s, 0));
    const last = this.strokes[this.strokes.length - 1];
    this.drawn = [this.strokes.length - 1, last?.p ? last.p.length : 0];
  }
  // Paint the part of the last stroke(s) not painted yet.
  tail() {
    const c = this.ctx, k = this.cv.width / W;
    c.setTransform(k, 0, 0, k, 0, 0);
    let [i, n] = this.drawn;
    for (let j = Math.max(0, i); j < this.strokes.length; j++) {
      const s = this.strokes[j];
      if (!s.p) continue;
      this.paint(s, j === i ? Math.max(0, n - 2) : 0);
    }
    const last = this.strokes[this.strokes.length - 1];
    this.drawn = [this.strokes.length - 1, last?.p ? last.p.length : 0];
  }
  paint(s, from) { paintStroke(this.ctx, s, from); }
  apply(op) {
    const r = applyOp(this.strokes, op);
    if (r === 'add') this.tail(); else if (r === 'all') this.redraw();
    return r;
  }
  // ---- drawing with a finger, pencil or mouse
  pos(e) {
    const r = this.cv.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  }
  emit(op) { this.apply(op); this.onOp?.(op); }
  listen() {
    let id = null, buf = [], last = null, drag = null;   // drag: a 🔺 shape being pulled out
    const flush = () => { if (buf.length) { const p = buf; buf = []; this.onOp?.({ k: 'm', p }); } };
    this.flushTimer = setInterval(flush, 50);
    this.cv.addEventListener('pointerdown', (e) => {
      if (id != null || this.locked) return;
      e.preventDefault();
      if (this.bucket && !this.eraser) { this.emit({ k: 'f', i: bucketAt(this.strokes, this.pos(e)), c: this.color }); return; }
      id = e.pointerId;
      try { this.cv.setPointerCapture(id); } catch (x) { /* */ }
      last = this.pos(e);
      if (this.shape && !this.eraser) { drag = dragShape(this, last); return; }
      const op = { k: 's', c: this.eraser ? '#ffffff' : this.color, w: this.eraser ? ERASER : this.size, ...(!this.eraser && this.brush !== 'pen' ? { b: this.brush } : {}), p: last.slice() };
      this.emit(op);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      e.preventDefault();
      if (drag) { drag.move(this.pos(e)); return; }
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) {
        const q = this.pos(ev);
        if (Math.abs(q[0] - last[0]) + Math.abs(q[1] - last[1]) < 3) continue;
        last = q;
        applyOp(this.strokes, { k: 'm', p: q });
        buf.push(q[0], q[1]);
      }
      this.tail();
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      if (drag) { const d = drag; drag = null; if (e.type === 'pointerup') d.up(); else d.stop(); return; }
      flush();
    };
    this.cv.addEventListener('pointerup', up);
    this.cv.addEventListener('pointercancel', up);
  }
}
