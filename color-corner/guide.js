// ✏️ Learn to draw: the lines to follow. Each shape of a lesson is turned into rows of points along its line, leaving out
// the parts hidden behind shapes that come later in the page, so following every step draws the picture as it looks.
// Also how close a drawing came to those lines. Points are in paper sizes (800 × 800), like everything else here.
import { shapesOf } from './lessons.js';
const GAP = 4;   // points every 4 along a line
// An SVG path as rows of points about GAP apart (one row for each part drawn without lifting the pen).
export function flatten(d, gap = GAP) {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) || [], rows = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, row = null;
  const num = () => +tok[i++], put = (px, py) => row.push(px, py);
  const curve = (f, len) => { const n = Math.max(1, Math.ceil(len / gap)); for (let k = 1; k <= n; k++) put(...f(k / n)); };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++]; const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { if (row) { curve((t) => [x + (sx - x) * t, y + (sy - y) * t], Math.hypot(sx - x, sy - y)); x = sx; y = sy; } continue; }
    if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; row = [x, y]; rows.push(row); cmd = rel ? 'l' : 'L'; cx = x; cy = y; continue; }
    if (!row) { row = [x, y]; rows.push(row); }
    let nx = x, ny = y;
    if (C === 'L' || C === 'H' || C === 'V') { if (C !== 'V') nx = (C === 'H' ? ox : ox) + num(); if (C === 'L') ny = oy + num(); if (C === 'V') ny = oy + num(); const a = x, b = y; curve((t) => [a + (nx - a) * t, b + (ny - b) * t], Math.hypot(nx - a, ny - b)); cx = nx; cy = ny; }
    else if (C === 'Q' || C === 'T') { let qx, qy; if (C === 'Q') { qx = ox + num(); qy = oy + num(); } else { qx = 2 * x - cx; qy = 2 * y - cy; } nx = ox + num(); ny = oy + num(); const a = x, b = y; curve((t) => [(1 - t) ** 2 * a + 2 * (1 - t) * t * qx + t * t * nx, (1 - t) ** 2 * b + 2 * (1 - t) * t * qy + t * t * ny], Math.hypot(qx - a, qy - b) + Math.hypot(nx - qx, ny - qy)); cx = qx; cy = qy; }
    else if (C === 'C' || C === 'S') { let ax, ay; if (C === 'C') { ax = ox + num(); ay = oy + num(); } else { ax = 2 * x - cx; ay = 2 * y - cy; } const bx = ox + num(), by = oy + num(); nx = ox + num(); ny = oy + num(); const a = x, b = y;
      curve((t) => { const u = 1 - t; return [u ** 3 * a + 3 * u * u * t * ax + 3 * u * t * t * bx + t ** 3 * nx, u ** 3 * b + 3 * u * u * t * ay + 3 * u * t * t * by + t ** 3 * ny]; }, Math.hypot(ax - a, ay - b) + Math.hypot(bx - ax, by - ay) + Math.hypot(nx - bx, ny - by)); cx = bx; cy = by; }
    else if (C === 'A') { let rx = Math.abs(num()), ry = Math.abs(num()); const rot = num() * Math.PI / 180, big = num(), sweep = num(); nx = ox + num(); ny = oy + num(); arc(x, y, rx, ry, rot, big, sweep, nx, ny); cx = nx; cy = ny; }
    else { i++; continue; }
    x = nx; y = ny;
  }
  function arc(x1, y1, rx, ry, phi, fa, fs, x2, y2) {   // the SVG arc rules: find the middle, then go round it
    if (!rx || !ry) { curve((t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t], Math.hypot(x2 - x1, y2 - y1)); return; }
    const c = Math.cos(phi), s2 = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s2 * dy, yp = -s2 * dx + c * dy, l = xp * xp / (rx * rx) + yp * yp / (ry * ry); if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const num2 = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num2 / (rx * rx * yp * yp + ry * ry * xp * xp))), cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx;
    const mx = c * cxp - s2 * cyp + (x1 + x2) / 2, my = s2 * cxp + c * cyp + (y1 + y2) / 2, ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry); let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry); if (!fs && dt > 0) dt -= 2 * Math.PI; if (fs && dt < 0) dt += 2 * Math.PI;
    curve((t) => { const a = t1 + dt * t, ex = rx * Math.cos(a), ey = ry * Math.sin(a); return [c * ex - s2 * ey + mx, s2 * ex + c * ey + my]; }, Math.abs(dt) * Math.max(rx, ry));
  }
  return rows.filter((r) => r.length > 2);
}
function along(s) {   // a shape's rows, moved where the page puts it
  const t = s.t || [1, 0, 0, 1, 0, 0], z = Math.hypot(t[0], t[1]) || 1;
  return flatten(s.d, GAP / z).map((r) => { const o = []; for (let j = 0; j < r.length; j += 2) o.push(t[0] * r[j] + t[2] * r[j + 1] + t[4], t[1] * r[j] + t[3] * r[j + 1] + t[5]); return o; });
}
const pathOf = (s) => { const p = new Path2D(); p.addPath(new Path2D(s.d), s.t ? new DOMMatrix(s.t) : undefined); return p; };
const cache = new Map();
// { steps: [[row of points x0, y0, x1, y1, …], …] for each step, all: every row }
export function guideOf(lesson) {
  let G = cache.get(lesson.page); if (G) return G;
  const list = shapesOf(lesson), g = document.createElement('canvas').getContext('2d'), rows = new Map();
  const lines = list.map(([s]) => (s.k === 'x' ? [] : along(s))), boxes = list.map(([s], at) => { const b = [1e9, 1e9, -1e9, -1e9]; for (const r of s.k === 'x' ? along(s) : lines[at]) for (let j = 0; j < r.length; j += 2) { b[0] = Math.min(b[0], r[j]); b[1] = Math.min(b[1], r[j + 1]); b[2] = Math.max(b[2], r[j]); b[3] = Math.max(b[3], r[j + 1]); } return b; });
  list.forEach(([s, i], at) => {
    const covers = []; for (let o = at + 1; o < list.length; o++) if (list[o][0].k !== 'l') covers.push([pathOf(list[o][0]), boxes[o]]);
    const out = [];
    for (const r of lines[at]) {
      let run = [];
      for (let j = 0; j < r.length; j += 2) { const x = r[j], y = r[j + 1]; if (x < 2 || y < 2 || x > 798 || y > 798 || covers.some(([p, b]) => x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3] && g.isPointInPath(p, x, y))) { if (run.length > 2) out.push(run); run = []; } else run.push(x, y); }
      if (run.length > 2) out.push(run);
    }
    rows.set(i, out);
  });
  G = { steps: lesson.steps.map((st) => st.shapes.flatMap((i) => rows.get(i) || [])) }; G.all = G.steps.flat(); G.solid = list.filter(([s]) => s.k === 'k').map(([s, i]) => [i, pathOf(s)]);
  cache.set(lesson.page, G); return G;
}
export const lengthOf = (rows) => rows.reduce((a, r) => { for (let i = 2; i < r.length; i += 2) a += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]); return a; }, 0);
// Draw rows of points, or only the first `upto` of their length (for showing how a step is drawn). Gives the last point drawn.
export function drawRows(g, rows, upto = Infinity) {
  let left = upto, end = null; g.beginPath();
  for (const r of rows) {
    if (left <= 0) break; g.moveTo(r[0], r[1]); end = [r[0], r[1]];
    for (let i = 2; i < r.length; i += 2) { const d = Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]); if (d >= left) { const k = left / d, x = r[i - 2] + (r[i] - r[i - 2]) * k, y = r[i - 1] + (r[i + 1] - r[i - 1]) * k; g.lineTo(x, y); end = [x, y]; left = 0; break; } g.lineTo(r[i], r[i + 1]); end = [r[i], r[i + 1]]; left -= d; }
  }
  g.stroke(); return end;
}
// ---- how close a drawing came ----
const CELL = 24;
function grid(lines) { const m = new Map(); for (const p of lines) for (let i = 0; i < p.length; i += 2) { const k = Math.floor(p[i] / CELL) + ',' + Math.floor(p[i + 1] / CELL); let c = m.get(k); if (!c) m.set(k, c = []); c.push(p[i], p[i + 1]); } return m; }
function near(m, x, y, r) { const a = Math.floor(x / CELL), b = Math.floor(y / CELL), w = Math.ceil(r / CELL); for (let i = a - w; i <= a + w; i++) for (let j = b - w; j <= b + w; j++) { const c = m.get(i + ',' + j); if (c) for (let k = 0; k < c.length; k += 2) if ((c[k] - x) ** 2 + (c[k + 1] - y) ** 2 <= r * r) return true; } return false; }
const dense = (p) => { const q = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) { const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), n = Math.ceil(d / 6); for (let k = 1; k <= n; k++) q.push(p[i - 2] + (p[i] - p[i - 2]) * k / n, p[i - 1] + (p[i + 1] - p[i - 1]) * k / n); } return q; };
// rows: the step's lines; lines: what was drawn for it ([x0, y0, …] each). { got: how much of the step was drawn over, 0 to 1, off: how much of the drawing is far from it }
export function score(rows, lines, reach = 26) {
  if (!rows.length) return { got: 1, off: 0 }; const drawn = lines.map(dense), m = grid(drawn), want = grid(rows); let all = 0, got = 0, ink = 0, off = 0;
  for (const r of rows) for (let i = 0; i < r.length; i += 2) { all++; if (near(m, r[i], r[i + 1], reach)) got++; }
  for (const p of drawn) for (let i = 0; i < p.length; i += 2) { ink++; if (!near(want, p[i], p[i + 1], reach * 1.8)) off++; }
  return { got: all ? got / all : 1, off: ink ? off / ink : 0 };
}
export const starsFor = ({ got, off }) => (got >= .85 && off < .2 ? 3 : got >= .6 && off < .4 ? 2 : 1);
