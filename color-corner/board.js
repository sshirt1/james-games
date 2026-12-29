// 🖍️ Color Corner's paper. A picture is painted from its list (engine.js) in two layers, dropped colors underneath and lines
// on top, with the page's own black lines over both. The same list always gives the same picture, at any size.
import { paintStroke } from '../doodle-telephone/pad.js';
import { shapePoints, closed } from '../pinochle/js/shapes.js';
import { SIZE, BRUSHES, pack, unpack, thin, regions, flood, outline, MAX_OPS, MAX_DATA } from './engine.js';
import { ink } from './paints.js';
import { drawPage } from './pages.js';
const N = 700;   // the grid that shapes are looked for on
const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
// which shape each spot of a page is in (kept for the last few pages)
const maps = new Map();
export function shapesOf(page) {
  if (page === 'blank') return null; let m = maps.get(page); if (m) { maps.delete(page); maps.set(page, m); return m; }
  const c = canvas(N), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.scale(N / SIZE, N / SIZE); drawPage(g, page);
  const d = g.getImageData(0, 0, N, N).data, wall = new Uint8Array(N * N); for (let i = 0; i < wall.length; i++) wall[i] = d[i * 4] < 128 ? 1 : 0;
  m = { ...regions(wall, N), masks: new Map() }; maps.set(page, m); if (maps.size > 4) maps.delete(maps.keys().next().value); return m;
}
// the shape at a spot, or the closest one (fingers land on lines). 0: none
export function shapeAt(m, x, y, reach = 26) {
  const X = Math.max(0, Math.min(N - 1, Math.floor(x * N / SIZE))), Y = Math.max(0, Math.min(N - 1, Math.floor(y * N / SIZE))), here = m.map[Y * N + X]; if (here) return here;
  let best = 0, bd = reach * reach; for (let b = Math.max(0, Y - reach); b < Math.min(N, Y + reach); b++) for (let a = Math.max(0, X - reach); a < Math.min(N, X + reach); a++) { const v = m.map[b * N + a], q = (a - X) ** 2 + (b - Y) ** 2; if (v && q < bd) { bd = q; best = v; } } return best;
}
// A steadier spot for a tap near a line, so it means the same shape on every device.
function steady(m, k, x, y) {
  const X = Math.min(N - 1, Math.floor(x * N / SIZE)), Y = Math.min(N - 1, Math.floor(y * N / SIZE)), ok = (a, b) => a >= 0 && b >= 0 && a < N && b < N && m.map[b * N + a] === k;
  for (let r = 0; r < 34; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a += Math.abs(b) === r ? 1 : Math.max(1, r * 2)) { const p = X + a, q = Y + b; if (ok(p, q) && ok(p - 6, q) && ok(p + 6, q) && ok(p, q - 6) && ok(p, q + 6)) return r ? [Math.round((p + .5) * SIZE / N), Math.round((q + .5) * SIZE / N)] : [x, y]; }
  return [x, y];
}
function maskOf(m, k) {   // { c: a small canvas that's solid in the shape, x, y, w, h: where it is }
  let o = m.masks.get(k); if (o) return o; let x0 = N, y0 = N, x1 = 0, y1 = 0;
  for (let i = 0; i < N * N; i++) if (m.map[i] === k) { const x = i % N, y = (i / N) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m.map[(y + y0) * N + x + x0] === k) im.data[(y * w + x) * 4 + 3] = 255;
  g.putImageData(im, 0, 0); o = { c, x: x0 * SIZE / N, y: y0 * SIZE / N, w: w * SIZE / N, h: h * SIZE / N }; m.masks.set(k, o); if (m.masks.size > 24) m.masks.delete(m.masks.keys().next().value); return o;
}
const box = (p, r) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a - r, b - r, c - a + r * 2, d - b + r * 2]; };

