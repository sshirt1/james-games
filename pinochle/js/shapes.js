// 🔺 The shapes tool, shared by the drawing games (doodle-telephone/, draw-guess/): drag to make a line, oval, box,
// triangle, star or heart, or tap for a ready-made one.
//
// A shape is an ordinary pen stroke (its outline as points), so sending, undo and saving need nothing new. The one
// extra is f: 1 on a stroke, "fill it in with its color".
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
export function shapePoints(kind, a, b) {
  const lim = (v, m) => Math.max(0, Math.min(m, Math.round(v)));
  let [x0, y0] = a, [x1, y1] = b, dx = x1 - x0, dy = y1 - y0;
  const tap = Math.hypot(dx, dy) < TAP;
  if (kind === 'line') {
    if (tap) return null;
    if (Math.abs(dy) < Math.abs(dx) * 0.09) y1 = y0;
    if (Math.abs(dx) < Math.abs(dy) * 0.09) x1 = x0;
    return [lim(x0, W), lim(y0, H), lim(x1, W), lim(y1, H)];
  }
  if (tap) { x0 -= READY / 2; y0 -= READY / 2; dx = dy = READY; }
  const r = Math.abs(dx) / Math.max(1, Math.abs(dy));
  if (r > 0.87 && r < 1.15) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx) * s; dy = Math.sign(dy) * s; }
  const left = Math.min(x0, x0 + dx), top = Math.min(y0, y0 + dy), w = Math.max(6, Math.abs(dx)), h = Math.max(6, Math.abs(dy));
  return unit(kind).flatMap(([x, y]) => [lim(left + x * w, W), lim(top + y * h, H)]);
}
// Color in a filled stroke (its outline is painted after, by the pad).
export function paintFill(ctx, s) {
  const p = s.p;
  if (!s.f || p.length < 6) return;
  ctx.fillStyle = s.c; ctx.beginPath(); ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
  ctx.closePath(); ctx.fill();
}
// Dragging a shape on a Pad: shows it while the finger moves, and hands over one finished stroke when it lifts.
// `a` is where the finger went down. → { move(b), up(), stop() }
export function dragShape(pad, a) {
  const { cv, ctx, shape: kind } = pad;
  const under = document.createElement('canvas');   // the drawing so far, put back before each try
  under.width = cv.width; under.height = cv.height; under.getContext('2d').drawImage(cv, 0, 0);
  const strokes = pad.strokes, look = { c: pad.color, w: pad.size, ...(pad.fill && kind !== 'line' ? { f: 1 } : {}) };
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
const icon = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const shapesIcon = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M9 3 15 13H3z"/><circle cx="16.5" cy="15.5" r="5"/></svg>';
// The row of shapes, while the tool is open (tool.shape is the one picked), and the empty/filled switch.
// data-a: 'shape' and 'fill'. extra: more buttons for the row.
export function shapeRow(tool, extra = '') {
  if (!tool.shape || tool.eraser) return '';
  return `<div class="shapes">${extra}${SHAPES.map(([k, name, d]) => `<button class="tool ${tool.shape === k ? 'on' : ''}" data-a="shape" data-v="${k}" aria-label="${name}">${icon(d)}</button>`).join('')}</div>`;
}
export const fillBtn = (tool) => (!tool.shape || tool.eraser ? '' : `<button class="tool fill ${tool.fill ? 'on' : ''}" data-a="fill" aria-pressed="${!!tool.fill}"><svg viewBox="0 0 24 24" width="20" height="20" fill="${tool.fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="3" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v16H4z"/></svg><small>${tool.fill ? 'Filled' : 'Empty'}</small></button>`);
