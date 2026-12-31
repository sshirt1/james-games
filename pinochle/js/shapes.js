// 🔺 The shapes tool, shared by the drawing games (doodle-telephone/, draw-guess/): drag to make a line, oval, box,
// triangle, star or heart, or tap for a ready-made one.
//
// A shape is an ordinary pen stroke (its outline as points), so sending, undo and saving need nothing new. (f: 1 on a
// stroke, "filled with its own color", is only in older drawings.)
//
// 🪣 The paint bucket and the ➕ extra colors are here too. A tap with the bucket adds { fill: i, c } to the list of
// strokes: color in stroke number i (a shape, or any line drawn round to nearly where it began), or the whole paper (-1).
// Undo just takes that entry off again.
export const SHAPES = [['line', 'Line', 'M4 20 20 4'], ['oval', 'Circle', 'M12 4a8 8 0 1 0 .01 0z'], ['box', 'Box', 'M4 5h16v14H4z'],
  ['tri', 'Triangle', 'M12 4 21 20H3z'], ['star', 'Star', 'M12 3l2.6 6 6.4.6-4.8 4.3 1.4 6.4L12 17l-5.6 3.3 1.4-6.4L3 9.6 9.4 9z'],
  ['heart', 'Heart', 'M12 20C5 15 3 11.5 3 8.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 9 1.5C21 11.5 19 15 12 20z']];
export const isShape = (k) => SHAPES.some(([id]) => id === k);
const W = 800, H = 600, TAP = 12, READY = 130;   // the drawing's size; a tap this short makes one READY wide

const heart = (t) => { const s = Math.sin(t); return [16 * s * s * s / 32 + 0.5, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / -29 + 0.43]; };
// Its outline inside a 1×1 box.
function unit(kind) {
  if (kind === 'box') return [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
  if (kind === 'tri') return [[0.5, 0], [1, 1], [0, 1], [0.5, 0]];
  if (kind === 'star') {
    const a = Array.from({ length: 11 }, (_, i) => { const r = i % 2 ? 0.2 : 0.5, t = -Math.PI / 2 + (i % 10) * Math.PI / 5; return [Math.cos(t) * r, Math.sin(t) * r]; });
    return a.map(([x, y]) => [x / 0.951 + 0.5, (y + 0.5) / 0.9045]);   // stretched to touch every side
  }
  return Array.from({ length: 61 }, (_, i) => { const t = (i % 60) * Math.PI / 30; return kind === 'heart' ? heart(t) : [0.5 + Math.cos(t) / 2, 0.5 + Math.sin(t) / 2]; });
}
// The points [x0, y0, x1, y1, …] of a shape dragged from a to b. Nearly round, square, level or upright ones snap.
// h: how tall the paper is (Color Corner's is square).
export function shapePoints(kind, a, b, h0 = H) {
  const lim = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
  let [x0, y0] = a, [x1, y1] = b, dx = x1 - x0, dy = y1 - y0;
  const tap = Math.hypot(dx, dy) < TAP;
  if (kind === 'line') {
    if (tap) return null;
    if (Math.abs(dy) < Math.abs(dx) * 0.09) y1 = y0;
    if (Math.abs(dx) < Math.abs(dy) * 0.09) x1 = x0;
    return [lim(x0, W), lim(y0, h0), lim(x1, W), lim(y1, h0)];
  }
  if (tap) { x0 -= READY / 2; y0 -= READY / 2; dx = dy = READY; }
  const r = Math.abs(dx) / Math.max(1, Math.abs(dy));
  if (r > 0.87 && r < 1.15) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx) * s; dy = Math.sign(dy) * s; }
  const left = Math.min(x0, x0 + dx), top = Math.min(y0, y0 + dy), w = Math.max(6, Math.abs(dx)), h = Math.max(6, Math.abs(dy));
  return unit(kind).flatMap(([x, y]) => [lim(left + x * w, W), lim(top + y * h, h0)]);
}
// The colors behind ➕. Both pads add them after their own ten. Never reorder: saved drawings hold the numbers.
export const MORE = ['#868e96', '#ced4da', '#74c0fc', '#0ca678', '#a9e34b', '#1e5631', '#1b2f6e', '#fcc2d7', '#ffd8a8', '#d2a06d'];
export const NAMES = ['Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'White',
  'Gray', 'Light gray', 'Light blue', 'Teal', 'Lime', 'Dark green', 'Navy', 'Light pink', 'Peach', 'Tan'];

function area(ctx, s, color) {
  const p = s.p;
  if (p.length < 6) return;
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath(); ctx.fill();
}
export function paintFill(ctx, s) { if (s.f) area(ctx, s, s.c); }