// The two layers at size n, and how to paint things on them.
export class Layers {
  constructor(n, page) { this.n = n; this.page = page; this.under = canvas(n); this.over = canvas(n); this.tmp = canvas(n); this.g = [this.under, this.over, this.tmp].map((c) => { const g = c.getContext('2d'); g.setTransform(n / SIZE, 0, 0, n / SIZE, 0, 0); return g; }); }
  clear() { for (const g of this.g) g.clearRect(0, 0, SIZE, SIZE); }
  // Paint a line, or only from point `from` on. inside: the shape it has to stay in (0: anywhere)
  line(s, from, inside) {
    const [under, over, tmp] = this.g, rub = s.rub;
    const look = rub ? { c: '#000', w: s.w } : { c: ink(over, s.c), pale: s.b === 'marker' ? ink(over, s.c, true) : null, w: s.w, b: s.b }; if (typeof look.pale === 'string') look.pale = null;
    if (!inside) {
      if (!rub) { paintStroke(over, { ...look, p: s.p }, from); return; }
      for (const g of [under, over]) { g.globalCompositeOperation = 'destination-out'; paintStroke(g, { ...look, p: s.p }, from); g.globalCompositeOperation = 'source-over'; } return;
    }
    const m = maskOf(shapesOf(this.page), inside), b = box(s.p.slice(from), s.w * 1.6 + 4), x = Math.max(b[0], m.x), y = Math.max(b[1], m.y), w = Math.min(b[0] + b[2], m.x + m.w) - x, h = Math.min(b[1] + b[3], m.y + m.h) - y; if (w <= 0 || h <= 0) return;
    this.through(x, y, w, h, m, (g) => paintStroke(g, { ...look, p: s.p }, from), (g) => { g.globalCompositeOperation = rub ? 'destination-out' : s.b === 'marker' ? 'darken' : 'source-over'; }, rub ? [under, over] : [over]);
  }
  // paint on the spare layer, keep what's in the shape, and put that on the picture
  through(x, y, w, h, m, paint, how, to) {
    const t = this.g[2], k = this.n / SIZE, X = Math.max(0, Math.floor(x * k)), Y = Math.max(0, Math.floor(y * k)), W = Math.min(this.n - X, Math.ceil(w * k) + 2), H = Math.min(this.n - Y, Math.ceil(h * k) + 2); if (W <= 0 || H <= 0) return;
    t.save(); t.beginPath(); t.rect(X / k, Y / k, W / k, H / k); t.clip(); t.clearRect(X / k, Y / k, W / k, H / k); paint(t); t.globalCompositeOperation = 'destination-in'; t.drawImage(m.c, m.x, m.y, m.w, m.h); t.restore();
    for (const g of to) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); how(g); g.drawImage(this.tmp, X, Y, W, H, X, Y, W, H); g.restore(); }
  }
  drop(c, k) {   // fill one of the page's shapes, over whatever was in it
    const m = maskOf(shapesOf(this.page), k), [under, over] = this.g;
    this.through(m.x, m.y, m.w, m.h, m, (t) => { t.fillStyle = '#000'; t.fillRect(m.x, m.y, m.w, m.h); }, (g) => { g.globalCompositeOperation = 'destination-out'; }, [over]);
    this.through(m.x, m.y, m.w, m.h, m, (t) => { t.fillStyle = ink(t, c); t.fillRect(m.x, m.y, m.w, m.h); }, () => {}, [under]);
  }
  area(c, loops) { const g = this.g[0], d = new Path2D(); for (const p of loops) { d.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) d.lineTo(p[i], p[i + 1]); d.closePath(); } g.fillStyle = ink(g, c); g.fill(d, 'evenodd'); }
  play(op) {
    const m = shapesOf(this.page);
    if (op[0] === 's' || op[0] === 'e') { const rub = op[0] === 'e', p = unpack(rub ? op[3] : op[5]); this.line(rub ? { rub, w: op[1], p } : { c: op[1], w: op[2], b: BRUSHES[op[3]], p }, 0, m && (rub ? op[2] : op[4]) ? shapeAt(m, p[0], p[1]) : 0); }
    else if (op[0] === 'f') { const k = m && shapeAt(m, op[2], op[3]); if (k) this.drop(op[1], k); }
    else if (op[0] === 'a') this.area(op[1], op[2].map(unpack));
  }
}
// The whole picture on a canvas of its own (gallery, sharing, looking).
export function render(pic, n) {
  const L = new Layers(n, pic.p), c = canvas(n), g = c.getContext('2d'); for (const op of pic.o) L.play(op);
  g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(L.under, 0, 0); g.drawImage(L.over, 0, 0);
  if (pic.p !== 'blank') g.drawImage(lines(pic.p, n), 0, 0); return c;
}
// only a page's black lines, see-through everywhere else
function lines(page, n) { const c = canvas(n), g = c.getContext('2d'); g.scale(n / SIZE, n / SIZE); g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE); drawPage(g, page, n < 300 ? 9 : 6.5); const im = g.getImageData(0, 0, n, n), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i + 3] = 255 - d[i]; d[i] = d[i + 1] = d[i + 2] = 20; } g.putImageData(im, 0, 0); return c; }