const bounds = (p) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } return [x0, y0, x1, y1]; };
const isEraser = (s) => s.c === '#ffffff' && s.w === 40;
const since = (strokes) => { let i = strokes.length - 1; while (i >= 0 && !strokes[i].clear) i--; return i + 1; };   // after the last 🗑️
// Does this stroke go round something? (Its end is near its start.)
export function closed(s) {
  const p = s.p, n = p.length;
  if (n < 8 || isEraser(s)) return false;
  const [x0, y0, x1, y1] = bounds(p), w = x1 - x0, h = y1 - y0;
  return Math.min(w, h) >= 10 && Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]) <= Math.max(30, (w + h) * 0.16);
}
function inside(p, x, y) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
  }
  return hit;
}
// What a tap at (x, y) colors in: the smallest thing around it, or the whole paper (-1).
export function bucketAt(strokes, [x, y]) {
  let best = -1, size = Infinity;
  for (let i = since(strokes); i < strokes.length; i++) {
    const s = strokes[i];
    if (!s.p || !closed(s) || !inside(s.p, x, y)) continue;
    const [x0, y0, x1, y1] = bounds(s.p), a = (x1 - x0) * (y1 - y0);
    if (a <= size) { size = a; best = i; }
  }
  return best;
}
export const canFill = (strokes, i) => i === -1 || (Number.isInteger(i) && i >= since(strokes) && !!strokes[i]?.p);
// Paint a whole drawing. paint(stroke): the pad's own way to paint one line. A color goes on just under the line it
// fills, and under anything drawn inside it earlier (eyes drawn before the face stay), but over what's behind it.
export function paintAll(ctx, strokes, paint) {
  const from = since(strokes), at = new Map(), put = (k, f) => { if (!at.has(k)) at.set(k, []); at.get(k).push(f); };
  let paper = null;
  for (let m = from; m < strokes.length; m++) {
    const f = strokes[m];
    if (f.fill == null) continue;
    if (f.fill === -1) { paper = f.c; continue; }
    const s = strokes[f.fill];
    if (!s?.p || f.fill < from) continue;
    const [x0, y0, x1, y1] = bounds(s.p);
    let k = f.fill;
    for (let j = from; j < f.fill; j++) {
      const t = strokes[j];
      if (!t.p || isEraser(t)) continue;
      const b = bounds(t.p);
      if (b[0] >= x0 && b[1] >= y0 && b[2] <= x1 && b[3] <= y1) { k = j; break; }
    }
    put(k, { s, c: f.c });
  }
  if (paper) { ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H); }
  for (let i = from; i < strokes.length; i++) {
    for (const f of at.get(i) || []) area(ctx, f.s, f.c);
    if (strokes[i].p) paint(strokes[i]);
  }
}
// Dragging a shape on a Pad: shows it while the finger moves, and hands over one finished stroke when it lifts.
// `a` is where the finger went down. → { move(b), up(), stop() }
export function dragShape(pad, a) {
  const { cv, ctx, shape: kind } = pad;
  const under = document.createElement('canvas');   // the drawing so far, put back before each try
  under.width = cv.width; under.height = cv.height; under.getContext('2d').drawImage(cv, 0, 0);
  const strokes = pad.strokes, look = { c: pad.color, w: pad.size };
  let b = a;
  const clean = () => { if (under.width !== cv.width) { pad.redraw(); return; } ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(under, 0, 0); };
  const show = () => {
    clean();
    const p = shapePoints(kind, a, b);
    if (p) { const k = cv.width / W; ctx.setTransform(k, 0, 0, k, 0, 0); pad.paint({ ...look, p }, 0); }
  };
  return {
    move(q) { b = q; show(); },
    up() {
      clean();
      const p = shapePoints(kind, a, b);
      if (p && !pad.locked && !pad.dead && pad.strokes === strokes) pad.emit({ k: 's', ...look, p });
    },
    stop: clean,
  };
}
export const icon = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const shapesIcon = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M9 3 15 13H3z"/><circle cx="16.5" cy="15.5" r="5"/></svg>';
// The row of shapes, while the tool is open (tool.shape is the last one picked). extra: more buttons for the row.
export function shapeRow(tool, extra = '') {
  if (!tool.shape || tool.eraser) return '';
  return `<div class="shapes">${extra}${SHAPES.map(([k, name, d]) => `<button class="tool ${tool.shape === k && !tool.bucket ? 'on' : ''}" data-a="shape" data-v="${k}" aria-label="${name}">${icon(d)}</button>`).join('')}</div>`;
}
export const bucketBtn = (tool) => `<button class="tool ${tool.bucket && !tool.eraser ? 'on' : ''}" data-a="bucket" aria-label="Fill with color">🪣</button>`;
// The colors: ten, and ten more behind ➕ (tool.more: open). On phones the two sets take turns in one row.
export function swatches(colors, tool) {
  const sw = (c, i) => `<button class="sw ${!tool.eraser && tool.color === c ? 'on' : ''}" style="--c:${c}" data-a="color" data-v="${c}" aria-label="${NAMES[i] || 'Color'}"></button>`;
  const plus = `<button class="sw plus" data-a="more" aria-expanded="${!!tool.more}" aria-label="${tool.more ? 'First colors' : 'More colors'}"><b aria-hidden="true">${tool.more ? '−' : '+'}</b></button>`;
  return `<div class="swatches ${tool.more ? 'open' : ''}">${colors.slice(0, 10).map(sw).join('')}</div>${tool.more ? `<div class="swatches extra">${colors.slice(10).map((c, i) => sw(c, i + 10)).join('')}</div>` : ''}${plus}`;
}