// The paper being drawn on, inside `host` (a square element).
// tool: { kind: 'drop' | 'brush' | 'shape' | 'rub', paint, brush, width, rubber, shape, inside }
export class Board {
  constructor(host, { tool, changed, note, moved }) {
    this.host = host; this.tool = tool; this.changed = changed; this.note = note; this.moved = moved; this.z = 1; this.x = this.y = 0; this.n = 1400;
    this.stage = document.createElement('div'); this.stage.className = 'stage'; host.append(this.stage); this.listen();
  }
  open(pic) {
    this.pic = pic; this.L = new Layers(this.n, pic.p); this.save = null; this.redone = []; this.stage.replaceChildren(this.L.under, this.L.over); if (pic.p !== 'blank') this.stage.append(lines(pic.p, this.n));
    this.replay(); this.look(1, 0, 0);
  }
  close() { this.pic = this.L = this.save = null; this.live = null; this.stage.replaceChildren(); }
  replay() {   // from the last copy that was kept, or from the start
    const s = this.save && this.save.at <= this.pic.o.length ? this.save : null; this.save = s; this.L.clear();
    if (s) [0, 1].forEach((i) => this.L.g[i].drawImage(s.c[i], 0, 0, SIZE, SIZE)); for (const op of this.pic.o.slice(s ? s.at : 0)) this.L.play(op);
  }
  add(op, painted) {
    const o = this.pic.o; if (o.length >= MAX_OPS || JSON.stringify(o).length + JSON.stringify(op).length > MAX_DATA - 2000) { this.replay(); this.note('This paper is full! Start a new one.'); return; }
    if (op[0] === 'f') {   // a new color in a shape covers what was in it, so an older drop there isn't needed any more
      const m = shapesOf(this.pic.p), k = shapeAt(m, op[2], op[3]), i = o.findIndex((q) => q[0] === 'f' && shapeAt(m, q[2], q[3]) === k);
      if (i >= 0 && o[i][1] === op[1] && i === o.length - 1) return; [op[2], op[3]] = steady(m, k, op[2], op[3]);
    }
    if (!painted) this.L.play(op); o.push(op); this.redone = [];
    if (o.length - (this.save?.at || 0) >= 24) this.save = { at: o.length, c: [0, 1].map((i) => { const c = canvas(this.n); c.getContext('2d').drawImage([this.L.under, this.L.over][i], 0, 0); return c; }) };
    this.changed();
  }
  undo() { if (!this.pic?.o.length || this.live) return false; this.redone.push(this.pic.o.pop()); this.replay(); this.changed(); return true; }
  redo() { const op = !this.live && this.redone.pop(); if (!op) return false; const rest = this.redone; this.add(op); this.redone = rest; this.changed(); return true; }
  // 🪣 a tap with the paint bucket
  bucket([x, y]) {
    x = Math.max(0, Math.min(SIZE - 1, x)); y = Math.max(0, Math.min(SIZE - 1, y)); const c = this.tool.paint;
    if (this.pic.p !== 'blank') { if (!shapeAt(shapesOf(this.pic.p), x, y)) { this.note('Tap inside a shape!'); return false; } this.add(['f', c, x, y]); return true; }
    const wall = this.walls(), X = Math.floor(x * N / SIZE), Y = Math.floor(y * N / SIZE); let at = null;
    for (let r = 0; r <= 7 && !at; r++) for (let b = -r; b <= r && !at; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r && X + a >= 0 && Y + b >= 0 && X + a < N && Y + b < N && !wall[(Y + b) * N + X + a]) { at = [X + a, Y + b]; break; }
    if (!at) {   // right on a thick line: that line gets the new color
      const o = this.pic.o; for (let i = o.length - 1; i >= 0; i--) if (o[i][0] === 's') { const p = unpack(o[i][5]); if (near(p, x, y) <= o[i][2] * (o[i][3] === 1 ? .9 : .6) + 3) { this.add(['s', c, o[i][2], o[i][3] === 4 ? 0 : o[i][3], 0, o[i][5]]); return true; } }
      this.note('Tap inside a shape!'); return false;
    }
    const loops = outline(flood(wall, N, ...at), N).map(pack); if (!loops.length) { this.note('That spot is too tiny!'); return false; } this.add(['a', c, loops]); return true;
  }
  walls() {   // on a blank page the lines are the walls; one drawn round to nearly where it began counts as closed
    const c = canvas(N), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(this.L.over, 0, 0, N, N); const read = () => g.getImageData(0, 0, N, N).data, d = read(), solid = (x, y) => d[(Math.max(0, Math.min(N - 1, Math.floor(y * N / SIZE))) * N + Math.max(0, Math.min(N - 1, Math.floor(x * N / SIZE)))) * 4 + 3] > 90;
    g.scale(N / SIZE, N / SIZE); g.lineWidth = 3; g.strokeStyle = '#000'; let shut = false;
    for (const q of this.pic.o) if (q[0] === 's') { const p = unpack(q[5]), e = p.length - 2; if (closed({ p }) && solid(p[0], p[1]) && solid(p[e], p[e + 1])) { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[e], p[e + 1]); g.stroke(); shut = true; } }
    const a = shut ? read() : d, w = new Uint8Array(N * N); for (let i = 0; i < w.length; i++) w[i] = a[i * 4 + 3] > 90 ? 1 : 0; return w;
  }
  // ---- looking closer ----
  look(z, x, y) { this.z = Math.max(1, Math.min(5, z)); const m = 1 - this.z; this.x = Math.min(0, Math.max(m, x)); this.y = Math.min(0, Math.max(m, y)); this.stage.style.transform = `translate(${this.x * 100}%,${this.y * 100}%) scale(${this.z})`; this.moved?.(); }
  zoom() { if (this.z > 1) this.look(1, 0, 0); else this.look(2.2, -.6, -.6); }
  pos(e) { const r = this.host.getBoundingClientRect(); return [((e.clientX - r.left) / r.width - this.x) / this.z * SIZE, ((e.clientY - r.top) / r.height - this.y) / this.z * SIZE].map(Math.round); }
  // ---- fingers, pencils and mice: one draws, two move and zoom ----
  listen() {
    const h = this.host, on = new Map(); let pinch = null, id = null;
    const mid = () => { const [a, b] = [...on.values()], r = h.getBoundingClientRect(); return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: ((a[0] + b[0]) / 2 - r.left) / r.width, y: ((a[1] + b[1]) / 2 - r.top) / r.height }; };
    h.addEventListener('pointerdown', (e) => {
      if (!this.pic || e.button > 0) return; e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch (x) { /* */ } on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size === 2) { this.stop(); id = null; const m = mid(); pinch = { ...m, z: this.z, px: (m.x - this.x) / this.z, py: (m.y - this.y) / this.z }; return; }
      if (on.size > 2 || pinch) return; id = e.pointerId; this.start(this.pos(e));
    });
    h.addEventListener('pointermove', (e) => {
      if (!on.has(e.pointerId)) return; on.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch) { if (on.size >= 2) { const m = mid(), z = Math.max(1, Math.min(5, pinch.z * m.d / Math.max(20, pinch.d))); this.look(z, m.x - pinch.px * z, m.y - pinch.py * z); } return; }
      if (e.pointerId === id) { const all = e.getCoalescedEvents?.() || []; this.move((all.length ? all : [e]).map((q) => this.pos(q))); }
    });
    const up = (e) => { if (!on.delete(e.pointerId)) return; if (!on.size) pinch = null; if (e.pointerId === id) { id = null; if (e.type === 'pointerup') this.end(); else this.stop(); } };
    h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }
  start(q) {
    const t = this.tool, page = this.pic.p !== 'blank'; if (t.kind === 'drop') { this.live = { drop: q }; return; }
    const rub = t.kind === 'rub', s = rub ? { rub, w: t.rubber, p: q } : { c: t.paint, w: t.width, b: t.kind === 'shape' ? 'pen' : t.brush, p: q };
    if (t.kind === 'shape') { this.live = { shape: t.shape, a: q, b: q, s, back: this.copy() }; this.pull(); return; }
    const inside = page && t.inside ? shapeAt(shapesOf(this.pic.p), ...q) : 0; this.live = { s, inside, drawn: 0 }; this.L.line(s, 0, inside);
  }
  copy() { const c = canvas(this.n); c.getContext('2d').drawImage(this.L.over, 0, 0); return c; }
  pull() { const v = this.live, g = this.L.g[1]; g.clearRect(0, 0, SIZE, SIZE); g.drawImage(v.back, 0, 0, SIZE, SIZE); const p = rounder(v.shape, shapePoints(v.shape, v.a, v.b, SIZE)); v.p = p; if (p) this.L.line({ ...v.s, p }, 0, 0); }
  move(list) {
    const v = this.live; if (!v || v.drop) return; if (v.shape) { v.b = list[list.length - 1]; this.pull(); return; }
    const p = v.s.p, from = Math.max(0, p.length - 2); for (const [x, y] of list) { const n = p.length; if (Math.abs(x - p[n - 2]) + Math.abs(y - p[n - 1]) >= 3 / Math.sqrt(this.z) && p.length < 12000) p.push(Math.max(-50, Math.min(850, x)), Math.max(-50, Math.min(850, y))); }
    if (p.length > from + 2) this.L.line(v.s, from, v.inside);
  }
  end() {
    const v = this.live; this.live = null; if (!v || !this.pic) return; if (v.drop) { if (this.bucket(v.drop)) this.tool.sound?.(); return; }
    if (v.shape) { if (v.p) this.add(['s', v.s.c, v.s.w, 0, 0, pack(v.p)], true); else { const g = this.L.g[1]; g.clearRect(0, 0, SIZE, SIZE); g.drawImage(v.back, 0, 0, SIZE, SIZE); } return; }
    const s = v.s, p = !s.b || s.b === 'pen' || s.b === 'marker' ? thin(s.p) : s.p; this.add(s.rub ? ['e', s.w, v.inside ? 1 : 0, pack(p)] : ['s', s.c, s.w, BRUSHES.indexOf(s.b), v.inside ? 1 : 0, pack(p)], true);
  }
  stop() { const v = this.live; this.live = null; if (v && !v.drop) this.replay(); }   // a second finger: that wasn't a line
}
// A small circle or heart has fewer points, or rounding them off would make it look bumpy.
function rounder(kind, p) { if (!p || !/oval|heart/.test(kind)) return p; const [, , w, h] = box(p, 0), n = Math.max(w, h) < 130 ? 3 : Math.max(w, h) < 280 ? 2 : 1; return p.filter((_, i) => (i >> 1) % n === 0); }
function near(p, x, y) { let d = 1e9; for (let i = 0; i < p.length; i += 2) { const j = Math.min(i + 2, p.length - 2), dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / L)) : 0; d = Math.min(d, Math.hypot(x - p[i] - t * dx, y - p[i + 1] - t * dy)); } return d; }
